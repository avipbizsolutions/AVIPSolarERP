'use strict';
// B2B outreach: the solar vendors the team calls and writes to. Founders say on the web who has which vendor and how much a day;
// the app gives each salesperson a daily list, records the calls from the phone's call history and asks for the result.
const { pool, T, setting } = require('./db');

const DAY = 86400000, IST = 330 * 60000;
const clean = (x, n) => String(x === null || x === undefined ? '' : x).replace(/[\u0000-\u001f\s]+/g, ' ').trim().slice(0, n || 160);
const ten = (x) => { const d = String(x === null || x === undefined ? '' : x).replace(/\D/g, '').slice(-10); return /^[6-9]\d{9}$/.test(d) ? d : ''; };
const dayOf = (ms) => new Date(ms + IST).toISOString().slice(0, 10), startOf = (d) => Date.parse(d + 'T00:00:00Z') - IST, addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const isDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !isNaN(Date.parse(x + 'T00:00:00Z')) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
const whole = (x, max) => { const n = Math.round(Number(x)); return isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };

// what came out of a talk: [key, status it gives, what the app shows]
const RESULTS = [['int', 'Interested'], ['rate', 'Rate asked'], ['order', 'Order expected'], ['later', 'Call later'], ['noans', 'Not answered'], ['no', 'Not interested'], ['wrong', 'Wrong number']];
const STATUS = ['New', 'Called', 'Message sent'].concat(RESULTS.map((r) => r[1])), HOT = ['Interested', 'Rate asked', 'Order expected'], SHUT = ['Not interested', 'Wrong number'];
const SELLERS = ['Sales Manager', 'Sales Executive'], DEFAULTS = { calls: 30, wa: 20, fresh: 10 };
const DISTRICTS = ['Araria', 'Arwal', 'Aurangabad', 'Banka', 'Begusarai', 'Bhagalpur', 'Bhojpur', 'Buxar', 'Darbhanga', 'East Champaran', 'Gaya', 'Gopalganj', 'Jamui', 'Jehanabad', 'Kaimur', 'Katihar', 'Khagaria', 'Kishanganj', 'Lakhisarai', 'Madhepura', 'Madhubani', 'Munger', 'Muzaffarpur', 'Nalanda', 'Nawada', 'Patna', 'Purnia', 'Rohtas', 'Saharsa', 'Samastipur', 'Saran', 'Sheikhpura', 'Sheohar', 'Sitamarhi', 'Siwan', 'Supaul', 'Vaishali', 'West Champaran'];
const OTHER = { 'kaimur bhabua': 'Kaimur', 'purbi champaran': 'East Champaran', 'kaimur (bhabua)': 'Kaimur', bhabua: 'Kaimur', purnea: 'Purnia', 'purba champaran': 'East Champaran', 'paschim champaran': 'West Champaran', 'pashchim champaran': 'West Champaran', motihari: 'East Champaran', bettiah: 'West Champaran', arrah: 'Bhojpur', chapra: 'Saran', hajipur: 'Vaishali', sasaram: 'Rohtas', gayaji: 'Gaya' };
const district = (x) => { const t = clean(x, 60), l = t.toLowerCase(); return DISTRICTS.find((d) => d.toLowerCase() === l) || OTHER[l] || t; };

