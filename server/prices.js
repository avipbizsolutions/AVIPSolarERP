// B2B Price Offer: the price list AVIP offers its partners, kept here instead of the Google Sheet.
// The founders edit a working copy; nothing reaches partners until it is published. Every publish is kept, with who and what changed.
// The Bihar Solar Circle app (and, for older versions of it, the "App Prices" tab of the sheet) reads the published list
// in the same 16 columns the sheet's tab had, so nothing else has to learn a new shape.
const { pool, T, setting } = require('./db');

const SHEET = '1TEhXDY6fUY93h63IZzhWFwxA0pXwFkNflybA9hO9DVc';
// the columns of the "App Prices" tab, in its order, and where each lives here
const COLS = [['ID', 'pid'], ['Category', 'category'], ['Icon', 'icon'], ['Product', 'product'], ['Brand', 'brand'], ['Spec', 'spec'], ['Unit', 'unit'], ['Rate', 'rate'],
  ['Rate Basis', 'rate_basis'], ['Wp', 'wp'], ['GST %', 'gst'], ['Min Qty', 'min_qty'], ['In Stock', 'in_stock'], ['Notes', 'notes'], ['Group', 'grp'], ['Pack', 'pack']];
const FIELDS = COLS.map((c) => c[1]);
// kept with each line and published with it, but not in the app's 16 columns: the rate for franchisees
const EXTRA = ['rate_fr'];
// what a founder may type in the grid, with its longest length
const EDITABLE = { product: 200, brand: 80, spec: 80, unit: 40, rate: 20, rate_fr: 20, gst: 8, min_qty: 10, notes: 200, pack: 40, in_stock: 1 };
const LABEL = { product: 'Product', brand: 'Brand', spec: 'Spec', unit: 'Sold as', rate: 'Rate', rate_fr: 'Franchisee rate', gst: 'GST %', min_qty: 'Min qty', notes: 'Notes', pack: 'Pack', in_stock: 'In stock', category: 'Category' };

const s = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 200);
/** A rate as typed ("25,000", " 23.5 ", "₹84") → "25000" / "23.5"; '' = not available. null = not a number. */
function rateOf(x) {
  const t = String(x == null ? '' : x).replace(/[₹,\s]/g, '').replace(/\/-$/, '');
  if (t === '' || t === '-' || t === '—') return '';
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(t)) return null;
  return String(Number(t));
}
const numOf = (x, max) => { const t = String(x == null ? '' : x).replace(/[%\s]/g, ''); if (t === '') return ''; if (!/^\d{1,6}(\.\d{1,2})?$/.test(t) || Number(t) > max) return null; return String(Number(t)); };

// ---- CSV, as Google gives a tab (every value in quotes) so the app's reader sees what it always saw
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const csvCell = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';

/** The note on a pallet of panels says how many, as the sheet's did; it follows the quantity instead of being typed twice. */
function noteOf(it) {
  const n = String(it.notes || ''), q = Number(it.min_qty) || 0;
  if (/^pallet$/i.test(it.pack || '') && /wp/i.test(it.rate_basis || '') && q > 1 && (n === '' || /^Pallet of \d+ panels$/i.test(n))) return `Pallet of ${q} panels`;
  return n;
}
/**
 * What the godown count says about each line of the list: { pid: { qty, at, by, low, on, parent } }.
 * A counted product is available only while its counted quantity is above zero. A pallet line is not
 * counted itself: it follows the product above it (same brand and spec) and needs a full pallet in stock.
 * A line that was never counted is not in the answer and keeps following its In stock switch, and so
 * does a counted line a founder set to Manual (an item sold on order): for it only `manual` is 1.
 */
