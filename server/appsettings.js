// The office settings the apps read, for the dashboard's Settings page (founders only).
// Sales app: each has a standard value built into the app; the price sheet's "App Settings" tab may have changed it;
// what a founder saves here is kept by the sales office script ("App Settings" tab of the sales book) and wins over both.
// Only the fields a founder actually changed are saved, so everything else keeps coming from where it came before.
const DEFAULTS = {
  "company_name": "AVIP Business Solutions LLP",
  "brand_name": "AVIP Solar",
  "tagline": "Energy for Future · One stop solution for all your Solar requirement",
  "phone": "+91 92881 76289",
  "whatsapp": "919288176289",
  "email": "support@avipsolar.in",
  "website": "avipsolar.in",
  "gstin": "10ABNFA7064N1Z7",
  "address": "AIIMS - Naubatpur New Nahar Road, Patna - 801109, Bihar",
  "bank_account_name": "AVIP Business Solutions LLP",
  "bank_account_no": "44191136525",
  "bank_ifsc": "SBIN0001217",
  "bank_branch": "State Bank of India, Bihta",
  "quote_validity_days": "7",
  "subsidy_per_kw_first_2": "30000",
  "subsidy_per_kw_3rd": "18000",
  "subsidy_max": "78000",
  "subsidy_hybrid": "yes",
  "state_subsidy": "20000",
  "name_transfer_fee": "1500",
  "gst_goods_share": "70",
  "gst_goods_rate": "5",
  "gst_service_rate": "18",
  "state_subsidy_name": "Bihar Govt. subsidy",
  "loan_rate_slab": "200000",
  "loan_rate_upto_slab": "6",
  "loan_rate_above_slab": "8.25",
  "loan_max_years": "10",
  "loan_margin_upto_3kw": "10",
  "loan_margin_above_3kw": "20",
  "loan_round_to": "1000",
  "units_per_kw_per_day": "4",
  "savings_years": "30",
  "sqft_per_kw": "100",
  "tariff_per_unit": "7",
  "installs_count": "300+",
  "q_terms_1": "Price includes GST, transport, standard structure, wiring, earthing, lightning arrester and installation.",
  "q_terms_2": "PM Surya Ghar central subsidy and the Bihar Government subsidy are paid directly into the customer's bank account after installation, net-metering and inspection. AVIP helps with the full application.",
  "q_terms_3": "Extra structure height, civil work or cable length beyond the standard design will be charged separately.",
  "q_terms_4": "Warranty as per manufacturer terms and conditions.",
  "q_terms_5": "Payment schedule as agreed at the time of booking.",
  "q_loan_terms_1": "Stamp paper charges for the loan agreement to be executed between the bank and the customer shall be borne by the customer.",
  "announcement": "",
  "route_logging": "on",
  "call_tracking": "on",
  "cibil_min": "680"
};

const PRICE_SHEET = '1g4CSk_r3YaaBZ9RO4vGIO8n14GrVrKaejB35HNPCjXc';

// [key, label, kind, hint]   kind: text | long | int | num | onoff | yesno
const GROUPS = [
  ['Team', 'What the sales team sees and how the app behaves.', [
    ['announcement', 'Announcement to the team', 'long', 'Shown on the app\'s home screen until read. Leave blank for none.'],
    ['route_logging', 'Route recording and the "Allow all the time" location rule', 'onoff', 'Off stops the recording for everyone and lifts the location rule.'],
    ['call_tracking', 'Call tracking: calls with the leads\' customers, and the call-history rule', 'onoff', 'Off stops it for everyone and lifts the call-history rule. Founders are never tracked.'],
    ['cibil_min', 'Lowest CIBIL score to go ahead with a loan', 'int', '300 to 900.', 300, 900],
  ]],
  ['Company details', 'Printed on quotations, cash receipts and tax invoices.', [
    ['company_name', 'Company name', 'text'], ['brand_name', 'Brand name', 'text'], ['tagline', 'Tagline', 'text'],
    ['phone', 'Phone', 'text'], ['whatsapp', 'WhatsApp number (digits, with 91)', 'text'], ['email', 'Email', 'text'], ['website', 'Website', 'text'],
    ['gstin', 'GSTIN', 'text'], ['address', 'Address', 'long'],
  ]],
  ['Bank details', 'Printed on quotations for customer payments.', [
    ['bank_account_name', 'Account name', 'text'], ['bank_account_no', 'Account number', 'text'], ['bank_ifsc', 'IFSC', 'text'], ['bank_branch', 'Bank and branch', 'text'],
  ]],
  ['Quotation', '', [
    ['quote_validity_days', 'Quotation valid for (days)', 'int', '', 1, 90], ['installs_count', 'Installations done (as printed, e.g. 300+)', 'text'],
    ['name_transfer_fee', 'Name correction / transfer fee (₹)', 'int', '', 0, 100000],
    ['sqft_per_kw', 'Shadow-free roof area needed per kW (sq ft)', 'int', 'Used by the app to say how big a system fits the roof.', 20, 500],
  ]],
  ['GST billing', 'How the quotation price is split for GST (a solar system is billed part goods, part services).', [
    ['gst_goods_share', 'Share of the price billed as goods (%)', 'num', '', 0, 100], ['gst_goods_rate', 'GST on the goods share (%)', 'num', '', 0, 28], ['gst_service_rate', 'GST on the services share (%)', 'num', '', 0, 28],
  ]],
  ['Subsidy', 'PM Surya Ghar central subsidy and the state subsidy used in quotations.', [
    ['subsidy_per_kw_first_2', 'Central subsidy per kW, first 2 kW (₹)', 'int', '', 0, 200000], ['subsidy_per_kw_3rd', 'Central subsidy for the 3rd kW (₹)', 'int', '', 0, 200000],
    ['subsidy_max', 'Central subsidy, maximum (₹)', 'int', '', 0, 500000], ['subsidy_hybrid', 'Subsidy applies to hybrid systems', 'yesno'],
    ['state_subsidy', 'State subsidy (₹)', 'int', '', 0, 500000], ['state_subsidy_name', 'State subsidy name', 'text'],
  ]],
  ['Solar loan', 'Used for the EMI shown in quotations.', [
    ['loan_rate_slab', 'Loan amount where the interest rate changes (₹)', 'int', '', 0, 5000000], ['loan_rate_upto_slab', 'Interest up to that amount (% a year)', 'num', '', 0, 30],
    ['loan_rate_above_slab', 'Interest above that amount (% a year)', 'num', '', 0, 30], ['loan_max_years', 'Longest loan (years)', 'int', '', 1, 20],
    ['loan_margin_upto_3kw', 'Customer\'s own share (margin) for systems up to 3 kW (%)', 'num', 'The bank lends the project cost less this share.', 0, 90],
    ['loan_margin_above_3kw', 'Customer\'s own share (margin) for systems above 3 kW (%)', 'num', '', 0, 90],
    ['loan_round_to', 'Loan amount is rounded down to the nearest (₹)', 'int', 'e.g. 1000: a loan of ₹2,00,700 becomes ₹2,00,000.', 1, 100000],
  ]],
  ['Savings estimate', 'Used for the savings shown in quotations.', [
    ['units_per_kw_per_day', 'Units made per kW per day', 'num', '', 1, 8], ['tariff_per_unit', 'Electricity price per unit (₹)', 'num', '', 1, 30], ['savings_years', 'Years counted for lifetime savings', 'int', '', 1, 40],
  ]],
  ['Quotation terms', 'Printed at the end of every quotation, in this order. Leave a line blank to drop it.',
    [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['q_terms_' + i, 'Term ' + i, 'long']).concat([1, 2, 3].map((i) => ['q_loan_terms_' + i, 'Extra term for loan customers ' + i, 'long']))],
];
const FIELDS = GROUPS.flatMap((g) => g[2]);

