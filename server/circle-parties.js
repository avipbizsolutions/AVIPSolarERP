'use strict';
// One customer list for Billing and the app. The app's team sees the parties that have a GSTIN as its B2B customers, and a change made
// in either place reaches the other. A dealer's login (mobile and PIN) stays in the Solar Circle office; who may do what is still
// checked there, by the office script, before anything here is written.
const { pool, T } = require('./db');
const A = require('./accounts');
const AC = require('./accounts-circle');
const co = require('./circle-office');

const APP = 'Solar Circle app';
const last10 = (x) => { const d = String(x == null ? '' : x).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const clean = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
const up = (x) => clean(x).toUpperCase().replace(/\s/g, '');
const log = (what, e) => console.error('Parties and Solar Circle:', what, String((e && e.message) || e).slice(0, 160));
const office = () => require('./gas');

const parties = async () => (await pool.query(`SELECT * FROM ${T('acc_parties')} ORDER BY name`))[0];
/** The party of an app customer, or null; never one with a different GSTIN. */
function partyOf(c, find) { const p = find(c); return p && !(p.gstin && c.gstin && p.gstin !== c.gstin) ? p : null; }
const asCustomer = (s) => ({ name: clean(s.company || s.contact), gstin: A.gstinOk(up(s.gst)) ? up(s.gst) : '', mobile: last10(s.mobile) });
const asSaathi = (p) => ({ company: p.name, contact: '', mobile: p.mobile || '', gst: p.gstin || '', city: p.place || '', address: p.address || '',
  registered: p.created_at instanceof Date ? p.created_at.getTime() : 0, lastLogin: 0, status: 'Active', addedBy: '' });

/** The app's B2B list: every party with a GSTIN (not suppliers, not hidden ones), with its login details where it has a login. */
function listFor(saathis, all) {
  const find = AC.finder(all), used = new Set(), out = [];
  for (const s of saathis) {
    const p = partyOf(asCustomer(s), find), gst = up(s.gst) || (p && p.gstin) || '';
    if (p) used.add(p.id);
    if (!gst || (p && (p.app_hide || p.kind === 'Supplier'))) continue;
    out.push(Object.assign({}, s, { gst, city: s.city || (p && p.place) || '', address: s.address || (p && p.address) || '' }));
  }
  for (const p of all) if (p.gstin && !p.app_hide && p.kind !== 'Supplier' && !used.has(p.id)) out.push(asSaathi(p));
  return out.sort((a, b) => b.registered - a.registered);
}

/** Puts what the app saved on the party. A name another party already has is left as it was. */
async function toParty(p, s) {
  const f = Object.assign({}, p, { name: clean(s.company) || p.name, gstin: up(s.gst) || p.gstin, mobile: last10(s.mobile) || p.mobile, place: clean(s.city), address: clean(s.address) });
  try { await A.saveParty(f, APP); }
  catch (e) { if (!/already exists/.test(e.message)) throw e; await A.saveParty(Object.assign(f, { name: p.name }), APP); }
}
const hide = (id, on) => pool.query(`UPDATE ${T('acc_parties')} SET app_hide = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [on ? 1 : 0, APP, id]);

const KINDS = ['saathiList', 'addSaathi', 'editSaathi', 'deleteSaathi'];
/** A phone's request to the Solar Circle office. Everything goes to the office script; the four about the customer list also use Parties. */
async function post(gas, body) {
  let d = null; try { d = JSON.parse(body); } catch (_) {}
  if (d && ['estimate', 'invoiceCreate', 'invoiceCancel', 'delete'].includes(d.kind) && (await co.moved())) { // quotations, and what becomes of them
    const AQ = require('./app-quotes');
    try { const why = d.kind === 'invoiceCreate' && d.estimateNo ? await AQ.blocked(d.estimateNo, d.mobile) : ''; if (why) return JSON.stringify({ ok: false, error: why }); } catch (e) { log('invoice check', e); }
    const out = await gas.circle.post(body); AQ.soon(gas); return out;
  }
  if (!d || !KINDS.includes(d.kind) || !(await co.moved())) return gas.circle.post(body);
  if (d.kind === 'addSaathi' || d.kind === 'editSaathi') {
    const g = up(d.gst);
    if (!g) return JSON.stringify({ ok: false, error: 'Enter the GSTIN. The B2B list shows only parties with a GSTIN.' });
    if (!A.gstinOk(g)) return JSON.stringify({ ok: false, error: 'The GSTIN ' + g.slice(0, 20) + ' is not valid. Check it.' });
  }
  // who this customer is now, before the office changes or removes it
  let was = null;
  if (d.kind === 'editSaathi' || d.kind === 'deleteSaathi') {
    try {
      const all = await parties(), find = AC.finder(all), row = co.objects((await co.read(gas, ['Surya Saathi']))['Surya Saathi'] || []).find((r) => last10(r.Mobile) && last10(r.Mobile) === last10(d.mobile));
      was = row ? partyOf(asCustomer({ company: row['Surya Saathi Company'], contact: row['Contact Person'], gst: row['GST No'], mobile: row.Mobile }), find)
        : (up(d.gst) && all.find((p) => p.gstin === up(d.gst))) || (last10(d.mobile) && all.find((p) => p.mobile === last10(d.mobile))) || (clean(d.company) && all.find((p) => clean(p.name).toLowerCase() === clean(d.company).toLowerCase())) || null;
    } catch (e) { log('reading before ' + d.kind, e); }
  }
  const text = await gas.circle.post(body);
  let r; try { r = JSON.parse(text); } catch (_) { return text; }
  const answer = () => JSON.stringify(r);
  try {
    if (d.kind === 'saathiList') { if (r.ok && Array.isArray(r.saathis)) r.saathis = listFor(r.saathis, await parties()); return answer(); }
    // the office has checked the login and the person's rights before it says any of these two
    const noLogin = !r.ok && /no longer in the sheet/.test(r.error || ''), already = !r.ok && /^ALREADY: This mobile/.test(r.error || '');
    if (d.kind === 'addSaathi') {
      if (already) { // registered without a GSTIN, so the team could not see them: the GSTIN completes that registration
        const row = co.objects((await co.read(gas, ['Surya Saathi']))['Surya Saathi'] || []).find((x) => last10(x.Mobile) === last10(d.mobile));
        if (!row || up(row['GST No'])) return answer();
        const set = { 'GST No': up(d.gst), 'Surya Saathi Company': clean(d.company).slice(0, 160) };
        for (const [k, x] of [['Contact Person', d.contact], ['City', d.city], ['Address', d.address]]) if (clean(x)) set[k] = clean(x).slice(0, 300);
        await co.edit(gas, 'Surya Saathi', 'Mobile', d.mobile, set);
        r = { ok: true, saathi: { company: set['Surya Saathi Company'], contact: clean(d.contact) || clean(row['Contact Person']), mobile: last10(d.mobile), gst: set['GST No'], city: clean(d.city) || clean(row.City), address: clean(d.address) || clean(row.Address),
          registered: row['Registered On'] instanceof Date ? row['Registered On'].getTime() : 0, lastLogin: row['Last Login'] instanceof Date ? row['Last Login'].getTime() : 0, status: clean(row.Status) || 'Active', addedBy: '' } };
      }
      if (!r.ok) return answer();
      AC.forget(); await AC.sync(await AC.read(gas));
      const p = partyOf(asCustomer(r.saathi), AC.finder(await parties()));
      if (p) { if (p.app_hide) await hide(p.id, false); if (!p.address && r.saathi.address) await pool.query(`UPDATE ${T('acc_parties')} SET address = ? WHERE id = ?`, [clean(r.saathi.address).slice(0, 300), p.id]); }
    } else if (d.kind === 'editSaathi') {
      if (r.ok) { if (was) await toParty(was, r.saathi); AC.forget(); }
      else if (noLogin && was) { // a party without a login in the app: only the party changes
        try { await toParty(was, { company: d.company, gst: d.gst, mobile: d.newMobile || d.mobile, city: d.city, address: d.address }); } catch (e) { r = { ok: false, error: e.message }; return answer(); }
        r = { ok: true, mobileChanged: false, saathi: asSaathi(await A.party(was.id)) };
      }
    } else if (d.kind === 'deleteSaathi' && (r.ok || (noLogin && was))) {
      if (was) await hide(was.id, true); // its account in Billing stays; it only leaves the app's list
      AC.forget(); r = { ok: true };
    }
  } catch (e) { log(d.kind, e); }
  return answer();
}

// ---- a party saved on the web portal
/** The party and its logins as they are before the change. */
async function before(id) { const p = await A.party(id); return p ? { p, logins: (await AC.logins()).get(p.id) || [] } : null; }
const loginOf = (w, mobile) => (mobile && mobile !== w.p.mobile && w.logins.find((c) => c.mobile === w.p.mobile)) || null;
/** Stops a change of mobile that would give two dealers the same login. */
function check(w, f) {
  const m = last10(f.mobile);
  if (loginOf(w, m) && w.logins.some((c) => c.mobile === m)) throw new Error('This party already has another login in the app with the mobile ' + m + '.');
}
/** Writes what changed on the party to its logins in the app. Returns a sentence for the person, or ''. */
async function push(w, id, gas) {
  if (!w.logins.length) return '';
  gas = gas || office();
  const now = await A.party(id), moving = loginOf(w, now.mobile);
  let said = '';
  try {
    if (moving) {
      const taken = co.objects((await co.read(gas, ['Surya Saathi']))['Surya Saathi'] || []).some((r) => last10(r.Mobile) === now.mobile);
      if (taken) { said = 'Their app login was not moved: another dealer already logs in with ' + now.mobile + '.'; }
    }
    for (const c of w.logins) {
      const set = {};
      if (now.name !== w.p.name) set['Surya Saathi Company'] = now.name;
      if ((now.gstin || '') !== (w.p.gstin || '') || (now.gstin && !c.gstin)) set['GST No'] = now.gstin || '';
      if ((now.place || '') !== (w.p.place || '')) set.City = now.place || '';
      if ((now.address || '') !== (w.p.address || '')) set.Address = now.address || '';
      if (moving === c && !said) { set.Mobile = now.mobile; set['Reset PIN'] = true; } // the PIN belongs to the old number
      if (Object.keys(set).length) await co.edit(gas, 'Surya Saathi', 'Mobile', c.mobile, set);
      if (set.Mobile) said = 'They now log in to the app with ' + now.mobile + ' and PIN 1234, and then set a new PIN.';
    }
  } catch (e) { log('saving the login', e); said = 'The app could not be updated just now. Save the party once more in a minute.'; }
  AC.forget();
  return said;
}

module.exports = { post, listFor, before, check, push };
