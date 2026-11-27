'use strict';
// Dashboard login: the same mobile number and PIN as the team apps (checked by the AVIP login service
// through the Expense office script). The PIN is never stored here; only a random session id is.
const crypto = require('crypto');
const { pool, T } = require('./db');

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
  const url = process.env.EXPENSE_ENDPOINT, key = process.env.EXPENSE_APP_KEY;
  if (!url || !key) throw new Error('Login is not connected yet. Please tell the office.');
  let data;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ key, kind: 'login', v: 999999, mobile, pin, appVersion: 'erp-web' }), signal: AbortSignal.timeout(45000) });
    data = JSON.parse(await res.text());
  } catch (_) { throw new Error('The login service did not answer. Try again in a minute.'); }
  if (!data.ok) throw new Error(String(data.error || 'Login failed.').slice(0, 200));
  if (data.mustSetPin) throw new Error('Set your own PIN in the AVIP Solar Expense app first, then log in here.');
  const u = data.user || {};
  if (!ALLOWED.includes(u.role)) throw new Error('The dashboard is for founders, managers and accounts only.');
  return { id: String(u.id || ''), name: String(u.name || ''), role: u.role, team: String(u.team || '') };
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
  return typeof row.user === 'string' ? JSON.parse(row.user) : row.user;
}
async function end(req) {
  const id = sidOf(req); if (id) await pool.query(`DELETE FROM ${T('sessions')} WHERE id = ?`, [id]);
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

module.exports = { checkPin, start, current, end, tooMany, ALLOWED };
