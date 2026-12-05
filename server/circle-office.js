// Bihar Solar Circle's office on this server: the move from its Google script, the app's settings feed, and what the founders' pages read and change.
// The office script itself (partners' accounts, estimates log, tax invoices) runs in a worker like the Sales and Expense ones (gas/index.js).
const { pool, T, setting } = require('./db');
const rt = require('./gas/runtime');

const SHEET = '1TEhXDY6fUY93h63IZzhWFwxA0pXwFkNflybA9hO9DVc';
const OFFICE_URL = 'https://erp.avipsolar.in/api/circle/office';
const TABS = ['Surya Saathi', 'Quotations Log', 'Tax Invoices', 'Deletion Requests', 'App Settings'];

const moved = async () => (await setting('circle_master')) === 'server';

/** The address of the Google script, as the app has it in "App Settings" → saathi_log_url (kept once known, as it changes at the move). */
async function googleUrl() {
  const known = await setting('circle_google_url');
  if (known) return known;
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent('App Settings')}`, { signal: AbortSignal.timeout(20000) });
  const t = r.ok ? await r.text() : '';
  const m = /"saathi_log_url","(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)"/.exec(t);
  if (!m) throw new Error('Could not find the Google script address in the sheet\'s App Settings.');
  return m[1];
}

/** Is the new Google script in place, and has the office moved? */
async function status(gas) {
  const out = { moved: await moved(), at: Number(await setting('circle_office_at')) || 0, by: (await setting('circle_office_by')) || '', script: false, error: '' };
  if (out.moved) return out;
  try {
    await setting('circle_google_url', await googleUrl()); await gas.circleLink.init();
    const st = await gas.circleLink.ask('erpCircleState', {}, 30000);
    out.script = st.office >= 2;
    if (!out.script) out.error = 'The Google script is an older one.';
  } catch (e) { out.error = /Not allowed|unknown kind|did not answer/.test(e.message) ? 'The new script is not in place yet.' : e.message; }
  return out;
}

/**
 * The move. The Google script first starts passing every request here (it answers "try again in a minute" until this side is ready),
 * then gives its tabs and the PIN key, which are loaded here; the app is then given this server's address.
 * If anything fails before the end, the Google script takes the requests back and nothing has changed.
 */
async function move(gas, by) {
  if (await moved()) return { ok: true, already: true };
  const link = gas.circleLink;
  await setting('circle_google_url', await googleUrl()); await link.init();
  const st = await link.ask('erpCircleState', {}, 30000);
  if (!(st.office >= 2)) throw new Error('Paste the new script into the sheet\'s Apps Script first.');
  await link.ask('erpCircleMaster', { on: true, resetMirror: true }, 60000);
  try {
    const tabs = {}; let secret = '';
    for (const tab of TABS) {
      const rows = []; let from = 1, total = 0;
      do {
        const r = await link.ask('erpCircleDump', { tab, from, n: tab === 'Quotations Log' || tab === 'Tax Invoices' ? 80 : 400 }, 180000);
        total = r.total; secret = r.secret || secret;
        rows.push(...r.rows); from += r.rows.length;
        if (!r.rows.length) break;
      } while (from <= total);
      tabs[tab] = rows;
    }
    if (!secret || secret.length < 20) throw new Error('The Google script did not give the PIN key.');
    if ((tabs['Surya Saathi'] || []).length < 1 || String((tabs['Surya Saathi'][0] || [])[3]) !== 'Mobile') throw new Error('The partners\' tab did not come back as expected.');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(`DELETE FROM ${T('circle_rows')}`); await conn.query(`DELETE FROM ${T('circle_outbox')}`);
      for (const [tab, rows] of Object.entries(tabs)) {
        const vals = rows.map((r, i) => [tab, i + 1, JSON.stringify(r.map((v) => (v === null || v === undefined ? '' : v)))]);
        for (let i = 0; i < vals.length; i += 100) await conn.query(`INSERT INTO ${T('circle_rows')} (sheet, row_no, cells) VALUES ?`, [vals.slice(i, i + 100)]);
      }
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    await setting('circle_secret', secret);
    await setting('circle_master', 'server');
    await gas.circle.reload();
    if (!gas.circle.isLoaded()) throw new Error('The office did not start on this server.');
    // the app's own address for its office: this server (the sheet gets it through the copy, so older app versions see it too)
    const r = await gas.circle.admin({ type: 'circleEdit', tab: 'App Settings', keyCol: 'Key', key: 'saathi_log_url', set: { Value: OFFICE_URL } });
    if (!r.ok) throw new Error(r.error || 'Could not give the app the new address.');
    await setting('circle_office_at', Date.now()); await setting('circle_office_by', String(by || '').slice(0, 120));
    const n = (t) => Math.max(0, (tabs[t] || []).length - 1);
    console.log(new Date().toISOString(), 'Solar Circle office moved here by', by, JSON.stringify({ partners: n('Surya Saathi'), estimates: n('Quotations Log'), invoices: n('Tax Invoices') }));
    return { ok: true, partners: n('Surya Saathi'), estimates: n('Quotations Log'), invoices: n('Tax Invoices') };
  } catch (e) {
    console.error('Solar Circle move failed, the Google script keeps the office:', e.message);
    await setting('circle_master', '');
    try { await gas.circle.reload(); } catch (_) {}
    try { await link.ask('erpCircleMaster', { on: false }, 60000); } catch (e2) { console.error('could not hand back to Google:', e2.message); }
    throw e;
  }
}

/** The tabs as they stand, as rows of plain values (dates as Date). */
async function read(gas, tabs, lean) {
  const r = await gas.circle.admin({ type: 'circleRead', tabs, lean: lean !== false });
  if (!r.ok) throw new Error(r.error || 'Not available right now.');
  const out = {};
  for (const [t, rows] of Object.entries(r.tabs)) out[t] = rows.map(rt.decodeRow);
  return out;
}
/** A tab as objects keyed by its header row. */
function objects(rows) {
  const H = (rows[0] || []).map((h) => String(h).trim());
  return rows.slice(1).map((r, i) => { const o = { _row: i + 2 }; H.forEach((h, j) => { if (h) o[h] = r[j] === undefined ? '' : r[j]; }); return o; });
}
async function edit(gas, tab, keyCol, key, set) {
  const r = await gas.circle.admin({ type: 'circleEdit', tab, keyCol, key, set });
  if (!r.ok) throw new Error(r.error || 'Could not save.');
  return r;
}

const csvCell = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
/** The app's "App Settings", in the shape of the sheet's tab; the price date comes from the last publish. */
async function settingsCsv(gas, priceDate) {
  const rows = (await read(gas, ['App Settings']))['App Settings'];
  const out = rows.map((r, i) => {
    const k = String(r[0] == null ? '' : r[0]).trim();
    let v = r[1] instanceof Date ? r[1].toISOString().slice(0, 10) : r[1];
    if (i > 0 && k === 'price_last_updated' && priceDate) v = priceDate;
    return [k, v == null ? '' : v, r[2] == null ? '' : r[2]];
  });
  return out.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

/** The move runs on its own (it can take a few minutes); the page shows how it went. */
let running = null;
function start(gas, by) {
  if (running) return { ok: false, error: 'The move is already running. Refresh this page in a minute.' };
  running = { since: Date.now(), by };
  setting('circle_move_error', '').catch(() => {});
  move(gas, by).catch((e) => setting('circle_move_error', String(e.message || e).slice(0, 300)).catch(() => {})).finally(() => { running = null; });
  return { ok: true };
}
const progress = async () => ({ running: !!running, since: running ? running.since : 0, error: (await setting('circle_move_error')) || '' });

module.exports = { start, progress, OFFICE_URL, TABS, moved, status, move, read, objects, edit, settingsCsv, googleUrl };
