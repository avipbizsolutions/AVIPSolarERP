'use strict';
// One worker runs one office script (Expense or Sales). Requests are handled one at a time (that is the
// lock), against the sheet held in memory; every change is saved to MySQL before the phone gets its answer.
process.env.TZ = 'Asia/Kolkata';
const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const rt = require('./runtime');
const bridges = require('./bridge');
const { pool, T } = require('../db');
const acts = require('../sales-acts');

const APP = workerData.app || 'expense';            // 'expense' | 'sales' | 'circle' | 'auth' (the login service itself)
const SALES = APP === 'sales', AUTH = APP === 'auth', CIRCLE = APP === 'circle';
const bridge = SALES ? bridges.sales : bridges;
const ROWS = AUTH ? 'auth_rows' : SALES ? 'sales_rows' : CIRCLE ? 'circle_rows' : 'gas_rows', OUTBOX = AUTH ? 'auth_outbox' : SALES ? 'sales_outbox' : CIRCLE ? 'circle_outbox' : 'mirror_outbox';
const DIR = workerData.scriptDir;
let sheets = {}, ctx = null, journal = [];
const photos = SALES || CIRCLE ? null : rt.photoStore(workerData.photoDir, (id) => bridge.askSync(rt.httpSync, 'erpPhoto', { id }));
const files = SALES ? rt.fileStore(workerData.fileDir, 'https://erp.avipsolar.in') : null;
// how the visit log sheet shows its dates (the app's team view reads them as shown): checked against the real sheet by the practice run
const salesDisplay = (sheet, col, v) => rt.sheetDate(v);

async function loadAll() {
  const [rows] = await pool.query(`SELECT sheet, row_no, cells FROM ${T(ROWS)} ORDER BY sheet, row_no`);
  sheets = {};
  for (const r of rows) {
    const sh = sheets[r.sheet] || (sheets[r.sheet] = new rt.Sheet(r.sheet));
    while (sh.data.length < r.row_no - 1) sh.data.push([]);
    sh.data.push(rt.decodeRow(typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells));
  }
  journal = [];
  if (AUTH) {
    // the login service: the Team Directory script itself, with the two keys it had on Google (so every PIN and login stays valid)
    const key = async (k) => { const [[r]] = await pool.query(`SELECT v FROM ${T('settings')} WHERE k = ?`, [k]); return r ? String(r.v) : ''; };
    const props = workerData.testProps || { SECRET: await key('auth_secret'), SERVER_KEY: await key('auth_server_key') };
    if (!props.SECRET || !props.SERVER_KEY) throw new Error('login keys are missing');
    ctx = rt.makeContext(sheets, { props, http: rt.httpSync, journal });
    rt.load(ctx, path.join(DIR, 'Code.gs'));
    return Object.keys(sheets).length;
  }
  if (CIRCLE) {
    // Bihar Solar Circle: the partners' PINs need the key the Google script scrambled them with; stock and photos are this server's own (asked over the local address)
    const key = async (k) => { const [[r]] = await pool.query(`SELECT v FROM ${T('settings')} WHERE k = ?`, [k]); return r ? String(r.v) : ''; };
    const props = workerData.testProps || { SAATHI_SECRET: await key('circle_secret'), ERP_CIRCLE_KEY: await key('circle_key'), ERP_CIRCLE_ON: '1' };
    if (!props.SAATHI_SECRET) throw new Error('the partners\' PIN key is missing');
    const local = workerData.localUrl || `http://127.0.0.1:${Number(process.env.PORT) || 3210}`;
    const http = (url, o) => rt.httpSync(String(url).replace(/^https:\/\/erp\.avipsolar\.in(?=\/)/, local), o);
    ctx = rt.makeContext(sheets, { props, http, journal });
    for (const f of ['AuthClient.gs', 'Code.gs']) rt.load(ctx, path.join(DIR, f));
  } else {
    ctx = SALES ? rt.makeContext(sheets, { props: {}, drive: files.DriveApp, http: rt.httpSync, journal, display: salesDisplay })
      : rt.makeContext(sheets, { props: {}, photos, http: rt.httpSync, journal });
    for (const f of SALES ? ['AuthClient.gs', 'ErpBridge.gs', 'Code.gs'] : ['AuthClient.gs', 'Code.gs']) rt.load(ctx, path.join(DIR, f));
  }
  if (SALES) {
    // two things still need the office Google account: the shared documents folder and the hand-over to Installation
    ctx.listDocs = () => { try { return bridge.askSync(rt.httpSync, 'erpCall', { fn: 'listDocs' }).result; } catch (e) { return { ok: true, documents: [], note: 'documents not reachable' }; } };
    ctx.pushToInstallCheck = (d, installDate, reportPdf) => { try { bridge.askSync(rt.httpSync, 'erpCall', { fn: 'pushToInstallCheck', args: [d, installDate, reportPdf] }); } catch (e) { console.error('Installation hand-over failed:', e.message); } };
  }
  // the login service is asked through the office script on Google, which holds its key
  if (workerData.authLocal) {
    // …or, once the login service has moved here, on this server itself
    ctx.authCall_ = (app, kind, body) => {
      const res = rt.httpSync(workerData.authLocal.url, { method: 'post', contentType: 'text/plain;charset=utf-8', timeout: 30,
        payload: JSON.stringify(Object.assign({}, body || {}, { internalKey: workerData.authLocal.key, kind, app })) });
      let o; try { o = JSON.parse(res.getContentText()); } catch (_) { throw new Error('Login service did not answer properly. Try again in a minute.'); }
      if (!o.ok) throw new Error(o.error || 'Login failed.');
      return o;
    };
  } else ctx.authCall_ = (app, kind, body) => {
    for (let attempt = 0; ; attempt++) {
      try { return bridge.askSync(rt.httpSync, 'erpAuth', { authKind: kind, body: body || {} }).auth; }
      catch (e) { if (attempt === 1 || !/Request failed|did not answer/.test(e.message)) throw e; }
    }
  };
  if (workerData.testUser) { // self-test only: no real login service
    const u = workerData.testUser;
    ctx.authCall_ = (app, kind) => (kind === 'users' ? { users: [u].concat(workerData.testPeople || []) } : kind === 'verify' ? { user: u, mustSetPin: false } : (() => { throw new Error('not in self-test'); })());
  }
  return Object.keys(sheets).length;
}

