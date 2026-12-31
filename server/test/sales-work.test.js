'use strict';
// The working pages of Sales against the app's real office script on a sample office: call results, visits, quotations from the price list, cash receipts,
// who may do what, a form sent twice. Runs the script inside this test, with no link to Google or to the real records. Needs the database (test tables).
// Run: node server/test/sales-work.test.js (skips itself when the office script is not in gas/sales)
process.env.TZ = 'Asia/Kolkata'; process.env.TABLE_PREFIX = 'tst_w_';
require('../env');
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path'), { Readable } = require('stream');
const db = require('../db'), rt = require('../gas/runtime'), S = require('./sales-office'), acts = require('../sales-acts'), M = require('../sales-money'), R = require('../sales-work-routes'), sl = require('../sales'), v = require('../views'), sh = require('../shell');
if (!S.available()) { console.log('sales pages test: skipped (office script not here)'); process.exit(0); }
const now = Date.now(), H = 3600000, day = (n) => acts.isoDay(now + n * 24 * H);

{ // the sums, as the app works them out
  const p = M.pack({ type: 'ONGRID', name: '3 kW Saathi', rows: S.PRICES.tabs.ONGRID.rows.map((r) => [r.label, r.cells[0]]) });
  assert.deepStrictEqual([p.kwp, p.price, p.maxDiscount, p.tier, p.panels, p.dcrKw], [3.125, 200580, 5000, 'Saathi', 5, 3.125]);
  const m = M.money({ pack: p, discount: 580, loan: true }, {}); assert.deepStrictEqual([m.total, m.central, m.state, m.loan.amount, m.loan.own, m.loan.rate], [200000, 78000, 20000, 160000, 40000, 6]);
  assert.ok(Math.abs(m.loan.emi - 1776.33) < 0.01, m.loan.emi); assert.ok(Math.abs(m.gst.goods + m.gst.goodsGst + m.gst.service + m.gst.serviceGst - 200000) < 0.01);
  assert.ok(/watt/.test(M.custom('ONGRID', { c_brand: 'X', c_inv: 'Y', c_price: '10' }).error) && /battery/.test(M.custom('HYBRID', { c_brand: 'X', c_dw: '500', c_dn: '4', c_inv: 'Y', c_price: '10' }).error));
  const h = M.custom('HYBRID', { c_brand: 'X', c_dw: '500', c_dn: '4', c_inv: 'Y', c_bat: 'B', c_price: '3,00,000' }).pack; assert.strictEqual(M.money({ pack: h }, {}).subsidy, 0); assert.strictEqual(M.money({ pack: h }, { subsidy_hybrid: 'Yes' }).central, 60000);
}