// ---- the team, its targets and the working days
const workDays = async () => String((await setting('outreach_days')) || '1,2,3,4,5,6').split(',').filter((x) => /^[0-6]$/.test(x)).map(Number);
const autoOn = async () => (await setting('outreach_auto')) !== '0';
async function team(all) {
  const [rows] = await pool.query(`SELECT t.*, (SELECT COUNT(*) FROM ${T('outreach_vendors')} v WHERE v.owner = t.mobile) vendors FROM ${T('outreach_team')} t ${all ? '' : 'WHERE t.active = 1'} ORDER BY t.name`);
  return rows.map((r) => Object.assign(r, { districts: r.districts ? r.districts.split('|') : [], vendors: Number(r.vendors) }));
}
async function member(mobile) { return (await team()).find((t) => t.mobile === mobile) || null; }
async function addMember(p) {
  const mobile = ten(p.mobile); if (!mobile) throw new Error('This person has no mobile number in Users.');
  await pool.query(`INSERT INTO ${T('outreach_team')} (mobile, name, calls, wa, fresh, districts, active, since) VALUES (?,?,?,?,?,'',1,?) ON DUPLICATE KEY UPDATE name = VALUES(name), active = 1, since = VALUES(since)`, [mobile, clean(p.name, 120), DEFAULTS.calls, DEFAULTS.wa, DEFAULTS.fresh, dayOf(Date.now())]);
}
/** Takes a person off the team. Their vendors wait under "Not assigned"; what they did stays in the report. */
async function dropMember(mobile) {
  const [r] = await pool.query(`UPDATE ${T('outreach_vendors')} SET owner = '', owner_at = ? WHERE owner = ?`, [Date.now(), mobile]);
  await pool.query(`UPDATE ${T('outreach_team')} SET active = 0, districts = '' WHERE mobile = ?`, [mobile]); return r.affectedRows;
}
/** Targets and districts of the whole team. rows: [{ mobile, calls, wa, fresh, districts }]. One district belongs to one person. */
async function saveTeam(rows, days, auto) {
  const had = await team(), seen = new Map();
  for (const r of rows) { const t = had.find((x) => x.mobile === r.mobile); if (!t) throw new Error('The team has changed. Open the page again.');
    for (const d of r.districts) { if (!DISTRICTS.includes(d)) throw new Error(`"${d}" is not a district of Bihar.`); if (seen.has(d)) throw new Error(`${d} is given to both ${seen.get(d)} and ${t.name}. Keep it with one person.`); seen.set(d, t.name); } }
  for (const r of rows) await pool.query(`UPDATE ${T('outreach_team')} SET calls = ?, wa = ?, fresh = ?, districts = ? WHERE mobile = ?`, [whole(r.calls, 500), whole(r.wa, 500), whole(r.fresh, 200), r.districts.join('|'), r.mobile]);
  await setting('outreach_days', days.join(',') || '-'); await setting('outreach_auto', auto ? '1' : '0');
}

// ---- who has which vendor
const LATE = `(v.next_on <> '' AND v.next_on < ?)`;
/** The filters of the Vendors page as SQL. f: { district, inst, status, owner, q } */
function where(f) {
  const w = ['1=1'], a = [];
  if (f.district) { w.push('v.district = ?'); a.push(f.district === '-' ? '' : f.district); }
  const span = { 0: [0, 0], '1-25': [1, 25], '26-100': [26, 100], '100+': [101, 1e9] }[f.inst]; if (span) { w.push('v.installs BETWEEN ? AND ?'); a.push(...span); }
  if (f.status === 'Late') { w.push(LATE); a.push(dayOf(Date.now())); } else if (STATUS.includes(f.status)) { w.push('v.status = ?'); a.push(f.status); }
  if (f.owner) { w.push('v.owner = ?'); a.push(f.owner === '-' ? '' : f.owner); }
  if (f.q) { const q = '%' + f.q.replace(/[\\%_]/g, '\\$&') + '%'; w.push('(v.name LIKE ? OR v.contact LIKE ? OR v.mobile LIKE ?)'); a.push(q, q, q); }
  return [w.join(' AND '), a];
}
async function vendors(f, page, size) {
  const [w, a] = where(f), [[n]] = await pool.query(`SELECT COUNT(*) n FROM ${T('outreach_vendors')} v WHERE ${w}`, a);
  const [rows] = await pool.query(`SELECT v.* FROM ${T('outreach_vendors')} v WHERE ${w} ORDER BY v.installs DESC, v.name, v.id LIMIT ? OFFSET ?`, a.concat([size, (page - 1) * size]));
  return { rows, total: Number(n.n) };
}
/** Gives vendors to a person ('' = nobody): the ticked ones (ids), or all that fit the filters. */
async function assign(o, to) {
  if (to && !(await member(to))) throw new Error('This person is not on the outreach team.');
  if (o.ids && !o.ids.length) throw new Error('Tick at least one vendor.');
  const [w, a] = o.ids ? ['v.id IN (?)', [o.ids]] : where(o.filter);
  const [r] = await pool.query(`UPDATE ${T('outreach_vendors')} v SET v.owner = ?, v.owner_at = ? WHERE ${w} AND v.owner <> ?`, [to, Date.now(), ...a, to]);
  return r.affectedRows;
}
/** Shares every vendor nobody has equally over the team, district by district so each person gets a mix of large and small. */
async function divide() {
  const people = await team(); if (!people.length) throw new Error('Add team members first.');
  const [rows] = await pool.query(`SELECT id FROM ${T('outreach_vendors')} WHERE owner = '' AND status NOT IN (?) ORDER BY district, installs DESC, id`, [SHUT]); if (!rows.length) throw new Error('Every vendor is already with someone.');
  const lists = people.map((p) => ({ p, n: p.vendors, ids: [] }));
  for (const r of rows) { const l = lists.reduce((x, y) => (y.n < x.n ? y : x)); l.ids.push(r.id); l.n++; }
  for (const l of lists) if (l.ids.length) await pool.query(`UPDATE ${T('outreach_vendors')} SET owner = ?, owner_at = ? WHERE id IN (?)`, [l.p.mobile, Date.now(), l.ids]);
  return lists.map((l) => ({ name: l.p.name, got: l.ids.length, has: l.n }));
}

