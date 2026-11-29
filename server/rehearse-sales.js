'use strict';
// Practice run of the Sales move, on the real visit log sheet, changing nothing in it.
// Run by every deploy while the sheet is still the master.
process.env.TABLE_PREFIX = 'selftest_';
require('./env');
const path = require('path');
const db = require('./db');
const { sales: bridge } = require('./gas/bridge');
const rt = require('./gas/runtime');
const warn = (m) => console.log('::warning::sales rehearsal: ' + m);
const say = (m) => console.log('sales rehearsal: ' + m);

(async () => {
  if (!bridge.ready()) { say('skipped, no link to the visit log sheet'); return process.exit(0); }
  const state = await bridge.ask('erpState');
  if (state.master) { say('skipped, the server is already the master'); return process.exit(0); }
  const dump = await bridge.ask('erpDump', { display: true }, 300000);
  say(`exact copy: ${dump.sheets.map((s) => s.name + ' ' + s.rows.length).join(', ')}`);

  // saved to the database and read back: must come back identical
  await db.dropAll(); await db.migrate();
  const rows = []; for (const s of dump.sheets) s.rows.forEach((r, i) => rows.push([s.name, i + 1, JSON.stringify(r)]));
  for (let i = 0; i < rows.length; i += 100) await db.pool.query(`INSERT INTO ${db.T('sales_rows')} (sheet, row_no, cells) VALUES ?`, [rows.slice(i, i + 100)]);
  const [back] = await db.pool.query(`SELECT sheet, row_no, cells FROM ${db.T('sales_rows')} ORDER BY sheet, row_no`);
  const bad = back.filter((r) => JSON.stringify(typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells) !== JSON.stringify(dump.sheets.find((s) => s.name === r.sheet).rows[r.row_no - 1])).length;
  // the dashboard copy made from it
  const c = await require('./sync-sales').importSales(dump);
  await db.dropAll();
  say(`database round trip of ${rows.length} rows: ${bad || back.length !== rows.length ? 'DIFFERENT' : 'identical'} · dashboard copy: ${c.leads} leads, ${c.visits} visits, ${c.calls} calls`);
  if (bad || back.length !== rows.length) warn('database round trip changed the data');

  // the office script itself on the real data
  const sheets = {}; for (const s of dump.sheets) sheets[s.name] = new rt.Sheet(s.name, s.rows.map(rt.decodeRow));
  const display = (sheet, col, v) => rt.formatDate(v, 'Asia/Kolkata', sheet === 'Site Visits' && (col === 3 || col === 35) ? 'dd-MMM-yyyy' : 'M/d/yyyy H:mm:ss');
  const journal = [];
  const ctx = rt.makeContext(sheets, { props: {}, drive: rt.fileStore('/tmp/erp-rehearsal-files', 'https://erp.avipsolar.in').DriveApp, http: rt.httpSync, journal, display });
  for (const f of ['AuthClient.gs', 'ErpBridge.gs', 'Code.gs']) rt.load(ctx, path.join(__dirname, 'gas/sales', f));
  const people = bridge.askSync(rt.httpSync, 'erpAuth', { authKind: 'users' }).auth.users || [];
  say(`login service reached through the sheet: ${people.length} people may use the Sales app`);
  const boss = { id: 'X', name: 'Rehearsal', mobile: '0000000000', role: 'Manager', roles: { sales: 'Manager', expense: 'Admin' } };
  const team = ctx.teamVisits(ctx.SpreadsheetApp.getActiveSpreadsheet(), { user: boss });
  const leads = ctx.leadsFor(ctx.SpreadsheetApp.getActiveSpreadsheet(), boss);
  say(`office script on the server: team view ${team.visits ? team.visits.length : 'FAILED'} visits (sheet has ${c.visits}), ${leads.leads ? leads.leads.length : 'FAILED'} leads (sheet has ${c.leads}) · wrote nothing: ${journal.length === 0 ? 'yes' : 'NO (' + journal.length + ')'}`);
  if (!team.visits || team.visits.length !== Math.min(c.visits, 1000) || !leads.leads || leads.leads.length !== c.leads) warn('counts differ');

  // cells as a person sees them: the app's team view reads dates and prices in that form
  const sv = dump.sheets.find((s) => s.name === 'Site Visits');
  if (sv && sv.display) {
    const mine = sheets['Site Visits'].getRange(1, 1, sv.rows.length, sv.rows[0].length).getDisplayValues();
    const diff = {}; let n = 0;
    mine.forEach((r, i) => r.forEach((v, j) => { const real = String((sv.display[i] || [])[j] === undefined ? '' : sv.display[i][j]); if (v !== real) { n++; const h = String(sv.rows[0][j]); if (!diff[h]) diff[h] = `"${v}" here, "${real}" in the sheet (row ${i + 1})`; } }));
    say(`Site Visits as shown: ${n === 0 ? 'identical to the sheet' : n + ' cell(s) differ'}`);
    Object.keys(diff).slice(0, 12).forEach((h) => warn(`shown differently in "${h}": ${diff[h]}`));
  }
  try { const d = bridge.askSync(rt.httpSync, 'erpCall', { fn: 'listDocs' }).result; say(`documents list through the sheet: ${d.documents ? d.documents.length : 0} documents${d.note ? ' (' + d.note + ')' : ''}`); } catch (e) { warn('documents list: ' + e.message); }

  // the way back into the sheet: one header cell is written with the value it already has
  const st = dump.sheets.find((s) => s.name === 'Sales Team') || dump.sheets.find((s) => s.name === 'Site Visits');
  if (st && typeof st.rows[0][0] === 'string') {
    const op = { batches: [{ seq: state.mirrorSeq + 1, ops: [{ s: st.name, set: [[1, 1, st.rows[0][0]]] }] }] };
    const m = await bridge.ask('erpMirror', op), again = await bridge.ask('erpMirror', op);
    const after = (await bridge.ask('erpDump', { tabs: [st.name] }, 120000)).sheets[0];
    const fine = m.applied === 1 && again.applied === 0 && JSON.stringify(after.rows) === JSON.stringify(st.rows);
    say(`writing into the sheet works, a repeat is ignored, nothing changed: ${fine ? 'yes' : 'NO'}`);
    if (!fine) warn('sheet write test: ' + JSON.stringify([m.applied, again.applied]));
  }
  process.exit(0);
})().catch((e) => { warn(e.message); process.exit(0); });
