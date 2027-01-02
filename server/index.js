'use strict';
process.env.TZ = 'Asia/Kolkata'; // the office script works in India time
// AVIP Solar ERP server. Stage 1: a read-only copy of the Expense app's data with a web dashboard.
const http = require('http');
const fs = require('fs');
const path = require('path');

require('./env');
const db = require('./db');
const sync = require('./sync');
const auth = require('./auth');
const crypto = require('crypto');
const ex = require('./expense');
const v = require('./views');
const gas = require('./gas');
const sl = require('./sales');
const syncSales = require('./sync-sales');
const devices = require('./devices');
const push = require('./push');
const home = require('./home');
const install = require('./installation');
const bridge = require('./gas/bridge');

const PORT = Number(process.env.PORT) || 3210;
const VERSION = process.env.APP_VERSION || 'dev';
const started = Date.now();
const connected = () => !!(process.env.EXPENSE_ENDPOINT && process.env.EXPENSE_APP_KEY && process.env.EXPENSE_SYNC_KEY);
let ready = false;

async function health() {
  const out = { ok: true, version: VERSION, upMinutes: Math.round((Date.now() - started) / 60000), database: false, tables: ready, expense: 'not connected', push: push.status() };
  try {
    await db.pool.query('select 1'); out.database = true;
    if (ready && connected()) { const s = await sync.lastSync('expense'); out.expense = s.last ? (s.last.ok ? 'ok ' : 'failed ') + s.last.at : 'waiting'; }
    if (ready && bridge.sales.ready()) { const s = await sync.lastSync('sales'); out.sales = s.last ? (s.last.ok ? 'ok ' : 'failed ') + s.last.at + ' ' + s.last.message : 'waiting'; }
    if (ready) {
      out.expenseMaster = gas.expense.isMaster() ? (gas.expense.isLoaded() ? 'server' : 'server, not loaded') : 'sheet';
      try { out.photos = JSON.parse((await db.setting('photos_state')) || 'null'); } catch (_) {}
      try { out.circle = await require('./circle').state(); } catch (_) {}
      out.circleMaster = gas.circle.isMaster() ? (gas.circle.isLoaded() ? 'server' : 'server, not loaded') : 'sheet';
      if (gas.circle.isMaster()) { out.circleSheetCopy = await gas.circle.mirrorState(); if (!gas.circle.isLoaded()) out.ok = false; }
      if (gas.expense.isMaster()) { out.sheetCopy = await gas.expense.mirrorState(); if (!gas.expense.isLoaded()) out.ok = false; }
      out.salesMaster = gas.sales.isMaster() ? (gas.sales.isLoaded() ? 'server' : 'server, not loaded') : 'sheet';
      if (gas.sales.isMaster()) { out.salesSheetCopy = await gas.sales.mirrorState(); if (!gas.sales.isLoaded()) out.ok = false; }
      out.loginMaster = gas.auth.isMaster() ? (gas.auth.isLoaded() ? 'server' : 'server, not loaded') : 'sheet';
      if (gas.auth.isMaster()) { out.loginSheetCopy = await gas.auth.mirrorState(); if (!gas.auth.isLoaded()) out.ok = false; }
    }
  } catch (_) { out.ok = false; }
  return out;
}

// Referrer-Policy must not be 'no-referrer': newer browsers then send our own forms with "Origin: null" and sameSite refuses them, even the login
const SEC = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=15552000' };
const send = (res, code, body, type, extra) => { res.writeHead(code, Object.assign({ 'Content-Type': type || 'text/html; charset=utf-8' }, SEC, extra || {})); res.end(body); };
const go = (res, to, cookie) => { res.writeHead(303, Object.assign({ Location: to }, SEC, cookie ? { 'Set-Cookie': cookie } : {})); res.end(); };

