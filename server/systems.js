'use strict';
/**
 * Sales systems: the On-grid, Hybrid and Aatta Chakki systems and prices the Sales team quotes from. On-grid and Hybrid used to
 * live in the Google Sheet "AVIP Customer Prices (App)" (tabs "Ongrid Project" and "Hybrid Project":
 * one column per system, one row per detail). Founders edit a working copy here; the app only ever
 * gets what was published, in the sheet tab's exact CSV shape, so the app reads it as it read the sheet.
 */
const { pool, T } = require('./db');
const { parseCsv, toCsv } = require('./prices');

const SHEET = '1g4CSk_r3YaaBZ9RO4vGIO8n14GrVrKaejB35HNPCjXc';
const TABS = [
  { key: 'ONGRID', label: 'On-grid', tab: 'Ongrid Project', gid: '0' },
  { key: 'HYBRID', label: 'Hybrid', tab: 'Hybrid Project', gid: '1' },
  // Solar atta chakki (flour mill run by a solar VFD): never was in the sheet, so it starts here with the usual rows and no systems
  { key: 'CHAKKI', label: 'Aatta Chakki', feed: 'chakki', title: 'Solar Aatta Chakki Project',
    rows: ['Panel Brand', 'Panel Warranty', 'Panel Wattage', 'No. of Panels', 'Total Panel Wattage', 'Solar VFD', 'VFD Warranty', 'Motor', 'Aatta Chakki', 'Structure', 'DC Wire', 'AC Wire', 'Earthing Rod', 'Avg. Daily Running', 'Best Price (GST Incl.)', 'Maximum Discount'] },
];
TABS[0].feed = 'ongrid'; TABS[1].feed = 'hybrid';
const byFeed = (name) => TABS.find((t) => t.feed === String(name || '').toLowerCase());
/** A list that was never filled: its usual rows, no systems. */
const starter = (t) => clean({ title: t.title || t.tab || t.label, head: 'Particulars', cols: [], rows: (t.rows || []).map((label) => ({ label, cells: [] })) });
const tabOf = (k) => TABS.find((t) => t.key === String(k || '').toUpperCase());
const MAX_COLS = 40, MAX_ROWS = 80;
const s = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n || 200);
const num = (x) => { const t = String(x == null ? '' : x).replace(/[₹,\s]/g, ''); return t !== '' && isFinite(Number(t)) ? Number(t) : null; };
/** Rows that hold money: kept as a plain number ("200580"), shown with commas. */
const isMoney = (label) => /price|discount/i.test(String(label || ''));

// ---- the sheet tab's shape <-> ours: { title, head, cols: [{ name, hidden }], rows: [{ label, cells: [] }] }
function fromCsv(csv) {
  const rows = parseCsv(String(csv || '')).map((r) => r.map((c) => String(c == null ? '' : c).trim()));
  const at = rows.findIndex((r) => {
    const first = String(r[0] || '').toLowerCase();
    return first === 'category name' || first === 'particulars' || first === 'system' || r.slice(1).filter((c) => /\d.*kw/i.test(c)).length >= 2;
  });
  if (at < 0) throw new Error('Could not find the row of system names in the sheet.');
  const names = rows[at], idx = [];
  for (let c = 1; c < names.length; c++) if (names[c]) idx.push(c);
  if (!idx.length) throw new Error('The sheet has no systems.');
  const title = rows.slice(0, at).map((r) => r[0]).filter(Boolean)[0] || '';
  const body = rows.slice(at + 1).filter((r) => r[0]);
  return clean({ title, head: names[0] || 'Particulars', cols: idx.map((c) => ({ name: names[c], hidden: 0 })),
    rows: body.map((r) => ({ label: r[0], cells: idx.map((c) => (isMoney(r[0]) && num(r[c]) !== null ? String(num(r[c])) : r[c] || '')) })) });
}
function clean(t) {
  const cols = (Array.isArray(t && t.cols) ? t.cols : []).slice(0, MAX_COLS).map((c) => ({ name: s(c && c.name, 60), hidden: c && c.hidden ? 1 : 0 }));
  const rows = (Array.isArray(t && t.rows) ? t.rows : []).slice(0, MAX_ROWS).map((r) => ({ label: s(r && r.label, 80), cells: cols.map((_, i) => s(r && r.cells && r.cells[i], 200)) }));
  return calc({ title: s(t && t.title, 120), head: s(t && t.head, 60) || 'Particulars', cols, rows });
}
/**
 * The two totals are worked out, as the sheet's formulas did: "Total No. of Panels" and "Total Panel Wattage"
 * from the DCR and Non-DCR wattage rows and the "No. of Panels" row under each. Left as typed when the
 * wattage rows are not there.
 */
