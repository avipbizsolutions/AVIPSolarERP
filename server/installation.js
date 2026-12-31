'use strict';
// Installation on the web. The sites are kept where the phone app keeps them: in the Installation sheet, behind its office script on Google.
// This server asks that script exactly as the app does, for the person who is logged in here, so phone and web always show the same sites.
// Photos, serial numbers, the checklist and the signature are made on the phone at the site; they are only shown here.
const path = require('path'), os = require('os'), fs = require('fs');
const { photoStore } = require('./gas/runtime');
const removedList = require('./install-sites');

const S = { DRAFT: 'Draft', SUBMITTED: 'Submitted for Verification', SENT_BACK: 'Sent Back to Sales', APPROVED: 'Approved for Dispatch', DISPATCHED: 'Dispatched', BALANCE: 'Balance Pending',
  IN_PROGRESS: 'Installation In Progress', QC: 'Installation Submitted', REWORK: 'Rework', CLOSED: 'QC Approved (Closed)' };
const LABEL = { [S.SUBMITTED]: 'Awaiting verification', [S.SENT_BACK]: 'Sent back', [S.APPROVED]: 'Ready for dispatch', [S.BALANCE]: 'Balance pending', [S.IN_PROGRESS]: 'Installation in progress', [S.QC]: 'QC review', [S.CLOSED]: 'Closed' };
const label = (s) => LABEL[s] || String(s || '');
/** Sales, Verify, Dispatch, Install, QC: 0 to 4; 5 when closed. */
const step = (s) => ({ [S.SUBMITTED]: 1, [S.APPROVED]: 2, [S.DISPATCHED]: 3, [S.BALANCE]: 3, [S.IN_PROGRESS]: 3, [S.REWORK]: 3, [S.QC]: 4, [S.CLOSED]: 5 }[s] || 0);
const TILES = [['verify', 'Verify', [S.SUBMITTED]], ['dispatch', 'Dispatch', [S.APPROVED, S.BALANCE]], ['install', 'Install', [S.DISPATCHED, S.IN_PROGRESS, S.REWORK]], ['qc', 'QC', [S.QC]], ['closed', 'Closed', [S.CLOSED]]];