function stockView(items, current, manual) {
  const man = new Set(manual || []);
  const cur = new Map((current || []).map((r) => [String(r.pid), r])), out = {};
  const of = (it) => cur.get(it.pid) || (it.spec ? cur.get(it.pid + ' | ' + it.spec) : undefined);
  let last = null;
  for (const it of items || []) {
    const pallet = /^pallet$/i.test(it.pack || '');
    if (!pallet) last = it;
    const src = pallet ? (last && last.category === it.category && String(last.brand || '') === String(it.brand || '') && String(last.spec || '') === String(it.spec || '') ? last : null) : it;
    const r = src ? of(src) : undefined;
    if (!r || r.qty === null || r.qty === undefined) continue;
    const qty = Number(r.qty) || 0, need = pallet ? Math.max(Number(it.min_qty) || 1, 1) : 0;
    out[it.pid] = { qty, at: Number(r.last_counted) || 0, by: r.by_name || '', low: qty > 0 && r.min_level !== null && r.min_level !== undefined && qty < Number(r.min_level), on: pallet ? qty >= need : qty > 0, parent: pallet ? 1 : 0, manual: man.has(it.pid) ? 1 : 0 };
  }
  return out;
}
/** One item as the app's row: In Stock is Yes only with a rate and stock in the godown; a line never counted follows its switch. */
function appRow(it, st) {
  it = Object.assign({}, it, { notes: noteOf(it) });
  return FIELDS.map((f) => (f === 'in_stock' ? ((st && !st.manual ? st.on : it.in_stock) && String(it.rate || '') !== '' ? 'Yes' : 'No') : String(it[f] == null ? '' : it[f])));
}
function pricesCsv(data, current, manual) { const sv = current ? stockView(data.items, current, manual) : {}; return toCsv([COLS.map((c) => c[0])].concat((data.items || []).map((it) => appRow(it, sv[it.pid])))); }
/** Counted products whose In stock switch a founder keeps in own hands (pids). */
async function manualPids() { try { const a = JSON.parse((await setting('price_stock_manual')) || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch (_) { return []; } }
async function setManual(pid, on, by) {
  pid = String(pid || '').slice(0, 190); if (!pid) throw new Error('Which product?');
  const a = (await manualPids()).filter((x) => x !== pid); if (on) a.push(pid);
  await setting('price_stock_manual', JSON.stringify(a.slice(-300)));
  console.log(new Date().toISOString(), 'stock rule', on ? 'manual' : 'auto', pid, 'by', by || '');
  return a;
}
function hsnCsv(data) { return toCsv([['Category (as in App Prices)', 'Product name contains (optional)', 'HSN/SAC', 'Source / note']].concat((data.hsn || []).map((h) => [h.category, h.word || '', h.code, h.note || '']))); }

// ---- the working copy
const clean = (r) => { const o = {}; for (const f of FIELDS) o[f] = f === 'in_stock' ? (r.in_stock ? 1 : 0) : String(r[f] == null ? '' : r[f]); for (const f of EXTRA) o[f] = String(r[f] == null ? '' : r[f]); o.pos = Number(r.pos) || 0; return o; };
async function items() { const [rows] = await pool.query(`SELECT * FROM ${T('price_items')} ORDER BY pos, pid`); return rows.map(clean); }
async function cats() { const [rows] = await pool.query(`SELECT name, pos, icon, gst, rate_basis, unit FROM ${T('price_cats')} ORDER BY pos, name`); return rows; }
async function hsn() { const [rows] = await pool.query(`SELECT id, category, word, code, note FROM ${T('price_hsn')} ORDER BY pos, id`); return rows; }
async function latest() {
  const [[r]] = await pool.query(`SELECT id, at, by_name, data FROM ${T('price_publish')} ORDER BY id DESC LIMIT 1`);
  if (!r) return null;
  let data = { items: [], hsn: [] }; try { data = JSON.parse(r.data); } catch (_) {}
  return { id: r.id, at: r.at, by: r.by_name, data };
}

/** What differs between the working copy and what partners see now: [{kind, pid, name, field?, from?, to?}]. */
function diff(work, pub) {
  const out = [], was = new Map((pub.items || []).map((x) => [x.pid, x]));
  const name = (x) => [x.product, x.brand, x.spec].filter(Boolean).join(' · ');
  for (const it of work.items) {
    const o = was.get(it.pid);
    if (!o) { out.push({ kind: 'new', pid: it.pid, name: name(it), category: it.category, to: it.rate }); continue; }
    was.delete(it.pid);
    for (const f of ['rate', 'rate_fr', 'product', 'brand', 'spec', 'unit', 'gst', 'min_qty', 'in_stock', 'notes', 'pack', 'category']) {
      const a = f === 'in_stock' ? (o.in_stock ? 'Yes' : 'No') : String(o[f] == null ? '' : o[f]), b = f === 'in_stock' ? (it.in_stock ? 'Yes' : 'No') : String(it[f] == null ? '' : it[f]);
      if (a !== b) out.push({ kind: 'change', pid: it.pid, name: name(it), category: it.category, field: f, label: LABEL[f] || f, from: a, to: b });
    }
  }
  for (const o of was.values()) out.push({ kind: 'removed', pid: o.pid, name: name(o), category: o.category, from: o.rate });
  const key = (h) => [h.category, h.word || '', h.code].join('|');
  const hw = new Set((work.hsn || []).map(key)), hp = new Set((pub.hsn || []).map(key));
  let hn = 0; for (const k of hw) if (!hp.has(k)) hn++; for (const k of hp) if (!hw.has(k)) hn++;
  if (hn) out.push({ kind: 'hsn', name: 'HSN codes', n: hn });
  return out;
}
async function working() { return { items: await items(), hsn: (await hsn()).map((h) => ({ category: h.category, word: h.word || '', code: h.code, note: h.note || '' })) }; }
async function pending() { const p = await latest(); return p ? diff(await working(), p.data) : []; }

// Stock counts, product photos and saved estimates know a product by its ID, so a line that was removed and typed again
// (same category, product and brand as a line partners already had) takes that ID back instead of a new one.
const canon = (it) => [it.category, it.product, it.brand].filter(Boolean).join(' | ').slice(0, 190);
function reuseIds(list, known, full) {
  const old = new Map((known || []).map((x) => [x.pid, x])), have = new Set(list.map((x) => x.pid)), out = [];
  for (const it of list) {
    const c = canon(it), o = old.get(c);
    if (it.pid === c || !o || have.has(c)) continue;
    have.delete(it.pid); have.add(c);
    const from = it.pid; it.pid = c;
    if (full) { it.unit = o.unit || it.unit; it.pack = o.pack || ''; } // also the unit and pack type it was sold in
    out.push({ from, it });
  }
  return out;
}
async function reuseWorking(known, full) {
  const done = reuseIds(await items(), known, full);
  for (const d of done) await pool.query(`UPDATE ${T('price_items')} SET pid = ?, unit = ?, pack = ? WHERE pid = ?`, [d.it.pid, d.it.unit, d.it.pack, d.from]);
  return done.length;
}
/** Once, at start: lines re-typed before IDs were kept get back the ID, unit and pack type of the first list, in what partners see and in the working copy. */
async function repair() {
  const [[f]] = await pool.query(`SELECT data FROM ${T('price_publish')} ORDER BY id LIMIT 1`);
  const p = await latest(); if (!f || !p) return 0;
  let first = []; try { first = JSON.parse(f.data).items || []; } catch (_) { return 0; }
  const data = JSON.parse(JSON.stringify(p.data));
  const done = reuseIds(data.items || [], first, true);
  await reuseWorking(first, true);
  if (!done.length) return 0;
  await pool.query(`INSERT INTO ${T('price_publish')} (at, by_name, n_changes, changes, data) VALUES (CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, ?, ?, ?)`,
    ['AVIP Solar ERP', done.length, JSON.stringify([{ kind: 'repair', name: `${done.length} lines that were removed and added again got back their earlier ID, unit and pack type (${done.map((d) => d.it.product + (d.it.brand ? ' · ' + d.it.brand : '')).join('; ')}), so stock, photos and old estimates keep matching. No rate changed.` }]).slice(0, 4000000), JSON.stringify(data)]);
  return done.length;
}

async function publish(by) {
  const p0 = await latest(); if (p0) await reuseWorking(p0.data.items, false);
  const p = p0, work = await working();
  const ch = p ? diff(work, p.data) : [];
  if (p && !ch.length) return { ok: false, error: 'Nothing has changed since the last publish.' };
  await pool.query(`INSERT INTO ${T('price_publish')} (at, by_name, n_changes, changes, data) VALUES (CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, ?, ?, ?)`,
    [s(by, 120), ch.length, JSON.stringify(ch).slice(0, 4000000), JSON.stringify(work)]);
  // the stock list shows the category too
  for (const c of ch) if (c.kind === 'change' && c.field === 'category') await pool.query(`UPDATE ${T('stock_current')} SET category = ? WHERE pid = ?`, [c.to, c.pid]);
  return { ok: true, changes: ch.length };
}

/** Throw away the unpublished changes: the working copy becomes what partners see now. */
async function discard() {
  const p = await latest();
  if (!p) return { ok: false, error: 'Nothing has been published yet.' };
  // a category renamed since then gets its name back (and so keeps its place), unless someone has made a new one with the old name
  const was = new Map((p.data.items || []).map((x) => [x.pid, x.category])), names = new Set(was.values());
  for (const it of await items()) {
    const old = was.get(it.pid);
    if (!old || old === it.category || names.has(it.category)) continue;
    const have = (await cats()).map((c) => c.name);
    if (have.includes(it.category) && !have.includes(old)) await renameCat(it.category, old);
  }
  await load(p.data, '');
  return { ok: true };
}

async function load(data, by) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${T('price_items')}`);
    await conn.query(`DELETE FROM ${T('price_hsn')}`);
    let pos = 0;
    for (const it of data.items || []) {
      pos += 10;
      await conn.query(`INSERT INTO ${T('price_items')} (pid, pos, category, icon, product, brand, spec, unit, rate, rate_basis, wp, gst, min_qty, in_stock, notes, grp, pack, rate_fr, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`,
        [it.pid, pos, it.category, it.icon || '', it.product, it.brand || '', it.spec || '', it.unit || '', it.rate || '', it.rate_basis || '', it.wp || '', it.gst || '', it.min_qty || '', it.in_stock ? 1 : 0, it.notes || '', it.grp || '', it.pack || '', it.rate_fr || '', by || '']);
    }
    pos = 0;
    for (const h of data.hsn || []) { pos += 10; await conn.query(`INSERT INTO ${T('price_hsn')} (pos, category, word, code, note) VALUES (?,?,?,?,?)`, [pos, h.category, h.word || '', h.code, h.note || '']); }
    // a category keeps its place; one not seen before goes to the end with what its first product says
    const [have] = await conn.query(`SELECT name, pos FROM ${T('price_cats')}`);
    const known = new Set(have.map((c) => c.name)); let cp = have.reduce((m, c) => Math.max(m, c.pos), 0);
    for (const it of data.items || []) {
      if (known.has(it.category)) continue;
      known.add(it.category); cp += 10;
      await conn.query(`INSERT INTO ${T('price_cats')} (name, pos, icon, gst, rate_basis, unit) VALUES (?,?,?,?,?,?)`, [it.category, cp, it.icon || '', it.gst || '', it.rate_basis || '', it.unit || '']);
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// ---- the first copy: what the sheet's "App Prices" and "HSN Codes" tabs say today
function fromSheet(pricesText, hsnText) {
  const rows = parseCsv(String(pricesText || ''));
  const head = (rows[0] || []).map((h) => String(h).trim());
  if (head[0] !== 'ID' || head.indexOf('Rate') < 0) throw new Error('The "App Prices" tab did not come back as expected.');
  const at = (name) => head.indexOf(name);
  const seen = new Set(), out = [];
  for (const r of rows.slice(1)) {
    const pid = s(r[at('ID')], 190); if (!pid || seen.has(pid)) continue; seen.add(pid);
    const it = { pid };
    for (const [h, f] of COLS.slice(1)) it[f] = s(r[at(h)], 200);
    it.rate = rateOf(it.rate) || ''; it.in_stock = /^no$/i.test(it.in_stock) && it.rate !== '' ? 0 : 1;
    if (it.category && it.product) out.push(it);
  }
  if (out.length < 5) throw new Error('The "App Prices" tab looks empty.');
  const hrows = parseCsv(String(hsnText || '')).slice(1).map((r) => ({ category: s(r[0], 120), word: s(r[1], 80), code: s(r[2], 20), note: s(r[3], 200) })).filter((h) => h.category && h.code);
  return { items: out, hsn: hrows };
}
async function fetchTab(tab) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`, { signal: AbortSignal.timeout(20000) });
  const t = r.ok ? await r.text() : '';
  if (!t || t.trimStart().startsWith('<')) throw new Error(`Could not read the "${tab}" tab of the price sheet.`);
  return t;
}
/** Only while nothing has been published here: copy the sheet's list and publish it as the starting point. */
async function importFromSheet(by) {
  if (await latest()) return { ok: false, error: 'The price list is already here. It is not imported twice.' };
  const data = fromSheet(await fetchTab('App Prices'), await fetchTab('HSN Codes').catch(() => ''));
  await load(data, by);
  await pool.query(`INSERT INTO ${T('price_publish')} (at, by_name, n_changes, changes, data) VALUES (CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, 0, ?, ?)`,
    [s(by, 120), JSON.stringify([{ kind: 'import', name: 'Copied from the Google Sheet', n: data.items.length }]), JSON.stringify(await working())]);
  return { ok: true, items: data.items.length, hsn: data.hsn.length };
}

// ---- edits from the grid. Each is small and checked; the answer is the row as it now stands.
const slug = (x) => s(x, 190);
async function uniquePid(base) {
  let pid = slug(base), n = 1;
  for (;;) { const [[r]] = await pool.query(`SELECT 1 x FROM ${T('price_items')} WHERE pid = ?`, [pid]); if (!r) return pid; n++; pid = slug(base).slice(0, 180) + ' (' + n + ')'; }
}
async function apply(op, by) {
  const kind = String(op.op || '');
  if (kind === 'set') {
    const f = String(op.field || ''), pid = slug(op.pid);
    if (!(f in EDITABLE)) throw new Error('That cannot be changed.');
    let v;
    if (f === 'rate' || f === 'rate_fr') { v = rateOf(op.value); if (v === null) throw new Error('Rate must be a number, e.g. 23.50 or 15000. Leave it empty for "not available".'); }
    else if (f === 'gst') { v = numOf(op.value, 28); if (v === null) throw new Error('GST % must be a number up to 28.'); }
    else if (f === 'min_qty') { v = numOf(op.value, 100000); if (v === null) throw new Error('Quantity must be a number.'); }
    else if (f === 'in_stock') v = op.value === true || op.value === 1 || op.value === '1' ? 1 : 0;
    else v = s(op.value, EDITABLE[f]);
    if (f === 'product' && !v) throw new Error('A product needs a name.');
    const set = { [f]: v };
    if (f === 'spec') { const m = /(\d{2,4})\s*wp/i.exec(v); const [[it]] = await pool.query(`SELECT rate_basis FROM ${T('price_items')} WHERE pid = ?`, [pid]); if (it && /wp/i.test(it.rate_basis || '')) set.wp = m ? m[1] : ''; }
    if (f === 'min_qty' || f === 'pack') { /* the note partners see on a pack line follows the pack */ }
    const cols = Object.keys(set);
    const [r] = await pool.query(`UPDATE ${T('price_items')} SET ${cols.map((c) => c + ' = ?').join(', ')}, updated_by = ?, updated_at = CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') WHERE pid = ?`, cols.map((c) => set[c]).concat([s(by, 120), pid]));
    if (!r.affectedRows) throw new Error('That product is not in the list any more. Refresh the page.');
    return one(pid);
  }
  if (kind === 'add') {
    const category = s(op.category, 120), product = s(op.product, 200) || 'New product';
    const [[c]] = await pool.query(`SELECT * FROM ${T('price_cats')} WHERE name = ?`, [category]);
    if (!c) throw new Error('Choose a category.');
    const after = op.after ? slug(op.after) : '';
    const [[a]] = after ? await pool.query(`SELECT * FROM ${T('price_items')} WHERE pid = ?`, [after]) : [[null]];
    let pos;
    if (a) { pos = a.pos + 1; await pool.query(`UPDATE ${T('price_items')} SET pos = pos + 2 WHERE pos > ?`, [a.pos]); }
    else { const [[m]] = await pool.query(`SELECT COALESCE(MAX(pos), 0) p FROM ${T('price_items')} WHERE category = ?`, [category]); const [[g]] = await pool.query(`SELECT COALESCE(MAX(pos), 0) p FROM ${T('price_items')}`); pos = (m.p || g.p) + 1; if (m.p) await pool.query(`UPDATE ${T('price_items')} SET pos = pos + 2 WHERE pos > ?`, [m.p]); }
    const packOf = op.pack && a ? a : null; // a pack line (pallet, roll) of the product above it
    const base = a ? String(a.grp || a.product).replace(/\s*\([^)]*\)\s*$/, '') : '';
    const perM = a ? /\(\s*\d+\s*m(tr)?\s*\)/i.test(a.product) : false; // a coil or roll is sold loose by the metre
    const it = packOf && op.pack === 'loose' ? { product: base + (perM ? ' (per mtr)' : ' (per pc)'), brand: a.brand, spec: a.spec, unit: perM ? 'Mtr' : 'Pc', rate_basis: a.rate_basis, wp: a.wp, gst: a.gst, icon: a.icon, grp: base, pack: 'Loose', min_qty: '1', notes: '' }
      : packOf ? { product: a.product.replace(/ - .* Rate$/, '') + ' - Pallet Rate', brand: a.brand, spec: a.spec, unit: a.unit, rate_basis: a.rate_basis, wp: a.wp, gst: a.gst, icon: a.icon, grp: a.grp || a.product, pack: 'Pallet', min_qty: '', notes: '' }
      : { product, brand: s(op.brand, 80), spec: '', unit: c.unit || 'Pc', rate_basis: c.rate_basis || 'Per Unit', wp: '', gst: c.gst || '18', icon: c.icon || 'box', grp: product, pack: '', min_qty: '1', notes: '' };
    const pid = await uniquePid([category, it.product, it.brand].filter(Boolean).join(' | '));
    await pool.query(`INSERT INTO ${T('price_items')} (pid, pos, category, icon, product, brand, spec, unit, rate, rate_basis, wp, gst, min_qty, in_stock, notes, grp, pack, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,'',?,?,?,?,1,?,?,?,?,CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`,
      [pid, pos, category, it.icon, it.product, it.brand, it.spec, it.unit, it.rate_basis, it.wp, it.gst, it.min_qty, it.notes, it.grp, it.pack, s(by, 120)]);
    return one(pid);
  }
  if (kind === 'move') {
    const pid = slug(op.pid), up = Number(op.dir) < 0;
    const all = await items(), i = all.findIndex((x) => x.pid === pid);
    if (i < 0) throw new Error('That product is not in the list any more. Refresh the page.');
    const j = up ? i - 1 : i + 1;
    if (j < 0 || j >= all.length || all[j].category !== all[i].category) return { moved: false };
    const t = all[i]; all[i] = all[j]; all[j] = t;
    for (let k = 0; k < all.length; k++) if (all[k].pos !== (k + 1) * 10) await pool.query(`UPDATE ${T('price_items')} SET pos = ? WHERE pid = ?`, [(k + 1) * 10, all[k].pid]);
    return { moved: true, swapped: all[i].pid };
  }
  if (kind === 'del') {
    const [r] = await pool.query(`DELETE FROM ${T('price_items')} WHERE pid = ?`, [slug(op.pid)]);
    return { removed: slug(op.pid), ok: r.affectedRows > 0 };
  }
  if (kind === 'cat') {
    const name = s(op.name, 120), gst = numOf(op.gst === undefined || op.gst === '' ? '18' : op.gst, 28);
    if (!name) throw new Error('Type the category name.');
    if (gst === null) throw new Error('GST % must be a number up to 28.');
    const [[have]] = await pool.query(`SELECT 1 x FROM ${T('price_cats')} WHERE name = ?`, [name]);
    if (have) throw new Error('That category is already there.');
    const [[m]] = await pool.query(`SELECT COALESCE(MAX(pos), 0) p FROM ${T('price_cats')}`);
    await pool.query(`INSERT INTO ${T('price_cats')} (name, pos, icon, gst, rate_basis, unit) VALUES (?,?,?,?,?,?)`, [name, m.p + 10, 'box', gst, 'Per Unit', 'Pc']);
    return { category: { name, pos: m.p + 10, icon: 'box', gst, rate_basis: 'Per Unit', unit: 'Pc' } };
  }
  if (kind === 'catname') {
    const from = s(op.name, 120), to = s(op.to, 120);
    if (!to) throw new Error('Type the category name.');
    const [[c]] = await pool.query(`SELECT * FROM ${T('price_cats')} WHERE name = ?`, [from]);
    if (!c) throw new Error('That category is not in the list any more. Refresh the page.');
    if (c.name === to) return { category: c, from: c.name };
    const [[other]] = await pool.query(`SELECT name FROM ${T('price_cats')} WHERE name = ?`, [to]);
    if (other && other.name !== c.name) throw new Error(`There is already a category "${other.name}".`); // the same name in other capitals is this one
    await renameCat(c.name, to);
    return { category: Object.assign({}, c, { name: to }), from: c.name };
  }
  throw new Error('Unknown change.');
}
/** A category's name in the working copy: its own line, its products and its HSN codes. Products keep their IDs, so stock, photos and estimates keep matching. */
async function renameCat(from, to) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`UPDATE ${T('price_cats')} SET name = ? WHERE name = ?`, [to, from]);
    await conn.query(`UPDATE ${T('price_items')} SET category = ? WHERE category = ?`, [to, from]);
    await conn.query(`UPDATE ${T('price_hsn')} SET category = ? WHERE category = ?`, [to, from]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}
