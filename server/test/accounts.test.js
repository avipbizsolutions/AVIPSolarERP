'use strict';
// Accounts, start to finish, against a database (throw-away acc_test_ tables): parties, quotations, invoices, payments,
// e-way bill JSON, Tally XML, PDFs and every page, through the same request handler the server uses.
// Run: DB_USER=… DB_PASSWORD=… DB_NAME=… node test/accounts.test.js   (or from selftest.js on the server)
process.env.TABLE_PREFIX = process.env.TABLE_PREFIX || 'acc_test_';
process.env.TZ = 'Asia/Kolkata';
require('../env');
const assert = require('assert');
const { Readable } = require('stream');
const db = require('../db');
const A = require('../accounts');
const R = require('../accounts-routes');
const v = require('../views');

const SEC = {};
function call(user, method, url, form) {
  return new Promise((resolve, reject) => {
    const body = form ? new URLSearchParams(Object.assign({ csrf: user.csrf }, form)).toString() : '';
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    req.method = method; req.url = url; req.headers = { host: 'erp.avipsolar.in', origin: 'https://erp.avipsolar.in' };
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; Object.assign(this.headers, h || {}); }, end(b) { this.body = b; resolve(this); } };
    const send = (r, code, b, type, extra) => { r.writeHead(code, Object.assign({ 'Content-Type': type || 'text/html; charset=utf-8' }, SEC, extra || {})); r.end(b); };
    const go = (r, to) => { r.writeHead(303, { Location: to }); r.end(''); };
    const raw = (rq, max) => new Promise((ok, bad) => { const parts = []; let n = 0; rq.on('data', (c) => { n += c.length; if (n > max) bad(new Error('too large')); else parts.push(c); }); rq.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); rq.on('error', bad); });
    const sameSite = () => true;
    const u = new URL(url, 'http://x');
    const solarInvoices = async () => [{ number: 'AVS/26-27/005', date: Date.parse('2026-12-01T10:00:00+05:30'), name: 'Poonam Kumari', mobile: '9999999999', address: 'Patna', gstin: '', system: '3 kW on-grid',
      total: 199000, goods: 133056.61, goodsGst: 6652.84, service: 50496.06, serviceGst: 9089.30, roundOff: -0.01 + 0.2, cancelled: false, goodsRate: 5, serviceRate: 18, visitNo: 'NP-1' }];
    R.handle({ req, res, p: u.pathname, q: Object.fromEntries(u.searchParams), user, send, go, raw, sameSite, v, solarInvoices }).then((handled) => { if (!handled) resolve({ code: 404 }); }).catch(reject);
  });
}
const idOf = (r) => Number(new URL(r.headers.Location, 'http://x').searchParams.get('id'));
const ok = (r, what) => { assert.ok(r.code === 200 || r.code === 303, what + ': ' + r.code + ' ' + ((String(r.body || '').match(/note bad">([^<]*)/) || [])[1] || String(r.body || '').slice(0, 200))); return r; };
const page = (r, what) => { ok(r, what); const h = String(r.body); assert.ok(h.includes('</html>') && !/undefined|NaN|\[object Object\]/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), what + ': page has undefined/NaN'); return h; };

(async () => {
  await db.dropAll(); await db.migrate();
  const founder = { name: 'Atul Ujjawal', role: 'Admin', salesRole: 'Founder', csrf: 'tok', admin: true, sales: true, expense: true };
  const backend = { name: 'Back Office', role: '', salesRole: 'Backend Team', csrf: 'tok2', backend: true, sales: true };
  const nobody = { name: 'Exec', role: 'Member', salesRole: 'Executive', csrf: 't3' };
  assert.strictEqual((await call(nobody, 'GET', '/accounts')).code, 403, 'executives are kept out');

  // GST maths
  assert.ok(A.gstinOk('10ABNFA7064N1Z7') && A.gstinOk('27AAPFU0939F1ZV') && !A.gstinOk('10ABNFA7064N1Z8'));
  let c = A.compute([{ qty: 1, rate: 199000, gst: 5 }], { intra: true, inclusive: true });
  assert.strictEqual(c.total, 199000); assert.strictEqual(c.cgst, c.sgst);
  c = A.compute([{ qty: 3, rate: 1234.56, gst: 18, disc: 5 }, { qty: 2, rate: 99.99, gst: 12 }], { intra: true, inclusive: false });
  assert.ok(Math.abs(c.taxable + c.cgst + c.sgst + c.roundOff - c.total) < 0.001 && c.total === Math.round(c.total), 'parts add up');
  c = A.compute([{ qty: 10, rate: 1000, gst: 18 }], { intra: false });
  assert.strictEqual(c.igst, 1800); assert.strictEqual(c.total, 11800);

  // settings
  ok(await call(founder, 'POST', '/accounts/settings', Object.assign({}, A.DEFAULTS, { bankName: 'State Bank of India', bankAc: '1234567890', bankIfsc: 'SBIN0001234', banks: 'SBI Current A/c\nHDFC A/c' })), 'settings');
  assert.strictEqual((await A.settings()).bankName, 'State Bank of India');
  assert.ok(/Not saved/.test((await call(founder, 'POST', '/accounts/settings', Object.assign({}, A.DEFAULTS, { invPrefix: 'AVS' }))).body), 'AVS prefix refused');
  assert.ok(/Not saved/.test((await call(backend, 'POST', '/accounts/settings', A.DEFAULTS)).body), 'backend cannot change settings');

  // parties
  let r = ok(await call(founder, 'POST', '/accounts/parties/save', { name: 'Sun Traders', kind: 'Customer', gstin: '27AAPFU0939F1ZV', mobile: '9876543210', address: 'Shop 4, MG Road', place: 'Pune', pincode: '411001', state: '10', opening: '5,000' }), 'party');
  const sun = idOf(r);
  assert.strictEqual((await A.party(sun)).state, '27', 'state from GSTIN');
  r = await call(founder, 'POST', '/accounts/parties/save', { name: 'Bad GST', gstin: '27AAPFU0939F1ZX', state: '10' });
  assert.ok(r.code === 409 && /not valid/.test(r.body), 'bad GSTIN refused');
  r = ok(await call(founder, 'POST', '/accounts/parties/save', { name: 'Module Supplier Pvt Ltd', kind: 'Supplier', gstin: '29AAGCB7383J1Z4', state: '29', opening: '-50000' }), 'supplier');
  const sup = idOf(r);

  // a franchisee: a type of its own, chosen on the party page or on the form, and only for the party that was picked
  r = ok(await call(founder, 'POST', '/accounts/parties/save', { name: 'Araria Franchise', kind: 'Franchisee', state: '10' }), 'franchisee');
  const frId = idOf(r);
  assert.strictEqual((await A.party(frId)).kind, 'Franchisee');
  assert.deepStrictEqual((await A.parties({ kind: 'Franchisee' })).map((x) => x.name), ['Araria Franchise']);
  assert.ok(/<option value="Franchisee" selected>|<option selected value="Franchisee">/.test(page(await call(founder, 'GET', '/accounts/quotes/new?party=' + frId), 'franchisee quote form')), 'the form knows the type');
  const pf = (o) => Object.assign({ p_name: 'Araria Franchise', p_state: '10' }, o);
  await A.partyFromForm(pf({}), 'T'); await A.partyFromForm(pf({ p_kind: 'Customer' }), 'T');
  assert.strictEqual((await A.party(frId)).kind, 'Franchisee', 'not changed by a form that did not pick the party');
  await A.partyFromForm(pf({ party_id: String(frId), p_kind: 'Customer' }), 'T'); assert.strictEqual((await A.party(frId)).kind, 'Customer');
  await db.pool.query(`DELETE FROM ${db.T('acc_parties')} WHERE id = ?`, [frId]);
  { // the form's products carry both rates, per panel where the list is per watt
    const pr = require('../prices'), was = pr.latest;
    pr.latest = async () => ({ data: { hsn: [], items: [{ category: 'P', product: 'Bifacial DCR', brand: 'Adani', spec: '540 Wp', wp: '540', rate: '23.25', rate_fr: '22.75', rate_basis: 'Per Wp', unit: 'Panel', gst: '5' }, { category: 'P', product: 'Wire', rate: '40', rate_fr: '', rate_basis: 'Per Mtr', unit: 'Mtr', gst: '18' }] } });
    try { assert.deepStrictEqual((await R.products()).map((x) => [x.rate, x.fr]), [[12555, 12285], [40, 0]]); } finally { pr.latest = was; }
  }

  // a B2C quotation with GST-inclusive rates, for a new name: check page first, then save
  const ln = (i, o) => Object.fromEntries(Object.entries(o).map(([k, x]) => ['l' + i + '_' + k, x]));
  const qf = Object.assign({ ref: 'q-ref-00000001', date: A.today(), btype: 'B2C', inclusive: '1', p_name: 'Ramesh Kumar', p_mobile: '9431000000', p_address: 'Danapur', p_place: 'Patna', p_pincode: '801503', p_state: '10', n: '3', terms: 'Valid 15 days' },
    ln(0, { desc: '3 kW on-grid solar system', hsn: '8541', qty: '1', unit: 'SET', rate: '1,99,000', gst: '5' }), ln(1, { desc: '', qty: '', rate: '', gst: '18' }), ln(2, { desc: 'Extra cable', hsn: '8544', qty: '10', unit: 'MTR', rate: '59', gst: '18', disc: '10' }));
  let h = page(await call(founder, 'POST', '/accounts/quotes/new', Object.assign({ go: 'check' }, qf)), 'quote check');
  assert.ok(h.includes('Looks right') && h.includes('Rupees'), 'check page');
  assert.strictEqual((await A.docs('quote')).length, 0, 'nothing saved on check');
  r = ok(await call(founder, 'POST', '/accounts/quotes/new', Object.assign({ go: 'save' }, qf)), 'quote save');
  const qid = idOf(r);
  { // Duplicate in the list opens a new form filled from the quotation; nothing is saved until the form is
    const n = (await A.docs('quote', {})).length, d = await A.doc(qid);
    assert.ok(page(await call(founder, 'GET', '/accounts/quotes'), 'quotes').includes(`<a href="/accounts/quotes/new?copy=${qid}">Duplicate</a>`));
    const h = page(await call(founder, 'GET', '/accounts/quotes/new?copy=' + qid), 'duplicate');
    assert.ok(h.includes('Copied from ' + d.number), 'says what it is a copy of');
    assert.ok(!h.includes(`name="ref" value="${d.ref}"`) && !/name="id" value="\d/.test(h), 'a document of its own');
    assert.strictEqual((await A.docs('quote', {})).length, n);
  }
  { // the frame, the search and the picked quotation: each person finds only what they may open
    const sh = require('../shell'), sr = require('../search');
    const u = { founder: { admin: true, sales: true, expense: true }, manager: { sales: true, expense: true }, accounts: { role: 'Accounts', expense: true }, backend: { backend: true, sales: true } };
    const names = (x) => sh.menu(x).map((g) => g.name).join();
    assert.strictEqual(names(u.founder), 'Home,Sales,Expense,B2B,Billing,Prices,Team,Settings');
    assert.strictEqual(names(u.manager), 'Home,Sales,Expense,Billing'); assert.strictEqual(names(u.accounts), 'Home,Expense,Billing,Settings'); assert.strictEqual(names(u.backend), 'Home,Sales,Billing,Settings');
    assert.strictEqual(sh.menu(u.manager)[3].pages.map((x) => x[1]).join(), 'Tax invoices,Warranty packs');
    const at = (t, x) => sh.place(t, x || u.founder);
    { // the ribbon takes the page's heading and the section's colour; a printed sheet's own heading stays; phones get the bar
      const f = (tab, body, x) => sh.frame({ user: Object.assign({ name: 'A <b>', csrf: 'c' }, x || u.founder), tab, title: 'T', body });
      const e = f('/expense/claims', '<h1>Claims</h1><p>x</p>'), bar = (h) => h.slice(h.indexOf('class="bbar"'), h.indexOf('<details class="mnav"'));
      assert.ok(e.includes('<body class="app" style="--p:#6b3fa0') && e.includes('<div class="name"><h1>Claims</h1><span>Expense · ') && e.split('<h1').length === 2 && !e.includes('A <b>'));
      assert.ok(bar(e).includes('href="/expense/advances"') && !bar(e).includes('/sales') && bar(f('/', '<h1>Hi</h1>')).includes('href="/circle"') && bar(f('/', '<h1>Hi</h1>', u.accounts)).includes('href="/accounts"'));
      assert.ok(f('/prices/offer', '<h1 class="keep">Firm</h1>').includes('<header class="top own">') && f('/prices/offer', '<h1 class="keep">Firm</h1>').includes('<main><h1 class="keep">'));
    }
    assert.ok(at('/accounts/quotes/edit').at === '/accounts/quotes' && at('/accounts').at === '/accounts' && at('/users/edit').at === '/users' && at('/users?f=attention').at === '/users?f=attention' && at('/').at === '/' && at('/search').at === '');
    assert.ok(at('/circle/invoices').at === '/sales/invoices' && at('/circle/invoices').tabs.length === 3 && at('/accounts/invoices/view', u.accounts).at === '/accounts/invoices' && at('/sales/invoices/warranty').at === '/sales/invoices/warranty' && at('/sales/invoices/warranty/makers').at === '/settings');
    const found = await sr.find({ role: 'Accounts', name: 'T' }, 'RAMESH', async () => { throw new Error('not asked'); });
    assert.strictEqual(found.map((g) => g.title).join(), 'Parties,Quotations'); assert.ok(sr.page('<b>', []).includes('&lt;b&gt;'));
    assert.ok(!(await sr.find({ sales: false, name: 'T' }, 'ramesh', null)).length, 'nothing for a person without these pages');
    const h = page(await call(founder, 'GET', '/accounts/quotes?sel=' + qid), 'picked quotation');
    assert.ok(h.includes('box qone picked') && h.includes('/accounts/invoices/new?quote=' + qid) && h.includes('>Open 1</a>'));
    assert.ok(page(await call(founder, 'GET', '/accounts/quotes?status=Lost'), 'none').includes('No quotations match.'));
  }
  const q1 = await A.doc(qid);
  assert.ok(/^AVQ\/\d\d-\d\d\/001$/.test(q1.number) && q1.status === 'Open' && q1.lines.length === 2 && !q1.b2b && q1.party.name === 'Ramesh Kumar', JSON.stringify(q1).slice(0, 300));
  assert.strictEqual(Number(q1.total), 199000 + 531, 'inclusive total');
  assert.strictEqual(idOf(await call(founder, 'POST', '/accounts/quotes/new', Object.assign({ go: 'save' }, qf))), qid, 'same form twice: one quotation');
  assert.ok((await A.parties()).some((p) => p.name === 'Ramesh Kumar'), 'new party added');
  page(await call(founder, 'GET', '/accounts/quotes/view?id=' + qid), 'quote view');
  r = await call(founder, 'GET', '/accounts/quotes/pdf?id=' + qid); assert.ok(r.code === 200 && r.body.slice(0, 4).toString() === '%PDF', 'quote pdf');

  // B2B without GSTIN is refused; B2B inter-state invoice to Sun Traders (IGST); from the quotation for Ramesh (intra-state, CGST+SGST)
  r = await call(founder, 'POST', '/accounts/invoices/new', Object.assign({}, qf, { go: 'check', btype: 'B2B', ref: 'i-ref-00000009' }));
  assert.ok(r.code === 409 && /needs the buyer/.test(r.body), 'B2B needs GSTIN');
  const inf = Object.assign({ ref: 'i-ref-00000001', date: A.today(), btype: 'B2B', inclusive: '0', party_id: String(sun), p_name: 'Sun Traders', p_gstin: '27AAPFU0939F1ZV', p_state: '27', n: '2', po_no: 'PO-77' },
    ln(0, { desc: 'Solar panel 550 Wp', hsn: '85414300', qty: '20', unit: 'NOS', rate: '13,750', gst: '5' }), ln(1, { desc: 'Inverter 5 kW', hsn: '8504', qty: '2', unit: 'NOS', rate: '42000', gst: '18' }));
  r = ok(await call(backend, 'POST', '/accounts/invoices/new', Object.assign({ go: 'save' }, inf)), 'invoice save');
  const iid = idOf(r), i1 = await A.doc(iid);
  assert.ok(/^AVB\/\d\d-\d\d\/001$/.test(i1.number) && i1.b2b && i1.pos === '27' && Number(i1.cgst) === 0 && Number(i1.igst) === 13750 + 15120, JSON.stringify(i1).slice(0, 400));
  assert.strictEqual(Number(i1.total), 275000 + 84000 + 13750 + 15120);
  r = ok(await call(founder, 'GET', '/accounts/invoices/new?quote=' + qid), 'invoice from quote');
  assert.ok(r.body.includes('name="from_quote" value="' + qid + '"') && r.body.includes('3 kW on-grid solar system'), 'prefilled from quotation');
  const f2 = Object.assign({}, qf, { ref: 'i-ref-00000002', from_quote: String(qid), go: 'save' });
  const iid2 = idOf(ok(await call(founder, 'POST', '/accounts/invoices/new', f2), 'invoice 2'));
  const i2 = await A.doc(iid2);
  assert.ok(i2.number.endsWith('/002') && Number(i2.cgst) === Number(i2.sgst) && Number(i2.igst) === 0 && Number(i2.total) === 199531, 'intra-state invoice');
  assert.strictEqual((await A.doc(qid)).status, 'Converted'); assert.strictEqual((await A.doc(qid)).converted_to, i2.number);
  // an invoice cannot be dated before the last one
  r = await call(founder, 'POST', '/accounts/invoices/new', Object.assign({}, f2, { ref: 'i-ref-00000003', date: A.addDays(A.today(), -1), from_quote: '' }));
  if (A.fyOf(A.addDays(A.today(), -1)) === A.fyOf(A.today())) assert.ok(r.code === 409 && /cannot be dated earlier/.test(r.body), 'date order kept');

  r = await call(founder, 'POST', '/accounts/invoices/new', Object.assign({}, inf, { ref: 'i-ref-00000020', go: 'check', l1_hsn: '' }));
  assert.ok(r.code === 409 && /HSN\/SAC code/.test(r.body), 'invoice needs HSN');
  // edit (founder), not backend; IRN; e-way bill
  assert.ok(/Only founders/.test((await call(backend, 'GET', '/accounts/invoices/edit?id=' + iid2)).headers.Location ? decodeURIComponent((await call(backend, 'GET', '/accounts/invoices/edit?id=' + iid2)).headers.Location) : ''), 'backend cannot edit');
  const ef = Object.assign({}, f2, { id: String(iid2), go: 'save', ref: i2.ref }, ln(0, { desc: '3 kW on-grid solar system', hsn: '8541', qty: '1', unit: 'SET', rate: '2,00,000', gst: '5' }));
  ok(await call(founder, 'POST', '/accounts/invoices/edit', ef), 'edit');
  const i2b = await A.doc(iid2); assert.ok(i2b.number === i2.number && Number(i2b.total) === 200531 && i2b.log.length === 1, 'edited, number kept');
  r = await call(founder, 'POST', '/accounts/ewaybill/save', { id: iid, mode: '1', vehicleNo: 'br 01 ab 1234', distance: '0', fromPincode: '801109', toPincode: '411001', toPlace: 'Pune' });
  ok(r, 'ewb save'); assert.strictEqual((await A.doc(iid)).ewb.vehicleNo, 'BR01AB1234');
  r = await call(founder, 'GET', '/accounts/ewaybill.json?id=' + iid);
  const ej = JSON.parse(r.body); const b = ej.billLists[0];
  assert.ok(b.docNo === i1.number && b.toGstin === '27AAPFU0939F1ZV' && b.toStateCode === 27 && b.igstValue === 28870 && b.itemList.length === 2 && b.itemList[0].igstRate === 5 && b.totInvValue === Number(i1.total), JSON.stringify(b).slice(0, 300));
  assert.ok(/12 digits/.test((await call(founder, 'POST', '/accounts/ewaybill/number', { id: iid, ewb_no: '123', ewb_date: A.today() })).body));
  ok(await call(founder, 'POST', '/accounts/ewaybill/number', { id: iid, ewb_no: '3410 1234 5678', ewb_date: A.today() }), 'ewb no');
  assert.strictEqual((await A.doc(iid)).ewb_no, '341012345678');
  assert.ok(/IRN or e-way bill/.test((await call(founder, 'POST', '/accounts/invoices/edit', Object.assign({}, inf, { id: String(iid), go: 'save' }))).body), 'no edit after e-way bill');
  page(await call(founder, 'GET', '/accounts/ewaybills'), 'ewb list');
  r = await call(founder, 'GET', '/accounts/invoices/pdf?id=' + iid); assert.ok(r.code === 200 && r.body.slice(0, 4).toString() === '%PDF', 'invoice pdf');
  require('fs').writeFileSync(require('os').tmpdir() + '/acc-invoice.pdf', r.body);
  require('fs').writeFileSync(require('os').tmpdir() + '/acc-quote.pdf', (await call(founder, 'GET', '/accounts/quotes/pdf?id=' + qid)).body);

  // payments
  r = await call(founder, 'POST', '/accounts/payments/new', { dir: 'in', form_ref: 'pay-ref-0001', party_id: sun, date: A.today(), amount: '9,99,999', mode: 'UPI', doc_id: iid });
  assert.ok(r.code === 409 && /is due on/.test(r.body), 'no more than due');
  const pin = idOf(ok(await call(backend, 'POST', '/accounts/payments/new', { dir: 'in', form_ref: 'pay-ref-0001', party_id: sun, date: A.today(), amount: '1,00,000', mode: 'Bank transfer', bank: 'HDFC A/c', ref: 'UTR123', doc_id: iid }), 'pay in'));
  ok(await call(founder, 'POST', '/accounts/payments/new', { dir: 'out', form_ref: 'pay-ref-0002', party_id: sup, date: A.today(), amount: '20000', mode: 'Cash' }), 'pay out');
  assert.strictEqual(idOf(await call(backend, 'POST', '/accounts/payments/new', { dir: 'in', form_ref: 'pay-ref-0001', party_id: sun, date: A.today(), amount: '1,00,000', mode: 'Bank transfer', doc_id: iid })), pin, 'same payment once');
  const pm = await A.payment(pin); assert.ok(/^RCT\//.test(pm.number) && pm.bank === 'HDFC A/c' && pm.doc_no === i1.number);
  r = await call(founder, 'GET', '/accounts/payments/pdf?id=' + pin); assert.ok(r.body.slice(0, 4).toString() === '%PDF', 'receipt pdf');
  const st = await A.statement(sun);
  assert.strictEqual(st.closing, 5000 + Number(i1.total) - 100000, 'statement balance');
  const ps = await A.parties(); assert.strictEqual(ps.find((p) => p.id === sup).balance, -30000, 'supplier balance');
  assert.ok(/Payments are recorded/.test((await call(founder, 'POST', '/accounts/invoices/cancel', { id: iid })).body), 'cannot cancel with payments');

  // Tally
  const t = A.tallyXml({ invoices: (await A.docs('invoice')).reverse(), payments: (await A.payments()).reverse(), solar: [] }, await A.settings());
  assert.deepStrictEqual(t.counts, { invoices: 2, receipts: 1, payments: 1, ledgers: t.counts.ledgers });
  for (const x of [t.masters, t.vouchers]) { const open = (x.match(/<[A-Z][A-Z.]*[ >]/g) || []).length, close = (x.match(/<\/[A-Z][A-Z.]*>/g) || []).length; assert.strictEqual(open, close, 'balanced tags'); }
  // each Sales voucher balances: the amounts add up to zero
  for (const vch of t.vouchers.split('<VOUCHER ').slice(1)) { const sum = (vch.match(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g) || []).filter((_, i, all) => true).map((m) => Number(m.replace(/<\/?AMOUNT>/g, ''))); const top = vch.replace(/<BILLALLOCATIONS\.LIST>[\s\S]*?<\/BILLALLOCATIONS\.LIST>/g, ''); const s2 = (top.match(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g) || []).reduce((a, m) => a + Math.round(Number(m.replace(/<\/?AMOUNT>/g, '')) * 100), 0); void sum; assert.strictEqual(s2, 0, 'voucher balances: ' + vch.slice(0, 200)); }
  assert.ok(t.vouchers.includes('<LEDGERNAME>Sales IGST 5%</LEDGERNAME>') && t.vouchers.includes('<LEDGERNAME>Output IGST</LEDGERNAME>') && t.vouchers.includes('<LEDGERNAME>HDFC A/c</LEDGERNAME>'));
  assert.ok(t.masters.includes('<PARTYGSTIN>27AAPFU0939F1ZV</PARTYGSTIN>') && t.masters.includes('<PARENT>Sundry Creditors</PARENT>'));
  r = await call(founder, 'GET', `/accounts/tally/vouchers.xml?from=${A.fyRange(A.today())[0]}&to=${A.today()}&inv=1&pay=1&solar=1`);
  assert.ok(r.code === 200 && r.body.includes('AVS/26-27/005') && r.body.includes('Sales GST 5%'), 'solar invoices in the export');
  for (const vch of r.body.split('<VOUCHER ').slice(1)) { const top = vch.replace(/<BILLALLOCATIONS\.LIST>[\s\S]*?<\/BILLALLOCATIONS\.LIST>/g, ''); assert.strictEqual((top.match(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g) || []).reduce((a, m) => a + Math.round(Number(m.replace(/<\/?AMOUNT>/g, '')) * 100), 0), 0, 'balances'); }
  require('fs').writeFileSync(require('os').tmpdir() + '/acc-vouchers.xml', r.body);
  require('fs').writeFileSync(require('os').tmpdir() + '/acc-masters.xml', (await call(founder, 'GET', `/accounts/tally/masters.xml?from=${A.fyRange(A.today())[0]}&to=${A.today()}&inv=1&pay=1&solar=1`)).body);
  const csv = (await call(founder, 'GET', '/accounts/invoices.csv')).body; assert.ok(csv.split('\r\n').length >= 5 && csv.includes('27AAPFU0939F1ZV'), 'register');

  { // the app's cost estimates in the Quotations list, for everyone who uses Accounts: each can become a quotation
    const AC = require('../accounts-circle'), line = (o) => Object.assign({ name: 'Mono 550 Wp', spec: 'Panels · DCR', unit: 'Nos', price: 13750, gst: 5, qty: 10, hsn: '85414300' }, o);
    const log = (o) => Object.assign({ 'Created On': new Date(), 'Quotation No': 'CE-261220-01', 'Surya Saathi Company': 'Ramdhari <Solar>', 'Contact Person': 'Asha', Mobile: '9822222222', GSTIN: '', Items: 'Mono 550 Wp x 10; DC wire x 90', 'Sub Total': 141100, GST: 7730, 'Grand Total': 148830, 'Made By': 'Ravi (AVIP Team)', 'Special Rates': '', 'Device ID': 'd1',
      'Estimate Data (app)': JSON.stringify({ lines: [line(), line({ name: 'DC wire', spec: '', unit: 'Mtr', price: 40, gst: 18, qty: 90, hsn: '' })] }) }, o);
    const es = AC.estimatesOf([log(), log({ 'Device ID': 'd2', 'Surya Saathi Company': 'Sunrise', 'Estimate Data (app)': '' }), log({ 'Quotation No': '' })]);
    assert.ok(es.length === 2 && es[0].id !== es[1].id, 'the same number from two phones stays two estimates');
    AC._setEstimates(es);
    r = page(await call(founder, 'GET', '/accounts/quotes'), 'list with estimates'); assert.ok(r.includes('App estimates 2') && r.includes('Ramdhari &lt;Solar&gt;') && !r.includes('<Solar>'));
    r = page(await call(founder, 'GET', '/accounts/quotes?status=App&q=ramdhari&sel=' + es[0].id), 'estimates only'); assert.ok(r.includes('1 app estimate ·') && r.includes('DC wire x 90') && !r.includes('Sunrise') && r.includes('/accounts/quotes/new?estimate=' + es[0].id));
    assert.ok(!page(await call(founder, 'GET', '/accounts/quotes?status=Open'), 'open only').includes('CE-261220-01'));
    for (const u of [backend, { name: 'Acc', role: 'Accounts', csrf: 't4' }]) {
      assert.ok(page(await call(u, 'GET', '/accounts/quotes?status=App'), 'estimates for ' + u.name).includes('CE-261220-01'));
      assert.ok(page(await call(u, 'GET', '/accounts/quotes/new?estimate=' + es[0].id), 'quotation from an estimate, ' + u.name).includes('Filled from app estimate'));
      assert.ok((await require('../search').find(Object.assign({}, u, { sales: false }), 'ramdhari', null)).some((g) => g.title === 'App estimates'));
    }
    assert.strictEqual((await call(nobody, 'GET', '/accounts/quotes?status=App')).code, 403);
    r = page(await call(founder, 'GET', '/accounts/quotes/new?estimate=' + es[0].id), 'quotation from an estimate');
    assert.ok(/name="l0_rate" value="13750"/.test(r) && /name="l1_qty" value="90"/.test(r) && /name="l0_hsn" value="85414300"/.test(r) && r.includes('Filled from app estimate CE-261220-01'), 'items filled');
    assert.ok(/<option value="MTR" selected|<option selected value="MTR"|<option[^>]*selected[^>]*>MTR/.test(r), 'unit of the wire');
    const fail = await call(founder, 'GET', '/accounts/quotes/new?estimate=' + es[1].id); assert.strictEqual(fail.code, 303);
    const hit = await require('../search').find({ admin: true, name: 'T' }, 'ramdhari', null); assert.ok(hit.some((g) => g.title === 'App estimates' && g.rows[0].name === 'CE-261220-01'));
    AC._setEstimates(null);
  }

  // every page renders for both
  for (const u of [founder, backend]) {
    for (const url of ['/accounts', '/accounts/quotes', '/accounts/invoices', '/accounts/payments', '/accounts/parties', '/accounts/parties/new', '/accounts/parties/view?id=' + sun, '/accounts/parties/edit?id=' + sun,
      '/accounts/quotes/new', '/accounts/invoices/new?party=' + sun, '/accounts/invoices/view?id=' + iid, '/accounts/invoices/view?id=' + iid2, '/accounts/payments/new?dir=in&doc=' + iid2 + '&party=' + i2.party_id,
      '/accounts/payments/new?dir=out', '/accounts/payments/view?id=' + pin, '/accounts/ewaybill?id=' + iid2, '/accounts/tally', '/accounts/settings', '/accounts/quotes/new?copy=' + qid, '/accounts/invoices/cancel?id=' + iid2]) {
      const res = await call(u, 'GET', url);
      if (res.code === 303) continue;
      page(res, url);
    }
  }
  // cancel a payment, then the invoice
  ok(await call(founder, 'POST', '/accounts/payments/cancel', { id: pin, reason: 'test' }), 'cancel pay');
  ok(await call(founder, 'POST', '/accounts/invoices/cancel', { id: iid, reason: 'test' }), 'cancel inv');
  assert.strictEqual((await A.doc(iid)).status, 'Cancelled');
  r = await call(founder, 'GET', '/accounts/invoices/pdf?id=' + iid); assert.ok(r.body.slice(0, 4).toString() === '%PDF');
  // a numbering after a failed save leaves no gap
  r = await call(founder, 'POST', '/accounts/invoices/new', Object.assign({}, inf, { ref: 'i-ref-00000010', go: 'save', p_gstin: '27AAPFU0939F1ZX' }));
  assert.strictEqual(r.code, 409);
  const i3 = await A.doc(idOf(ok(await call(founder, 'POST', '/accounts/invoices/new', Object.assign({}, inf, { ref: 'i-ref-00000011', go: 'save' })), 'invoice 3')));
  assert.ok(i3.number.endsWith('/003'), 'no gap: ' + i3.number);
  if (!process.env.KEEP) await db.dropAll();
  console.log('accounts test passed');
  if (require.main === module) process.exit(0);
})().catch(async (e) => { console.error('accounts test FAILED:', e.stack || e.message); try { if (!process.env.KEEP) await db.dropAll(); } catch (_) {} process.exit(1); });
