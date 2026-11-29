'use strict';
// Web-thread side of the Expense office script: the worker, the copy of changes back into the Google
// Sheet, the dashboard tables, and the copying of old photos from Google Drive.
const { Worker } = require('worker_threads');
const path = require('path');
const fs = require('fs');
const os = require('os');
const db = require('../db');
const sync = require('../sync');
const bridge = require('./bridge');
const { photoStore } = require('./runtime');

const SCRIPT_DIR = path.join(__dirname, 'expense');
const PHOTO_DIR = process.env.PHOTO_DIR || path.join(os.homedir(), 'erp-data', 'expense-photos');
const photos = photoStore(PHOTO_DIR);
let worker = null, seq = 0, master = false, loaded = false;
const waiting = new Map();

function start() {
  worker = new Worker(path.join(__dirname, 'worker.js'), { workerData: { scriptDir: SCRIPT_DIR, photoDir: PHOTO_DIR } });
  worker.on('message', (m) => { const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); m.error ? w.reject(new Error(m.error)) : w.resolve(m.result); });
  const down = (e) => { console.error('expense worker stopped:', e && e.message ? e.message : e); for (const w of waiting.values()) w.reject(new Error('worker stopped')); waiting.clear(); loaded = false; setTimeout(() => { start(); load().catch(() => {}); }, 2000); };
  worker.once('error', down); worker.once('exit', (code) => { if (code !== 0) down('exit ' + code); });
}
const send = (m) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage(Object.assign({ id }, m)); });

async function load() {
  master = (await db.setting('expense_master')) === 'server';
  if (!master) return;
  if (!fs.existsSync(path.join(SCRIPT_DIR, 'Code.gs'))) throw new Error('office script files are missing on the server');
  const r = await send({ type: 'load' });
  loaded = r.sheets > 0;
  if (loaded) refresh();
}

/** One request from the Expense app. Always answers with the JSON text the app expects. */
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
    try { const c = await sync.importExpense(await send({ type: 'export' })); await sync.log('expense', true, c.claims + c.advances + c.requests, `${c.claims} claims, ${c.advances} advances, ${c.requests} requests`); }
    catch (e) { await sync.log('expense', false, 0, String(e.message)); }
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
      const [rows] = await db.pool.query(`SELECT seq, ops FROM ${db.T('mirror_outbox')} WHERE sent = 0 ORDER BY seq LIMIT 25`);
      if (!rows.length) break;
      const r = await bridge.ask('erpMirror', { batches: rows.map((x) => ({ seq: Number(x.seq), ops: typeof x.ops === 'string' ? JSON.parse(x.ops) : x.ops })) });
      if (!(r.mirrorSeq >= Number(rows[rows.length - 1].seq))) throw new Error('the sheet stopped at ' + r.mirrorSeq);
      await db.pool.query(`UPDATE ${db.T('mirror_outbox')} SET sent = 1 WHERE seq <= ?`, [r.mirrorSeq]);
      await db.pool.query(`DELETE FROM ${db.T('mirror_outbox')} WHERE sent = 1 AND at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
    }
    await db.setting('mirror_error', '');
  } catch (e) { console.error('sheet copy failed:', e.message); await db.setting('mirror_error', String(e.message).slice(0, 300)).catch(() => {}); }
  finally { mirrorBusy = false; }
}
async function mirrorState() {
  const [[r]] = await db.pool.query(`SELECT COUNT(*) n, MIN(at) oldest FROM ${db.T('mirror_outbox')} WHERE sent = 0`);
  return { waiting: Number(r.n), oldest: r.oldest, error: (await db.setting('mirror_error')) || '' };
}

// old photos: copied from Google Drive one at a time, slowly (Google limits how long a script may run per day)
const PHOTO_COLS = ['Bill Photo Link', 'Start Odometer Photo', 'End Odometer Photo'];
const idsIn = (cell) => String(cell || '').split('\n').map((u) => (u.match(/[-\w]{25,}/) || [])[0]).filter(Boolean);
async function photoIds() {
  const [rows] = await db.pool.query(`SELECT raw FROM ${db.T('exp_claims')}`);
  const ids = new Set();
  for (const r of rows) { const o = typeof r.raw === 'string' ? JSON.parse(r.raw) : r.raw || {}; for (const c of PHOTO_COLS) for (const id of idsIn(o[c])) ids.add(id); }
  return [...ids];
}
let photoFails = new Map();
async function copyOnePhoto() {
  if (!bridge.ready()) return;
  try {
    const all = await photoIds(), todo = all.filter((id) => !photos.has(id) && (photoFails.get(id) || 0) < 3);
    await db.setting('photos_state', JSON.stringify({ total: all.length, here: all.length - all.filter((id) => !photos.has(id)).length, failed: [...photoFails.values()].filter((n) => n >= 3).length }));
    if (!todo.length) return;
    const id = todo[0];
    try { const p = await bridge.ask('erpPhoto', { id }, 90000); photos.save(id, Buffer.from(p.data, 'base64'), p.mime, p.name); }
    catch (e) { photoFails.set(id, (photoFails.get(id) || 0) + 1); }
  } catch (e) { console.error('photo copy:', e.message); }
}

function boot() {
  start();
  load().catch((e) => console.error('expense office script:', e.message));
  setInterval(() => { if (master && loaded) { refresh(); mirror(); } }, 5 * 60000);
  setInterval(copyOnePhoto, 90000); setTimeout(copyOnePhoto, 20000);
}

module.exports = { boot, post, photos, idsIn, mirrorState, isMaster: () => master, isLoaded: () => loaded, PHOTO_COLS };
