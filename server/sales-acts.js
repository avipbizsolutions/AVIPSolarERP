'use strict';
// What a person does with a lead, a quotation or a cash receipt on the web, in the Sales app's own words and steps (its LeadScreens.kt,
// VisitActivity.kt and Receipts.kt). Runs inside the Sales worker, where one request is handled at a time; the office script then
// checks who may do it and saves it, exactly as for a phone.
const STAGES = ['New', 'Called', 'Visit booked', 'Quoted', 'Negotiation', 'Booked', 'Lost'];
const SOURCES = ['Ad Campaign', 'Cold Calling', 'Referral', 'Walk-in'], PAYMENTS = ['Loan', 'Cash', 'Unknown'], FOR = ['Home', 'Shop / Commercial', 'Institution'];
const LOST = ['Price high', 'Chose competitor', 'No roof / shade', 'Loan not possible', 'Not now', 'Wrong number', 'Other'];
const RESULTS = { visit: 'Interested: book a visit', later: 'Call back later', none: 'Not reachable / no answer', no: 'Not interested' };
const OUTCOMES = ['Interested', 'Call later', 'Not reachable', 'Converted', 'Not interested'];
const TOWARDS = ['Booking advance', 'Part payment', 'Full payment', 'Other'];
const RECEIPT_ROLES = ['Franchisee', 'Manager', 'Backend Team', 'Founder'];
const NOTE = 'Quotation from price list (no site visit)'; // how the office knows a quotation made without a site visit
const DAY = 86400000, IST = 330 * 60000;