function calc(t) {
  const find = (re) => t.rows.findIndex((r) => re.test(r.label));
  // a list without the DCR split (Aatta Chakki: no subsidy, so no DCR panels) has one "Panel Wattage" row
  const w1 = find(/^dcr panel wattage/i) >= 0 ? find(/^dcr panel wattage/i) : find(/^panel wattage/i), w2 = find(/^non[\s-]*dcr panel wattage/i);
  const under = (i) => (i >= 0 && t.rows[i + 1] && /^no\.? of panels/i.test(t.rows[i + 1].label) ? i + 1 : -1);
  const n1 = under(w1), n2 = under(w2), tn = find(/^total no\.? of panels/i), tw = find(/^total panel wattage/i);
  t.rows.forEach((r) => { delete r.calc; });
  if (w1 < 0 || n1 < 0) return t;
  const v = (i, c) => (i < 0 ? 0 : num(t.rows[i].cells[c]) || 0);
  t.cols.forEach((_, c) => {
    const panels = v(n1, c) + v(n2, c), watts = v(w1, c) * v(n1, c) + v(w2, c) * v(n2, c);
    if (tn >= 0) t.rows[tn].cells[c] = panels ? String(panels) : '';
    if (tw >= 0) t.rows[tw].cells[c] = watts ? watts.toLocaleString('en-US') : '';
  });
  if (tn >= 0) t.rows[tn].calc = 1;
  if (tw >= 0) t.rows[tw].calc = 1;
  return t;
}
/** The published tab as the app's CSV: the sheet tab's shape, without the systems that are hidden. */
function csvOf(t) {
  const keep = t.cols.map((c, i) => (c.hidden ? -1 : i)).filter((i) => i >= 0);
  return toCsv([[t.title || ''], [t.head].concat(keep.map((i) => t.cols[i].name))].concat(t.rows.map((r) => [r.label].concat(keep.map((i) => r.cells[i] || '')))));
}

