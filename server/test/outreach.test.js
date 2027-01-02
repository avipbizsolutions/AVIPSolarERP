'use strict';
// B2B outreach on sample data: bringing vendors in, team and targets, assigning, what the app asks and sends, the founders' report.
// Needs the database (test tables). Run: node server/test/outreach.test.js
process.env.TZ = 'Asia/Kolkata'; process.env.TABLE_PREFIX = 'tst_o_';
require('../env');
const assert = require('assert'), { Readable } = require('stream'), db = require('../db'), O = require('../outreach'), R = require('../outreach-routes'), ci = require('../circle'), v = require('../views'), { T, pool } = db;
const PEOPLE = [['1', 'Asha Founder', 'Founder'], ['2', 'Neha Manager', 'Sales Manager'], ['3', 'Ravi <Seller>', 'Sales Executive'], ['4', 'Dev Dispatch', 'Dispatch']].map(([id, name, role]) => ({ id, name, role, mobile: '900000000' + id }));

(async () => {
  await db.dropAll(); await db.migrate(); await db.setting('circle_moved_at', String(Date.now()));
  const gas = { expense: { admin: async () => ({ ok: true, people: PEOPLE }) } }, user = (i) => ({ id: PEOPLE[i].id, name: PEOPLE[i].name, role: 'Member', salesRole: '', csrf: 'c', admin: i === 0, circle: { role: PEOPLE[i].role, mobile: PEOPLE[i].mobile } }), F = user(0);
  async function call(u, url, form) {
    const a = new URL(url, 'http://x'), out = {}, body = form && new URLSearchParams([['csrf', form.csrf || 'c']]); if (form) for (const [k, x] of Object.entries(form)) if (k !== 'csrf') for (const y of [].concat(x)) body.append(k, y);
    const req = Readable.from([]); req.method = form ? 'POST' : 'GET'; req.headers = {};
    await R.handle({ req, res: {}, p: a.pathname, q: Object.fromEntries(a.searchParams), user: u, v, gas, sameSite: () => true, raw: async () => body.toString(), send: (_, code, b, type) => Object.assign(out, { code, type, body: String(b) }), go: (_, to) => Object.assign(out, { to: decodeURIComponent(to.replace(/\+/g, ' ')) }) });
    return out;
  }
  const key = await ci.key(), app = (i, kind, d) => ci.handle(JSON.stringify({ key, kind, user: { name: PEOPLE[i].name, mobile: PEOPLE[i].mobile, circle: PEOPLE[i].role }, d: d || {} })), one = async (m) => (await pool.query(`SELECT * FROM ${T('outreach_vendors')} WHERE mobile = ?`, [m]))[0][0], today = O.dayOf(Date.now());
  const VP = '/b2b/outreach/vendors', TP = '/b2b/outreach/team';

  { // only founders; a form of another login saves nothing
    for (const u of [1, 2, 3]) assert.strictEqual((await call(user(u), '/b2b/outreach')).code, 403);
    for (const u of ['/b2b/outreach', VP, TP]) assert.strictEqual((await call(F, u)).code, 200); assert.strictEqual((await call(F, TP, { csrf: 'z', what: 'add', who: PEOPLE[1].mobile })).code, 403);
    assert.ok((await call(F, '/b2b/outreach')).body.includes('To start:'));
    const menu = (u) => v.layout({ tab: '/', title: 'x', body: '<h1>x</h1>', user: u, quiet: true }); assert.ok(menu(F).includes('/b2b/outreach') && !menu(user(1)).includes('/b2b/outreach'));
  }
  { // the team comes from the B2B sales roles; a district belongs to one person
    const t = (await call(F, TP)).body; assert.ok(t.includes('Neha Manager') && t.includes('Ravi &lt;Seller&gt;') && !t.includes('Dev Dispatch')); assert.strictEqual((await call(F, TP, { what: 'add', who: PEOPLE[3].mobile })).code, 409);
    await call(F, TP, { what: 'add', who: PEOPLE[1].mobile }); await call(F, TP, { what: 'add', who: PEOPLE[2].mobile });
    const save = (o) => call(F, TP, Object.assign({ what: 'save', day: ['0', '1', '2', '3', '4', '5', '6'], auto: '1', calls_9000000002: '30', wa_9000000002: '20', fresh_9000000002: '10', calls_9000000003: '2', wa_9000000003: '1', fresh_9000000003: '5', d_9000000002: ['Patna', 'Nalanda'], d_9000000003: 'Gaya' }, o));
    const two = await save({ d_9000000003: ['Gaya', 'Patna'] }); assert.ok(two.code === 409 && two.body.includes('Patna is given to both')); assert.ok((await save({})).to.includes('Saved')); assert.deepStrictEqual(((await O.team()).map((x) => [x.calls, x.districts.join()])), [[30, 'Patna,Nalanda'], [2, 'Gaya']]);
  }
  { // vendors: a pasted sheet, the same again, a CSV with quotes, a changed phone number
    const head = 'Vendor Name\tContact Person\tMobile\tEmail\tBihar Installations\tStatus\tJoined / Not Joined\tDistrict\n';
    const r = await call(F, VP, { what: 'import', sheet: head + 'Gaya Solar\tAnil\t98111 00001\tA@x.in\t42\tInvited\tJoined\tGaya\nPatna Urja\t\t9811100002\tp@x.in\t7\tNot contacted\tNot Joined\tPatna\nStop Co\t\t9811100003\t\t0\tDo not contact\t\tGaya\nNo Phone\t\t123\t\t0\t\t\t\nSiwan Power\t\t9811100004\t\t1,204\tWrong number\t\tSIWAN\nGaya Solar Two\t\t9811100001\t\t1\t\t\t\n' });
    assert.ok(r.to.includes('4 vendors added') && r.to.includes('2 left out') && r.to.includes('2 vendors went to'), r.to || r.body.slice(-300));
    const g = await one('9811100001'), s = await one('9811100004'); assert.deepStrictEqual([g.owner, g.joined, g.installs, g.email, s.owner, s.district, s.installs, s.note], ['9000000003', 1, 42, 'a@x.in', '', 'Siwan', 1204, 'Vendor sheet: Wrong number']); assert.deepStrictEqual([(await one('9811100003')).status, (await one('9811100003')).owner], ['Not interested', '']);
    await pool.query(`UPDATE ${T('outreach_vendors')} SET status = 'Interested', owner = '9000000002' WHERE id = ?`, [g.id]);
    const again = await call(F, VP, { what: 'import', sheet: '\ufeffVendor Name,Mobile,Email,Bihar Installations\r\n"Gaya Solar, Gaya ""New""",9811199999,a@x.in,50\r\n' }); assert.ok(again.to.includes('0 vendors added, 1 brought up to date'));
    const n = await one('9811199999'); assert.deepStrictEqual([n.id, n.name, n.installs, n.status, n.owner, n.district, n.joined], [g.id, 'Gaya Solar, Gaya "New"', 50, 'Interested', '9000000002', 'Gaya', 1], 'person, status and history stay');
    assert.strictEqual((await call(F, VP, { what: 'import', sheet: 'just text' })).code, 409); await pool.query(`UPDATE ${T('outreach_vendors')} SET status = 'New' WHERE id = ?`, [g.id]);
    await pool.query(`INSERT INTO ${T('acc_parties')} (kind, name, gstin, mobile, place, created_at, updated_at) VALUES ('Customer','Buxar Traders','10AWXPK3302J1ZM','9811100005','Buxar',NOW(),NOW()), ('Supplier','Big Supplier','10AWXPK3302J1ZN','9811100006','Patna',NOW(),NOW())`); assert.ok((await call(F, VP, { what: 'parties' })).to.includes('1 vendor added'));
  }
  const gaya = await one('9811199999'), patna = await one('9811100002');
  { // assigning: ticked ones, a filter, a district, equally
    assert.strictEqual((await call(F, VP, { what: 'assign', to: '9000000003' })).code, 409, 'nothing ticked'); assert.ok((await call(F, VP, { what: 'assign', v: String(gaya.id), to: '9000000003' })).to.includes('1 vendor given to Ravi')); assert.strictEqual((await call(F, VP, { what: 'assign', v: String(gaya.id), to: '9000000009' })).code, 409);
    await call(F, VP, { what: 'assign', all: '1', f_q: '98111', f_district: 'Patna', to: '-' }); assert.deepStrictEqual([(await one('9811100002')).owner, (await one('9811199999')).owner], ['', '9000000003']); await call(F, VP, { what: 'district', district: 'Patna', to: '9000000002' }); assert.strictEqual((await one('9811100002')).owner, '9000000002');
    const d = await call(F, VP, { what: 'divide' }); assert.ok(d.to.includes('Divided'), d.to); assert.strictEqual((await one('9811100003')).owner, '', 'a vendor who said no is not handed out'); const c = (await O.team()).map((t) => t.vendors); assert.ok(Math.abs(c[0] - c[1]) <= 1, String(c));
    const l = (await call(F, VP + '?owner=-')).body; assert.ok(l.includes('Stop Co') && !l.includes('Patna Urja') && (await call(F, VP + "?q=%25'")).body.includes('No vendor fits'));
  }
  { // the app: the list, a call, the result, a message; each once
    assert.ok(/NOACCESS/.test((await app(3, 'outreachDay')).error)); let d = await app(2, 'outreachDay'); assert.ok(d.ok && d.member && d.target.calls === 2 && d.vendors.some((x) => x.id === gaya.id) && d.templates.length >= 2 && d.templates[0].text.includes('Ravi'));
    assert.ok((await app(2, 'outreachVendor', { id: patna.id })).error.includes('not in your list')); const at = Date.now() - 300000, one1 = { mobile: '9811199999', at, dur: 228, dir: 'out' };
    assert.strictEqual((await app(2, 'outreachCalls', { calls: [one1, { mobile: '9811100002', at, dur: 5, dir: 'out' }, { mobile: '9999999999', at, dur: 5, dir: 'out' }, Object.assign({}, one1, { at: at + 9e6 * 100 })] })).saved, 1, 'only own vendors'); assert.strictEqual((await app(2, 'outreachCalls', { calls: [one1] })).saved, 0);
    d = await app(2, 'outreachDay'); const w = d.vendors.find((x) => x.id === gaya.id); assert.ok(w.wait && w.status === 'Called' && d.done.calls === 1 && d.done.talk === 228 && d.done.fresh === 1);
    const res = { id: gaya.id, result: 'rate', note: 'Needs <10> panels', next: O.addDays(today, 1), ref: 'abc12345', at: Date.now(), hand: true }; assert.ok((await app(2, 'outreachResult', res)).ok && (await app(2, 'outreachResult', res)).again); assert.ok(/today on/.test((await app(2, 'outreachResult', Object.assign({}, res, { ref: 'abc12346', next: '2020-01-01' }))).error)); assert.ok((await app(2, 'outreachResult', { id: gaya.id, result: 'zz', ref: 'abc12347' })).error);
    d = await app(2, 'outreachDay'); assert.deepStrictEqual([d.done.calls, d.vendors.find((x) => x.id === gaya.id)].map((x) => (typeof x === 'number' ? x : [x.status, x.next, x.wait, x.note].join())), [1, `Rate asked,${O.addDays(today, 1)},false,Needs <10> panels`], 'the call in the history is not counted twice');
    await app(1, 'outreachWa', { id: patna.id, template: 'intro', ref: 'wa123456', at: Date.now() }); const p = await one('9811100002'); assert.deepStrictEqual([p.status, p.next_on], ['Message sent', O.addDays(today, 2)]);
    // by hand when the phone shows no call; the history's own entry then replaces it
    await app(1, 'outreachResult', { id: patna.id, result: 'noans', next: today, ref: 'hand1234', at: Date.now(), hand: true }); assert.strictEqual((await app(1, 'outreachDay')).done.calls, 1); await app(1, 'outreachCalls', { calls: [{ mobile: '9811100002', at: Date.now() - 60000, dur: 0, dir: 'out' }] }); assert.strictEqual((await app(1, 'outreachDay')).done.calls, 1);
    const h = await app(2, 'outreachVendor', { id: gaya.id }); assert.deepStrictEqual(h.history.map((x) => x.kind), ['result', 'call']); assert.ok(h.history[0].by.startsWith('Ravi')); assert.ok((await app(0, 'outreachVendor', { id: gaya.id })).ok, 'a founder opens any vendor');
  }
  { // the report
    await pool.query(`UPDATE ${T('outreach_vendors')} SET next_on = ? WHERE id = ?`, [O.addDays(today, -2), patna.id]); const [[party]] = await pool.query(`SELECT id FROM ${T('acc_parties')} WHERE mobile = '9811100005'`); await pool.query(`UPDATE ${T('acc_parties')} SET mobile = '9811199999' WHERE id = ?`, [party.id]);
    await pool.query(`INSERT INTO ${T('acc_docs')} (kind, number, date, party_id, party, pos, items, taxable, cgst, sgst, igst, total, status, ref, created_at, updated_at) VALUES ('quote','Q1',?,?,'{}','10','[]',1,0,0,0,1,'Open','r1',NOW(),NOW())`, [today, party.id]);
    for (const [i, r] of [['Invoice No', 'Invoice Date', 'Status', 'Mobile'], ['B/1', { d: Date.now() }, 'Issued', '9811199999'], ['B/2', { d: Date.now() }, 'Cancelled', '9811199999']].entries()) await pool.query(`INSERT INTO ${T('circle_rows')} (sheet, row_no, cells) VALUES ('Tax Invoices', ?, ?)`, [i + 1, JSON.stringify(r)]);
    const r = await O.report('today'), ravi = r.people.find((p) => p.name.startsWith('Ravi')), neha = r.people.find((p) => p.name.startsWith('Neha')); assert.deepStrictEqual([ravi.calls, ravi.tCalls, ravi.answered, ravi.talk, ravi.hot, ravi.quotes, ravi.orders, ravi.late], [1, 2, 1, 228, 1, 1, 1, 0]); assert.deepStrictEqual([neha.wa, neha.calls, neha.late, r.late[0].days], [1, 1, 1, 2]); assert.deepStrictEqual(r.funnel, { met: 2, hot: 1, quote: 1, order: 1 });
    assert.strictEqual((await O.report('month')).people.find((p) => p.name.startsWith('Ravi')).tCalls, 2, 'targets count from the day a person joined'); for (const k of Object.keys(O.PERIODS)) assert.strictEqual((await call(F, '/b2b/outreach?period=' + k)).code, 200);
    const page = (await call(F, '/b2b/outreach')).body; assert.ok(page.includes('2 days late') && page.includes('Ravi &lt;Seller&gt;') && !page.includes('<Seller>')); assert.ok((await call(F, '/b2b/outreach/report.csv')).body.includes('"Neha Manager",1,30')); assert.ok((await app(0, 'outreachReport', { period: 'week' })).people.length === 2 && /Only founders/.test((await app(1, 'outreachReport')).error));
  }
  { // off the team: the vendors wait, the past stays
    await call(F, TP, { what: 'drop', who: '9000000003' }); assert.strictEqual((await one('9811199999')).owner, ''); assert.strictEqual((await O.report('today')).people.find((p) => p.name.startsWith('Ravi')).calls, 1); assert.strictEqual((await app(2, 'outreachDay')).member, false);
  }
  await db.dropAll(); console.log('outreach test passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
