'use strict';
// Accounts: parties, quotations (B2B and B2C), GST tax invoices, payments in and out, e-way bill details (NIC JSON for the
// portal's bulk upload) and the export of all of it for Tally. Amounts are kept in rupees with two decimals; the sums are
// worked out in paise so that nothing is ever off by a paisa.
const { pool, T, setting } = require('./db');

// ---------------------------------------------------------------- settings
const DEFAULTS = {
  name: 'AVIP Business Solutions LLP', addr1: 'AIIMS - Naubatpur New Nahar Road', addr2: 'Chirora', place: 'Patna', pincode: '801109', state: '10',
  gstin: '10ABNFA7064N1Z7', phone: '+91 92881 76289', email: 'support@avipsolar.in', web: 'avipsolar.in',
  bankName: '', bankAc: '', bankIfsc: '', bankBranch: '',
  invPrefix: 'AVB', quotePrefix: 'AVQ', rcptPrefix: 'RCT', payPrefix: 'PMT', roundOff: '1', quoteDays: '15',
  quoteTerms: 'Prices are valid till the date shown above.\nDelivery: within 7 days of confirmed order and payment.\nPayment: 100% in advance unless agreed in writing.\nWarranty as per the manufacturer\'s terms.',
  invTerms: 'Goods once sold will not be taken back.\nInterest at 18% a year is charged on payments made after the due date.\nSubject to Patna jurisdiction.',
  tallyCompany: '', tSales: 'Sales GST {rate}%', tSalesInter: 'Sales IGST {rate}%', tCgst: 'Output CGST', tSgst: 'Output SGST', tIgst: 'Output IGST', tRound: 'Round Off',
  tCash: 'Cash', banks: 'Bank Account', tDebtors: 'Sundry Debtors', tCreditors: 'Sundry Creditors',
};
const SETTING_KEYS = Object.keys(DEFAULTS);
async function settings() {
  let s = {}; try { s = JSON.parse((await setting('acc_settings')) || '{}') || {}; } catch (_) {}
  const out = Object.assign({}, DEFAULTS);
  for (const k of SETTING_KEYS) if (s[k] !== undefined && s[k] !== null) out[k] = String(s[k]);
  return out;
}
async function saveSettings(f) {
  const cur = await settings(), next = {};
  for (const k of SETTING_KEYS) next[k] = f[k] === undefined ? cur[k] : String(f[k]).replace(/\r/g, '').slice(0, k.endsWith('Terms') ? 1500 : 200).trim();
  for (const k of ['invPrefix', 'quotePrefix', 'rcptPrefix', 'payPrefix']) {
    next[k] = next[k].toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!/^[A-Z][A-Z0-9-]{0,5}$/.test(next[k])) throw new Error('A number prefix is 1 to 6 letters or digits, starting with a letter.');
  }
  if (new Set([next.invPrefix, next.quotePrefix, next.rcptPrefix, next.payPrefix]).size < 4) throw new Error('The four number prefixes must be different from one another.');
  if (next.invPrefix === 'AVS') throw new Error('AVS is the prefix of the solar project invoices. Choose another one for these invoices.');
  next.gstin = next.gstin.toUpperCase();
  if (!gstinOk(next.gstin)) throw new Error('The company GSTIN is not valid.');
  if (!/^\d{6}$/.test(next.pincode)) throw new Error('The company PIN code must have 6 digits.');
  if (!STATES[next.state]) throw new Error('Choose the company\'s state.');
  if (!/^[0-9]{1,3}$/.test(next.quoteDays)) next.quoteDays = '15';
  next.roundOff = next.roundOff === '0' ? '0' : '1';
  await setting('acc_settings', JSON.stringify(next));
  return next;
}
const banksOf = (s) => String(s.banks || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 10);
const companyLines = (s) => [s.addr1, s.addr2, [s.place, STATES[s.state] && STATES[s.state] + ' - ' + s.pincode].filter(Boolean).join(', ')].filter(Boolean);

// ---------------------------------------------------------------- GST basics
const STATES = { '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam',
  '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory' };
const UNITS = ['NOS', 'PCS', 'SET', 'MTR', 'KGS', 'BOX', 'ROL', 'PAC', 'UNT', 'OTH'];
/** The unit code for a unit as the price list and the app write it. */
const unitOf = (u) => { const x = String(u || '').toLowerCase(); return /^m(tr|eter|etre)?s?$/.test(x) ? 'MTR' : /^kg/.test(x) ? 'KGS' : /^set/.test(x) ? 'SET' : /^roll/.test(x) ? 'ROL' : /^box/.test(x) ? 'BOX' : /^(pc|pcs|piece)/.test(x) ? 'PCS' : 'NOS'; };
const RATES = [0, 0.25, 3, 5, 12, 18, 28];
const MODES = ['Cash', 'Bank transfer', 'UPI', 'Cheque'];

/** GSTIN: 15 characters, the right shape, and the last one the check character of the first 14. */
function gstinOk(g) {
  g = String(g || '').toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  const C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) { const p = C.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36); }
  return C[(36 - (sum % 36)) % 36] === g[14];
}

const paise = (x) => Math.round(Number(x || 0) * 100);
const rs = (p) => Math.round(p) / 100;
/** "1,99,000", "₹ 199000", "1990.50" → number; anything else → NaN. */
function num(v) { const s = String(v === undefined || v === null ? '' : v).replace(/[₹,\s]/g, ''); return s === '' ? NaN : Number(s); }

/**
 * The lines of a quotation or invoice worked out: taxable value, GST (split into equal CGST and SGST inside the state,
 * IGST otherwise), the totals, and the round-off to whole rupees. Rates may be typed with GST included (usual for B2C).
 * The tax of each line is in whole paise that halve evenly, so the CGST and SGST printed always add up.
 */
function compute(lines, o) {
  const intra = !!o.intra, incl = !!o.inclusive;
  const out = [];
  let taxable = 0, cgst = 0, sgst = 0, igst = 0;
  for (const l of lines) {
    const qty = Number(l.qty), rate = Number(l.rate), disc = Number(l.disc) || 0, g = Number(l.gst);
    const gross = Math.round(qty * rate * 100 * (1 - disc / 100));
    let tv, tax;
    if (incl) {
      tv = Math.round(gross / (1 + g / 100)); tax = gross - tv;
      if (intra && tax % 2) { tv += 1; tax -= 1; }
    } else {
      tv = gross; tax = intra ? 2 * Math.round(tv * g / 200) : Math.round(tv * g / 100);
    }
    const c = intra ? tax / 2 : 0, i = intra ? 0 : tax;
    taxable += tv; cgst += c; sgst += c; igst += i;
    out.push(Object.assign({}, l, { qty, rate, disc, gst: g, taxable: rs(tv), cgst: rs(c), sgst: rs(c), igst: rs(i), amount: rs(tv + tax) }));
  }
  const sum = taxable + cgst + sgst + igst;
  const total = o.roundOff === false ? sum : Math.round(sum / 100) * 100;
  return { lines: out, taxable: rs(taxable), cgst: rs(cgst), sgst: rs(sgst), igst: rs(igst), roundOff: rs(total - sum), total: rs(total) };
}