function form(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4000) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(body))));
    req.on('error', reject);
  });
}
function raw(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}
// a form may only be posted from our own pages
const sameSite = (req) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch (_) { return false; } };
/** The date of a published price list as the app shows it: "Dec 4, 2026". */
const priceDate = (pub) => { const t = pub.at instanceof Date ? pub.at : new Date(pub.at); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getMonth()]} ${t.getDate()}, ${t.getFullYear()}`; };
const clip = (s, n) => String(s || '').trim().slice(0, n);

http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url || '/', 'http://x'); } catch (_) { return send(res, 400, 'Bad request', 'text/plain'); }
  const p = url.pathname, q = Object.fromEntries(url.searchParams);
  try {
    if (p === '/health') { const h = await health(); return send(res, h.ok ? 200 : 503, JSON.stringify(h), 'application/json'); }
    if (p === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain');
    if (!ready) return send(res, 503, 'Starting. Try again in a minute.', 'text/plain');

    // the Expense app talks to this address after the move (same messages as it sent to the Google script)
    if (p === '/api/expense') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true, app: 'AVIP Solar Expense' }), 'application/json');
      let body;
      try { body = await raw(req, 40 * 1024 * 1024); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large. Send fewer or smaller photos.' }), 'application/json'); }
      if (devices.isReport(body)) return send(res, 200, JSON.stringify(await devices.report('expense', body, gas.expense)), 'application/json');
      { const reply = await gas.expense.post(body); push.afterPost('expense', body, reply); return send(res, 200, reply, 'application/json'); }
    }
    // the same for the Sales app (bigger messages: quotation PDFs, voice notes, short videos)
    if (p === '/api/sales') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true, app: 'AVIP Solar Sales' }), 'application/json');
      let body;
      try { body = await raw(req, 40 * 1024 * 1024); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large to send.' }), 'application/json'); }
      if (devices.isReport(body)) return send(res, 200, JSON.stringify(await devices.report('sales', body, gas.sales)), 'application/json');
      { const reply = await gas.sales.post(body); push.afterPost('sales', body, reply); return send(res, 200, reply, 'application/json'); }
    }

    // the login service: asked by the office scripts on this server, and by the ones still on Google (through the Team Directory script)
    // phones of the apps whose office script is not on this server (Installation, Bihar Solar Circle) say here what they run
    // the published B2B price list, in the shape of the sheet's tabs: for the Bihar Solar Circle app and for the sheet's own copy.
    if (p === '/api/sales/documents.csv') {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      const sd = require('./salesdocs');
      return send(res, 200, sd.csvOf(await sd.list()), 'text/csv; charset=utf-8', { 'Cache-Control': 'public, max-age=60' });
    }
    // The Sales app's systems (On-grid, Hybrid, Aatta Chakki): public like the sheet's tabs were; only what a founder published. 404 until then, and the app keeps reading the sheet.
    if (/^\/api\/sales\/systems\/[a-z]+\.csv$/.test(p) && require('./systems').byFeed(p.slice(19, -4))) {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      const sy = require('./systems'), pub = await sy.latest();
      if (!pub) return send(res, 404, 'Not published yet', 'text/plain');
      return send(res, 200, sy.csvOf(pub.data.tabs[sy.byFeed(p.slice(19, -4)).key]), 'text/csv; charset=utf-8', { 'Cache-Control': 'public, max-age=60' });
    }
    // Public like the sheet's tabs were ("anyone with the link"); only what a founder published, never the working copy.
    if (p === '/api/circle/prices.csv' || p === '/api/circle/hsn.csv' || p === '/api/circle/price-date.txt') {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      const pr = require('./prices'), pub = await pr.latest();
      if (!pub) return send(res, 404, 'Not published yet', 'text/plain');
      const pubHead = { 'Cache-Control': 'public, max-age=60' };
      if (p.endsWith('prices.csv')) { const ci = require('./circle'); return send(res, 200, pr.pricesCsv(pub.data, (await ci.moved()) ? await ci.current() : null, await pr.manualPids()), 'text/csv; charset=utf-8', pubHead); }
      if (p.endsWith('hsn.csv')) return send(res, 200, pr.hsnCsv(pub.data), 'text/csv; charset=utf-8', pubHead);
      return send(res, 200, priceDate(pub), 'text/plain; charset=utf-8', pubHead);
    }
    // Bihar Solar Circle's office once it runs here: the phones' requests, and the app's settings in the shape of the sheet's tab
    if (p === '/api/circle/office') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true }), 'application/json');
      let body; try { body = await raw(req, 14 * 1024 * 1024); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large to send.' }), 'application/json'); }
      return send(res, 200, await require('./circle-parties').post(gas, body), 'application/json');
    }
    if (p === '/api/circle/settings.csv') {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      const co = require('./circle-office');
      if (!(await co.moved()) || !gas.circle.isLoaded()) return send(res, 404, 'Not here yet', 'text/plain');
      try { const pub = await require('./prices').latest(); return send(res, 200, await co.settingsCsv(gas, pub ? priceDate(pub) : ''), 'text/csv; charset=utf-8', { 'Cache-Control': 'public, max-age=60' }); }
      catch (e) { return send(res, 503, 'Try again in a minute', 'text/plain'); }
    }
    // Bihar Solar Circle: its Google office script hands stock and photo requests here (with its key); photos and their list are public like the sheet's tab was
    if (p === '/api/circle') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true }), 'application/json');
      let body; try { body = await raw(req, 9 * 1024 * 1024); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large to send.' }), 'application/json'); }
      return send(res, 200, JSON.stringify(await require('./circle').handle(body)), 'application/json');
    }
    // Installers and transporters: public like the two sheets were ("anyone with the link can view"); the app shows them to Surya Saathis
    if (p === '/api/circle/installers.csv' || p === '/api/circle/transporters.csv') {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      try { return send(res, 200, await require('./circle').dirCsv(p.slice(12, -4)), 'text/csv; charset=utf-8', { 'Cache-Control': 'public, max-age=30' }); }
      catch (e) { console.error('Directory list:', e.message); return send(res, 404, 'Not here yet', 'text/plain'); }
    }
    // the same two lists as a PDF, which the app sends on WhatsApp or by mail; ?type=Pickup keeps one vehicle type
    if (p === '/api/circle/installers.pdf' || p === '/api/circle/transporters.pdf') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'GET only', 'text/plain');
      const kind = p.slice(12, -4), ci = require('./circle');
      try {
        await ci.dirReady();
        const b = await require('./directory-pdf').latest(kind, await ci.dirRows(kind), (url.searchParams.get('type') || '').slice(0, 60));
        return send(res, 200, b, 'application/pdf', { 'Content-Disposition': `inline; filename="AVIP-Solar-${kind === 'installers' ? 'Installers' : 'Transporters'}.pdf"`, 'Cache-Control': 'public, max-age=30', 'X-Content-Type-Options': 'nosniff' });
      } catch (e) { console.error('Directory PDF:', e.message); return send(res, 404, 'Not here yet', 'text/plain'); }
    }
    // the B2B price list as a brochure, for dealers (public): always the latest published rates, stock and product photos
    if (p === '/price-list.pdf') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'GET only', 'text/plain');
      const pr = require('./prices'), ci = require('./circle'), pub = await pr.latest();
      if (!pub) return send(res, 404, 'Not here yet', 'text/plain');
      const items = pub.data.items || [], br = require('./brochure');
      const b = await br.latest({ items, stock: (await ci.moved()) ? pr.stockView(items, await ci.current(), await pr.manualPids()) : {}, photos: await ci.photoRows(items), updated: br.dmy(pub.at), ownFile: ci.ownFile });
      return send(res, 200, b.buf, 'application/pdf', { 'Content-Disposition': `inline; filename="AVIP-Solar-B2B-Price-List-${br.day().short}.pdf"`, 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' });
    }
    if (p === '/api/circle/photos.csv' || p.startsWith('/api/circle/photo/')) {
      if (req.method !== 'GET') return send(res, 405, 'GET only', 'text/plain');
      const ci = require('./circle');
      if (p.endsWith('photos.csv')) {
        const pub = await require('./prices').latest();
        if (!pub || !(await ci.moved())) return send(res, 404, 'Not here yet', 'text/plain');
        return send(res, 200, await ci.photosCsv(pub.data.items), 'text/csv; charset=utf-8', { 'Cache-Control': 'public, max-age=60' });
      }
      const f = ci.photoFile(p.slice('/api/circle/photo/'.length));
      if (!f) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, require('fs').readFileSync(f.file), f.type, { 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    }
    // privacy policy and account-deletion pages of the apps on Google Play (public, no login)
    if (p.startsWith('/legal/')) {
      const html = require('./legal').page(p);
      if (!html) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, html, 'text/html; charset=utf-8', { 'Cache-Control': 'public, max-age=300' });
    }
    // the one AVIP Solar app: its public download link, what the app asks about updates, and the build's upload
    if (p === '/app/avip-solar.apk' || p === '/app') {
      const d = require('./apps').download();
      if (!d) return send(res, 404, 'The app is not here yet.', 'text/plain');
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'GET only', 'text/plain');
      res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': d.size,
        'Content-Disposition': `attachment; filename="${d.name}"`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') return res.end();
      return require('fs').createReadStream(d.file).on('error', () => res.destroy()).pipe(res);
    }
    if (p === '/api/app/latest') return send(res, 200, JSON.stringify(require('./apps').answer()), 'application/json', { 'Cache-Control': 'no-cache' });
    if (p === '/api/app/upload') {
      if (req.method !== 'POST') return send(res, 405, JSON.stringify({ ok: false, error: 'POST only' }), 'application/json');
      const ap = require('./apps');
      let buf;
      try {
        buf = await new Promise((resolve, reject) => {
          const parts = []; let n = 0;
          req.on('data', (c) => { n += c.length; if (n > ap.MAX) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
          req.on('end', () => resolve(Buffer.concat(parts)));
          req.on('error', reject);
        });
      } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large' }), 'application/json'); }
      try {
        const info = ap.put(buf, Number(req.headers['x-version-code']), req.headers['x-version-name'], req.headers['x-signature']);
        return send(res, 200, JSON.stringify({ ok: true, versionCode: info.versionCode, versionName: info.versionName }), 'application/json');
      } catch (e) { return send(res, 400, JSON.stringify({ ok: false, error: String(e.message || e) }), 'application/json'); }
    }
    if (p === '/api/device') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true }), 'application/json');
      let body;
      try { body = await raw(req, 8000); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large' }), 'application/json'); }
      return send(res, 200, JSON.stringify(await devices.reportDirect(body, gas.auth)), 'application/json');
    }
    // Installation: the sites a founder deleted
    if (p === '/api/installation') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true }), 'application/json');
      let body;
      try { body = await raw(req, 8000); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large' }), 'application/json'); }
      return send(res, 200, JSON.stringify(await require('./install-sites').handle(body, gas.auth)), 'application/json');
    }
    if (p === '/api/auth') {
      if (req.method !== 'POST') return send(res, 200, JSON.stringify({ ok: true, app: 'AVIP Auth' }), 'application/json');
      let body;
      try { body = await raw(req, 64 * 1024); } catch (_) { return send(res, 413, JSON.stringify({ ok: false, error: 'Too large' }), 'application/json');  }
      return send(res, 200, await gas.auth.post(body, !req.headers['x-forwarded-for']), 'application/json');
    }

    if (p === '/logo-web.png' && req.method === 'GET') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'logo-web.png')), 'image/png', { 'Cache-Control': 'public, max-age=86400' });
    if (p === '/logo.png' && req.method === 'GET') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'fonts', 'avip-logo.png')), 'image/png', { 'Cache-Control': 'public, max-age=86400' });

    if (p === '/login' && req.method === 'POST') {
      if (!sameSite(req)) return send(res, 403, 'Not allowed', 'text/plain');
      const f = await form(req), mobile = String(f.mobile || '').replace(/\D/g, '').slice(-10), pin = String(f.pin || '').trim();
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (auth.tooMany(ip)) return send(res, 429, v.loginPage('Too many tries. Wait 10 minutes.', mobile));
      if (mobile.length !== 10 || !/^\d{4}$/.test(pin)) return send(res, 400, v.loginPage('Enter your 10-digit mobile number and 4-digit PIN.', mobile));
      try { return go(res, '/', await auth.start(await auth.checkPin(mobile, pin))); }
      catch (e) { return send(res, 401, v.loginPage(e.message, mobile)); }
    }
    const user = await auth.current(req);
    if (p === '/login') return user ? go(res, '/') : send(res, 200, v.loginPage());
    if (!user) return go(res, '/login');
    user.install = await install.role(user); // '' = no Installation pages
    user.circle = await require('./b2b').role(gas, user); // role and mobile in the app's B2B section ('' = no B2B pages)
    if (p === '/logout' && req.method === 'POST') {
      const f = await form(req);
      if (!sameSite(req) || f.csrf !== user.csrf) return send(res, 403, 'Not allowed', 'text/plain');
      return go(res, '/login', await auth.end(req));
    }
    // a founder removes a trial visit (asked twice: the page before this one shows what will go)
    if (p === '/sales/visits/delete' && req.method === 'POST') {
      const f = await form(req);
      if (!sameSite(req) || f.csrf !== user.csrf) return send(res, 403, 'Not allowed', 'text/plain');
      if (!user.admin) return send(res, 403, 'Only founders can remove a visit.', 'text/plain');
      const no = clip(f.no, 60);
      const r = await gas.sales.admin({ type: 'deleteVisit', number: no, by: user.name });
      if (!r.ok) return send(res, 409, v.layout({ tab: '/sales/visits', title: 'Remove visit', user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true,
        body: `<h1>Not removed</h1><div class="note bad">${v.esc(r.error || 'Something went wrong.')}</div><p><a class="btn o" href="/sales/visits">Back to site visits</a></p>` }));
      await db.pool.query(`DELETE FROM ${db.T('sales_visits')} WHERE visit_no = ?`, [no]).catch(() => {});
      await db.pool.query(`DELETE FROM ${db.T('sales_webquotes')} WHERE number = ?`, [no]).catch(() => {});
      console.log(new Date().toISOString(), 'visit removed', no, 'by', user.name);
      return go(res, '/sales/visits?removed=' + encodeURIComponent(no));
    }
    // a founder deletes a cash receipt (asked twice: the page before this one shows it)
    if (p === '/sales/receipts/delete' && req.method === 'POST') {
      const f = await form(req);
      if (!sameSite(req) || f.csrf !== user.csrf) return send(res, 403, 'Not allowed', 'text/plain');
      if (!user.admin) return send(res, 403, 'Only founders can delete a receipt.', 'text/plain');
      const no = clip(f.no, 60);
      const r = await gas.sales.admin({ type: 'deleteReceipt', number: no, by: user.name });
      if (!r.ok) return send(res, 409, v.layout({ tab: '/sales/receipts', title: 'Delete receipt', user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true,
        body: `<h1>Not deleted</h1><div class="note bad">${v.esc(r.error || 'Something went wrong.')}</div><p><a class="btn o" href="/sales/receipts">Back to receipts</a></p>` }));
      await db.pool.query(`DELETE FROM ${db.T('sales_receipts')} WHERE receipt_no = ?`, [no]).catch(() => {});
      console.log(new Date().toISOString(), 'receipt deleted', no, 'by', user.name);
      return go(res, '/sales/receipts?removed=' + encodeURIComponent(no));
    }
    // the logged-in person as the Sales office script knows them (older logins did not keep the mobile number)
    const salesUser = async () => {
      let mobile = user.mobile || '';
      if (!mobile) { try { const r = await gas.sales.admin({ type: 'roster', app: 'sales' }); mobile = String(((r.people || []).find((x) => x.id === user.id) || {}).mobile || '').replace(/\D/g, '').slice(-10); } catch (_) {} }
      return { name: user.name, mobile, role: user.salesRole, roles: { sales: user.salesRole, expense: user.role } };
    };
    const swork = require('./sales-work-routes');
    if (swork.MINE.includes(p)) return await swork.handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas, push, sync, me: user.sales ? await salesUser() : {} });
    const ework = require('./expense-work-routes');
    if (ework.MINE.includes(p)) return await ework.handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas, push });
    const reach = require('./outreach-routes');
    if (reach.MINE.includes(p)) return await reach.handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas });
    const bwork = require('./b2b-routes');
    if (bwork.MINE.includes(p)) return await bwork.handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas });
    // Installation: the app's sites, asked from its office script (own forms and form-token checks)
    if (p === '/installation' || p.startsWith('/installation/')) return await require('./installation-routes').handle({ req, res, p, q, user, send, go, raw, sameSite, v, ask: bridge.ask });
    // Accounts: parties, quotations, tax invoices, payments, e-way bills, Tally export (its own forms and form-token checks)
    if (p === '/accounts' || p.startsWith('/accounts/')) {
      const solarInvoices = user.admin && gas.sales.isMaster() ? async () => {
        const r = await gas.sales.admin({ type: 'invoice', op: 'list', user: { name: user.name, mobile: user.mobile, role: user.salesRole, roles: { sales: user.salesRole, expense: user.role } } });
        return r.ok ? (r.list.invoices || []) : [];
      } : null;
      await require('./accounts-routes').handle({ req, res, p, q, user, send, go, raw, sameSite, v, solarInvoices });
      return;
    }
    // the pages below that save something take a POST (each checks its own form token); everything else is read-only
    const POSTS = ['/settings', '/prices/save', '/prices/import', '/prices/publish', '/prices/discard', '/prices/category', '/prices/hsn', '/circle/move', '/circle/partner', '/circle/invoice', '/circle/settings', '/prices/stock/min', '/prices/stock/rule', '/settings/documents', '/prices/systems/save', '/prices/systems/import', '/prices/systems/publish', '/prices/systems/discard', '/prices/photos/set', '/expense/claims/approve', '/expense/claims/paid', '/expense/advances/decide', '/expense/advances/pay', '/sales/leads/new', '/sales/leads/assign', '/sales/leads/delete', '/sales/invoices/new', '/sales/invoices/edit', '/sales/invoices/cancel', '/sales/invoices/warranty/save', '/sales/invoices/warranty/makers', '/expense/claims/review'];
    if (req.method !== 'GET' && !(req.method === 'POST' && (p.startsWith('/users/') || POSTS.includes(p)))) return send(res, 405, 'This page cannot be saved. Go back and refresh.', 'text/plain');

    const limited = user.role === 'Approver'; // managers do not see founders' advances
    const hideFounders = (list) => (limited ? list.map((r) => (r.role === 'Admin' ? Object.assign(r, { hidden: true, given: 0, adjusted: 0, balance: 0, advPending: 0 }) : r)) : list);
    const page = async (tab, title, body) => send(res, 200, v.layout({ tab, title, body, user, connected: connected(), sync: await sync.lastSync('expense'),
      live: gas.expense.isMaster(), mirror: gas.expense.isMaster() ? await gas.expense.mirrorState() : null }));

    if (p.startsWith('/expense') && !user.expense) return send(res, 403, 'The Expense pages are for founders, managers and accounts.', 'text/plain');
    // a bill or odometer photo of a claim (copied to this server; old ones arrive from Google Drive over time)
    if (p === '/expense/photo') {
      const [[c]] = await db.pool.query(`SELECT raw FROM ${db.T('exp_claims')} WHERE claim_id = ?`, [clip(q.claim, 90)]);
      const o = c ? (typeof c.raw === 'string' ? JSON.parse(c.raw) : c.raw) : null;
      const col = q.which === 'odoStart' ? 'Start Odometer Photo' : q.which === 'odoEnd' ? 'End Odometer Photo' : 'Bill Photo Link';
      const id = o ? gas.idsIn(o[col])[Math.max(0, Number(q.i) || 0)] : null;
      if (!id) return send(res, 404, 'No such photo.', 'text/plain');
      if (!gas.photos.has(id)) return send(res, 404, 'This photo has not been copied from Google Drive yet. Try again later, or open it in the Expense app.', 'text/plain; charset=utf-8');
      const mime = String(gas.photos.meta(id).mime || 'image/jpeg');
      return send(res, 200, fs.readFileSync(gas.photos.file(id)), /^image\/(jpeg|png|webp)$/.test(mime) ? mime : 'application/octet-stream', { 'Cache-Control': 'private, max-age=3600' });
    }
    // founders: every person, the apps they may use, what their phone last reported; and the changes a founder makes to access

    // Calls (founders): the Sales app's calls with the leads' customers (staff and franchisees told in writing)
    if (p === '/sales/calls') {
      if (!user.admin) return send(res, 403, 'Only founders can open this.', 'text/plain');
      const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      const ok = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ''));
      let from = ok(q.from) ? String(q.from) : today, to = ok(q.to) ? String(q.to) : from;
      if (to < from) [from, to] = [to, from];
      const exec = String(q.execMobile || '').replace(/\D/g, '').slice(-10);
      let r = null, error = '', execs = [], off = false;
      try { r = await gas.sales.admin({ type: 'callReport', from, to, execMobile: exec, by: user.name }); if (!r || !r.ok) throw new Error((r && r.error) || 'no answer'); }
      catch (e) { error = 'The Sales office is not answering right now. Try again in a minute.'; }
      try { const ro = await gas.sales.admin({ type: 'roster', app: 'sales' }); execs = (ro.people || []).filter((x) => x.role !== 'Founder').map((x) => ({ name: x.name, mobile: String(x.mobile || '').replace(/\D/g, '').slice(-10) })).filter((x) => x.mobile); } catch (_) {}
      try { const st = await gas.sales.admin({ type: 'settings' }); off = String(((st.settings || {}).call_tracking) || 'on').toLowerCase() === 'off'; } catch (_) {}
      return send(res, 200, v.layout({ tab: '/sales/calls', title: 'Calls', body: v.callsPage({ r, error, from, to, exec, execs, today, off }), user }), 'text/html; charset=utf-8');
    }

    // Team map (founders): where the field staff are, from the Sales app's route recording (9 AM – 8 PM, staff told in writing)
    if (p.startsWith('/sales/map')) {
      if (!user.admin) return send(res, 403, 'Only founders can open this.', 'text/plain');
      const P = require('path'), F = require('fs'), lf = P.join(__dirname, 'node_modules', 'leaflet', 'dist');
      if (p === '/sales/map/leaflet.js') return send(res, 200, F.readFileSync(P.join(lf, 'leaflet.js')), 'text/javascript; charset=utf-8', { 'Cache-Control': 'private, max-age=86400' });
      if (p === '/sales/map/leaflet.css') return send(res, 200, F.readFileSync(P.join(lf, 'leaflet.css')), 'text/css; charset=utf-8', { 'Cache-Control': 'private, max-age=86400' });
      if (p === '/sales/map/app.js') return send(res, 200, F.readFileSync(P.join(__dirname, 'static', 'teammap.js')), 'text/javascript; charset=utf-8');
      const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      if (p === '/sales/map/data') {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(q.date || '')) ? String(q.date) : today;
        let routes = [], people = [], recording = true;
        try { const r = await gas.sales.admin({ type: 'routesDay', date }); if (!r.ok) throw new Error(r.error); routes = r.routes || []; }
        catch (e) { return send(res, 200, JSON.stringify({ ok: false, error: 'The Sales office is not answering right now. Try again in a minute.' }), 'application/json'); }
        try { const r = await gas.sales.admin({ type: 'roster', app: 'sales' }); people = (r.people || []).map((x) => ({ name: x.name, mobile: String(x.mobile || '').replace(/\D/g, '').slice(-10), team: x.team, role: x.role })); } catch (_) {}
        try { const r = await gas.sales.admin({ type: 'settings' }); recording = String(((r.settings || {}).route_logging) || 'on').toLowerCase() !== 'off'; } catch (_) {}
        return send(res, 200, JSON.stringify({ ok: true, date, today, now: Date.now(), recording, routes, people }), 'application/json');
      }
      if (p === '/sales/map') return send(res, 200, v.layout({ tab: '/sales/map', title: 'Team map', body: v.teamMapPage({ today }), user, quiet: true, connected: true, sync: null, live: true }), 'text/html; charset=utf-8',
        { 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': "default-src 'none'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" });
      return send(res, 404, 'Not found', 'text/plain');
    }

    // Bihar Solar Circle's office (founders): the move, partners, estimates, tax invoices, the app's settings
    if (p === '/circle' || p.startsWith('/circle/')) {
      if (!user.admin) return send(res, 403, 'Only founders can open this.', 'text/plain');
      const co = require('./circle-office');
      const cpage = (title, body) => send(res, 200, v.layout({ tab: p, title, body, user, quiet: true, connected: true, sync: null, live: true }));
      const note = clip(q.note, 400), error = clip(q.bad, 400), back = (to, ok, msg) => go(res, to + (to.includes('?') ? '&' : '?') + (ok ? 'note=' : 'bad=') + encodeURIComponent(msg));
      if (req.method === 'POST') {
        const f = Object.fromEntries(new URLSearchParams(await raw(req, 20000)));
        const from = p === '/circle/move' ? '/circle' : p === '/circle/partner' ? '/accounts/parties' + (Number(f.party) ? '/view?id=' + Number(f.party) : '') : p === '/circle/invoice' ? '/circle/invoices' + (f.no ? '?no=' + encodeURIComponent(f.no) : '') : '/circle/settings';
        if (!(sameSite(req) && f.csrf && f.csrf === user.csrf)) return back(from, false, 'This page was open from an earlier login. Nothing was changed. Try again.');
        try {
          if (p === '/circle/move') { const r = co.start(gas, user.name); return back('/circle', r.ok, r.ok ? 'The move has started. This page shows when it is done (usually within two minutes).' : r.error); }
          if (!(await co.moved())) return back('/circle', false, 'Move the office first.');
          if (p === '/circle/partner') {
            const set = f.op === 'block' ? { Status: 'Blocked' } : f.op === 'unblock' ? { Status: 'Active' } : f.op === 'reset' ? { 'Reset PIN': true } : null;
            if (!set) return back(from, false, 'Unknown change.');
            await co.edit(gas, 'Surya Saathi', 'Mobile', f.mobile, set);
            require('./accounts-circle').forget();
            console.log(new Date().toISOString(), 'Solar Circle partner', f.op, 'by', user.name);
            return back(from, true, f.op === 'reset' ? 'PIN reset: at the next login the PIN is 1234 and the partner sets a new one.' : f.op === 'block' ? 'Blocked: the partner cannot log in until unblocked.' : 'Unblocked.');
          }
          if (p === '/circle/invoice') {
            const set = { IRN: clip(f.irn, 120), 'Ack No': clip(f.ack, 40), 'Ack Date': clip(f.ackdate, 40), 'Signed QR Code': clip(f.qr, 4000) };
            if (set.IRN && !/^[a-f0-9]{64}$/i.test(set.IRN)) return back(from, false, 'An IRN is 64 letters and digits (0-9, a-f).');
            await co.edit(gas, 'Tax Invoices', 'Invoice No', f.no, set);
            return back(from, true, 'Saved. The app prints these on the invoice.');
          }
          if (p === '/circle/settings') {
            const n = Math.min(Number(f.n) || 0, 200); let k = 0;
            for (let i = 0; i < n; i++) { const key = clip(f['k_' + i], 80); if (!key || v.CIRCLE_FIXED.includes(key)) continue; const r = await co.edit(gas, 'App Settings', 'Key', key, { Value: String(f['v_' + i] == null ? '' : f['v_' + i]).slice(0, 2000) }); if (r.wrote) k++; }
            console.log(new Date().toISOString(), 'Solar Circle settings', k, 'changed by', user.name);
            return back(from, true, k ? `${k} setting${k === 1 ? '' : 's'} saved. Phones get them when the app next refreshes its prices.` : 'Nothing had changed.');
          }
        } catch (e) { return back(from, false, String(e.message || e).slice(0, 300)); }
        return go(res, '/circle');
      }
      if (!(await co.moved())) {
        if (p !== '/circle') return go(res, '/circle');
        return cpage('B2B', v.circleMovePage({ user, prog: await co.progress(), st: (await co.progress()).running ? { moved: false, script: true } : await co.status(gas), key: await require('./circle').key(), note, error }));
      }
      try {
        if (p === '/circle') { const t = co.objects; const d = await co.read(gas, ['Surya Saathi', 'Quotations Log', 'Tax Invoices']); return cpage('B2B', v.circleHomePage({ partners: t(d['Surya Saathi']), estimates: t(d['Quotations Log']), invoices: t(d['Tax Invoices']), mirror: await gas.circle.mirrorState(), note, error })); }
        if (p === '/circle/partners') return go(res, '/accounts/parties' + (q.q ? '?q=' + encodeURIComponent(clip(q.q, 60)) : '')); // the partners are in the Parties list
        if (p === '/circle/estimates') return go(res, '/accounts/quotes' + (q.q ? '?q=' + encodeURIComponent(clip(q.q, 60)) : '')); // they are in the Quotations list
        if (p === '/circle/settings') return cpage('App settings', v.circleSettingsPage({ user, rows: (await co.read(gas, ['App Settings']))['App Settings'], note, error }));
      } catch (e) { return cpage('B2B', `<div class="note bad">${String(e.message || e).replace(/[<>&]/g, '')}</div>`); }
      return send(res, 404, 'Not found', 'text/plain');
    }

    // B2B Price Offer: founders edit a working copy in a sheet-like grid; partners see only what was published
    if (p === '/prices' || p.startsWith('/prices/')) {
      if (!user.admin) return send(res, 403, 'Only founders can open the price list.', 'text/plain');
      const pr = require('./prices');
      const ppage = async (tab, title, body, code, extra) => send(res, code || 200, v.layout({ tab, title, body, user, quiet: true, connected: true, sync: null, live: true }), undefined, extra);
      const okForm = (f) => sameSite(req) && f.csrf && f.csrf === user.csrf;
      if (p === '/prices/stock' || p === '/prices/stock/min' || p.startsWith('/prices/photos')) {
        const ci = require('./circle'), was = await ci.moved();
        const jsCsp = { 'Content-Security-Policy': "default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };
        if (p === '/prices/photos/app.js') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'photos.js')), 'text/javascript; charset=utf-8');
        if (p === '/prices/photos/set') {
          let b; try { b = JSON.parse(await raw(req, 9 * 1024 * 1024)); } catch (_) { return send(res, 400, JSON.stringify({ ok: false, error: 'Could not read the photo.' }), 'application/json'); }
          if (req.method !== 'POST' || !sameSite(req) || !b || b.csrf !== user.csrf) return send(res, 403, JSON.stringify({ ok: false, error: 'This page was open from an earlier login. Refresh it.' }), 'application/json');
          if (!was) return send(res, 200, JSON.stringify({ ok: false, error: 'Connect the app first.' }), 'application/json');
          try { const url = await ci.putPhoto(b, user.name + ' (web)'); console.log(new Date().toISOString(), 'product photo', url ? 'set' : 'removed', 'by', user.name); return send(res, 200, JSON.stringify({ ok: true, url }), 'application/json'); }
          catch (e) { return send(res, 200, JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 200) }), 'application/json'); }
        }
        if (p === '/prices/stock/min') {
          const f = Object.fromEntries(new URLSearchParams(await raw(req, 300000)));
          if (req.method !== 'POST' || !okForm(f)) return go(res, '/prices/stock?bad=' + encodeURIComponent('This page was open from an earlier login. Nothing was changed. Try again.'));
          try { const n = Math.min(Number(f.n) || 0, 3000); for (let i = 0; i < n; i++) if (f['pid_' + i]) await ci.setMin(f['pid_' + i], f['min_' + i]); }
          catch (e) { return go(res, '/prices/stock?bad=' + encodeURIComponent(String(e.message || e).slice(0, 200))); }
          return go(res, '/prices/stock?note=' + encodeURIComponent('Minimum levels saved.') + (f.cat ? '&cat=' + encodeURIComponent(clip(f.cat, 80)) : ''));
        }
        const base = { user, moved: was, key: was ? '' : await ci.key(), note: clip(q.note, 300), error: clip(q.bad, 300) };
        if (p === '/prices/stock') return ppage(p, 'Stock', v.pricesStockPage(Object.assign(base, was ? { godown: ci.GODOWN, current: await ci.current(), history: await ci.history(30), cat: clip(q.cat, 80), count: q.count ? await ci.countDetail(q.count) : null } : {})));
        if (p === '/prices/photos') { const pub = await pr.latest(); return ppage(p, 'Product photos', v.pricesPhotosPage(Object.assign(base, { rows: was ? await ci.photoRows(pub ? pub.data.items : []) : [] })), 200, jsCsp); }
        return send(res, 404, 'Not found', 'text/plain');
      }
      if (p === '/prices/systems' || p.startsWith('/prices/systems/')) {
        const sy = require('./systems');
        const json = (o, code) => send(res, code || 200, JSON.stringify(o), 'application/json');
        if (p === '/prices/systems/app.js') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'systems.js')), 'text/javascript; charset=utf-8');
        if (p === '/prices/systems/data') {
          const w = await sy.working(), pub = await sy.latest();
          return json({ tabs: w ? w.tabs : {}, pub: pub ? pub.data.tabs : {}, csrf: user.csrf, labels: Object.fromEntries(sy.TABS.map((t) => [t.key, t.label])) });
        }
        if (p === '/prices/systems/save') {
          let b; try { b = JSON.parse(await raw(req, 20000)); } catch (_) { return json({ ok: false, error: 'Could not read the change.' }, 400); }
          if (req.method !== 'POST' || !sameSite(req) || !b || b.csrf !== user.csrf) return json({ ok: false, error: 'This page was open from an earlier login. Refresh it.' }, 403);
          try { return json(Object.assign({ ok: true }, await sy.apply(b.op || {}, user.name))); }
          catch (e) { const w = await sy.working().catch(() => null), t = sy.tabOf((b.op || {}).tab); return json({ ok: false, error: String(e.message || e).slice(0, 200), tab: w && t ? w.tabs[t.key] : undefined }); }
        }
        if (req.method === 'POST') {
          const f = await form(req);
          if (!okForm(f)) return go(res, '/prices/systems?bad=' + encodeURIComponent('This page was open from an earlier login. Nothing was changed. Try again.'));
          try {
            if (p === '/prices/systems/import') { const r = await sy.importFromSheet(user.name); if (r.ok) console.log(new Date().toISOString(), 'sales systems imported by', user.name); return go(res, '/prices/systems?' + (r.ok ? 'note=' + encodeURIComponent(`${r.ongrid} on-grid and ${r.hybrid} hybrid systems copied from the Google Sheet. Check them against the sheet.`) : 'bad=' + encodeURIComponent(r.error))); }
            if (p === '/prices/systems/publish') { const r = await sy.publish(user.name); if (r.ok) console.log(new Date().toISOString(), 'sales systems published', r.changes, 'changes by', user.name); return go(res, r.ok ? '/prices/systems?note=' + encodeURIComponent(`Published: ${r.changes} change${r.changes === 1 ? '' : 's'}. The Sales team gets them when the app next opens.`) : '/prices/systems/review?bad=' + encodeURIComponent(r.error)); }
            if (p === '/prices/systems/discard') { await sy.discard(); return go(res, '/prices/systems?note=' + encodeURIComponent('Changes discarded. The systems are as the team sees them.')); }
          } catch (e) { return go(res, '/prices/systems?bad=' + encodeURIComponent(String(e.message || e).slice(0, 300))); }
          return go(res, '/prices/systems');
        }
        const pub = await sy.latest(), note = clip(q.note, 400), error = clip(q.bad, 400);
        if (p === '/prices/systems/review') { if (!pub) return go(res, '/prices/systems'); return ppage('/prices/systems', 'Review and publish', v.salesSystemsReviewPage({ user, pub, changes: await sy.pending(), error })); }
        if (p === '/prices/systems/history') return ppage('/prices/systems', 'Sales systems history', v.salesSystemsHistoryPage({ rows: await sy.history(40) }));
        if (p !== '/prices/systems') return send(res, 404, 'Not found', 'text/plain');
        const w = pub ? await sy.working() : null;
        return ppage(p, 'Sales systems', v.salesSystemsPage({ user, pub, note, error, counts: sy.TABS.map((t) => ({ key: t.key, label: t.label, n: w ? w.tabs[t.key].cols.length : 0 })) }), 200,
          { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" });
      }
      if (p === '/prices/app.js') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'prices.js')), 'text/javascript; charset=utf-8');
      if (p === '/prices/data') {
        const pub = await pr.latest();
        const ci = require('./circle'), its = await pr.items();
        return send(res, 200, JSON.stringify({ items: its, cats: await pr.cats(), pub: pub ? pub.data.items : [], csrf: user.csrf, stock: (await ci.moved()) ? pr.stockView(its, await ci.current(), await pr.manualPids()) : {} }), 'application/json');
      }
      if (p === '/prices/stock/rule') {
        let b; try { b = JSON.parse(await raw(req, 2000)); } catch (_) { return send(res, 400, JSON.stringify({ ok: false, error: 'Could not read the change.' }), 'application/json'); }
        if (req.method !== 'POST' || !sameSite(req) || !b || b.csrf !== user.csrf) return send(res, 403, JSON.stringify({ ok: false, error: 'This page was open from an earlier login. Refresh it.' }), 'application/json');
        try { await pr.setManual(b.pid, !!b.manual, user.name); return send(res, 200, JSON.stringify({ ok: true }), 'application/json'); }
        catch (e) { return send(res, 200, JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 200) }), 'application/json'); }
      }
      if (p === '/prices/save') {
        let b; try { b = JSON.parse(await raw(req, 200000)); } catch (_) { return send(res, 400, JSON.stringify({ ok: false, error: 'Could not read the change.' }), 'application/json'); }
        if (!sameSite(req) || !b || b.csrf !== user.csrf) return send(res, 403, JSON.stringify({ ok: false, error: 'This page was open from an earlier login. Refresh it.' }), 'application/json');
        const results = [];
        for (const op of (Array.isArray(b.ops) ? b.ops : []).slice(0, 300)) {
          try { results.push(await pr.apply(op || {}, user.name)); }
          catch (e) { return send(res, 200, JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 200), results }), 'application/json'); }
        }
        return send(res, 200, JSON.stringify({ ok: true, results }), 'application/json');
      }
      if (req.method === 'POST') {
        const f = p === '/prices/hsn' ? Object.fromEntries(new URLSearchParams(await raw(req, 100000))) : await form(req);
        if (!okForm(f)) return go(res, '/prices?bad=' + encodeURIComponent('This page was open from an earlier login. Nothing was changed. Try again.'));
        try {
          if (p === '/prices/import') { const r = await pr.importFromSheet(user.name); console.log(new Date().toISOString(), 'price list imported', r.items, 'by', user.name); return go(res, '/prices?' + (r.ok ? 'note=' + encodeURIComponent(`${r.items} products and ${r.hsn} HSN codes copied from the Google Sheet. Check them against the sheet; nothing has changed for partners.`) : 'bad=' + encodeURIComponent(r.error))); }
          if (p === '/prices/publish') { const r = await pr.publish(user.name); if (r.ok) console.log(new Date().toISOString(), 'price list published', r.changes, 'changes by', user.name); return go(res, r.ok ? '/prices?note=' + encodeURIComponent(`Published: ${r.changes} change${r.changes === 1 ? '' : 's'}. Partners now see the new list.`) : '/prices/review?bad=' + encodeURIComponent(r.error)); }
          if (p === '/prices/discard') { const r = await pr.discard(); return go(res, '/prices?' + (r.ok ? 'note=' + encodeURIComponent('Changes discarded. The list is as partners see it.') : 'bad=' + encodeURIComponent(r.error))); }
          if (p === '/prices/category') { const r = await pr.apply({ op: 'cat', name: f.name, gst: f.gst }, user.name); return go(res, '/prices?note=' + encodeURIComponent(`Category "${r.category.name}" added at the end. Press its "+ Add product".`)); }
          if (p === '/prices/hsn') { const n = Math.min(Number(f.n) || 0, 200), rows = []; for (let i = 0; i < n; i++) rows.push({ category: f['category_' + i], word: f['word_' + i], code: f['code_' + i], note: f['note_' + i] }); const k = await pr.saveHsn(rows); return go(res, '/prices/hsn?note=' + encodeURIComponent(`${k} HSN lines saved. They go live with the next publish.`)); }
        } catch (e) { return go(res, (p === '/prices/hsn' ? '/prices/hsn' : '/prices') + '?bad=' + encodeURIComponent(String(e.message || e).slice(0, 300))); }
        return go(res, '/prices');
      }
      const pub = await pr.latest(), note = clip(q.note, 400), error = clip(q.bad, 400);
      if (p === '/prices/review') { if (!pub) return go(res, '/prices'); return ppage(p, 'Review and publish', v.pricesReviewPage({ user, pub, changes: await pr.pending(), error })); }
      if (p === '/prices/history') return ppage(p, 'Price change history', v.pricesHistoryPage({ rows: await pr.history(40) }));
      if (p === '/prices/hsn') return ppage(p, 'HSN codes', v.pricesHsnPage({ user, rows: await pr.hsn(), cats: (await pr.cats()).map((c) => c.name), note, error }));
      if (p === '/prices/offer') { if (!pub) return go(res, '/prices'); return ppage(p, 'B2B Price Offer', v.pricesOfferPage({ data: pub.data, at: pub.at })); }
      if (p !== '/prices') return send(res, 404, 'Not found', 'text/plain');
      const all = pub ? await pr.items() : [];
      // only this page runs a script, and only the one this server serves
      return ppage(p, 'B2B Price Offer', v.pricesPage({ user, pub, count: all.length, cats: new Set(all.map((i) => i.category)).size, note, error }), 200,
        { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" });
    }

    // the office settings of the apps, for founders: one page, a form for each app
    if (p === '/settings/documents') {
      if (!user.admin) return send(res, 403, 'Only founders can open the settings.', 'text/plain');
      const sd = require('./salesdocs');
      const dpage = async (o, code) => send(res, code || 200, v.layout({ tab: '/settings/documents', title: 'Sales documents', user, connected: true, sync: { good: null }, quiet: true, live: true, body: v.salesDocsPage(Object.assign({ user }, o)) }));
      if (req.method !== 'POST') return dpage({ rows: await sd.list(), saved: clip(q.saved, 200) });
      let f; try { f = Object.fromEntries(new URLSearchParams(await raw(req, 200000))); } catch (_) { return send(res, 413, 'Too much text. Go back and shorten it.', 'text/plain'); }
      const n = Math.min(Number(f.n) || 0, 100), rows = [];
      for (let i = 0; i < n; i++) if (!f['del_' + i]) rows.push({ title: f['title_' + i], category: f['category_' + i], link: f['link_' + i], note: f['note_' + i], active: f['active_' + i] === '1' });
      if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return dpage({ rows, error: 'This page was open from an earlier login. Nothing was changed. Try again.' }, 403);
      try { const k = await sd.save(rows, user.name); console.log(new Date().toISOString(), 'sales documents saved', k, 'by', user.name); return go(res, '/settings/documents?saved=' + encodeURIComponent(`${k} document${k === 1 ? '' : 's'} saved.`)); }
      catch (e) { return dpage({ rows, error: String(e.message || e).slice(0, 300) }, 409); }
    }
    if (p === '/settings') {
      if (!user.admin) return send(res, 403, 'Only founders can open the settings.', 'text/plain');
      const as = require('./appsettings');
      const spage = async (o, code) => send(res, code || 200, v.layout({ tab: '/settings', title: 'Settings', user, connected: true, sync: await sync.lastSync('sales'), live: true, body: v.settingsPage(o) }));
      const load = async () => {
        const o = { user, groups: as.GROUPS, salesOn: gas.sales.isMaster(), expenseOn: gas.expense.isMaster(), cur: null, sheetOk: false, exp: null };
        if (o.salesOn) {
          const [w, sheet] = await Promise.all([gas.sales.admin({ type: 'settings', op: 'get' }), as.priceSheet()]);
          if (w.ok) { o.cur = as.current(w.settings || {}, sheet); o.sheetOk = !!sheet; } else o.salesError = w.error || 'Try again in a minute.';
        }
        if (o.expenseOn) { const e = await gas.expense.admin({ type: 'settings', op: 'get', userId: user.id }); if (e.ok) o.exp = e.settings; else o.expError = e.error || 'Try again in a minute.'; }
        return o;
      };
      if (req.method !== 'POST') return spage(Object.assign(await load(), { saved: clip(q.saved, 400) }));
      let fp;
      try { fp = Object.fromEntries(new URLSearchParams(await raw(req, 60000))); } catch (_) { return send(res, 413, 'Too much text. Go back and shorten it.', 'text/plain'); }
      const o = await load();
      if (!sameSite(req) || !fp.csrf || fp.csrf !== user.csrf) return spage(Object.assign(o, { error: 'This page was open from an earlier login. Nothing was changed. Try again.' }), 403);
      if (fp.which === 'expense') {
        if (!o.exp) return spage(Object.assign(o, { error: 'The Expense settings cannot be changed right now.' }), 409);
        const r = await gas.expense.admin({ type: 'settings', op: 'set', userId: user.id, values: { fuelRate: clip(fp.fuelRate, 12), approvalLimit: clip(fp.approvalLimit, 12) } });
        if (!r.ok) return spage(Object.assign(o, { error: r.error || 'Could not save.', expTyped: { fuelRate: clip(fp.fuelRate, 12), approvalLimit: clip(fp.approvalLimit, 12) } }), 409);
        const ch = (r.settings && r.settings.changed) || [];
        if (ch.length) console.log(new Date().toISOString(), 'expense settings', ch.join('; '), 'by', user.name);
        return go(res, '/settings?saved=' + encodeURIComponent(ch.length ? 'Expense app: ' + ch.join('; ') : 'Nothing was changed.'));
      }
      if (!o.cur) return spage(Object.assign(o, { error: 'The Sales settings cannot be changed right now.' }), 409);
      if (fp.which === 'bring') { // every setting that still comes from the price sheet is saved here with the sheet's value
        if (!o.sheetOk) return spage(Object.assign(o, { error: 'The price sheet could not be read just now. Try again in a minute.' }), 409);
        const values = as.fromSheet(o.cur), ks = Object.keys(values);
        if (!ks.length) return go(res, '/settings?saved=' + encodeURIComponent('Every Sales setting is already kept here.'));
        const r = await gas.sales.admin({ type: 'settings', op: 'set', user: await salesUser(), values });
        if (!r.ok) return spage(Object.assign(o, { error: r.error || 'Could not save.' }), 409);
        console.log(new Date().toISOString(), 'sales settings brought from the sheet', ks.join(','), 'by', user.name);
        return go(res, '/settings?saved=' + encodeURIComponent(`${ks.length} settings copied from the price sheet. All Sales settings are now kept here.`));
      }
      const c = as.changes(fp, o.cur);
      if (c.errors.length) return spage(Object.assign(o, { error: c.errors.join(' '), typed: c.typed }), 409);
      const keys = Object.keys(c.values);
      if (!keys.length) return go(res, '/settings?saved=' + encodeURIComponent('Nothing was changed.'));
      const r = await gas.sales.admin({ type: 'settings', op: 'set', user: await salesUser(), values: c.values });
      if (!r.ok) return spage(Object.assign(o, { error: r.error || 'Could not save.', typed: c.typed }), 409);
      const names = Object.fromEntries(as.FIELDS.map((x) => [x[0], x[1]]));
      console.log(new Date().toISOString(), 'sales settings', (r.changed || []).join(','), 'by', user.name);
      return go(res, '/settings?saved=' + encodeURIComponent(('Sales app: ' + (r.changed || []).map((k) => names[k] || k).join('; ')).slice(0, 380)));
    }

    if (p === '/users' || p.startsWith('/users/')) {
      if (!user.admin) return send(res, 403, 'This page is for the founders.', 'text/plain');
      const moved = gas.auth.isMaster();
      // the Change and Add pages load one small script of ours (the app preview), so they allow scripts from this server only
      const upage = (body, code) => send(res, code || 200, v.layout({ tab: q.f === 'attention' && p === '/users' ? '/users?f=attention' : '/users', title: 'Users', user, connected: true, sync: { good: null }, quiet: true, body }), undefined,
        body.includes('/users/app.js') ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } : undefined);
      if (p === '/users/app.js') return send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'users.js')), 'text/javascript; charset=utf-8');
      const back = (id, msg) => go(res, '/users' + (id ? '/edit?id=' + encodeURIComponent(id) + '&' : '?') + 'saved=' + encodeURIComponent(String(msg).slice(0, 300)));
      const access = (kind, body) => devices.access(gas, user, kind, body);
      const teamIn = (f) => clip(f.team_new, 40).trim() || clip(f.team, 40).trim();
      const teamsOf = (dir) => [...new Map(((dir && dir.people) || []).map((x) => String(x.team || '').trim()).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()].sort((a, b) => a.localeCompare(b));
      const roleFields = (f) => { const roles = {}; for (const [a] of devices.APPS) if (typeof f[a] === 'string') roles[a] = clip(f[a], 40); return roles; };
      if (req.method === 'POST') {
        const f = await form(req); // read at once, before anything slow
        if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return upage('<h1>Not saved</h1><div class="note bad">This page was open from an earlier login. Nothing was changed.</div><p><a href="/users">Back to Users</a> and try again.</p>', 403);
        const id = clip(f.id, 60);
        try {
          if (p === '/users/save') {
            const r = await access('setAccess', { id, roles: roleFields(f), active: f.active === 'yes' ? true : f.active === 'no' ? false : undefined });
            return back(id, (r.changed || []).join('; ') || 'Nothing changed');
          }
          if (p === '/users/details') {
            const r = await access('editUser', { id, name: clip(f.name, 80), mobile: clip(f.mobile, 20), designation: clip(f.designation, 60), team: teamIn(f) });
            return back(id, (r.changed || []).join('; ') || 'Nothing changed');
          }
          if (p === '/users/team-move') { // a whole team joins another: every person of the one is moved, one by one
            const from = clip(f.from, 40).trim(), to = clip(f.to, 40).trim();
            if (!from || !to || from.toLowerCase() === to.toLowerCase()) return go(res, '/users?' + new URLSearchParams({ t: from, saved: 'Not saved: choose the team to move them to.' }).toString());
            const dir0 = await access('directory');
            const who = (dir0.people || []).filter((x) => String(x.team || '').trim().toLowerCase() === from.toLowerCase());
            let n = 0; const failed = [];
            for (const x of who) { try { await access('editUser', { id: x.id, team: to }); n++; } catch (e) { failed.push(x.name + ': ' + String(e.message || e).slice(0, 60)); } }
            return go(res, '/users?' + new URLSearchParams({ t: to, saved: `${n} ${n === 1 ? 'person' : 'people'} moved from ${from} to ${to}` + (failed.length ? ` · not moved: ${failed.join('; ')}`.slice(0, 200) : '') }).toString());
          }
          if (p === '/users/team') { // from the list: only the team changes
            const r = await access('editUser', { id, team: clip(f.team, 40).trim() });
            return go(res, '/users?' + new URLSearchParams(Object.assign(clip(f.back_t, 40) ? { t: clip(f.back_t, 40) } : {}, { saved: String((r.changed || []).join('; ') || 'Nothing changed').slice(0, 300) })).toString());
          }
          if (p === '/users/pin') {
            await access('resetPin', { id, pin: clip(f.pin, 4) });
            return back(id, 'Temporary PIN given. The person logs in with it once and then chooses a new PIN');
          }
          if (p === '/users/delete') {
            // for good: the login service removes the person (only a disabled one, never oneself) and notes it in the Access Log
            if (f.sure !== 'yes') return go(res, '/users/delete?id=' + encodeURIComponent(id) + '&error=' + encodeURIComponent('Tick the box to confirm.'));
            const r = await access('deleteUser', { id });
            const gone = (r && r.deleted) || {};
            try { await devices.forget(gone.mobile); } catch (e) { console.error('forget phones failed:', e.message); }
            console.log(new Date().toISOString(), 'user deleted', id, 'by', user.name);
            return go(res, '/users?saved=' + encodeURIComponent(`${gone.name || id} is deleted (Employee ID ${id})`.slice(0, 300)));
          }
          if (p === '/users/add') {
            const r = await access('addUser', { name: clip(f.name, 80), mobile: clip(f.mobile, 20), designation: clip(f.designation, 60), team: teamIn(f), pin: clip(f.pin, 4), roles: roleFields(f) });
            return back(r.person.id, 'Added with Employee ID ' + r.person.id);
          }
        } catch (e) {
          const msg = String(e.message || e);
          if (p === '/users/add') { let dir = null; try { dir = await access('directory'); } catch (_) {} return upage(v.userAddPage({ choices: dir ? dir.choices : {}, teams: teamsOf(dir), user, apps: devices.APPS, error: msg, f }), 409); }
          if (p === '/users/team' || p === '/users/team-move') return go(res, '/users?saved=' + encodeURIComponent('Not saved: ' + msg.slice(0, 250)));
          if (p === '/users/delete') return go(res, '/users/delete?id=' + encodeURIComponent(id) + '&error=' + encodeURIComponent(msg.slice(0, 300)));
          return go(res, '/users/edit?id=' + encodeURIComponent(id) + '&error=' + encodeURIComponent(msg.slice(0, 300)));
        }
        return go(res, '/users');
      }
      let dir = null, dirError = '';
      try { dir = await access('directory'); } catch (e) { dirError = String(e.message || e); }
      if (p === '/users/new') {
        if (!dir || !moved) return go(res, '/users');
        return upage(v.userAddPage({ choices: dir.choices, teams: teamsOf(dir), user, apps: devices.APPS, f: {} }));
      }
      if (p === '/users/delete') {
        const person = dir && moved && dir.people.find((x) => x.id === clip(q.id, 60));
        if (!person) return go(res, '/users');
        return upage(v.userDeletePage({ person, user, error: clip(q.error, 300) }));
      }
      if (p === '/users/edit') {
        const person = dir && dir.people.find((x) => x.id === clip(q.id, 60));
        if (!person) return go(res, '/users');
        return upage(v.userEditPage({ person, choices: dir.choices, teams: teamsOf(dir), user, apps: devices.APPS, moved, saved: clip(q.saved, 300), error: clip(q.error, 300) }));
      }
      if (p !== '/users') return go(res, '/users');
      const t = await devices.table(gas, dir);
      t.dirError = dirError; t.saved = clip(q.saved, 300); t.moved = moved;
      t.t = clip(q.t, 40).trim(); t.csrf = user.csrf; t.s = clip(q.s, 20); t.o = q.o === 'desc' ? 'desc' : '';
      t.teams = dir ? teamsOf(dir) : [...new Set(t.people.map((x) => String(x.team || '').trim()).filter(Boolean))].sort();
      t.q = clip(q.q, 80); t.f = ['attention', 'noaccess', 'disabled', 'latest', 'pending', 'permoff', 'notopened'].includes(q.f) ? q.f : ''; t.sec = clip(q.sec, 20); t.status = (person) => devices.status(person, t);
      return upage(v.usersPage(t));
    }
    const per = ex.period(q);

    // a file (/f/…) or a visit's folder (/d/…) saved by the Sales app: quotation, site report, voice notes
    if (p.startsWith('/f/') || p.startsWith('/d/')) {
      if (!user.sales) return send(res, 403, 'These files are for founders and sales managers.', 'text/plain');
      const id = p.slice(3);
      if (!/^[-\w]{20,80}$/.test(id)) return send(res, 404, 'Not found', 'text/plain');
      if (p.startsWith('/d/')) {
        const d = gas.files.list(id);
        if (!d) return send(res, 404, 'Not found', 'text/plain');
        if (user.salesScope !== 'all') return send(res, 403, 'Folders are for the founders and the backend team. Open the quotation or report from the Site visits page.', 'text/plain; charset=utf-8');
        return send(res, 200, v.layout({ tab: '/sales/visits', title: 'Files', user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: gas.sales.isMaster(),
          body: `<h1>Files</h1><p class="sub">${v.esc(d.name.split('/').pop())}</p><div class="tw"><table><thead><tr><th>File</th><th>Saved</th></tr></thead><tbody>${d.files.map((f) => `<tr><td><a href="/f/${f.id}" target="_blank" rel="noopener">${v.esc(f.name)}</a></td><td>${v.esc(new Date((f.at || 0) + 19800000).toISOString().slice(0, 16).replace('T', ' '))}</td></tr>`).join('') || '<tr><td colspan="2" class="mut">No files.</td></tr>'}</tbody></table></div>` }));
      }
      if (!gas.files.has(id)) return send(res, 404, 'Not found', 'text/plain');
      if (user.salesScope !== 'all') { // a manager: not a franchisee's papers
        const [[fv]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('sales_visits')} WHERE franchise = 1 AND (quote_url LIKE ? OR report_url LIKE ?)`, ['%/f/' + id, '%/f/' + id]);
        if (fv.n) return send(res, 403, 'These files are for the founders.', 'text/plain');
      }
      const m = gas.files.meta(id), mime = String(m.mime || ''), ok = /^(application\/pdf|audio\/(mp4|mpeg|aac|ogg)|video\/mp4|image\/(jpeg|png|webp))$/.test(mime);
      return send(res, 200, fs.readFileSync(gas.files.at(id)), ok ? mime : 'application/octet-stream',
        { 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': `${ok ? 'inline' : 'attachment'}; filename="${String(m.name || 'file').replace(/[^-\w. ]/g, '_')}"`, 'Content-Security-Policy': "default-src 'none'; sandbox" });
    }

    // leads given to a person from the Leads page: the ticked ones, or every lead the filters show. Founders and managers.
    if (p === '/sales/leads/assign') {
      if (!user.sales || user.backend) return send(res, 403, 'Leads are assigned by founders and sales managers.', 'text/plain');
      if (req.method !== 'POST') return go(res, '/sales/leads');
      const apage = async (body, code) => send(res, code || 200, v.layout({ tab: '/sales/leads', title: 'Assign leads', body, user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true }));
      let fp;
      try { fp = new URLSearchParams(await raw(req, 400000)); } catch (_) { return apage('<h1>Too many leads ticked</h1><p><a href="/sales/leads">Back to leads</a></p>', 413); }
      const g = (k) => clip(fp.get(k) || '', 200);
      if (!sameSite(req) || !g('csrf') || g('csrf') !== user.csrf) return apage('<h1>Not assigned</h1><div class="note bad">This page was open from an earlier login. Nothing was changed.</div><p><a href="/sales/leads">Back to leads</a></p>', 403);
      const day = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
      const scope = user.admin ? (['own', 'fr'].includes(g('team')) ? g('team') : 'all') : user.salesScope;
      const lf = { from: day(g('from')), to: day(g('to')), stage: g('stage'), exec: g('exec'), source: g('source'), q: g('q'), scope };
      const backTo = '/sales/leads?' + new URLSearchParams(Object.entries({ from: lf.from, to: lf.to, team: user.admin && scope !== 'all' ? scope : '', stage: lf.stage || 'All', exec: lf.exec, source: lf.source, q: lf.q }).filter(([, x]) => x)).toString();
      const back = (msg, bad) => go(res, backTo + (backTo.endsWith('?') ? '' : '&') + (bad ? 'bad=' : 'note=') + encodeURIComponent(String(msg).slice(0, 400)));
      const to = g('to_person');
      if (!to) return back('Choose who gets the leads.', true);
      let ids = fp.getAll('id').map((x) => clip(x, 60)).filter(Boolean);
      if (g('mode') === 'all') {
        const rows = await sl.leads(lf);
        if (g('confirm') !== 'yes') {
          const me0 = await salesUser(), team0 = await gas.sales.admin({ type: 'lead', op: 'team', user: me0 });
          const person = ((team0.ok && team0.team) || []).find((x) => String(x.mobile) === to);
          if (!person) return back('Choose who gets the leads.', true);
          return apage(v.assignConfirmPage({ user, count: Math.min(rows.length, 500), total: rows.length, person, fields: Object.assign({ to_person: to, mode: 'all', confirm: 'yes', team: g('team') }, { from: lf.from, to: lf.to, stage: lf.stage, exec: lf.exec, source: lf.source, q: lf.q }), backTo }));
        }
        ids = rows.slice(0, 500).map((r) => r.lead_id);
      }
      if (!ids.length) return back('Tick at least one lead first.', true);
      const r = await gas.sales.admin({ type: 'lead', op: 'assign', user: await salesUser(), to, ids: ids.slice(0, 500) });
      push.notify('sales'); // the phones look for leads newly given to their person
      if (!r.ok) return back(r.error || 'Could not assign.', true);
      // the list shows it at once (the full copy of the leads follows a moment later)
      if (r.done) { try { await db.pool.query(`UPDATE ${db.T('sales_leads')} SET executive = ? WHERE lead_id IN (?)`, [r.to, ids.slice(0, 500)]); } catch (_) {} }
      const msg = `${r.done} lead${r.done === 1 ? '' : 's'} given to ${r.to}` + (r.same ? ` · ${r.same} already with ${r.to}` : '') + (r.failedCount ? ` · ${r.failedCount} not changed (${r.failed.join('; ')})` : '') + (ids.length > 500 ? ' · only the first 500 at a time' : '');
      return back(msg, !r.done && r.failedCount > 0);
    }

    // a founder deletes the ticked leads that are not real prospects: first a page that lists them and asks, then the removal
    if (p === '/sales/leads/delete') {
      if (!user.admin) return send(res, 403, 'Only a founder can delete a lead.', 'text/plain');
      if (req.method !== 'POST') return go(res, '/sales/leads');
      const dpage = async (body, code) => send(res, code || 200, v.layout({ tab: '/sales/leads', title: 'Delete leads', body, user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true }));
      let fp;
      try { fp = new URLSearchParams(await raw(req, 400000)); } catch (_) { return dpage('<h1>Too many leads ticked</h1><p><a href="/sales/leads">Back to leads</a></p>', 413); }
      const g = (k) => clip(fp.get(k) || '', 200);
      if (!sameSite(req) || !g('csrf') || g('csrf') !== user.csrf) return dpage('<h1>Not deleted</h1><div class="note bad">This page was open from an earlier login. Nothing was changed.</div><p><a href="/sales/leads">Back to leads</a></p>', 403);
      const day = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
      const keep = { from: day(g('from')), to: day(g('to')), team: ['own', 'fr'].includes(g('team')) ? g('team') : '', stage: g('stage'), exec: g('exec'), source: g('source'), q: g('q') };
      const backTo = '/sales/leads?' + new URLSearchParams(Object.entries(Object.assign({}, keep, { stage: keep.stage || 'All' })).filter(([, x]) => x)).toString();
      const back = (msg, bad) => go(res, backTo + (backTo.endsWith('?') ? '' : '&') + (bad ? 'bad=' : 'note=') + encodeURIComponent(String(msg).slice(0, 400)));
      const ids = [...new Set(fp.getAll('id').map((x) => clip(x, 60)).filter(Boolean))].slice(0, 500);
      if (!ids.length) return back('Tick the leads to delete first.', true);
      if (!gas.sales.isMaster()) return back('Not available right now.', true);
      const REASONS = ['Wrong or invalid number', 'Duplicate lead', 'Not interested at all', 'Outside our service area', 'Not eligible (no roof, tenant, etc.)', 'Test or trial entry', 'Other'];
      if (g('confirm') !== 'yes') {
        const [rows] = await db.pool.query(`SELECT lead_id, customer, mobile, area, stage, executive, visit_no FROM ${db.T('sales_leads')} WHERE lead_id IN (?) ORDER BY customer`, [ids]);
        if (!rows.length) return back('Those leads are not there any more.', true);
        return dpage(v.deleteLeadsPage({ user, rows, keep, backTo, REASONS }));
      }
      const reason = (REASONS.includes(g('reason')) ? g('reason') : 'Unqualified') + (g('why') ? ': ' + clip(g('why'), 80) : '');
      const r = await gas.sales.admin({ type: 'lead', op: 'delete', user: await salesUser(), ids, reason });
      if (!r.ok) return back(r.error || 'Could not delete.', true);
      const gone = (r.done || []).map((x) => x.id);
      if (gone.length) { try { await db.pool.query(`DELETE FROM ${db.T('sales_leads')} WHERE lead_id IN (?)`, [gone]); } catch (_) {} }
      console.log(new Date().toISOString(), 'leads deleted', gone.join(','), 'by', user.name);
      const kept = r.kept || [];
      return back(`${gone.length} lead${gone.length === 1 ? '' : 's'} deleted` + (gone.length && gone.length <= 3 ? ' (' + r.done.map((x) => x.name).join(', ') + ')' : '') + (kept.length ? ` · ${kept.length} not deleted: ${kept.slice(0, 3).join('; ')}` : ''), !gone.length);
    }

    // a lead entered on the web: founders, managers and the backend team
    if (p === '/sales/leads/new') {
      if (!user.sales) return send(res, 403, 'Leads are for founders, sales managers and the backend team.', 'text/plain');
      const lpage = async (body, code) => send(res, code || 200, v.layout({ tab: '/sales/leads', title: 'New lead', body, user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true }));
      if (!gas.sales.isMaster()) return lpage('<h1>New lead</h1><div class="note bad">Not available right now.</div>', 409);
      const me = await salesUser();
      const lead = (op, extra) => gas.sales.admin(Object.assign({ type: 'lead', op, user: me }, extra || {}));
      const SOURCES = ['Ad Campaign', 'Cold Calling', 'Referral', 'Walk-in'], PAYMENTS = ['Loan', 'Cash', 'Unknown'];
      let team = null;
      if (!user.backend) { const t = await lead('team'); team = t.ok ? t.team : []; }
      // (not for the backend team: what they enter is not shown back to them)
      const [today] = user.backend ? [null] : await db.pool.query(`SELECT customer, area, source, executive FROM ${db.T('sales_leads')} WHERE created_by = ? AND created >= ? ORDER BY created DESC LIMIT 8`, [user.name, ex.today() + ' 00:00:00']);
      const show = (o, code) => lpage(v.leadFormPage(Object.assign({ user, team, today, SOURCES, PAYMENTS }, o)), code);
      if (req.method !== 'POST') return show({ f: { ref: crypto.randomUUID(), finance: 'Unknown' }, saved: clip(q.saved, 100) });
      const f = await form(req);
      if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return lpage('<h1>Not saved</h1><div class="note bad">This page was open from an earlier login. Nothing was saved.</div><p><a href="/sales/leads/new">Open the form again</a></p>', 403);
      const name = clip(f.name, 100), mobile = String(f.mobile || '').replace(/\D/g, '').slice(-10), area = clip(f.area, 120);
      let error = '';
      if (name.length < 2) error = 'Enter the customer name.';
      else if (mobile.length !== 10) error = 'Enter the 10-digit mobile number.';
      else if (area.length < 2) error = 'Enter the area or village.';
      else if (!SOURCES.includes(f.source)) error = 'Choose where the lead came from.';
      else if (!me.mobile) error = 'Log out and log in once, then try again.';
      if (error) return show({ f, error }, 409);
      if (f.again !== 'yes') { const c = await lead('check', { mobile }); if (c.ok && c.found) return show({ f, dup: c.found }, 409); }
      const to = team && f.exec ? team.find((x) => String(x.mobile) === String(f.exec)) : null;
      const now = Date.now(), id = 'LD-W-' + String(f.ref || '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 24);
      const nextAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(f.next || '')) ? Date.parse(f.next + ':00+05:30') : 0;
      const history = [{ id: id + '-c', at: now, by: user.name, kind: 'created', text: 'Lead entered on the web' }];
      if (to) history.push({ id: id + '-a', at: now + 1, by: user.name, kind: 'assign', text: 'Assigned to ' + to.name });
      const r = await lead('make', { lead: { id, createdAt: now, name, mobile, area, bill: String(f.bill || '').replace(/[^\d]/g, '').slice(0, 8), source: f.source, finance: PAYMENTS.includes(f.finance) ? f.finance : 'Unknown',
        notes: clip(f.notes, 500), stage: 'New', exec: to ? to.name : '', execMobile: to ? to.mobile : '', nextAt, nextNote: nextAt ? 'Call the customer' : '', history } });
      if (!r.ok) return show({ f, error: r.error || 'Could not save the lead.' }, 409);
      push.notify('sales');
      return go(res, f.then === 'more' ? '/sales/leads/new?saved=' + encodeURIComponent(name) : user.backend ? '/sales/leads?added=' + encodeURIComponent(name) : `/sales/leads/view?id=${encodeURIComponent(id)}&m=added`);
    }

    // tax invoices: made by founders, managers and the backend team; founders see all of them and can cancel one
    if (p.startsWith('/sales/invoices')) {
      if (!user.sales) return send(res, 403, 'Tax invoices are for founders, sales managers and the backend team.', 'text/plain');
      const ipage = async (title, body, code) => send(res, code || 200, v.layout({ tab: '/sales/invoices', title, body, user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true }));
      if (!gas.sales.isMaster()) return ipage('Tax invoices', '<h1>Tax invoices</h1><div class="note bad">Not available right now.</div>', 409);
      const me = await salesUser(), mobile = me.mobile;
      const inv = (op, extra) => gas.sales.admin(Object.assign({ type: 'invoice', op, user: me }, extra || {}));
      const CO = { name: 'AVIP Business Solutions LLP', address: 'AIIMS - Naubatpur New Nahar Road, Patna - 801109, Bihar', contact: '+91 92881 76289 · support@avipsolar.in · avipsolar.in', gstin: '10ABNFA7064N1Z7' };
      const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? x : '');
      const today = ex.today(), fyStart = (today.slice(5, 7) >= '04' ? today.slice(0, 4) : String(Number(today.slice(0, 4)) - 1)) + '-04-01';
      // warranty packs: the tax invoice, warranty cards and certificates as one PDF (founders, managers, backend team)
      if (p === '/sales/invoices/signatory.png') {
        // the authorised signatory's signature for the printed invoice; only for people who can open invoices
        let img = null; try { img = fs.readFileSync(path.join(__dirname, 'fonts', 'signatory.png')); } catch (_) {}
        if (!img) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
        return send(res, 200, img, 'image/png', { 'Cache-Control': 'private, max-age=3600' });
      }
      if (p.startsWith('/sales/invoices/warranty')) {
        const W = require('./warranty');
        const wpage = async (title, body, code) => send(res, code || 200, v.layout({ tab: p.startsWith('/sales/invoices/warranty/makers') ? p : '/sales/invoices/warranty', title, body, user, sales: true, connected: true, sync: await sync.lastSync('sales'), live: true }));
        const invRows = async () => { const g = await inv('list'); return g.ok ? g.list.invoices || [] : []; };
        if (p === '/sales/invoices/warranty/makers') {
          if (!user.admin) return send(res, 403, 'Only founders can change the manufacturers.', 'text/plain');
          if (req.method === 'POST') {
            const f = await form(req).catch(() => null);
            if (!f || !sameSite(req) || f.csrf !== user.csrf) return wpage('Manufacturers', '<h1>Not saved</h1><div class="note bad">This page was open from an earlier login, or the form was too long.</div>', 403);
            const n = Math.min(60, Number(f.n) || 0), list = [];
            for (let i = 0; i < n; i++) list.push({ name: f['name_' + i], kind: f['kind_' + i], manufacturer: f['manufacturer_' + i], phone: f['phone_' + i], email: f['email_' + i], website: f['website_' + i], product: f['product_' + i], performance: f['performance_' + i] });
            await W.saveMakers(list);
            return go(res, '/sales/invoices/warranty/makers?saved=1');
          }
          return wpage('Manufacturers', v.warrantyMakersPage({ user, makers: await W.makers(), saved: !!q.saved }));
        }
        if (p === '/sales/invoices/warranty/save' && req.method === 'POST') {
          let mp;
          try { mp = await W.multipart(req, 26 * 1024 * 1024); } catch (e) { return wpage('Warranty pack', '<h1>Not saved</h1><div class="note bad">The files are too large together (25 MB at most), or the upload broke. Go back and try again.</div>', 413); }
          const f = mp.fields;
          if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return wpage('Warranty pack', '<h1>Not saved</h1><div class="note bad">This page was open from an earlier login. Nothing was changed.</div>', 403);
          let pk = f.id ? await W.get(f.id) : null;
          const rows = await invRows();
          const oldNo = clip(pk ? pk.invoiceNo : '', 40), invNo = f.invoiceNo === undefined ? oldNo : clip(f.invoiceNo, 40);
          if ([oldNo, invNo].some((n) => n && !rows.some((r) => r.number === n))) return wpage('Warranty pack', '<h1>Not saved</h1><div class="note bad">That tax invoice is not one you can open.</div>', 403);
          if (f.id && !pk) return go(res, '/sales/invoices/warranty');
          const lines = (t) => String(t || '').split(/[\n,;]+/).map((l) => l.trim()).filter(Boolean).slice(0, 400).map((l) => {
            const sn = (l.split(/[\s|]+/)[0] || '').toUpperCase().replace(/[^A-Z0-9/-]/g, '');
            const wp = (/(\d{2,4})\s*Wp/i.exec(l) || [])[1] || '', pallet = (/pallet\s*:?\s*([A-Z0-9-]+)/i.exec(l) || [])[1] || '', till = (/(\d{1,2}[-./]\d{1,2}[-./]\d{4})/.exec(l) || [])[1] || '';
            return Object.assign({ sn }, wp ? { wp } : {}, pallet ? { pallet } : {}, till ? { validTill: till.replace(/[./]/g, '-') } : {});
          }).filter((x) => x.sn.length >= 4);
          const c = (k, n) => clip(f[k], n || 120);
          const prod = (k, extra) => Object.assign({ brand: c(k + '_brand', 60), manufacturer: c(k + '_manufacturer', 140), model: c(k + '_model', 80), capacity: c(k + '_capacity', 40),
            productWarranty: c(k + '_productWarranty', 160), serials: lines(f[k + '_serials']) }, extra || {});
          const data = {
            invoiceNo: invNo, invoiceDate: pk && invNo === oldNo ? pk.invoiceDate : null, system: c('system', 200),
            customer: { name: c('cu_name'), address: c('cu_address', 300), mobile: c('cu_mobile', 15).replace(/\D/g, '').slice(-10), pin: c('cu_pin', 6).replace(/\D/g, '') },
            scheme: { appNo: c('appNo', 40), dcrNo: c('dcrNo', 40), dcrDate: c('dcrDate', 20) },
            modules: prod('modules', { wp: c('modules_wp', 6), kw: c('modules_kw', 10), tech: c('modules_tech', 30), efficiency: c('modules_efficiency', 8), performanceWarranty: c('modules_performanceWarranty', 160) }),
            inverter: prod('inverter'), battery: prod('battery'),
          };
          if (invNo && !data.invoiceDate) { const r = rows.find((x) => x.number === invNo); if (r) data.invoiceDate = r.date; }
          let error = data.customer.name ? '' : 'Enter the customer name.';
          if (!error && invNo && invNo !== oldNo) { // a tax invoice goes with one pack
            const other = await W.byInvoice(invNo);
            if (other) error = `${invNo} already has a warranty pack (${(other.customer || {}).name || 'no name'}). Edit that one, or pick another tax invoice.`;
            else if (rows.find((r) => r.number === invNo).cancelled) error = `${invNo} is cancelled. Pick another tax invoice.`;
          }
          if (error) return wpage('Warranty pack', v.warrantyPackPage({ user, pack: Object.assign({ id: pk && pk.id }, data), invoices: rows, makers: await W.makers(), files: pk ? W.SLOTS.filter((x) => W.hasFile(pk.id, x)) : [], error }), 409);
          const by = user.name;
          const id = await W.save(pk && pk.id, data, by);
          const notes = [], bad = [];
          for (const slot of W.SLOTS) if (f['remove_' + slot]) W.dropFile(id, slot);
          for (const file of mp.files) {
            if (!W.SLOTS.includes(file.name)) continue;
            if (!W.isPdf(file.data)) { bad.push(file.filename); continue; }
            W.putFile(id, file.name, file.data);
            let text = '';
            try { text = await W.pdfText(file.data); } catch (_) { notes.push(`${file.filename}: attached, but its text could not be read (a scanned copy?). Type the details.`); continue; }
            if (file.name === 'dcr') {
              const d = W.parseDcr(text);
              if (d.serials.length) {
                data.modules.serials = d.serials.map((x) => Object.assign({}, data.modules.serials.find((y) => y.sn === x.sn) || {}, x));
                notes.push(`DCR certificate: ${d.serials.length} panel serial numbers, ${d.model || 'model'} ${d.wp ? d.wp + ' Wp' : ''}${d.dcrNo ? ', certificate ' + d.dcrNo : ''}.`);
              } else notes.push('DCR certificate: attached, but no panel serial numbers were found in it. Type them.');
              Object.assign(data.scheme, { appNo: data.scheme.appNo || d.appNo, dcrNo: d.dcrNo || data.scheme.dcrNo, dcrDate: d.dcrDate || data.scheme.dcrDate });
              data.customer.pin = data.customer.pin || d.pin;
              if (!data.customer.name && d.customer) data.customer.name = d.customer;
              const m = data.modules;
              Object.assign(m, { manufacturer: d.manufacturer || m.manufacturer, model: d.model || m.model, wp: d.wp || m.wp, kw: d.kw || m.kw, tech: d.tech || m.tech, efficiency: d.efficiency || m.efficiency });
              if (!m.brand) { const mk = W.makerFor(await W.makers(), 'Solar panels', '', m.manufacturer); if (mk) m.brand = mk.name; }
            } else if (/^cert/.test(file.name)) {
              const rowsC = W.parseCert(text);
              const ms = data.modules.serials;
              let hit = 0;
              rowsC.forEach((r) => { const x = ms.find((y) => y.sn === r.sn); if (x) { hit++; Object.assign(x, { pallet: r.pallet, validTill: r.validTill }); } });
              if (!ms.length && rowsC.length) { rowsC.forEach((r) => ms.push(r)); hit = rowsC.length; }
              notes.push(rowsC.length ? `${file.filename}: warranty dates for ${hit} of ${rowsC.length} serial numbers${hit < rowsC.length ? ' (the rest are not in the panel list)' : ''}.` : `${file.filename}: attached as issued.`);
            } else if (file.name === 'invdoc' || file.name === 'batdoc') {
              const k = file.name === 'invdoc' ? 'inverter' : 'battery', sn = W.parseSerials(text);
              if (sn.length && !data[k].serials.length) { data[k].serials = sn.map((x) => ({ sn: x })); notes.push(`${file.filename}: ${sn.length} serial number${sn.length === 1 ? '' : 's'} found (${sn.slice(0, 4).join(', ')}${sn.length > 4 ? '…' : ''}). Check them.`); }
              else notes.push(sn.length ? `${file.filename}: attached; the serial numbers already typed were kept.` : `${file.filename}: attached, but no serial number was found in it. Type it.`);
            } else notes.push(`${file.filename}: attached.`);
          }
          if (bad.length) notes.push('Not a PDF, left out: ' + bad.join(', '));
          data.lastNotes = notes;
          await W.save(id, data, by);
          return go(res, '/sales/invoices/warranty/pack?id=' + id + '&saved=1');
        }
        if (p === '/sales/invoices/warranty/pack') {
          let pk = q.id ? await W.get(q.id) : q.no ? await W.byInvoice(clip(q.no, 40)) : null;
          const rows = await invRows();
          if (pk && pk.invoiceNo && !rows.some((r) => r.number === pk.invoiceNo)) return go(res, '/sales/invoices/warranty');
          if (!pk && q.no) {
            const r = rows.find((x) => x.number === clip(q.no, 40));
            if (!r) return go(res, '/sales/invoices');
            pk = { invoiceNo: r.number, invoiceDate: r.date, system: r.system, customer: { name: r.name, address: r.address, mobile: r.mobile }, scheme: { appNo: r.visitNo && /^NP-/.test(r.visitNo) ? r.visitNo : '' } };
          }
          return wpage('Warranty pack', v.warrantyPackPage({ user, pack: pk || {}, invoices: rows, makers: await W.makers(), files: pk && pk.id ? W.SLOTS.filter((x) => W.hasFile(pk.id, x)) : [], notes: q.saved && pk ? ['Saved.'].concat(pk.lastNotes || []) : [] }));
        }
        if (p === '/sales/invoices/warranty/pdf') {
          const pk = await W.get(q.id);
          if (!pk) return go(res, '/sales/invoices/warranty');
          const rows = await invRows(), row = pk.invoiceNo ? rows.find((r) => r.number === pk.invoiceNo) : null;
          if (pk.invoiceNo && !row) return go(res, '/sales/invoices/warranty');
          const pdf = await W.build(pk, row, (r) => require('./invoice-pdf').invoicePdf(r, CO, v.rupeesInWords));
          const name = ('Solar-Documents-' + String((pk.customer || {}).name || 'customer') + (pk.invoiceNo ? '-' + pk.invoiceNo : '')).replace(/[^\w-]+/g, '-').replace(/-+/g, '-');
          res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${name}.pdf"` });
          return res.end(pdf);
        }
        if (p === '/sales/invoices/warranty') {
          const rows = await invRows(), mine = new Set(rows.map((r) => r.number));
          const packs = (await W.list()).filter((r) => user.admin || !r.invoice_no || mine.has(r.invoice_no));
          return wpage('Warranty packs', v.warrantyListPage({ packs, saved: !!q.saved }));
        }
        return go(res, '/sales/invoices/warranty');
      }
      // the form's fields as the office script wants them (the same for a new invoice and an edit)
      const invData = (f) => {
        const kw = Number(f.kw) || 0, type = ['On-grid', 'Hybrid', 'Off-grid'].includes(f.type) ? f.type : 'On-grid';
        const system = f.sysfree ? clip(f.sysfree, 200) : `${kw} kW ${type} solar power system` + (clip(f.details, 120) ? ` (${clip(f.details, 120)})` : '');
        return { name: clip(f.name, 100), mobile: clip(f.mobile, 20), address: clip(f.address, 300), gstin: clip(f.gstin, 15), system, kw,
          total: String(f.total || '').replace(/[^\d.]/g, ''), date: Date.parse(f.date + 'T12:00:00+05:30'), visitNo: clip(f.visitNo, 40) };
      };
      const invCheck = (f) => {
        const kw = Number(f.kw) || 0, total = Math.round(Number(String(f.total || '').replace(/[^\d.]/g, '')) || 0);
        if (!(kw > 0 && kw <= 1000)) return 'Enter the capacity in kW.';
        if (!isDay(f.date)) return 'Choose the invoice date.';
        if (String(f.name || '').trim().length < 2) return 'Enter the customer name.';
        if (String(f.address || '').trim().length < 5) return 'Enter the address.';
        if (!(total >= 1000 && total <= 100000000)) return 'Enter the project cost in rupees, for example 1,99,000.';
        return '';
      };
      if (req.method === 'POST') {
        const f = await form(req);
        if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return ipage('Tax invoices', '<h1>Not saved</h1><div class="note bad">This page was open from an earlier login. Nothing was changed.</div><p><a href="/sales/invoices">Back to tax invoices</a></p>', 403);
        if (p === '/sales/invoices/new' || p === '/sales/invoices/edit') {
          const editing = p === '/sales/invoices/edit';
          if (editing && !user.admin) return ipage('Tax invoices', '<h1>Not saved</h1><div class="note bad">Only a founder can edit a tax invoice.</div>', 403);
          if (!mobile) return ipage('Tax invoice', v.invoiceFormPage({ user, f, today, fyStart, editing, error: 'Log out and log in once, then try again.' }), 409);
          let error = invCheck(f);
          // first a look at the invoice as it will be printed; it is made (or changed) only after "Looks right"
          if (!error && (f.step !== 'confirm' || f.back)) {
            if (f.back) return ipage('Tax invoice', v.invoiceFormPage({ user, f, today, fyStart, editing }));
            const sp = await inv('split', { total: f.total });
            if (sp && sp.ok) {
              const d = invData(f);
              return ipage('Check the invoice', v.invoiceConfirmPage({ user, f, editing, row: Object.assign({}, d, sp.split, { total: sp.total, number: editing ? clip(f.no, 40) : '(next number)',
                goodsRate: 5, serviceRate: 18, mobile: String(d.mobile).replace(/\D/g, '').slice(-10) }) }));
            }
            error = (sp && sp.error) || 'Not available right now.';
          }
          let r = null;
          if (!error) {
            r = editing ? await inv('edit', { number: clip(f.no, 40), data: invData(f) })
              : await inv('make', { data: Object.assign({ ref: clip(f.ref, 60), appVersion: 'erp-web' }, invData(f)) });
            if (!r.ok) error = r.error || 'Could not save the invoice.';
          }
          if (error) return ipage('Tax invoice', v.invoiceFormPage({ user, f, today, fyStart, editing, error }), 409);
          return go(res, '/sales/invoices?' + (editing ? 'edited=' : 'made=') + encodeURIComponent(r.invoice.number));
        }
        if (p === '/sales/invoices/cancel') {
          const r = await inv('cancel', { number: clip(f.no, 40) });
          if (!r.ok) return ipage('Tax invoices', `<h1>Not cancelled</h1><div class="note bad">${v.esc(r.error || 'Something went wrong.')}</div><p><a href="/sales/invoices">Back to tax invoices</a></p>`, 409);
          return go(res, '/sales/invoices?cancelled=' + encodeURIComponent(r.invoice.number));
        }
        return go(res, '/sales/invoices');
      }
      if (p === '/sales/invoices/new') return ipage('New tax invoice', v.invoiceFormPage({ user, f: { ref: crypto.randomUUID(), date: today }, today, fyStart }));
      const got = await inv('list');
      if (!got.ok) return ipage('Tax invoices', `<h1>Tax invoices</h1><div class="note bad">${v.esc(got.error || 'Not available right now.')}</div>`, 409);
      const rows = got.list.invoices || [];
      if (['/sales/invoices/view', '/sales/invoices/cancel', '/sales/invoices/edit', '/sales/invoices/pdf'].includes(p)) {
        const row = rows.find((x) => x.number === clip(q.no, 40));
        if (!row) return go(res, '/sales/invoices');
        if (p.endsWith('/cancel')) return user.admin && !row.cancelled ? ipage('Cancel invoice', v.invoiceCancelPage({ row, user })) : go(res, '/sales/invoices');
        if (p.endsWith('/edit')) {
          if (!user.admin || row.cancelled) return go(res, '/sales/invoices');
          const ist = new Date(Number(row.date) + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
          const fy = row.number.split('/')[1] || '', fyFrom = fy ? '20' + fy.slice(0, 2) + '-04-01' : fyStart, fyTo = fy ? '20' + fy.slice(3, 5) + '-03-31' : today;
          const m = String(row.system).match(/^([\d.]+) kW (On-grid|Hybrid|Off-grid) solar power system(?: \((.*)\))?$/);
          const f = { no: row.number, date: ist, name: row.name, address: row.address, mobile: row.mobile, gstin: row.gstin, total: String(row.total), visitNo: row.visitNo,
            kw: m ? m[1] : String(row.kw || ''), type: m ? m[2] : 'On-grid', details: m ? m[3] || '' : '', sysfree: m ? '' : row.system };
          return ipage('Edit tax invoice', v.invoiceFormPage({ user, f, today: fyTo < today ? fyTo : today, fyStart: fyFrom, editing: true }));
        }
        if (p.endsWith('/pdf')) {
          const pdf = await require('./invoice-pdf').invoicePdf(row, CO, v.rupeesInWords);
          res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Cache-Control': 'no-store',
            'Content-Disposition': `attachment; filename="Tax-Invoice-${row.number.replace(/[^\w-]+/g, '-')}.pdf"` });
          return res.end(pdf);
        }
        return send(res, 200, v.invoicePrintPage(row, CO, { canEdit: user.admin && !row.cancelled }));
      }
      if (p !== '/sales/invoices') return go(res, '/sales/invoices');
      return ipage('Tax invoices', v.invoicesPage({ rows, all: !!got.list.all, canCancel: user.admin, made: clip(q.made, 40), edited: clip(q.edited, 40), cancelled: clip(q.cancelled, 40) }));
    }

    if (p === '/sales' || p.startsWith('/sales/')) {
      if (!user.sales) return send(res, 403, 'The Sales pages are for founders and sales managers.', 'text/plain');
      const spage = async (title, body) => send(res, 200, v.layout({ tab: p, title, body, user, sales: true, connected: bridge.sales.ready(), sync: await sync.lastSync('sales'),
        live: gas.sales.isMaster(), mirror: gas.sales.isMaster() ? await gas.sales.mirrorState() : null }));
      const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? x : '');
      // whose work this person may see: founders choose (everyone / own team / franchisees); a manager only the own team; the backend team every customer
      const scope = user.admin ? (['own', 'fr'].includes(q.team) ? q.team : 'all') : user.salesScope;
      if (p === '/sales') {
        if (user.backend) return go(res, '/sales/visits');
        return spage('Sales', v.salesPage({ per, ov: await sl.overview(per, 'own'), fr: user.admin ? await sl.overview(per, 'fr') : null, STAGES: sl.STAGES, OPEN: sl.OPEN }));
      }
      if (p === '/sales/leads' || p === '/sales/leads.csv') {
        const lf = { from: isDay(q.from), to: isDay(q.to), stage: clip(q.stage, 40), exec: clip(q.exec, 120), source: clip(q.source, 80), q: clip(q.q, 80), scope };
        if (user.backend) lf.exec = user.name; // the backend team sees only the leads assigned to it, as in the app
        // the page opens on the open leads; a search, a day range or a choice of its own shows what was asked for
        if (p === '/sales/leads') lf.stage = lf.stage === 'All' ? '' : lf.stage || (lf.q || lf.from || lf.to || q.added ? '' : 'Open');
        const rows = await sl.leads(lf);
        if (p.endsWith('.csv')) return send(res, 200, v.leadsCsv(rows), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="avip-leads-${ex.today()}.csv"` });
        let assign = null, pick = ''; // founders and managers can give leads to people from this list
        const me = await salesUser(), keep = Object.assign({}, lf, { scope: '', team: user.admin && scope !== 'all' ? scope : '', stage: lf.stage || 'All', exec: user.backend ? '' : lf.exec });
        const back = '/sales/leads?' + new URLSearchParams(Object.entries(keep).filter(([, x]) => x)), sel = clip(q.id, 60) || (rows[0] && rows[0].lead_id);
        if (!user.backend && gas.sales.isMaster()) { try { const t = await gas.sales.admin({ type: 'lead', op: 'team', user: me }); if (t.ok) assign = { team: t.team, csrf: user.csrf, canDelete: user.admin }; } catch (_) {} }
        if (sel && gas.sales.isMaster()) pick = await swork.pick({ gas, me, user, id: sel, back, m: clip(q.m, 20) });
        return spage('Leads', v.leadsPage({ f: lf, rows, ch: await sl.choices(scope), STAGES: sl.STAGES, OPEN: sl.OPEN, today: ex.today(), pickTeam: user.admin, assign, note: clip(q.note, 400) || (q.added ? `${clip(q.added, 100)} is added` : ''), bad: clip(q.bad, 400),
          counts: await sl.stageCounts(lf), pick, sel, picked: !!q.id, back, backend: user.backend, nextStep: require('./sales-work-views').nextStep }));
      }
      if (p.startsWith('/sales/receipts')) {
        // founders see every receipt; a manager and the backend team those they made themselves, as in the app
        if (!user.admin && !swork.canReceipt(user)) return send(res, 403, 'Cash receipts are for founders, sales managers and the backend team.', 'text/plain');
        const mine = user.admin ? '' : String((await salesUser()).mobile || '-').replace(/\D/g, '').slice(-10) || '-';
        if (p === '/sales/receipts/view' || p === '/sales/receipts/delete') {
          const row = await sl.receipt(clip(q.no, 60));
          if (!row || (mine && row.receiver_mobile !== mine)) return go(res, '/sales/receipts');
          if (p.endsWith('/delete') && !user.admin) return send(res, 403, 'Only founders can delete a receipt.', 'text/plain');
          if (p.endsWith('/delete')) return gas.sales.isMaster() ? spage('Delete receipt', v.deleteReceiptPage({ row, user })) : send(res, 409, 'Not available while the sheet is the master.', 'text/plain');
          return send(res, 200, v.receiptPrintPage(row, { name: 'AVIP Business Solutions LLP', address: 'AIIMS - Naubatpur New Nahar Road, Patna - 801109, Bihar', contact: '+91 92881 76289 · support@avipsolar.in · avipsolar.in', gstin: '10ABNFA7064N1Z7' }));
        }
        const rf = { from: isDay(q.from), to: isDay(q.to), by: clip(q.by, 120), q: clip(q.q, 80), mine };
        const data = await sl.receipts(rf), made = q.made ? data.rows.find((r) => r.receipt_no === q.made) : null;
        if (p === '/sales/receipts.csv') return send(res, 200, v.receiptsCsv(data.rows), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="avip-cash-receipts-${ex.today()}.csv"` });
        if (p !== '/sales/receipts') return send(res, 404, 'Not found', 'text/plain');
        return spage('Cash receipts', v.receiptsPage({ f: rf, rows: data.rows, people: data.people, canDelete: user.admin && gas.sales.isMaster(), canMake: swork.canReceipt(user) && gas.sales.isMaster(), all: user.admin, made: made ? require('./sales-work-views').receiptMade(made) : '', removed: clip(q.removed, 60) }));
      }
      if (p === '/sales/visits/delete') {
        if (!user.admin) return send(res, 403, 'Only founders can remove a visit.', 'text/plain');
        if (!gas.sales.isMaster()) return send(res, 409, 'Not available while the sheet is the master.', 'text/plain');
        const [[row]] = await db.pool.query(`SELECT * FROM ${db.T('sales_visits')} WHERE visit_no = ?`, [clip(q.no, 60)]);
        if (!row) return go(res, '/sales/visits');
        const [[calls]] = await db.pool.query(`SELECT COUNT(*) n FROM ${db.T('sales_followups')} WHERE visit_no = ?`, [row.visit_no]);
        return spage('Remove visit', v.deleteVisitPage({ row, calls: Number(calls.n), user }));
      }
      if (p === '/sales/visits' || p === '/sales/visits.csv') {
        const vf = { from: isDay(q.from), to: isDay(q.to), status: clip(q.status, 40), exec: clip(q.exec, 120), q: clip(q.q, 80), kind: q.kind === 'quote' || q.kind === 'visit' ? q.kind : '', scope };
        const rows = await sl.visits(vf);
        if (p.endsWith('.csv')) return send(res, 200, v.visitsCsv(rows), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="avip-site-visits-${ex.today()}.csv"` });
        return spage('Site visits', v.visitsPage({ f: vf, rows, ch: await sl.choices(scope), today: ex.today(), admin: user.admin && gas.sales.isMaster(), removed: clip(q.removed, 60), pickTeam: user.admin }));
      }
      return send(res, 404, 'Not found', 'text/plain');
    }
    if (p === '/search') {
      const sr = require('./search'), text = clip(q.q, 80).trim(), meU = user.sales ? await salesUser() : {};
      const inv = (op) => (user.sales && gas.sales.isMaster() ? gas.sales.admin({ type: 'invoice', op, user: meU }) : Promise.resolve({ ok: false }));
      return send(res, 200, v.layout({ tab: '/search', title: 'Search', user, connected: true, sync: { good: null }, quiet: true, find: text, body: sr.page(text, await sr.find(user, text, inv)) }));
    }
    if (p === '/') {
      const meU = user.sales ? await salesUser() : {};
      const inv = (op) => (user.sales && gas.sales.isMaster() ? gas.sales.admin({ type: 'invoice', op, user: meU }) : Promise.resolve({ ok: false }));
      const d = await home.data(user, gas, inv, q.p);
      return send(res, 200, v.layout({ tab: '/', title: 'Home', user, connected: true, sync: { good: null }, quiet: true, body: v.homePage(Object.assign({ user }, d)) }));
    }
    if (!user.expense) return send(res, 403, 'The Expense pages are for founders, managers and accounts.', 'text/plain');
    const f = { member: clip(q.member, 120), status: clip(q.status, 40), category: clip(q.category, 120), paidBy: clip(q.paidBy, 40), q: clip(q.q, 80) };

    if (p === '/expense') return page('/expense', 'Expense', v.overviewPage({ per, ov: await ex.overview(per), bal: hideFounders(await ex.balances()), norm: ex.norm }));
    const approver = ['Approver', 'Admin'].includes(user.role);
    const accounts = ['Accounts', 'Admin'].includes(user.role);
    if (p === '/expense/claims') return page(p, 'Claims', v.claimsPage({ per, f, rows: await ex.claims(per, f), ch: await ex.claimChoices(), approver: approver && gas.expense.isMaster(),
      accounts: accounts && gas.expense.isMaster(), user, today: ex.today(), done: clip(q.done, 400), back: clip(q.back, 400) }));
    // several claims at once from the Claims list: an approver approves the ticked ones; accounts marks the ticked ones as paid back.
    // The office script decides each one by its own rules and says which it left and why.
    if (p === '/expense/claims/approve' || p === '/expense/claims/paid') {
      const pay = p.endsWith('/paid');
      if (req.method !== 'POST') return go(res, '/expense/claims');
      if (pay ? !accounts : !approver) return send(res, 403, pay ? 'Only accounts can mark claims as paid.' : 'Only approvers can approve claims.', 'text/plain');
      let fp;
      try { fp = new URLSearchParams(await raw(req, 200000)); } catch (_) { return send(res, 413, 'Too many claims ticked. Go back and tick fewer.', 'text/plain'); }
      const g = (k) => clip(fp.get(k) || '', 200);
      const backTo = '/expense/claims?' + new URLSearchParams(pay ? { p: 'all', status: 'Approved', paidBy: 'Self' } : { p: 'all', status: 'Pending' }).toString();
      const back = (msg, bad) => go(res, backTo + '&' + (bad ? 'back=' : 'done=') + encodeURIComponent(String(msg).slice(0, 380)));
      if (!sameSite(req) || !g('csrf') || g('csrf') !== user.csrf) return back('This page was open from an earlier login. Nothing was changed. Try again.', true);
      const ids = [...new Set(fp.getAll('id').map((x) => clip(x, 90)).filter(Boolean))].slice(0, 300);
      if (!ids.length) return back('Tick the claims first.', true);
      if (!gas.expense.isMaster()) return back('Not available right now. Use the Expense app.', true);
      const via = g('via'), ref = clip(g('ref'), 60), on = /^\d{4}-\d{2}-\d{2}$/.test(g('on')) && g('on') <= ex.today() ? g('on') : '';
      if (pay && !['Cash', 'UPI', 'Bank Transfer'].includes(via)) return back('Choose how it was paid: Cash, UPI or Bank Transfer.', true);
      const r = await gas.expense.admin({ type: 'webCall', kind: pay ? 'markPaid' : 'decide', userId: user.id,
        body: pay ? Object.assign({ claimIds: ids, via, ref }, on ? { date: on } : {}) : { claimIds: ids, approve: true } });
      if (!r.ok) return back(r.error || 'Could not save. Try again in a minute.', true);
      const o = r.result || {}, skipped = o.skipped || [];
      const left = new Set(skipped.map((x) => String(x).split(':')[0])), okIds = ids.filter((x) => !left.has(x));
      if (okIds.length) { try { await db.pool.query(pay ? `UPDATE ${db.T('exp_claims')} SET status = 'Reimbursed', reimbursed_on = ?, reimbursed_via = ?, pay_ref = ? WHERE claim_id IN (?)` : `UPDATE ${db.T('exp_claims')} SET status = 'Approved', approved_by = ? WHERE claim_id IN (?)`,
        pay ? [on || ex.today(), via, ref, okIds] : [user.name, okIds]); } catch (_) {} }
      console.log(new Date().toISOString(), pay ? 'claims paid' : 'claims approved', okIds.join(','), 'by', user.name); push.notify('expense');
      const n = Number(o.done) || 0;
      return back(`${n} claim${n === 1 ? '' : 's'} ${pay ? 'marked as paid' + (o.total ? ' · ₹' + Number(o.total).toLocaleString('en-IN') + ' by ' + via : '') : 'approved'}` + (skipped.length ? ` · ${skipped.length} left: ${skipped.slice(0, 3).join('; ')}` : ''), !n);
    }
    // advance requests: an approver approves or rejects; accounts pays an approved one (it then becomes an advance)
    if (p === '/expense/advances/decide' || p === '/expense/advances/pay') {
      const pay = p.endsWith('/pay');
      if (req.method !== 'POST') return go(res, '/expense/advances');
      if (pay ? !accounts : !approver) return send(res, 403, pay ? 'Only accounts can pay advances.' : 'Only approvers can approve advances.', 'text/plain');
      const fm = await form(req);
      const back = (msg, bad) => go(res, '/expense/advances?' + (bad ? 'back=' : 'done=') + encodeURIComponent(String(msg).slice(0, 380)));
      if (!sameSite(req) || !fm.csrf || fm.csrf !== user.csrf) return back('This page was open from an earlier login. Nothing was changed. Try again.', true);
      const id = clip(fm.id, 60), note = clip(fm.note, 200), via = clip(fm.via, 20), ref = clip(fm.ref, 60);
      if (!id) return back('Choose a request.', true);
      if (!gas.expense.isMaster()) return back('Not available right now. Use the Expense app.', true);
      let r;
      if (pay) {
        if (!['Cash', 'UPI', 'Bank Transfer'].includes(via)) return back('Choose how it was paid: Cash, UPI or Bank Transfer.', true);
        r = await gas.expense.admin({ type: 'webCall', kind: 'payAdvance', userId: user.id, body: { requestId: id, via, ref } });
        if (!r.ok) return back(r.error || 'Could not save.', true);
        console.log(new Date().toISOString(), 'advance paid', id, 'by', user.name); push.notify('expense');
        return back(r.result && r.result.duplicate ? 'That advance was already paid.' : `Advance paid by ${via}. It is now in the person's advance balance.`);
      }
      const approve = fm.action === 'approve';
      if (!approve && fm.action !== 'reject') return back('Choose Approve or Reject.', true);
      if (!approve && note.length < 3) return back('Write why the advance is rejected, then press Reject.', true);
      r = await gas.expense.admin({ type: 'webCall', kind: 'decideAdvance', userId: user.id, body: { requestIds: [id], approve, note } });
      if (!r.ok) return back(r.error || 'Could not save.', true);
      const o = r.result || {};
      if (o.done !== 1) return back('Nothing was changed: ' + ((o.skipped || []).join('; ') || 'the request could not be decided') + '.', true);
      console.log(new Date().toISOString(), 'advance', approve ? 'approved' : 'rejected', id, 'by', user.name); push.notify('expense');
      return back(approve ? 'Advance approved. Accounts can now pay it.' : 'Advance rejected.');
    }
    // an approver opens one claim and approves it, rejects it, or sends it back to the person for correction
    if (p === '/expense/claims/review') {
      if (!approver) return send(res, 403, 'Only approvers can decide claims.', 'text/plain');
      const fm = req.method === 'POST' ? await form(req) : null;
      const id = clip((fm ? fm.claim : q.claim) || '', 90);
      const [[row]] = await db.pool.query(`SELECT claim_id, date, member, team, category, description, site, district, km, amount, pay_mode, paid_by, status, approved_by, remarks, bike, via, gps_km, raw,
        CASE WHEN submitted_on IS NOT NULL THEN GREATEST(0, TIMESTAMPDIFF(DAY, submitted_on, CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))) END wait_days,
        CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw, '$."Bill Read (₹)"')), '') AS DECIMAL(12,2)) bill_read FROM ${db.T('exp_claims')} WHERE claim_id = ?`, [id]);
      if (!row) return send(res, 404, 'No such claim.', 'text/plain');
      const raw = typeof row.raw === 'string' ? JSON.parse(row.raw) : row.raw || {};
      const pics = [];
      for (const [col, which, label] of [['Bill Photo Link', '', 'Bill'], ['Start Odometer Photo', 'odoStart', 'Start odometer'], ['End Odometer Photo', 'odoEnd', 'End odometer']]) {
        gas.idsIn(raw[col]).forEach((pid, i, all) => pics.push({ label: label + (all.length > 1 ? ' ' + (i + 1) : ''), has: gas.photos.has(pid), href: '/expense/photo?' + new URLSearchParams(Object.assign({ claim: id, i: String(i) }, which ? { which } : {})).toString() }));
      }
      const listUrl = '/expense/claims?p=all&status=Pending';
      const show = async (o, code) => {
        let check = { can: false, why: 'Deciding claims on the web is not available right now. Use the Expense app.' };
        if (gas.expense.isMaster()) { const c = await gas.expense.admin({ type: 'claim', op: 'check', userId: user.id, claimId: id }); check = c.ok ? c.check : { can: false, why: c.error || 'Try again in a minute.' }; }
        return send(res, code || 200, v.layout({ tab: '/expense/claims', title: 'Review claim', user, connected: connected(), sync: await sync.lastSync('expense'), live: gas.expense.isMaster(),
          body: v.claimReviewPage(Object.assign({ user, row, raw, pics, check, listUrl }, o)) }));
      };
      if (!fm) return show({ note: '' });
      if (!sameSite(req) || !fm.csrf || fm.csrf !== user.csrf) return show({ note: '', error: 'This page was open from an earlier login. Nothing was changed. Try again.' }, 403);
      const action = ['approve', 'correct', 'reject'].includes(fm.action) ? fm.action : '', note = clip(fm.note, 300);
      if (!action) return show({ note, error: 'Choose Approve, Send for correction or Reject.' }, 409);
      if (action === 'correct' && note.length < 3) return show({ note, error: 'Write what the person has to correct, then press Send for correction.' }, 409);
      if (action === 'reject' && note.length < 3) return show({ note, error: 'Write why the claim is rejected, then press Reject.' }, 409);
      if (!gas.expense.isMaster()) return show({ note }, 409);
      const r = await gas.expense.admin({ type: 'claim', op: 'decide', userId: user.id, claimId: id, action, note });
      if (!r.ok) return show({ note, error: r.error || 'Could not save. Try again in a minute.' }, 409);
      if (!r.result || r.result.done !== 1) return show({ note, error: 'Nothing was changed: ' + (((r.result && r.result.skipped) || []).join('; ') || 'the claim could not be decided') + '.' }, 409);
      // the list is rebuilt from the live data a moment later; until then this row shows the answer already
      push.notify('expense');
      const st = action === 'approve' ? 'Approved' : action === 'correct' ? 'Correction' : 'Rejected';
      try { await db.pool.query(`UPDATE ${db.T('exp_claims')} SET status = ?, approved_by = ?${action === 'approve' ? '' : ', remarks = ?'} WHERE claim_id = ?`, action === 'approve' ? [st, user.name, id] : [st, user.name, note, id]); } catch (_) {}
      const what = `${row.member} · ₹${Number(row.amount).toLocaleString('en-IN')} · ${row.category}`;
      return go(res, listUrl + '&' + new URLSearchParams(action === 'approve' ? { done: 'Approved: ' + what } : { back: (action === 'correct' ? 'Sent back for correction: ' : 'Rejected: ') + what }).toString());
    }
    if (p === '/expense/claims.csv') {
      return send(res, 200, v.csv(await ex.claims(per, f)), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="avip-expense-claims-${ex.today()}.csv"` });
    }
    if (p === '/expense/advances') {
      const bal = hideFounders(await ex.balances()), adv = await ex.advances();
      if (limited) {
        const founders = new Set(bal.filter((r) => r.hidden).map((r) => ex.norm(r.name)));
        adv.given = adv.given.filter((a) => !founders.has(ex.norm(a.member))); adv.reqs = adv.reqs.filter((a) => !founders.has(ex.norm(a.member)));
      }
      // what this person can act on now, straight from the office rules (who may decide which request)
      let todo = null;
      if ((approver || accounts) && gas.expense.isMaster()) {
        const t = await gas.expense.admin({ type: 'webCall', kind: 'advanceRequests', userId: user.id, body: { team: true } });
        if (t.ok) todo = ((t.result && t.result.requests) || []).filter((x) => (approver && x.status === 'Pending') || (accounts && x.status === 'Approved'));
      }
      return page(p, 'Advances', v.advancesPage({ bal: bal.filter((r) => !r.hidden), adv, limited, todo, approver, accounts, user, done: clip(q.done, 400), back: clip(q.back, 400) }));
    }
    return send(res, 404, 'Not found', 'text/plain');
  } catch (e) {
    console.error(new Date().toISOString(), p, e && e.message);
    return send(res, 500, 'Server error', 'text/plain');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`AVIP Solar ERP ${VERSION} listening on 127.0.0.1:${PORT}`));

(async function boot() {
  for (let i = 0; i < 20 && !ready; i++) {
    try { await db.migrate(); ready = true; } catch (e) { console.error('database not ready:', e.message); await new Promise((r) => setTimeout(r, 5000)); }
  }
  if (!ready) return;
  try { const n = await require('./prices').repair(); if (n) console.log(new Date().toISOString(), 'price list:', n, 'lines got back their earlier ID'); } catch (e) { console.error('price repair:', e.message); }
  let busy = false;
  install.use(gas.auth);
  gas.boot();
  const pull = async () => { if (busy || gas.expense.isMaster()) return; busy = true; try { const r = await sync.pullExpense(); if (r.connected && !r.ok) console.error('expense copy failed:', r.error); } finally { busy = false; } };
  setTimeout(pull, 4000); setInterval(pull, 5 * 60000);
  let busyS = false;
  const pullS = async () => { if (busyS || gas.sales.isMaster()) return; busyS = true; try { const r = await syncSales.pullSales(); if (r.connected && !r.ok) console.error('sales copy failed:', r.error); } finally { busyS = false; } };
  setTimeout(pullS, 8000); setInterval(pullS, 5 * 60000);
})();
