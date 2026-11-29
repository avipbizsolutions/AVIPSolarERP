'use strict';
// One worker runs one office script (Expense or Sales). Requests are handled one at a time (that is the
// lock), against the sheet held in memory; every change is saved to MySQL before the phone gets its answer.
process.env.TZ = 'Asia/Kolkata';
const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const rt = require('./runtime');
const bridges = require('./bridge');
const { pool, T } = require('../db');

const APP = workerData.app || 'expense';            // 'expense' | 'sales'
const SALES = APP === 'sales';
const bridge = SALES ? bridges.sales : bridges;
const ROWS = SALES ? 'sales_rows' : 'gas_rows', OUTBOX = SALES ? 'sales_outbox' : 'mirror_outbox';
const DIR = workerData.scriptDir;
let sheets = {}, ctx = null, journal = [];
const photos = SALES ? null : rt.photoStore(workerData.photoDir, (id) => bridge.askSync(rt.httpSync, 'erpPhoto', { id }));
const files = SALES ? rt.fileStore(workerData.fileDir, 'https://erp.avipsolar.in') : null;
// how the visit log sheet shows its dates (the app's team view reads them as shown)
const salesDisplay = (sheet, col, v) => rt.formatDate(v, 'Asia/Kolkata', sheet === 'Site Visits' && (col === 3 || col === 35) ? 'dd-MMM-yyyy' : 'M/d/yyyy H:mm:ss');

async function loadAll() {
  const [rows] = await pool.query(`SELECT sheet, row_no, cells FROM ${T(ROWS)} ORDER BY sheet, row_no`);
  sheets = {};
  for (const r of rows) {
    const sh = sheets[r.sheet] || (sheets[r.sheet] = new rt.Sheet(r.sheet));
    while (sh.data.length < r.row_no - 1) sh.data.push([]);
    sh.data.push(rt.decodeRow(typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells));
  }
  journal = [];
  ctx = SALES ? rt.makeContext(sheets, { props: {}, drive: files.DriveApp, http: rt.httpSync, journal, display: salesDisplay })
    : rt.makeContext(sheets, { props: {}, photos, http: rt.httpSync, journal });
  for (const f of SALES ? ['AuthClient.gs', 'ErpBridge.gs', 'Code.gs'] : ['AuthClient.gs', 'Code.gs']) rt.load(ctx, path.join(DIR, f));
  if (SALES) {
    // two things still need the office Google account: the shared documents folder and the hand-over to Installation
    ctx.listDocs = () => { try { return bridge.askSync(rt.httpSync, 'erpCall', { fn: 'listDocs' }).result; } catch (e) { return { ok: true, documents: [], note: 'documents not reachable' }; } };
    ctx.pushToInstallCheck = (d, installDate, reportPdf) => { try { bridge.askSync(rt.httpSync, 'erpCall', { fn: 'pushToInstallCheck', args: [d, installDate, reportPdf] }); } catch (e) { console.error('Installation hand-over failed:', e.message); } };
  }
  // the login service is asked through the office script on Google, which holds its key
  ctx.authCall_ = (app, kind, body) => {
    for (let attempt = 0; ; attempt++) {
      try { return bridge.askSync(rt.httpSync, 'erpAuth', { authKind: kind, body: body || {} }).auth; }
      catch (e) { if (attempt === 1 || !/Request failed|did not answer/.test(e.message)) throw e; }
    }
  };
  if (workerData.testUser) { // self-test only: no real login service
    const u = workerData.testUser;
    ctx.authCall_ = (app, kind) => (kind === 'users' ? { users: [u] } : kind === 'verify' ? { user: u, mustSetPin: false } : (() => { throw new Error('not in self-test'); })());
  }
  return Object.keys(sheets).length;
}

/** Changes of one request → one mirror batch: neighbouring cell writes of a tab are grouped, deletes keep their place. */
function batchOf(list) {
  const ops = [];
  for (const j of list) {
    const last = ops[ops.length - 1];
    if (j.del) ops.push({ s: j.s, del: j.del });
    else if (last && last.set && last.s === j.s) last.set.push(j.set);
    else ops.push({ s: j.s, set: [j.set] });
  }
  return ops;
}

async function save() {
  const list = journal.splice(0, journal.length);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const sh of Object.values(sheets)) {
      if (sh.reshapedFrom) { // a row was removed: rows below it moved up
        await conn.query(`DELETE FROM ${T(ROWS)} WHERE sheet = ? AND row_no >= ?`, [sh.name, sh.reshapedFrom]);
        for (let r = sh.reshapedFrom; r <= sh.data.length; r++) sh.dirty.add(r);
      }
      const rows = [...sh.dirty].filter((r) => r <= sh.data.length).map((r) => [sh.name, r, JSON.stringify(rt.encodeRow(sh.data[r - 1]))]);
      for (let i = 0; i < rows.length; i += 200) {
        await conn.query(`INSERT INTO ${T(ROWS)} (sheet, row_no, cells) VALUES ? ON DUPLICATE KEY UPDATE cells = VALUES(cells)`, [rows.slice(i, i + 200)]);
      }
    }
    if (list.length) await conn.query(`INSERT INTO ${T(OUTBOX)} (ops, at) VALUES (?, UTC_TIMESTAMP())`, [JSON.stringify(batchOf(list))]);
    await conn.commit();
    for (const sh of Object.values(sheets)) { sh.dirty.clear(); sh.reshapedFrom = 0; }
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return list.length;
}
const changed = () => journal.length > 0 || Object.values(sheets).some((sh) => sh.dirty.size || sh.reshapedFrom);

async function handle(m) {
  if (m.type === 'load') return { sheets: await loadAll() };
  if (!ctx) throw new Error('not loaded');
  if (m.type === 'export' && SALES) return { sheets: ['Leads', 'Site Visits', 'Follow-ups'].filter((n) => sheets[n]).map((n) => ({ name: n, rows: sheets[n].data.map(rt.encodeRow) })) };
  if (m.type === 'export') {
    let people = [];
    try { people = ctx.authUsers_('expense').map((p) => ({ id: p.id, name: p.name, team: p.team, role: p.role })); } catch (_) {}
    return rt.exportOf(sheets, people);
  }
  if (m.type === 'post') {
    let text;
    try { text = ctx.doPost({ postData: { contents: m.body } }).text; }
    catch (e) { text = JSON.stringify({ ok: false, error: 'Something went wrong. Try again.' }); }
    let wrote = false;
    if (changed()) {
      try { wrote = (await save()) > 0 || true; }
      catch (e) { // nothing may be answered as done unless it is saved: go back to what the database holds
        console.error('save failed:', e.message);
        try { await loadAll(); } catch (_) { ctx = null; }
        return { text: JSON.stringify({ ok: false, error: 'The office server could not save this. Try again in a minute.' }), wrote: false };
      }
    }
    return { text, wrote };
  }
  throw new Error('unknown message');
}

let chain = Promise.resolve();
parentPort.on('message', (m) => {
  chain = chain.then(() => handle(m)).then((result) => parentPort.postMessage({ id: m.id, result }), (e) => parentPort.postMessage({ id: m.id, error: String((e && e.message) || e) }));
});