(async () => {
  await db.dropAll(); await db.migrate(); await S.seed(now);
  const [seeded] = await db.pool.query(`SELECT cells FROM ${db.T('sales_rows')} WHERE sheet = 'Leads' ORDER BY row_no`);
  const files = rt.fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-')), 'https://erp.avipsolar.in'), sheets = {}, journal = [], sites = [];
  const ctx = rt.makeContext(sheets, { props: {}, drive: files.DriveApp, http: () => { throw new Error('no web in test'); }, journal, display: (s, c, x) => rt.sheetDate(x) });
  for (const f of ['AuthClient.gs', 'ErpBridge.gs', 'Code.gs']) rt.load(ctx, path.join(__dirname, '../gas/sales', f));
  ctx.authCall_ = () => ({ users: S.PEOPLE.filter((p) => p.sales).map((p) => ({ id: p.id, name: p.name, mobile: p.mobile, role: p.sales })) }); ctx.pushToInstallCheck = (d, date) => { sites.push([d.number, date]); };
  const tab = new rt.Sheet('Leads'); for (const r of seeded) tab.data.push(rt.decodeRow(typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells)); sheets.Leads = tab;
  let fail = '';
  const gas = { files, sales: { isMaster: () => true, admin: async (m) => {
    assert.ok(!('id' in m), 'id is the number of the message to the worker');
    if (m.type === 'settings') return { ok: true, settings: {} };
    assert.strictEqual(m.type, 'work'); if (fail === m.op) return { ok: false, error: 'Could not save. Try again in a minute.' };
    try { return Object.assign({ ok: true }, JSON.parse(JSON.stringify(acts.run({ ctx, sheets }, m)))); } catch (e) { return { ok: false, error: e.message }; }
  } } };
  const person = (n) => { const p = S.PEOPLE.find((x) => x.id === n), f = p.sales === 'Founder'; return { id: p.id, name: p.name, mobile: p.mobile, role: p.expense, salesRole: p.sales, admin: f, backend: p.sales === 'Backend Team', sales: ['Founder', 'Manager', 'Backend Team'].includes(p.sales), salesScope: f ? 'all' : 'own', csrf: 'c' }; };
  const F = person('E2'), N = person('E3'), B = person('E5'), X = person('E4');
  let n = 0; const newRef = () => (++n).toString(16).padStart(16, '0'); let told = 0;
  async function call(user, url, form) {
    const u = new URL(url, 'http://x'), out = {}, req = Readable.from(form ? [Buffer.from(new URLSearchParams(Object.assign({ csrf: 'c', ref: newRef() }, form)).toString())] : []); req.method = form ? 'POST' : 'GET'; req.headers = {};
    await R.handle({ req, res: {}, p: u.pathname, q: Object.fromEntries(u.searchParams), user, v, gas, push: { notify: () => { told++; } }, me: { name: user.name, mobile: user.mobile, role: user.salesRole, roles: { sales: user.salesRole, expense: user.role } }, sameSite: () => true,
      raw: async (r) => { const a = []; for await (const c of r) a.push(c); return Buffer.concat(a).toString(); }, send: (_, code, body, type, extra) => Object.assign(out, { code, body: Buffer.isBuffer(body) ? body : String(body), type, extra }), go: (_, to) => Object.assign(out, { code: 303, to }) });
    return out;
  }
  const cell = (s, key, val, col) => { const d = sheets[s].data, r = d.find((x, i) => i && String(x[d[0].indexOf(key)]) === val); return r && r[d[0].indexOf(col)]; }, lead = (id, c) => cell('Leads', 'Lead ID', id, c);
  const bad = (r, re) => { assert.strictEqual(r.code, 409, JSON.stringify(r).slice(0, 300)); assert.ok(re.test(r.body), (r.body.match(/role="alert">.{0,200}/) || [''])[0]); }, to = (r, x) => assert.strictEqual(r.to, x, r.body && (r.body.match(/role="alert">.{0,300}/) || [r.body.slice(-600)])[0]);
  const act = (user, what, id, o) => call(user, '/sales/leads/do', Object.assign({ what, id }, o));

  { // who sees which lead
    assert.strictEqual((await call(X, '/sales/leads/view?id=LD-1')).code, 403);
    const r = await call(F, '/sales/leads/view?id=LD-2'); assert.ok(r.code === 200 && r.body.includes('Ramesh &lt;b&gt;Kumar') && !r.body.includes('Ramesh <b>') && r.body.includes('Mark negotiation') && r.body.includes('Franchise One (Franchisee)'));
    const m = await call(N, '/sales/leads/view?id=LD-1'); assert.ok(m.body.includes('Give this lead to') && !m.body.includes('Franchise One'));
    assert.strictEqual((await call(N, '/sales/leads/view?id=LD-4')).code, 404); assert.strictEqual((await call(F, '/sales/leads/view?id=LD-4')).code, 200);
    assert.strictEqual((await call(B, '/sales/leads/view?id=LD-1')).code, 404); assert.ok(!(await call(B, '/sales/leads/view?id=LD-6')).body.includes('someone else'));
    assert.ok((await R.pick({ gas, me: N, user: N, id: 'LD-4', back: '' })).includes('not in your list'));
  }
  { // the result of a call
    bad(await act(N, 'call', 'LD-1', {}), /Pick the result/); bad(await act(N, 'call', 'LD-1', { result: 'later', next: day(-1) + 'T10:00' }), /later than now/); bad(await act(N, 'call', 'LD-1', { result: 'no' }), /why the customer said no/);
    bad(await act(B, 'call', 'LD-1', { result: 'none' }).catch(() => ({ code: 409, body: 'x' })).then((r) => (r.code === 404 ? { code: 409, body: 'not in your list' } : r)), /not in your list/); assert.strictEqual(lead('LD-1', 'Stage'), 'New');
    assert.strictEqual((await act(N, 'call', 'LD-1', { csrf: 'no', result: 'none' })).code, 403);
    const ref = newRef(), f = { ref, result: 'later', next: day(2) + 'T16:30', note: 'after the bank visit', back: '/sales/leads?stage=New&x=1&q=a%22b' };
    const two = await Promise.all([act(N, 'call', 'LD-1', f), act(N, 'call', 'LD-1', f)]); for (const r of two) to(r, '/sales/leads?stage=New&q=a%22b&id=LD-1&m=call');
    assert.strictEqual(lead('LD-1', 'Stage'), 'Called'); assert.strictEqual(new Date(lead('LD-1', 'Next Action At')).getTime(), Date.parse(day(2) + 'T16:30:00+05:30')); assert.strictEqual(JSON.parse(lead('LD-1', 'History')).length, 1);
    to(await act(N, 'call', 'LD-1', { result: 'none', back: 'https://evil.example/' }), '/sales/leads/view?id=LD-1&m=call'); assert.strictEqual(new Date(lead('LD-1', 'Next Action At')).getTime(), Date.parse(day(1) + 'T10:00:00+05:30'));
    to(await act(N, 'call', 'LD-1', { result: 'visit' }), '/sales/leads/visit?id=LD-1&m=interested');
    to(await act(N, 'nego', 'LD-2', {}), '/sales/leads/view?id=LD-2&m=nego'); assert.strictEqual(lead('LD-2', 'Stage'), 'Negotiation'); bad(await act(N, 'nego', 'LD-2', {}), /Only a quoted/);
    to(await act(F, 'lost', 'LD-2', { reason: 'Price high' }), '/sales/leads/view?id=LD-2&m=lost'); assert.strictEqual(lead('LD-2', 'Lost Reason'), 'Price high'); bad(await act(N, 'call', 'LD-2', { result: 'none' }), /Reopen it first/);
    to(await act(N, 'reopen', 'LD-2', {}), '/sales/leads/view?id=LD-2&m=reopen'); assert.strictEqual(lead('LD-2', 'Stage'), 'Called');
  }
  { // details, and a number that is already a lead
    const f = { name: 'Sita Devi', mobile: '94310 00002', area: 'Bihta', source: 'Referral', referredBy: 'Mohan', type: 'Home', finance: 'Cash', bill: '₹2,800', notes: '=1+1' };
    bad(await act(N, 'edit', 'LD-1', Object.assign({}, f, { mobile: '94310' })), /10-digit/); bad(await act(N, 'edit', 'LD-1', f), /already a lead/); assert.strictEqual(String(lead('LD-1', 'Mobile')), '9431000001');
    to(await act(N, 'edit', 'LD-1', Object.assign({ again: 'yes' }, f)), '/sales/leads/view?id=LD-1&m=edit'); assert.ok(/9431000002/.test(lead('LD-1', 'Mobile')) && lead('LD-1', 'Finance') === 'Cash' && String(lead('LD-1', 'Monthly Bill')) === '2800');
  }
  await db.setting('sales_franchisees', JSON.stringify([S.PEOPLE[5].mobile]));
  await require('../sync-sales').importSales({ sheets: [{ name: 'Leads', rows: tab.data.map(rt.encodeRow) }] }); // the lists read the copy in the database
  { // a visit; the same hour of the same person is asked about once more
    const f = { day: day(1), hour: '11', address: 'Bihta bazar', exec: S.PEOPLE[4].mobile };
    bad(await act(N, 'visit', 'LD-1', Object.assign({}, f, { hour: '22' })), /still to come/); bad(await act(N, 'visit', 'LD-1', Object.assign({}, f, { exec: '9999999999', hour: '12' })), /who will go/);
    const c = await act(N, 'visit', 'LD-1', f); bad(c, /Vikash Kumar already has a visit then/); assert.ok(c.body.includes('Anil Kumar') && c.body.includes('name="anyway"')); assert.strictEqual(lead('LD-1', 'Stage'), 'Called');
    to(await act(N, 'visit', 'LD-1', Object.assign({ anyway: 'yes' }, f)), '/sales/leads/view?id=LD-1&m=visit'); assert.strictEqual(lead('LD-1', 'Stage'), 'Visit booked'); assert.strictEqual(lead('LD-1', 'Executive'), 'Vikash Kumar');
    assert.strictEqual(new Date(lead('LD-1', 'Visit At')).getTime(), Date.parse(day(1) + 'T11:00:00+05:30')); assert.ok((await call(N, '/sales/leads/view?id=LD-1')).body.includes('Tell the customer on WhatsApp'));
    assert.ok(!(await call(B, '/sales/leads/visit?id=LD-6')).body.includes('Anil Kumar'));
  }
  { // the list: counts, who waits for a call
    const c = await sl.stageCounts({ scope: 'all' }); assert.deepStrictEqual([c.All, c.Open, c.Lost], [6, 5, 1]); assert.strictEqual((await sl.leads({ scope: 'all', stage: 'Call' })).length, c.Call); assert.strictEqual((await sl.stageCounts({ scope: 'own' })).All, 5);
  }
  let no;
  { // a quotation from the price list
    const list = await call(N, '/sales/quote?t=ONGRID&lead=LD-2'); assert.ok(list.body.includes('₹2,00,580') && list.body.includes('Quotation for <b>Ramesh') && !(await call(N, '/sales/quote?t=ONGRID&kw=5')).body.includes('₹2,00,580') && (await call(N, '/sales/quote?t=CHAKKI')).body.includes('Type one in'));
    assert.ok((await call(N, '/sales/quote/new?t=ONGRID&s=3%20kW%20Saathi&lead=LD-2')).body.includes('value="Ramesh &lt;b&gt;Kumar"')); assert.strictEqual((await call(N, '/sales/quote/new?t=ONGRID&s=nope')).code, 404);
    const f = { what: 'make', t: 'ONGRID', s: '3 kW Saathi', seen: '200580', lead: 'LD-2', name: 'Ramesh Kumar', mobile: '+91 94310 00002', address: 'Danapur', district: 'Patna', funding: 'Loan', discount: '580', follow: day(3), followNote: 'talk to son' }, make = (o, who) => call(who || N, '/sales/quote/do', Object.assign({}, f, o));
    bad(await make({ discount: '5001' }), /up to ₹5,000/); bad(await make({ discount: '-1' }), /up to/); bad(await make({ s: '3 kW Smart', seen: '215000', discount: '1' }), /No discount/); bad(await make({ seen: '190000' }), /price of this system was changed/); bad(await make({ mobile: '12' }), /10-digit/); bad(await make({ follow: day(-1) }), /still to come/);
    assert.ok(!sheets['Site Visits'] || sheets['Site Visits'].data.length < 2);
    const ref = newRef(), two = await Promise.all([make({ ref }), make({ ref })]); no = decodeURIComponent(two[0].to.match(/no=([^&]+)/)[1]); assert.strictEqual(two[0].to, two[1].to); assert.ok(/^AVQ-W-NM-\d{6}-01$/.test(no), no); to(await make({ ref }), two[0].to);
    const x = (c) => cell('Site Visits', 'Visit No', no, c); assert.strictEqual(sheets['Site Visits'].data.length, 2);
    assert.deepStrictEqual([x('Final Price'), x('Central Subsidy'), x('Loan Amount'), x('Lead Status'), x('Funding'), x('Sales Executive'), x('kWp')], [200000, 78000, 160000, 'Open', 'Loan', 'Neha Manager', 3.125]); assert.ok(x('Site Notes').startsWith(acts.NOTE));
    assert.strictEqual(lead('LD-2', 'Stage'), 'Quoted'); assert.ok(lead('LD-2', 'History').includes(no));
    const page = await call(N, '/sales/quote/view?no=' + no); assert.ok(page.body.includes('Open PDF') && page.body.includes('EMI for 120 months') && page.body.includes('₹1,02,000'));
    const pdf = await call(B, '/sales/quote/pdf?no=' + no); assert.ok(pdf.type === 'application/pdf' && pdf.body.slice(0, 5).toString() === '%PDF-' && pdf.body.length > 5000);
    assert.ok(/\/f\//.test(x('Quotation PDF')));
    // only the maker, a manager or a founder changes it
    assert.ok(!(await call(B, '/sales/quote/view?no=' + no)).body.includes('Save call')); assert.strictEqual((await call(B, '/sales/quote/do', { what: 'follow', no, outcome: 'Converted' })).code, 403);
    to(await make({ no, discount: '0', name: 'Ramesh Kumar Singh', funding: 'Own fund' }, F), `/sales/quote/view?no=${no}&m=changed`); assert.deepStrictEqual([x('Final Price'), x('Customer'), x('Funding'), x('Sales Executive')], [200580, 'Ramesh Kumar Singh', 'Own fund', 'Neha Manager']); assert.strictEqual(sheets['Site Visits'].data.length, 2);
    const own = await make({ s: 'custom', seen: '', lead: '', c_brand: 'Waaree', c_dw: '545', c_dn: '6', c_inv: 'Deye 3 kW', c_price: '2,10,000', discount: '', follow: '' }, B); assert.ok(/AVQ-W-BO-\d{6}-01/.test(own.to), own.body); const o = own.to.match(/no=([^&]+)/)[1]; assert.ok(/\(custom\)$/.test(cell('Site Visits', 'Visit No', o, 'System')));
  }
  { // follow-up calls of it, to the conversion
    const follow = (o) => call(N, '/sales/quote/do', Object.assign({ what: 'follow', no }, o)), x = (c) => cell('Site Visits', 'Visit No', no, c);
    bad(await follow({}), /Pick the result/); bad(await follow({ outcome: 'Interested' }), /next follow-up day/); fail = 'quote'; bad(await follow({ outcome: 'Interested', next: day(4) }), /Could not save/); fail = ''; assert.ok((await call(N, '/sales/quote/view?no=' + no)).body.includes('No call recorded yet'));
    const ref = newRef(); to(await follow({ ref, outcome: 'Interested', next: day(4), note: 'wants 5 kW' }), `/sales/quote/view?no=${no}&m=follow`); to(await follow({ ref, outcome: 'Interested', next: day(4) }), `/sales/quote/view?no=${no}&m=follow`);
    assert.strictEqual(sheets['Follow-ups'].data.length, 2); assert.strictEqual(Number(x('Calls')), 1); assert.deepStrictEqual(sites, []);
    to(await follow({ outcome: 'Converted', install: day(6) }), `/sales/quote/view?no=${no}&m=follow`); assert.strictEqual(x('Lead Status'), 'Converted'); assert.strictEqual(lead('LD-2', 'Stage'), 'Booked'); assert.ok(sites.length === 1 && sites[0][0] === no && String(sites[0][1]).includes(day(6)), JSON.stringify(sites));
    bad(await follow({ outcome: 'Interested', next: day(4) }), /closed/); to(await call(N, '/sales/quote/edit?no=' + no), '/sales/quote/view?no=' + no);
  }
  { // a cash receipt
    const f = { name: 'Ramesh Kumar', mobile: '9431000002', address: 'Danapur', amount: '15,000', towards: 'Booking advance', visitNo: no, remarks: '' }, url = '/sales/receipts/new';
    assert.ok((await call(N, url + '?quote=' + no)).body.includes('value="Ramesh Kumar Singh"')); bad(await call(N, url, Object.assign({}, f, { amount: '200000' })), /2,00,000/); bad(await call(N, url, Object.assign({}, f, { amount: '0' })), /Enter the amount/); assert.strictEqual((await call(Object.assign({}, N, { salesRole: 'Sales Executive' }), url)).code, 403);
    const check = await call(N, url, f); assert.ok(check.code === 200 && check.body.includes('₹15,000') && /Fifteen Thousand/i.test(check.body)); assert.ok(!sheets.Receipts || sheets.Receipts.data.length < 2);
    const ref = newRef(), a = await call(N, url, Object.assign({ step: 'make', ref }, f)), b = await call(N, url, Object.assign({ step: 'make', ref }, f)); assert.strictEqual(a.to, b.to); assert.strictEqual(sheets.Receipts.data.length, 2);
    const rc = a.to.split('made=')[1]; assert.ok(/^RC-W-NM03-\d{6}-01$/.test(rc), a.to); assert.strictEqual(cell('Receipts', 'Receipt No', rc, 'Amount'), 15000);
    const mine = await sl.receipts({ mine: N.mobile }); assert.ok(mine.rows.length === 1 && mine.rows[0].receipt_no === rc); assert.strictEqual((await sl.receipts({ mine: B.mobile })).rows.length, 0);
    assert.strictEqual((await call(N, '/sales/receipts/pdf?no=' + rc)).type, 'application/pdf'); assert.strictEqual((await call(B, '/sales/receipts/pdf?no=' + rc)).code, 404); assert.strictEqual((await call(F, '/sales/receipts/pdf?no=' + rc)).code, 200);
  }
  assert.ok(sh.menu(N).find((g) => g.key === 'sales').pages.some((p) => p[0] === '/sales/receipts' || (p.href || p[1]) === '/sales/receipts') || JSON.stringify(sh.menu(N)).includes('/sales/receipts')); assert.ok(told > 10);
  await db.dropAll(); console.log('sales pages test: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
