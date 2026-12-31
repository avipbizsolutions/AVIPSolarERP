'use strict';
// Accounts and the Solar Circle app share their customers: every B2B customer of the app (a Surya Saathi, or the customer of a
// tax invoice made in the app) is also a party in Accounts, and the app's tax invoices count in that party's account.
// The app's records stay where they are (the Solar Circle office); Accounts only reads them. Nothing here writes to the app.
const { pool, T } = require('./db');
const A = require('./accounts');

const BY = 'Solar Circle app';
const low = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().toLowerCase();
const mob = (x) => { const d = String(x == null ? '' : x).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const gst = (x) => { const g = String(x == null ? '' : x).toUpperCase().replace(/\s/g, ''); return g && A.gstinOk(g) ? g : ''; };
const day = (v) => (v instanceof Date ? new Date(v.getTime() + 330 * 60000).toISOString().slice(0, 10) : String(v || '').slice(0, 10));
const amt = (x) => { const n = Number(String(x == null ? '' : x).replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };

/** The app's customers and tax invoices as plain rows, from the two tabs of the Solar Circle office. */
function shape(saathis, invoices) {
  const customers = (saathis || []).map((r) => ({ name: String(r['Surya Saathi Company'] || r['Contact Person'] || '').replace(/\s+/g, ' ').trim().slice(0, 160), contact: String(r['Contact Person'] || '').trim(),
    mobile: mob(r.Mobile), gstin: gst(r['GST No']), place: String(r.City || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    address: String(r.Address || '').trim().slice(0, 300), registered: r['Registered On'], lastLogin: r['Last Login'], logins: Number(r.Logins) || 0, version: String(r['App Version'] || ''),
    blocked: /blocked/i.test(r.Status), resetPin: r['Reset PIN'] === true || /^true$/i.test(String(r['Reset PIN'])) })).filter((c) => c.name.length >= 2);
  const inv = (invoices || []).filter((r) => String(r['Invoice No'] || '') && String(r.Status || '') !== 'Cancelled').map((r) => ({ no: String(r['Invoice No']), date: day(r['Invoice Date']),
    name: String(r.Customer || '').replace(/\s+/g, ' ').trim().slice(0, 160), contact: String(r.Contact || '').trim(), mobile: mob(r.Mobile), gstin: gst(r.GSTIN), total: amt(r['Invoice Total']), got: amt(r['Amount Received']) }));
  return { customers, invoices: inv };
}

// read at most once a minute; if the office cannot be read, Accounts goes on with what it has
let kept = null;
async function read(from) {
  if (kept && Date.now() - kept.at < 60000) return kept.data;
  try {
    const co = require('./circle-office'), gas = from || require('./gas');
    if (!(await co.moved())) return null;
    const d = await co.read(gas, ['Surya Saathi', 'Tax Invoices']);
    kept = { at: Date.now(), data: shape(co.objects(d['Surya Saathi'] || []), co.objects(d['Tax Invoices'] || [])) };
    return kept.data;
  } catch (e) { console.error('Accounts and Solar Circle:', String(e.message || e).slice(0, 160)); return kept ? kept.data : null; }
}

/** Which party a customer or an invoice of the app belongs to: by GSTIN, else by mobile, else by name. */
function finder(parties) {
  const g = new Map(), m = new Map(), n = new Map();
  for (const p of parties) { if (p.gstin) g.set(p.gstin, p); if (p.mobile && !m.has(p.mobile)) m.set(p.mobile, p); n.set(low(p.name), p); }
  return (c) => (c.gstin && g.get(c.gstin)) || (!c.gstin && c.mobile && m.get(c.mobile)) || n.get(low(c.name)) || (c.mobile && m.get(c.mobile)) || null;
}

/**
 * Makes sure each customer of the app is a party. A party that is already there (same GSTIN, mobile or name) is kept as it is;
 * only what it is missing (GSTIN, mobile, town) is filled in. Returns how many were added.
 */
async function sync(data) {
  data = data || await read();
  if (!data) return 0;
  const [parties] = await pool.query(`SELECT id, name, gstin, mobile, place FROM ${T('acc_parties')}`);
  let find = finder(parties), added = 0;
  const seen = new Set();
  for (const c of data.customers.concat(data.invoices.filter((i) => i.name.length >= 2))) {
    const key = c.gstin || c.mobile || low(c.name); if (seen.has(key)) continue; seen.add(key);
    try {
      const p = find(c);
      if (p && !(p.gstin && c.gstin && p.gstin !== c.gstin)) {
        const fill = {}; if (!p.gstin && c.gstin) { fill.gstin = c.gstin; fill.state = c.gstin.slice(0, 2); } if (!p.mobile && c.mobile) fill.mobile = c.mobile; if (!p.place && c.place) fill.place = c.place;
        if (Object.keys(fill).length) { await pool.query(`UPDATE ${T('acc_parties')} SET ${Object.keys(fill).map((k) => k + ' = ?').join(', ')}, updated_by = ?, updated_at = NOW() WHERE id = ?`, [...Object.values(fill), BY, p.id]); Object.assign(p, fill); }
        continue;
      }
      // a new party; a name another party already has (a different GSTIN) gets its town or mobile added, as Tally needs each name once
      let name = c.name; if (p || parties.some((x) => low(x.name) === low(name))) name = (c.name + ' (' + (c.place || c.mobile || c.gstin) + ')').slice(0, 160);
      if (parties.some((x) => low(x.name) === low(name))) continue;
      const row = { kind: 'Customer', name, gstin: c.gstin, mobile: c.mobile, place: c.place || '', state: c.gstin ? c.gstin.slice(0, 2) : '10', notes: ('B2B customer from the Solar Circle app' + (c.contact && low(c.contact) !== low(c.name) ? ' · ' + c.contact : '')).slice(0, 300) };
      if (!A.STATES[row.state]) row.state = '10';
      const cols = Object.keys(row);
      const [r] = await pool.query(`INSERT INTO ${T('acc_parties')} (${cols.join(', ')}, email, address, pincode, opening, created_by, created_at, updated_by, updated_at) VALUES (${cols.map(() => '?').join(', ')}, '', '', '', 0, ?, NOW(), ?, NOW())`, [...cols.map((k) => row[k]), BY, BY]);
      parties.push({ id: r.insertId, name, gstin: c.gstin, mobile: c.mobile, place: row.place }); find = finder(parties); added++;
    } catch (e) { console.error('Accounts party from the app:', c.name, String(e.message || e).slice(0, 120)); }
  }
  return added;
}

/** The app logins (Surya Saathi accounts) of each party: Map(party id -> [customer]). */
async function logins() {
  const out = new Map(), data = await read(); if (!data) return out;
  const [all] = await pool.query(`SELECT id, name, gstin, mobile FROM ${T('acc_parties')}`), find = finder(all);
  for (const c of data.customers) { const p = find(c); if (!c.mobile || !p || (p.gstin && c.gstin && p.gstin !== c.gstin)) continue; if (!out.has(p.id)) out.set(p.id, []); out.get(p.id).push(c); }
  return out;
}

/** The app's invoices of each party: Map(party id -> [invoice]). */
function byParty(parties, data) {
  const out = new Map(); if (!data) return out;
  const find = finder(parties);
  for (const i of data.invoices) { const p = find(i); if (!p) continue; if (!out.has(p.id)) out.set(p.id, []); out.get(p.id).push(i); }
  return out;
}
/** Adds the app's invoices and what was received against them to the rows of the Parties list. */
async function addTo(rows) {
  const data = await read(); if (!data) return rows;
  const [all] = await pool.query(`SELECT id, name, gstin, mobile FROM ${T('acc_parties')}`);
  const map = byParty(all, data);
  for (const r of rows) {
    const list = map.get(r.id) || []; if (!list.length) continue;
    const billed = list.reduce((a, i) => a + i.total, 0), got = list.reduce((a, i) => a + i.got, 0);
    r.app = list.length; r.billed = Number(r.billed) + billed; r.got = Number(r.got) + got; r.balance = Math.round((Number(r.balance) + billed - got) * 100) / 100;
  }
  return rows;
}
/** The lines the app's invoices add to one party's account: the invoice, and what was received against it. */
async function entries(partyId) {
  const data = await read(); if (!data) return [];
  const [all] = await pool.query(`SELECT id, name, gstin, mobile FROM ${T('acc_parties')}`);
  const out = [];
  for (const i of byParty(all, data).get(Number(partyId)) || []) {
    const link = '/circle/invoices?no=' + encodeURIComponent(i.no);
    out.push({ date: i.date, kind: 'Tax invoice (app)', no: i.no, link, dr: i.total, cr: 0 });
    if (i.got > 0) out.push({ date: i.date, kind: 'Received (app)', no: i.no, link, note: 'as entered on the app invoice', dr: 0, cr: i.got });
  }
  return out;
}

// once a minute, on any Accounts page, so the party lists on the quotation, invoice and payment forms have them too
let synced = 0;
async function keepUp() { if (Date.now() - synced < 60000) return; synced = Date.now(); try { await sync(); } catch (e) { console.error('Accounts and Solar Circle:', String(e.message || e).slice(0, 160)); } }

// ---- the cost estimates made in the app, shown in the Quotations list beside the web portal's own
const crypto = require('crypto');
const text = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 160);
/** The estimates log as plain rows, newest first. Two phones can give the same number, so the id also has the mobile and the phone. */
function estimatesOf(rows) {
  return (rows || []).filter((r) => String(r['Quotation No'] || '')).map((r) => ({
    id: crypto.createHash('sha1').update([r['Quotation No'], mob(r.Mobile), r['Device ID']].join('|')).digest('hex').slice(0, 12), app: true, status: 'App',
    at: r['Created On'] instanceof Date ? r['Created On'].getTime() : 0, date: day(r['Created On']), number: text(r['Quotation No'], 40), name: text(r['Surya Saathi Company'] || r['Contact Person']), contact: text(r['Contact Person']),
    mobile: mob(r.Mobile), gstin: gst(r.GSTIN), items: String(r.Items || '').split(/;\s+/).map((x) => text(x, 300)).filter(Boolean), taxable: amt(r['Sub Total']), gst: amt(r.GST), total: amt(r['Grand Total']), by: text(r['Made By']), special: text(r['Special Rates'], 500),
    doc: String(r['Estimate Data (app)'] || '') })).sort((a, b) => b.at - a.at);
}
async function readLog(lean) {
  const co = require('./circle-office');
  if (!(await co.moved())) return [];
  return estimatesOf(co.objects((await co.read(require('./gas'), ['Quotations Log'], lean))['Quotations Log'] || []));
}
let keptE = null;
/** { rows, failed }: every estimate of the app, read at most once a minute; failed when the office could not be read. */
async function estimates() {
  if (keptE && Date.now() - keptE.at < 60000) return { rows: keptE.rows, failed: false };
  try { keptE = { at: Date.now(), rows: await readLog(true) }; return { rows: keptE.rows, failed: false }; }
  catch (e) { console.error('Accounts and Solar Circle:', String(e.message || e).slice(0, 160)); return { rows: keptE ? keptE.rows : [], failed: true }; }
}
/** The estimates that fit the filters of the Quotations page. */
function pick(rows, f) {
  const q = low(f.q);
  return rows.filter((r) => (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to) && (!q || [r.number, r.name, r.contact, r.mobile, r.gstin, r.by].some((x) => low(x).includes(q))));
}
/** The party an estimate belongs to, or null; never one with a different GSTIN. */
function partyOf(e, parties) { const p = finder(parties)(e); return p && !(p.gstin && e.gstin && p.gstin !== e.gstin) ? p : null; }
/** One estimate with the item lines the app saved: [{ desc, hsn, qty, unit, rate, disc, gst }]; no lines when the app kept none. */
async function estimate(id) {
  const got = await estimates(); let e = got.rows.find((r) => r.id === id);
  if (!e) { if (got.failed) throw new Error('The app estimates cannot be read right now.'); return null; }
  // the everyday reading leaves out large cells, so a long estimate is read again in full
  if (!e.doc) e = (await readLog(false)).find((r) => r.id === id) || e;
  let lines = []; try { lines = JSON.parse(e.doc).lines || []; } catch (_) {}
  return Object.assign({}, e, { lines: lines.filter((l) => l && l.name).map((l) => ({ desc: text([l.name, l.spec].filter(Boolean).join(' '), 300), hsn: String(l.hsn || '').replace(/\D/g, '').slice(0, 8),
    qty: amt(l.qty), unit: A.unitOf(l.unit), rate: Math.round(amt(l.price) * 100) / 100, disc: '', gst: A.RATES.includes(Number(l.gst)) ? Number(l.gst) : 18 })) });
}

/** The app's customers just changed: read them again at the next look. */
const forget = () => { kept = null; synced = 0; };

module.exports = { logins, forget, estimatesOf, estimates, estimate, pick, partyOf, _setEstimates: (rows) => { keptE = rows ? { at: Date.now(), rows } : null; }, shape, sync, keepUp, addTo, entries, read, finder, _set: (data) => { kept = data ? { at: Date.now(), data } : null; } };
