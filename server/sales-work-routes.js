'use strict';
// Addresses of the working pages of Sales: a lead and what happens with it, the visit booking, quotations from the price list, cash receipts.
// The Sales office script (in its worker) decides who may do what and saves it; these pages only ask it.
const crypto = require('crypto');
const fs = require('fs');
const db = require('./db');
const A = require('./sales-acts');
const M = require('./sales-money');
const V = require('./sales-work-views');
const P = require('./sales-pdf');
const settings = require('./appsettings');

const txt = A.txt, enc = encodeURIComponent, DAY = 86400000;
const parse = (x) => (typeof x === 'string' ? JSON.parse(x) : x);
const MINE = ['/sales/leads/view', '/sales/leads/edit', '/sales/leads/visit', '/sales/leads/do', '/sales/quote', '/sales/quote/new', '/sales/quote/edit', '/sales/quote/view', '/sales/quote/pdf', '/sales/quote/do', '/sales/receipts/new', '/sales/receipts/pdf'];
const canReceipt = (u) => A.RECEIPT_ROLES.includes(u.salesRole);
const newRef = () => crypto.randomBytes(8).toString('hex');

// a form sent twice (a double press) waits for the first one and gives the same answer
const jobs = new Map();
function once(user, ref, fn) {
  const key = user.id + '|' + ref, now = Date.now(); for (const [k, j] of jobs) if (now - j.at > 3600000) jobs.delete(k);
  if (!jobs.has(key)) { const p = fn().then((r) => { if (r && (r.error || r.dup || r.clash)) jobs.delete(key); return r; }, (e) => { jobs.delete(key); throw e; }); jobs.set(key, { at: now, p }); }
  return jobs.get(key).p;
}

/** The settings in force: what the founders set on the web, else the price sheet, else the app's standard. */
async function inForce(gas) {
  const r = await gas.sales.admin({ type: 'settings', op: 'get' }); if (!r.ok) throw new Error('The settings could not be read. Try again in a minute.');
  const web = r.settings || {}, cur = settings.current(web, settings.FIELDS.every(([k]) => k in web) ? null : await settings.priceSheet());
  return Object.fromEntries(Object.entries(cur).map(([k, x]) => [k, x.v]));
}
/** Puts a changed lead in the lists at once; the full copy from the office records follows in a moment. */
async function keep(l) {
  const t = (ms) => (ms > 0 ? new Date(ms + 19800000).toISOString().slice(0, 19).replace('T', ' ') : null);
  await db.pool.query(`UPDATE ${db.T('sales_leads')} SET customer = ?, mobile = ?, area = ?, monthly_bill = ?, source = ?, stage = ?, lost_reason = ?, executive = ?, exec_mobile = ?, next_action_at = ?, visit_at = ?, updated = ? WHERE lead_id = ?`,
    [l.name, A.ten(l.mobile), l.area, l.bill, l.source, l.stage, l.lostReason, l.exec, A.ten(l.execMobile), t(l.nextAt), t(l.visitAt), t(Date.now()), l.id]);
}
/** The picked lead beside the list, or a line that says why it is not there. */
async function pick({ gas, me, user, id, back, m }) {
  const r = await gas.sales.admin({ type: 'work', op: 'lead', user: me, lead: id, team: true });
  return r.ok && r.lead ? V.leadPick({ user, lead: r.lead, team: r.team, ref: newRef(), back, m }) : `<div class="pick"><section class="box">${r.ok ? 'This lead is not in your list any more.' : 'The lead could not be opened. Try again in a minute.'}</section></div>`;
}
/** A lead list address to go back to: only this server's own list, rebuilt from its parts. */
const backTo = (x) => { const s = String(x || ''); if (!s.startsWith('/sales/leads?')) return ''; const q = new URLSearchParams(s.slice(13)), keep = new URLSearchParams(); for (const k of ['stage', 'team', 'exec', 'source', 'q', 'from', 'to']) if (q.get(k)) keep.set(k, q.get(k).slice(0, 120)); return '/sales/leads?' + keep; };

