'use strict';
// Dashboard login: the same mobile number and PIN as the team apps (checked by the AVIP login service
// through the Expense office script). The PIN is never stored here; only a random session id is.
const crypto = require('crypto');
const { pool, T } = require('./db');
const bridge = require('./gas/bridge');

const ALLOWED = ['Admin', 'Approver', 'Accounts'];
const HOURS = 12;
const COOKIE = 'erp_sid';
const tries = new Map(); // ip → [times]: slows down guessing before the login service's own lock is reached

function tooMany(ip) {
  const now = Date.now(), list = (tries.get(ip) || []).filter((t) => now - t < 10 * 60000);
  list.push(now); tries.set(ip, list);
  if (tries.size > 5000) tries.clear();
  return list.length > 8;
}

async function checkPin(mobile, pin) {
  let data;
  const gas = require('./gas'); // after its move the login service is on this server; before, it is asked through the Expense office script
  try { data = gas.auth.isMaster() ? await gas.auth.login(mobile, pin) : (await bridge.ask('erpAuth', { authKind: 'login', body: { mobile, pin, appVersion: 'erp-web' } }, 45000)).auth; }
  catch (e) {
    // the login service's own words (wrong PIN, locked, not registered) are shown as they are
    if (/PIN|mobile|login|access|Locked|registered|disabled/i.test(e.message) && !/not set up|did not answer|starting|moving|busy/.test(e.message)) throw new Error(String(e.message).slice(0, 200));
    throw new Error('The login service did not answer. Try again in a minute.');
  }
  if (data.mustSetPin) throw new Error('Set your own PIN in the AVIP Solar Expense app first, then log in here.');
  const u = data.user || {};
  const salesRole = String((u.roles && u.roles.sales) || '');
  if (!ALLOWED.includes(u.role) && !['Manager', 'Founder', 'Backend Team'].includes(salesRole)) throw new Error('The dashboard is for founders, managers and accounts only.');
  return { id: String(u.id || ''), name: String(u.name || ''), mobile: String(u.mobile || '').replace(/\D/g, '').slice(-10), role: String(u.role || ''), team: String(u.team || ''), salesRole };
}

async function start(user) {
  const sid = crypto.randomBytes(32).toString('hex');
  await pool.query(`DELETE FROM ${T('sessions')} WHERE expires < UTC_TIMESTAMP()`);
  await pool.query(`INSERT INTO ${T('sessions')} (id, user, expires) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ${HOURS} HOUR)`,
    [crypto.createHash('sha256').update(sid).digest('hex'), JSON.stringify(Object.assign({ csrf: crypto.randomBytes(16).toString('hex') }, user))]);
  return `${COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${HOURS * 3600}`;
}

function sidOf(req) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-f0-9]{64})'));
  return m ? crypto.createHash('sha256').update(m[1]).digest('hex') : null;
}
async function current(req) {
  const id = sidOf(req); if (!id) return null;
  const [[row]] = await pool.query(`SELECT user FROM ${T('sessions')} WHERE id = ? AND expires > UTC_TIMESTAMP()`, [id]);
  if (!row) return null;
  const u = typeof row.user === 'string' ? JSON.parse(row.user) : row.user;
  // what this person may open: Expense pages for founders, managers (approvers) and accounts; Sales pages for founders and sales managers
  u.expense = ALLOWED.includes(u.role);
  u.sales = u.role === 'Admin' || ['Manager', 'Founder', 'Backend Team'].includes(u.salesRole);
  // founders are the admins of the whole system: only they may remove records
  u.admin = u.role === 'Admin' || u.salesRole === 'Founder';
  // the backend team reads every customer's entries (lists only, no performance figures); a manager sees the own team, not the franchisees
  u.backend = !u.admin && u.salesRole === 'Backend Team';
  u.salesScope = u.admin || u.backend ? 'all' : 'own';
  return u;
}
async function end(req) {
  const id = sidOf(req); if (id) await pool.query(`DELETE FROM ${T('sessions')} WHERE id = ?`, [id]);
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

module.exports = { checkPin, start, current, end, tooMany, ALLOWED };
