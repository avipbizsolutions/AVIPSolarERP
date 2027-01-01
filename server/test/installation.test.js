'use strict';
// Installation on the web against the app's real office script on sample sites: who sees and may do what, each step from a new site to QC,
// a site that a phone moved on meanwhile, a form sent twice, a slow or silent sheet. Needs the database (test tables) and the office script.
// Run: INSTALL_SCRIPT=/path/to/AVIPSolarInstallCheck/apps-script/Code.gs node server/test/installation.test.js
process.env.TABLE_PREFIX = 'tst_i_';
require('../env');
const assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path');
process.env.ERP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
const O = require('./install-office'), db = require('../db'), I = require('../installation'), R = require('../installation-routes'), v = require('../views'), sh = require('../shell');
if (!O.available()) { console.log('installation test: skipped (office script not here)'); process.exit(0); }

const people = { M: { id: 'M', name: 'Neha Kumari', role: 'Manager' }, V: { id: 'V', name: 'Vikash Kumar', role: 'Sales' }, D: { id: 'D', name: 'Amit Raj', role: 'Dispatch' }, T: { id: 'T', name: 'Sanjay Kumar', role: 'Installation' } };
const auth = (app, kind, b) => { assert.strictEqual(app, 'installation'); if (kind === 'users') return { users: Object.values(people) }; const u = people[String(b.token).replace('tok-', '')]; if (!u) throw new Error('SESSION: Please login again.'); return { user: u }; };
const web = (k, more) => Object.assign({ id: k, name: (people[k] || {}).name || 'X', csrf: 'c', install: (people[k] || {}).role || '' }, more);