const ten = (x) => String(x || '').replace(/\D/g, '').slice(-10);
const txt = (x, n) => String(x === null || x === undefined ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 200);
const ist = (ms) => new Date(ms + IST).toISOString();
const isoDay = (ms) => ist(ms).slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Fri 1 Jan, 11:00 AM" in India time, whatever the server's own clock says. */
function when(ms) { const d = new Date(ms + IST), h = d.getUTCHours(); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
const isDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !isNaN(Date.parse(x + 'T00:00:00Z'));
const fail = (t) => { throw new Error(t); };

/** The lead after one step. a: what was posted; o: { by, ref, now, team (people a lead can be given to), lead }. Throws the words to show. */
function step(lead, a, o) {
  const l = Object.assign({}, lead, { history: (lead.history || []).slice() }), now = o.now, note = txt(a.note, 200), more = note ? ' · ' + note : '';
  const open = !['Booked', 'Lost'].includes(l.stage);
  const add = (kind, text) => l.history.push({ id: 'w' + o.ref, at: now, by: o.by, kind, text });
  const lose = () => { if (!LOST.includes(a.reason)) fail('Pick why the customer said no.'); l.stage = 'Lost'; l.lostReason = a.reason; l.nextAt = 0; l.nextNote = ''; add('lost', 'Lost: ' + a.reason + more); };
  if ((lead.history || []).some((e) => e.id === 'w' + o.ref)) return null; // the same form sent twice
  if (a.what === 'call') {
    if (!RESULTS[a.result]) fail('Pick the result of the call.');
    if (!open) fail('This lead is ' + (l.stage === 'Lost' ? 'marked lost. Reopen it first.' : 'already booked.'));
    if (l.stage === 'New') l.stage = 'Called';
    if (a.result === 'visit') { l.nextAt = 0; l.nextNote = ''; add('call', 'Call: interested' + more); }
    else if (a.result === 'later') {
      const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(a.next || '')) ? Date.parse(a.next + ':00+05:30') : NaN;
      if (!(at > now)) fail('Pick the day and time to call back. It must be later than now.');
      if (at > now + 366 * DAY) fail('The call-back day is more than a year away.');
      l.nextAt = at; l.nextNote = note; add('call', 'Call: call back · ' + when(at) + more);
    } else if (a.result === 'none') { l.nextAt = Date.parse(isoDay(now + DAY) + 'T10:00:00+05:30'); l.nextNote = 'Try again'; add('call', 'Not reachable · try again ' + when(l.nextAt) + more); }
    else lose();
  } else if (a.what === 'lost') { if (l.stage === 'Lost') fail('This lead is already marked lost.'); lose(); }
  else if (a.what === 'nego') { if (l.stage !== 'Quoted') fail('Only a quoted lead moves to negotiation.'); l.stage = 'Negotiation'; add('stage', 'Stage: Negotiation'); }
  else if (a.what === 'reopen') { if (l.stage !== 'Lost') fail('This lead is not marked lost.'); l.stage = 'Called'; l.lostReason = ''; add('stage', 'Reopened'); }
  else if (a.what === 'visit') {
    const h = Number(a.hour), at = isDay(a.day) && h >= 9 && h <= 19 ? Date.parse(`${a.day}T${String(h).padStart(2, '0')}:00:00+05:30`) : NaN;
    if (!(at > now)) fail('Pick a day and a time that is still to come.');
    if (at > now + 60 * DAY) fail('A visit can be booked up to 60 days ahead.');
    if (txt(a.address).length < 3) fail('Enter the address or a landmark.');
    if (a.exec !== undefined && o.team) { const p = o.team.find((x) => ten(x.mobile) === ten(a.exec)) || (ten(a.exec) === ten(l.execMobile) ? { name: l.exec, mobile: l.execMobile } : null); if (!p) fail('Choose who will go.'); l.exec = p.name; l.execMobile = p.mobile; }
    const moved = l.visitAt > 0 && l.stage === 'Visit booked';
    l.visitAt = at; if (txt(a.address, 300) !== l.visitAddress) { l.visitAddress = txt(a.address, 300); l.visitLat = 0; l.visitLng = 0; }
    if (STAGES.indexOf(l.stage) < 2 || l.stage === 'Lost') { l.stage = 'Visit booked'; l.lostReason = ''; }
    l.nextAt = 0; l.nextNote = ''; add('visit', (moved ? 'Visit moved to: ' : 'Visit booked: ') + when(at) + (l.exec ? ' · ' + l.exec : ''));
  } else if (a.what === 'edit') {
    if (txt(a.name).length < 2) fail('Enter the customer name.');
    if (ten(a.mobile).length !== 10) fail('Enter the 10-digit mobile number.');
    if (txt(a.area).length < 2) fail('Enter the area or village.');
    if (!SOURCES.includes(a.source) && a.source !== l.source) fail('Choose where the lead came from.');
    Object.assign(l, { name: txt(a.name, 100), mobile: ten(a.mobile) === ten(l.mobile) ? l.mobile : ten(a.mobile), area: txt(a.area, 120), bill: String(a.bill || '').replace(/\D/g, '').slice(0, 8), source: a.source, referredBy: a.source === 'Referral' ? txt(a.referredBy, 100) : '',
      type: FOR.includes(a.type) ? a.type : a.type === l.type ? l.type : '', finance: PAYMENTS.includes(a.finance) ? a.finance : l.finance, notes: String(a.notes || '').trim().slice(0, 1000) });
    add('edit', 'Details changed');
  } else fail('That cannot be done here.');
  return l;
}

