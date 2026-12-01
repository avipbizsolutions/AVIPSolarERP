'use strict';
// The login service (AVIP Team Directory: people, app roles, PINs) moves to this server. Run from the "Deploy server" workflow:
//   node cutover-auth.js check – a practice run: reads the directory and proves this server works out PINs and logins exactly as Google does. Changes nothing.
//   node cutover-auth.js on    – the same checks, then the directory is copied here and the Team Directory script passes every login question to this server
//   node cutover-auth.js off   – back to the sheet (every change is first copied into it)
// Nobody's PIN or login changes: the two keys the directory script used are brought along. They are never printed.
require('./env');
const path = require('path');
const db = require('./db');
const bridges = require('./gas/bridge');
const rt = require('./gas/runtime');
const ask = async (kind, body, ms) => (await bridges.ask('erpAuth', { authKind: kind, body: body || {} }, ms || 120000)).auth;
const URL_HERE = 'https://erp.avipsolar.in/api/auth';
const NEED = ['Employee ID', 'Name', 'Mobile', 'Designation', 'Team', 'Status', 'Sales App Role', 'Installation App Role', 'Expense App Role', 'PIN Salt', 'Must Set PIN', 'Failed Attempts', 'Locked Until', 'Device ID', 'Last Login'];

async function read() {
  let state;
  try { state = await ask('erpState'); }
  catch (e) { throw new Error(/unknown kind/i.test(e.message) ? 'The AVIP Auth script in the Team Directory sheet is still the old version: paste the new Code.gs there and deploy a new version.' : e.message); }
  const exp = await ask('erpExport', {}, 300000);
  const users = exp.sheets.find((s) => s.name === 'Users');
  if (!users || users.rows.length < 2) throw new Error('the Users tab did not come through');
  const head = users.rows[0].map((x) => String(x).trim());
  const missing = NEED.filter((h) => !head.includes(h)).concat(head.includes('PIN') || head.includes('PIN Hash') ? [] : ['PIN']);
  if (missing.length) throw new Error('columns missing in the Users tab: ' + missing.join(', '));
  if (!exp.secret || !exp.authKey || !exp.check) throw new Error('the keys did not come through');
  // the directory script itself, run here on the copy
  const sheets = {};
  for (const sh of exp.sheets) { const s = new rt.Sheet(sh.name); s.data = sh.rows.map(rt.decodeRow); sheets[sh.name] = s; }
  const ctx = rt.makeContext(sheets, { props: { SECRET: exp.secret, SERVER_KEY: exp.authKey }, http: rt.httpSync, journal: [] });
  rt.load(ctx, path.join(__dirname, 'gas/auth/Code.gs'));
  const mine = { pin: ctx.hashPin('4826', 'c0ffee1234567890'), sig: ctx.sign({ id: 'CHECK', pin: '#check' }, 'expense', 1900000000),
    digest: ctx.b64(ctx.Utilities.computeDigest(ctx.Utilities.DigestAlgorithm.SHA_256, 'expense|token')) };
  for (const k of ['pin', 'sig', 'digest']) if (mine[k] !== exp.check[k]) throw new Error(`this server works out "${k}" differently from Google: the move is not safe`);
  const all = ctx.readUsers().list;
  const founders = all.filter((u) => u.active && (u.roles.sales === 'Founder' || u.roles.expense === 'Admin'));
  if (!founders.length) throw new Error('no active founder in the directory');
  const live = (await ask('users')).users || [], here = ctx.users({ app: 'expense' }).users;
  if (live.length !== here.length) throw new Error(`Expense people: ${live.length} from Google, ${here.length} worked out here`);
  const pins = all.filter((u) => u.pin.charAt(0) === '#').length;
  console.log(`login service check: ${all.length} people (${all.filter((u) => u.active).length} active, ${founders.length} founder(s)), ${pins} with their own PIN, ${all.length - pins} on a temporary PIN; PIN and login arithmetic identical to Google; ${exp.sheets.map((s) => s.name + ' ' + s.rows.length).join(', ')}; sheet says moved: ${state.master}`);
  return exp;
}

async function flushMirror() {
  for (;;) {
    const [rows] = await db.pool.query(`SELECT seq, ops FROM ${db.T('auth_outbox')} WHERE sent = 0 ORDER BY seq LIMIT 25`);
    if (!rows.length) return;
    const r = await ask('erpMirror', { batches: rows.map((x) => ({ seq: Number(x.seq), ops: typeof x.ops === 'string' ? JSON.parse(x.ops) : x.ops })) });
    if (!(r.mirrorSeq >= Number(rows[rows.length - 1].seq))) throw new Error('the sheet stopped at change ' + r.mirrorSeq);
    await db.pool.query(`UPDATE ${db.T('auth_outbox')} SET sent = 1 WHERE seq <= ?`, [r.mirrorSeq]);
  }
}

async function on() {
  if ((await db.setting('auth_master')) === 'server') { console.log('The login service is already on the server: nothing to do.'); return; }
  await db.migrate();
  const exp = await read();
  const rows = [];
  for (const sh of exp.sheets) sh.rows.forEach((r, i) => rows.push([String(sh.name).slice(0, 80), i + 1, JSON.stringify(r)]));
  await db.pool.query(`DELETE FROM ${db.T('auth_outbox')}`);
  await db.pool.query(`ALTER TABLE ${db.T('auth_outbox')} AUTO_INCREMENT = 1`);
  const conn = await db.pool.getConnection();
  const put = (k, v) => conn.query(`INSERT INTO ${db.T('settings')} (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)`, [k, v]);
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${db.T('auth_rows')}`);
    for (let i = 0; i < rows.length; i += 200) await conn.query(`INSERT INTO ${db.T('auth_rows')} (sheet, row_no, cells) VALUES ?`, [rows.slice(i, i + 200)]);
    await put('auth_secret', exp.secret); await put('auth_server_key', exp.authKey); await put('auth_master', 'server');
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  console.log('1/2 the directory is copied to this server');
  try { await ask('erpCutover', { on: true, url: URL_HERE, resetMirror: true }); }
  catch (e) { await db.setting('auth_master', 'sheet'); throw new Error('The move was stopped and the sheet still answers logins: ' + e.message); }
  console.log('2/2 the Team Directory script now passes every login question to this server (restart follows)');
}

async function off() {
  if ((await db.setting('auth_master')) !== 'server') { console.log('The login service is already on the sheet: nothing to do.'); return; }
  await flushMirror();
  await db.setting('auth_master', 'sheet');
  await ask('erpCutover', { on: false });
  console.log('Back on the sheet. Every change made on the server is in the sheet.');
}

(async () => {
  const what = process.argv[2];
  if (what === 'on') await on();
  else if (what === 'off') await off();
  else if (what === 'check') { if ((await db.setting('auth_master')) === 'server') console.log('login service: on this server'); else await read(); }
  else throw new Error('say check, on or off');
  process.exit(0);
})().catch((e) => { console.error((process.argv[2] === 'check' ? '::warning::login service check: ' : '::error::') + e.message); process.exit(1); });