/** Changes of one request → one mirror batch: neighbouring cell writes of a tab are grouped, deletes keep their place. */
function batchOf(list) {
  const ops = [];
  for (const j of list) {
    const last = ops[ops.length - 1];
    if (j.del) ops.push({ s: j.s, del: j.del });
    else if (last && last.set && last.s === j.s) last.set.push(j.set);
    else ops.push({ s: j.s, set: [j.set] });
  }
  return ops;
}

async function save() {
  const list = journal.splice(0, journal.length);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const sh of Object.values(sheets)) {
      if (sh.reshapedFrom) { // a row was removed: rows below it moved up
        await conn.query(`DELETE FROM ${T(ROWS)} WHERE sheet = ? AND row_no >= ?`, [sh.name, sh.reshapedFrom]);
        for (let r = sh.reshapedFrom; r <= sh.data.length; r++) sh.dirty.add(r);
      }
      const rows = [...sh.dirty].filter((r) => r <= sh.data.length).map((r) => [sh.name, r, JSON.stringify(rt.encodeRow(sh.data[r - 1]))]);
      for (let i = 0; i < rows.length; i += 200) {
        await conn.query(`INSERT INTO ${T(ROWS)} (sheet, row_no, cells) VALUES ? ON DUPLICATE KEY UPDATE cells = VALUES(cells)`, [rows.slice(i, i + 200)]);
      }
    }
    if (list.length) await conn.query(`INSERT INTO ${T(OUTBOX)} (ops, at) VALUES (?, UTC_TIMESTAMP())`, [JSON.stringify(batchOf(list))]);
    await conn.commit();
    for (const sh of Object.values(sheets)) { sh.dirty.clear(); sh.reshapedFrom = 0; }
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return list.length;
}
const changed = () => journal.length > 0 || Object.values(sheets).some((sh) => sh.dirty.size || sh.reshapedFrom);

