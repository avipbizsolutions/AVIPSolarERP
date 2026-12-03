'use strict';
// What each phone reports when a team app opens: app version, phone model, Android version and which
// permissions are granted. Shown to the founders on the Users page, next to each person's role in every app.
const { pool, T } = require('./db');

const PERMS = ['location', 'locationAlways', 'camera', 'mic', 'notifications', 'battery', 'updates'];
const s = (v, n) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const mob = (v) => String(v || '').replace(/\D/g, '').slice(-10);

/** A phone's report is a small message of kind "device"; everything else goes to the office script untouched. */
const isReport = (body) => body.length < 8000 && /"kind"\s*:\s*"device"/.test(body);

async function report(app, body, g) {
  let d;
  try { d = JSON.parse(body); } catch (_) { return { ok: false, error: 'Bad message' }; }
  const who = await g.admin({ type: 'whoami', token: String(d.token || '') });
  if (!who || !who.ok) return { ok: false, error: (who && who.error) || 'SESSION: Please login.' };
  const m = mob(who.user.mobile);
  if (m.length !== 10) return { ok: true };
  const perms = {};
  for (const k of PERMS) if (d.perms && typeof d.perms[k] === 'boolean') perms[k] = d.perms[k];
  await pool.query(`INSERT INTO ${T('app_devices')} (app, mobile, install_id, name, app_version, model, android, perms, first_seen, seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE name = VALUES(name), app_version = VALUES(app_version), model = VALUES(model), android = VALUES(android), perms = VALUES(perms), seen_at = VALUES(seen_at)`,
  [app, m, s(d.installId, 80) || 'phone', s(who.user.name, 120), s(d.appVersion, 30), s(d.model, 120), s(d.android, 30), JSON.stringify(perms)]);
  // where Firebase reaches this phone; one phone, one person: the same phone under an earlier login is forgotten
  const push = typeof d.push === 'string' && /^[A-Za-z0-9_:\-]{50,500}$/.test(d.push) ? d.push : '';
  if (push) {
    await pool.query(`UPDATE ${T('app_devices')} SET push_token = NULL WHERE push_token = ? AND NOT (app = ? AND mobile = ? AND install_id = ?)`, [push, app, m, s(d.installId, 80) || 'phone']);
    await pool.query(`UPDATE ${T('app_devices')} SET push_token = ? WHERE app = ? AND mobile = ? AND install_id = ?`, [push, app, m, s(d.installId, 80) || 'phone']);
  }
  return { ok: true };
}

/**
 * The apps whose office script is not on this server report straight to it. The login they send is checked by the
 * login service (a Bihar Solar Circle team login can be one made under the Sales role).
 */
const DIRECT = { installation: ['installation'], circle: ['circle', 'sales'] };
async function reportDirect(body, auth) {
  let d;
  try { d = JSON.parse(body); } catch (_) { return { ok: false, error: 'Bad message' }; }
  const tries = DIRECT[String(d.app)];
  if (!tries || !auth.isMaster()) return { ok: false, error: 'Not available' };
  let user = null;
  for (const a of tries) { try { user = await auth.verify(a, d.token); } catch (_) { user = null; } if (user) break; }
  if (!user) return { ok: false, error: 'SESSION: Please login.' };
  return report(String(d.app), body, { admin: async () => ({ ok: true, user }) });
}