// ---- storage: one working copy, and every publish
/** A copy saved before a list was added (Aatta Chakki came later) gets that list with its usual rows, so both sides of a compare have it. */
const parse = (x) => { try { const o = JSON.parse(x); if (!o || !o.tabs) return null; for (const t of TABS) if (!o.tabs[t.key]) o.tabs[t.key] = starter(t); return o; } catch (_) { return null; } };
async function latest() {
  const [[r]] = await pool.query(`SELECT id, at, by_name, data FROM ${T('sales_systems')} WHERE kind = 'pub' ORDER BY id DESC LIMIT 1`);
  const data = r ? parse(r.data) : null;
  return data ? { id: r.id, at: r.at, by: r.by_name || '', data } : null;
}
async function working() {
  const [[r]] = await pool.query(`SELECT data FROM ${T('sales_systems')} WHERE kind = 'draft' ORDER BY id DESC LIMIT 1`);
  const d = r ? parse(r.data) : null;
  if (d) return d;
  const pub = await latest();
  return pub ? pub.data : null;
}
async function saveDraft(data, by) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${T('sales_systems')} WHERE kind = 'draft'`);
    await conn.query(`INSERT INTO ${T('sales_systems')} (kind, at, by_name, n_changes, changes, data) VALUES ('draft', CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, 0, '', ?)`, [s(by, 120), JSON.stringify(data)]);
    await conn.commit();
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; } finally { conn.release(); }
}
async function history(n) {
  const [rows] = await pool.query(`SELECT id, at, by_name, n_changes, changes FROM ${T('sales_systems')} WHERE kind = 'pub' ORDER BY id DESC LIMIT ?`, [n || 20]);
  return rows.map((r) => { let ch = []; try { ch = JSON.parse(r.changes || '[]'); } catch (_) {} return { id: r.id, at: r.at, by: r.by_name || '', n: r.n_changes, changes: ch }; });
}

/** Row names as keys: the sheet has "No. of Panels" twice, so a repeat becomes "No. of Panels (2)". */
function rowKeys(rows) { const seen = {}; return rows.map((r) => { const k = r.label.toLowerCase(); seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? `${r.label} (${seen[k]})` : r.label; }); }
/** What differs between two copies: [{ tab, kind, system?, row?, from?, to? }]. Systems and rows are matched by name. */
function diff(a, b) {
  const out = [];
  for (const t of TABS) {
    const x = (a && a.tabs[t.key]) || { cols: [], rows: [] }, y = (b && b.tabs[t.key]) || { cols: [], rows: [] };
    const xc = new Map(x.cols.map((c, i) => [c.name, i])), yc = new Map(y.cols.map((c, i) => [c.name, i]));
    const xk = rowKeys(x.rows), yk = rowKeys(y.rows);
    const xr = new Map(x.rows.map((r, i) => [xk[i], r])), yr = new Map(y.rows.map((r, i) => [yk[i], r]));
    const priceOf = (tab, ci) => { const r = tab.rows.find((q) => /best price/i.test(q.label)); return r ? r.cells[ci] || '' : ''; };
    y.cols.forEach((c, ci) => { if (!xc.has(c.name)) out.push({ tab: t.label, kind: 'new system', system: c.name, to: priceOf(y, ci) }); });
    x.cols.forEach((c, ci) => { if (!yc.has(c.name)) out.push({ tab: t.label, kind: 'removed system', system: c.name, from: priceOf(x, ci) }); });
    y.rows.forEach((r, i) => { if (!xr.has(yk[i])) out.push({ tab: t.label, kind: 'new row', row: yk[i] }); });
    x.rows.forEach((r, i) => { if (!yr.has(xk[i])) out.push({ tab: t.label, kind: 'removed row', row: xk[i] }); });
    y.cols.forEach((c, ci) => {
      if (!xc.has(c.name)) return;
      const xi = xc.get(c.name);
      if (!!x.cols[xi].hidden !== !!c.hidden) out.push({ tab: t.label, kind: 'change', system: c.name, row: 'Shown to the team', from: x.cols[xi].hidden ? 'No' : 'Yes', to: c.hidden ? 'No' : 'Yes' });
      y.rows.forEach((r, i) => {
        const o = xr.get(yk[i]); if (!o) return;
        const from = o.cells[xi] || '', to = r.cells[ci] || '';
        if (from !== to) out.push({ tab: t.label, kind: 'change', system: c.name, row: yk[i], from, to });
      });
    });
    if (x.cols.length && y.cols.length && x.cols.map((c) => c.name).filter((n) => yc.has(n)).join('|') !== y.cols.map((c) => c.name).filter((n) => xc.has(n)).join('|')) out.push({ tab: t.label, kind: 'order', row: 'Order of the systems changed' });
  }
  return out;
}
async function pending() { const pub = await latest(); return pub ? diff(pub.data, await working()) : []; }

async function publish(by) {
  const pub = await latest(), data = await working();
  if (!data) return { ok: false, error: 'Nothing to publish yet.' };
  const ch = pub ? diff(pub.data, data) : [];
  if (pub && !ch.length) return { ok: false, error: 'Nothing has changed since the last publish.' };
  for (const t of TABS) {
    const tab = data.tabs[t.key];
    const names = tab.cols.map((c) => c.name.toLowerCase());
    if (names.some((n) => !n)) return { ok: false, error: `${t.label}: a system has no name. Name it or remove it.` };
    if (new Set(names).size !== names.length) return { ok: false, error: `${t.label}: two systems have the same name. Each needs its own name.` };
  }
  if (!data.tabs.ONGRID.cols.some((c) => !c.hidden)) return { ok: false, error: 'At least one On-grid system must be shown to the team.' };
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`INSERT INTO ${T('sales_systems')} (kind, at, by_name, n_changes, changes, data) VALUES ('pub', CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, ?, ?, ?)`, [s(by, 120), ch.length, JSON.stringify(ch).slice(0, 4000000), JSON.stringify(data)]);
    await conn.query(`DELETE FROM ${T('sales_systems')} WHERE kind = 'draft'`);
    await conn.commit();
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; } finally { conn.release(); }
  return { ok: true, changes: ch.length };
}
async function discard() { await pool.query(`DELETE FROM ${T('sales_systems')} WHERE kind = 'draft'`); return { ok: true }; }

// ---- the one-time copy from the Google Sheet
async function fetchTab(t) {
  const urls = [`https://docs.google.com/spreadsheets/d/${SHEET}/export?format=csv&gid=${t.gid}`,
    `https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&headers=0&sheet=${encodeURIComponent(t.tab)}`];
  let last = '';
  for (const u of urls) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000), redirect: 'follow' });
      const text = r.ok ? await r.text() : '';
      if (text && !text.trimStart().startsWith('<')) { const tab = fromCsv(text); if (tab.cols.length) return tab; }
      last = 'HTTP ' + r.status;
    } catch (e) { last = String(e.message || e); }
  }
  throw new Error(`Could not read the "${t.tab}" tab of the Google Sheet (${last}).`);
}
/** Only while nothing is here yet: copy both tabs and publish them as the starting point (the app keeps getting the same systems). */
async function importFromSheet(by) {
  if (await latest()) return { ok: false, error: 'The systems are already here. They are not copied twice.' };
  const data = { tabs: {} };
  for (const t of TABS) data.tabs[t.key] = !t.gid ? starter(t) : await fetchTab(t).catch((e) => { if (t.key === 'ONGRID') throw e; return clean({ title: 'Hybrid Project Costing', head: 'Particulars', cols: [], rows: [] }); });
  await pool.query(`INSERT INTO ${T('sales_systems')} (kind, at, by_name, n_changes, changes, data) VALUES ('pub', CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, 0, ?, ?)`,
    [s(by, 120), JSON.stringify([{ kind: 'import', row: 'Copied from the Google Sheet' }]), JSON.stringify(data)]);
  return { ok: true, ongrid: data.tabs.ONGRID.cols.length, hybrid: data.tabs.HYBRID.cols.length };
}

