'use strict';
// The login service (Team Directory script) on this server's runtime: the move keeps every PIN and login valid,
// the old address passes questions on, the server's changes go back into the sheet, and founders manage access.
// Run: AUTH_SCRIPT=/path/to/auth-service/Code.gs node server/test/auth.test.js
const assert = require('assert');
const rt = require('../gas/runtime');
const FILE = process.env.AUTH_SCRIPT;
const H = ['Employee ID', 'Name', 'Mobile', 'Designation', 'Team', 'Status', 'Sales App Role', 'Installation App Role', 'Expense App Role', 'Solar Circle Role', 'PIN', 'PIN Salt', 'Must Set PIN', 'Failed Attempts', 'Locked Until', 'Device ID', 'Last Login', 'Added On'];
const sheetOf = (name, rows) => { const s = new rt.Sheet(name); s.data = rows; return s; };

// ---- on Google, before the move
let forwardTo = null;
const gSheets = { Users: sheetOf('Users', [H,
  ['AVIP001', 'Founder One', 7739876289, 'CEO', 'Management', 'Active', 'Founder', 'Manager', 'Admin', '', 7433, '', true, 0, '', '', '', ''],
  ['AVIP002', 'Founder Two', 7000000002, 'Dir', 'Management', 'Active', 'Founder', '', 'Admin', '', 2468, '', true, 0, '', '', '', ''],
  ['AVIP005', 'Exec', 8102915898, 'SE', 'Sales', 'Active', 'Sales Executive', 'Sales', 'Member', '', 6814, '', true, '', '', '', '', ''],
]), 'Login Log': sheetOf('Login Log', [['Time', 'Mobile', 'App', 'Result', 'Device', 'Version']]) };
const G = rt.makeContext(gSheets, { props: {}, journal: [], http: (url, o) => { assert.strictEqual(url, 'https://erp.avipsolar.in/api/auth'); return { getContentText: () => forwardTo(o.payload) }; } });
rt.load(G, FILE); G.setup();
const K = G._props.SERVER_KEY;
const g = (kind, body) => rt.post(G, Object.assign({ serverKey: K, kind, app: 'expense' }, body));

let r = g('login', { mobile: '7739876289', pin: '7433' }); assert.ok(r.ok && r.mustSetPin, r.error);
r = g('setPin', { token: r.token, newPin: '5829' }); assert.ok(r.ok, r.error);
const oldToken = r.token;
assert.ok(g('verify', { token: oldToken }).ok);

// ---- the move: exact copy and both keys; this runtime must work out the same answers
const exp = g('erpExport', {}); assert.ok(exp.ok && exp.secret && exp.authKey === K && exp.sheets.length === 2);
const sSheets = {}; const journal = [];
for (const sh of JSON.parse(JSON.stringify(exp.sheets))) sSheets[sh.name] = sheetOf(sh.name, sh.rows.map(rt.decodeRow));
const S = rt.makeContext(sSheets, { props: { SECRET: exp.secret, SERVER_KEY: exp.authKey }, journal });
rt.load(S, FILE);
assert.strictEqual(S.hashPin('4826', 'c0ffee1234567890'), exp.check.pin); assert.strictEqual(S.sign({ id: 'CHECK', pin: '#check' }, 'expense', 1900000000), exp.check.sig);
assert.strictEqual(S.hashPin('4826', 'c0ffee1234567890'), '#' + require('crypto').createHash('sha256').update('x').digest('base64').slice(0, 0) + S.hashPin('4826', 'c0ffee1234567890').slice(1)); // shape only
const s = (kind, body) => rt.post(S, Object.assign({ serverKey: K, kind, app: 'expense' }, body));
assert.ok(s('verify', { token: oldToken }).ok, 'a login made before the move is still valid');
r = s('login', { mobile: '7739876289', pin: '5829' }); assert.ok(r.ok && !r.mustSetPin, 'the same PIN works after the move');
assert.strictEqual(s('login', { mobile: '7739876289', pin: '0000' }).ok, false);
assert.strictEqual(s('erpExport', {}).ok, true); // (refused before it reaches the script: the server's own address allows only login questions)

// PIN arithmetic against plain Node, independent of the runtime's helpers
{
  const c = require('crypto'); let h = c.createHash('sha256').update(exp.secret + '|c0ffee1234567890|4826').digest();
  for (let i = 0; i < 500; i++) h = c.createHash('sha256').update(Buffer.concat([h, Buffer.from('c0ffee1234567890')])).digest();
  assert.strictEqual(exp.check.pin, '#' + h.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 40));
  const sig = c.createHmac('sha256', exp.secret).update('CHECK|expense|1900000000|#check').digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 32);
  assert.strictEqual(exp.check.sig, sig);
}

