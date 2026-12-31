'use strict';
// The working pages of Expense against the app's real office script on a sample office: a new claim, bill photos, correct and send again, delete,
// asking for an advance, a person's statement, the map of a journey, who may see what. No link to Google or to the real records. Needs the database (test tables).
// Run: node server/test/expense-work.test.js (skips itself when the office script is not in gas/expense)
process.env.TZ = 'Asia/Kolkata'; process.env.TABLE_PREFIX = 'tst_e_';
require('../env');
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path'), { Readable } = require('stream');
const db = require('../db'), O = require('./expense-office'), R = require('../expense-work-routes'), v = require('../views'), sync = require('../sync'), ex = require('../expense'), rt = require('../gas/runtime'), { idsIn } = require('../gas');
if (!O.available()) { console.log('expense pages test: skipped (office script not here)'); process.exit(0); }
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]), day = (n) => new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);

(async () => {
  await db.dropAll(); await db.migrate(); await O.seed();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-')), w = O.office(dir), photos = rt.photoStore(dir, () => { throw new Error('no web in test'); });
  await w.ask({ type: 'load' }); let told = 0;
  const fresh = async () => sync.importExpense(await w.ask({ type: 'export' })); await fresh();
  const gas = { idsIn, photos, expense: { isMaster: () => true, admin: (m) => w.ask(m) } };
  const person = (id) => { const p = O.PEOPLE.find((x) => x.id === id); return { id: p.id, name: p.name, role: p.role, expense: p.role !== 'Member', admin: p.role === 'Admin', csrf: 'c' }; };
  const A = person('AVIP001'), S = person('AVIP003'), V = person('AVIP005'), X = person('AVIP008');
  async function call(user, url, form, files) {
    const u = new URL(url, 'http://x'), out = {}; let body = [], headers = {};
    if (files) { const B = 'b0undary', f = Object.entries(Object.assign({ csrf: 'c' }, form)); headers = { 'content-type': 'multipart/form-data; boundary=' + B };
      body = [Buffer.concat(f.map(([k, x]) => Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${x}\r\n`)).concat(...files.map((x) => [Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="bill"; filename="b.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), x, Buffer.from('\r\n')]), Buffer.from(`--${B}--\r\n`)))]; headers['content-length'] = String(body[0].length); }
    else if (form) body = [Buffer.from(new URLSearchParams(Object.assign({ csrf: 'c' }, form)).toString())];
    const req = Readable.from(body); req.method = form ? 'POST' : 'GET'; req.headers = headers;
    await R.handle({ req, res: {}, p: u.pathname, q: Object.fromEntries(u.searchParams), user, v, gas, push: { notify: () => { told++; } }, sameSite: () => true, raw: async (r) => { const a = []; for await (const c of r) a.push(c); return Buffer.concat(a).toString(); },
      send: (_, code, b, type, extra) => Object.assign(out, { code, body: Buffer.isBuffer(b) ? b : String(b), type, extra }), go: (_, to) => Object.assign(out, { to }) });
    return out;
  }
  const bad = (r, re) => { assert.strictEqual(r.code, 409, JSON.stringify(r).slice(0, 300)); assert.ok(re.test(r.body), (r.body.match(/role="alert">.{0,200}/) || [r.body.slice(-600)])[0]); };
  const home = async (u) => (await w.ask({ type: 'work', op: 'home', userId: u.id })).result, claimOf = async (u, id) => (await home(u)).claims.find((c) => c.id === id);
  const base = { date: day(-1), category: 'Site Labour', amount: '450', description: 'Danapur site survey', paidBy: 'Self', paymentMode: 'UPI', site: 'Ramesh Kumar', district: 'Danapur', km: '', billNo: 'B-1' };
  const no = async (u) => (await call(u, '/expense/mine/new')).body.match(/name="no" value="([^"]+)"/)[1], save = (u, id, o, files) => call(u, '/expense/mine/save', Object.assign({}, base, { no: id }, o), files || []);

  { // the list: own claims only, and nobody without a role
    const r = await call(V, '/expense/mine'); assert.ok(r.code === 200 && r.body.includes('CLM-') && !r.body.includes('CLM-261102-003-01'));
    assert.strictEqual((await call(Object.assign({}, V, { role: '' }), '/expense/mine')).code, 403);
    assert.ok((await call(V, '/expense/mine?id=CLM-261102-005-03')).body.includes('Why it was rejected:'));
    assert.ok(!(await call(V, '/expense/mine?id=CLM-261102-003-01')).body.includes('CLM-261102-003-01'), 'another person\'s claim');
  }
  { // a new claim: checks first, then saved once however often the form is sent
    const id = await no(V), before = (await home(V)).claims.length; assert.ok(/^CLM-\d{12}-AVIP005W[0-9A-F]{4}$/.test(id), id);
    bad(await save(V, id, { amount: '' }), /Enter the amount/); bad(await save(V, id, { date: day(2) }), /today or earlier/); bad(await save(V, id, { date: day(-60) }), /older than 30 days/); bad(await save(V, id, { category: 'Fuel / Petrol' }), /Choose a category/);
    bad(await save(V, id, { amount: '1500' }), /photo of the bill/); bad(await save(V, id, { description: 'x' }), /what the expense was for/); bad(await save(V, id, {}, [Buffer.from('....ftypheic not a photo')]), /must be a photo/); bad(await save(V, id, {}, Array(6).fill(JPG)), /up to 5/i);
    assert.strictEqual((await save(V, id, { csrf: 'no' })).code, 403); assert.strictEqual((await home(V)).claims.length, before); assert.strictEqual(told, 0);
    const kept = await save(V, id, { amount: '', description: 'A <b>bold</b> trip' }); assert.ok(kept.body.includes('A &lt;b&gt;bold') && kept.body.includes(id), 'what was typed stays after an error');
    assert.strictEqual((await save(V, id, { amount: '1,500' }, [JPG, JPG])).to, `/expense/mine?id=${id}&m=sent`); await save(V, id, { amount: '1,500' }, [JPG, JPG]);
    const h = await home(V), c = h.claims.find((x) => x.id === id); assert.strictEqual(h.claims.length, before + 1); assert.deepStrictEqual([c.amount, c.status, c.billCount, c.date, c.paidBy, c.site], [1500, 'Pending', 2, day(-1), 'Self', 'Ramesh Kumar']);
    await fresh(); const [saved] = await db.pool.query(`SELECT cells FROM ${db.T('gas_rows')} WHERE sheet = 'Expense Log' AND cells LIKE ?`, ['%' + id + '%']); assert.strictEqual(saved.length, 1, 'kept in the database');
    const pic = await call(V, `/expense/mine/photo?claim=${id}&i=1`); assert.ok(pic.code === 200 && pic.type === 'image/jpeg' && pic.body.equals(JPG)); assert.strictEqual((await call(S, `/expense/mine/photo?claim=${id}`)).code, 404, 'not another person\'s photo');
    // sent back, corrected with the old photos kept, sent again; then deleted
    assert.strictEqual((await call(V, '/expense/mine/fix?id=' + id)).to, '/expense/mine'); const back = await w.ask({ type: 'claim', op: 'decide', userId: A.id, claimId: id, action: 'correct', note: 'Amount is wrong' }); assert.ok(back.ok, back.error);
    const form = await call(V, '/expense/mine/fix?id=' + id); assert.ok(form.body.includes('Amount is wrong') && form.body.includes('value="1500"'));
    assert.strictEqual((await save(S, id, { fix: 'yes', amount: '1' })).to, '/expense/mine?id=' + id); assert.strictEqual((await claimOf(V, id)).amount, 1500);
    assert.strictEqual((await save(V, id, { fix: 'yes', amount: '1400' })).to, `/expense/mine?id=${id}&m=again`); const f = await claimOf(V, id); assert.deepStrictEqual([f.amount, f.status, f.billCount, f.date], [1400, 'Pending', 2, day(-1)]);
    bad(await call(S, '/expense/mine/do', { what: 'delete', id }), /not your claim/); assert.ok(await claimOf(V, id));
    assert.strictEqual((await call(V, '/expense/mine/do', { what: 'delete', id })).to, '/expense/mine?m=deleted'); assert.ok(!(await claimOf(V, id)));
  }
  { // an advance: asked, and spent past its end
    const f = (await call(V, '/expense/mine/advance')).body.match(/name="no" value="([^"]+)"/)[1], ask = (o) => call(V, '/expense/mine/do', Object.assign({ what: 'advance', no: f, amount: '2,000', purpose: 'Gaya labour', payVia: 'UPI', neededBy: day(1) }, o));
    bad(await ask({ amount: '0' }), /Enter the amount/); bad(await ask({ neededBy: day(-1) }), /today or later/); bad(await ask({ payVia: 'Gold' }), /Choose Cash/); assert.strictEqual((await ask()).to, '/expense/mine?m=asked'); await ask();
    const r = (await home(V)).advRequests.filter((x) => x.id === f); assert.ok(r.length === 1 && r[0].amount === 2000 && r[0].status === 'Pending' && r[0].member === 'Vicky Kumar');
    const b = (await home(V)).balance, left = b.advanceBalance - b.advancePending; assert.ok(left > 0, 'sample: advance left');
    const id = await no(V); assert.strictEqual((await save(V, id, { paidBy: 'Advance', amount: String(left + 100) }, [JPG])).to, `/expense/mine?id=${id}&m=split`);
    assert.deepStrictEqual([(await claimOf(V, id)).amount, (await claimOf(V, id + '-R')).amount, (await claimOf(V, id + '-R')).paidBy], [left, 100, 'Self']);
    assert.ok(/value="Advance" disabled/.test((await call(V, '/expense/mine/new')).body)); await fresh();
  }
  { // the statement
    const own = await call(V, '/expense/statement?p=all'); assert.ok(own.code === 200 && own.body.includes('Vicky Kumar') && !own.body.includes('Sikesh')); assert.strictEqual((await call(V, '/expense/statement?who=AVIP003')).code, 404);
    const m = await call(S, '/expense/statement'); assert.ok(m.body.includes('Vicky Kumar') && !m.body.includes('Atul Ujjawal') && m.body.includes('Choose a person')); assert.strictEqual((await call(S, '/expense/statement.csv?who=AVIP001')).code, 404); assert.strictEqual((await call(A, '/expense/statement?who=AVIP003&p=all')).code, 200);
    const csv = await call(X, '/expense/statement.csv?who=AVIP005&p=all'), st = await require('../expense-statement').data((await ex.balances()).find((x) => x.id === 'AVIP005'), ex.period({ p: 'all' })), h = await home(V);
    assert.ok(csv.body.startsWith('\ufeff') && csv.body.includes('CLM-261102-005-01')); assert.strictEqual(st.claims.length, h.claims.length); assert.ok(Math.abs(st.total - h.claims.filter((c) => c.status !== 'Rejected').reduce((a, c) => a + c.amount, 0)) < 0.01);
    assert.ok(require('../expense-statement').csv(Object.assign({}, st, { claims: [Object.assign({}, st.claims[0], { description: '=1+1' })] })).includes("\"'=1+1\""));
    const pdf = await call(X, '/expense/statement.pdf?who=AVIP005&p=all'); assert.ok(pdf.type === 'application/pdf' && pdf.body.slice(0, 4).toString() === '%PDF');
  }
  { // the road of a journey: approvers and accounts only
    const r = await call(S, '/expense/route?claim=CLM-STOP-1'); assert.ok(r.code === 200 && r.body.includes('data-route=') && r.body.includes('15 min') && r.extra['Content-Security-Policy'].includes('tile.openstreetmap.org')); assert.strictEqual((await call(V, '/expense/route?claim=CLM-STOP-1')).code, 403);
    assert.ok((await call(S, '/expense/route?claim=CLM-261103-005-10')).body.includes('No route was recorded')); assert.strictEqual((await call(S, '/expense/route?claim=CLM-NONE')).code, 404);
    const rows = await ex.claims(ex.period({ p: 'all' }), {}); assert.deepStrictEqual(rows.filter((x) => Number(x.has_route)).map((x) => x.claim_id).sort(), ['CLM-ROUTE-1', 'CLM-STOP-1']);
  }
  { // a login of another kind is not left behind in the office script
    const r = await w.ask({ type: 'work', op: 'home', userId: 'NOBODY' }); assert.ok(!r.ok && /role/.test(r.error)); assert.ok(!(await w.ask({ type: 'work', op: 'payAdvance', userId: A.id })).ok);
  }
  await db.dropAll(); await w.stop(); fs.rmSync(dir, { recursive: true, force: true }); console.log('expense pages test passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