async function one(pid) { const [[r]] = await pool.query(`SELECT * FROM ${T('price_items')} WHERE pid = ?`, [pid]); return r ? { item: clean(r) } : {}; }

// ---- HSN codes: a short table, saved whole
async function saveHsn(rows) {
  const ok = [];
  for (const r of rows.slice(0, 200)) {
    const category = s(r.category, 120), code = s(r.code, 20).replace(/\s/g, '');
    if (!category && !code) continue;
    if (!category || !/^\d{4,8}$/.test(code)) throw new Error(`HSN "${code || '(empty)'}" for "${category || '(no category)'}": choose the category and give 4 to 8 digits.`);
    ok.push({ category, word: s(r.word, 80), code, note: s(r.note, 200) });
  }
  const conn = await pool.getConnection();
  try { await conn.beginTransaction(); await conn.query(`DELETE FROM ${T('price_hsn')}`); let pos = 0;
    for (const h of ok) { pos += 10; await conn.query(`INSERT INTO ${T('price_hsn')} (pos, category, word, code, note) VALUES (?,?,?,?,?)`, [pos, h.category, h.word, h.code, h.note]); }
    await conn.commit(); } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return ok.length;
}
async function history(n) { const [rows] = await pool.query(`SELECT id, at, by_name, n_changes, changes FROM ${T('price_publish')} ORDER BY id DESC LIMIT ?`, [n || 30]); return rows.map((r) => { let ch = []; try { ch = JSON.parse(r.changes || '[]'); } catch (_) {} return { id: r.id, at: r.at, by: r.by_name, n: r.n_changes, changes: ch }; }); }

module.exports = { COLS, FIELDS, EXTRA, EDITABLE, LABEL, rateOf, parseCsv, toCsv, pricesCsv, stockView, manualPids, setManual, hsnCsv, items, cats, hsn, latest, working, pending, diff, publish, discard, importFromSheet, fromSheet, apply, repair, reuseIds, saveHsn, history, appRow };
