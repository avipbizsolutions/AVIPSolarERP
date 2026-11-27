'use strict';
// Run on the server by the deploy, before the restart: loads a sample copy of the Expense sheet into
// throw-away tables (selftest_…), checks the numbers and builds every page. The real tables are not touched.
process.env.TABLE_PREFIX = 'selftest_';
const fs = require('fs'), path = require('path'), assert = require('assert');
for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]; }
const db = require('./db'), sync = require('./sync'), ex = require('./expense'), v = require('./views');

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
  const user = { name: 'Test', role: 'Admin', csrf: 'x' };
  const adv = await ex.advances();
  const html = [v.overviewPage({ per: all, ov, bal, norm: ex.norm }), v.claimsPage({ per: all, f: { member: '', status: '', category: '', paidBy: '', q: '<b>' }, rows, ch: await ex.claimChoices() }), v.advancesPage({ bal, adv })]
    .map((body) => v.layout({ tab: '/', title: 'T', body, user, connected: true, sync: await_sync }));
  assert.ok(html.every((h) => h.includes('</html>') && !h.includes('undefined') && !h.includes('NaN')), 'pages');
  assert.ok(!html[1].includes('value="<b>"'), 'escaping');
  assert.ok(v.csv(rows).split('\r\n').length === rows.length + 2, 'csv');
  for (const k of ['month', 'last', '30', 'fy']) { const p = ex.period({ p: k }); assert.ok(p.from <= p.to); await ex.overview(p); }
  await db.dropAll();
  console.log(`self-test passed: ${t.n} claims, ${c.advances} advances, ${c.requests} requests, ${bal.length} people`);
  process.exit(0);
})().catch(async (e) => { console.error('self-test FAILED:', e.message); try { await db.dropAll(); } catch (_) {} process.exit(1); });
const await_sync = { good: { at: '2026-11-27 10:00:00', message: 'x' }, last: { at: '2026-11-27 10:00:00', ok: 1, message: 'x' } };