/** "1.0.168" against "1.0.99": by numbers, not by letters. */
function newer(a, b) {
  const x = String(a || '').split(/[^\d]+/).filter(Boolean).map(Number), y = String(b || '').split(/[^\d]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

const APPS = [['sales', 'Sales'], ['expense', 'Expense'], ['installation', 'Installation'], ['circle', 'Bihar Solar Circle']];
let rosterCache = { at: 0, v: null };
async function rosters(gas) {
  if (rosterCache.v && Date.now() - rosterCache.at < 5 * 60000) return rosterCache.v;
  const out = {}, errors = [];
  for (const [app, label] of APPS) {
    const g = app === 'expense' ? gas.expense : gas.sales; // either office script can ask the common login for any app's people
    let r = null;
    try { r = await g.admin({ type: 'roster', app }); } catch (e) { r = { ok: false, error: e.message }; }
    if (r && r.ok) out[app] = r.people; else { out[app] = null; errors.push(`${label}: ${(r && r.error) || 'not available'}`); }
  }
  const v = { out, errors };
  if (!errors.length) rosterCache = { at: Date.now(), v };
  return v;
}

/** One entry per person: name, mobile and, for each app, the role and the phone last used. */
async function table(gas, dir) {
  // with the full Team Directory (dir): everyone, also disabled people and people without any app; otherwise the active people of each app
  const { out, errors } = dir ? { out: Object.fromEntries(APPS.map(([a]) => [a, []])), errors: [] } : await rosters(gas);
  const [rows] = await pool.query(`SELECT app, mobile, install_id, name, app_version, model, android, perms, DATE_FORMAT(CONVERT_TZ(seen_at, '+00:00', '+05:30'), '%Y-%m-%d %H:%i') seen FROM ${T('app_devices')} ORDER BY seen_at DESC`);
  const people = new Map();
  const person = (m, name) => { if (!people.has(m)) people.set(m, { mobile: m, name: name || '', apps: {} }); const p = people.get(m); if (!p.name && name) p.name = name; return p; };
  for (const [app] of APPS) for (const u of out[app] || []) { const m = mob(u.mobile); if (m.length === 10) person(m, u.name).apps[app] = { role: u.role || '—', team: u.team || '', phones: [] }; }
  if (dir) for (const u of dir.people) {
    const m = mob(u.mobile); if (m.length !== 10) continue;
    const p = person(m, u.name); Object.assign(p, { id: u.id, active: u.active !== false, team: u.team || '', designation: u.designation || '' });
    for (const [app] of APPS) if (u.roles && u.roles[app]) p.apps[app] = { role: u.roles[app], phones: [] };
  }
  const latest = {};
  for (const r of rows) {
    const p = person(r.mobile, r.name);
    if (!p.apps[r.app]) p.apps[r.app] = { role: '', gone: out[r.app] !== null, phones: [] }; // reported once, no longer in the Team Directory for this app
    let perms = r.perms; if (typeof perms === 'string') { try { perms = JSON.parse(perms); } catch (_) { perms = {}; } }
    p.apps[r.app].phones.push({ version: r.app_version, model: r.model, android: r.android, perms: perms || {}, seen: r.seen });
    if (!latest[r.app] || newer(r.app_version, latest[r.app])) latest[r.app] = r.app_version;
  }
  const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { people: list, latest, errors, apps: APPS, reporting: ['sales', 'expense', 'installation', 'circle'], editable: !!dir };
}


/** What each person's phones say, in one word: old (an app version behind the newest seen), off (a permission switched off), none (never reported). */
function status(p, t) {
  let old = false, off = false, any = false, seen = '';
  for (const [app] of t.apps) {
    const x = p.apps[app], ph = x && x.phones[0];
    if (!ph) continue;
    any = true;
    if (t.latest[app] && ph.version && ph.version !== t.latest[app]) old = true;
    if (Object.keys(ph.perms || {}).some((k) => ph.perms[k] === false)) off = true;
    if (String(ph.seen) > seen) seen = String(ph.seen);
  }
  const expects = t.reporting.some((a) => p.apps[a]);
  return { old, off, none: !any && expects, attention: old || off, seen, apps: t.apps.filter(([a]) => p.apps[a]).length };
}
function summary(t) {
  const s = { people: t.people.length, disabled: 0, attention: 0, old: 0, off: 0, noAccess: 0 };
  for (const p of t.people) { const x = status(p, t); if (p.active === false) s.disabled++; if (x.attention) s.attention++; if (x.old) s.old++; if (x.off) s.off++; if (!x.apps) s.noAccess++; }
  return s;
}

// ---- app access: people, roles and PINs. Kept by the login service: on this server after its move, in the Team Directory sheet before.
const bridge = require('./gas/bridge');
const viaSheet = async (kind, body) => (await bridge.ask('erpAuth', { authKind: kind, body }, 45000)).auth;
/** kind: directory | setAccess | addUser | editUser | resetPin. The login service checks again that the asker is a founder and keeps the Access Log. */
async function access(gas, user, kind, body) {
  const b = Object.assign({}, body || {}, { byId: user.id });
  let r;
  if (gas.auth.isMaster()) r = await gas.auth.admin(kind, b);
  else if (kind === 'directory' || kind === 'setAccess') r = await viaSheet(kind, b);
  else throw new Error('This needs the login service on the server. It has not been moved yet.');
  if (kind !== 'directory') rosterCache = { at: 0, v: null };
  return r;
}

module.exports = { reportDirect, isReport, report, table, newer, PERMS, access, APPS, status, summary };
