// Push notifications (Firebase Cloud Messaging): a silent "look now" sent to the phones of an app when something changed,
// so a person hears of a new claim or a decision at once instead of at the phone's next 15-minute check.
// The message carries no claim, name or amount: each phone asks the office what is new for its own person, as it always did.
// The key of the Firebase service account is a file on this server (put there by the deploy from a GitHub secret); without it nothing is sent.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pool, T } = require('./db');

const KEY_FILE = process.env.FCM_KEY_FILE || path.join(process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data'), 'fcm.json');
let account = null, accountAt = 0, access = { token: '', until: 0 };
const state = { configured: false, lastSent: '', lastError: '' };

function loadAccount() {
  if (Date.now() - accountAt < 60000) return account;
  accountAt = Date.now();
  try {
    const a = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
    account = a && a.project_id && a.client_email && a.private_key ? a : null;
  } catch (_) { account = null; }
  state.configured = !!account;
  return account;
}

const b64 = (x) => Buffer.from(x).toString('base64url');
async function accessToken() {
  if (access.token && Date.now() < access.until) return access.token;
  const a = loadAccount();
  if (!a) return '';
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(a.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig }), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('token ' + r.status + ' ' + String(j.error_description || j.error || '').slice(0, 120));
  access = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 120000 };
  return access.token;
}

/** One silent message to one phone. Returns 'ok', 'gone' (the app was removed: forget the phone) or throws. */
async function sendOne(tok, token, data) {
  const a = loadAccount();
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(a.project_id)}/messages:send`, { method: 'POST',
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, data, android: { priority: 'HIGH', ttl: '3600s' } } }), signal: AbortSignal.timeout(10000) });
  if (r.ok) return 'ok';
  const j = await r.json().catch(() => ({}));
  const code = String((j.error && (j.error.status || j.error.message)) || r.status);
  if (r.status === 404 || /UNREGISTERED/.test(JSON.stringify(j))) return 'gone';
  throw new Error('send ' + r.status + ' ' + code.slice(0, 120));
}

async function broadcast(app) {
  if (!loadAccount()) return;
  const [rows] = await pool.query(`SELECT mobile, install_id, push_token FROM ${T('app_devices')} WHERE app = ? AND push_token IS NOT NULL AND push_token <> '' AND seen_at > UTC_TIMESTAMP() - INTERVAL 60 DAY`, [app]);
  if (!rows.length) return;
  const tok = await accessToken();
  let ok = 0, gone = 0, bad = 0, err = '';
  await Promise.all(rows.map(async (d) => {
    try {
      const r = await sendOne(tok, d.push_token, { type: 'check', app });
      if (r === 'ok') ok++;
      else { gone++; await pool.query(`UPDATE ${T('app_devices')} SET push_token = NULL WHERE app = ? AND mobile = ? AND install_id = ?`, [app, d.mobile, d.install_id]); }
    } catch (e) { bad++; err = String(e.message || e); }
  }));
  state.lastSent = new Date().toISOString().slice(0, 19) + 'Z ' + app + ' ' + ok + '/' + rows.length;
  if (bad) { state.lastError = err; console.error(new Date().toISOString(), 'push:', bad, 'not sent:', err); }
}

// several changes within a few seconds (ten claims approved at once) make one message
const timers = new Map();
function notify(app) {
  if (!loadAccount() || timers.has(app)) return;
  timers.set(app, setTimeout(() => { timers.delete(app); broadcast(app).catch((e) => { state.lastError = String(e.message || e); console.error(new Date().toISOString(), 'push:', state.lastError); }); }, 3000));
}

// what an app sends that other people should hear about
const CHANGES = {
  expense: /"kind"\s*:\s*"(submitClaim|deleteClaim|decide|markPaid|requestAdvance|decideAdvance|payAdvance|addAdvance)"/,
  sales: /"kind"\s*:\s*"leadSave"/, // a lead added or given to someone
};
/** After a phone's message to the office: if it changed something for others, their phones are told to look. */
function afterPost(app, body, reply) {
  try { if (CHANGES[app] && CHANGES[app].test(body.length > 4000 ? body.slice(0, 2000) + body.slice(-2000) : body) && /"ok"\s*:\s*true/.test(String(reply).slice(0, 4000) + String(reply).slice(-200))) notify(app); } catch (_) {}
}

function status() { loadAccount(); return state.configured ? 'on' + (state.lastSent ? ' · last ' + state.lastSent : '') + (state.lastError ? ' · error: ' + state.lastError : '') : 'off (no key)'; }

module.exports = { notify, afterPost, status, _b64: b64 };
