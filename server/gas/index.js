'use strict';
// Web-thread side of an office script running on this server: its worker, the copy of every change back
// into its Google Sheet, the dashboard tables, and (Expense) the copying of old photos from Google Drive.
const { Worker } = require('worker_threads');
const path = require('path');
const fs = require('fs');
const os = require('os');
const db = require('../db');
const sync = require('../sync');
const bridges = require('./bridge');
const { photoStore, fileStore } = require('./runtime');

const DATA = process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data');
const PHOTO_DIR = process.env.PHOTO_DIR || path.join(DATA, 'expense-photos');
const FILE_DIR = path.join(DATA, 'sales-files');

// once the login service runs on this server, the office scripts ask it here (set before the workers start)
let authLocal = null;

function makeApp(cfg) {
  const bridge = cfg.bridge;
  let worker = null, seq = 0, master = false, loaded = false;
  const waiting = new Map();

  function start() {
    worker = new Worker(path.join(__dirname, 'worker.js'), { workerData: { app: cfg.name, scriptDir: cfg.scriptDir, photoDir: PHOTO_DIR, fileDir: FILE_DIR, authLocal: cfg.name === 'auth' ? null : authLocal } });
    worker.on('message', (m) => { const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); m.error ? w.reject(new Error(m.error)) : w.resolve(m.result); });
    let gone = false;
    const down = (e) => { if (gone) return; gone = true; console.error(cfg.name + ' worker stopped:', e && e.message ? e.message : e); for (const w of waiting.values()) w.reject(new Error('worker stopped')); waiting.clear(); loaded = false; setTimeout(() => { start(); load().catch(() => {}); }, 2000); };
    worker.once('error', down); worker.once('exit', (code) => { if (code !== 0) down('exit ' + code); });
  }
  const send = (m) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage(Object.assign({ id }, m)); });

  async function load() {
    master = (await db.setting(cfg.name + '_master')) === 'server';
    if (!master) return;
    if (!fs.existsSync(path.join(cfg.scriptDir, 'Code.gs'))) throw new Error('office script files are missing on the server');
    const r = await send({ type: 'load' });
    loaded = r.sheets > 0;
    if (loaded) refresh();
  }

  /** One request from the phone app. Always answers with the JSON text the app expects. */
  async function post(body) {
    if (!master) return JSON.stringify({ ok: false, error: 'The office is moving to its new server. Try again in a few minutes.' });
    if (!loaded) return JSON.stringify({ ok: false, error: 'The office server is starting. Try again in a minute.' });
    try { const r = await send({ type: 'post', body }); if (r.wrote) { refresh(); mirrorSoon(); } return r.text; }
    catch (e) { return JSON.stringify({ ok: false, error: 'The office server is busy. Try again in a minute.' }); }
  }

  // dashboard tables: rebuilt from the live data a moment after a change, and every 5 minutes
  let refreshTimer = null;
  function refresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(async () => {
      refreshTimer = null;
      try { await sync.log(cfg.name, true, 0, await cfg.rebuild(await send({ type: 'export' }))); }
      catch (e) { await sync.log(cfg.name, false, 0, String(e.message)); }
    }, 1500);
  }

  // every change is also written into the Google Sheet, in order; anything not confirmed is sent again
  let mirrorBusy = false, mirrorTimer = null;
  const mirrorSoon = () => { if (!mirrorTimer) mirrorTimer = setTimeout(() => { mirrorTimer = null; mirror(); }, 3000); };
  async function mirror() {
    if (mirrorBusy || !master || !bridge.ready()) return;
    mirrorBusy = true;
    try {
      for (;;) {
        const [rows] = await db.pool.query(`SELECT seq, ops FROM ${db.T(cfg.outbox)} WHERE sent = 0 ORDER BY seq LIMIT 25`);
        if (!rows.length) break;
        const r = await bridge.ask('erpMirror', { batches: rows.map((x) => ({ seq: Number(x.seq), ops: typeof x.ops === 'string' ? JSON.parse(x.ops) : x.ops })) });
        if (!(r.mirrorSeq >= Number(rows[rows.length - 1].seq))) throw new Error('the sheet stopped at ' + r.mirrorSeq);
        await db.pool.query(`UPDATE ${db.T(cfg.outbox)} SET sent = 1 WHERE seq <= ?`, [r.mirrorSeq]);
        await db.pool.query(`DELETE FROM ${db.T(cfg.outbox)} WHERE sent = 1 AND at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
      }
      await db.setting(cfg.name + '_mirror_error', '');
    } catch (e) { console.error(cfg.name + ' sheet copy failed:', e.message); await db.setting(cfg.name + '_mirror_error', String(e.message).slice(0, 300)).catch(() => {}); }
    finally { mirrorBusy = false; }
  }
  async function mirrorState() {
    const [[r]] = await db.pool.query(`SELECT COUNT(*) n, MIN(at) oldest FROM ${db.T(cfg.outbox)} WHERE sent = 0`);
    return { waiting: Number(r.n), oldest: r.oldest, error: (await db.setting(cfg.name + '_mirror_error')) || '' };
  }

  function boot() {
    start();
    load().catch((e) => console.error(cfg.name + ' office script:', e.message));
    setInterval(() => { if (master && loaded) { refresh(); mirror(); } }, 5 * 60000);
  }
  /** An office action from the dashboard (not from a phone), e.g. a founder removing a trial visit. */
  async function admin(m) {
    if (!master || !loaded) return { ok: false, error: 'Not available right now. Try again in a minute.' };
    try { const r = await send(m); if (r.wrote) { refresh(); mirrorSoon(); } return r; }
    catch (e) { return { ok: false, error: 'The office server is busy. Try again in a minute.' }; }
  }
  return { boot, post, admin, mirrorState, reload: () => load(), isMaster: () => master, isLoaded: () => loaded, tell: (m) => (worker && loaded ? send(m).catch(() => null) : Promise.resolve(null)) };
}

const expense = makeApp({ name: 'expense', bridge: bridges, scriptDir: path.join(__dirname, 'expense'), outbox: 'mirror_outbox',
  rebuild: async (data) => { const c = await sync.importExpense(data); return `${c.claims} claims, ${c.advances} advances, ${c.requests} requests`; } });
const sales = makeApp({ name: 'sales', bridge: bridges.sales, scriptDir: path.join(__dirname, 'sales'), outbox: 'sales_outbox',
  rebuild: async (dump) => { const c = await require('../sync-sales').importSales(dump); return `${c.leads} leads, ${c.visits} site visits, ${c.calls} follow-up calls`; } });

// Bihar Solar Circle: its Google script (at the address the app had) is asked with the ERP's key; it keeps the sheet as a copy after the move
const circleLink = {
  url: '', key: '',
  async init() { this.url = (await db.setting('circle_google_url')) || ''; this.key = (await db.setting('circle_key')) || ''; },
  ready() { return !!(this.url && this.key); },
  async ask(kind, body, timeoutMs) {
    if (!this.ready()) throw new Error('The link to the Bihar Solar Circle sheet is not set up.');
    const k = kind === 'erpMirror' ? 'erpCircleMirror' : kind;
    const res = await fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify(Object.assign({ kind: k, circleKey: this.key }, body || {})), signal: AbortSignal.timeout(timeoutMs || 120000) });
    let data; try { data = JSON.parse(await res.text()); } catch (_) { throw new Error('The Bihar Solar Circle sheet did not answer properly.'); }
    if (!data.ok) throw new Error(data.error || 'refused');
    return data;
  },
};
const circle = makeApp({ name: 'circle', bridge: circleLink, scriptDir: path.join(__dirname, 'circle'), outbox: 'circle_outbox',
  rebuild: async (c) => `${c.partners} partners, ${c.estimates} estimates, ${c.invoices} tax invoices` });

// Expense: old photos are copied from Google Drive one at a time, slowly (Google limits how long a script may run per day)
const photos = photoStore(PHOTO_DIR);
const files = fileStore(FILE_DIR, 'https://erp.avipsolar.in');
const PHOTO_COLS = ['Bill Photo Link', 'Start Odometer Photo', 'End Odometer Photo'];
const idsIn = (cell) => String(cell || '').split('\n').map((u) => (u.match(/[-\w]{25,}/) || [])[0]).filter(Boolean);
async function photoIds() {
  const [rows] = await db.pool.query(`SELECT raw FROM ${db.T('exp_claims')}`);
  const ids = new Set();
  for (const r of rows) { const o = typeof r.raw === 'string' ? JSON.parse(r.raw) : r.raw || {}; for (const c of PHOTO_COLS) for (const id of idsIn(o[c])) ids.add(id); }
  return [...ids];
}
const photoFails = new Map();
async function copyOnePhoto() {
  if (!bridges.ready()) return;
  try {
    const all = await photoIds(), todo = all.filter((id) => !photos.has(id) && (photoFails.get(id) || 0) < 3);
    await db.setting('photos_state', JSON.stringify({ total: all.length, here: all.length - all.filter((id) => !photos.has(id)).length, failed: [...photoFails.values()].filter((n) => n >= 3).length }));
    if (!todo.length) return;
    const id = todo[0];
    try { const p = await bridges.ask('erpPhoto', { id }, 90000); photos.save(id, Buffer.from(p.data, 'base64'), p.mime, p.name); }
    catch (e) { photoFails.set(id, (photoFails.get(id) || 0) + 1); }
  } catch (e) { console.error('photo copy:', e.message); }
}

// The login service (Team Directory). Its changes go back into the directory sheet through the Expense office script, which holds its key.
const authBridge = { ready: bridges.ready, ask: async (kind, body) => (await bridges.ask('erpAuth', { authKind: kind, body: body || {} }, 120000)).auth };
const authApp = makeApp({ name: 'auth', bridge: authBridge, scriptDir: path.join(__dirname, 'auth'), outbox: 'auth_outbox', rebuild: async (x) => `${x.people} people` });
const crypto = require('crypto');
const INTERNAL = crypto.randomBytes(32).toString('hex'); // lets this server's own office scripts ask the login service; never leaves the machine
let authKey = '';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const passes = new Map();
const auth = {
  isMaster: () => authApp.isMaster(), isLoaded: () => authApp.isLoaded(), mirrorState: authApp.mirrorState,
  /** A login question from an office script: this server's own (internal key) or one still on Google (the login service's key). */
  async post(body, local) {
    let d; try { d = JSON.parse(body); } catch (_) { return JSON.stringify({ ok: false, error: 'Bad message' }); }
    const mine = local && d.internalKey && same(d.internalKey, INTERNAL);
    if (!mine && !(authKey && d.serverKey && same(d.serverKey, authKey))) return JSON.stringify({ ok: false, error: 'Not allowed' });
    if (!['login', 'setPin', 'verify', 'users'].includes(d.kind)) return JSON.stringify({ ok: false, error: 'unknown kind' });
    delete d.internalKey; d.serverKey = authKey;
    return authApp.post(JSON.stringify(d));
  },
  /** The dashboard's own login. */
  /** Is this a valid login of that app? For the apps whose office script is not on this server (Installation, Bihar Solar Circle). */
  async verify(app, token) {
    const r = JSON.parse(await authApp.post(JSON.stringify({ serverKey: authKey, kind: 'verify', app, token: String(token || '') })));
    return r.ok ? r.user : null;
  },
  async login(mobile, pin) {
    const r = JSON.parse(await authApp.post(JSON.stringify({ serverKey: authKey, kind: 'login', app: 'expense', mobile, pin, appVersion: 'erp-web' })));
    if (!r.ok) throw new Error(r.error || 'Login failed.');
    return r;
  },
  /** The Installation role of a person logged in on the web ('' = none) and a login for its office script; asked again every 5 minutes, or at once after a change of access. */
  async installPass(id) {
    const had = passes.get(id); if (had && Date.now() - had.at < 5 * 60000) return had.p;
    const r = await authApp.admin({ type: 'installPass', userId: String(id || '') });
    if (!r.ok) { if (had && Date.now() - had.at < 3600000) return had.p; throw new Error(r.error || 'The login service did not answer.'); }
    if (passes.size > 500) passes.clear();
    const p = { role: r.role, token: r.token || '' }; passes.set(id, { at: Date.now(), p });
    return p;
  },
  /** A founder's action on the Users page. Afterwards every office script forgets what it remembered, so the change counts at once. */
  async admin(kind, body) {
    const r = await authApp.admin({ type: 'authAdmin', kind, body });
    if (!r.ok) throw new Error(r.error || 'Not available right now.');
    if (r.wrote) passes.clear();
    if (r.wrote) for (const a of [expense, sales, circle]) a.tell({ type: 'clearCache' });
    return r.result;
  },
};

async function boot() {
  try {
    if ((await db.setting('auth_master')) === 'server') {
      authKey = (await db.setting('auth_server_key')) || '';
      authLocal = { url: `http://127.0.0.1:${Number(process.env.PORT) || 3210}/api/auth`, key: INTERNAL };
    }
  } catch (e) { console.error('login service setting:', e.message); }
  if (authLocal) authApp.boot();
  expense.boot(); sales.boot();
  try { await circleLink.init(); } catch (_) {}
  circle.boot();
  setInterval(copyOnePhoto, 90000); setTimeout(copyOnePhoto, 20000);
}

module.exports = { boot, expense, sales, circle, circleLink, auth, photos, files, idsIn, PHOTO_COLS };