async function handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas, me, push, sync }) {
  if (!user.sales) return send(res, 403, 'The Sales pages are for founders, sales managers and the backend team.', 'text/plain; charset=utf-8');
  const tab = p.startsWith('/sales/quote') ? '/sales/quote' : p.startsWith('/sales/receipts') ? '/sales/receipts' : '/sales/leads', back = tab;
  const show = (title, body, code) => send(res, code || 200, v.layout({ tab, title, body, user, quiet: true, connected: true, sync: null }));
  const stop = (text, code, href, label) => show('Sales', V.plainPage('Sales', text, href || back, label || 'Go back'), code || 409);
  if (!gas.sales.isMaster()) return stop('Not available right now.');
  const work = (op, o) => gas.sales.admin(Object.assign({ type: 'work', op, user: me }, o));
  const base = (o) => Object.assign({ user, ref: newRef() }, o), now = Date.now(), today = A.isoDay(now);
  let f = {};
  if (req.method === 'POST') {
    try { f = Object.fromEntries([...new URLSearchParams(await raw(req, 100000))].map(([k, x]) => [k, x.slice(0, 2000)])); } catch (_) { return stop('This form is too large.', 413); }
    if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return stop('This page was open from an earlier login. Nothing was saved. Open it again.', 403);
    if (!/^[a-f0-9]{16}$/.test(String(f.ref))) return stop('This form cannot be read. Open it again.', 400);
    if (!['/sales/leads/do', '/sales/quote/do', '/sales/receipts/new'].includes(p)) return stop('This page cannot be saved.', 405);
  } else if (req.method !== 'GET') return stop('This page cannot be saved.', 405);
  const leadOf = async (id, team) => { const r = await work('lead', { lead: txt(id, 60), team }); if (!r.ok) throw new Error(r.error); return r; };

  // ---- a lead
  const leadPage = async (id, o, code) => { const r = await leadOf(id, true); return r.lead ? show(r.lead.name, V.leadPage(base(Object.assign({ lead: r.lead, team: r.team }, o))), code) : stop('This lead is not in your list. It may belong to someone else now, or it was deleted.', 404); };
  const editPage = async (id, o, code) => { const r = await leadOf(id); return r.lead ? show('Edit lead', V.leadEdit(base(Object.assign({ lead: r.lead, f: r.lead }, o))), code) : stop('This lead is not in your list.', 404); };
  /** Visits booked from now on, soonest first (those this person may see). */
  const booked = async (not) => {
    const scope = user.salesScope === 'own' ? ' AND franchise = 0' : '', [rows] = await db.pool.query(`SELECT lead_id, customer, area, executive, exec_mobile, visit_at FROM ${db.T('sales_leads')} WHERE stage = 'Visit booked' AND visit_at >= ? AND lead_id <> ?${scope}${user.backend ? ' AND executive = ?' : ''} ORDER BY visit_at LIMIT 200`, [today + ' 00:00:00', String(not), user.name]);
    return rows.map((r) => ({ name: r.customer, area: r.area, exec: r.executive, mobile: r.exec_mobile, hour: String(r.visit_at).slice(0, 13).replace('T', ' '), when: A.when(Date.parse(String(r.visit_at).replace(' ', 'T') + '+05:30')) }));
  };
  const visitPage = async (id, o, code) => {
    const r = await leadOf(id, true), l = r.lead; if (!l) return stop('This lead is not in your list.', 404);
    const at = l.stage === 'Visit booked' && l.visitAt > now ? new Date(l.visitAt + 19800000).toISOString() : '', manager = user.admin || user.salesRole === 'Manager';
    return show('Book a visit', V.visitForm(base(Object.assign({ lead: l, team: manager && r.team && r.team.length ? r.team : null, f: { day: at.slice(0, 10) || today, hour: at ? String(Number(at.slice(11, 13))) : '', address: l.visitAddress || l.area, exec: l.execMobile }, busy: await booked(l.id), today, last: A.isoDay(now + 60 * DAY) }, o))), code);
  };
  if (p === '/sales/leads/view') return leadPage(q.id, { m: q.m, back: '' });
  if (p === '/sales/leads/edit') return editPage(q.id, {});
  if (p === '/sales/leads/visit') return visitPage(q.id, { m: q.m });
  if (p === '/sales/leads/do') {
    if (req.method !== 'POST') return go(res, '/sales/leads');
    const id = txt(f.id, 60), what = String(f.what), list = backTo(f.back);
    const r = await once(user, f.ref, async () => {
      if (what === 'give') { const x = await gas.sales.admin({ type: 'lead', op: 'assign', user: me, to: txt(f.to, 20), ids: [id] }); return x.ok && x.failedCount ? { error: x.failed.join('; ') } : x.ok ? {} : { error: x.error }; }
      if (what === 'visit' && f.anyway !== 'yes' && A.isDay(f.day)) {
        const hour = `${f.day} ${String(Number(f.hour) || 0).padStart(2, '0')}`, l = f.exec === undefined ? (await leadOf(id)).lead : null, mob = A.ten(f.exec === undefined ? (l && l.execMobile) || me.mobile : f.exec);
        const hit = (await booked(id)).find((b) => b.hour === hour && A.ten(b.mobile) === mob); if (hit) return { clash: hit };
      }
      const x = await work('step', { lead: id, ref: f.ref, act: f }); return x.ok ? { dup: x.dup } : { error: x.error };
    });
    if (what === 'edit' && (r.error || r.dup)) return editPage(id, { f, error: r.error, dup: r.dup }, 409);
    if (what === 'visit' && (r.error || r.clash)) return visitPage(id, { f, error: r.error, clash: r.clash }, 409);
    if (r.error) return leadPage(id, { f, error: r.error, back: list }, 409);
    try { const l = (await leadOf(id)).lead; if (l) await keep(l); } catch (e) { console.error('lead list:', e.message); }
    push.notify('sales');
    if (what === 'call' && f.result === 'visit') return go(res, `/sales/leads/visit?id=${enc(id)}&m=interested`);
    const m = what === 'give' ? 'assign' : what;
    return go(res, list ? `${list}${list.endsWith('?') ? '' : '&'}id=${enc(id)}&m=${m}` : `/sales/leads/view?id=${enc(id)}&m=${m}`);
  }

  // ---- quotations
  if (p.startsWith('/sales/quote')) {
    const T = db.T('sales_webquotes'), words = v.rupeesInWords;
    const load = async (no) => { const [[r]] = await db.pool.query(`SELECT * FROM ${T} WHERE number = ?`, [txt(no, 40)]); return r ? Object.assign(r, { data: parse(r.data) }) : null; };
    const may = (r) => user.admin || user.salesRole === 'Manager' || A.ten(r.by_mobile) === A.ten(me.mobile);
    const sums = (x, s) => { const pack = M.pack(x.pack); return { pack, m: M.money({ pack, discount: x.discount, loan: x.loan }, s) }; };
    /** The quotation as the office list keeps it: the same columns a phone sends. */
    const forOffice = (no, x, s) => { const { pack, m } = sums(x, s), last = x.calls[x.calls.length - 1]; return { number: no || '', leadId: x.leadId, visitDate: A.isoDay(x.at), officer: x.officer, officerMobile: x.officerMobile, customer: x.name, mobile: x.mobile, address: x.address, district: x.district, funding: x.loan ? 'Loan' : 'Own fund',
      systemType: pack.label, system: pack.name + (pack.custom ? ' (custom)' : ''), kwp: pack.kwp, price: pack.price, discount: x.discount, finalPrice: m.total, centralSubsidy: m.central, stateSubsidy: m.state, loanAmount: m.loan ? m.loan.amount : 0, emi: m.loan ? m.loan.emi : 0, loanYears: m.loan ? m.loan.years : 0,
      leadStatus: x.status, followUp: x.status === 'Open' ? x.follow : '', followUpNote: x.followNote, calls: x.calls.length, lastCall: last ? `${A.isoDay(last.at)}: ${last.outcome}${last.note ? ' — ' + last.note : ''}` : '', notes: (x.status === 'Converted' && x.install ? `Installation wanted: ${x.install} | ` : '') + A.NOTE }; };
    /** Draws the PDF and puts it with the office papers. Throws when it could not. */
    const makePdf = async (no, x, s) => {
      const { pack, m } = sums(x, s), pdf = await P.quotation(Object.assign({}, x, { number: no, pack }), m, s, words);
      const r = await work('file', { ref: newRef(), data: { number: no, customer: x.name, name: `Quotation-${no}.pdf`, mime: 'application/pdf', data: pdf.toString('base64') } });
      const id = (String(r.url || '').match(/\/f\/([-\w]{20,80})$/) || [])[1]; if (!r.ok || !id) throw new Error(r.error || 'The PDF was not saved.');
      await db.pool.query(`UPDATE ${T} SET file_id = ? WHERE number = ?`, [id, no]);
    };
    const tryPdf = async (no, x, s) => { try { await makePdf(no, x, s); return true; } catch (e) { console.error('quotation pdf:', no, String(e.message).slice(0, 200)); await db.pool.query(`UPDATE ${T} SET file_id = '' WHERE number = ?`, [no]); return false; } };
    const viewPage = async (r, o, code) => { const x = sums(r.data, await inForce(gas)); return show(r.number, V.quotePage(base(Object.assign({ q: r, pack: x.pack, sums: x.m, can: may(r), receipt: canReceipt(user), today }, o))), code); };
    const type = M.TYPES[q.t] ? q.t : 'ONGRID';

    if (p === '/sales/quote') {
      const cat = await M.catalog(); if (!cat) return show('Quotations', V.plainPage('Quotations', 'The Sales systems are not published yet.', '/', 'Home'), 409);
      const lead = q.lead ? (await leadOf(q.lead)).lead : null, all = cat[type].slice().sort((a, b) => a.kw - b.kw || a.price - b.price), sizes = [...new Set(all.map((x) => M.two(x.kw)))], kw = sizes.includes(q.kw) ? q.kw : '';
      return show('Quotations', V.priceList({ type, list: all.filter((x) => !kw || M.two(x.kw) === kw), kw, sizes, settings: await inForce(gas), lead, made: true }));
    }
    const formPage = async (o, code) => { const s = o.pack ? M.money({ pack: o.pack, discount: 0 }, await inForce(gas)) : null; return show(o.number ? 'Change quotation' : 'New quotation', V.quoteForm(base(Object.assign({ sums: s, today }, o))), code); };
    const chosen = async (t, name) => (name === 'custom' ? null : ((await M.catalog()) || { [t]: [] })[t].find((x) => x.name === name));
    if (p === '/sales/quote/new') {
      const pack = await chosen(type, String(q.s || '')); if (pack === undefined) return stop('This system is not on the price list any more.', 404, '/sales/quote', 'Price list');
      const l = q.lead ? (await leadOf(q.lead)).lead : null;
      return formPage({ type, pack, f: l ? { lead: l.id, name: l.name, mobile: A.ten(l.mobile), address: l.visitAddress || l.area, funding: l.finance === 'Loan' ? 'Loan' : 'Own fund' } : {} });
    }
    if (p === '/sales/quote/do') {
      if (req.method !== 'POST') return go(res, '/sales/quote');
      const what = String(f.what), t = M.TYPES[f.t] ? f.t : 'ONGRID', old = f.no ? await load(f.no) : null;
      if (f.no && !old) return stop('This quotation is not there any more.', 404, '/sales/quote', 'Quotations');
      if (old && !may(old)) return stop('Only the person who made this quotation, a manager or a founder can change it.', 403, '/sales/quote/view?no=' + enc(old.number));
      if (what === 'pdf' && old) { const ok = await tryPdf(old.number, old.data, await inForce(gas)); return ok ? go(res, `/sales/quote/view?no=${enc(old.number)}&m=pdf`) : viewPage(await load(old.number), { error: 'The PDF could not be made. Try again in a minute.' }, 503); }
      if (old && old.data.status !== 'Open') return viewPage(old, { error: 'This quotation is closed (' + old.data.status + ').' }, 409);
      if (what === 'follow' && old) {
        const x = old.data, stays = !['Converted', 'Not interested'].includes(f.outcome), bad = (e) => viewPage(old, { error: e, f }, 409);
        if (x.calls.some((c) => c.ref === f.ref)) return go(res, `/sales/quote/view?no=${enc(old.number)}&m=follow`);
        if (!A.OUTCOMES.includes(f.outcome)) return bad('Pick the result of the call.');
        if (stays && !(A.isDay(f.next) && f.next >= today && f.next <= A.isoDay(now + 366 * DAY))) return bad('Pick the next follow-up day, today or later.');
        if (f.outcome === 'Converted' && f.install && !(A.isDay(f.install) && f.install >= today && f.install <= A.isoDay(now + 366 * DAY))) return bad('Pick an installation day that is still to come.');
        const call = { ref: f.ref, at: now, by: user.name, outcome: f.outcome, note: txt(f.note, 200), next: stays ? f.next : '' };
        const y = Object.assign({}, x, { status: f.outcome === 'Converted' ? 'Converted' : f.outcome === 'Not interested' ? 'Lost' : 'Open', follow: call.next, followNote: '', install: f.outcome === 'Converted' ? f.install || '' : '', calls: x.calls.concat([call]) });
        const r = await once(user, f.ref, async () => {
          const w = await work('quote', { ref: f.ref, data: forOffice(old.number, y, await inForce(gas)), call: { outcome: call.outcome, note: call.note, nextDate: call.next }, say: `Quotation {no}: ${call.outcome.toLowerCase()}${call.note ? ' · ' + call.note : ''}` });
          if (!w.ok) return { error: w.error };
          await db.pool.query(`UPDATE ${T} SET data = ?, updated = UTC_TIMESTAMP() WHERE number = ?`, [JSON.stringify(y), old.number]); return {};
        });
        if (r.error) return bad(r.error);
        push.notify('sales'); return go(res, `/sales/quote/view?no=${enc(old.number)}&m=follow`);
      }
      if (what !== 'make') return stop('This form cannot be read. Open it again.', 400);
      // a new quotation, or changed details of one
      const [[had]] = old ? [[null]] : await db.pool.query(`SELECT number FROM ${T} WHERE ref = ?`, [f.ref]); if (had) return go(res, `/sales/quote/view?no=${enc(had.number)}&m=made`);
      const c = old ? null : f.s === 'custom' ? M.custom(t, f) : null, pack = old ? M.pack(old.data.pack) : c ? c.pack : await chosen(t, String(f.s || ''));
      const bad = (error) => formPage({ type: t, pack: c ? null : pack, f, number: old ? old.number : '', error }, 409);
      if (c && c.error) return bad(c.error);
      if (!pack) return stop('This system is not on the price list any more.', 409, '/sales/quote', 'Price list');
      if (f.seen && Number(f.seen) !== pack.price) return bad(`The price of this system was changed to ${M.inr(pack.price)} while the form was open. Check it, then press the button again.`);
      const name = txt(f.name, 80), mobile = A.ten(f.mobile), off = String(f.discount || '').trim() === '' ? 0 : M.num(f.discount);
      if (name.length < 2) return bad("Enter the customer's name.");
      if (mobile.length !== 10) return bad('Enter the 10-digit WhatsApp number.');
      if (off === null || off < 0 || off > pack.maxDiscount || off >= pack.price) return bad(pack.maxDiscount > 0 ? `The discount can be up to ${M.inr(pack.maxDiscount)}.` : 'No discount is allowed on this system.');
      if (!old && f.follow && !(A.isDay(f.follow) && f.follow >= today && f.follow <= A.isoDay(now + 366 * DAY))) return bad('Pick a call-back day that is still to come.');
      const x = Object.assign(old ? Object.assign({}, old.data) : { at: now, officer: user.name, officerMobile: me.mobile, leadId: txt(f.lead, 60), status: 'Open', follow: f.follow || '', followNote: txt(f.followNote, 200), calls: [], install: '', pack: pack.json },
        { name, mobile, address: txt(f.address, 200), district: txt(f.district, 40), loan: f.funding === 'Loan', discount: Math.round(off) });
      const r = await once(user, f.ref, async () => {
        const s = await inForce(gas), { m } = sums(x, s), w = await work('quote', { ref: f.ref, data: forOffice(old ? old.number : '', x, s), say: old ? '' : `Quotation {no}: ${M.one(pack.kwp)} kWp ${pack.label}, ${M.inr(m.total)}` });
        if (!w.ok) return { error: w.error };
        await db.pool.query(`INSERT INTO ${T} (number, ref, by_name, by_mobile, data, file_id, updated) VALUES (?, ?, ?, ?, ?, '', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE data = VALUES(data), updated = VALUES(updated)`, [w.number, f.ref, user.name, me.mobile, JSON.stringify(x)]);
        await tryPdf(w.number, x, s); return { number: w.number };
      });
      if (r.error) return bad(r.error);
      push.notify('sales'); return go(res, `/sales/quote/view?no=${enc(r.number)}&m=${old ? 'changed' : 'made'}`);
    }
    const r = await load(q.no); if (!r) return stop('This quotation is not there any more.', 404, '/sales/visits?kind=quote', 'All quotations');
    if (p === '/sales/quote/pdf') {
      if (!r.file_id || !gas.files.has(r.file_id)) return stop('The PDF of this quotation is not made yet.', 404, '/sales/quote/view?no=' + enc(r.number));
      return send(res, 200, fs.readFileSync(gas.files.at(r.file_id)), 'application/pdf', { 'Cache-Control': 'private, no-store', 'Content-Disposition': `${q.save ? 'attachment' : 'inline'}; filename="Quotation-${r.number}.pdf"` });
    }
    if (p === '/sales/quote/edit') {
      if (!may(r) || r.data.status !== 'Open') return go(res, '/sales/quote/view?no=' + enc(r.number));
      const x = r.data; return formPage({ type: x.pack.type, pack: M.pack(x.pack), number: r.number, f: Object.assign({}, x, { funding: x.loan ? 'Loan' : 'Own fund', discount: x.discount || '' }) });
    }
    return viewPage(r, { m: q.m });
  }

  // ---- cash receipts
  if (p === '/sales/receipts/pdf') {
    const row = await require('./sales').receipt(txt(q.no, 60)); if (!row || !(user.admin || A.ten(row.receiver_mobile) === A.ten(me.mobile))) return stop('This receipt is not in your list.', 404);
    const at = Date.parse(String(row.at).replace(' ', 'T') + '+05:30') || now;
    const pdf = await P.receipt({ number: row.receipt_no, at, name: row.customer, mobile: row.mobile, address: row.address, amount: Number(row.amount), towards: row.towards, visitNo: row.visit_no, remarks: row.remarks, by: row.received_by, byMobile: row.receiver_mobile, byRole: row.receiver_role }, await inForce(gas), v.rupeesInWords);
    return send(res, 200, pdf, 'application/pdf', { 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="Receipt-${row.receipt_no.replace(/[^-\w]/g, '_')}.pdf"` });
  }
  if (!canReceipt(user)) return stop('Cash receipts are made by a manager, the backend team or a founder.', 403, '/', 'Home');
  const page = (o, code) => show('Cash receipt', V.receiptForm(base(Object.assign({ words: v.rupeesInWords }, o))), code);
  if (req.method === 'GET') {
    if (q.quote) { const [[r]] = await db.pool.query(`SELECT number, data FROM ${db.T('sales_webquotes')} WHERE number = ?`, [txt(q.quote, 40)]); if (r) { const x = parse(r.data); return page({ f: { name: x.name, mobile: x.mobile, address: [x.address, x.district].filter(Boolean).join(', '), visitNo: r.number } }); } }
    return page({ f: {} });
  }
  const g = { name: txt(f.name, 80), mobile: A.ten(f.mobile), address: txt(f.address, 200), amount: M.num(f.amount), towards: A.TOWARDS.includes(f.towards) ? f.towards : A.TOWARDS[0], visitNo: txt(f.visitNo, 40), remarks: txt(f.remarks, 200) };
  if (f.step === 'back') return page({ f });
  const error = g.name.length < 2 ? "Enter the customer's name." : g.mobile.length !== 10 ? 'Enter the 10-digit mobile number.' : g.amount === null || Math.round(g.amount) < 1 ? 'Enter the amount received.' : Math.round(g.amount) > 199999 ? 'Cash of ₹2,00,000 or more cannot be taken from one customer. Ask the office.' : '';
  if (error) return page({ f, error }, 409);
  g.amount = Math.round(g.amount);
  if (f.step !== 'make') return page({ f: g, check: 1 });
  const r = await once(user, f.ref, async () => {
    const w = await work('receipt', { ref: f.ref, data: g, now }); if (!w.ok) return { error: w.error };
    if (!w.again) await db.pool.query(`INSERT IGNORE INTO ${db.T('sales_receipts')} (receipt_no, sheet_row, received, at, customer, mobile, address, amount, towards, visit_no, remarks, received_by, receiver_mobile, receiver_role) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, // the list shows it at once; the full copy follows
      [w.number, ...[0, 0].map(() => new Date(now + 19800000).toISOString().slice(0, 19).replace('T', ' ')), g.name, g.mobile, g.address, g.amount, g.towards, g.visitNo, g.remarks, user.name, A.ten(me.mobile), user.salesRole]);
    return { number: w.number };
  });
  if (r.error) return page({ f, error: r.error }, 409);
  console.log(new Date().toISOString(), 'cash receipt', r.number, 'made on the web'); push.notify('sales');
  return go(res, '/sales/receipts?made=' + enc(r.number));
}

module.exports = { handle, pick, backTo, MINE, canReceipt };
