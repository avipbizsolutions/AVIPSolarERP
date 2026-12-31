'use strict';
// Run on the server by the deploy, before the restart: loads a sample copy of the Expense sheet into
// throw-away tables (selftest_…), checks the numbers and builds every page. The real tables are not touched.
process.env.TABLE_PREFIX = 'selftest_';
const fs = require('fs'), path = require('path'), assert = require('assert');
require('./env');
const db = require('./db'), sync = require('./sync'), ex = require('./expense'), v = require('./views');
const dvApps = [['sales', 'Sales'], ['expense', 'Expense'], ['installation', 'Installation']];

(async () => {
  const data = require('./test/expense-export.json');
  await db.dropAll(); await db.migrate();
  const c = await sync.importExpense(data);
  await sync.importExpense(data); // a second copy replaces the first: nothing doubles
  const H = data.claims.headers, col = (r, h) => r[H.indexOf(h) + 1];
  // a sheet row with only a date and nothing else is not a claim
  data.claims.rows = data.claims.rows.filter((r) => String(col(r, 'Team Member')).trim() !== '' || String(col(r, 'Amount (₹)')).trim() !== '');
  const [[t]] = await db.pool.query(`SELECT COUNT(*) n, SUM(amount) amt FROM ${db.T('exp_claims')}`);
  assert.strictEqual(t.n, data.claims.rows.length, 'claim count');
  assert.strictEqual(c.claims, t.n);
  const want = data.claims.rows.reduce((a, r) => a + Number(col(r, 'Amount (₹)') || 0), 0);
  assert.ok(Math.abs(Number(t.amt) - want) < 0.01, `claim total ${t.amt} vs ${want}`);
  const [[ids]] = await db.pool.query(`SELECT COUNT(DISTINCT claim_id) n FROM ${db.T('exp_claims')}`);
  assert.strictEqual(ids.n, t.n);

  // balance of each person against a plain recount of the sheet rows
  const bal = await ex.balances();
  const AH = data.advances.headers;
  for (const p of data.people) {
    const given = data.advances.rows.filter((r) => ex.norm(r[AH.indexOf('Team Member') + 1]) === ex.norm(p.name)).reduce((a, r) => a + Number(r[AH.indexOf('Amount (₹)') + 1] || 0), 0);
    const mine = data.claims.rows.filter((r) => (String(col(r, 'Employee ID')).trim() ? String(col(r, 'Employee ID')).trim() === p.id : ex.norm(col(r, 'Team Member')) === ex.norm(p.name)));
    const sum = (fn) => mine.filter(fn).reduce((a, r) => a + Number(col(r, 'Amount (₹)') || 0), 0);
    const st = (r) => String(col(r, 'Status')).trim() || 'Pending';
    const used = Math.min(sum((r) => col(r, 'Paid By') === 'Advance' && ['Approved', 'Reimbursed'].includes(st(r))), given);
    const b = bal.find((x) => x.id === p.id);
    assert.ok(b, 'balance row for ' + p.id);
    assert.ok(Math.abs(b.given - given) < 0.01 && Math.abs(b.balance - (given - used)) < 0.01, `advance of ${p.id}: ${b.given}/${b.balance} vs ${given}/${given - used}`);
    assert.ok(Math.abs(b.toReimburse - sum((r) => col(r, 'Paid By') === 'Self' && st(r) === 'Approved')) < 0.01, 'to pay of ' + p.id);
  }
  const all = ex.period({ p: 'all' });
  const ov = await ex.overview(all);
  assert.strictEqual(ov.status.reduce((a, s) => a + s.n, 0), t.n - ov.undated, 'status counts');
  const rows = await ex.claims(all, { member: '', status: '', category: '', paidBy: '', q: '' });
  assert.strictEqual(rows.length, t.n);
  assert.ok((await ex.claims(all, { member: '', status: 'Pending', category: '', paidBy: '', q: "100%_'x" })).length === 0);
  const user = { name: 'Test', role: 'Admin', csrf: 'x', expense: true, sales: true };
  const adv = await ex.advances();
  const html = [v.overviewPage({ per: all, ov, bal, norm: ex.norm }), v.claimsPage({ per: all, f: { member: '', status: '', category: '', paidBy: '', q: '<b>' }, rows, ch: await ex.claimChoices() }), v.advancesPage({ bal, adv })]
    .map((body) => v.layout({ tab: '/', title: 'T', body, user, connected: true, sync: await_sync }));
  assert.ok(html.every((h) => h.includes('</html>') && !h.includes('undefined') && !h.includes('NaN')), 'pages');
  assert.ok(!html[1].includes('value="<b>"'), 'escaping');
  assert.ok(v.csv(rows).split('\r\n').length === rows.length + 2, 'csv');
  for (const k of ['month', 'last', '30', 'fy']) { const p = ex.period({ p: k }); assert.ok(p.from <= p.to); await ex.overview(p); }

  // ---- Stage 2: the office script in its worker, saving to the database
  const { Worker } = require('worker_threads');
  const dump = require('./test/expense-dump.json');
  const gr = []; for (const sh of dump.sheets) sh.rows.forEach((r, i) => gr.push([sh.name, i + 1, JSON.stringify(r)]));
  await db.pool.query(`INSERT INTO ${db.T('gas_rows')} (sheet, row_no, cells) VALUES ?`, [gr]);
  const photoDir = require('os').tmpdir() + '/erp-selftest-photos-' + process.pid;
  const testUser = { id: 'AVIP005', name: 'Vicky Kumar', mobile: '8102915898', team: 'Sales', designation: '', role: 'Member', roles: { expense: 'Member' } };
  const mk = () => { const w = new Worker(path.join(__dirname, 'gas/worker.js'), { workerData: { scriptDir: path.join(__dirname, 'gas/expense'), photoDir, testUser } }); let n = 0; const wait = new Map();
    w.on('message', (m) => { const f = wait.get(m.id); wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m.result); });
    return { w, send: (m) => new Promise((res, rej) => { const id = ++n; wait.set(id, [res, rej]); w.postMessage(Object.assign({ id }, m)); }) }; };
  const KEY = (fs.readFileSync(path.join(__dirname, 'gas/expense/Code.gs'), 'utf8').match(/const SHARED_KEY = '([^']+)'/) || [])[1];
  let k = mk();
  const ask = async (kind, body) => { const r = await k.send({ type: 'post', body: JSON.stringify(Object.assign({ key: KEY, kind, token: 't', v: 999999 }, body)) }); return Object.assign(JSON.parse(r.text), { _wrote: r.wrote }); };
  assert.strictEqual((await k.send({ type: 'load' })).sheets, dump.sheets.length, 'sheets loaded');
  // (the app's first call lets the script add any column it has learnt since the test copy was made, before anything is compared)
  const b0 = await ask('bootstrap', {}); assert.ok(b0.ok, 'bootstrap: ' + b0.error);
  const e1 = await k.send({ type: 'export' });
  const h = await ask('home', {}); assert.ok(h.ok, 'home: ' + h.error);
  const day = ex.today(), jpg = Buffer.from('a small test photo').toString('base64');
  const s1 = await ask('submitClaim', { claim: { id: 'CLM-SELFTEST-1', date: day, category: 'Site Labour', description: 'Self-test', amount: 120, paidBy: 'Self', paymentMode: 'UPI', site: 'Test' }, photo: { mime: 'image/jpeg', data: jpg } });
  assert.ok(s1.ok && s1._wrote, 'submit: ' + s1.error);
  const e2 = await k.send({ type: 'export' });
  assert.strictEqual(e2.claims.rows.length, e1.claims.rows.length + 1, 'one more claim');
  const ph = await ask('billPhoto', { claimId: 'CLM-SELFTEST-1' }); assert.ok(ph.ok && ph.data === jpg, 'photo comes back: ' + ph.error);
  assert.strictEqual(fs.readdirSync(photoDir).filter((f) => f.endsWith('.json')).length, 1, 'photo on disk');
  // a fresh worker sees what was saved
  await k.w.terminate(); k = mk(); await k.send({ type: 'load' });
  // (a column the script has just added leaves older rows one cell shorter until they are loaded again: empty cells at a row's end do not count)
  const trimEnd = (x) => JSON.parse(JSON.stringify(x), (key, val) => { if (Array.isArray(val) && val.every((c) => !Array.isArray(c) && (c === null || typeof c !== 'object'))) { const r = val.slice(); while (r.length && (r[r.length - 1] === '' || r[r.length - 1] === null)) r.pop(); return r; } return val; });
  assert.deepStrictEqual(trimEnd((await k.send({ type: 'export' })).claims), trimEnd(e2.claims), 'saved and loaded again');
  // the dashboard's approval goes through the office script's own rule: a member may not decide; an unknown person neither
  const wc = await k.send({ type: 'claim', op: 'check', userId: 'AVIP005', claimId: 'CLM-SELFTEST-1' });
  assert.ok(wc.ok && wc.check.found && wc.check.status === 'Pending' && wc.check.can === false && /approvers/.test(wc.check.why), 'claim check: ' + JSON.stringify(wc));
  const wd = await k.send({ type: 'claim', op: 'decide', userId: 'AVIP005', claimId: 'CLM-SELFTEST-1', action: 'approve', note: '' });
  assert.ok(wd.ok === false && /approvers/.test(wd.error), 'a member cannot approve: ' + JSON.stringify(wd));
  assert.strictEqual((await k.send({ type: 'claim', op: 'check', userId: 'NOBODY', claimId: 'CLM-SELFTEST-1' })).ok, false);
  // several claims at once, payments and advance requests from the dashboard go through the app's own functions
  const wp = await k.send({ type: 'webCall', kind: 'pending', userId: 'AVIP005', body: {} });
  assert.ok(wp.ok && Array.isArray(wp.result.myClaims) && !wp.wrote, 'webCall pending: ' + JSON.stringify(wp).slice(0, 200));
  const wa = await k.send({ type: 'webCall', kind: 'decide', userId: 'AVIP005', body: { claimIds: ['CLM-SELFTEST-1'], approve: true } });
  assert.ok(wa.ok === false && /approvers/.test(wa.error), 'a member cannot approve in bulk: ' + JSON.stringify(wa));
  const wm = await k.send({ type: 'webCall', kind: 'markPaid', userId: 'AVIP005', body: { claimIds: ['CLM-SELFTEST-1'], via: 'UPI' } });
  assert.ok(wm.ok === false && /accounts/.test(wm.error), 'a member cannot mark paid: ' + JSON.stringify(wm));
  assert.strictEqual((await k.send({ type: 'webCall', kind: 'submitClaim', userId: 'AVIP005', body: {} })).ok, false);
  const es = await k.send({ type: 'settings', op: 'get', userId: 'AVIP005' });
  assert.ok(es.ok && es.settings.fuelRate > 0 && es.settings.approvalLimit > 0, 'expense settings: ' + JSON.stringify(es));
  const es2 = await k.send({ type: 'settings', op: 'set', userId: 'AVIP005', values: { fuelRate: 9 } });
  assert.ok(es2.ok === false && /founder/.test(es2.error), 'a member cannot change settings: ' + JSON.stringify(es2));
  { const as = require('./appsettings'); const cur = as.current({ announcement: 'Hi' }, { cibil_min: '700' });
    assert.ok(cur.announcement.from === 'web' && cur.cibil_min.v === '700' && cur.brand_name.from === 'app');
    assert.ok(v.settingsPage({ user, groups: as.GROUPS, salesOn: true, expenseOn: true, cur, sheetOk: true, exp: es.settings }).includes('name="cibil_min" value="700"')); }
  const dl = await ask('deleteClaim', { claimId: 'CLM-SELFTEST-1' }); assert.ok(dl.ok, 'delete: ' + dl.error);
  await k.w.terminate(); k = mk(); await k.send({ type: 'load' });
  assert.deepStrictEqual((await k.send({ type: 'export' })).claims, e1.claims, 'after delete: as before');
  await k.w.terminate();
  const [ob] = await db.pool.query(`SELECT seq, ops FROM ${db.T('mirror_outbox')} ORDER BY seq`);
  const ops = ob.map((o) => (typeof o.ops === 'string' ? JSON.parse(o.ops) : o.ops));
  const wi = ops.findIndex((b) => b.some((o) => o.s === 'Expense Log' && o.set && o.set.some((c) => c[2] === 'CLM-SELFTEST-1')));
  const di = ops.findIndex((b) => b.some((o) => o.s === 'Expense Log' && o.del > 1));
  assert.ok(wi >= 0 && di > wi, 'the sheet gets the claim, then its removal, in that order');
  fs.rmSync(photoDir, { recursive: true, force: true });

  // ---- Sales: the copy of the visit log sheet and its pages
  const sl = require('./sales'), ss = require('./sync-sales');
  const sc = await ss.importSales(require('./test/sales-dump.json'));
  assert.deepStrictEqual(sc, { leads: 3, visits: 2, calls: 1 });
  await ss.importSales(require('./test/sales-dump.json'));
  const [[pv]] = await db.pool.query(`SELECT COUNT(*) n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name IN ('pan','aadhaar')`, ['selftest_sales_visits']);
  assert.strictEqual(pv.n, 0, 'no PAN or Aadhaar column');
  const so = await sl.overview(all);
  assert.strictEqual(so.newLeads, 3); assert.strictEqual(Number(so.v.n), 2); assert.strictEqual(Number(so.v.conv), 1); assert.strictEqual(Number(so.v.conv_value), 450000);
  assert.strictEqual(so.due.n, 1, 'one follow-up due'); assert.strictEqual(so.lateActions, 1, 'one missed next action');
  assert.strictEqual(so.people.find((x) => x.name === 'Vicky Kumar').visits, 1);
  const lrows = await sl.leads({ stage: 'Open', exec: '', source: '', from: '', to: '', q: '' }); assert.strictEqual(lrows.length, 2);
  assert.strictEqual((await sl.leads({ stage: '', exec: '', source: '', from: '', to: '', q: '91234' })).length, 1, 'mobile kept as 10 digits');
  const vrows = await sl.visits({ status: 'Due', exec: '', from: '', to: '', q: '' }); assert.strictEqual(vrows.length, 1);
  const suser = { name: 'T', role: '', salesRole: 'Manager', sales: true, expense: false, csrf: 'x' };
  const shtml = [v.salesPage({ per: all, ov: so, STAGES: sl.STAGES, OPEN: sl.OPEN }), v.leadsPage({ f: { from: '', to: '', stage: '', exec: '', source: '', q: '' }, rows: await sl.leads({}), ch: await sl.choices(), STAGES: sl.STAGES, OPEN: sl.OPEN, today: ex.today() }),
    v.visitsPage({ f: { from: '', to: '', status: '', exec: '', q: '' }, rows: await sl.visits({}), ch: await sl.choices(), today: ex.today() })].map((body) => v.layout({ tab: '/sales', title: 'T', body, user: suser, sales: true, connected: true, sync: await_sync }));
  assert.ok(shtml.every((h) => h.includes('</html>') && !h.includes('undefined') && !h.includes('NaN')), 'sales pages');
  assert.ok(shtml[1].includes('Ramesh &lt;b&gt;') && !shtml[0].includes('href="/expense/claims"'), 'escaped; no Expense tabs for a sales manager');
  assert.ok(v.leadsCsv(lrows).split('\r\n').length === 4 && v.visitsCsv(vrows).includes('AV-001'));
  for (const k of ['month', 'last', '30', 'fy']) await sl.overview(ex.period({ p: k }));
  // franchisees are kept apart: by the Sales App Role that comes with the copy
  const frDump = Object.assign({}, require('./test/sales-dump.json'), { people: [{ name: 'Vicky Kumar', mobile: '8102915898', role: 'Franchisee' }] });
  await ss.importSales(frDump);
  const ownO = await sl.overview(all, 'own'), frO = await sl.overview(all, 'fr');
  assert.ok(Number(ownO.v.n) === 1 && Number(frO.v.n) === 1 && frO.newLeads === 1 && ownO.newLeads === 2 && frO.due.n === 1 && ownO.due.n === 0, JSON.stringify([ownO.v, frO.v, frO.newLeads, ownO.newLeads]));
  assert.ok(frO.people.length === 1 && frO.people[0].name === 'Vicky Kumar' && frO.people[0].visits === 1, JSON.stringify(frO.people));
  assert.ok(!ownO.people.some((x) => x.name === 'Vicky Kumar' && x.visits > 0), 'the franchisee visit is not in the own-team table');
  assert.strictEqual((await sl.visits({ scope: 'fr' })).length, 1); assert.strictEqual((await sl.leads({ scope: 'own' })).length, 2); assert.strictEqual((await sl.visits({ scope: 'all' })).length, 2);
  assert.ok(!(await sl.choices('own')).execs.includes('Vicky Kumar') || (await sl.leads({ scope: 'own', exec: 'Vicky Kumar' })).length === 1, 'an old lead without a mobile stays with the own team');
  const frPage = v.salesPage({ per: all, ov: ownO, fr: frO, STAGES: sl.STAGES, OPEN: sl.OPEN });
  assert.ok(frPage.includes('Franchisees') && frPage.includes('team=fr') && !v.salesPage({ per: all, ov: ownO, fr: null, STAGES: sl.STAGES, OPEN: sl.OPEN }).includes('team=fr'));
  await ss.importSales(require('./test/sales-dump.json')); // no list with the copy: the last known one is used
  assert.strictEqual((await sl.visits({ scope: 'fr' })).length, 1);
  await ss.importSales(Object.assign({}, require('./test/sales-dump.json'), { people: [] }));
  assert.strictEqual((await sl.visits({ scope: 'fr' })).length, 0);

  // ---- Sales office script in its worker: an empty book, a lead, a visit and a PDF, saved and loaded again
  {
    const fileDir = require('os').tmpdir() + '/erp-selftest-files-' + process.pid;
    const su = { id: 'AVIP005', name: 'Vicky Kumar', mobile: '8102915898', role: 'Manager', roles: { sales: 'Manager', expense: 'Member' } };
    const mkS = () => { const w = new Worker(path.join(__dirname, 'gas/worker.js'), { workerData: { app: 'sales', scriptDir: path.join(__dirname, 'gas/sales'), fileDir, testUser: su } }); let n = 0; const wait = new Map();
      w.on('message', (m) => { const f = wait.get(m.id); wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m.result); });
      return { w, send: (m) => new Promise((res, rej) => { const id = ++n; wait.set(id, [res, rej]); w.postMessage(Object.assign({ id }, m)); }) }; };
    const SKEY = (fs.readFileSync(path.join(__dirname, 'gas/sales/Code.gs'), 'utf8').match(/const SHARED_KEY = '([^']+)'/) || [])[1];
    await db.pool.query(`DELETE FROM ${db.T('sales_rows')}`);
    let k2 = mkS();
    const askS = async (kind, body) => JSON.parse((await k2.send({ type: 'post', body: JSON.stringify(Object.assign({ key: SKEY, kind, token: 't' }, body)) })).text);
    await k2.send({ type: 'load' });
    let a = await askS('leadSave', { lead: { id: 'LD-9-AVIP005', name: 'Self Test', mobile: '9000000009', stage: 'New', createdAt: Date.now() } }); assert.ok(a.ok, 'lead: ' + a.error);
    { // the Team map reads the day's route points
      const t0 = Math.floor(Date.now() / 1000), day = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      assert.ok((await askS('routePing', { points: [[25.61234, 85.14567, t0 - 300], [25.62, 85.15, t0]] })).ok);
      const rd = await k2.send({ type: 'routesDay', date: day });
      assert.ok(rd.ok && rd.routes.length === 1 && rd.routes[0].mobile === '8102915898' && rd.routes[0].points.length === 2 && rd.routes[0].points[1][2] === t0 * 1000 && Math.abs(rd.routes[0].points[0][0] - 25.61234) < 1e-6, JSON.stringify(rd));
      assert.strictEqual((await k2.send({ type: 'routesDay', date: '2020-01-01' })).routes.length, 0);
      assert.ok(v.teamMapPage({ today: day }).includes('/sales/map/app.js'));
    }
    { // call tracking: calls with a lead's number are kept once; the founders' report counts them and lists leads not yet spoken with
      const now = Date.now(), day = new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      const c1 = await askS('callLog', { calls: [{ leadId: 'LD-9-AVIP005', mobile: '+91 90000 00009', dir: 'out', at: now - 600000, dur: 0 },
        { leadId: 'LD-9-AVIP005', mobile: '9000000009', dir: 'out', at: now - 300000, dur: 125 }, { leadId: 'X', mobile: '9111111111', dir: 'out', at: now, dur: 30 }] });
      assert.ok(c1.ok && c1.added === 2, JSON.stringify(c1));
      assert.strictEqual((await askS('callLog', { calls: [{ leadId: 'LD-9-AVIP005', mobile: '9000000009', dir: 'out', at: now - 300000, dur: 125 }] })).added, 0);
      const cr = await k2.send({ type: 'callReport', from: day, to: day });
      assert.ok(cr.ok && cr.people.length === 1 && cr.people[0].dialled === 2 && cr.people[0].connected === 1 && cr.people[0].talkSec === 125 && cr.callCount === 2, JSON.stringify(cr));
      const no = await askS('callReport', { from: day });
      assert.ok(!no.ok, 'a manager must not get the call report');
      const page = v.callsPage({ r: cr, from: day, to: day, exec: '', execs: [{ name: '<b>', mobile: '8102915898' }], today: day });
      assert.ok(page.includes('Self Test') && page.includes('2 min 5 s') && page.includes('&lt;b&gt;') && !page.includes('<b>,'), 'calls page');
    }
    { // tax invoices: the GST parts add up to the cost exactly; a founder can edit one (number kept, old values logged); PDF
      const F = { name: 'Self Test', mobile: '9000000001', role: 'Founder', roles: { sales: 'Founder' } };
      const sp = await k2.send({ type: 'invoice', op: 'split', total: '1,99,000', user: F });
      assert.ok(sp.ok && sp.total === 199000 && sp.split.roundOff === 0, JSON.stringify(sp));
      const mk = await k2.send({ type: 'invoice', op: 'make', user: F, data: { ref: 'selftest-inv-0001', name: 'Test Customer', address: 'Test address, Patna', system: '3 kW On-grid solar power system', kw: 3, total: '198999', date: Date.now() } });
      assert.ok(mk.ok && mk.invoice.total === 198999 && mk.invoice.roundOff === 0, JSON.stringify(mk));
      const M = { name: 'Mgr', mobile: '9000000003', role: 'Manager', roles: { sales: 'Manager' } };
      assert.ok(!(await k2.send({ type: 'invoice', op: 'edit', user: M, number: mk.invoice.number, data: {} })).ok, 'a manager must not edit an invoice');
      const ed = await k2.send({ type: 'invoice', op: 'edit', user: F, number: mk.invoice.number, data: { name: 'Test Customer', address: 'Test address, Patna', system: '3 kW On-grid solar power system', kw: 3, total: '1,99,000', date: mk.invoice.date } });
      assert.ok(ed.ok && ed.invoice.number === mk.invoice.number && ed.invoice.total === 199000 && ed.invoice.editedBy === 'Self Test'
        && Math.abs(ed.invoice.goods + ed.invoice.goodsGst + ed.invoice.service + ed.invoice.serviceGst - 199000) < 0.001, JSON.stringify(ed));
      const pdf = await require('./invoice-pdf').invoicePdf(ed.invoice, { name: 'AVIP', address: 'a', contact: 'c', gstin: 'g' }, v.rupeesInWords);
      assert.ok(pdf.slice(0, 5).toString() === '%PDF-' && pdf.length > 5000, 'invoice pdf');
      assert.ok((await k2.send({ type: 'invoice', op: 'cancel', user: F, number: mk.invoice.number })).ok);
      assert.ok(!(await k2.send({ type: 'invoice', op: 'edit', user: F, number: mk.invoice.number, data: { name: 'x' } })).ok, 'a cancelled invoice cannot be edited');
      // warranty pack: reading a DCR certificate's text, saving a pack, and the final PDF (cover + invoice + cards)
      const W = require('./warranty');
      W.setDir(require('os').tmpdir() + '/erp-selftest-warranty-' + process.pid);
      const dcr = W.parseDcr('DCR Certificate Number : 4342-8673-6256-0837 (B2C) Revision : 00 Date : 07-Oct-2026\nApplication Number # NP-BRSPD26-14702163\nSolar Module Manufactured By : Mundra Solar PV Limited Address : Mundra\n'
        + 'ASBT0002-615 (Wp : 615, Efficiency : 25.3, Cell Technology : TopCon) AB-G12R-132-615 5 3.08\nPanel Sr Numbers\nAS2609182B2366 (615 Wp) AS2609182B2426 (615 Wp)');
      assert.ok(dcr.serials.length === 2 && dcr.model === 'AB-G12R-132-615' && dcr.appNo === 'NP-BRSPD26-14702163' && dcr.manufacturer === 'Mundra Solar PV Limited', JSON.stringify(dcr));
      assert.ok(W.parseCert('1 1004020731 AS2609182B2366 23-09-2056')[0].validTill === '23-09-2056');
      assert.ok(W.makerFor(await W.makers(), 'Solar panels', '', 'Mundra Solar PV Limited').name === 'Adani Solar');
      const wid = await W.save(null, { invoiceNo: ed.invoice.number, customer: { name: 'Test Customer', address: 'Patna' }, modules: { brand: 'Adani Solar', manufacturer: dcr.manufacturer, serials: dcr.serials }, inverter: { brand: 'Test Inverter', serials: [{ sn: 'INV123456' }] }, battery: {} }, 'Self Test');
      const wp = await W.get(wid);
      assert.ok(wp && wp.modules.serials.length === 2 && wp.customer.name === 'Test Customer');
      const whole = await W.build(wp, ed.invoice, (r) => require('./invoice-pdf').invoicePdf(r, { name: 'AVIP', address: 'a', contact: 'c', gstin: 'g' }, v.rupeesInWords));
      const { PDFDocument } = require('pdf-lib');
      assert.strictEqual((await PDFDocument.load(whole)).getPageCount(), 4, 'cover, invoice, panel card, inverter card');
      const wpg = v.warrantyPackPage({ user: { csrf: 'x' }, pack: wp, invoices: [{ number: ed.invoice.number, name: 'A' }, { number: 'X/2', name: 'B' }, { number: 'X/3', name: 'C', cancelled: true }], makers: await W.makers(), files: [] });
      assert.ok(wpg.includes('AS2609182B2366') && wpg.includes('Edit warranty pack') && wpg.includes(`value="${ed.invoice.number}" selected`) && wpg.includes('X/2') && !wpg.includes('X/3'));
      assert.ok(v.warrantyListPage({ packs: await W.list() }).includes('>Edit</a>'));
      await W.save(wid, Object.assign({}, wp, { invoiceNo: '' }), 'Self Test'); assert.ok((await W.get(wid)).invoiceNo === '' && !(await W.byInvoice(ed.invoice.number)), 'the invoice can be taken off a pack');
    }
    a = await askS('visit', { number: 'AVQ-ST-1', visitDate: ex.today(), customer: 'Self Test', mobile: '9000000009', system: '3 kW', kwp: 3, finalPrice: 200000, leadStatus: 'Open', leadId: 'LD-9-AVIP005' }); assert.ok(a.ok, 'visit: ' + a.error);
    a = await askS('file', { number: 'AVQ-ST-1', customer: 'Self Test', name: 'Quotation-AVQ-ST-1.pdf', mime: 'application/pdf', data: Buffer.from('%PDF').toString('base64') }); assert.ok(a.ok, 'file: ' + a.error);
    const x1 = await k2.send({ type: 'export' });
    assert.deepStrictEqual(await ss.importSales(x1), { leads: 1, visits: 1, calls: 0 });
    const [[sv1]] = await db.pool.query(`SELECT has_quote, final_price, visit_date, quote_url, quick FROM ${db.T('sales_visits')} WHERE visit_no = 'AVQ-ST-1'`);
    assert.ok(sv1.has_quote === 1 && Number(sv1.final_price) === 200000 && sv1.visit_date === ex.today() && /^https:\/\/erp\.avipsolar\.in\/f\/F/.test(sv1.quote_url) && sv1.quick === 0, JSON.stringify(sv1));
    // a quotation from the Price List: a visit row marked by its note, shown as "Quote only"
    a = await askS('visit', { number: 'AVQ-ST-2', visitDate: ex.today(), customer: 'Quick Quote', mobile: '9000000008', system: '2 kw Saathi', kwp: 2.2, finalPrice: 110265, leadStatus: 'Open', notes: 'Quotation from price list (no site visit)' }); assert.ok(a.ok);
    await ss.importSales(await k2.send({ type: 'export' }));
    assert.strictEqual((await sl.visits({ kind: 'quote' })).length, 1); assert.strictEqual((await sl.visits({ kind: 'visit' })).length, 1);
    assert.ok(v.visitsPage({ f: { kind: 'quote' }, rows: await sl.visits({}), ch: await sl.choices(), today: ex.today() }).includes('Quote only'));
    assert.strictEqual(Number((await sl.overview(all)).v.quick), 1);
    assert.ok((await k2.send({ type: 'deleteVisit', number: 'AVQ-ST-2', by: 'Self Test' })).ok);
    await ss.importSales(x1);
    const [[sl1]] = await db.pool.query(`SELECT stage FROM ${db.T('sales_leads')} WHERE lead_id = 'LD-9-AVIP005'`); assert.strictEqual(sl1.stage, 'Quoted');
    await k2.w.terminate(); k2 = mkS(); await k2.send({ type: 'load' });
    assert.deepStrictEqual(await k2.send({ type: 'export' }), x1, 'sales: saved and loaded again');
    // the dashboard's Settings page: only a founder changes them; a blank is a real value
    const fu = { id: 'AVIP001', name: 'Atul Ujjawal', mobile: '7739876289', role: 'Founder', roles: { sales: 'Founder', expense: 'Admin' } };
    let stg = await k2.send({ type: 'settings', op: 'set', user: su, values: { cibil_min: '700' } }); assert.ok(stg.ok === false && /founder/.test(stg.error), JSON.stringify(stg));
    stg = await k2.send({ type: 'settings', op: 'set', user: fu, values: { cibil_min: '700', announcement: '' } }); assert.ok(stg.ok && stg.changed.length === 2, JSON.stringify(stg));
    stg = await k2.send({ type: 'settings', op: 'get' }); assert.ok(stg.ok && stg.settings.cibil_min === '700' && stg.settings.announcement === '', JSON.stringify(stg));
    assert.strictEqual((await askS('leads', {})).settings.cibil_min, '700');
    const tv = await askS('team', {}); assert.ok(tv.ok && tv.visits.length === 1 && /^\d+\/\d+\/\d{4}$/.test(tv.visits[0]['Visit Date']), JSON.stringify(tv).slice(0, 300));
    // a cash receipt made in the app: on the dashboard, printable, and deleted only through the founder's action
    const [[pre]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('sales_receipts')}`); assert.strictEqual(pre.n, 0);
    a = await askS('receipt', { number: 'RC-ST98-261130-01', at: Date.now(), name: 'Receipt Customer', mobile: '9000000007', address: 'Patna', amount: 12500, towards: 'Booking advance', visitNo: 'AVQ-ST-1' }); assert.ok(a.ok, 'receipt: ' + a.error);
    await ss.importSales(await k2.send({ type: 'export' }));
    const rcp = await sl.receipts({ q: 'Receipt Cust' });
    assert.ok(rcp.rows.length === 1 && Number(rcp.rows[0].amount) === 12500 && rcp.rows[0].received_by === 'Vicky Kumar' && rcp.rows[0].mobile === '9000000007' && rcp.people[0] === 'Vicky Kumar', JSON.stringify(rcp.rows));
    assert.strictEqual(v.rupeesInWords(12500), 'Rupees Twelve Thousand Five Hundred Only'); assert.strictEqual(v.rupeesInWords(199999), 'Rupees One Lakh Ninety Nine Thousand Nine Hundred Ninety Nine Only');
    const rrow = await sl.receipt('RC-ST98-261130-01');
    assert.ok(v.receiptPrintPage(rrow, { name: 'Co', address: 'A', contact: 'C', gstin: 'G' }).includes('Twelve Thousand Five Hundred') && v.receiptsPage({ f: {}, rows: rcp.rows, people: rcp.people, canDelete: true }).includes('/sales/receipts/delete?no=RC-ST98-261130-01') && v.deleteReceiptPage({ row: rrow, user: suser }).includes('Delete permanently'));
    assert.ok(v.receiptsCsv(rcp.rows).includes('RC-ST98-261130-01'));
    const dr = await k2.send({ type: 'deleteReceipt', number: 'RC-ST98-261130-01', by: 'Self Test' }); assert.ok(dr.ok && dr.wrote && dr.receipt.amount === 12500, 'delete receipt: ' + dr.error);
    assert.strictEqual((await k2.send({ type: 'deleteReceipt', number: 'RC-ST98-261130-01', by: 'x' })).ok, false);
    await ss.importSales(await k2.send({ type: 'export' }));
    assert.strictEqual((await sl.receipts({})).rows.length, 0);
    await ss.importSales(x1);
    // a founder removes the visit from the dashboard: gone, listed as deleted, and a phone sending it again changes nothing
    const dv = await k2.send({ type: 'deleteVisit', number: 'AVQ-ST-1', by: 'Self Test' }); assert.ok(dv.ok && dv.wrote, 'delete visit: ' + dv.error);
    assert.strictEqual((await k2.send({ type: 'deleteVisit', number: 'AVQ-ST-1', by: 'x' })).ok, false);
    a = await askS('visit', { number: 'AVQ-ST-1', visitDate: ex.today(), customer: 'Self Test', mobile: '9000000009', system: '3 kW', kwp: 3, finalPrice: 200000, leadStatus: 'Open' }); assert.ok(a.ok);
    await k2.w.terminate(); k2 = mkS(); await k2.send({ type: 'load' });
    const x3 = await k2.send({ type: 'export' });
    assert.strictEqual(x3.sheets.find((t) => t.name === 'Site Visits').rows.length, 1, 'only the header is left');
    assert.strictEqual(String(x3.sheets.find((t) => t.name === 'Leads').rows[1][20] || ''), '', 'the lead lost its link to the visit');
    const [dl2] = await db.pool.query(`SELECT cells FROM ${db.T('sales_rows')} WHERE sheet = 'Deleted Visits' ORDER BY row_no`); assert.strictEqual(dl2.length, 3, 'kept in Deleted Visits (header and the two removed)');
    assert.ok(v.deleteVisitPage({ row: { visit_no: 'A', visit_date: '2026-11-30', customer: '<x>', whatsapp: '', district: '', address: '', system_name: '', final_price: null, lead_status: 'Open', executive: '' }, calls: 2, user: suser }).includes('&lt;x&gt;'));
    await k2.w.terminate();
    const [[so2]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('sales_outbox')}`); assert.ok(so2.n >= 3, 'sales changes queued for the sheet');
    assert.ok(fs.readdirSync(fileDir).some((f) => f.endsWith('.dir.json')) && fs.readdirSync(fileDir).some((f) => /^F/.test(f) && !f.includes('.')), 'PDF on disk');
    fs.rmSync(fileDir, { recursive: true, force: true });
  }
  if (fs.existsSync(path.join(__dirname, 'gas/auth/Code.gs'))) { // the login service as a worker: logins, a founder's changes, saved to the database with a copy queued for the sheet
    const HU = ['Employee ID', 'Name', 'Mobile', 'Designation', 'Team', 'Status', 'Sales App Role', 'Installation App Role', 'Expense App Role', 'PIN', 'PIN Salt', 'Must Set PIN', 'Failed Attempts', 'Locked Until', 'Device ID', 'Last Login', 'Added On'];
    await db.pool.query(`DELETE FROM ${db.T('auth_rows')}`); await db.pool.query(`DELETE FROM ${db.T('auth_outbox')}`);
    await db.pool.query(`INSERT INTO ${db.T('auth_rows')} (sheet, row_no, cells) VALUES ?`, [[
      ['Users', 1, JSON.stringify(HU)],
      ['Users', 2, JSON.stringify(['AVIP001', 'Self Founder', 9800000001, 'CEO', 'Management', 'Active', 'Founder', '', 'Admin', 4826, '', true, 0, '', '', '', ''])],
      ['Login Log', 1, JSON.stringify(['Time', 'Mobile', 'App', 'Result', 'Device', 'Version'])]]]);
    const wa = new Worker(path.join(__dirname, 'gas/worker.js'), { workerData: { app: 'auth', scriptDir: path.join(__dirname, 'gas/auth'), testProps: { SECRET: 'self-test-secret', SERVER_KEY: 'avk_selftest' } } });
    let an = 0; const aw = new Map();
    wa.on('message', (m) => { const f = aw.get(m.id); aw.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m.result); });
    const sendA = (m) => new Promise((res, rej) => { const id = ++an; aw.set(id, [res, rej]); wa.postMessage(Object.assign({ id }, m)); });
    assert.strictEqual((await sendA({ type: 'load' })).sheets, 2);
    const askA = async (kind, body) => JSON.parse((await sendA({ type: 'post', body: JSON.stringify(Object.assign({ serverKey: 'avk_selftest', kind, app: 'expense' }, body)) })).text);
    let la = await askA('login', { mobile: '9800000001', pin: '4826' }); assert.ok(la.ok && la.mustSetPin, la.error);
    la = await askA('setPin', { token: la.token, newPin: '7391' }); assert.ok(la.ok, la.error);
    assert.ok((await askA('verify', { token: la.token })).ok);
    assert.strictEqual((await askA('login', { serverKey: 'wrong', mobile: '9800000001', pin: '7391' })).ok, false);
    let ad = await sendA({ type: 'authAdmin', kind: 'addUser', body: { byId: 'AVIP001', name: 'Self Added', mobile: '9800000002', pin: '0421', roles: { sales: 'Sales Executive' } } });
    assert.ok(ad.ok && ad.wrote && ad.result.person.id === 'AVIP002', ad.error);
    ad = await sendA({ type: 'authAdmin', kind: 'setAccess', body: { byId: 'AVIP002', id: 'AVIP001', active: false } }); assert.ok(ad.ok === false && /founder/.test(ad.error));
    ad = await sendA({ type: 'authAdmin', kind: 'directory', body: { byId: 'AVIP001' } }); assert.ok(ad.ok && !ad.wrote && ad.result.people.length === 2);
    assert.strictEqual((await sendA({ type: 'authAdmin', kind: 'erpExport', body: {} })).ok, false);
    if (/function deleteUser/.test(fs.readFileSync(path.join(__dirname, 'gas/auth/Code.gs'), 'utf8'))) { // a founder deletes a person who has left: only a disabled one, never oneself; the Employee ID is not given again
      let dl = await sendA({ type: 'authAdmin', kind: 'deleteUser', body: { byId: 'AVIP001', id: 'AVIP002' } }); assert.ok(dl.ok === false && /Disabled first/.test(dl.error), JSON.stringify(dl));
      dl = await sendA({ type: 'authAdmin', kind: 'deleteUser', body: { byId: 'AVIP001', id: 'AVIP001' } }); assert.ok(dl.ok === false && /yourself/.test(dl.error));
      dl = await sendA({ type: 'authAdmin', kind: 'addUser', body: { byId: 'AVIP001', name: 'Has Left', mobile: '9800000003', pin: '0421', roles: { expense: 'Member' } } }); assert.strictEqual(dl.result.person.id, 'AVIP003');
      const lt = await askA('login', { mobile: '9800000003', pin: '0421' }); assert.ok(lt.ok, lt.error);
      assert.ok((await sendA({ type: 'authAdmin', kind: 'setAccess', body: { byId: 'AVIP001', id: 'AVIP003', active: false } })).ok);
      dl = await sendA({ type: 'authAdmin', kind: 'deleteUser', body: { byId: 'AVIP002', id: 'AVIP003' } }); assert.ok(dl.ok === false && /founder/.test(dl.error), 'only a founder deletes');
      dl = await sendA({ type: 'authAdmin', kind: 'deleteUser', body: { byId: 'AVIP001', id: 'AVIP003' } }); assert.ok(dl.ok && dl.wrote && dl.result.deleted.mobile === '9800000003', JSON.stringify(dl));
      assert.strictEqual((await askA('login', { mobile: '9800000003', pin: '0421' })).ok, false, 'a deleted number cannot log in');
      assert.strictEqual((await askA('verify', { token: lt.token })).ok, false, 'a login from before the delete no longer counts');
      ad = await sendA({ type: 'authAdmin', kind: 'directory', body: { byId: 'AVIP001' } }); assert.ok(ad.result.people.length === 2 && !ad.result.people.some((x) => x.id === 'AVIP003'));
      dl = await sendA({ type: 'authAdmin', kind: 'addUser', body: { byId: 'AVIP001', name: 'Next Person', mobile: '9800000003', pin: '0421', roles: {} } }); assert.strictEqual(dl.result.person.id, 'AVIP004', 'the ID of a deleted person is not given again; the number is free');
      assert.ok((await sendA({ type: 'authAdmin', kind: 'setAccess', body: { byId: 'AVIP001', id: 'AVIP004', active: false } })).ok && (await sendA({ type: 'authAdmin', kind: 'deleteUser', body: { byId: 'AVIP001', id: 'AVIP004' } })).ok);
      const [dq] = await db.pool.query(`SELECT ops FROM ${db.T('auth_outbox')} ORDER BY seq`); assert.ok(dq.some((r) => /"del":/.test(typeof r.ops === 'string' ? r.ops : JSON.stringify(r.ops))), 'the sheet copy is told to remove the line');
      const dp = v.userDeletePage({ person: { id: 'AVIP009', name: 'Gone <b>', mobile: '9800000009', active: false }, user: { id: 'AVIP001', csrf: 'c' } });
      assert.ok(dp.includes('Delete for good') && dp.includes('Gone &lt;b&gt;') && !v.userDeletePage({ person: { id: 'AVIP009', name: 'X', mobile: '1', active: true }, user: { id: 'AVIP001', csrf: 'c' } }).includes('Delete for good'));
    }
    await wa.terminate();
    const [[ar]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('auth_rows')} WHERE sheet = 'Users'`); assert.strictEqual(ar.n, 3, 'the new person is saved');
    const [[ao]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('auth_outbox')}`); assert.ok(ao.n >= 3, 'changes queued for the sheet copy');
    const [[pr]] = await db.pool.query(`SELECT cells FROM ${db.T('auth_rows')} WHERE sheet = 'Users' AND row_no = 2`);
    const cellsA = typeof pr.cells === 'string' ? JSON.parse(pr.cells) : pr.cells; assert.ok(String(cellsA[9]).startsWith('#') && cellsA[11] === false, 'own PIN kept as a code');
    assert.ok(v.userEditPage({ person: ad.result.people[1], choices: ad.result.choices, user: { id: 'AVIP001', csrf: 'c' }, apps: dvApps, moved: true }).includes('Temporary PIN') && v.userAddPage({ choices: ad.result.choices, user: { csrf: 'c' }, apps: dvApps, f: {} }).includes('/users/add'));
    assert.ok(v.userEditPage({ person: ad.result.people[1], choices: ad.result.choices, user: { id: 'AVIP001', csrf: 'c' }, apps: dvApps, moved: true }).includes('data-prev="sales"') && v.userAddPage({ choices: ad.result.choices, user: { csrf: 'c' }, apps: dvApps, f: {} }).includes('/users/app.js'));
  }
  { // phones report themselves; the founders' Users page lists them beside each person's roles
    const dv = require('./devices');
    const g = { admin: async (m) => m.type === 'whoami' ? (m.token === 'good' ? { ok: true, user: { name: 'Self Test', mobile: '+91 98000 00098', role: 'Manager' } } : { ok: false, error: 'SESSION: Please login.' })
      : { ok: true, people: m.app === 'installation' ? [{ id: 'E1', name: 'Self Test', mobile: '9800000098', team: 'Sales', role: 'Sales' }] : [{ id: 'E1', name: 'Self Test', mobile: '9800000098', team: 'Sales', role: 'Manager' }, { id: 'E2', name: 'No Phone', mobile: '9800000097', team: 'Sales', role: 'Sales Executive' }] } };
    const msg = (o) => JSON.stringify(Object.assign({ key: 'k', kind: 'device', token: 'good', installId: 'i1', appVersion: '1.0.168', model: 'Redmi <b>', android: '13', perms: { location: true, camera: false, junk: true } }, o));
    assert.ok(dv.isReport(msg({})) && !dv.isReport('{"kind":"visit"}'));
    assert.strictEqual((await dv.report('sales', msg({ token: 'bad' }), g)).ok, false);
    assert.ok((await dv.report('sales', msg({}), g)).ok); assert.ok((await dv.report('sales', msg({ appVersion: '1.0.169' }), g)).ok);
    assert.ok((await dv.report('expense', msg({ appVersion: '1.0.9', installId: 'i2' }), g)).ok);
    const [[dn]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('app_devices')}`); assert.strictEqual(dn.n, 2, 'one line per app and phone');
    const tb = await dv.table({ sales: g, expense: g });
    const me = tb.people.find((p) => p.mobile === '9800000098');
    assert.ok(me && me.apps.sales.phones[0].version === '1.0.169' && me.apps.sales.phones[0].perms.camera === false && me.apps.sales.phones[0].perms.junk === undefined && me.apps.installation.phones.length === 0);
    assert.ok(dv.newer('1.0.168', '1.0.99') && !dv.newer('1.0.9', '1.0.10'));
    tb.status = (person) => dv.status(person, tb); assert.strictEqual(dv.summary(tb).people, tb.people.length);
    let page = v.usersPage(tb);
    assert.ok(page.includes('No Phone') && page.includes('Not on the one app yet') && page.includes('last used the old Sales app') && page.includes('Not opened yet'), 'only the old apps have reported');
    { // the one AVIP Solar app: its sections say "shell": "solar"; one status per person, permissions judged per section
      assert.ok((await dv.report('expense', msg({ shell: 'solar', appVersion: '1.0.121', installId: 'e1', perms: { location: true, camera: true, notifications: true } }), g)).ok);
      await db.pool.query(`UPDATE ${db.T('app_devices')} SET seen_at = seen_at - INTERVAL 1 DAY WHERE install_id = 'e1'`);
      assert.ok((await dv.report('sales', msg({ shell: 'solar', appVersion: '1.0.129', installId: 's1', model: 'Redmi <b>', perms: { location: true, locationAlways: false, camera: true, mic: true } }), g)).ok);
      const t2 = await dv.table({ sales: g, expense: g }); t2.oneLatest = '1.0.131'; t2.status = (person) => dv.status(person, t2);
      const m2 = t2.people.find((p) => p.mobile === '9800000098'); let st = dv.status(m2, t2);
      assert.ok(st.app === 'pending' && st.phone.version === '1.0.129' && st.offs.join() === 'locationAlways' && st.perms.notifications === true && st.attention && st.sections.length === 4 && st.last.expense < st.last.sales, JSON.stringify(st));
      t2.oneLatest = '1.0.129'; st = dv.status(m2, t2); assert.strictEqual(st.app, 'latest');
      delete m2.apps.sales; st = dv.status(m2, t2); assert.ok(!st.off && st.perms.mic === undefined, 'a section the person no longer has does not count');
      const t3 = await dv.table({ sales: g, expense: g }); t3.oneLatest = '1.0.129'; t3.status = (person) => dv.status(person, t3);
      const sm = dv.summary(t3); assert.ok(sm.latest === 1 && sm.off === 1 && sm.attention === 1 && sm.notOpened === 1 && sm.expected === 2, JSON.stringify(sm));
      page = v.usersPage(Object.assign(t3, { f: '', sec: '' }));
      assert.ok(page.includes('Redmi &lt;b&gt;') && page.includes('1 permission off') && page.includes('Allow all the time') && page.includes('latest version 1.0.129') && page.includes('1 <span style="font-size:14px">of 2</span>'));
      assert.ok(!v.usersPage(Object.assign(t3, { f: 'permoff' })).includes('No Phone') && !v.usersPage(Object.assign(t3, { f: '', sec: 'installation' })).includes('No Phone'));
    }
  }
  { // the home page: every query runs, for a manager and for a founder
    const hm = require('./home'), noInv = async () => ({ ok: true, list: { invoices: [{ number: 'X', date: Date.now(), total: 1000, cancelled: false }] } });
    const g2 = { auth: { isMaster: () => true, admin: async () => { throw new Error('no'); } }, sales: { admin: async (m) => ({ ok: true, people: [] }) }, expense: { admin: async () => ({ ok: true, people: [] }) } };
    const mgr = await hm.data({ id: 'E1', name: 'Self Test', expense: true, sales: true, admin: false, role: 'Approver', backend: false }, g2, noInv);
    assert.ok(mgr.kpis.length === 4 && mgr.quotes === null && mgr.quick.length === 4, 'manager home');
    const fnd = await hm.data({ id: 'E1', name: 'Self Test', expense: true, sales: true, admin: true, role: 'Admin', backend: false }, g2, noInv);
    assert.ok(fnd.kpis.length === 3 && fnd.quotes && fnd.money.length === 7 && fnd.quick.length === 5, 'founder home');
    assert.ok(v.homePage(Object.assign({ user: { name: 'Self Test' } }, fnd)).includes("Today's work"));
    for (const p of ['today', 'week']) { const d = await hm.data({ id: 'E1', name: 'Self Test', expense: true, sales: true, admin: true }, g2, noInv, p); assert.ok(d.per.key === p && d.per.from <= ex.today() && d.per.to >= ex.today() && v.homePage(Object.assign({ user: { name: 'S' } }, d)).includes('aria-current="true"'), 'home ' + p); }
    { const ac = require('./accounts-circle'), was = ac.read; ac.read = async () => ({ customers: [], invoices: [{ date: ex.today(), total: 250000 }, { date: '2020-01-01', total: 1 }] });
      try { assert.deepStrictEqual((await hm.data({ id: 'E1', name: 'S', expense: true, sales: true, admin: true }, g2, noInv, 'today')).kpis[3], ['₹2.5 L', 'B2B sales', '1 invoice']); } finally { ac.read = was; } }
    assert.strictEqual((await hm.data({ name: 'S', role: 'Accounts', expense: true }, g2, noInv)).kpis.length, 3, 'accounts home');
    assert.ok((await sl.leads({ exec: '(not assigned)' })).every((r) => !r.executive));
  }
  { // B2B Price Offer: copy from the sheet's shape, edit, review, publish, discard; the app's feed keeps the sheet's exact shape
    const pr = require('./prices');
    const head = pr.COLS.map((c) => '"' + c[0] + '"').join(',');
    const line = (i, rate, extra) => ['Panels | P' + i + ' | Adani', 'Panels', 'panel', 'P' + i, 'Adani', '600 Wp', 'Panel', rate, 'Per Wp', '600', '5', '1', rate ? 'Yes' : 'No', '', 'P' + i, ''].concat(extra || []).slice(0, 16).map((x) => '"' + x + '"').join(',');
    const csv = [head, line(1, '25.25'), line(2, '23'), line(3, ''), line(4, '24.5'), line(5, '26'), '"Cables | 4 mm (200m) | Finolex","Cables","cable","4 mm (200m)","Finolex","","Roll","12000","Per Unit","","18","1","Yes","","4 mm (200m)",""'].join('\n') + '\n';
    const first = pr.fromSheet(csv, '"a","b","c","d"\n"Panels","","85414300","x"\n');
    assert.strictEqual(pr.pricesCsv(first), csv, 'the feed has the sheet tab\'s exact shape');
    assert.strictEqual(await pr.latest(), null);
    // (the import itself reads Google; here the same steps with the copy above)
    await db.pool.query(`DELETE FROM ${db.T('price_cats')}`);
    const fsOrig = global.fetch; global.fetch = async (u) => ({ ok: true, text: async () => (String(u).includes('HSN') ? '"a","b","c","d"\n"Panels","","85414300","x"\n' : csv) });
    let r; try { r = await pr.importFromSheet('Self Test'); } finally { global.fetch = fsOrig; }
    assert.ok(r.ok && r.items === 6 && r.hsn === 1, 'import: ' + JSON.stringify(r));
    assert.strictEqual((await pr.importFromSheet('Self Test')).ok, false, 'not imported twice');
    assert.strictEqual((await pr.pending()).length, 0); assert.strictEqual((await pr.cats()).length, 2);
    assert.strictEqual((await pr.publish('Self Test')).ok, false, 'nothing to publish');
    r = await pr.apply({ op: 'set', pid: 'Panels | P2 | Adani', field: 'rate', value: 'abc' }, 'Self Test').catch((e) => e); assert.ok(r instanceof Error);
    r = await pr.apply({ op: 'set', pid: 'Panels | P2 | Adani', field: 'rate', value: '23.50' }, 'Self Test'); assert.strictEqual(r.item.rate, '23.5');
    await assert.rejects(pr.apply({ op: 'set', pid: 'Panels | P2 | Adani', field: 'pid', value: 'x' }, 'Self Test'));
    await assert.rejects(pr.apply({ op: 'set', pid: 'nope', field: 'rate', value: '1' }, 'Self Test'));
    r = await pr.apply({ op: 'set', pid: 'Panels | P3 | Adani', field: 'spec', value: '610 Wp' }, 'Self Test'); assert.strictEqual(r.item.wp, '610');
    r = await pr.apply({ op: 'add', category: 'Panels', after: 'Panels | P1 | Adani', pack: true }, 'Self Test'); assert.ok(r.item.pack === 'Pallet' && /Pallet Rate/.test(r.item.product) && r.item.pid !== 'Panels | P1 | Adani');
    const packPid = r.item.pid; await pr.apply({ op: 'set', pid: packPid, field: 'min_qty', value: '36' }, 'Self Test'); await pr.apply({ op: 'set', pid: packPid, field: 'rate', value: '25' }, 'Self Test');
    let its = await pr.items(); assert.strictEqual(its[1].pid, packPid, 'a pack line sits under its product');
    r = await pr.apply({ op: 'add', category: 'Cables' }, 'Self Test'); assert.strictEqual(r.item.gst, '18'); its = await pr.items(); assert.strictEqual(its[its.length - 1].pid, r.item.pid);
    await pr.apply({ op: 'del', pid: 'Panels | P5 | Adani' }, 'Self Test');
    await assert.rejects(pr.apply({ op: 'cat', name: 'Panels' }, 'Self Test')); r = await pr.apply({ op: 'cat', name: 'Batteries', gst: '18' }, 'Self Test'); assert.strictEqual(r.category.name, 'Batteries');
    const pend = await pr.pending(); assert.deepStrictEqual(pend.map((c) => c.kind).sort(), ['change', 'change', 'new', 'new', 'removed']);
    // partners still see the first list
    assert.strictEqual(pr.pricesCsv((await pr.latest()).data), csv);
    assert.ok(v.pricesReviewPage({ user, pub: await pr.latest(), changes: pend }).includes('Publish 5 changes'));
    r = await pr.publish('Self Test'); assert.ok(r.ok && r.changes === 5);
    const now = pr.pricesCsv((await pr.latest()).data);
    assert.ok(now.includes('"23.5"') && now.includes('"36"') && !now.includes('P5') && (await pr.pending()).length === 0);
    // a change thrown away
    await pr.apply({ op: 'set', pid: 'Panels | P1 | Adani', field: 'rate', value: '99' }, 'Self Test'); assert.strictEqual((await pr.pending()).length, 1);
    assert.ok((await pr.discard()).ok); assert.strictEqual((await pr.pending()).length, 0); assert.strictEqual((await pr.items())[0].rate, '25.25');
    await assert.rejects(pr.saveHsn([{ category: 'Panels', code: '85' }])); assert.strictEqual(await pr.saveHsn([{ category: 'Panels', code: '85414300' }, { category: 'Cables', word: 'DC', code: '85444999' }, {}]), 2);
    assert.strictEqual((await pr.pending())[0].kind, 'hsn');
    const hist = await pr.history(5); assert.ok(hist.length === 2 && hist[0].n === 5 && hist[1].changes[0].kind === 'import');
    assert.ok(v.pricesHistoryPage({ rows: hist }).includes('Copied from the Google Sheet') && v.pricesHsnPage({ user, rows: await pr.hsn(), cats: ['Panels', 'Cables'] }).includes('85444999'));
    // a line can be moved inside its category, a loose rate added, and a line typed again keeps the ID partners' stock and photos know
    its = await pr.items(); const a0 = its[0].pid, a1 = its[1].pid;
    r = await pr.apply({ op: 'move', pid: a0, dir: 1 }, 'Self Test'); assert.ok(r.moved && r.swapped === a1); its = await pr.items(); assert.ok(its[0].pid === a1 && its[1].pid === a0);
    assert.strictEqual((await pr.apply({ op: 'move', pid: a1, dir: -1 }, 'Self Test')).moved, false); await pr.apply({ op: 'move', pid: a0, dir: -1 }, 'Self Test');
    r = await pr.apply({ op: 'add', category: 'Cables', after: 'Cables | 4 mm (200m) | Finolex', pack: 'loose' }, 'Self Test'); assert.ok(r.item.product === '4 mm (per mtr)' && r.item.unit === 'Mtr' && r.item.pack === 'Loose', JSON.stringify(r.item));
    await pr.apply({ op: 'del', pid: 'Panels | P4 | Adani' }, 'Self Test'); r = await pr.apply({ op: 'add', category: 'Panels', after: 'Panels | P1 | Adani', pack: true }, 'Self Test');
    await pr.apply({ op: 'set', pid: r.item.pid, field: 'product', value: 'P4' }, 'Self Test'); await pr.apply({ op: 'set', pid: r.item.pid, field: 'rate', value: '24' }, 'Self Test'); assert.notStrictEqual(r.item.pid, 'Panels | P4 | Adani');
    assert.ok((await pr.publish('Self Test')).ok); its = (await pr.latest()).data.items; assert.ok(its.some((x) => x.pid === 'Panels | P4 | Adani' && x.rate === '24') && !its.some((x) => x.pid === r.item.pid), 'the old ID came back');
    assert.strictEqual(await pr.repair(), 0); assert.strictEqual((await pr.pending()).length, 0);
    assert.strictEqual(pr.appRow({ pack: 'Pallet', rate_basis: 'Per Wp', min_qty: '31', notes: 'Pallet of 27 panels', rate: '1', in_stock: 1 })[13], 'Pallet of 31 panels');
    { // a category gets another name: its products keep their IDs, its HSN codes and the stock list follow, a discard gives the old name back in its old place
      const before = await pr.items(), ids = before.map((x) => x.pid).join();
      await assert.rejects(pr.apply({ op: 'catname', name: 'Panels', to: 'cables' }, 'Self Test'), /already a category/); await assert.rejects(pr.apply({ op: 'catname', name: 'Panels', to: ' ' }, 'Self Test')); await assert.rejects(pr.apply({ op: 'catname', name: 'Nope', to: 'X' }, 'Self Test'));
      const places = (await pr.cats()).map((c) => c.name);
      r = await pr.apply({ op: 'catname', name: 'Panels', to: 'Solar Panels' }, 'Self Test'); assert.ok(r.category.name === 'Solar Panels' && r.from === 'Panels');
      const nw = await pr.items(); assert.ok(nw.map((x) => x.pid).join() === ids && !nw.some((x) => x.category === 'Panels') && (await pr.hsn()).some((h) => h.category === 'Solar Panels' && h.code === '85414300'));
      assert.ok((await pr.latest()).data.items.some((x) => x.category === 'Panels'), 'partners see it only after the publish');
      assert.ok((await pr.discard()).ok); assert.deepStrictEqual((await pr.cats()).map((c) => c.name), places); assert.strictEqual((await pr.pending()).length, 0);
      await db.pool.query('REPLACE INTO selftest_stock_current (pid, category, product, qty) VALUES (?,?,?,1)', [before[0].pid, 'Panels', 'P1']);
      await pr.apply({ op: 'catname', name: 'Panels', to: 'PANELS' }, 'Self Test'); assert.ok((await pr.publish('Self Test')).ok);
      const [[sc]] = await db.pool.query('SELECT category FROM selftest_stock_current WHERE pid = ?', [before[0].pid]); assert.strictEqual(sc.category, 'PANELS');
      await pr.apply({ op: 'catname', name: 'PANELS', to: 'Panels' }, 'Self Test'); assert.ok((await pr.publish('Self Test')).ok); assert.strictEqual(await pr.repair(), 0);
      await db.pool.query('DELETE FROM selftest_stock_current');
    }
    { // the brochure: cards by product and brand, a pallet line joins its size, a line without a rate is left out
      const br = require('./brochure'), pubB = await pr.latest();
      const one = (pid, product, spec, rate, pack, min) => ({ pid, category: 'Panels', product, brand: 'Adani', spec, rate, rate_basis: 'Per Wp', gst: '5', min_qty: min || '1', pack: pack || '', in_stock: 1 });
      const cs = br.cards([one('a', 'Topcon', '625 Wp', '25.25'), one('b', 'Topcon - Pallet Rate', '625 Wp', '25', 'Pallet', '36'), one('c', 'Topcon', '630 Wp', ''), one('d', 'Topcon', '640 Wp', '26')], { d: { on: false, manual: 0 }, a: { on: false, manual: 0 } }, [{ pid: 'a', url: 'https://x.example/p.jpg', product: 'Topcon', brand: 'Adani' }]);
      assert.ok(cs.length === 1 && cs[0].cards.length === 1 && cs[0].cards[0].lines.length === 2 && cs[0].cards[0].lines[0].pallet.qty === '36' && !cs[0].cards[0].lines[1].pallet && !cs[0].cards[0].inStock && cs[0].cards[0].photo && cs[0].gst === '5', JSON.stringify(cs));
      const made = await br.latest({ items: pubB.data.items, stock: {}, photos: [], updated: br.dmy(pubB.at), ownFile: () => null });
      assert.ok(made.buf.slice(0, 5).toString() === '%PDF-' && made === await br.latest({ items: pubB.data.items, stock: {}, photos: [], updated: br.dmy(pubB.at), ownFile: () => null }) && /^\d{2}-[A-Z][a-z]{2}-\d{4}$/.test(br.dmy(pubB.at)), 'brochure');
      assert.ok(v.pricesOfferPage({ data: pubB.data, at: pubB.at }).includes('/price-list.pdf'));
    }
    assert.ok(v.pricesOfferPage({ data: (await pr.latest()).data, at: (await pr.latest()).at }).includes('B2B Price Offer') && v.pricesPage({ user, pub: await pr.latest(), count: 7, cats: 2 }).includes('/prices/app.js') && v.pricesPage({ user, pub: null }).includes('/prices/import'));
    { // the franchisee's rate: typed like a rate, reviewed and published with the list, thrown away with it, and never in the app's 16 columns
      const fp = (await pr.items())[0].pid, fr = async () => (await pr.items()).find((x) => x.pid === fp).rate_fr;
      await pr.publish('Self Test');
      await assert.rejects(pr.apply({ op: 'set', pid: fp, field: 'rate_fr', value: 'abc' }, 'Self Test'));
      assert.strictEqual((await pr.apply({ op: 'set', pid: fp, field: 'rate_fr', value: '24,000.5' }, 'Self Test')).item.rate_fr, '24000.5');
      const pf = (await pr.pending()).filter((c) => c.field === 'rate_fr'); assert.ok(pf.length === 1 && pf[0].label === 'Franchisee rate' && pf[0].from === '' && pf[0].to === '24000.5', JSON.stringify(pf));
      assert.ok((await pr.publish('Self Test')).ok); assert.strictEqual((await pr.latest()).data.items.find((x) => x.pid === fp).rate_fr, '24000.5');
      const feed = pr.pricesCsv((await pr.latest()).data); assert.ok(!feed.includes('24000.5') && feed.split('\n')[0].split(',').length === 16);
      await pr.apply({ op: 'set', pid: fp, field: 'rate_fr', value: '' }, 'Self Test'); assert.strictEqual(await fr(), '');
      assert.ok((await pr.discard()).ok); assert.strictEqual(await fr(), '24000.5');
    }
  }
  { // Installation: a founder deletes a site and brings it back; others only read the list
    const IS = require('./install-sites');
    const who = { f: { name: 'Atul', roles: { sales: 'Founder', installation: 'Manager' } }, a: { name: 'Adm', roles: { expense: 'Admin' } }, m: { name: 'Mgr', roles: { sales: 'Manager', installation: 'Manager' } } };
    const askI = (o) => IS.handle(JSON.stringify(o), { verify: async (app, t) => (app === 'installation' && who[t]) || null });
    assert.ok(!(await askI({ kind: 'removed', token: 'zz' })).ok && !(await IS.handle('{', {})).ok);
    assert.ok(/Only a founder/.test((await askI({ kind: 'delete', token: 'm', siteId: 'S261226-001' })).error));
    let r = await askI({ kind: 'delete', token: 'f', siteId: 'S261226-001', customer: "O'Neil <b>", status: 'Draft' }); assert.ok(r.ok && r.founder && r.removed.length === 1 && r.removed[0].id === 'S261226-001' && r.removed[0].by === 'Atul');
    assert.strictEqual((await askI({ kind: 'delete', token: 'a', siteId: 'S261226-001' })).removed.length, 1, 'twice is once');
    r = await askI({ kind: 'removed', token: 'm' }); assert.ok(r.ok && !r.founder && r.removed.length === 1);
    assert.ok(!(await askI({ kind: 'delete', token: 'f', siteId: '' })).ok && !(await askI({ kind: 'restore', token: 'm', siteId: 'S261226-001' })).ok);
    assert.strictEqual((await askI({ kind: 'restore', token: 'a', siteId: 'S261226-001' })).removed.length, 0);
  }
  { // Accounts and the Solar Circle app: the app's B2B customers are parties, and its tax invoices count in their account
    const A = require('./accounts'), AC = require('./accounts-circle'), AV = require('./accounts-views'), n0 = (await A.parties()).length;
    const own=await A.saveParty({kind:'Customer',name:'Kriti Enterprises',state:'10',mobile:'9000000005'},'T');
    const d=AC.shape([
     {'Surya Saathi Company':'M/S Gopal Battery Center','Contact Person':'Gautam Kumar',Mobile:'9000000001','GST No':'10AWXPK3302J1ZM',City:'Vaishali'},
     {'Surya Saathi Company':'Kriti Enterprises','Contact Person':'',Mobile:9000000005,'GST No':'10ASEPC5802A1ZV',City:'Patna'},
     {'Surya Saathi Company':'Green Way Energy LLP','Contact Person':'',Mobile:'9000000003','GST No':'',City:''},
     {'Surya Saathi Company':'','Contact Person':'',Mobile:'',  'GST No':'',City:''}],
     [{'Invoice No':'AVC/1','Invoice Date':new Date(Date.UTC(2026,11,20,20,0,0)),Status:'Issued',Customer:'M/S Gopal Battery Center',Mobile:'9000000001',GSTIN:'10AWXPK3302J1ZM','Invoice Total':118000,'Amount Received':50000},
      {'Invoice No':'AVC/2','Invoice Date':new Date(Date.UTC(2026,11,21,5,0,0)),Status:'Cancelled',Customer:'M/S Gopal Battery Center',Mobile:'9000000001',GSTIN:'10AWXPK3302J1ZM','Invoice Total':999,'Amount Received':0},
      {'Invoice No':'AVC/3','Invoice Date':new Date(Date.UTC(2026,11,22,5,0,0)),Status:'Issued',Customer:'Walk in Traders',Mobile:'9000000009',GSTIN:'','Invoice Total':'2,360','Amount Received':''}]);
    assert.strictEqual(d.customers.length,3);assert.strictEqual(d.invoices.length,2);assert.strictEqual(d.invoices[0].date,'2026-12-21');
    AC._set(d);
    assert.strictEqual(await AC.sync(),3);assert.strictEqual(await AC.sync(),0,'a second look adds nobody');
    let rows=await AC.addTo(await A.parties());
    assert.strictEqual(rows.length,n0+4);
    const k=rows.find(r=>r.id===own);assert.ok(k.mobile==='9000000005'&&(k.gstin==='10ASEPC5802A1ZV'),'the party that was there is kept and filled');
    const g=rows.find(r=>r.name==='M/S Gopal Battery Center');assert.ok(g&&g.app===1&&Number(g.billed)===118000&&Number(g.got)===50000&&g.balance===68000&&g.place==='Vaishali',JSON.stringify(g));
    const w=rows.find(r=>r.name==='Walk in Traders');assert.ok(w&&w.balance===2360&&w.state==='10');
    const st=await A.statement(g.id,'','',await AC.entries(g.id));assert.ok(st.rows.length===2&&st.closing===68000&&st.rows[0].kind==='Tax invoice (app)'||st.rows[1].kind==='Tax invoice (app)',JSON.stringify(st.rows));
    assert.ok(AV.partiesPage({rows,q:'',kind:''}).includes('incl. 1 from the app')&&AV.statementPage({st,from:'',to:''}).includes('/circle/invoices?no=AVC%2F1'));
    AC._set(null);assert.strictEqual((await AC.addTo(await A.parties())).length,n0+4);assert.deepStrictEqual(await AC.entries(g.id),[]);
  }
  { // Sales systems: the sheet tab's shape in, edits, review, publish; the app's feed keeps the sheet tab's shape
    const sy = require('./systems');
    const sheet = '"Ongrid Residential Solar Project",,,\n"Category Name","2 kw Saathi","3 kw Smart",""\n"Panel Brand","Adani","Microtek",""\n"DCR Panel Wattage","540","600",""\n"No. of Panels","4","5",""\n"Non-DCR Panel Wattage","","",""\n"No. of Panels","","",""\n"Total No. of Panels","4","5",""\n"Total Panel Wattage","2,160","3,000",""\n"Best Price (GST Incl.)","₹110,265","₹185,470",""\n"Maximum Discount","0","5,000",""\n';
    const t0 = sy.fromCsv(sheet);
    assert.ok(t0.cols.length === 2 && t0.rows.length === 9 && t0.rows[7].cells[1] === '185470' && t0.rows[6].calc === 1 && t0.rows[6].cells[0] === '2,160', 'sheet tab read');
    assert.ok(sy.csvOf(t0).includes('"Category Name","2 kw Saathi","3 kw Smart"') && sy.csvOf(t0).includes('"Best Price (GST Incl.)","110265","185470"'));
    assert.strictEqual(await sy.latest(), null);
    const fsOrig = global.fetch; global.fetch = async () => ({ ok: true, status: 200, text: async () => sheet });
    let r; try { r = await sy.importFromSheet('Self Test'); } finally { global.fetch = fsOrig; }
    assert.ok(r.ok && r.ongrid === 2 && r.hybrid === 2 && !(await sy.importFromSheet('x')).ok && (await sy.pending()).length === 0);
    r = await sy.apply({ tab: 'ONGRID', op: 'cell', r: 7, c: 1, value: '₹1,90,000' }, 'Self Test'); assert.strictEqual(r.tab.rows[7].cells[1], '190000');
    r = await sy.apply({ tab: 'ONGRID', op: 'cell', r: 2, c: 0, value: '5' }, 'Self Test'); assert.ok(r.tab.rows[5].cells[0] === '5' && r.tab.rows[6].cells[0] === '2,700', 'totals follow');
    await assert.rejects(sy.apply({ tab: 'ONGRID', op: 'cell', r: 6, c: 0, value: '1' }, 'x')); await assert.rejects(sy.apply({ tab: 'ONGRID', op: 'cell', r: 7, c: 0, value: 'abc' }, 'x'));
    await assert.rejects(sy.apply({ tab: 'ONGRID', op: 'colname', c: 0, value: '3 KW smart' }, 'x')); await assert.rejects(sy.apply({ tab: 'ONGRID', op: 'delrow', r: 7 }, 'x'));
    r = await sy.apply({ tab: 'ONGRID', op: 'addcol', c: 1 }, 'Self Test'); assert.ok(r.tab.cols.length === 3 && r.tab.cols[2].name === '3 kw Smart (copy)' && r.tab.cols[2].hidden === 1 && r.tab.rows[7].cells[2] === '190000');
    await sy.apply({ tab: 'ONGRID', op: 'colname', c: 2, value: '5 kw Smart' }, 'Self Test'); await sy.apply({ tab: 'HYBRID', op: 'hide', c: 0, on: 1 }, 'Self Test');
    assert.ok(!sy.csvOf((await sy.latest()).data.tabs.ONGRID).includes('190000'), 'the team sees nothing before a publish');
    const pend = await sy.pending(); assert.ok(pend.length === 6 && pend.some((c) => c.kind === 'new system' && c.system === '5 kw Smart') && pend.some((c) => c.row === 'Shown to the team'), JSON.stringify(pend));
    const user = { csrf: 'x', name: 'Self Test' };
    assert.ok(v.salesSystemsReviewPage({ user, pub: await sy.latest(), changes: pend }).includes('Publish 6 changes') && v.salesSystemsPage({ user, pub: null }).includes('/prices/systems/import'));
    r = await sy.publish('Self Test'); assert.ok(r.ok && r.changes === 6 && (await sy.pending()).length === 0 && !(await sy.publish('x')).ok);
    const feed = sy.csvOf((await sy.latest()).data.tabs.ONGRID); assert.ok(feed.includes('"190000"') && !feed.includes('5 kw Smart'), 'a hidden system is not in the feed');
    assert.ok(!sy.csvOf((await sy.latest()).data.tabs.HYBRID).includes('2 kw Saathi'));
    await sy.apply({ tab: 'ONGRID', op: 'delcol', c: 0 }, 'Self Test'); assert.strictEqual((await sy.pending())[0].kind, 'removed system'); await sy.discard(); assert.strictEqual((await sy.working()).tabs.ONGRID.cols.length, 3);
    { // Aatta Chakki: the third list. A copy published before it existed gets it empty; it has no DCR split and its own feed
      assert.ok(sy.byFeed('chakki').key === 'CHAKKI' && sy.byFeed('hybrid').key === 'HYBRID' && !sy.byFeed('x'));
      await db.pool.query(`UPDATE ${db.T('sales_systems')} SET data = JSON_REMOVE(data, '$.tabs.CHAKKI')`);
      const old = await sy.latest(); assert.ok(old.data.tabs.CHAKKI.cols.length === 0 && old.data.tabs.CHAKKI.rows.length === 16 && (await sy.pending()).length === 0, 'an older copy gets the empty list, with nothing to publish');
      assert.ok(!sy.csvOf(old.data.tabs.CHAKKI).includes('kw'));
      let c = await sy.apply({ tab: 'CHAKKI', op: 'addcol' }, 'Self Test'); await sy.apply({ tab: 'CHAKKI', op: 'colname', c: 0, value: '10 kw Chakki 7.5 HP' }, 'Self Test');
      await sy.apply({ tab: 'CHAKKI', op: 'cell', r: 2, c: 0, value: '670' }, 'Self Test'); c = await sy.apply({ tab: 'CHAKKI', op: 'cell', r: 3, c: 0, value: '15' }, 'Self Test');
      assert.ok(c.tab.rows[4].calc === 1 && c.tab.rows[4].cells[0] === '10,050', 'panel wattage total without the DCR split');
      await sy.apply({ tab: 'CHAKKI', op: 'cell', r: 14, c: 0, value: '6,50,000' }, 'Self Test'); await sy.apply({ tab: 'CHAKKI', op: 'hide', c: 0, on: 0 }, 'Self Test');
      const pc = await sy.pending(); assert.ok(pc.length === 1 && pc[0].tab === 'Aatta Chakki' && pc[0].kind === 'new system' && pc[0].to === '650000', JSON.stringify(pc));
      assert.ok((await sy.publish('Self Test')).ok); const cf = sy.csvOf((await sy.latest()).data.tabs.CHAKKI);
      assert.ok(cf.includes('"Particulars","10 kw Chakki 7.5 HP"') && cf.includes('"Best Price (GST Incl.)","650000"') && cf.includes('"Total Panel Wattage","10,050"'), cf);
    }
    const hist = await sy.history(5); assert.ok(hist.length === 3 && hist[1].n === 6 && v.salesSystemsHistoryPage({ rows: hist }).includes('Copied from the Google Sheet'));
    assert.ok(v.salesSystemsPage({ user, pub: await sy.latest(), counts: [{ key: 'ONGRID', label: 'On-grid', n: 3 }, { key: 'HYBRID', label: 'Hybrid', n: 2 }] }).includes('/prices/systems/app.js'));
  }
  { // Sales documents and "Bring every setting here": the sheet's tabs are no longer needed
    const sd = require('./salesdocs'), as = require('./appsettings');
    assert.strictEqual(sd.csvOf(await sd.list()), '"Title","Category","Link","Note","Active"\n');
    await assert.rejects(sd.save([{ title: 'X', link: 'paste link here' }], 'Self Test'));
    assert.strictEqual(await sd.save([{ title: 'Company Profile', category: 'Brochure', link: 'https://drive.google.com/file/d/abc/view', note: 'Show customers', active: true }, { title: '', link: '' }, { title: 'Old card', link: 'https://x.in/a.pdf', active: false }], 'Self Test'), 2);
    const l = await sd.list(); assert.ok(l.length === 2 && l[1].category === 'General' && l[1].active === 0 && sd.csvOf(l).includes('"Company Profile","Brochure","https://drive.google.com/file/d/abc/view","Show customers","Yes"'));
    assert.ok(v.salesDocsPage({ user: { csrf: 'x' }, rows: l }).includes('name="title_4"'));
    const sheet = { email: 'contact@avipsolar.in', gst_goods_share: '70', sqft_per_kw: '100', q_terms_1: 'Price includes GST', phone: '+91 1' }, cur = as.current({ phone: '+91 92881 76289' }, sheet);
    const vals = as.fromSheet(cur); assert.deepStrictEqual(vals, { email: 'support@avipsolar.in', gst_goods_share: '70', sqft_per_kw: '100', q_terms_1: 'Price includes GST' });
    const pg = (c) => v.settingsPage({ user: { csrf: 'x' }, groups: as.GROUPS, salesOn: true, expenseOn: false, cur: c, sheetOk: true });
    assert.ok(pg(cur).includes('4 settings still come') && pg(cur).includes('value="bring"') && !pg(as.current(Object.assign({ phone: 'x' }, vals), sheet)).includes('value="bring"'));
  }
  { // Bihar Solar Circle: stock and product photos, asked for by the app's Google script with its key; the sheet's tabs are copied once
    const ci = require('./circle');
    const g = (cols, rows) => '/*O_o*/\ngoogle.visualization.Query.setResponse(' + JSON.stringify({ table: { cols: cols.map((l) => ({ label: l })), rows: rows.map((r) => ({ c: r.map((x) => (x === null ? null : { v: x })) })) } }) + ');';
    const PC = ['Product ID', 'Photo URL', 'Preview', 'Category', 'Product', 'Brand', 'In Price List', 'Updated By', 'Updated On'];
    const tabs = { counts: g(['Count ID', 'Counted On', 'Counted By', 'Godown', 'Product ID', 'Category', 'Product', 'Unit', 'Qty', 'Last Qty', 'Difference', 'Note'], [['SC-1', 'Date(2026,10,19,16,27,0)', 'Pankaj', 'Chirora, Patna', 'P | A', 'P', 'A 625', 'Panel', 6, null, null, null]]),
      current: g(['Product ID', 'Category', 'Product', 'Unit', 'Qty', 'Min Level', 'Last Counted', 'Counted By', 'Count ID', 'Note'], [['P | A', 'P', 'A 625', 'Panel', 6, 2, 'Date(2026,10,19,16,27,0)', 'Pankaj', 'SC-1', null]]),
      photos: g(PC, [['Panels | P1 | Adani', 'https://drive.google.com/file/d/abcdefghijklmnopqrstuvwx/view', null, 'Panels', 'P1', 'Adani', 'Yes', 'X', null], ['Panels | P2 | Adani', null, null, 'Panels', 'P2', 'Adani', 'Yes', null, null]]) };
    assert.throws(() => ci.tabRows(g(['Product', 'x'], [['a', 'b']]), 'Count ID'));
    const key = await ci.key(); assert.ok(key.length >= 40 && key === await ci.key());
    assert.strictEqual((await ci.handle(JSON.stringify({ key: 'x', kind: 'stockStatus' }))).error, 'unauthorised');
    assert.strictEqual(await ci.moved(), 0);
    assert.deepStrictEqual(await ci.load(tabs), { counts: 1, current: 1, photos: 1 }); assert.ok(await ci.moved());
    const ask = async (kind, circle, d) => ci.handle(JSON.stringify({ key, kind, user: { name: circle === 'Founder' ? 'Atul' : 'Ravi', mobile: circle === 'Founder' ? '9000000001' : '9000000002', circle }, d: d || {} }));
    let s = await ask('stockStatus', 'Dispatch');
    assert.ok(s.ok && s.current[0].qty === 6 && s.current[0].min === 2 && s.current[0].lastCounted === Date.UTC(2026, 10, 19, 10, 57, 0) && s.history[0].id === 'SC-1', JSON.stringify(s));
    s = await ask('stockStatus', 'Sales Executive'); assert.ok(s.current[0].qty === 1 && s.current[0].min === null);
    assert.ok(/NOACCESS/.test((await ask('stockStart', 'Sales Executive')).error));
    const st = await ask('stockStart', 'Dispatch'); assert.ok(st.ok && /^SC-\d{6}-\d{4}$/.test(st.draft.id), JSON.stringify(st));
    assert.ok(/BUSY/.test((await ask('stockStart', 'Founder')).error) && /BUSY/.test((await ask('stockSubmit', 'Founder', { items: [{ id: 'P | A', qty: 1 }] })).error));
    assert.ok(/EMPTY/.test((await ask('stockSubmit', 'Dispatch', { items: [] })).error));
    const sub = await ask('stockSubmit', 'Dispatch', { countId: st.draft.id, items: [{ id: 'P | A', category: 'P', name: 'A 625', unit: 'Panel', qty: 1, note: 'sold' }, { id: 'C | New', category: 'C', name: 'New', unit: 'Pc', qty: 4 }] });
    assert.ok(sub.ok && sub.saved === 2, JSON.stringify(sub));
    assert.ok((await ask('stockSubmit', 'Dispatch', { countId: st.draft.id, items: [{ id: 'P | A', qty: 9 }] })).duplicate, 'the same count sent twice is kept once');
    s = await ask('stockStatus', 'Founder'); const pa = s.current.find((c) => c.id === 'P | A');
    assert.ok(pa.qty === 1 && pa.min === 2 && pa.note === 'sold' && s.draft === null && s.history.length === 2 && s.history[0].changed === 1, JSON.stringify(s));
    const det = await ask('stockCountDetail', 'Founder', { countId: st.draft.id }); assert.ok(det.ok && det.items.length === 2 && det.items[0].diff === -5 && det.items[1].last === null, JSON.stringify(det));
    assert.ok(await ci.setMin('C | New', '3')); await assert.rejects(ci.setMin('C | New', 'abc'));
    const list = [{ pid: 'Panels | P1 | Adani', category: 'Panels', product: 'P1', brand: 'Adani' }, { pid: 'Panels | P2 | Adani', category: 'Panels', product: 'P2', brand: 'Adani' }];
    let rows = await ci.photoRows(list); assert.ok(rows.length === 2 && rows[0].url && !rows[1].url);
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]).toString('base64');
    assert.ok(/NOACCESS/.test((await ask('setPhoto', 'Accountant', { id: 'Panels | P2 | Adani', image: jpg })).error));
    assert.ok(/not a JPG/.test((await ask('setPhoto', 'Founder', { id: 'x', image: Buffer.from('hello').toString('base64') })).error));
    const ph = await ask('setPhoto', 'Dispatch', { id: 'Panels | P2 | Adani', category: 'Panels', product: 'P2', brand: 'Adani', image: jpg });
    assert.ok(ph.ok && /\/api\/circle\/photo\/[a-f0-9]{24}\.jpg$/.test(ph.url), JSON.stringify(ph));
    const fname = ph.url.split('/').pop(); assert.ok(ci.photoFile(fname) && !ci.photoFile('../' + fname));
    const pcsv = await ci.photosCsv(list); assert.ok(pcsv.startsWith('"Product ID","Photo URL"') && pcsv.includes(fname) && pcsv.split('\n').length === 4);
    rows = await ci.photoRows(list);
    assert.ok(v.pricesPhotosPage({ user, moved: true, rows }).includes('lh3.googleusercontent.com/d/abcdefghijklmnopqrstuvwx') && v.pricesPhotosPage({ user, moved: false, key: 'kk', rows: [] }).includes('ERP_CIRCLE_KEY'));
    assert.ok((await ask('setPhoto', 'Founder', { id: 'Panels | P2 | Adani' })).ok); assert.strictEqual(ci.photoFile(fname), null, 'a removed photo is not kept');
    const sp = v.pricesStockPage({ user, moved: true, godown: ci.GODOWN, current: await ci.current(), history: await ci.history(5), count: null });
    assert.ok(sp.includes('class="cats"') && sp.includes('id="cat0"') && /<tr class="c0">/.test(sp) && sp.includes('Save minimum levels') && sp.includes('SC-1') && v.pricesStockPage({ user, moved: true, count: await ci.countDetail(st.draft.id) }).includes('Difference') && v.pricesStockPage({ user, moved: false, key: 'kk' }).includes('kk'));
    { // installers and transporters: copied from the two sheets once, then added to and corrected from the app by founders, sales managers and accountants
      const ins = ci.dirFromTable('installers', ci.gvizTable(g(['Name', 'Phone No.', 'Base Location', 'Area Interested'], [['mir zafar', '+91 62009 73446', 'Arwal', 'All Location'], ['No Phone', null, 'X', null]])));
      const tr = ci.dirFromTable('transporters', ci.gvizTable(g(['Name', 'Mobile', 'Location', 'Vehicle Type', 'Vehicle Number'], [['Sahil Kumar', 7061788571, 'AIIMS Bhusaula', 'Pickup', 'br01 gl 6860']])));
      assert.ok(ins.length === 1 && ins[0].phone === '6200973446' && ins[0].area === 'All Location' && tr[0].vehicle_no === 'BR01GL6860' && tr[0].phone === '7061788571');
      await ci.dirLoad({ installers: ins, transporters: tr });
      assert.ok(/NOACCESS/.test((await ask('dirSave', 'Dispatch', { list: 'installers', name: 'A B', phone: '9000000011', location: 'Patna' })).error));
      assert.ok(/Installers or Transporters/.test((await ask('dirSave', 'Founder', { list: 'x', name: 'A B', phone: '9000000011', location: 'Patna' })).error));
      assert.ok(/10-digit/.test((await ask('dirSave', 'Founder', { list: 'installers', name: 'A B', phone: '12345', location: 'Patna' })).error));
      assert.ok(/already in the list/.test((await ask('dirSave', 'Accountant', { list: 'installers', name: 'Again', phone: '6200973446', location: 'Patna' })).error));
      const add = await ask('dirSave', 'Sales Manager', { list: 'transporters', name: 'Ravi Tempo', phone: '+91 90000 00012', location: 'Bihta', vehicleType: 'Tempo', vehicleNo: 'br01 ab 1234', area: 'ignored' });
      assert.ok(add.ok && add.added && add.id, JSON.stringify(add));
      assert.ok((await ask('dirSave', 'Accountant', { list: 'transporters', id: add.id, name: 'Ravi Kumar', phone: '9000000012', location: 'Bihta', vehicleType: 'Tata Ace', vehicleNo: 'BR01AB1234' })).ok);
      assert.ok(/no longer in the list/.test((await ask('dirSave', 'Founder', { list: 'installers', id: add.id, name: 'Ravi Kumar', phone: '9000000012', location: 'Bihta' })).error), 'an id of the other list changes nothing');
      const tcsv = await ci.dirCsv('transporters'), icsv = await ci.dirCsv('installers');
      assert.ok(tcsv.startsWith('"ID","Name","Phone","Base Location"') && tcsv.includes('"Ravi Kumar","9000000012","Bihta","","Tata Ace","BR01AB1234"') && !tcsv.includes('Ravi Tempo') && tcsv.split('\n').length === 4, tcsv);
      assert.ok(icsv.includes('"mir zafar","6200973446","Arwal","All Location"') && icsv.split('\n').length === 3);
      const dp = require('./directory-pdf'), trs = await ci.dirRows('transporters'), all = dp.groups('transporters', trs);
      assert.ok(all.length === 2 && all.map((x) => x.name).join() === 'Pickup,Tata Ace' && all[0].list[0].location === 'AIIMS Bhusaula' && all[0].list[0].extra === 'BR01GL6860');
      assert.ok(dp.groups('transporters', trs, 'tata ace')[0].list[0].name === 'Ravi Kumar' && dp.groups('transporters', trs, 'tata ace').length === 1 && dp.groups('installers', await ci.dirRows('installers'))[0].list[0].name === 'Mir Zafar');
      assert.ok((await dp.latest('transporters', trs)).slice(0, 5).toString() === '%PDF-' && (await dp.latest('installers', [])).length > 1000);
    }
  }
  { // Bihar Solar Circle's office on this server: the real script in a worker, rows as the move loads them, founders' edits, the app's settings feed
    const co = require('./circle-office');
    const cu = { id: 'AVIP001', name: 'Atul', mobile: '9000000001', role: 'Admin', roles: { circle: 'Founder', expense: 'Admin' } };
    const mkC = () => { const w = new Worker(path.join(__dirname, 'gas/worker.js'), { workerData: { app: 'circle', scriptDir: path.join(__dirname, 'gas/circle'), testUser: cu, localUrl: 'http://127.0.0.1:9', testProps: { SAATHI_SECRET: 's'.repeat(72), ERP_CIRCLE_KEY: 'k'.repeat(48), ERP_CIRCLE_ON: '1' } } }); let n = 0; const wait = new Map();
      w.on('message', (m) => { const f = wait.get(m.id); wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m.result); });
      return { w, send: (m) => new Promise((res, rej) => { const id = ++n; wait.set(id, [res, rej]); w.postMessage(Object.assign({ id }, m)); }) }; };
    const CKEY = (fs.readFileSync(path.join(__dirname, 'gas/circle/Code.gs'), 'utf8').match(/const SHARED_KEY = '([^']+)'/) || [])[1];
    await db.pool.query(`DELETE FROM ${db.T('circle_rows')}`);
    const SC = ['Registered On', 'Surya Saathi Company', 'Contact Person', 'Mobile', 'GST No', 'City', 'Device ID', 'App Version', 'Address', 'Device', 'Android', 'Last Login', 'Logins', 'Status', 'Reset PIN', 'Added By', 'PIN (scrambled)', 'Must Change PIN'];
    const put = async (tab, rows) => { for (let i = 0; i < rows.length; i++) await db.pool.query(`INSERT INTO ${db.T('circle_rows')} (sheet, row_no, cells) VALUES (?,?,?)`, [tab, i + 1, JSON.stringify(rows[i])]); };
    await put('Surya Saathi', [SC, [{ d: Date.UTC(2026, 9, 1) }, 'Old Traders', 'Mohan', '9811111111', '', 'Gaya', '', '', '', '', '', '', 3, 'Active', false, 'Self (app)', '', '']]);
    await put('Quotations Log', [['Created On', 'Quotation No', 'Surya Saathi Company', 'Contact Person', 'Mobile', 'GSTIN', 'Items', 'Sub Total', 'GST', 'Grand Total', 'Made By', 'Special Rates', 'Device ID', 'Estimate Data (app)']]);
    await put('App Settings', [['Key', 'Value', 'What it controls'], ['invoice_prefix', 'BSC', ''], ['saathi_log_url', 'https://script.google.com/macros/s/x/exec', ''], ['price_last_updated', 'Nov 18, 2026', 'old'], ['phone', '+91 9939476289', '']]);
    const kc = mkC(); assert.strictEqual((await kc.send({ type: 'load' })).sheets, 3);
    const askC = async (body) => JSON.parse((await kc.send({ type: 'post', body: JSON.stringify(Object.assign({ key: CKEY }, body)) })).text);
    let c = await askC({ kind: 'login', mobile: '9811111111', pin: '1234' }); assert.ok(c.ok && c.mustSetPin, 'a partner from the sheet logs in: ' + JSON.stringify(c));
    c = await askC({ kind: 'register', mobile: '9822222222', company: 'New Solar', contact: 'Asha', city: 'Patna' }); assert.ok(c.ok, JSON.stringify(c));
    c = await askC({ kind: 'invoiceCreate', token: 't', requestId: 'R1', mobile: '9822222222', company: 'New Solar', total: 1180, received: 0 }); assert.ok(c.ok && /^BSC\/\d\d-\d\d\/0001$/.test(c.number), JSON.stringify(c));
    c = await askC({ kind: 'estimate', number: 'Q-7', company: 'New Solar', mobile: '9822222222', grandTotal: 500, installId: 'd' }); assert.ok(c.ok, JSON.stringify(c));
    const gasT = { circle: { admin: (m) => kc.send(m) } };
    assert.ok((await co.edit(gasT, 'Surya Saathi', 'Mobile', '+91 98111 11111', { Status: 'Blocked' })).wrote);
    assert.ok(/BLOCKED/.test((await askC({ kind: 'login', mobile: '9811111111', pin: '1234' })).error), 'a block from the dashboard holds');
    await assert.rejects(co.edit(gasT, 'Surya Saathi', 'Mobile', '9811111111', { 'PIN (scrambled)': 'x' }));
    await assert.rejects(co.edit(gasT, 'Quotations Log', 'Quotation No', 'Q-7', { Items: 'x' }));
    const inv = co.objects((await co.read(gasT, ['Tax Invoices']))['Tax Invoices'])[0];
    assert.ok((await co.edit(gasT, 'Tax Invoices', 'Invoice No', inv['Invoice No'], { IRN: 'a'.repeat(64), 'Ack No': '1123' })).wrote);
    c = await askC({ kind: 'invoiceList', token: 't' }); assert.ok(c.invoices[0].irn === 'a'.repeat(64) && c.invoices[0].ackNo === '1123', JSON.stringify(c.invoices[0]));
    await co.edit(gasT, 'App Settings', 'Key', 'saathi_log_url', { Value: co.OFFICE_URL });
    const csv = await co.settingsCsv(gasT, 'Dec 4, 2026');
    assert.ok(csv.startsWith('"Key","Value"') && csv.includes('"saathi_log_url","https://erp.avipsolar.in/api/circle/office"') && csv.includes('"price_last_updated","Dec 4, 2026"'), csv);
    const [ob] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('circle_outbox')}`); assert.ok(ob[0].n >= 5, 'every change waits to be copied into the sheet');
    const rd = await co.read(gasT, ['Surya Saathi', 'Quotations Log', 'Tax Invoices', 'App Settings']);
{ // one customer list: Parties and the app's B2B customers (only those with a GSTIN)
      const CP = require('./circle-parties'), AC = require('./accounts-circle'), A = require('./accounts'), AV = require('./accounts-views');
      const G = (n) => { const b = '10ABCDE' + n + 'F1Z', C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; let t = 0; for (let k = 0; k < 14; k++) { const x = C.indexOf(b[k]) * (k % 2 ? 2 : 1); t += Math.floor(x / 36) + (x % 36); } return b + C[(36 - (t % 36)) % 36]; };
      const g1 = G('1001'), g2 = G('1002'), g3 = G('1003'), g4 = G('1004'); assert.ok(A.gstinOk(g1) && A.gstinOk(g4));
      await db.setting('circle_master', 'server');
      const gasP = { circle: { admin: (m) => kc.send(m), post: async (b) => (await kc.send({ type: 'post', body: b })).text } };
      const load = async () => AC._set(AC.shape(co.objects((await co.read(gasP, ['Surya Saathi']))['Surya Saathi']), []));
      const app = async (o) => { const x = JSON.parse(await CP.post(gasP, JSON.stringify(Object.assign({ key: CKEY, token: 't' }, o)))); await load(); return x; };
      const names = async () => (await app({ kind: 'saathiList' })).saathis.map((s) => s.company).sort().join('|');
      await db.pool.query(`DELETE FROM ${db.T('acc_parties')}`); await load(); await AC.sync();
      assert.strictEqual((await A.parties()).length, 2, 'both dealers are parties'); assert.strictEqual(await names(), '', 'no GSTIN, not in the app list');
      const fr = await A.saveParty({ kind: 'Franchisee', name: 'Web Franchisee', gstin: g1, state: '10', app_form: '1', app_show: '1' }, 'T'), su = await A.saveParty({ kind: 'Supplier', name: 'Panel Maker', gstin: g2, state: '10' }, 'T');
      assert.strictEqual(await names(), 'Web Franchisee', 'a party with a GSTIN is in the app list, a supplier is not');
      // a GSTIN typed on the web brings the dealer into the app list, and reaches the login
      const old = (await A.parties()).find((p) => p.name === 'Old Traders'); let w = await CP.before(old.id); assert.strictEqual(w.logins.length, 1);
      await A.saveParty(Object.assign({}, old, { gstin: g3, name: 'Old Traders Gaya' }), 'T'); assert.strictEqual(await CP.push(w, old.id, gasP), ''); await load();
      let x = (await app({ kind: 'saathiList' })).saathis.find((s) => s.gst === g3); assert.ok(x && x.company === 'Old Traders Gaya' && x.mobile === '9811111111' && x.contact === 'Mohan' && x.status === 'Blocked', JSON.stringify(x));
      const pg = AV.partiesPage({ rows: (await A.parties()).map((r) => Object.assign(r, { logins: r.id === old.id ? [{ contact: 'Mohan', mobile: '9811111111', blocked: true }] : [] })), q: '', kind: '' });
      assert.ok(pg.includes('Login blocked') && pg.includes('Mohan') && pg.includes('Not shown (no GSTIN)') && pg.includes('Not shown (supplier)'));
      const lg = (await AC.logins()).get(old.id), sp = (admin) => AV.statementPage({ user: { csrf: 'x', admin }, st: { party: old, rows: [], opening: 0, closing: 0 }, logins: lg, from: '', to: '' });
      assert.ok(sp(true).includes('Unblock') && sp(true).includes('Reset PIN') && !sp(false).includes('Unblock') && sp(false).includes('9811111111'));
      // a new mobile moves the login, and the old PIN goes
      w = await CP.before(old.id); await A.saveParty(Object.assign({}, await A.party(old.id), { mobile: '9833333333' }), 'T'); assert.ok(/9833333333 and PIN 1234/.test(await CP.push(w, old.id, gasP))); await load();
      assert.ok((await co.edit(gasP, 'Surya Saathi', 'Mobile', '9833333333', { Status: 'Active' })).wrote);
      x = await app({ kind: 'login', mobile: '9833333333', pin: '1234' }); assert.ok(x.ok && x.mustSetPin, JSON.stringify(x)); assert.ok(!(await app({ kind: 'login', mobile: '9811111111', pin: '1234' })).ok);
      w = await CP.before(old.id); await A.saveParty(Object.assign({}, await A.party(old.id), { mobile: '9822222222' }), 'T'); assert.ok(/not moved/.test(await CP.push(w, old.id, gasP))); await load();
      await A.saveParty(Object.assign({}, await A.party(old.id), { mobile: '9833333333' }), 'T');
      // from the app: a GSTIN is needed; a dealer who registered without one is completed; a new one is a party at once
      assert.ok(/GSTIN/.test((await app({ kind: 'addSaathi', mobile: '9844444444', company: 'No Gst' })).error) && /not valid/.test((await app({ kind: 'addSaathi', mobile: '9844444444', company: 'Bad', gst: '10ABCDE1234F1Z0' })).error));
      x = await app({ kind: 'addSaathi', mobile: '9822222222', company: 'New Solar Pvt', gst: g4, city: 'Patna' }); assert.ok(x.ok && x.saathi.gst === g4 && x.saathi.contact === 'Asha', JSON.stringify(x));
      assert.ok((await A.parties()).filter((p) => p.gstin === g4).length === 1 && /^ALREADY/.test((await app({ kind: 'addSaathi', mobile: '9822222222', company: 'New Solar Pvt', gst: g4 })).error));
      x = await app({ kind: 'editSaathi', mobile: '9822222222', newMobile: '9822222222', company: 'New Solar Patna', gst: g4, city: 'Danapur', address: 'Main Road' }); assert.ok(x.ok);
      let p4 = (await A.parties()).find((p) => p.gstin === g4); assert.ok(p4.name === 'New Solar Patna' && p4.place === 'Danapur' && p4.address === 'Main Road', JSON.stringify(p4));
      x = await app({ kind: 'editSaathi', mobile: '', newMobile: '9855555555', company: 'Web Franchisee', gst: g1, city: 'Araria' }); assert.ok(x.ok && x.saathi.mobile === '9855555555', JSON.stringify(x));
      assert.ok((await A.party(fr)).mobile === '9855555555' && (await A.party(fr)).kind === 'Franchisee');
      // removed in the app: out of the list, its account stays; the tick box brings it back
      const bef = await names(); assert.strictEqual(bef, 'New Solar Patna|Old Traders Gaya|Web Franchisee');
      assert.ok((await app({ kind: 'deleteSaathi', mobile: '9855555555', company: 'Web Franchisee' })).ok && (await app({ kind: 'deleteSaathi', mobile: '9822222222', company: 'x' })).ok);
      assert.strictEqual(await names(), 'Old Traders Gaya'); assert.ok(await A.party(p4.id));
      await A.saveParty(Object.assign({}, await A.party(fr), { app_form: '1', app_show: '1' }), 'T'); assert.strictEqual(await names(), 'Old Traders Gaya|Web Franchisee');
      await db.setting('circle_master', ''); AC._set(null); void su;
    }
    { // quotations made in the app are quotations of Accounts, both ways
      const AQ = require('./app-quotes'), CP = require('./circle-parties'), AC = require('./accounts-circle'), A = require('./accounts'), AV = require('./accounts-views');
      await db.setting('circle_master', 'server'); await A.saveSettings({ state: '10' }, 'T').catch(() => {});
      const gasQ = { circle: { admin: (m) => kc.send(m), post: async (b) => (await kc.send({ type: 'post', body: b })).text } };
      const app = async (o) => { const x = JSON.parse(await CP.post(gasQ, JSON.stringify(Object.assign({ key: CKEY, token: 't' }, o)))); await AQ.sync(gasQ); return x; };
      const quotes = async () => (await A.docs('quote', {})).filter((q) => q.app_key), one = async (no) => (await quotes()).find((q) => q.number === no);
      const L = (o) => Object.assign({ key: 'k1', productId: 'p1', name: 'Mono 550 Wp', spec: 'DCR', unit: 'Nos', price: 13750, gst: 5, qty: 10, wp: 550, minQty: 1, icon: 'panel', special: false, hsn: '85414300' }, o);
      const est = (no, o, lines) => Object.assign({ kind: 'estimate', number: no, company: 'Quote Traders', contact: 'Asha', mobile: '9866666666', gst: '', installId: 'ph1', items: 'Mono 550 Wp DCR x 10; DC wire  x 90', subTotal: 141100, gstAmount: 7523, grandTotal: 148623,
        doc: JSON.stringify({ number: no, buyer: { company: 'Quote Traders', contact: 'Asha', mobile: '9866666666' }, madeBy: 'Ravi', grandTotal: 148623, lines: lines || [L(), L({ key: 'k2', productId: 'p2', name: 'DC wire', spec: '', unit: 'Mtr', price: 40, gst: 18, qty: 90, hsn: '' })] }) }, o);
      await db.pool.query(`DELETE FROM ${db.T('acc_docs')}`); await AQ.sync(gasQ);
      let q = await one('Q-7'); assert.ok(q && q.total === 500 && q.lines.length === 1 && q.lines[0].asQuoted && q.status === 'Open' && q.created_by === 'Surya Saathi', JSON.stringify(q)); // an old one, without its item rates
      assert.ok((await app(est('CE-1'))).ok); q = await one('CE-1');
      assert.ok(q.party.name === 'Quote Traders' && q.lines.length === 2 && q.lines[0].desc === 'Mono 550 Wp DCR' && q.lines[1].unit === 'MTR' && Number(q.taxable) === 141100 && Number(q.total) === 148623 && Number(q.cgst) === Number(q.sgst) && !q.b2b, JSON.stringify(q));
      assert.ok((await A.party(q.party_id)).app_hide === 1, 'a customer only on a quotation does not enter the app list');
      const n = (await quotes()).length; await AQ.sync(gasQ); await app(est('CE-1')); assert.strictEqual((await quotes()).length, n, 'sent again, still one');
      assert.ok((await app(est('CE-1', { installId: 'ph2', company: 'Other Buyer', mobile: '9877777777' }))).ok); assert.ok((await one('CE-1/2')).party.name === 'Other Buyer', 'the same number from another phone');
      // revised in the app: the same quotation changes
      assert.ok((await app(est('CE-1', { revised: true, grandTotal: 72188, subTotal: 68750, gstAmount: 3437.5 }, [L({ qty: 5 })]))).ok); let q2 = await one('CE-1'); assert.ok(q2.id === q.id && q2.lines.length === 1 && Number(q2.total) === 72188, JSON.stringify(q2));
      // edited on the web: the app gets it, and the next look does not take it back
      const form = { n: '2', party_id: q.party_id, p_name: 'Quote Traders', p_mobile: '9866666666', p_state: '10', btype: 'B2C', date: q2.date, ref: 'x'.repeat(12) + '1', l0_desc: 'Mono 550 Wp DCR', l0_hsn: '85414300', l0_qty: '4', l0_unit: 'NOS', l0_rate: '13750', l0_disc: '10', l0_gst: '5', l1_desc: 'Fitting', l1_hsn: '9954', l1_qty: '1', l1_unit: 'NOS', l1_rate: '1000', l1_gst: '18' };
      await A.editDoc(q.id, form, 'Atul'); assert.strictEqual(await AQ.push(q.id, gasQ), '');
      let row = co.objects((await co.read(gasQ, ['Quotations Log'], false))['Quotations Log']).find((r) => r['Quotation No'] === 'CE-1' && r['Device ID'] === 'ph1'), dj = JSON.parse(row['Estimate Data (app)']);
      assert.ok(Number(row['Grand Total']) === 53155 && /edited by Atul$/.test(row['Made By']) && dj.lines[0].productId === 'p1' && dj.lines[0].price === 12375 && dj.lines[0].special === true && dj.lines[1].productId === null && dj.grandTotal === 53155 && dj.buyer.contact === 'Asha', JSON.stringify(row));
      await AQ.sync(gasQ); q2 = await one('CE-1'); assert.ok(q2.id === q.id && q2.lines[0].disc === 10 && Number(q2.total) === 53155, 'the web edit stays');
      // a tax invoice made in the app; cancelled; then one made on the web stops a second one from the app
      const bill = (o) => Object.assign({ kind: 'invoiceCreate', mobile: '9866666666', company: 'Quote Traders', estimateNo: 'CE-1', total: 53155, received: 0 }, o);
      let c1 = await app(bill({ requestId: 'RQ1' })); assert.ok(c1.ok, JSON.stringify(c1)); q2 = await one('CE-1'); assert.ok(q2.status === 'Converted' && q2.converted_to === c1.number);
      const cx = await app({ kind: 'invoiceCancel', number: c1.number, reason: 'test' }); assert.ok(cx.ok, JSON.stringify(cx)); assert.strictEqual((await one('CE-1')).status, 'Open');
      const iv = await A.createDoc('invoice', Object.assign({}, form, { from_quote: q.id, ref: 'y'.repeat(12) }), 'Atul'); q2 = await one('CE-1'); assert.strictEqual(q2.status, 'Converted'); void iv;
      c1 = await app(bill({ requestId: 'RQ2' })); assert.ok(!c1.ok && /already tax invoice/.test(c1.error), JSON.stringify(c1));
      await app(est('CE-1', { revised: true, grandTotal: 1 })); assert.ok(Number((await one('CE-1')).total) === 53155, 'an invoiced quotation stays as invoiced');
      assert.ok(AV.quotesPage({ all: await quotes(), rows: await quotes(), f: {} }).includes('CE-1/2'));
      // a dealer deletes the account in the app: their own quotations go
      assert.ok((await app({ kind: 'delete', mobile: '9877777777', installId: 'ph2' })).ok); assert.ok(!(await one('CE-1/2')) && (await one('CE-1')) && (await one('Q-7')));
      await db.setting('circle_master', '');
    }
    assert.ok(require('./accounts-circle').estimatesOf(co.objects(rd['Quotations Log'])).some((e) => e.number === 'Q-7' && e.total === 500 && e.name === 'New Solar') && v.circleInvoicesPage({ rows: co.objects(rd['Tax Invoices']) }).includes('Entered'));
    assert.ok(v.circleInvoicePage({ user, inv: co.objects(rd['Tax Invoices'])[0] }).includes('Signed QR Code') && v.circleSettingsPage({ user, rows: rd['App Settings'] }).includes('invoice_prefix'));
    assert.ok(v.circleHomePage({ partners: co.objects(rd['Surya Saathi']), estimates: co.objects(rd['Quotations Log']), invoices: co.objects(rd['Tax Invoices']), mirror: { waiting: 3 } }).includes('Tax invoices'));
    assert.ok(v.circleMovePage({ user, st: { moved: false, script: false, error: 'x' }, prog: { running: false, error: '' } }).includes('New version') && v.circleMovePage({ user, st: { script: true }, prog: { running: false } }).includes('Move the office now'));
    await kc.w.terminate();
  }
  await db.dropAll();
  console.log(`self-test passed: ${t.n} claims, ${c.advances} advances, ${c.requests} requests, ${bal.length} people`);
  process.exit(0);
})().catch(async (e) => { console.error('self-test FAILED:', e.message); try { await db.dropAll(); } catch (_) {} process.exit(1); });
const await_sync = { good: { at: '2026-11-27 10:00:00', message: 'x' }, last: { at: '2026-11-27 10:00:00', ok: 1, message: 'x' } };
