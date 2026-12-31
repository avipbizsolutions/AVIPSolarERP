'use strict';
// Addresses of the working pages of Expense: own claims, asking for an advance, a person's statement, the map of a journey.
// The Expense office script (in its worker) decides who may do what and saves it, by the same rules as for a phone.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const db = require('./db');
const ex = require('./expense');
const V = require('./expense-work-views');
const { num } = require('./sales-money');
const { txt, isDay, isoDay } = require('./sales-acts');

const MINE = ['/expense/mine', '/expense/mine/new', '/expense/mine/fix', '/expense/mine/save', '/expense/mine/do', '/expense/mine/advance', '/expense/mine/photo', '/expense/mine/form.js', '/expense/statement', '/expense/statement.pdf', '/expense/statement.csv', '/expense/route', '/expense/route/leaflet.js', '/expense/route/leaflet.css', '/expense/route/app.js'];
const ROLES = ['Member', 'Approver', 'Accounts', 'Admin'];
const has = (u) => ROLES.includes(u.role), tag = () => crypto.randomBytes(2).toString('hex').toUpperCase();
/** Numbers the web gives: the time and the person as on a phone, then W and four letters, so that a phone never makes the same one. */
const claimNo = (u, now) => `CLM-${new Date(now + 19800000).toISOString().slice(2, 19).replace(/\D/g, '')}-${String(u.id || 'X').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}W${tag()}`;
const reqNo = (u, now) => claimNo(u, now).replace('CLM-', 'ARQ-');
const kind = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.slice(1, 4).toString() === 'PNG' ? 'image/png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : '');
const asset = (f) => fs.readFileSync(path.join(__dirname, 'static', f)), leaf = (f) => fs.readFileSync(path.join(path.dirname(require.resolve('leaflet/package.json')), 'dist', f));
const SCRIPTS = "default-src 'none'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const MAPS = SCRIPTS.replace('blob:', 'https://tile.openstreetmap.org');