async function handle(m) {
  if (m.type === 'load') return { sheets: await loadAll() };
  if (!ctx) throw new Error('not loaded');
  if (m.type === 'clearCache') { ctx._clearCache(); return { ok: true }; } // access was changed on the dashboard: forget remembered logins and people lists
  if (AUTH) {
    if (m.type === 'export') { const u = sheets['Users']; return { people: u ? Math.max(0, u.data.length - 1) : 0 }; }
    if (m.type === 'installPass') { // the Installation office script is still on Google: a login of a few hours for a person who is logged in on the web and has a role there
      const u = ctx.readUsers().list.find((x) => x.id === String(m.userId || ''));
      if (!u || !u.id || !u.active || !u.roles.installation) return { ok: true, role: '' };
      const exp = Math.floor(Date.now() / 1000) + 3 * 3600;
      return { ok: true, role: String(u.roles.installation), token: `${u.id}.installation.${exp.toString(36)}.${ctx.sign(u, 'installation', exp)}` };
    }
    if (m.type === 'authAdmin') { // a founder's action from the dashboard: the script's own rule does it and keeps the Access Log
      if (!['directory', 'setAccess', 'addUser', 'editUser', 'resetPin', 'deleteUser'].includes(m.kind)) return { ok: false, error: 'unknown kind' };
      let result;
      try { result = ctx[m.kind](Object.assign({}, m.body || {}, { app: 'expense' })); }
      catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
      let wrote = false;
      if (changed()) {
        try { await save(); wrote = true; ctx._clearCache(); }
        catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
      }
      return { ok: true, wrote, result };
    }
  }
  if (CIRCLE && m.type === 'export') { const n = (t) => (sheets[t] ? Math.max(0, sheets[t].getLastRow() - 1) : 0); return { partners: n('Surya Saathi'), estimates: n('Quotations Log'), invoices: n('Tax Invoices') }; }
  if (CIRCLE && m.type === 'circleRead') { // the founders' pages: the tabs as they stand (big app data left out)
    const out = {};
    for (const t of m.tabs || []) { const sh = sheets[t]; out[t] = sh ? sh.data.map((r) => rt.encodeRow(r.map((v, j) => (typeof v === 'string' && v.length > 2000 && m.lean ? '' : v)))) : []; }
    return { ok: true, tabs: out };
  }
  if (CIRCLE && m.type === 'circleEdit') return circleEdit(m);
  if (CIRCLE && m.type === 'circleInvoice') { // payment or cancelling of a tax invoice from the web: the office script's own functions and rules, for the person logged in here (looked up by the server)
    const fn = { pay: 'invoicePayment', cancel: 'invoiceCancel' }[m.op], u = m.user || {}; let out;
    try {
      if (!fn || !u.name || !u.circle) throw new Error('Not allowed.');
      const asked = ctx.teamUser; ctx.teamUser = () => Object.assign({}, u); // only for this one call, which nothing can come between
      try { out = ctx[fn](ctx.SpreadsheetApp.getActiveSpreadsheet(), m.body || {}); } finally { ctx.teamUser = asked; }
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (!out.ok || !changed()) return { ok: !!out.ok, error: out.error };
    try { await save(); ctx._clearCache(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
    return { ok: true, wrote: true };
  }
  if (CIRCLE && m.type === 'circleQuote') return circleQuote(m);
  if (m.type === 'export' && SALES) {
    // with each person's Sales App Role, so the dashboard can keep the franchisees apart
    let people = null;
    try { people = ctx.authUsers_('sales').map((p) => ({ name: String(p.name || ''), mobile: String(p.mobile || ''), role: String(p.role || '') })); } catch (_) {}
    return { people, sheets: ['Leads', 'Site Visits', 'Follow-ups', 'Receipts'].filter((n) => sheets[n]).map((n) => ({ name: n, rows: sheets[n].data.map(rt.encodeRow) })) };
  }
  if (m.type === 'export') {
    let people = [];
    try { people = ctx.authUsers_('expense').map((p) => ({ id: p.id, name: p.name, team: p.team, role: p.role })); } catch (_) {}
    return rt.exportOf(sheets, people);
  }
  if (m.type === 'whoami') { // a phone's login token → the person (checked by the common login, as for every other message)
    try { const u = ctx.authUser_(SALES ? 'sales' : 'expense', { token: String(m.token || '') }, true); return { ok: true, user: { name: String(u.name || ''), mobile: String(u.mobile || ''), role: String(u.role || '') } }; }
    catch (e) { return { ok: false, error: String(e.message || e) }; }
  }
  if (m.type === 'roster') { // active people of one app with their role there: 'sales', 'expense' or 'installation'
    try { return { ok: true, people: ctx.authUsers_(String(m.app)).map((p) => ({ id: String(p.id || ''), name: String(p.name || ''), mobile: String(p.mobile || ''), team: String(p.team || ''), role: String(p.role || '') })) }; }
    catch (e) { return { ok: false, error: String(e.message || e) }; }
  }
  if (m.type === 'routesDay' && SALES) { // the founders' Team map: everyone's recorded points on one day (India time)
    const sh = sheets['Routes'], want = String(m.date || '');
    if (!sh || sh.data.length < 2) return { ok: true, routes: [] };
    const H = sh.data[0].map((h) => String(h).trim()), c = (h) => H.indexOf(h);
    const day = (v) => (v instanceof Date ? new Date(v.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : String(v).slice(0, 10));
    const routes = [];
    for (const r of sh.data.slice(1)) {
      if (day(r[c('Date')]) !== want) continue;
      const pts = String(r[c('Points')] || '').split(';').map((x) => x.split(',').map(Number)).filter((a) => a.length >= 3 && a.every(Number.isFinite)).map((a) => [a[0] / 1e5, a[1] / 1e5, a[2] * 1000]);
      if (pts.length) routes.push({ name: String(r[c('Executive')] || ''), mobile: String(r[c('Exec Mobile')] || '').replace(/\D/g, '').slice(-10), points: pts });
    }
    return { ok: true, routes };
  }
  if (m.type === 'callReport' && SALES) { // the founders' Calls page: the office script's own report (read only)
    try { return ctx.callReport(ctx.SpreadsheetApp.getActiveSpreadsheet(), { role: 'Founder', name: String(m.by || '') }, m); }
    catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }
  if (m.type === 'deleteVisit' && SALES) return deleteVisit(m);
  if (m.type === 'settings' && SALES) {
    // the dashboard's Settings page: the sales office script keeps what the founders changed ("App Settings" tab) and gives it to the phones
    const book = ctx.SpreadsheetApp.getActiveSpreadsheet();
    if (m.op !== 'set') return { ok: true, settings: ctx.appSettings_(book) };
    let out;
    try { out = ctx.saveAppSettings_(book, m.user || {}, m.values || {}); }
    catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } }
    return Object.assign({ ok: true, wrote: true }, out);
  }
  if (m.type === 'settings' && !SALES && !AUTH) {
    // the Expense app's two office settings (fuel rate, manager approval limit): the office script reads and changes its own "Settings" tab
    let out;
    try {
      const p = ctx.authUsers_('expense').find((x) => String(x.id) === String(m.userId));
      if (!p) throw new Error('You do not have a role in the Expense app.');
      out = ctx.webSettings_(p, m.op === 'set' ? 'set' : 'get', m.values || {});
      if (m.op !== 'set') return { ok: true, settings: out };
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } }
    return { ok: true, wrote: true, settings: out };
  }
  if (m.type === 'lead' && SALES) {
    // a lead entered on the dashboard: the office script's own rules save it (who may assign, to whom) exactly as from the app
    const book = ctx.SpreadsheetApp.getActiveSpreadsheet(), u = m.user || {};
    let out;
    try {
      if (m.op === 'team') return { ok: true, team: ctx.leadsFor(book, u).team || [] };
      if (m.op === 'check') return { ok: true, found: ctx.leadCheck(book, u, { mobile: String(m.mobile || '') }).found };
      if (m.op === 'make') out = ctx.saveLead(book, u, m.lead || {});
      else if (m.op === 'assign') {
        // one, several or many leads given to a person: each goes through the same rule as an assignment in the app
        const ten = (x) => String(x || '').replace(/\D/g, '').slice(-10);
        const to = (ctx.leadsFor(book, u).team || []).find((x) => ten(x.mobile) === ten(m.to));
        if (!to) throw new Error('Choose a person from the list.');
        const byId = new Map(ctx.leadRows(book).rows.map((x) => { const l = ctx.leadOut(x.v); return [l.id, l]; }));
        const now = Date.now(); let done = 0, same = 0; const failed = [];
        (m.ids || []).slice(0, 500).forEach((id, i) => {
          const old = byId.get(String(id));
          if (!old) return;
          if (ten(old.execMobile) === ten(to.mobile)) { same++; return; }
          const entry = { id: 'w' + now.toString(36) + i, at: now + i, by: String(u.name || ''), kind: 'assign', text: old.exec ? `Reassigned from ${old.exec} to ${to.name}` : `Assigned to ${to.name}` };
          try { ctx.saveLead(book, u, Object.assign({}, old, { exec: to.name, execMobile: to.mobile, history: (old.history || []).concat([entry]) })); done++; }
          catch (e) { failed.push(`${old.name}: ${String((e && e.message) || e)}`); }
        });
        out = { done, same, failed: failed.slice(0, 5), failedCount: failed.length, to: to.name };
      }
      else if (m.op === 'delete') out = ctx.removeLeads(book, u, (m.ids || []).slice(0, 500).map(String), String(m.reason || '')); // founders only: the office script checks, and keeps a line in "Deleted Leads"
      else throw new Error('unknown');
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } }
    return Object.assign({ ok: true, wrote: true }, out);
  }
  if (m.type === 'work' && SALES) { // the Sales pages of the web: a lead's next step, a quotation, a cash receipt (sales-acts.js)
    let out;
    try { out = acts.run({ ctx, sheets }, m); }
    catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (!changed()) return Object.assign({ ok: true }, out);
    try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
    return Object.assign({ ok: true, wrote: true }, out);
  }
  if (m.type === 'invoice' && SALES) {
    // tax invoices from the dashboard: the office script's own rules number them, work out the GST and decide who may do what
    const book = ctx.SpreadsheetApp.getActiveSpreadsheet(), u = m.user || {};
    let out;
    try {
      if (m.op === 'list') return { ok: true, list: ctx.invoicesFor(book, u) };
      if (m.op === 'split') return { ok: true, split: ctx.invoiceSplit(ctx.invoiceTotal_(m.total)), total: ctx.invoiceTotal_(m.total) };
      if (m.op === 'make') out = { invoice: ctx.saveInvoice(book, u, m.data || {}) };
      else if (m.op === 'edit') out = { invoice: ctx.editInvoice(book, u, String(m.number || ''), m.data || {}) };
      else if (m.op === 'cancel') { if (!ctx.isFounder(u)) throw new Error('Only a founder can cancel a tax invoice.'); out = { invoice: ctx.cancelInvoice(book, String(m.number || ''), String(u.name || '')) }; }
      else throw new Error('unknown');
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } }
    return Object.assign({ ok: true, wrote: true }, out);
  }
  if (m.type === 'deleteReceipt' && SALES) {
    // a founder deletes a cash receipt from the dashboard: the office script's own rule does it
    let gone;
    try { gone = ctx.removeReceipt(ctx.SpreadsheetApp.getActiveSpreadsheet(), String(m.number || ''), String(m.by || '')); }
    catch (e) { return { ok: false, error: String(e.message || e) }; }
    try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
    return { ok: true, wrote: true, receipt: gone };
  }
  if (m.type === 'webCall' && !SALES && !AUTH) {
    // the dashboard does what the app does (approve several claims, mark claims paid, advance requests) through the office script's
    // own functions and rules, for the logged-in person looked up in the login service. The script allows only its listed kinds.
    let out;
    try {
      const p = ctx.authUsers_('expense').find((x) => String(x.id) === String(m.userId));
      if (!p) throw new Error('You do not have a role in the Expense app.');
      out = ctx.webCall_(p, String(m.kind || ''), m.body || {});
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } return { ok: true, wrote: true, result: out }; }
    return { ok: true, result: out };
  }
  if (m.type === 'work' && APP === 'expense') {
    // a person's own Expense work on the web: the app's own requests, answered by the same functions, for the person logged in here
    const fn = { home: 'home', submit: 'submitClaim', delete: 'deleteClaim', ask: 'requestAdvance', route: 'claimRoute' }[m.op];
    let out;
    try {
      const p = ctx.authUsers_('expense').find((x) => String(x.id) === String(m.userId));
      if (!fn || !p) throw new Error('You do not have a role in the Expense app.');
      ctx.webClaim_(p, 'check', { claimId: '' }); // forgets what the script remembered of the sheet for the request before
      const login = ctx.authUser_;
      ctx.authUser_ = () => p; // only for this one call, which nothing can come between
      try { out = ctx[fn](m.body || {}); } finally { ctx.authUser_ = login; }
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (!changed()) return { ok: true, result: out };
    try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
    return { ok: true, wrote: true, result: out };
  }
  if (m.type === 'claim' && !SALES && !AUTH) {
    // an approver decides a claim on the dashboard: the office script's own rule does it, exactly as from the app
    // (who may decide which claim, a reason for a rejection, what to correct when it is sent back)
    let out;
    try {
      const p = ctx.authUsers_('expense').find((x) => String(x.id) === String(m.userId));
      if (!p) throw new Error('You do not have a role in the Expense app.');
      out = ctx.webClaim_(p, m.op === 'decide' ? 'decide' : 'check', { claimId: String(m.claimId || ''), action: String(m.action || ''), note: String(m.note || '') });
      if (m.op !== 'decide') return { ok: true, check: out };
    } catch (e) { journal.length = 0; if (changed()) { try { await loadAll(); } catch (_) { ctx = null; } } return { ok: false, error: String((e && e.message) || e) }; }
    if (changed()) { try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; } }
    return { ok: true, wrote: true, result: out };
  }
  if (m.type === 'post') {
    let text;
    if (SALES && deletedVisits().size && m.body.length < 60 * 1024 * 1024) {
      // a visit removed by a founder stays removed: a phone that still holds it is answered "done" and nothing is saved
      let d = null; try { d = JSON.parse(m.body); } catch (_) {}
      if (d && ['visit', 'file', 'followup'].includes(d.kind) && deletedVisits().has(String(d.number || '').trim())) return { text: JSON.stringify({ ok: true }), wrote: false };
    }
    try { text = ctx.doPost({ postData: { contents: m.body } }).text; }
    catch (e) { text = JSON.stringify({ ok: false, error: 'Something went wrong. Try again.' }); }
    let wrote = false;
    if (changed()) {
      try { wrote = (await save()) > 0 || true; }
      catch (e) { // nothing may be answered as done unless it is saved: go back to what the database holds
        console.error('save failed:', e.message);
        try { await loadAll(); } catch (_) { ctx = null; }
        return { text: JSON.stringify({ ok: false, error: 'The office server could not save this. Try again in a minute.' }), wrote: false };
      }
    }
    return { text, wrote };
  }
  throw new Error('unknown message');
}

