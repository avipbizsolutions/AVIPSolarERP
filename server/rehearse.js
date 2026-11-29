'use strict';
// Practice run of the move, on the real data, changing nothing: run by every deploy while the sheet is still the master.
process.env.TABLE_PREFIX = 'selftest_';
require('./env');
const path = require('path');
const db = require('./db');
const bridge = require('./gas/bridge');
const rt = require('./gas/runtime');
const warn = (m) => console.log('::warning::rehearsal: ' + m);

(async () => {
  if (!bridge.ready()) { console.log('rehearsal skipped: no link to the Expense sheet'); return; }
  const state = await bridge.ask('erpState');
  if (state.master) { console.log('rehearsal skipped: the server is already the master'); return; }
  let dump, exp, sheets, mine;
  for (let attempt = 0; attempt < 2; attempt++) { // a claim arriving between the two reads would look like a difference: read again once
    exp = await bridge.ask('erpExport'); dump = await bridge.ask('erpDump', {}, 300000);
    sheets = {}; for (const s of dump.sheets) sheets[s.name] = new rt.Sheet(s.name, s.rows.map(rt.decodeRow));
    mine = rt.exportOf(sheets, []);
    if (['claims', 'advances', 'requests'].every((k) => JSON.stringify(mine[k]) === JSON.stringify(exp[k]))) break;
  }
  let same = true;
  for (const k of ['claims', 'advances', 'requests']) {
    if (JSON.stringify(mine[k]) === JSON.stringify(exp[k])) continue;
    same = false;
    const a = mine[k].rows, b = exp[k].rows; let at = 'headers';
    if (JSON.stringify(mine[k].headers) === JSON.stringify(exp[k].headers)) { const i = a.findIndex((r, j) => JSON.stringify(r) !== JSON.stringify(b[j])); at = i < 0 ? `row count ${a.length} vs ${b.length}` : `sheet row ${a[i][0]}: ` + a[i].map((v, j) => (JSON.stringify(v) !== JSON.stringify((b[i] || [])[j]) ? `col ${j}: ${JSON.stringify(v)} vs ${JSON.stringify((b[i] || [])[j])}` : '')).filter(Boolean).slice(0, 3).join('; ').slice(0, 300); }
    warn(`${k} differ (${at})`);
  }
  console.log(`rehearsal: exact copy ${dump.sheets.map((s) => s.name + ' ' + s.rows.length).join(', ')} · matches the sheet: ${same ? 'yes' : 'NO'}`);

  // saved to the database and read back: must come back identical
  await db.dropAll(); await db.migrate();
  const rows = []; for (const s of dump.sheets) s.rows.forEach((r, i) => rows.push([s.name, i + 1, JSON.stringify(r)]));
  for (let i = 0; i < rows.length; i += 200) await db.pool.query(`INSERT INTO ${db.T('gas_rows')} (sheet, row_no, cells) VALUES ?`, [rows.slice(i, i + 200)]);
  const [back] = await db.pool.query(`SELECT sheet, row_no, cells FROM ${db.T('gas_rows')} ORDER BY sheet, row_no`);
  const bad = back.filter((r) => JSON.stringify(typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells) !== JSON.stringify(dump.sheets.find((s) => s.name === r.sheet).rows[r.row_no - 1])).length;
  await db.dropAll();
  console.log(`rehearsal: database round trip of ${rows.length} rows: ${bad || back.length !== rows.length ? 'DIFFERENT' : 'identical'}`);
  if (bad || back.length !== rows.length) warn('database round trip changed the data');

  // the office script itself, on the real data: it must read every claim and work out every balance
  const ctx = rt.makeContext(sheets, { props: {}, photos: rt.photoStore('/tmp/erp-rehearsal-photos', (id) => bridge.askSync(rt.httpSync, 'erpPhoto', { id })), http: rt.httpSync, journal: [] });
  rt.load(ctx, path.join(__dirname, 'gas/expense/AuthClient.gs')); rt.load(ctx, path.join(__dirname, 'gas/expense/Code.gs'));
  ctx.authCall_ = (app, kind, body) => bridge.askSync(rt.httpSync, 'erpAuth', { authKind: kind, body: body || {} }).auth;
  const people = ctx.authUsers_('expense');
  const claims = ctx.rows('Expense Log'), advs = ctx.rows('Advances');
  const ex = require('./expense'); process.env.TABLE_PREFIX = '';
  let diffs = 0;
  const dash = await (async () => { const { pool } = db; const T = (n) => '`' + n + '`';
    const [c] = await pool.query(`SELECT member, emp_id, amount, paid_by, status FROM ${T('exp_claims')}`); const [a] = await pool.query(`SELECT member, amount FROM ${T('exp_advances')}`); return { c, a }; })();
  for (const p of people) {
    const b = ctx.balanceFor(p.name, p.id, claims, advs);
    const given = dash.a.filter((x) => ex.norm(x.member) === ex.norm(p.name)).reduce((s, x) => s + Number(x.amount), 0);
    const toPay = dash.c.filter((x) => (x.emp_id ? x.emp_id === p.id : ex.norm(x.member) === ex.norm(p.name)) && x.paid_by === 'Self' && x.status === 'Approved').reduce((s, x) => s + Number(x.amount), 0);
    if (Math.abs(b.advanceGiven - given) > 0.01 || Math.abs(b.toReimburse - toPay) > 0.01) { diffs++; warn(`balance of ${p.id}: script ${b.advanceGiven}/${b.toReimburse}, dashboard ${given}/${toPay}`); }
  }
  console.log(`rehearsal: office script on the server read ${claims.length} claims, ${advs.length} advances, ${people.length} people · balances equal to the dashboard: ${diffs ? 'NO (' + diffs + ')' : 'yes'}`);
  const today = ctx.rows('Expense Log').length && JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ key: process.env.EXPENSE_APP_KEY, kind: 'home', token: 'x', v: 999999 }) } }).text);
  console.log(`rehearsal: a request without login is refused: ${today && today.ok === false ? 'yes (' + String(today.error).slice(0, 60) + ')' : 'NO'}`);
  console.log(`rehearsal: latest app release seen from the server: 1.0.${ctx.requiredVersion_() || '?'}`);

  // the way back into the sheet: one cell is written with the value it already has
  const set = dump.sheets.find((s) => s.name === 'Settings');
  if (set && typeof set.rows[0][0] === 'string') {
    const seq = state.mirrorSeq + 1;
    const m = await bridge.ask('erpMirror', { batches: [{ seq, ops: [{ s: 'Settings', set: [[1, 1, set.rows[0][0]]] }] }] });
    const again = await bridge.ask('erpMirror', { batches: [{ seq, ops: [{ s: 'Settings', set: [[1, 1, set.rows[0][0]]] }] }] });
    const after = (await bridge.ask('erpDump', {}, 300000)).sheets.find((s) => s.name === 'Settings');
    const fine = m.applied === 1 && again.applied === 0 && JSON.stringify(after.rows) === JSON.stringify(set.rows);
    console.log(`rehearsal: writing into the sheet works, a repeat is ignored, nothing changed: ${fine ? 'yes' : 'NO'}`);
    if (!fine) warn('sheet write test: ' + JSON.stringify([m.applied, again.applied]));
  }
  process.exit(0);
})().catch((e) => { warn(e.message); process.exit(0); });