/** The HSN-wise summary printed under a B2B invoice (and used for the e-way bill's main HSN). */
function hsnSummary(lines) {
  const m = new Map();
  for (const l of lines) {
    const k = (l.hsn || '-') + '|' + l.gst;
    const r = m.get(k) || { hsn: l.hsn || '-', gst: l.gst, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    r.taxable += paise(l.taxable); r.cgst += paise(l.cgst); r.sgst += paise(l.sgst); r.igst += paise(l.igst); m.set(k, r);
  }
  return [...m.values()].map((r) => ({ hsn: r.hsn, gst: r.gst, taxable: rs(r.taxable), cgst: rs(r.cgst), sgst: rs(r.sgst), igst: rs(r.igst) }));
}

const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const isDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !isNaN(Date.parse(x));
/** April 2026 to March 2027 is "26-27". */
const fyOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7), a = m >= 4 ? y : y - 1; return String(a).slice(2) + '-' + String(a + 1).slice(2); };
const fyRange = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7), a = m >= 4 ? y : y - 1; return [a + '-04-01', (a + 1) + '-03-31']; };
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const clean = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n || 200);
const one = (s, n) => clean(s, n).replace(/\s+/g, ' ');

// ---------------------------------------------------------------- parties
const KINDS = ['Customer', 'Franchisee', 'Supplier', 'Both']; // a franchisee is a customer who gets the franchisee rate of the price list
function partyIn(f) {
  const p = {
    kind: KINDS.includes(f.kind) ? f.kind : 'Customer', name: one(f.name, 160), gstin: one(f.gstin, 15).toUpperCase().replace(/\s/g, ''),
    mobile: String(f.mobile || '').replace(/\D/g, '').slice(-10), email: one(f.email, 120).toLowerCase(), address: clean(f.address, 300).replace(/\n+/g, ', '),
    place: one(f.place, 80), pincode: String(f.pincode || '').replace(/\D/g, '').slice(0, 6), state: String(f.state || '').slice(0, 2),
    opening: f.opening === undefined || f.opening === '' ? 0 : num(f.opening), notes: clean(f.notes, 300),
  };
  if (p.name.length < 2) throw new Error('Enter the party\'s name.');
  if (p.gstin && !gstinOk(p.gstin)) throw new Error('The GSTIN ' + p.gstin + ' is not valid. Check it, or leave it blank for an unregistered party.');
  if (p.gstin) p.state = p.gstin.slice(0, 2);
  if (!STATES[p.state]) throw new Error('Choose the party\'s state.');
  if (p.mobile && p.mobile.length !== 10) throw new Error('The mobile number must have 10 digits.');
  if (p.pincode && p.pincode.length !== 6) throw new Error('The PIN code must have 6 digits.');
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) throw new Error('The email address is not valid.');
  if (!isFinite(p.opening)) throw new Error('The opening balance is not a number.');
  p.opening = rs(paise(p.opening));
  return p;
}
async function parties(o) {
  o = o || {};
  const [rows] = await pool.query(`SELECT p.*,
      (SELECT COALESCE(SUM(total),0) FROM ${T('acc_docs')} d WHERE d.party_id = p.id AND d.kind = 'invoice' AND d.status <> 'Cancelled') AS billed,
      (SELECT COALESCE(SUM(amount),0) FROM ${T('acc_payments')} m WHERE m.party_id = p.id AND m.dir = 'in' AND m.status <> 'Cancelled') AS got,
      (SELECT COALESCE(SUM(amount),0) FROM ${T('acc_payments')} m WHERE m.party_id = p.id AND m.dir = 'out' AND m.status <> 'Cancelled') AS paid
    FROM ${T('acc_parties')} p ORDER BY p.name`);
  for (const r of rows) r.balance = rs(paise(r.opening) + paise(r.billed) - paise(r.got) + paise(r.paid));
  const q = String(o.q || '').toLowerCase();
  return rows.filter((r) => (!o.kind || r.kind === o.kind || (r.kind === 'Both' && o.kind !== 'Franchisee')) && (!q || [r.name, r.gstin, r.mobile, r.place, o.words ? o.words(r.id) : ''].join(' ').toLowerCase().includes(q)));
}
async function party(id) { const [[r]] = await pool.query(`SELECT * FROM ${T('acc_parties')} WHERE id = ?`, [Number(id) || 0]); return r || null; }
async function saveParty(f, by) {
  const p = partyIn(f), id = Number(f.id) || 0;
  if (p.gstin) {
    const [[same]] = await pool.query(`SELECT id, name FROM ${T('acc_parties')} WHERE gstin = ? AND id <> ?`, [p.gstin, id]);
    if (same) throw new Error(`GSTIN ${p.gstin} already belongs to ${same.name}.`);
  }
  const [[dup]] = await pool.query(`SELECT id FROM ${T('acc_parties')} WHERE name = ? AND id <> ?`, [p.name, id]);
  if (dup) throw new Error(`A party named "${p.name}" already exists. Use a slightly different name (for example add the town), because Tally needs each name once.`);
  const cols = ['kind', 'name', 'gstin', 'mobile', 'email', 'address', 'place', 'pincode', 'state', 'opening', 'notes'];
  if (f.app_form) { cols.push('app_hide'); p.app_hide = f.app_show ? 0 : 1; } // the tick box "Show in the app"
  if (id) {
    const [r] = await pool.query(`UPDATE ${T('acc_parties')} SET ${cols.map((c) => c + ' = ?').join(', ')}, updated_by = ?, updated_at = NOW() WHERE id = ?`, [...cols.map((c) => p[c]), by, id]);
    if (!r.affectedRows) throw new Error('This party is not in the list.');
    return id;
  }
  const [r] = await pool.query(`INSERT INTO ${T('acc_parties')} (${cols.join(', ')}, created_by, created_at, updated_by, updated_at) VALUES (${cols.map(() => '?').join(', ')}, ?, NOW(), ?, NOW())`, [...cols.map((c) => p[c]), by, by]);
  return r.insertId;
}
/** The party a quotation or invoice form names: the one picked from the list, or one with the same GSTIN or name, or a new one. */
async function partyFromForm(f, by, conn) {
  const db = conn || pool;
  const p = partyIn({ kind: f.p_kind, name: f.p_name, gstin: f.p_gstin, mobile: f.p_mobile, email: f.p_email, address: f.p_address, place: f.p_place, pincode: f.p_pincode, state: f.p_state });
  let row = null;
  if (Number(f.party_id)) { const [[r]] = await db.query(`SELECT * FROM ${T('acc_parties')} WHERE id = ?`, [Number(f.party_id)]); if (r && r.name === p.name) row = r; }
  if (!row && p.gstin) { const [[r]] = await db.query(`SELECT * FROM ${T('acc_parties')} WHERE gstin = ?`, [p.gstin]); row = r || null; }
  if (!row) { const [[r]] = await db.query(`SELECT * FROM ${T('acc_parties')} WHERE name = ?`, [p.name]); row = r || null; }
  if (row) {
    // the type chosen on the form is saved only for the party picked from the list, not for one merely found by its GSTIN or name
    if (Number(f.party_id) === row.id && KINDS.includes(f.p_kind) && f.p_kind !== row.kind) {
      await db.query(`UPDATE ${T('acc_parties')} SET kind = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [f.p_kind, by, row.id]); row.kind = f.p_kind;
    }
    // details typed on the form fill what the party's record is missing; nothing it already has is overwritten
    const fill = {};
    for (const k of ['gstin', 'mobile', 'email', 'address', 'place', 'pincode']) if (!row[k] && p[k]) fill[k] = p[k];
    if (fill.gstin) fill.state = fill.gstin.slice(0, 2);
    if (Object.keys(fill).length) await db.query(`UPDATE ${T('acc_parties')} SET ${Object.keys(fill).map((k) => k + ' = ?').join(', ')}, updated_by = ?, updated_at = NOW() WHERE id = ?`, [...Object.values(fill), by, row.id]);
    if (row.gstin && p.gstin && row.gstin !== p.gstin) throw new Error(`${row.name} is saved with GSTIN ${row.gstin}. Correct the party first if it has changed.`);
    // what goes on the document: the form's details, and the party's saved ones where the form left a box empty
    const snap = {}; for (const k of ['name', 'gstin', 'mobile', 'email', 'address', 'place', 'pincode', 'state']) snap[k] = p[k] || row[k] || '';
    snap.kind = row.kind; snap.gstin = row.gstin || p.gstin; if (snap.gstin) snap.state = snap.gstin.slice(0, 2); else snap.state = p.state || row.state;
    return Object.assign({}, row, fill, { snapshot: snap });
  }
  const cols = ['kind', 'name', 'gstin', 'mobile', 'email', 'address', 'place', 'pincode', 'state', 'opening', 'notes'];
  const [r] = await db.query(`INSERT INTO ${T('acc_parties')} (${cols.join(', ')}, created_by, created_at, updated_by, updated_at) VALUES (${cols.map(() => '?').join(', ')}, ?, NOW(), ?, NOW())`, [...cols.map((c) => p[c]), by, by]);
  return Object.assign({ id: r.insertId }, p, { snapshot: p });
}
/** The party's account: opening balance, invoices, money in and out, with the running balance (+ they owe us). `extra`: lines from elsewhere (the app's invoices). */
async function statement(id, from, to, extra) {
  const p = await party(id); if (!p) return null;
  const [docs] = await pool.query(`SELECT id, number, date, total, status FROM ${T('acc_docs')} WHERE party_id = ? AND kind = 'invoice' AND status <> 'Cancelled'`, [p.id]);
  const [pays] = await pool.query(`SELECT id, number, date, amount, dir, mode, ref, doc_id FROM ${T('acc_payments')} WHERE party_id = ? AND status <> 'Cancelled'`, [p.id]);
  const all = [].concat(docs.map((d) => ({ date: d.date, kind: 'Tax invoice', no: d.number, link: '/accounts/invoices/view?id=' + d.id, dr: d.total, cr: 0 })),
    pays.map((m) => ({ date: m.date, kind: m.dir === 'in' ? 'Payment in' : 'Payment out', no: m.number, link: '/accounts/payments/view?id=' + m.id, note: [m.mode, m.ref].filter(Boolean).join(' · '),
      dr: m.dir === 'out' ? m.amount : 0, cr: m.dir === 'in' ? m.amount : 0 })), extra || [])
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind < b.kind ? -1 : 1));
  let bal = paise(p.opening);
  const before = all.filter((x) => from && x.date < from); for (const x of before) bal += paise(x.dr) - paise(x.cr);
  const opening = rs(bal), rows = [];
  for (const x of all.filter((y) => (!from || y.date >= from) && (!to || y.date <= to))) { bal += paise(x.dr) - paise(x.cr); rows.push(Object.assign(x, { balance: rs(bal) })); }
  return { party: p, opening, rows, closing: rs(bal) };
}

// ---------------------------------------------------------------- quotations and invoices
/** A number from the series, one after the other within the financial year: AVB/26-27/001. Taken inside the caller's transaction. */
async function nextNumber(conn, prefix, date) {
  const key = prefix + '/' + fyOf(date) + '/';
  await conn.query(`INSERT INTO ${T('acc_counters')} (k, n) VALUES (?, 1) ON DUPLICATE KEY UPDATE n = LAST_INSERT_ID(n + 1)`, [key]);
  const [[r]] = await conn.query(`SELECT n FROM ${T('acc_counters')} WHERE k = ?`, [key]);
  return key + String(r.n).padStart(3, '0');
}

function linesIn(f) {
  const n = Math.min(Number(f.n) || 0, 60), lines = [];
  for (let i = 0; i < n; i++) {
    const g = (k) => f['l' + i + '_' + k];
    const desc = clean(g('desc'), 300).replace(/\n+/g, ' '), qty = num(g('qty')), rate = num(g('rate'));
    if (!desc && !(qty > 0) && !(rate > 0)) continue;
    const at = 'Line ' + (lines.length + 1) + ': ';
    if (desc.length < 2) throw new Error(at + 'describe the item.');
    if (!(qty > 0 && qty <= 1e7)) throw new Error(at + 'the quantity is not valid.');
    if (!(rate >= 0 && rate <= 1e9)) throw new Error(at + 'the rate is not valid.');
    const disc = g('disc') === '' || g('disc') === undefined ? 0 : num(g('disc'));
    if (!(disc >= 0 && disc < 100)) throw new Error(at + 'the discount must be between 0 and 100%.');
    const gst = num(g('gst')); if (!RATES.includes(gst)) throw new Error(at + 'choose the GST rate.');
    const hsn = String(g('hsn') || '').replace(/\s/g, '');
    if (hsn && !/^\d{4}(\d{2})?(\d{2})?$/.test(hsn)) throw new Error(at + 'the HSN/SAC code must have 4, 6 or 8 digits.');
    const unit = UNITS.includes(g('unit')) ? g('unit') : 'NOS';
    lines.push({ desc, hsn, qty: Math.round(qty * 1000) / 1000, unit, rate: Math.round(rate * 100) / 100, disc: Math.round(disc * 100) / 100, gst });
  }
  if (!lines.length) throw new Error('Add at least one item.');
  return lines;
}

/** Everything a quotation or invoice form says, checked; with the sums. No party is created here. */
async function docIn(kind, f) {
  const s = await settings();
  const date = isDay(f.date) ? f.date : '';
  if (!date) throw new Error('Choose the date.');
  if (date > today()) throw new Error('The date cannot be in the future.');
  const lines = linesIn(f);
  if (kind === 'invoice') { const i = lines.findIndex((l) => !l.hsn); if (i >= 0) throw new Error('Line ' + (i + 1) + ': a tax invoice needs the HSN/SAC code of each item.'); }
  const b2b = f.btype === 'B2B';
  const gstin = one(f.p_gstin, 15).toUpperCase().replace(/\s/g, '');
  if (b2b && !gstin) throw new Error('A B2B ' + (kind === 'quote' ? 'quotation' : 'invoice') + ' needs the buyer\'s GSTIN. For a buyer without GSTIN choose B2C.');
  if (gstin && !gstinOk(gstin)) throw new Error('The GSTIN ' + gstin + ' is not valid.');
  const pos = gstin ? gstin.slice(0, 2) : String(f.pos || f.p_state || s.state).slice(0, 2);
  if (!STATES[pos]) throw new Error('Choose the place of supply.');
  const inclusive = f.inclusive === '1';
  const c = compute(lines, { intra: pos === s.state, inclusive, roundOff: s.roundOff !== '0' });
  if (!(c.total > 0)) throw new Error('The total must be more than zero.');
  const d = { kind, date, b2b: gstin ? 1 : 0, pos, inclusive: inclusive ? 1 : 0, c, notes: clean(f.notes, 500), terms: clean(f.terms, 1500), ref: one(f.ref, 60),
    valid_till: kind === 'quote' ? (isDay(f.valid_till) ? f.valid_till : addDays(date, Number(s.quoteDays) || 15)) : null,
    po_no: one(f.po_no, 40), po_date: isDay(f.po_date) ? f.po_date : null, due_date: isDay(f.due_date) ? f.due_date : null, from_quote: Number(f.from_quote) || null };
  if (kind === 'quote' && d.valid_till < date) throw new Error('"Valid till" cannot be before the quotation date.');
  if (!/^[0-9A-Za-z-]{8,60}$/.test(d.ref)) throw new Error('This form is out of date. Open it again.');
  return d;
}

const DOC_COLS = ['kind', 'number', 'date', 'party_id', 'party', 'b2b', 'pos', 'inclusive', 'items', 'taxable', 'cgst', 'sgst', 'igst', 'round_off', 'total', 'status',
  'valid_till', 'po_no', 'po_date', 'due_date', 'from_quote', 'notes', 'terms', 'ref', 'created_by', 'created_at', 'updated_by', 'updated_at'];
function rowOut(r) {
  if (!r) return null;
  const j = (x, d) => { if (x === null || x === undefined || x === '') return d; if (typeof x === 'object') return x; try { const y = JSON.parse(x); return y === null ? d : y; } catch (_) { return d; } };
  return Object.assign({}, r, { party: j(r.party, {}), lines: j(r.items, []), ewb: j(r.ewb, null), log: j(r.log, []) });
}

/** Makes a quotation or a tax invoice. The same form sent twice (ref) gives the same one, never a second. */
async function createDoc(kind, f, by) {
  const d = await docIn(kind, f);
  const s = await settings();
  const [[same]] = await pool.query(`SELECT id FROM ${T('acc_docs')} WHERE ref = ?`, [d.ref]);
  if (same) return same.id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (kind === 'invoice') {
      // invoices of a series stay in date order: none may be dated before the last one already made
      const [lo, hi] = fyRange(d.date);
      const [[last]] = await conn.query(`SELECT MAX(date) d FROM ${T('acc_docs')} WHERE kind = 'invoice' AND date BETWEEN ? AND ? FOR UPDATE`, [lo, hi]);
      if (last && last.d && d.date < last.d) throw new Error(`The last invoice of this financial year is dated ${last.d.split('-').reverse().join('-')}. A new one cannot be dated earlier.`);
    }
    const pt = await partyFromForm(f, by, conn);
    const number = await nextNumber(conn, kind === 'quote' ? s.quotePrefix : s.invPrefix, d.date);
    const row = { kind, number, date: d.date, party_id: pt.id, party: JSON.stringify(pt.snapshot), b2b: d.b2b, pos: d.pos, inclusive: d.inclusive, items: JSON.stringify(d.c.lines),
      taxable: d.c.taxable, cgst: d.c.cgst, sgst: d.c.sgst, igst: d.c.igst, round_off: d.c.roundOff, total: d.c.total, status: kind === 'quote' ? 'Open' : 'Issued',
      valid_till: d.valid_till, po_no: d.po_no, po_date: d.po_date, due_date: d.due_date, from_quote: d.from_quote, notes: d.notes, terms: d.terms, ref: d.ref,
      created_by: by, created_at: new Date(), updated_by: by, updated_at: new Date() };
    const [r] = await conn.query(`INSERT INTO ${T('acc_docs')} (${DOC_COLS.join(', ')}) VALUES (${DOC_COLS.map(() => '?').join(', ')})`, DOC_COLS.map((c) => row[c]));
    if (kind === 'invoice' && d.from_quote) await conn.query(`UPDATE ${T('acc_docs')} SET status = 'Converted', converted_to = ?, updated_by = ?, updated_at = NOW() WHERE id = ? AND kind = 'quote'`, [number, by, d.from_quote]);
    await conn.commit();
    return r.insertId;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

/** Corrects a quotation, or an invoice that has no IRN or e-way bill yet. The number stays; the earlier values go in the log. */
async function editDoc(id, f, by) {
  const old = await doc(id);
  if (!old) throw new Error('Not in the list.');
  if (old.status === 'Cancelled') throw new Error('A cancelled one cannot be edited.');
  if (old.kind === 'quote' && old.status === 'Converted') throw new Error('This quotation is already a tax invoice. Edit the invoice instead.');
  if (old.kind === 'invoice' && (old.irn || old.ewb_no)) throw new Error('This invoice has an IRN or e-way bill. Cancel those on the government portal and issue a credit note instead of editing it.');
  const d = await docIn(old.kind, Object.assign({}, f, { ref: old.ref }));
  if (old.kind === 'invoice' && fyOf(d.date) !== old.number.split('/')[1]) throw new Error('The date must stay in the financial year of the number (' + old.number.split('/')[1] + ').');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const pt = await partyFromForm(f, by, conn);
    const log = old.log.concat([{ at: new Date().toISOString(), by, was: { date: old.date, party: old.party.name, total: old.total, lines: old.lines.length } }]).slice(-30);
    await conn.query(`UPDATE ${T('acc_docs')} SET date = ?, party_id = ?, party = ?, b2b = ?, pos = ?, inclusive = ?, items = ?, taxable = ?, cgst = ?, sgst = ?, igst = ?, round_off = ?, total = ?,
      valid_till = ?, po_no = ?, po_date = ?, due_date = ?, notes = ?, terms = ?, log = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`,
    [d.date, pt.id, JSON.stringify(pt.snapshot), d.b2b, d.pos, d.inclusive, JSON.stringify(d.c.lines), d.c.taxable, d.c.cgst, d.c.sgst, d.c.igst, d.c.roundOff, d.c.total,
      d.valid_till, d.po_no, d.po_date, d.due_date, d.notes, d.terms, JSON.stringify(log), by, old.id]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return old.id;
}
async function cancelDoc(id, by, reason) {
  const d = await doc(id); if (!d) throw new Error('Not in the list.');
  if (d.status === 'Cancelled') return d.id;
  if (d.kind === 'invoice') {
    const [[p]] = await pool.query(`SELECT COUNT(*) n FROM ${T('acc_payments')} WHERE doc_id = ? AND status <> 'Cancelled'`, [d.id]);
    if (p.n) throw new Error('Payments are recorded against this invoice. Cancel those payments first, or record them against the party without the invoice.');
  }
  const log = d.log.concat([{ at: new Date().toISOString(), by, cancelled: clean(reason, 200) }]);
  await pool.query(`UPDATE ${T('acc_docs')} SET status = 'Cancelled', log = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [JSON.stringify(log), by, d.id]);
  return d.id;
}
async function setQuoteStatus(id, status, by) {
  if (!['Open', 'Accepted', 'Lost'].includes(status)) throw new Error('Unknown status.');
  const [r] = await pool.query(`UPDATE ${T('acc_docs')} SET status = ?, updated_by = ?, updated_at = NOW() WHERE id = ? AND kind = 'quote' AND status IN ('Open','Accepted','Lost')`, [status, by, Number(id) || 0]);
  if (!r.affectedRows) throw new Error('This quotation cannot be changed now.');
}
async function doc(id) { const [[r]] = await pool.query(`SELECT * FROM ${T('acc_docs')} WHERE id = ?`, [Number(id) || 0]); return rowOut(r); }
async function docs(kind, o) {
  o = o || {};
  const w = ['kind = ?'], a = [kind];
  if (isDay(o.from)) { w.push('date >= ?'); a.push(o.from); }
  if (isDay(o.to)) { w.push('date <= ?'); a.push(o.to); }
  if (o.status) { w.push('status = ?'); a.push(o.status); }
  if (o.party) { w.push('party_id = ?'); a.push(Number(o.party) || 0); }
  if (o.q) { w.push('(number LIKE ? OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(party, "$.name"))) LIKE LOWER(?) OR JSON_UNQUOTE(JSON_EXTRACT(party, "$.mobile")) LIKE ? OR JSON_UNQUOTE(JSON_EXTRACT(party, "$.gstin")) LIKE UPPER(?) OR created_by LIKE ?)'); const l = '%' + String(o.q).replace(/[\\%_]/g, (c) => '\\' + c) + '%'; a.push(l, l, l, l, l); }
  const [rows] = await pool.query(`SELECT d.*, (SELECT COALESCE(SUM(amount),0) FROM ${T('acc_payments')} m WHERE m.doc_id = d.id AND m.status <> 'Cancelled' AND m.dir = 'in') AS received
    FROM ${T('acc_docs')} d WHERE ${w.join(' AND ')} ORDER BY date DESC, id DESC LIMIT 2000`, a);
  return rows.map(rowOut);
}
async function received(id) { const [[r]] = await pool.query(`SELECT COALESCE(SUM(amount),0) s FROM ${T('acc_payments')} WHERE doc_id = ? AND dir = 'in' AND status <> 'Cancelled'`, [Number(id) || 0]); return Number(r.s); }
async function setIrn(id, f, by) {
  const d = await doc(id); if (!d || d.kind !== 'invoice' || d.status === 'Cancelled') throw new Error('Not an open invoice.');
  const irn = one(f.irn, 64).toLowerCase(), ack = one(f.ack_no, 30), ackd = isDay(f.ack_date) ? f.ack_date : null;
  if (irn && !/^[0-9a-f]{64}$/.test(irn)) throw new Error('The IRN has 64 letters and digits (0-9, a-f).');
  if (ack && !/^\d{10,20}$/.test(ack)) throw new Error('The Ack No has only digits.');
  await pool.query(`UPDATE ${T('acc_docs')} SET irn = ?, ack_no = ?, ack_date = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [irn || null, ack || null, ackd, by, d.id]);
}

// ---------------------------------------------------------------- payments in and out
async function createPayment(f, by) {
  const s = await settings();
  const dir = f.dir === 'out' ? 'out' : 'in';
  const date = isDay(f.date) ? f.date : ''; if (!date) throw new Error('Choose the date.');
  if (date > today()) throw new Error('The date cannot be in the future.');
  const amount = num(f.amount); if (!(amount > 0 && amount < 1e10)) throw new Error('Enter the amount.');
  const mode = MODES.includes(f.mode) ? f.mode : ''; if (!mode) throw new Error('Choose how the money was ' + (dir === 'in' ? 'received.' : 'paid.'));
  const banks = banksOf(s), bank = mode === 'Cash' ? s.tCash : (banks.includes(f.bank) ? f.bank : banks[0] || 'Bank Account');
  const ref = one(f.ref, 60), notes = clean(f.notes, 300), formRef = one(f.form_ref, 60);
  if (!/^[0-9A-Za-z-]{8,60}$/.test(formRef)) throw new Error('This form is out of date. Open it again.');
  const p = await party(f.party_id); if (!p) throw new Error('Choose the party.');
  let docId = null;
  if (dir === 'in' && Number(f.doc_id)) {
    const d = await doc(f.doc_id);
    if (!d || d.kind !== 'invoice' || d.status === 'Cancelled' || d.party_id !== p.id) throw new Error('That invoice is not an open invoice of this party.');
    const due = rs(paise(d.total) - paise(await received(d.id)));
    if (paise(amount) > paise(due)) throw new Error(`Only ₹${due.toLocaleString('en-IN')} is due on ${d.number}. Record the rest without choosing an invoice.`);
    docId = d.id;
  }
  const [[same]] = await pool.query(`SELECT id FROM ${T('acc_payments')} WHERE form_ref = ?`, [formRef]);
  if (same) return same.id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const number = await nextNumber(conn, dir === 'in' ? s.rcptPrefix : s.payPrefix, date);
    const [r] = await conn.query(`INSERT INTO ${T('acc_payments')} (dir, number, date, party_id, amount, mode, bank, ref, doc_id, notes, status, form_ref, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,'Done',?,?,NOW())`, [dir, number, date, p.id, rs(paise(amount)), mode, bank, ref, docId, notes, formRef, by]);
    await conn.commit();
    return r.insertId;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}
async function payment(id) {
  const [[r]] = await pool.query(`SELECT m.*, p.name party_name, p.gstin party_gstin, p.address party_address, p.mobile party_mobile, d.number doc_no FROM ${T('acc_payments')} m
    JOIN ${T('acc_parties')} p ON p.id = m.party_id LEFT JOIN ${T('acc_docs')} d ON d.id = m.doc_id WHERE m.id = ?`, [Number(id) || 0]);
  return r || null;
}
async function payments(o) {
  o = o || {};
  const w = ['1=1'], a = [];
  if (o.dir === 'in' || o.dir === 'out') { w.push('m.dir = ?'); a.push(o.dir); }
  if (isDay(o.from)) { w.push('m.date >= ?'); a.push(o.from); }
  if (isDay(o.to)) { w.push('m.date <= ?'); a.push(o.to); }
  if (o.party) { w.push('m.party_id = ?'); a.push(Number(o.party) || 0); }
  const [rows] = await pool.query(`SELECT m.*, p.name party_name, p.gstin party_gstin, d.number doc_no FROM ${T('acc_payments')} m JOIN ${T('acc_parties')} p ON p.id = m.party_id
    LEFT JOIN ${T('acc_docs')} d ON d.id = m.doc_id WHERE ${w.join(' AND ')} ORDER BY m.date DESC, m.id DESC LIMIT 2000`, a);
  return rows;
}
async function cancelPayment(id, by, reason) {
  const [r] = await pool.query(`UPDATE ${T('acc_payments')} SET status = 'Cancelled', notes = CONCAT(COALESCE(notes,''), ?) WHERE id = ? AND status <> 'Cancelled'`,
    [` [Cancelled by ${by} on ${today()}${reason ? ': ' + clean(reason, 150) : ''}]`, Number(id) || 0]);
  if (!r.affectedRows) throw new Error('This payment is already cancelled or not in the list.');
}

// ---------------------------------------------------------------- e-way bills
const EWB_MODES = { 1: 'Road', 2: 'Rail', 3: 'Air', 4: 'Ship' };
function ewbIn(f, d, s) {
  const e = {
    mode: EWB_MODES[f.mode] ? String(f.mode) : '1', distance: Math.round(num(f.distance)), vehicleNo: String(f.vehicleNo || '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
    vehicleType: f.vehicleType === 'O' ? 'O' : 'R', transporterId: one(f.transporterId, 15).toUpperCase(), transporterName: one(f.transporterName, 100),
    transDocNo: one(f.transDocNo, 15), transDocDate: isDay(f.transDocDate) ? f.transDocDate : '',
    fromPincode: String(f.fromPincode || s.pincode).replace(/\D/g, ''), fromPlace: one(f.fromPlace || s.place, 50),
    toPincode: String(f.toPincode || '').replace(/\D/g, ''), toPlace: one(f.toPlace, 50), toAddr: one(f.toAddr, 120),
  };
  if (!(e.distance >= 0 && e.distance <= 4000)) throw new Error('The distance is in km, 0 to 4000 (0 lets the portal work it out from the PIN codes).');
  if (!/^\d{6}$/.test(e.fromPincode) || !/^\d{6}$/.test(e.toPincode)) throw new Error('Both PIN codes need 6 digits.');
  if (e.mode === '1' && !e.vehicleNo && !e.transporterId) throw new Error('By road, give the vehicle number, or the transporter ID if the transporter will add the vehicle.');
  if (e.vehicleNo && !/^[A-Z]{2}[0-9A-Z]{1,3}[A-Z]{0,3}[0-9]{4}$/.test(e.vehicleNo) && !/^TMP/.test(e.vehicleNo)) throw new Error('The vehicle number does not look right (for example BR01AB1234).');
  if (e.mode !== '1' && (!e.transDocNo || !e.transDocDate)) throw new Error('By rail, air or ship, give the transport document number and date.');
  if (e.transDocDate && e.transDocDate < d.date) throw new Error('The transport document date cannot be before the invoice date.');
  if (e.transporterId && !/^[0-9A-Z]{15}$/.test(e.transporterId)) throw new Error('The transporter ID is the 15-character GSTIN or TRANSIN of the transporter.');
  return e;
}
async function saveEwb(id, f, by) {
  const d = await doc(id); if (!d || d.kind !== 'invoice' || d.status === 'Cancelled') throw new Error('Not an open invoice.');
  const s = await settings();
  const e = ewbIn(f, d, s);
  await pool.query(`UPDATE ${T('acc_docs')} SET ewb = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [JSON.stringify(e), by, d.id]);
}
async function setEwbNo(id, f, by) {
  const d = await doc(id); if (!d || d.kind !== 'invoice') throw new Error('Not an invoice.');
  const no = String(f.ewb_no || '').replace(/\D/g, ''), date = isDay(f.ewb_date) ? f.ewb_date : null, valid = isDay(f.ewb_valid) ? f.ewb_valid : null;
  if (no && no.length !== 12) throw new Error('The e-way bill number has 12 digits.');
  if (no && !date) throw new Error('Give the date the e-way bill was generated.');
  await pool.query(`UPDATE ${T('acc_docs')} SET ewb_no = ?, ewb_date = ?, ewb_valid = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [no || null, no ? date : null, no ? valid : null, by, d.id]);
}
const dmySlash = (d) => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
/** The e-way bill portal's bulk-generation JSON (ewaybillgst.gov.in → e-Waybill → Generate Bulk) for one or more invoices. */
function ewbJson(list, s) {
  const unitOf = (u) => (u === 'PCS' ? 'PCS' : UNITS.includes(u) ? u : 'OTH');
  return {
    version: '1.0.0621',
    billLists: list.map(({ d, e }) => {
      const p = d.party, intra = d.pos === s.state;
      const top = hsnSummary(d.lines).sort((a, b) => b.taxable - a.taxable)[0] || {};
      return {
        userGstin: s.gstin, supplyType: 'O', subSupplyType: 1, subSupplyDesc: '', docType: 'INV', docNo: d.number, docDate: dmySlash(d.date), transactionType: 1,
        fromGstin: s.gstin, fromTrdName: s.name, fromAddr1: s.addr1, fromAddr2: s.addr2, fromPlace: e.fromPlace, fromPincode: Number(e.fromPincode), fromStateCode: Number(s.state), actFromStateCode: Number(s.state),
        toGstin: p.gstin || 'URP', toTrdName: p.name, toAddr1: (e.toAddr || p.address || '').slice(0, 120), toAddr2: '', toPlace: e.toPlace || p.place || '', toPincode: Number(e.toPincode),
        toStateCode: Number(d.pos), actToStateCode: Number(d.pos),
        totalValue: Number(d.taxable), cgstValue: Number(d.cgst), sgstValue: Number(d.sgst), igstValue: Number(d.igst), cessValue: 0, cessNonAdvolValue: 0, OthValue: Number(d.round_off), totInvValue: Number(d.total),
        transMode: Number(e.mode), transDistance: String(e.distance), transporterName: e.transporterName, transporterId: e.transporterId, transDocNo: e.transDocNo, transDocDate: dmySlash(e.transDocDate),
        vehicleNo: e.vehicleNo, vehicleType: e.vehicleType, mainHsnCode: Number(top.hsn) || 0,
        itemList: d.lines.map((l, i) => ({ itemNo: i + 1, productName: l.desc.slice(0, 100), productDesc: l.desc.slice(0, 100), hsnCode: Number(l.hsn) || 0, quantity: l.qty, qtyUnit: unitOf(l.unit),
          taxableAmount: l.taxable, sgstRate: intra ? l.gst / 2 : 0, cgstRate: intra ? l.gst / 2 : 0, igstRate: intra ? 0 : l.gst, cessRate: 0, cessNonAdvol: 0 })),
      };
    }),
  };
}

// ---------------------------------------------------------------- Tally
const xe = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const tdate = (d) => String(d).slice(0, 10).replace(/-/g, '');
const amt = (x) => (Math.round(Number(x) * 100) / 100).toFixed(2);
const rateLabel = (r) => String(Number(r));
function envelope(report, s, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE>\n <HEADER>\n  <TALLYREQUEST>Import Data</TALLYREQUEST>\n </HEADER>\n <BODY>\n  <IMPORTDATA>\n   <REQUESTDESC>\n    <REPORTNAME>${report}</REPORTNAME>\n` +
    (s.tallyCompany ? `    <STATICVARIABLES>\n     <SVCURRENTCOMPANY>${xe(s.tallyCompany)}</SVCURRENTCOMPANY>\n    </STATICVARIABLES>\n` : '') +
    `   </REQUESTDESC>\n   <REQUESTDATA>\n${body}   </REQUESTDATA>\n  </IMPORTDATA>\n </BODY>\n</ENVELOPE>\n`;
}
const entry = (ledger, amount, extra) => {
  // Tally: a debit is "deemed positive" and carries a minus sign; a credit is plus
  const dr = amount < 0;
  return `     <ALLLEDGERENTRIES.LIST>\n      <LEDGERNAME>${xe(ledger)}</LEDGERNAME>\n      <ISDEEMEDPOSITIVE>${dr ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>\n      <AMOUNT>${amt(amount)}</AMOUNT>\n${extra || ''}     </ALLLEDGERENTRIES.LIST>\n`;
};
const billAlloc = (name, type, amount) => `      <BILLALLOCATIONS.LIST>\n       <NAME>${xe(name)}</NAME>\n       <BILLTYPE>${type}</BILLTYPE>\n       <AMOUNT>${amt(amount)}</AMOUNT>\n      </BILLALLOCATIONS.LIST>\n`;

/**
 * Invoices (these and, if given, the solar project invoices) as Sales vouchers; payments in as Receipt and payments out as
 * Payment vouchers. Accounting-invoice view with ledgers only, so no stock items need to exist in Tally.
 * Returns { masters, vouchers, counts }: two files, masters to be imported first.
 */
function tallyXml(o, s) {
  const intraOf = (pos) => pos === s.state;
  const salesLedger = (rate, intra) => (intra ? s.tSales : s.tSalesInter || s.tSales).replace('{rate}', rateLabel(rate));
  const ledgers = new Map(); // name → master xml
  const addParty = (p, kind) => {
    if (!p || !p.name || ledgers.has(p.name)) return;
    const st = STATES[p.gstin ? p.gstin.slice(0, 2) : p.state] || STATES[s.state];
    ledgers.set(p.name, `    <TALLYMESSAGE xmlns:UDF="TallyUDF">\n     <LEDGER NAME="${xe(p.name)}" ACTION="Create">\n      <NAME.LIST>\n       <NAME>${xe(p.name)}</NAME>\n      </NAME.LIST>\n` +
      `      <PARENT>${xe(kind === 'Supplier' ? s.tCreditors : s.tDebtors)}</PARENT>\n      <ISBILLWISEON>Yes</ISBILLWISEON>\n` +
      (p.address ? `      <ADDRESS.LIST TYPE="String">\n       <ADDRESS>${xe(p.address.slice(0, 100))}</ADDRESS>\n${p.place ? `       <ADDRESS>${xe(p.place)}</ADDRESS>\n` : ''}      </ADDRESS.LIST>\n` : '') +
      `      <COUNTRYNAME>India</COUNTRYNAME>\n      <LEDSTATENAME>${xe(st)}</LEDSTATENAME>\n` + (p.pincode ? `      <PINCODE>${xe(p.pincode)}</PINCODE>\n` : '') +
      (p.gstin ? `      <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>\n      <PARTYGSTIN>${xe(p.gstin)}</PARTYGSTIN>\n` : `      <GSTREGISTRATIONTYPE>Unregistered/Consumer</GSTREGISTRATIONTYPE>\n`) +
      (p.mobile ? `      <LEDGERMOBILE>${xe(p.mobile)}</LEDGERMOBILE>\n` : '') + `     </LEDGER>\n    </TALLYMESSAGE>\n`);
  };
  const addLedger = (name, parent, extra) => {
    if (!name || ledgers.has(name)) return;
    ledgers.set(name, `    <TALLYMESSAGE xmlns:UDF="TallyUDF">\n     <LEDGER NAME="${xe(name)}" ACTION="Create">\n      <NAME.LIST>\n       <NAME>${xe(name)}</NAME>\n      </NAME.LIST>\n      <PARENT>${xe(parent)}</PARENT>\n${extra || ''}     </LEDGER>\n    </TALLYMESSAGE>\n`);
  };
  const tax = (name, head) => addLedger(name, 'Duties & Taxes', `      <TAXTYPE>GST</TAXTYPE>\n      <GSTDUTYHEAD>${head}</GSTDUTYHEAD>\n`);
  let vouchers = '', nInv = 0, nRc = 0, nPay = 0;
  const voucher = (type, d, number, partyName, narration, entries, extra) => {
    vouchers += `    <TALLYMESSAGE xmlns:UDF="TallyUDF">\n     <VOUCHER VCHTYPE="${type}" ACTION="Create" OBJVIEW="Accounting Voucher View">\n      <DATE>${tdate(d)}</DATE>\n      <EFFECTIVEDATE>${tdate(d)}</EFFECTIVEDATE>\n` +
      `      <VOUCHERTYPENAME>${type}</VOUCHERTYPENAME>\n      <VOUCHERNUMBER>${xe(number)}</VOUCHERNUMBER>\n      <REFERENCE>${xe(number)}</REFERENCE>\n      <PARTYLEDGERNAME>${xe(partyName)}</PARTYLEDGERNAME>\n` +
      (extra || '') + `      <NARRATION>${xe(narration)}</NARRATION>\n      <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>\n${entries}     </VOUCHER>\n    </TALLYMESSAGE>\n`;
  };
  const gstHead = (p, pos) => (p.gstin ? `      <PARTYGSTIN>${xe(p.gstin)}</PARTYGSTIN>\n      <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>\n` : `      <GSTREGISTRATIONTYPE>Unregistered/Consumer</GSTREGISTRATIONTYPE>\n`) +
    `      <STATENAME>${xe(STATES[pos] || '')}</STATENAME>\n      <PLACEOFSUPPLY>${xe(STATES[pos] || '')}</PLACEOFSUPPLY>\n      <PARTYNAME>${xe(p.name)}</PARTYNAME>\n      <BASICBUYERNAME>${xe(p.name)}</BASICBUYERNAME>\n`;

  // a sales voucher from its parts: [{rate, taxable}] and the taxes
  const sale = (number, date, p, pos, parts, cgst, sgst, igst, roundOff, total, narration) => {
    const intra = intraOf(pos);
    addParty(p, 'Customer');
    let e = entry(p.name, -total, billAlloc(number, 'New Ref', -total));
    const byRate = new Map(); for (const x of parts) byRate.set(x.rate, (byRate.get(x.rate) || 0) + paise(x.taxable));
    for (const [rate, v] of byRate) { const L = salesLedger(rate, intra); addLedger(L, 'Sales Accounts'); e += entry(L, rs(v)); }
    if (paise(cgst)) { tax(s.tCgst, 'Central Tax'); e += entry(s.tCgst, cgst); }
    if (paise(sgst)) { tax(s.tSgst, 'State Tax'); e += entry(s.tSgst, sgst); }
    if (paise(igst)) { tax(s.tIgst, 'Integrated Tax'); e += entry(s.tIgst, igst); }
    if (paise(roundOff)) { addLedger(s.tRound, 'Indirect Expenses'); e += entry(s.tRound, roundOff); }
    voucher('Sales', date, number, p.name, narration, e, gstHead(p, pos));
    nInv++;
  };
  for (const d of o.invoices || []) {
    if (d.status === 'Cancelled') continue;
    sale(d.number, d.date, d.party, d.pos, d.lines.map((l) => ({ rate: l.gst, taxable: l.taxable })), d.cgst, d.sgst, d.igst, d.round_off, d.total,
      d.lines.map((l) => `${l.desc} x ${l.qty} ${l.unit}`).join('; ').slice(0, 900) + (d.ewb_no ? ' · E-way bill ' + d.ewb_no : '') + (d.po_no ? ' · PO ' + d.po_no : ''));
  }
  for (const r of o.solar || []) {
    if (r.cancelled) continue;
    const p = { name: r.name, gstin: r.gstin || '', state: s.state, address: r.address || '', mobile: r.mobile || '' };
    const g = (Number(r.goodsGst) || 0), v = (Number(r.serviceGst) || 0), sum = paise(r.goods) + paise(r.service) + paise(g) + paise(v);
    sale(r.number, r.dateIso, p, s.state, [{ rate: r.goodsRate || 5, taxable: r.goods }, { rate: r.serviceRate || 18, taxable: r.service }], rs(paise(g + v) / 2), rs(paise(g + v) - Math.round(paise(g + v) / 2)), 0,
      rs(paise(r.total) - sum), r.total,
      'Supply and installation of solar power system: ' + (r.system || '') + (r.visitNo ? ' · ' + r.visitNo : ''));
  }
  for (const m of o.payments || []) {
    if (m.status === 'Cancelled') continue;
    const p = { name: m.party_name, gstin: m.party_gstin || '', state: s.state };
    addParty(p, m.dir === 'out' ? 'Supplier' : 'Customer');
    const cashOrBank = m.bank || (m.mode === 'Cash' ? s.tCash : banksOf(s)[0] || 'Bank Account');
    if (cashOrBank !== s.tCash) addLedger(cashOrBank, 'Bank Accounts');
    const narr = [m.mode, m.ref, m.doc_no ? 'against ' + m.doc_no : '', m.notes].filter(Boolean).join(' · ');
    if (m.dir === 'in') {
      voucher('Receipt', m.date, m.number, p.name, narr, entry(p.name, m.amount, billAlloc(m.doc_no || m.number, m.doc_no ? 'Agst Ref' : 'On Account', m.amount)) + entry(cashOrBank, -m.amount));
      nRc++;
    } else {
      voucher('Payment', m.date, m.number, p.name, narr, entry(p.name, -m.amount, billAlloc(m.number, 'On Account', -m.amount)) + entry(cashOrBank, m.amount));
      nPay++;
    }
  }
  return { masters: envelope('All Masters', s, [...ledgers.values()].join('')), vouchers: envelope('Vouchers', s, vouchers), counts: { invoices: nInv, receipts: nRc, payments: nPay, ledgers: ledgers.size } };
}

/** The invoice register for the accountant (one row per invoice and GST rate), CSV. */
function registerCsv(list) {
  const q = (v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
  const out = [['Invoice No', 'Date', 'Party', 'GSTIN', 'Type', 'Place of supply', 'GST %', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Round off', 'Invoice total', 'Status', 'E-way bill', 'IRN']];
  for (const d of list) {
    const g = new Map(); for (const l of d.lines) { const r = g.get(l.gst) || { t: 0, c: 0, s: 0, i: 0 }; r.t += paise(l.taxable); r.c += paise(l.cgst); r.s += paise(l.sgst); r.i += paise(l.igst); g.set(l.gst, r); }
    let first = true;
    for (const [rate, r] of g) {
      out.push([d.number, d.date, d.party.name, d.party.gstin || '', d.b2b ? 'B2B' : 'B2C', d.pos + '-' + (STATES[d.pos] || ''), rate, rs(r.t).toFixed(2), rs(r.c).toFixed(2), rs(r.s).toFixed(2), rs(r.i).toFixed(2),
        first ? Number(d.round_off).toFixed(2) : '', first ? Number(d.total).toFixed(2) : '', d.status, d.ewb_no || '', d.irn || '']);
      first = false;
    }
  }
  return '﻿' + out.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

async function overview() {
  const t = today(), [lo] = fyRange(t), m = t.slice(0, 8) + '01';
  const one = async (sql, a) => { const [[r]] = await pool.query(sql, a); return r; };
  const inv = await one(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s, COALESCE(SUM(CASE WHEN date >= ? THEN total END),0) m FROM ${T('acc_docs')} WHERE kind='invoice' AND status<>'Cancelled' AND date >= ?`, [m, lo]);
  const pin = await one(`SELECT COALESCE(SUM(amount),0) s, COALESCE(SUM(CASE WHEN date >= ? THEN amount END),0) m FROM ${T('acc_payments')} WHERE dir='in' AND status<>'Cancelled' AND date >= ?`, [m, lo]);
  const pout = await one(`SELECT COALESCE(SUM(amount),0) s, COALESCE(SUM(CASE WHEN date >= ? THEN amount END),0) m FROM ${T('acc_payments')} WHERE dir='out' AND status<>'Cancelled' AND date >= ?`, [m, lo]);
  const q = await one(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM ${T('acc_docs')} WHERE kind='quote' AND status IN ('Open','Accepted') AND valid_till >= ?`, [t]);
  const ps = await parties();
  const recv = ps.filter((p) => p.balance > 0), pay = ps.filter((p) => p.balance < 0);
  const ewbDue = await one(`SELECT COUNT(*) n FROM ${T('acc_docs')} WHERE kind='invoice' AND status<>'Cancelled' AND ewb_no IS NULL AND total > 50000 AND date >= ?`, [addDays(t, -30)]);
  return { fyFrom: lo, inv, pin, pout, quotes: q, receivable: rs(recv.reduce((a, p) => a + paise(p.balance), 0)), payable: rs(-pay.reduce((a, p) => a + paise(p.balance), 0)),
    topDue: recv.sort((a, b) => b.balance - a.balance).slice(0, 8), ewbDue: ewbDue.n, parties: ps.length };
}

module.exports = { unitOf, partyFromForm, DEFAULTS, settings, saveSettings, banksOf, companyLines, STATES, UNITS, RATES, MODES, KINDS, EWB_MODES, gstinOk, compute, hsnSummary, num, today, fyOf, fyRange, addDays, isDay,
  parties, party, saveParty, partyIn, docIn, statement, createDoc, editDoc, cancelDoc, setQuoteStatus, doc, docs, received, setIrn, createPayment, payment, payments, cancelPayment,
  saveEwb, setEwbNo, ewbJson, tallyXml, registerCsv, overview };