// ---- Sales: a founder removes a trial visit from the web dashboard
const DELETED = 'Deleted Visits';
function deletedVisits() {
  const sh = sheets[DELETED]; const out = new Set();
  if (sh) sh.data.slice(1).forEach((r) => { if (r[2] !== undefined && String(r[2]).trim()) out.add(String(r[2]).trim()); });
  return out;
}
async function deleteVisit(m) {
  const no = String(m.number || '').trim(), sv = sheets['Site Visits'];
  if (!no || !sv) return { ok: false, error: 'No such visit.' };
  const H = sv.data[0].map((h) => String(h)), col = (h) => H.indexOf(h);
  const at = sv.data.findIndex((r, i) => i > 0 && String(r[col('Visit No')]).trim() === no);
  if (at < 0) return { ok: false, error: 'This visit is not there any more.' };
  const r = sv.data[at], cell = (h) => (r[col(h)] === undefined ? '' : r[col(h)]);
  const book = ctx.SpreadsheetApp.getActiveSpreadsheet();
  let log = book.getSheetByName(DELETED);
  if (!log) { log = book.insertSheet(DELETED); log.appendRow(['Deleted On', 'Deleted By', 'Visit No', 'Visit Date', 'Sales Executive', 'Customer', 'WhatsApp', 'System', 'Final Price', 'Lead Status']); }
  log.appendRow([new Date(), String(m.by || ''), no, cell('Visit Date'), cell('Sales Executive'), cell('Customer'), "'" + cell('WhatsApp'), cell('System'), cell('Final Price'), cell('Lead Status')]);
  // its follow-up calls go with it (from the bottom, so the rows above keep their place)
  const fu = sheets['Follow-ups']; let calls = 0;
  if (fu && fu.data.length) { const c = fu.data[0].map(String).indexOf('Visit No'); for (let i = fu.data.length - 1; i >= 1; i--) if (c >= 0 && String(fu.data[i][c]).trim() === no) { fu.deleteRow(i + 1); calls++; } }
  // a lead that pointed to this visit keeps everything else, loses only the link
  const ld = sheets['Leads'];
  if (ld && ld.data.length) { const c = ld.data[0].map(String).indexOf('Visit No'); ld.data.forEach((row, i) => { if (i > 0 && c >= 0 && String(row[c]).trim() === no) ld.set(i + 1, c + 1, ''); }); }
  sv.deleteRow(at + 1);
  try { await save(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
  return { ok: true, wrote: true, customer: String(cell('Customer')), calls };
}

/** A founder's change from the dashboard: cells of one row, found by the value in one column (only the tabs and columns the dashboard offers). */
const EDITABLE = { 'Surya Saathi': ['Status', 'Reset PIN', 'Surya Saathi Company', 'Contact Person', 'Mobile', 'GST No', 'City', 'Address'],
  'Tax Invoices': ['IRN', 'Ack No', 'Ack Date', 'Signed QR Code'], 'App Settings': ['Value'] };
async function circleEdit(m) {
  const sh = sheets[m.tab], cols = EDITABLE[m.tab];
  if (!sh || !cols || !sh.data.length) return { ok: false, error: 'Not available.' };
  const H = sh.data[0].map((h) => String(h).trim()), kc = H.indexOf(String(m.keyCol));
  const norm = (v) => (m.keyCol === 'Mobile' ? String(v).replace(/\D/g, '').slice(-10) : String(v).trim());
  const at = kc < 0 ? -1 : sh.data.findIndex((r, i) => i > 0 && norm(r[kc] === undefined ? '' : r[kc]) === norm(m.key));
  if (at < 0) return { ok: false, error: 'That line is not there any more.' };
  for (const [col, v] of Object.entries(m.set || {})) {
    const c = H.indexOf(col);
    if (c < 0 || !cols.includes(col)) return { ok: false, error: 'That cannot be changed here.' };
    sh.set(at + 1, c + 1, v);
  }
  if (!changed()) return { ok: true, wrote: false };
  try { await save(); ctx._clearCache(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
  return { ok: true, wrote: true };
}

/** A quotation changed on the web portal: the cells of its row, found by number, customer mobile and phone (as the app's own edits are). */
const QUOTE_SET = ['Surya Saathi Company', 'Contact Person', 'Mobile', 'GSTIN', 'Items', 'Sub Total', 'GST', 'Grand Total', 'Made By', 'Special Rates', 'Estimate Data (app)'];
async function circleQuote(m) {
  const sh = sheets['Quotations Log']; if (!sh || !sh.data.length) return { ok: false, error: 'Not available.' };
  const H = sh.data[0].map((h) => String(h).trim()), c = (h) => H.indexOf(h), l10 = (v) => String(v === undefined || v === null ? '' : v).replace(/\D/g, '').slice(-10);
  let at = -1; sh.data.forEach((r, i) => { if (i > 0 && String(r[c('Quotation No')]) === String(m.number) && l10(r[c('Mobile')]) === l10(m.mobile) && String(r[c('Device ID')] === undefined ? '' : r[c('Device ID')]) === String(m.device)) at = i; });
  if (at < 0) return { ok: false, error: 'That quotation is not there any more.' };
  for (const [col, v] of Object.entries(m.set || {})) { if (c(col) < 0 || !QUOTE_SET.includes(col)) return { ok: false, error: 'That cannot be changed here.' }; sh.set(at + 1, c(col) + 1, v); }
  if (!changed()) return { ok: true, wrote: false };
  try { await save(); ctx._clearCache(); } catch (e) { console.error('save failed:', e.message); try { await loadAll(); } catch (_) { ctx = null; } return { ok: false, error: 'Could not save. Try again in a minute.' }; }
  return { ok: true, wrote: true };
}

let chain = Promise.resolve();
parentPort.on('message', (m) => {
  chain = chain.then(() => handle(m)).then((result) => parentPort.postMessage({ id: m.id, result }), (e) => parentPort.postMessage({ id: m.id, error: String((e && e.message) || e) }));
});