// ---- what the price sheet says today (the phones read the same public table)
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function sheetMap(csv) {
  const rows = parseCsv(String(csv || ''));
  if (!rows.length || String(rows[0][0] || '').trim().toLowerCase() !== 'key') return null; // some other tab came back
  const m = {};
  rows.slice(1).forEach((r) => { if (r.length >= 2 && String(r[0]).trim()) m[String(r[0]).trim()] = String(r[1]).trim(); });
  return m;
}
let cache = { at: 0, map: null };
async function priceSheet() {
  if (Date.now() - cache.at < 5 * 60000) return cache.map;
  let map = null;
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${PRICE_SHEET}/gviz/tq?tqx=out:csv&headers=0&sheet=App%20Settings`, { signal: AbortSignal.timeout(8000) });
    const t = r.ok ? await r.text() : '';
    if (t && !t.trimStart().startsWith('<')) map = sheetMap(t);
  } catch (_) {}
  cache = { at: map ? Date.now() : Date.now() - 4 * 60000, map }; // a failure is tried again after a minute
  return map;
}

/**
 * For "Bring every setting here": the fields that still come from the price sheet, with the sheet's value,
 * so that the sheet's App Settings tab is no longer needed. The retired email is not carried over.
 */
function fromSheet(cur) {
  const values = {};
  for (const [k] of FIELDS) if (cur[k] && cur[k].from === 'sheet') values[k] = k === 'email' && /^contact@avipsolar\.in$/i.test(cur[k].v) ? DEFAULTS.email : String(cur[k].v).replace(/\s+/g, ' ').trim().slice(0, 600);
  return values;
}

/** The value in force for each field, and where it comes from: 'web' | 'sheet' | 'app'. */
function current(web, sheet) {
  const out = {};
  for (const [k] of FIELDS) {
    if (web && Object.prototype.hasOwnProperty.call(web, k)) out[k] = { v: String(web[k]), from: 'web' };
    else if (sheet && String(sheet[k] || '').trim()) out[k] = { v: String(sheet[k]).trim(), from: 'sheet' };
    else out[k] = { v: DEFAULTS[k] || '', from: 'app' };
  }
  return out;
}

const norm = (kind, v) => { v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 600);
  if (kind === 'onoff') return v === 'off' ? 'off' : 'on';
  if (kind === 'yesno') return v === 'no' ? 'no' : 'yes';
  return v; };

/** From the posted form: the fields that differ from what was in force, checked. Returns { values, errors, typed }. */
function changes(post, cur) {
  const values = {}, errors = [], typed = {};
  for (const [k, label, kind, , min, max] of FIELDS) {
    if (post[k] === undefined) continue;
    const v = norm(kind, post[k]); typed[k] = v;
    if (v === norm(kind, cur[k].v)) continue;
    if (kind === 'int' || kind === 'num') {
      const n = Number(v);
      if (v === '' || !isFinite(n) || (kind === 'int' && !Number.isInteger(n)) || n < min || n > max) { errors.push(`${label}: enter a ${kind === 'int' ? 'whole ' : ''}number from ${min} to ${max}.`); continue; }
    }
    values[k] = v;
  }
  return { values, errors, typed };
}

module.exports = { GROUPS, FIELDS, DEFAULTS, fromSheet, priceSheet, current, changes, sheetMap, parseCsv };