// ---- edits from the grid: each is small and checked; the answer is the whole tab as it now stands
async function apply(op, by) {
  const t = tabOf(op.tab); if (!t) throw new Error('Which list?');
  const data = await working(); if (!data) throw new Error('Copy the systems from the Google Sheet first.');
  const tab = data.tabs[t.key], kind = String(op.op || '');
  const c = Number(op.c), r = Number(op.r);
  const col = () => { if (!Number.isInteger(c) || !tab.cols[c]) throw new Error('That system is no longer there. Refresh the page.'); return tab.cols[c]; };
  const row = () => { if (!Number.isInteger(r) || !tab.rows[r]) throw new Error('That row is no longer there. Refresh the page.'); return tab.rows[r]; };
  if (kind === 'cell') {
    const rw = row(); col();
    if (rw.calc) throw new Error('This row is calculated for you.');
    let v = s(op.value, 200);
    if (isMoney(rw.label) && v !== '') { const n = num(v); if (n === null || n < 0) throw new Error('Type a number, for example 200580.'); v = String(n); }
    rw.cells[c] = v;
  } else if (kind === 'label') {
    const v = s(op.value, 80); if (!v) throw new Error('A row needs a name.');
    if (tab.rows.some((x, i) => i !== r && x.label.toLowerCase() === v.toLowerCase()) && !/^no\.? of panels/i.test(v)) throw new Error('Another row already has this name.');
    row().label = v;
  } else if (kind === 'colname') {
    const v = s(op.value, 60); if (!v) throw new Error('A system needs a name, for example "3 kw Smart".');
    if (tab.cols.some((x, i) => i !== c && x.name.toLowerCase() === v.toLowerCase())) throw new Error('Another system already has this name.');
    col().name = v;
  } else if (kind === 'hide') { col().hidden = op.on ? 1 : 0;
  } else if (kind === 'addcol') {
    if (tab.cols.length >= MAX_COLS) throw new Error('That is the most systems one list can hold.');
    const from = Number.isInteger(c) && tab.cols[c] ? c : -1, at = from >= 0 ? from + 1 : tab.cols.length;
    let name = from >= 0 ? tab.cols[from].name + ' (copy)' : 'New system', n = 1;
    while (tab.cols.some((x) => x.name.toLowerCase() === name.toLowerCase())) name = name.replace(/ \d+$/, '') + ' ' + (++n);
    tab.cols.splice(at, 0, { name: s(name, 60), hidden: 1 }); // hidden until the founder has filled it
    tab.rows.forEach((x) => x.cells.splice(at, 0, from >= 0 ? x.cells[from] : ''));
  } else if (kind === 'delcol') { col(); tab.cols.splice(c, 1); tab.rows.forEach((x) => x.cells.splice(c, 1));
  } else if (kind === 'movecol') {
    col(); const to = c + (op.dir < 0 ? -1 : 1);
    if (tab.cols[to]) { [tab.cols[c], tab.cols[to]] = [tab.cols[to], tab.cols[c]]; tab.rows.forEach((x) => { [x.cells[c], x.cells[to]] = [x.cells[to], x.cells[c]]; }); }
  } else if (kind === 'addrow') {
    if (tab.rows.length >= MAX_ROWS) throw new Error('That is the most rows one list can hold.');
    let label = 'New detail', n = 1;
    while (tab.rows.some((x) => x.label.toLowerCase() === label.toLowerCase())) label = 'New detail ' + (++n);
    tab.rows.splice(Number.isInteger(r) && tab.rows[r] ? r + 1 : tab.rows.length, 0, { label, cells: tab.cols.map(() => '') });
  } else if (kind === 'delrow') {
    const rw = row();
    if (/best price/i.test(rw.label)) throw new Error('The price row cannot be removed: the app needs it.');
    tab.rows.splice(r, 1);
  } else throw new Error('That cannot be changed.');
  data.tabs[t.key] = clean(tab);
  await saveDraft(data, by);
  return { tab: data.tabs[t.key] };
}

module.exports = { SHEET, TABS, tabOf, byFeed, starter, fromCsv, clean, calc, csvOf, isMoney, latest, working, history, diff, pending, publish, discard, importFromSheet, apply };