(async () => {
  await db.dropAll(); await db.migrate();
  const box = O.office(auth, JSON.parse(JSON.stringify(O.SAMPLE)).map((s, i) => Object.assign(s, O.SAMPLE[i]))); await new Promise((r) => box.server.listen(0, '127.0.0.1', r));
  process.env.INSTALL_ENDPOINT = `http://127.0.0.1:${box.server.address().port}/exec`; process.env.INSTALL_APP_KEY = box.key;
  I.use({ installPass: async (id) => (people[id] ? { role: people[id].role, token: 'tok-' + id } : { role: '' }) });
  const { Readable } = require('stream');
  let n = 0; const newRef = () => String(++n).padStart(24, '0');
  const asked = [];
  async function call(user, method, url, form) {
    const u = new URL(url, 'http://x'), out = {}, req = Readable.from(form ? [Buffer.from(new URLSearchParams(Object.assign({ csrf: 'c', ref: newRef() }, form)).toString())] : []); req.method = method; req.headers = {};
    await R.handle({ req, res: {}, p: u.pathname, q: Object.fromEntries(u.searchParams), user, v, sameSite: () => true, raw: async (r) => { const a = []; for await (const c of r) a.push(c); return Buffer.concat(a).toString(); },
      send: (_, code, body, type, extra) => Object.assign(out, { code, body: String(body), type, extra }), go: (_, to) => Object.assign(out, { code: 303, to }), ask: async (kind, b) => { asked.push(b.id); if (b.id.endsWith('000001')) throw new Error('no'); return { data: Buffer.from('pic').toString('base64'), mime: 'image/jpeg', name: 'a.jpg' }; } });
    return out;
  }
  const M = web('M'), F = web('M', { admin: true, name: 'Founder' }), V = web('V'), D = web('D'), T = web('T');
  const status = (id) => { const s = box.sheets.Sites.data, h = s[0]; return (s.find((r) => r[0] === id) || [])[h.indexOf('Status')]; };
  const field = (id, k) => { const s = box.sheets.Sites.data; return s.find((r) => r[0] === id)[s[0].indexOf(k)]; };
  const mat = (id, sr, k) => { const s = box.sheets['Site Materials'].data; return s.find((r) => r[0] === id && String(r[1]).replace("'", '') === sr)[s[0].indexOf(k)]; };
  const on = (r, id, m) => assert.strictEqual(r.to, `/installation/site?id=${id}&m=${m}`, r.body && (r.body.match(/Not saved.<\/b>[^<]*/) || [r.body.slice(0, 300)])[0]);
  const bad = (r, re) => { assert.strictEqual(r.code, 409, JSON.stringify(r).slice(0, 300)); assert.ok(re.test(r.body), r.body.match(/Not saved.<\/b>[^<]*/)); };

  { // who sees what
    assert.strictEqual((await call(web('X'), 'GET', '/installation')).code, 403);
    let r = await call(M, 'GET', '/installation'); assert.strictEqual(r.code, 200);
    assert.ok(r.body.includes('Your actions (3)') && r.body.includes('Anil Kumar Sinha') && r.body.includes('Deepak Jha') && !r.body.includes('Usha Singh') && r.body.includes('Yes, approve') && !r.body.includes('Deleted ('));
    r = await call(M, 'GET', '/installation?f=all'); assert.ok(r.body.includes('Usha Singh') && r.body.includes('Suresh Prasad'));
    r = await call(V, 'GET', '/installation?f=all'); assert.ok(r.body.includes('Mohan Lal') && !r.body.includes('Usha Singh') && !r.body.includes('Yes, approve') && !r.body.includes('value="approve"'));
    r = await call(D, 'GET', '/installation?f=all'); assert.ok(r.body.includes('Rajiv Ranjan') && !r.body.includes('Anil Kumar') && !r.body.includes('New site'));
    assert.strictEqual((await call(D, 'GET', '/installation/new')).code, 403);
    assert.strictEqual((await call(V, 'GET', '/installation/site?id=AV-26-10006')).code, 404);
    r = await call(M, 'GET', '/installation?q=hajipur'); assert.ok(r.body.includes('Suresh Prasad') && !r.body.includes('Usha Singh'));
    assert.ok(sh.menu({ install: 'Manager' }).find((g) => g.key === 'install').pages.length === 2 && sh.menu({ install: 'Dispatch' }).find((g) => g.key === 'install').pages.length === 1 && !sh.menu({}).some((g) => g.key === 'install'));
  }
  { // verify: checks, one changed quantity, only that line is sent
    const id = 'AV-26-10001', ok = { what: 'approve', id, dispatchDate: '2027-01-02', installDate: '2027-01-04', team: 'Sanjay Kumar', 'q_3.1': '60', 'q_1.1': '5' };
    bad(await call(M, 'POST', '/installation/do', Object.assign({}, ok, { dispatchDate: '' })), /dispatch date/); bad(await call(M, 'POST', '/installation/do', Object.assign({}, ok, { team: 'Nobody' })), /installation team/);
    bad(await call(M, 'POST', '/installation/do', Object.assign({}, ok, { installDate: '2027-01-01' })), /before the dispatch/); const typedAgain = await call(M, 'POST', '/installation/do', Object.assign({}, ok, { 'q_3.1': 'sixty' })); bad(typedAgain, /write a number/); assert.ok(typedAgain.body.includes('value="sixty"'));
    bad(await call(M, 'POST', '/installation/do', { what: 'approve', go: 'back', id }), /Write a note/);
    bad(await call(V, 'POST', '/installation/do', ok), /Nothing was changed/); assert.strictEqual(status(id), 'Submitted for Verification');
    assert.strictEqual((await call(M, 'POST', '/installation/do', Object.assign({ csrf: 'no' }, ok))).code, 403);
    on(await call(M, 'POST', '/installation/do', ok), id, 'approved');
    assert.strictEqual(status(id), 'Approved for Dispatch'); assert.strictEqual(mat(id, '3.1', 'Qty Approved (Manager)'), 60); assert.strictEqual(mat(id, '1.1', 'Qty Approved (Manager)'), '');
    assert.strictEqual(box.calls.filter((c) => c.kind === 'verify').pop().materials.length, 1); assert.strictEqual(new Date(field(id, 'Installation Date')).getDate(), 4);
    // the same page open since before: the site is past verification now, so nothing may pull it back
    bad(await call(M, 'POST', '/installation/do', ok), /Ready for dispatch/);
  }
  { // sent back, corrected and sent again by Sales
    const id = 'AV-26-10002', s = 'AV-26-10007';
    on(await call(M, 'POST', '/installation/do', { what: 'approve', go: 'back', id, note: '=Roof photo missing' }), id, 'back'); assert.strictEqual(status(id), 'Sent Back to Sales'); assert.strictEqual(field(id, 'Manager Note'), 'Roof photo missing');
    const form = await call(V, 'GET', '/installation/edit?id=' + s); assert.ok(form.body.includes('value="Mohan Lal"') && !form.body.includes('name="sales"'));
    const f = { what: 'edit', id: s, name: 'Mohan Lal Gupta', mobile: '+91 94310 10007', address: 'Ward 5', map: '25.5, 85.3', kw: '4', system: 'Hybrid', discom: 'SBPDCL', sales: 'Neha Kumari' };
    bad(await call(V, 'POST', '/installation/do', Object.assign({}, f, { map: 'near temple' })), /not a Google Map link/); bad(await call(V, 'POST', '/installation/do', Object.assign({}, f, { mobile: '943' })), /10-digit/);
    on(await call(V, 'POST', '/installation/do', f), s, 'saved'); assert.strictEqual(field(s, 'Customer Name'), 'Mohan Lal Gupta'); assert.strictEqual(field(s, 'Sales Person'), 'Vikash Kumar'); assert.strictEqual(Number(field(s, 'Latitude')), 25.5);
    on(await call(V, 'POST', '/installation/do', { what: 'materials', id: s, 'q_3.10': '35', 'k_1.1': '625 Wp', 'q_5.1': '2' }), s, 'materials'); assert.strictEqual(mat(s, '3.10', 'Qty Required (Sales)'), 35); assert.strictEqual(mat(s, '1.1', 'Make / Size'), '625 Wp'); assert.strictEqual(mat(s, '5.1', 'Qty Required (Sales)'), 2);
    on(await call(V, 'POST', '/installation/do', { what: 'submit', id: s }), s, 'submitted'); assert.strictEqual(status(s), 'Submitted for Verification'); bad(await call(V, 'POST', '/installation/do', f), /Nothing was changed/);
  }
  { // new site; the same form sent twice makes one site; a slow sheet shows the saving page
    const f = { what: 'create', ref: newRef(), name: 'Sita Devi', mobile: '9431022222', address: 'Ward 1', map: 'https://maps.app.goo.gl/abc123', kw: '3', system: 'On-grid', surveyDate: '2026-12-30' }, rows = () => box.sheets.Sites.data.length, was = rows();
    box.delay = 60; R.setPatience(20);
    const two = await Promise.all([call(V, 'POST', '/installation/do', f), call(V, 'POST', '/installation/do', f)]); assert.ok(two.every((r) => r.to === '/installation/saving?ref=' + f.ref));
    let r; do { r = await call(V, 'GET', two[0].to); } while (r.code === 200 && r.extra.Refresh); box.delay = 0; R.setPatience(25000);
    const id = box.sheets.Sites.data[was][0]; on(r, id, 'added'); assert.strictEqual(rows(), was + 1); assert.strictEqual(field(id, 'WhatsApp').replace("'", ''), '9431022222'); assert.strictEqual(mat(id, '3.1', 'Qty Required (Sales)'), 40);
    assert.ok((await call(V, 'GET', r.to)).body.includes('usual material list'));
    assert.strictEqual((await call(M, 'GET', '/installation/saving?ref=' + f.ref)).to, '/installation?fresh=1', 'another person\'s work');
  }
  { // dispatch: serial numbers first, then short quantities stay as balance; then the balance
    const id = 'AV-26-10003', q = { what: 'dispatch', id, vehicle: 'br01 ab 1234', driver: '' };
    bad(await call(D, 'POST', '/installation/do', q), /Solar panel 0 of 5, Inverter 0 of 1/);
    ['Solar panel', 'Solar panel', 'Solar panel', 'Solar panel', 'Solar panel', 'Inverter'].forEach((t, i) => box.sheets['Serial Numbers'].data.push([id, t, '', 'S' + i, 'https://drive.google.com/file/d/1SamplePhotoFileNumber900000/view', '', '', '', '', '']));
    bad(await call(D, 'POST', '/installation/do', Object.assign({}, q, { vehicle: '' })), /vehicle number/);
    on(await call(D, 'POST', '/installation/do', Object.assign({}, q, { 'q_3.1': '30' })), id, 'balance'); assert.strictEqual(status(id), 'Balance Pending'); assert.strictEqual(mat(id, '3.1', 'Qty Dispatched'), 30); assert.strictEqual(mat(id, '1.1', 'Qty Dispatched'), 5);
    on(await call(D, 'POST', '/installation/do', Object.assign({}, q, { 'q_3.1': '40' })), id, 'dispatched'); assert.strictEqual(status(id), 'Dispatched'); assert.strictEqual(box.sheets['Dispatch Log'].data[1][3], 'BR01 AB 1234');
  }
  { // QC: what the phone sent is shown; rework needs a remark
    const id = 'AV-26-10005'; let r = await call(M, 'GET', '/installation/site?id=' + id);
    assert.ok(r.body.includes('Photos (5)') && r.body.includes('2 m of conduit') && r.body.includes('Net meter') && r.body.includes('Customer signature') && r.body.includes('9 Jan 2027'));
    r = await call(M, 'GET', `/installation/file?site=${id}&k=p1`); assert.ok(r.code === 200 && r.type === 'image/jpeg' && r.body === 'pic'); const c = asked.length; await call(M, 'GET', `/installation/file?site=${id}&k=p1`); assert.strictEqual(asked.length, c, 'kept here');
    assert.strictEqual((await call(M, 'GET', '/installation/file?site=AV-26-10004&k=s0')).code, 404, 'not reachable'); assert.strictEqual((await call(D, 'GET', `/installation/file?site=${id}&k=p1`)).code, 404, 'not a site of this person'); assert.strictEqual((await call(M, 'GET', `/installation/file?site=${id}&k=p99`)).code, 404);
    bad(await call(M, 'POST', '/installation/do', { what: 'qc', id, result: 'Rework' }), /needs fixing/); bad(await call(T, 'POST', '/installation/do', { what: 'qc', id, result: 'Approved' }), /Nothing was changed/);
    on(await call(M, 'POST', '/installation/do', { what: 'qc', id, result: 'Approved', portal: 'yes' }), id, 'closed'); assert.strictEqual(status(id), 'QC Approved (Closed)'); assert.strictEqual(box.sheets['Sign-off & QC'].data[1][13], 'Yes');
  }
  { // a founder deletes a site and brings it back; Home's figures
    const id = 'AV-26-10008'; bad(await call(M, 'POST', '/installation/do', { what: 'remove', id }), /Only a founder/);
    assert.strictEqual((await call(F, 'POST', '/installation/do', { what: 'remove', id })).to, '/installation?f=all&m=deleted'); assert.ok(!(await call(M, 'GET', '/installation?f=all')).body.includes('Kiran Bala')); assert.strictEqual((await call(M, 'GET', '/installation/site?id=' + id)).code, 404);
    assert.ok((await call(F, 'GET', '/installation?f=deleted')).body.includes('Bring this site back')); on(await call(F, 'POST', '/installation/do', { what: 'restore', id }), id, 'restored');
    const s = I.summary((await I.soon(M)).list, '2027-01-05'); assert.strictEqual(s.parts.map((x) => x[1]).join(), '2,3,0,' + (new Date(Date.now() + 19800000).toISOString().startsWith('2027-01') ? 2 : 0), 'the last one counts the sites closed in that month, and this test closes two today'); assert.ok(require('../installation-views').homeBlock(s).includes('5 sites in hand'));
  }
  { // the sheet is silent: the last copy stays, a form says so and keeps what was typed
    box.down = true; I.forget(); let r = await call(M, 'GET', '/installation?f=all'); assert.ok(r.code === 200 && r.body.includes('Usha Singh')); await new Promise((x) => setTimeout(x, 50));
    r = await call(M, 'GET', '/installation?f=all'); assert.ok(r.body.includes('not answering'));
    I._kept.clear(); assert.strictEqual((await call(M, 'GET', '/installation')).code, 503); box.down = false;
  }
  await db.dropAll(); box.server.close(); fs.rmSync(process.env.ERP_DATA_DIR, { recursive: true, force: true });
  console.log('installation test: passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