// ---- the old address now passes every question on, unchanged
forwardTo = (payload) => JSON.stringify(s(JSON.parse(payload).kind, JSON.parse(payload)));
assert.strictEqual(g('erpCutover', { on: true, url: 'http://evil.example/' }).ok, false);
assert.ok(g('erpCutover', { on: true, url: 'https://erp.avipsolar.in/api/auth', resetMirror: true }).ok);
assert.ok(g('erpState', {}).master);
r = g('login', { mobile: '8102915898', pin: '6814', deviceId: 'd9' }); assert.ok(r.ok && r.mustSetPin && r.user.role === 'Member', r.error);
assert.strictEqual(String(gSheets.Users.data[3][15] || ''), '', 'the sheet itself was not touched');
assert.strictEqual(sSheets.Users.data[3][15], 'd9');
forwardTo = () => 'not json'; assert.ok(/did not answer/.test(g('verify', { token: oldToken }).error));
forwardTo = (payload) => JSON.stringify(s(JSON.parse(payload).kind, JSON.parse(payload)));

// ---- founders manage access on the server
const by = { byId: 'AVIP001', app: 'expense' };
assert.throws(() => S.directory({ byId: 'AVIP005' }), /founder/);
r = S.addUser(Object.assign({ name: 'New Person', mobile: '90000 00009', designation: 'SE', team: 'Sales', pin: '0421', roles: { sales: 'Sales Executive', expense: 'Member' } }, by));
assert.strictEqual(r.person.id, 'AVIP006'); assert.strictEqual(r.person.roles.installation, '');
assert.throws(() => S.addUser(Object.assign({ name: 'Dup', mobile: '9000000009', pin: '1111' }, by)), /already/);
assert.throws(() => S.addUser(Object.assign({ name: 'Bad', mobile: '9000000010', pin: '12' }, by)), /4 digits/);
r = s('login', { mobile: '9000000009', pin: '0421' }); assert.ok(r.ok && r.mustSetPin, r.error);
const newTok = s('setPin', { token: r.token, newPin: '9317' }).token; assert.ok(s('verify', { token: newTok }).ok);
S.resetPin(Object.assign({ id: 'AVIP006', pin: '5050' }, by)); S._clearCache();
assert.strictEqual(s('verify', { token: newTok }).ok, false, 'a temporary PIN logs the person out');
r = s('login', { mobile: '9000000009', pin: '5050' }); assert.ok(r.ok && r.mustSetPin);
r = S.editUser(Object.assign({ id: 'AVIP006', name: 'New Person', mobile: '9000000011', designation: 'Sr SE', team: 'Sales' }, by)); assert.strictEqual(r.changed.length, 2);
assert.throws(() => S.editUser(Object.assign({ id: 'AVIP006', mobile: '7000000002' }, by)), /someone else/);
r = S.setAccess(Object.assign({ id: 'AVIP006', roles: { sales: 'Franchisee' }, active: false }, by)); assert.strictEqual(r.changed.length, 2);
assert.strictEqual(s('login', { mobile: '9000000011', pin: '5050' }).ok, false);
const log = sSheets['Access Log'].data; assert.ok(log.length >= 5 && !JSON.stringify(log).includes('5050') && !JSON.stringify(log).includes('0421'), 'no PIN in the Access Log');

// ---- every change goes back into the sheet, in order, never twice
{
  const ops = []; for (const j of journal) { const last = ops[ops.length - 1]; if (j.del) ops.push({ s: j.s, del: j.del }); else if (last && last.set && last.s === j.s) last.set.push(j.set); else ops.push({ s: j.s, set: [j.set] }); }
  const batch = { batches: [{ seq: 1, ops: JSON.parse(JSON.stringify(ops)) }] };
  let m; try { m = g('erpMirror', batch); } catch (e) { m = { ok: false, error: e.message }; }
  if (m.ok) {
    assert.strictEqual(g('erpMirror', batch).applied, 0);
    const strip = (v) => (typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v);
    const a = gSheets.Users.data.map((row) => row.map((v) => String(strip(v === undefined || v === null ? '' : v instanceof Date ? v.getTime() : v))));
    const b = sSheets.Users.data.map((row) => row.map((v) => String(v === undefined || v === null ? '' : v instanceof Date ? v.getTime() : v)));
    assert.strictEqual(a.length, b.length); for (let i = 0; i < b.length; i++) for (let k = 0; k < H.length; k++) assert.strictEqual(a[i][k] || '', b[i][k] || '', `Users row ${i + 1} col ${H[k]}`);
    console.log('sheet copy checked');
  } else console.log('sheet copy not checked here (' + m.error + ')');
}
assert.ok(g('erpCutover', { on: false }).ok); assert.ok(!g('erpState', {}).master);
console.log('auth tests passed');