async function handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas, push }) {
  if (!has(user)) return send(res, 403, 'You do not have a role in Expense.', 'text/plain; charset=utf-8');
  const JS = 'text/javascript; charset=utf-8', day = { 'Cache-Control': 'private, max-age=86400' }, seesAll = ['Approver', 'Accounts', 'Admin'].includes(user.role);
  if (p === '/expense/mine/form.js') return send(res, 200, asset('claim.js'), JS);
  if (p === '/expense/route/app.js') return send(res, 200, asset('route.js'), JS);
  if (p === '/expense/route/leaflet.js') return send(res, 200, leaf('leaflet.js'), JS, day);
  if (p === '/expense/route/leaflet.css') return send(res, 200, leaf('leaflet.css'), 'text/css; charset=utf-8', day);
  const tab = p.startsWith('/expense/statement') ? '/expense/statement' : p === '/expense/route' ? '/expense/claims' : '/expense/mine', today = ex.today(), now = Date.now();
  const show = (title, body, code, extra) => send(res, code || 200, v.layout({ tab, title, body, user, quiet: true, connected: true, sync: null }), 'text/html; charset=utf-8', extra);
  const stop = (t, code) => show('Expense', `<h1>Expense</h1><div class="note bad">${t}</div><p><a class="btn o" href="${tab}">Go back</a></p>`, code || 409);

  // ---- photos of one's own claims
  if (p === '/expense/mine/photo') {
    let id = '';
    for (let turn = 0; turn < 2 && !id; turn++) { // just sent: the tables of the site follow the office script about two seconds later
      if (turn) await new Promise((r) => setTimeout(r, 2500));
      const [[c]] = await db.pool.query(`SELECT emp_id, member, raw FROM ${db.T('exp_claims')} WHERE claim_id = ?`, [txt(q.claim, 90)]);
      if (c && !(c.emp_id ? String(c.emp_id) === String(user.id) : ex.norm(c.member) === ex.norm(user.name))) return send(res, 404, 'No such photo.', 'text/plain');
      const o = !c ? {} : typeof c.raw === 'string' ? JSON.parse(c.raw) : c.raw || {}; id = gas.idsIn(o[q.which === 'odoStart' ? 'Start Odometer Photo' : q.which === 'odoEnd' ? 'End Odometer Photo' : 'Bill Photo Link'])[Math.max(0, Number(q.i) || 0)];
      if (id && !gas.photos.has(id)) id = '';
    }
    if (!id) return send(res, 404, 'This photo is not on the server yet.', 'text/plain');
    const mime = String(gas.photos.meta(id).mime || 'image/jpeg'); return send(res, 200, fs.readFileSync(gas.photos.file(id)), /^image\/(jpeg|png|webp)$/.test(mime) ? mime : 'application/octet-stream', { 'Cache-Control': 'private, max-age=3600' });
  }

  // ---- a person's statement: approvers and accounts anyone's (a manager not a founder's, as with balances), everyone else their own
  if (p.startsWith('/expense/statement')) {
    const bal = await ex.balances(), key = (r) => r.id || 'n:' + ex.norm(r.name), me = bal.find((r) => String(r.id) === String(user.id)) || bal.find((r) => ex.norm(r.name) === ex.norm(user.name));
    const people = bal.filter((r) => r === me || (seesAll && !(user.role === 'Approver' && r.role === 'Admin'))).map((r) => Object.assign(r, { key: key(r) }));
    const r = q.who === 'me' || (!q.who && !seesAll) ? me : people.find((x) => x.key === q.who), per = ex.period(q);
    if (!r && (q.who || !people.length)) return stop('This person is not in your list.', 404);
    const st = r ? await require('./expense-statement').data(r, per) : null, file = r ? `AVIP-Expense-Statement-${r.name.replace(/[^A-Za-z0-9]+/g, '-')}-${per.key === 'all' ? 'all' : per.from + '-to-' + per.to}` : '';
    if (p.endsWith('.csv')) return st ? send(res, 200, require('./expense-statement').csv(st), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${file}.csv"` }) : go(res, '/expense/statement');
    if (p.endsWith('.pdf')) return st ? send(res, 200, await require('./expense-statement').pdf(st), 'application/pdf', { 'Content-Disposition': `inline; filename="${file}.pdf"` }) : go(res, '/expense/statement');
    return show('Statement', V.statementPage({ user, people: r ? people : [{ key: '', name: 'Choose a person' }].concat(people), who: r ? r.key : '', st, per, note: 'Choose a person to see their claims and advances.' }));
  }

  if (!gas.expense.isMaster()) return stop('Not available right now. Use the Expense app.');
  const work = async (op, body) => { const r = await gas.expense.admin({ type: 'work', op, userId: user.id, body: body || {} }); return r; };

  // ---- the map of a journey
  if (p === '/expense/route') {
    if (!seesAll) return stop('Only approvers and accounts can see the route.', 403);
    const [[row]] = await db.pool.query(`SELECT claim_id, member, date, km, amount FROM ${db.T('exp_claims')} WHERE claim_id = ?`, [txt(q.claim, 90)]); if (!row) return stop('No such claim.', 404);
    const r = await work('route', { claimId: row.claim_id }); if (!r.ok) return stop('The route could not be read. Try again in a minute.');
    const pts = String(r.result.route || '').split(';').map((x) => x.split(',').map(Number)).filter((x) => x.length === 2 && x.every(Number.isFinite) && Math.abs(x[0]) <= 90 && Math.abs(x[1]) <= 180), rad = Math.PI / 180;
    const far = (a, b) => { const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2; return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10; };
    return show('Journey route', V.routePage({ row, pts, r: r.result, straight: pts.length > 1 ? far(pts[0], pts[pts.length - 1]) : 0 }), 200, { 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': MAPS });
  }

  // ---- own claims
  const home = async () => { const r = await work('home'); if (!r.ok) throw new Error(r.error); return r.result; };
  const list = async (o, code) => show('My claims', V.minePage(Object.assign({ user, h: await home(), st: ['Correction', 'Pending', 'Approved', 'Reimbursed', 'Rejected'].includes(q.st) ? q.st : '', sel: txt(q.id, 60), m: q.m }, o)), code);
  const fields = (c) => ({ date: c.date, category: c.category, amount: c.amount, km: c.km > 0 ? c.km : '', odoStart: c.odoStart || '', odoEnd: c.odoEnd || '', bikeNo: c.bikeNo, description: c.description.split(' (Advance से')[0], paidBy: c.paidBy === 'Advance' ? 'Advance' : 'Self', paymentMode: c.paymentMode, billNo: c.billNo, site: c.site, district: c.district });
  const formPage = async (o, code) => {
    const h = o.h || await home(), b = h.balance;
    return show(o.old ? 'Correct claim' : 'New claim', V.claimForm(Object.assign({ user, h, no: claimNo(user, now), f: { date: today, paymentMode: h.paymentModes[0] }, today, first: isoDay(now - 30 * 86400000), left: b.advanceBalance - b.advancePending }, o)), code, { 'Content-Security-Policy': SCRIPTS });
  };
  if (req.method === 'GET') {
    if (p === '/expense/mine') return list({});
    if (p === '/expense/mine/new') return formPage({});
    if (p === '/expense/mine/advance') return show('Ask for an advance', V.advanceForm({ user, h: await home(), f: {}, no: reqNo(user, now), today }));
    if (p === '/expense/mine/fix') { const h = await home(), old = h.claims.find((c) => c.id === q.id && ['Rejected', 'Correction'].includes(c.status)); return old ? formPage({ h, old, no: old.id, f: fields(old) }) : go(res, '/expense/mine'); }
    return go(res, '/expense/mine');
  }
  if (req.method !== 'POST') return stop('This page cannot be saved.', 405);
  const LOGIN = 'This page was open from an earlier login. Nothing was sent. Open it again.';
  if (p === '/expense/mine/save') {
    let mp; try { mp = await require('./warranty').multipart(req, 32 * 1024 * 1024); } catch (_) { return stop('The photos are too large together. Add fewer or smaller photos.', 413); }
    const f = Object.fromEntries(Object.entries(mp.fields).map(([k, x]) => [k, String(x).slice(0, 1000)]));
    if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return stop(LOGIN, 403);
    const no = String(f.no || ''), h = await home(), old = f.fix ? h.claims.find((c) => c.id === no) : null;
    if (f.fix && (!old || !['Rejected', 'Correction'].includes(old.status))) return go(res, '/expense/mine?id=' + encodeURIComponent(no) + (old && old.status === 'Pending' ? '&m=again' : ''));
    const bad = (error) => formPage({ h, old, no, f, error: error + (mp.files.length ? ' Add the photos again.' : '') }, 409);
    const fuel = old && V.fuel(old.category), amount = fuel && old.bike !== 'Company' ? 1 : num(f.amount), files = mp.files.filter((x) => x.name === 'bill'), n = (x) => num(x) || 0;
    if (!/^CLM-[A-Z0-9-]{6,40}$/.test(no)) return stop('This form cannot be read. Open it again.', 400);
    if (!old && !(isDay(f.date) && f.date <= today)) return bad('Pick the date of the expense, today or earlier.');
    if (!old && (V.fuel(f.category) || !h.categories.includes(f.category))) return bad('Choose a category from the list.');
    if (amount === null || amount <= 0 || amount > 500000) return bad('Enter the amount in rupees.');
    if (files.length > 5) return bad('Add up to 5 photos.');
    if (files.some((x) => !kind(x.data))) return bad('The bill must be a photo (JPG, PNG or WebP).');
    if (files.some((x) => x.data.length > 6 * 1024 * 1024)) return bad('A photo is larger than 6 MB. Add a smaller one.');
    if (!h.paymentModes.includes(f.paymentMode)) return bad('Choose how it was paid.');
    const claim = { id: no, date: old ? old.date : f.date, category: old ? old.category : f.category, amount, description: txt(f.description, 300), paidBy: f.paidBy === 'Advance' ? 'Advance' : 'Self', paymentMode: f.paymentMode, billNo: txt(f.billNo, 40), site: txt(f.site, 100), district: txt(f.district, 80), km: fuel ? 0 : Math.max(0, Math.min(99999, n(f.km))) };
    if (old) claim.fix = true; if (fuel) Object.assign(claim, { odoStart: n(f.odoStart), odoEnd: n(f.odoEnd), bike: old.bike, bikeNo: txt(f.bikeNo, 40) });
    const r = await work('submit', { claim, photos: files.map((x) => ({ mime: kind(x.data), data: x.data.toString('base64') })) });
    if (!r.ok) return bad(r.error || 'Try again in a minute.');
    push.notify('expense'); console.log(new Date().toISOString(), 'claim', no, old ? 'sent again' : 'sent', 'by', user.name);
    const c = r.result.claim || {}, want = claim.paidBy === 'Advance';
    return go(res, `/expense/mine?id=${encodeURIComponent(no)}&m=${old ? 'again' : want && c.paidBy === 'Self' ? 'own' : want && Math.abs(c.amount - amount) >= 0.01 ? 'split' : 'sent'}`);
  }
  let f; try { f = Object.fromEntries([...new URLSearchParams(await raw(req, 50000))].map(([k, x]) => [k, x.slice(0, 1000)])); } catch (_) { return stop('This form is too large.', 413); }
  if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return stop(LOGIN, 403);
  if (p === '/expense/mine/do' && f.what === 'delete') {
    const r = await work('delete', { claimId: txt(f.id, 60) }); if (!r.ok) return list({ error: /not found/i.test(r.error) ? 'The claim is already deleted.' : r.error }, 409);
    push.notify('expense'); console.log(new Date().toISOString(), 'claim', txt(f.id, 60), 'deleted by', user.name); return go(res, '/expense/mine?m=deleted');
  }
  if (p === '/expense/mine/do' && f.what === 'advance') {
    const amount = num(f.amount), bad = async (error) => show('Ask for an advance', V.advanceForm({ user, h: await home(), f, no: /^ARQ-[0-9A-Z-]{6,36}$/.test(f.no) ? f.no : reqNo(user, now), today, error }), 409);
    if (amount === null || amount <= 0 || amount > 500000) return bad('Enter the amount in rupees.');
    if (f.neededBy && !(isDay(f.neededBy) && f.neededBy >= today)) return bad('Pick a day that is today or later.');
    const r = await work('ask', { request: { id: String(f.no || ''), amount, purpose: txt(f.purpose, 300), payVia: f.payVia, neededBy: f.neededBy || '' } }); if (!r.ok) return bad(r.error);
    push.notify('expense'); console.log(new Date().toISOString(), 'advance asked', f.no, 'by', user.name); return go(res, '/expense/mine?m=asked');
  }
  return stop('This form cannot be read. Open it again.', 400);
}
module.exports = { handle, MINE, has };