// ---- bringing vendors in
/** Rows of a pasted sheet (tabs) or a CSV file. */
function table(text) {
  const s = String(text).replace(/^\ufeff/, ''), sep = s.slice(0, s.indexOf('\n') < 0 ? s.length : s.indexOf('\n')).includes('\t') ? '\t' : ',', rows = []; let row = [], c = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const x = s[i];
    if (q) { if (x === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && c === '') q = true;
    else if (x === sep) { row.push(c); c = ''; } else if (x === '\n') { row.push(c); rows.push(row); row = []; c = ''; } else if (x !== '\r') c += x;
  }
  if (c !== '' || row.length) { row.push(c); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
/** Vendors from the Bihar vendor sheet: columns found by their headings. */
function fromSheet(text) {
  const rows = table(text), h = (rows[0] || []).map((x) => x.trim().toLowerCase()), at = (...names) => h.findIndex((x) => names.includes(x));
  const c = { name: at('vendor name', 'name', 'party'), contact: at('contact person', 'contact'), mobile: at('mobile', 'phone', 'mobile no'), email: at('email'), installs: at('bihar installations', 'installations'), district: at('district', 'main district'), status: at('status'), joined: at('joined / not joined', 'joined') };
  if (c.name < 0 || c.mobile < 0) throw new Error('The first row must hold the headings, with at least "Vendor Name" and "Mobile".');
  const v = (r, i, n) => (i < 0 ? '' : clean(r[i], n));
  return rows.slice(1).map((r) => { const st = v(r, c.status, 60); return { name: v(r, c.name), contact: v(r, c.contact, 120), mobile: ten(v(r, c.mobile, 30)), email: v(r, c.email, 120).toLowerCase(), installs: c.installs < 0 || v(r, c.installs) === '' ? null : whole(v(r, c.installs).replace(/,/g, ''), 1e7),
    district: district(v(r, c.district, 60)), joined: /^(yes|joined)$/i.test(v(r, c.joined, 20)) ? 1 : 0, said: st, shut: /do not contact|declined/i.test(st) }; }).filter((x) => x.name || x.mobile);
}
/** Adds new vendors and brings known ones up to date. Who has a vendor, its status and its history never change here. */
async function bringIn(list, source) {
  const [had] = await pool.query(`SELECT id, mobile, email FROM ${T('outreach_vendors')}`), byMobile = new Map(had.map((r) => [r.mobile, r])), mails = new Map();
  for (const r of had) if (r.email) mails.set(r.email, mails.has(r.email) ? null : r);
  const keep = (await autoOn()) ? new Map((await team()).flatMap((t) => t.districts.map((d) => [d, t.mobile]))) : new Map(), out = { added: 0, updated: 0, skipped: 0, given: 0 }, now = Date.now(), seen = new Set(), fresh = [];
  for (const x of list) {
    if (!x.mobile || !x.name || seen.has(x.mobile)) { out.skipped++; continue; } seen.add(x.mobile);
    const old = byMobile.get(x.mobile) || (x.email && mails.get(x.email)) || null; // the portal's phone numbers change; the email then finds the vendor
    if (old && !(old.mobile !== x.mobile && byMobile.has(x.mobile))) {
      await pool.query(`UPDATE ${T('outreach_vendors')} SET name = ?, contact = IF(? = '', contact, ?), mobile = ?, email = IF(? = '', email, ?), installs = COALESCE(?, installs), district = IF(? = '', district, ?), joined = GREATEST(joined, ?) WHERE id = ?`, [x.name, x.contact || '', x.contact || '', x.mobile, x.email || '', x.email || '', x.installs === undefined ? null : x.installs, x.district || '', x.district || '', x.joined || 0, old.id]); byMobile.set(x.mobile, old); out.updated++; continue;
    }
    const owner = x.shut ? '' : keep.get(x.district) || ''; if (owner) out.given++;
    const row = [x.name, x.contact || '', x.mobile, x.email || '', x.district || '', x.installs === undefined ? null : x.installs, x.joined || 0, source, x.shut ? 'Not interested' : 'New', x.said && !/^(not contacted|invited)$/i.test(x.said) ? 'Vendor sheet: ' + x.said : '', owner, owner ? now : 0, now]; fresh.push(row); byMobile.set(x.mobile, { id: 0, mobile: x.mobile }); out.added++;
  }
  for (let i = 0; i < fresh.length; i += 200) await pool.query(`INSERT INTO ${T('outreach_vendors')} (name, contact, mobile, email, district, installs, joined, source, status, note, owner, owner_at, added_at) VALUES ?`, [fresh.slice(i, i + 200)]);
  return out;
}
/** The B2B customers in Parties (with a GSTIN and a mobile). */
async function bringParties() {
  const [rows] = await pool.query(`SELECT name, mobile, email, place FROM ${T('acc_parties')} WHERE gstin IS NOT NULL AND gstin <> '' AND kind <> 'Supplier' AND app_hide = 0`);
  return bringIn(rows.map((r) => { const d = district(r.place); return { name: clean(r.name), mobile: ten(r.mobile), email: clean(r.email, 120).toLowerCase(), district: DISTRICTS.includes(d) ? d : '' }; }), 'Parties');
}

// ---- what the app asks and sends
const need = (u) => { if (u.circle !== 'Founder' && !SELLERS.includes(u.circle)) throw new Error('NOACCESS: Your role (' + u.circle + ') does not include outreach.'); };
async function mine(u, id) {
  const [[v]] = await pool.query(`SELECT * FROM ${T('outreach_vendors')} WHERE id = ?`, [Number(id) || 0]);
  if (!v || (v.owner !== u.mobile && u.circle !== 'Founder')) throw new Error('This vendor is not in your list any more. Refresh the list.');
  return v;
}
const brief = (v) => ({ id: v.id, name: v.name, contact: v.contact, mobile: v.mobile, district: v.district, installs: v.installs, joined: !!v.joined, status: v.status, next: v.next_on, last: Number(v.last_at) || 0, note: v.note, wait: Number(v.call_at) > Number(v.result_at) && !SHUT.includes(v.status) });
const DONE = `SUM(kind='call' AND dir='out') calls, SUM(kind='call' AND dur>0) answered, SUM(IF(kind='call', dur, 0)) talk, SUM(kind='wa') wa`;
const sums = (r) => ({ calls: Number(r.calls) || 0, answered: Number(r.answered) || 0, talk: Number(r.talk) || 0, wa: Number(r.wa) || 0 });
/** Everything the daily list needs; the phone sorts it into follow-ups, new vendors and interested ones. */
async function dayFor(u) {
  need(u); const now = Date.now(), today = dayOf(now), t = await member(u.mobile), works = (await workDays()).includes(weekday(today));
  const [rows] = t ? await pool.query(`SELECT * FROM ${T('outreach_vendors')} WHERE owner = ? ORDER BY installs DESC, name`, [u.mobile]) : [[]];
  const [[d]] = await pool.query(`SELECT ${DONE} FROM ${T('outreach_log')} WHERE mobile = ? AND at_ms >= ?`, [u.mobile, startOf(today)]);
  const [[f]] = await pool.query(`SELECT COUNT(*) n FROM (SELECT vendor_id, MIN(at_ms) a FROM ${T('outreach_log')} WHERE mobile = ? AND kind IN ('call','wa') GROUP BY vendor_id) x WHERE a >= ?`, [u.mobile, startOf(today)]);
  return { ok: true, today, member: !!t, works, target: t && works ? { calls: t.calls, wa: t.wa, fresh: t.fresh } : { calls: 0, wa: 0, fresh: t ? t.fresh : 0 }, done: Object.assign(sums(d), { fresh: Number(f.n) }), vendors: rows.map(brief), templates: await templates(u) };
}
/** Ready WhatsApp messages. {name} is filled on the phone. */
async function templates(u) {
  let stock = ''; try { const d = await require('./b2b').products({ name: '', mobile: '', circle: 'Founder' }), on = d.items.filter((i) => i.qty > 0), cats = [...new Set(on.map((i) => i.category))]; stock = cats.slice(0, 8).map((c) => { const l = on.filter((i) => i.category === c); return `*${c}*\n` + l.slice(0, 6).map((i) => '• ' + i.label).join('\n') + (l.length > 6 ? `\n• और ${l.length - 6} products` : ''); }).join('\n\n'); } catch (e) { console.error('Outreach stock message:', e.message); }
  const me = `\n\n${u.name}\nAVIP Business Solutions LLP\n99394 76289 / 99394 00735`, link = 'https://erp.avipsolar.in/price-list.pdf';
  return [{ key: 'intro', label: 'परिचय', text: `नमस्ते {name} जी,\n\nमैं ${u.name}, AVIP Business Solutions से। हम Bihar के solar vendors को panel, inverter, structure, cable और पूरी kit wholesale rate पर देते हैं। माल Patna godown से मिलता है।\n\nहमारी B2B price list: ${link}\n\nआपको अभी किस सामान की ज़रूरत है?${me}` },
    { key: 'price', label: 'Price list', text: `नमस्ते {name} जी,\n\nआज की B2B price list यहाँ देखें: ${link}\n\nQuantity बता दें, quotation तुरंत मिल जाएगा।${me}` }]
    .concat(stock ? [{ key: 'stock', label: 'आज का stock', text: `नमस्ते {name} जी,\n\nआज Patna godown में उपलब्ध:\n\n${stock}\n\nRate: ${link}${me}` }] : []);
}
async function vendorFor(u, d) {
  need(u); const v = await mine(u, d.id), [log] = await pool.query(`SELECT l.*, t.name who FROM ${T('outreach_log')} l LEFT JOIN ${T('outreach_team')} t ON t.mobile = l.mobile WHERE l.vendor_id = ? ORDER BY l.at_ms DESC, l.id DESC LIMIT 60`, [v.id]);
  const o = v.owner ? (await team(true)).find((t) => t.mobile === v.owner) : null;
  return { ok: true, vendor: Object.assign(brief(v), { email: v.email, owner: o ? o.name : '' }), history: log.map((l) => ({ kind: l.kind, at: Number(l.at_ms), by: l.who || l.by_name, dir: l.dir, dur: l.dur, result: l.result, note: l.note, next: l.next_on })) };
}
const ref = (x) => { const r = clean(x, 60); if (!/^[\w|.-]{6,60}$/.test(r)) throw new Error('This could not be read. Open the page again.'); return r; };
const put = (l) => pool.query(`INSERT IGNORE INTO ${T('outreach_log')} (ref, vendor_id, mobile, by_name, at_ms, kind, dir, dur, result, note, next_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [l.ref, l.v, l.u.mobile, l.u.name, l.at, l.kind, l.dir || '', l.dur || 0, l.result || '', l.note || '', l.next || '']).then(([r]) => r.affectedRows > 0);
const moment = (x) => { const n = Number(x) || 0, now = Date.now(); return n > now - 15 * DAY && n < now + 600000 ? Math.min(n, now) : now; }; // a phone may send late, never for a future day
/** Calls from the phone's call history. Each call counts once, however often it is sent. */
async function calls(u, d) {
  need(u); const list = (Array.isArray(d.calls) ? d.calls : []).slice(0, 500), nums = [...new Set(list.map((c) => ten(c && c.mobile)).filter(Boolean))]; if (!nums.length || u.circle === 'Founder') return { ok: true, saved: 0 };
  const [vs] = await pool.query(`SELECT id, mobile FROM ${T('outreach_vendors')} WHERE mobile IN (?) AND (owner = ? OR id IN (SELECT vendor_id FROM ${T('outreach_log')} WHERE mobile = ?))`, [nums, u.mobile, u.mobile]), by = new Map(vs.map((v) => [v.mobile, v.id])); let saved = 0;
  for (const c of list) {
    const v = by.get(ten(c && c.mobile)), at = Math.round(Number(c && c.at) || 0), dir = ['out', 'in', 'missed', 'rejected'].includes(c && c.dir) ? c.dir : ''; if (!v || !dir || at > Date.now() + 600000 || at < Date.now() - 15 * DAY) continue;
    const dur = whole(c.dur, 86400); if (!(await put({ ref: `c${u.mobile}|${at}`, v, u, at, kind: 'call', dir, dur }))) continue; saved++;
    // a call typed by hand a moment ago is this call: it must not count twice
    await pool.query(`DELETE FROM ${T('outreach_log')} WHERE vendor_id = ? AND mobile = ? AND kind = 'call' AND ref LIKE 'h%' AND at_ms BETWEEN ? AND ?`, [v, u.mobile, at, at + dur * 1000 + 1800000]);
    if (dir === 'out' || dur > 0) await pool.query(`UPDATE ${T('outreach_vendors')} SET last_at = GREATEST(last_at, ?), call_at = GREATEST(call_at, ?), status = IF(status = 'New' OR status = 'Message sent', 'Called', status) WHERE id = ?`, [at, at, v]);
  }
  return { ok: true, saved };
}
/** The result of a talk, with the next date. One request saves once, however often it is sent. */
async function result(u, d) {
  need(u); const v = await mine(u, d.id), r = RESULTS.find((x) => x[0] === d.result), note = clean(d.note, 300), next = clean(d.next, 10), today = dayOf(Date.now()), key = ref(d.ref); if (!r) throw new Error('Choose what happened.');
  if (next && (!isDay(next) || next < today)) throw new Error('Choose a date from today on.'); if (next > addDays(today, 370)) throw new Error('This date is too far away.');
  const shut = SHUT.includes(r[1]), day = shut ? '' : next, at = moment(d.at);
  if (!(await put({ ref: 'r' + key, v: v.id, u, at, kind: 'result', result: r[1], note, next: day }))) return { ok: true, again: true };
  // no call in the phone's history (permission refused, or another phone used): the salesperson's word counts as the call
  const [[c]] = await pool.query(`SELECT COUNT(*) n FROM ${T('outreach_log')} WHERE vendor_id = ? AND mobile = ? AND kind = 'call' AND at_ms > ?`, [v.id, u.mobile, at - 2 * 3600000]);
  if (!Number(c.n) && d.hand) await put({ ref: 'h' + key, v: v.id, u, at, kind: 'call', dir: 'out', dur: 0 });
  await pool.query(`UPDATE ${T('outreach_vendors')} SET status = ?, next_on = ?, note = IF(? = '', note, ?), last_at = GREATEST(last_at, ?), result_at = GREATEST(result_at, ?, call_at) WHERE id = ?`, [r[1], day, note, note, at, at, v.id]);
  return { ok: true };
}
/** A WhatsApp message the salesperson says was sent (the app can only open the chat). */
async function whatsapp(u, d) {
  need(u); const v = await mine(u, d.id), at = moment(d.at), t = clean(d.template, 40);
  if (!(await put({ ref: 'w' + ref(d.ref), v: v.id, u, at, kind: 'wa', note: t }))) return { ok: true, again: true };
  // a vendor who only got a message comes back for a call two days later
  await pool.query(`UPDATE ${T('outreach_vendors')} SET last_at = GREATEST(last_at, ?), next_on = IF(status = 'New', ?, next_on), status = IF(status = 'New', 'Message sent', status) WHERE id = ?`, [at, addDays(dayOf(at), 2), v.id]);
  return { ok: true };
}

// ---- the founders' report
const PERIODS = { today: 'Today', yesterday: 'Yesterday', week: '7 days', month: 'Month' };
function span(period) { const t = dayOf(Date.now()); return period === 'yesterday' ? [addDays(t, -1), addDays(t, -1)] : period === 'week' ? [addDays(t, -6), t] : period === 'month' ? [t.slice(0, 8) + '01', t] : [t, t]; }
async function report(period) {
  const orders = await appOrders();
  const [from, to] = span(period), a = startOf(from), b = startOf(addDays(to, 1)), today = dayOf(Date.now()), days = await workDays(), everyone = await team(true);
  const [did] = await pool.query(`SELECT mobile, MAX(by_name) name, ${DONE} FROM ${T('outreach_log')} WHERE at_ms >= ? AND at_ms < ? GROUP BY mobile`, [a, b]);
  const [hot] = await pool.query(`SELECT mobile, COUNT(DISTINCT vendor_id) n FROM ${T('outreach_log')} WHERE at_ms >= ? AND at_ms < ? AND kind = 'result' AND result IN (?) GROUP BY mobile`, [a, b, HOT]);
  const [late] = await pool.query(`SELECT v.id, v.name, v.district, v.mobile, v.owner, v.status, v.note, v.next_on FROM ${T('outreach_vendors')} v WHERE ${LATE} AND v.owner <> '' ORDER BY v.next_on, v.name`, [today]);
  const money = async (x, y) => { // quotations and orders of the vendors, by their mobile
    const [q] = await pool.query(`SELECT d.kind, v.id vendor, v.owner, d.number FROM ${T('acc_docs')} d JOIN ${T('acc_parties')} p ON p.id = d.party_id JOIN ${T('outreach_vendors')} v ON v.mobile = p.mobile WHERE d.date BETWEEN ? AND ? AND d.kind IN ('quote','invoice') AND d.status <> 'Cancelled'`, [x, y]);
    const more = orders.filter((o) => o.day >= x && o.day <= y && ten(o.mobile)); if (!more.length) return q;
    const [vs] = await pool.query(`SELECT id, owner, mobile FROM ${T('outreach_vendors')} WHERE mobile IN (?)`, [more.map((o) => ten(o.mobile))]), has = new Map(vs.map((v) => [v.mobile, v]));
    return q.concat(more.filter((o) => has.has(ten(o.mobile))).map((o) => ({ kind: 'invoice', vendor: has.get(ten(o.mobile)).id, owner: has.get(ten(o.mobile)).owner, number: o.no })));
  };
  const docs = await money(from, to), people = everyone.filter((t) => t.active || did.some((d) => d.mobile === t.mobile)).map((t) => {
    let n = 0; for (let d = from > t.since ? from : t.since; d <= to; d = addDays(d, 1)) if (days.includes(weekday(d))) n++; if (!t.active) n = 0;
    const s = sums(did.find((d) => d.mobile === t.mobile) || {}), own = docs.filter((d) => d.owner === t.mobile);
    return Object.assign(s, { name: t.name, mobile: t.mobile, tCalls: t.calls * n, tWa: t.wa * n, hot: Number((hot.find((h) => h.mobile === t.mobile) || {}).n) || 0, quotes: own.filter((d) => d.kind === 'quote').length, orders: own.filter((d) => d.kind === 'invoice').length, late: late.filter((l) => l.owner === t.mobile).length });
  });
  // founders who wrote or called from the app themselves are shown too, without a target
  for (const d of did) if (!everyone.some((t) => t.mobile === d.mobile)) people.push(Object.assign(sums(d), { name: d.name, mobile: d.mobile, tCalls: 0, tWa: 0, hot: Number((hot.find((h) => h.mobile === d.mobile) || {}).n) || 0, quotes: 0, orders: 0, late: 0 }));
  const sum = (k) => people.reduce((t, p) => t + p[k], 0), m0 = today.slice(0, 8) + '01';
  const [met] = await pool.query(`SELECT vendor_id id, MAX(kind = 'result' AND result IN (?)) hot FROM ${T('outreach_log')} WHERE at_ms >= ? GROUP BY vendor_id`, [HOT, startOf(m0)]), month = await money(m0, today), known = new Set(met.map((x) => x.id)), of = (kind) => new Set(month.filter((d) => d.kind === kind && known.has(d.vendor)).map((d) => d.vendor)).size;
  return { period, from, to, people, total: { calls: sum('calls'), answered: sum('answered'), talk: sum('talk'), wa: sum('wa'), hot: sum('hot'), late: late.length },
    late: late.map((l) => ({ id: l.id, name: l.name, district: l.district, who: (everyone.find((t) => t.mobile === l.owner) || {}).name || '', about: l.note || l.status, days: Math.round((Date.parse(today) - Date.parse(l.next_on)) / DAY) })),
    funnel: { met: met.length, hot: met.filter((x) => Number(x.hot)).length, quote: of('quote'), order: of('invoice') } };
}
/** The app's tax invoices, for "Orders", as the office keeps them here (read directly: the office may be the one that is asking). */
async function appOrders() {
  try {
    const [rows] = await pool.query(`SELECT cells FROM ${T('circle_rows')} WHERE sheet = 'Tax Invoices' ORDER BY row_no`); if (!rows.length) return [];
    const list = rows.map((r) => (typeof r.cells === 'string' ? JSON.parse(r.cells) : r.cells)), h = list[0].map((x) => String(x).trim()), at = (n) => h.indexOf(n), no = at('Invoice No'), d = at('Invoice Date'), st = at('Status'), m = at('Mobile');
    return list.slice(1).filter((r) => r[no] && String(r[st]) !== 'Cancelled' && r[d] && r[d].d).map((r) => ({ no: String(r[no]), mobile: r[m], day: dayOf(Number(r[d].d)) }));
  } catch (e) { console.error('Outreach report, app invoices:', e.message); return []; }
}
function csv(r) {
  const q = (x) => (typeof x === 'number' ? x : '"' + String(x).replace(/^([=+\-@\t])/, "'$1").replace(/"/g, '""') + '"');
  const rows = [['Outreach report', r.from === r.to ? r.from : `${r.from} to ${r.to}`], ['Team member', 'Calls', 'Calls target', 'Answered', 'Talk time (min)', 'WhatsApp', 'WhatsApp target', 'Interested', 'Quotations', 'Orders', 'Follow-ups late now']]
    .concat(r.people.map((p) => [p.name, p.calls, p.tCalls, p.answered, Math.round(p.talk / 60), p.wa, p.tWa, p.hot, p.quotes, p.orders, p.late]), [[], ['Late follow-up', 'District', 'Team member', 'About', 'Days late']], r.late.map((l) => [l.name, l.district, l.who, l.about, l.days]));
  return '\ufeff' + rows.map((x) => x.map(q).join(',')).join('\r\n') + '\r\n';
}

const KINDS = { outreachDay: dayFor, outreachVendor: vendorFor, outreachCalls: calls, outreachResult: result, outreachWa: whatsapp,
  outreachReport: async (u, d) => { if (u.circle !== 'Founder') throw new Error('NOACCESS: Only founders see the report.'); return Object.assign({ ok: true }, await report(PERIODS[d.period] ? d.period : 'today')); } };
module.exports = { KINDS, RESULTS, STATUS, HOT, SHUT, SELLERS, DISTRICTS, PERIODS, ten, dayOf, addDays, workDays, autoOn, team, addMember, dropMember, saveTeam, vendors, assign, divide, fromSheet, bringIn, bringParties, report, csv };