const txt = (v) => String(v === null || v === undefined ? '' : v).trim();
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const digits = (v) => txt(v).replace(/\D/g, '');
const idOf = (s) => txt(s['Site ID']);
const need = (m) => (txt(m['Qty Approved (Manager)']) === '' ? num(m['Qty Required (Sales)']) : num(m['Qty Approved (Manager)']));
const balance = (s) => (s.materials || []).reduce((a, m) => a + Math.max(0, num(m.Balance)), 0);
const mapUrl = (s) => { const l = txt(s['Google Map Link']); return /^https?:\/\//i.test(l) ? l : num(s.Latitude) && num(s.Longitude) ? `https://maps.google.com/?q=${num(s.Latitude)},${num(s.Longitude)}` : ''; };
/** The installation round: 1, then 2 after the first rework, and so on (counted as in the app). */
const round = (s) => { const k = (s.signoffs || []).length; return [S.QC, S.CLOSED].includes(s.Status) ? Math.max(1, k) : k + 1; };

/** What this person may do with a site now, as in the app. */
function can(role, s) {
  const st = s.Status, mgr = role === 'Manager', early = st === S.DRAFT || st === S.SENT_BACK;
  return {
    edit: (mgr && st !== S.CLOSED) || (role === 'Sales' && early), materials: (mgr && step(st) <= 2) || (role === 'Sales' && early), submit: (mgr || role === 'Sales') && early,
    verify: mgr && st === S.SUBMITTED, dispatch: (mgr || role === 'Dispatch') && (st === S.APPROVED || (step(st) === 3 && balance(s) > 0)), qc: mgr && st === S.QC,
  };
}
/** Does the site wait for this person? */
const mine = (role, s) => (role === 'Manager' ? [S.SUBMITTED, S.QC] : role === 'Sales' ? [S.DRAFT, S.SENT_BACK] : role === 'Dispatch' ? [S.APPROVED, S.BALANCE] : [S.DISPATCHED, S.BALANCE, S.IN_PROGRESS, S.REWORK]).includes(s.Status);

/** The office's material list joined with what the site already has. mode: 'sales' | 'manager' | 'dispatch' (as in the app). now = what the sheet has, null = no line yet. */
function lines(site, bom, mode) {
  const rows = new Map((site.materials || []).map((m) => [txt(m['Sr. No.']), m])), out = [];
  const add = (sr, section, item, make, unit, serial, r, start) => {
    const asked = r ? num(r['Qty Required (Sales)']) : 0, sent = r ? num(r['Qty Dispatched']) : 0;
    const qty = mode === 'dispatch' ? (sent > 0 ? sent : r ? need(r) : 0) : mode === 'manager' ? (r ? need(r) : start) : r ? asked : start;
    out.push({ sr, section, item, make, unit, serial, asked, need: r ? need(r) : 0, sent, qty, now: r ? (mode === 'dispatch' ? sent : mode === 'manager' ? need(r) : asked) : null });
  };
  for (const b of bom) { const r = rows.get(b.sr); add(b.sr, b.section, b.item, (r && txt(r['Make / Size'])) || b.make, b.unit, b.serial, r, num(b.qty)); rows.delete(b.sr); }
  for (const [sr, r] of rows) if (sr) add(sr, 'Other', txt(r.Item), txt(r['Make / Size']), txt(r.Unit), false, r, 0);
  return out;
}
/** The quantities (q_<sr>) and makes (k_<sr>) typed in a form put into the lines. */
function typed(list, f) {
  return list.map((l) => {
    const q = f['q_' + l.sr], k = f['k_' + l.sr], o = Object.assign({}, l, { was: l.make });
    if (q !== undefined) { const x = txt(q).replace(/,/g, ''); if (x !== '' && !/^\d{1,7}(\.\d{1,3})?$/.test(x)) throw new Error(`Quantity of ${l.item}: write a number.`); o.qty = num(x); }
    if (k !== undefined) o.make = plain(k, 100);
    return o;
  });
}
/** Only the lines that change are sent: the sheet is slow, and an unchanged quantity already counts as it stands. */
const changes = (list) => list.filter((l) => l.now === null ? l.qty > 0 : l.qty !== l.now || l.make !== l.was).map((l) => ({ sr: l.sr, item: l.item, make: l.make, unit: l.unit, qty: l.qty }));
/** Text for the sheet: one that starts like a formula loses that sign. */
const plain = (v, n) => txt(v).replace(/^[=+@\s]+/, '').slice(0, n || 300);
const serialsOf = (s, item) => (s.serials || []).filter((x) => txt(x['Item Type']) === item).length;
/** Panels, inverters and batteries whose serial numbers (with a label photo, made on the phone) are not complete for the quantity. */
const serialsMissing = (s, list) => list.filter((l) => l.serial && l.qty > 0 && serialsOf(s, l.item) < Math.floor(l.qty)).map((l) => ({ item: l.item, have: serialsOf(s, l.item), of: Math.floor(l.qty) }));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SYSTEMS = ['On-grid', 'Hybrid', 'Off-grid'], DISCOMS = ['NBPDCL', 'SBPDCL'];
/** The site form as the script takes it; the same checks as in the app. */
function siteFields(f, role) {
  const name = plain(f.name, 120), mobile = digits(f.mobile).slice(-10), wa = digits(f.whatsapp).slice(-10), address = plain(f.address, 300), link = txt(f.map).slice(0, 500), kw = txt(f.kw);
  if (!name) throw new Error('Enter the customer name.');
  if (mobile.length !== 10) throw new Error('Enter a 10-digit mobile number.');
  if (wa && wa.length !== 10) throw new Error('The WhatsApp number needs 10 digits, or leave it blank.');
  if (!address) throw new Error('Enter the full address.');
  if (!link) throw new Error('Set the map location: paste a Google Map link, or the latitude and longitude.');
  const m = link.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/), url = /^https?:\/\/\S+$/i.test(link);
  if (!m && !url) throw new Error('The map location is not a Google Map link or a latitude and longitude, e.g. 25.6093, 85.1376.');
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(kw) || !num(kw)) throw new Error('Enter the site size in kW, e.g. 3.');
  if (f.surveyDate && !DAY.test(f.surveyDate)) throw new Error('Choose the survey date again.');
  const o = { 'Customer Name': name, Mobile: mobile, WhatsApp: wa || mobile, Address: address, District: plain(f.district, 60), Latitude: m ? m[1] : '', Longitude: m ? m[2] : '',
    'Google Map Link': url ? link : `https://maps.google.com/?q=${m[1]},${m[2]}`, 'Site Size (kW)': kw, 'System Type': SYSTEMS.includes(f.system) ? f.system : '', 'PM Surya Ghar App No.': plain(f.app, 60),
    DISCOM: DISCOMS.includes(f.discom) ? f.discom : '', 'CA No.': plain(f.ca, 40), 'Survey By': plain(f.surveyBy, 80), 'Survey Date': txt(f.surveyDate), 'Sales Note': plain(f.note, 500) };
  if (role === 'Manager' && txt(f.sales)) o['Sales Person'] = plain(f.sales, 80);
  return o;
}