/** The next free number of a day: prefix-01, -02 … over everything the sheets hold, deleted entries included. */
function nextNumber(prefix, cells) { let n = 0; for (const c of cells) if (String(c).startsWith(prefix + '-')) n = Math.max(n, Number(String(c).slice(prefix.length + 1)) || 0); return `${prefix}-${String(n + 1).padStart(2, '0')}`; }
const initials = (name) => String(name || '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('').replace(/[^A-Z]/g, '') || 'AV';
const yymmdd = (ms) => isoDay(ms).slice(2).replace(/-/g, '');

/** One request in the worker. e: { ctx, sheets }. Reads answer { ok, … }; writes leave their changes in the sheets for the worker to save. */
function run(e, m) {
  const { ctx, sheets } = e, book = ctx.SpreadsheetApp.getActiveSpreadsheet(), u = m.user || {}, now = m.now || Date.now(), ref = String(m.ref || '');
  const find = (id) => { const hit = ctx.leadRows(book).rows.map((x) => ctx.leadOut(x.v)).find((l) => l.id === String(id)); return hit && ctx.canSee(u, hit) ? hit : null; };
  const team = () => (ctx.isManager(u) ? ctx.leadsFor(book, u).team || [] : null);
  const cells = (...names) => names.flatMap((n) => (sheets[n] ? sheets[n].data.flatMap((r) => r.slice(0, 4)) : []));
  const row = (tab, col, val) => { const s = sheets[tab]; if (!s || !s.data.length) return null; const H = s.data[0].map(String), c = H.indexOf(col), r = s.data.find((x, i) => i > 0 && String(x[c]) === val); return r ? (h) => r[H.indexOf(h)] : null; };
  if (m.op === 'lead') { const l = find(m.lead); return { lead: l, team: l && m.team ? team() : null }; }
  if (!/^[a-f0-9]{16}$/.test(ref)) fail('This form cannot be read. Go back and refresh.');
  if (!ten(u.mobile)) fail('Log out and log in once, then try again.');
  if (m.op === 'step') {
    const old = find(m.lead); if (!old) fail('This lead is not in your list any more.');
    if (m.act.what === 'edit' && ten(m.act.mobile) !== ten(old.mobile) && m.act.again !== 'yes') { const d = ctx.leadCheck(book, u, { mobile: m.act.mobile, id: old.id }).found; if (d) return { dup: d }; }
    const next = step(old, m.act, { by: String(u.name || ''), ref, now, team: team() });
    return { lead: next ? ctx.saveLead(book, u, next).lead : old };
  }
  if (m.op === 'quote') { // a new quotation, or changed details or a follow-up call of one made here (d.number)
    const d = Object.assign({}, m.data), fresh = !d.number;
    if (fresh) {
      const again = row('Site Visits', 'App Version', 'web-' + ref); if (again) return { number: String(again('Visit No')), again: true };
      d.number = nextNumber(`AVQ-W-${initials(u.name)}-${yymmdd(now)}`, cells('Site Visits', 'Deleted Visits'));
      if (d.leadId && !find(d.leadId)) fail('This lead is not in your list any more.');
    } else { const had = row('Site Visits', 'Visit No', d.number); if (!had) fail('This quotation was removed from the office list.'); }
    ctx.saveVisit(book, Object.assign(d, { visitDate: d.visitDate || isoDay(now), notes: d.notes || NOTE, appVersion: 'web-' + ref }));
    if (m.call) ctx.saveFollowUp(book, Object.assign({ number: d.number, officer: String(u.name || ''), customer: d.customer, mobile: d.mobile, leadStatus: d.leadStatus, callDate: ist(now).slice(0, 16).replace('T', ' ') }, m.call));
    const l = d.leadId && m.say ? find(d.leadId) : null; // the lead's own history says so too
    if (l) ctx.saveLead(book, u, Object.assign({}, l, { history: (l.history || []).concat([{ id: 'w' + ref, at: now, by: String(u.name || ''), kind: 'visit', text: String(m.say).replace('{no}', d.number) }]) }));
    return { number: d.number };
  }
  if (m.op === 'file') { ctx.saveFile(book, m.data); const r = row('Site Visits', 'Visit No', String(m.data.number)); return { url: String((r && r('Quotation PDF')) || '') }; }
  if (m.op === 'receipt') {
    const again = row('Receipts', 'App Version', 'web-' + ref); if (again) return { number: String(again('Receipt No')), again: true };
    const number = nextNumber(`RC-W-${initials(u.name)}${ten(u.mobile).slice(-2)}-${yymmdd(now)}`, cells('Receipts', 'Deleted Receipts'));
    ctx.saveReceipt(book, u, Object.assign({}, m.data, { number, at: now, appVersion: 'web-' + ref }));
    return { number };
  }
  return fail('unknown');
}

module.exports = { run, step, nextNumber, when, ten, txt, isDay, isoDay, STAGES, SOURCES, PAYMENTS, FOR, LOST, RESULTS, OUTCOMES, TOWARDS, RECEIPT_ROLES, NOTE };