// ---- the office script
const env = () => ({ url: process.env.INSTALL_ENDPOINT, key: process.env.INSTALL_APP_KEY });
const linked = () => { const e = env(); return !!(e.url && e.key); };
async function post(kind, body, ms) {
  const e = env(); if (!linked()) throw new Error('The link to the Installation sheet is not set up.');
  let text;
  try {
    const res = await fetch(e.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', body: JSON.stringify(Object.assign({ key: e.key, kind }, body)), signal: AbortSignal.timeout(ms || 60000) });
    text = await res.text();
  } catch (_) { const x = new Error('The Installation sheet did not answer.'); x.unsure = true; throw x; }
  let d; try { d = JSON.parse(text); } catch (_) { const x = new Error('The Installation sheet did not answer properly.'); x.unsure = true; throw x; }
  if (!d.ok) throw new Error(txt(d.error).replace(/^SESSION:\s*/, '') || 'The Installation sheet refused this.');
  return d;
}
let auth = null; // the login service on this server (set at the start)
const use = (a) => { auth = a; };
/** This person's Installation role ('' = none), with a login of a few hours for the script. */
async function pass(user) { return auth ? auth.installPass(user.id) : { role: '' }; }
async function role(user) { if (!linked() || !user.id) return ''; try { return (await pass(user)).role || ''; } catch (_) { return ''; } }
async function call(user, kind, body, ms) {
  const p = await pass(user); if (!p.role) throw new Error('You do not have a role in Installation.');
  return post(kind, Object.assign({}, body, { token: p.token }), ms);
}

// ---- what was last read, kept for each person: a page shows the last copy at once and a new one is fetched behind it
const KEEP = 60000, kept = new Map();
function read(user, what, force) {
  const k = what + '|' + user.id, e = kept.get(k) || { at: 0, data: null, busy: null, error: '' };
  kept.set(k, e);
  if (kept.size > 400) for (const [x, y] of kept) if (!y.busy && Date.now() - y.at > 3600000) kept.delete(x);
  const old = Date.now() - e.at > (what === 'sites' ? KEEP : 10 * KEEP);
  if (force && e.busy && !e.forced) e.busy = null; // an answer already on its way may be older than the change just made
  if (!e.busy && (force || old)) {
    const run = call(user, what, {}, 90000).then((d) => { if (e.busy === run) { e.data = d; e.at = Date.now(); e.error = ''; } }, (x) => { if (e.busy === run) { e.error = x.message; e.at = Math.max(e.at, Date.now() - KEEP + 10000); if (/role in Installation|login/i.test(x.message)) e.data = null; } }).then(() => { if (e.busy === run) { e.busy = null; e.forced = false; } });
    e.busy = run; e.forced = !!force; e.read = e.read || 0;
  }
  return e;
}
async function get(user, what, force) {
  const e = read(user, what, force);
  while (e.busy && (force || !e.data)) await e.busy;
  if (!e.data) throw new Error(e.error || 'The Installation sheet did not answer.');
  return e;
}
const forget = () => { for (const [k, e] of kept) if (k.startsWith('sites|')) e.at = 0; };

/** { list, gone, at, error }: the sites this person sees, without the ones a founder deleted (those are in gone). */
async function sites(user, force) {
  const e = await get(user, 'sites', force), out = new Set((await removedList.removed()).map((r) => r.id)), all = e.data.sites || [];
  return { list: all.filter((s) => !out.has(idOf(s))), gone: all.filter((s) => out.has(idOf(s))), at: e.at, error: e.error };
}
/** For Home, the menu and the search: what is here within a moment, or null. */
async function soon(user, ms) {
  const e = read(user, 'sites');
  if (!e.data && e.busy) await Promise.race([e.busy, new Promise((r) => setTimeout(r, ms || 1500).unref())]);
  return e.data ? sites(user) : null;
}
const ref = async (user) => (await get(user, 'bootstrap')).data;
const find = (d, id) => d.list.find((s) => idOf(s) === id) || null;

/** The figures of the app's Home. */
function summary(list, today) {
  const n = (...st) => list.filter((s) => st.includes(s.Status)).length, month = today.slice(0, 7);
  const done = list.filter((s) => s.Status === S.CLOSED && (txt(((s.signoffs || []).slice(-1)[0] || {})['Submitted On']) || txt(s['Installation Date'])).startsWith(month)).length;
  const parts = [['To dispatch', n(S.SUBMITTED, S.APPROVED), '#9db7dd'], ['In work', n(S.DISPATCHED, S.BALANCE, S.IN_PROGRESS, S.REWORK), '#1d56a5'], ['QC pending', n(S.QC), '#f6a21b'], ['Done this month', done, '#0e6b3a']];
  return { parts, hand: parts[0][1] + parts[1][1] + parts[2][1], verify: n(S.SUBMITTED), qc: n(S.QC), back: n(S.SENT_BACK), draft: n(S.DRAFT) };
}

// ---- the actions. Each first reads the site again (a phone may have moved it on), checks it, sends it and reads the result.
async function fresh(user, id, what) {
  const s = find(await sites(user, true), id); if (!s) throw new Error('This site is not in your list any more.');
  const p = await pass(user);
  if (what && !can(p.role, s)[what]) throw new Error(`Nothing was changed: this site is now "${label(s.Status)}". Someone may have moved it on from a phone.`);
  return s;
}
const act = {
  async create(user, f) {
    const p = await pass(user); if (!['Sales', 'Manager'].includes(p.role)) throw new Error('Your role cannot add a site.');
    const site = siteFields(f, p.role), b = await ref(user);
    const r = await call(user, 'saveSite', { site, asSales: true, materials: (b.bom || []).map((x) => ({ sr: x.sr, item: x.item, make: x.make, unit: x.unit, qty: x.qty })) }, 280000);
    return { id: r.siteId, msg: 'added' };
  },
  async edit(user, f) {
    const p = await pass(user), site = siteFields(f, p.role); await fresh(user, f.id, 'edit');
    await call(user, 'saveSite', { site: Object.assign(site, { 'Site ID': f.id }) }, 120000);
    return { id: f.id, msg: 'saved' };
  },
  async materials(user, f) {
    const p = await pass(user), s = await fresh(user, f.id, 'materials'), list = changes(typed(lines(s, (await ref(user)).bom || [], p.role === 'Manager' ? 'manager' : 'sales'), f));
    if (list.length) await call(user, 'saveSite', { site: { 'Site ID': f.id }, materials: list }, 280000);
    return { id: f.id, msg: 'materials' };
  },
  async submit(user, f) {
    const s = await fresh(user, f.id, 'submit');
    if (!(s.materials || []).some((m) => need(m) > 0)) throw new Error('Fill in the material list first.');
    if (!mapUrl(s)) throw new Error('Set the Google Map location first.');
    await call(user, 'saveSite', { site: { 'Site ID': f.id }, submit: true }, 120000);
    return { id: f.id, msg: 'submitted' };
  },
  async approve(user, f) {
    if (!DAY.test(txt(f.dispatchDate))) throw new Error('Choose the dispatch date.');
    if (!DAY.test(txt(f.installDate))) throw new Error('Choose the installation date.');
    if (f.installDate < f.dispatchDate) throw new Error('The installation date is before the dispatch date.');
    const b = await ref(user); if (!(b.installers || []).includes(txt(f.team))) throw new Error('Choose the installation team.');
    const s = await fresh(user, f.id, 'verify'); if (!mapUrl(s)) throw new Error('This site has no map location. Add it first with "Edit site".');
    const list = changes(typed(lines(s, b.bom || [], 'manager'), f));
    await call(user, 'verify', Object.assign({ siteId: f.id, action: 'approve', note: plain(f.note, 500), dispatchDate: f.dispatchDate, installationDate: f.installDate, installationTeam: txt(f.team) }, list.length ? { materials: list } : {}), 280000);
    return { id: f.id, msg: 'approved' };
  },
  async back(user, f) {
    if (!plain(f.note)) throw new Error('Write a note for Sales: what should be corrected?');
    await fresh(user, f.id, 'verify');
    await call(user, 'verify', { siteId: f.id, action: 'sendBack', note: plain(f.note, 500) }, 120000);
    return { id: f.id, msg: 'back' };
  },
  async dispatch(user, f) {
    const vehicle = plain(f.vehicle, 30).toUpperCase(), driver = digits(f.driver).slice(-10);
    if (!vehicle) throw new Error('Enter the vehicle number.');
    if (driver && driver.length !== 10) throw new Error('The driver\'s mobile needs 10 digits, or leave it blank.');
    const s = await fresh(user, f.id, 'dispatch'), list = typed(lines(s, (await ref(user)).bom || [], 'dispatch'), f), miss = serialsMissing(s, list);
    if (miss.length) throw new Error('Serial numbers with label photos are still needed, and are added on the phone at the godown: ' + miss.map((x) => `${x.item} ${x.have} of ${x.of}`).join(', ') + '.');
    if (!list.some((l) => l.qty > 0)) throw new Error('No material is being sent.');
    const r = await call(user, 'dispatch', { siteId: f.id, materials: changes(list), vehicle, driver, notes: plain(f.note, 500) }, 280000);
    return { id: f.id, msg: r.balancePending ? 'balance' : 'dispatched' };
  },
  async qc(user, f) {
    const ok = f.result === 'Approved', remarks = plain(f.note, 500);
    if (!ok && !remarks) throw new Error('Write what needs fixing.');
    await fresh(user, f.id, 'qc');
    await call(user, 'qc', { siteId: f.id, result: ok ? 'Approved' : 'Rework', remarks, portalDone: ok && f.portal === 'yes' }, 120000);
    return { id: f.id, msg: ok ? 'closed' : 'rework' };
  },
  async remove(user, f) { return gone(user, f, 'delete'); },
  async restore(user, f) { return gone(user, f, 'restore'); },
};
async function gone(user, f, kind) {
  if (!user.admin) throw new Error('Only a founder can delete a site.');
  const d = await sites(user), s = (kind === 'delete' ? d.list : d.gone).find((x) => idOf(x) === f.id); if (!s) throw new Error('This site is not in the list any more.');
  await removedList.change(kind, f.id, s['Customer Name'], s.Status, user.name);
  return { id: f.id, msg: kind === 'delete' ? 'deleted' : 'restored' };
}

// The sheet can take a minute (a new site has a long material list), longer than a browser waits: the work runs on here, and the page looks in until it is done.
// A form sent twice has the same number and joins the work already running.
const jobs = new Map();
function start(user, what, f) {
  const key = user.id + '|' + f.ref; for (const [k, j] of jobs) if (Date.now() - j.at > 30 * 60000 && j.done) jobs.delete(k);
  const was = jobs.get(key); if (was && !(was.done && was.error)) return was;
  const j = { at: Date.now(), what, f, done: false, result: null, error: '' };
  j.run = act[what](user, f).then(async (r) => {
    j.result = r; forget();
    console.log(new Date().toISOString(), 'installation', what, r.id, 'by', user.name);
    if (!['remove', 'restore'].includes(what)) await sites(user, true).catch(() => {});
  }).catch((e) => { j.error = e.message + (e.unsure ? ' It may still have been saved: refresh the list and look before you try again.' : ''); forget(); }).then(() => { j.done = true; });
  jobs.set(key, j);
  return j;
}
const job = (user, ref) => jobs.get(user.id + '|' + ref) || null;

// ---- photos and PDFs of a site: in the office's Google Drive, copied here the first time someone opens one
const store = photoStore(path.join(process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data'), 'install-photos'));
const driveId = (link) => (/^https:\/\/(drive|docs)\.google\.com\//.test(txt(link)) ? (txt(link).match(/[-\w]{25,}/) || [''])[0] : '');
/** The files of a site this person sees: [{ key, id, link, name }]. */
function filesOf(s) {
  const out = [], add = (key, link, name) => { if (txt(link)) out.push({ key, id: driveId(link), link: txt(link), name }); };
  (s.photos || []).forEach((p, i) => add('p' + i, p['Drive Link'], [p['Photo Type'], p['Linked Item ID']].map(txt).filter(Boolean).join(' ')));
  (s.serials || []).forEach((p, i) => add('s' + i, p['Label Photo Link'], 'Label ' + txt(p['Serial No.'])));
  (s.signoffs || []).forEach((p, i) => { add('c' + i, p['Customer Signature Link'], 'Customer signature'); add('t' + i, p['Team Leader Signature Link'], 'Team leader signature'); add('r' + i, p['Report PDF Link'], 'Installation report'); });
  add('v', s['Site Report PDF'], 'Site visit report');
  return out;
}
const fails = new Map(), coming = new Map(); let running = 0; const queue = [];
/** The file of this id on this server, fetched from Drive when it is not here yet (two at a time). */
function file(id, ask) {
  if (store.has(id)) return Promise.resolve(id);
  if (coming.has(id)) return coming.get(id);
  if (Date.now() - (fails.get(id) || 0) < 10 * 60000) return Promise.reject(new Error('not reachable'));
  const p = new Promise((resolve, reject) => { queue.push({ id, ask, resolve, reject }); next(); }).finally(() => coming.delete(id));
  coming.set(id, p);
  return p;
}
function next() {
  if (running >= 2 || !queue.length) return;
  const { id, ask, resolve, reject } = queue.shift(); running++;
  ask('erpPhoto', { id }, 60000).then((d) => { store.save(id, Buffer.from(d.data, 'base64'), d.mime, d.name); resolve(id); }).catch((e) => { if (fails.size > 2000) fails.clear(); fails.set(id, Date.now()); console.error('installation file:', String(e.message).slice(0, 120)); reject(e); }).finally(() => { running--; next(); });
}
const bytes = (id) => ({ mime: String(store.meta(id).mime || ''), data: fs.readFileSync(store.file(id)) });

module.exports = { S, TILES, SYSTEMS, DISCOMS, label, step, can, mine, lines, typed, changes, serialsMissing, serialsOf, siteFields, need, balance, mapUrl, round, idOf, summary, use, linked, role, sites, soon, ref, find, start, job, act, filesOf, file, bytes, forget, _kept: kept };
