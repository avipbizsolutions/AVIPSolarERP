'use strict';
// What the Sales app works out for a quotation, on the web: a system as one column of the price list, the subsidy, the savings,
// the loan and the GST split. The same rules as the app's Models.kt, so a quotation made here and one made on a phone agree.
const systems = require('./systems');

const num = (x) => { const t = String(x === null || x === undefined ? '' : x).replace(/[,₹%]/g, '').trim(); return t !== '' && isFinite(Number(t)) ? Number(t) : null; };
const n0 = (x) => num(x) || 0;
/** ₹1,23,456 */
const inr = (v) => { const w = Math.round(Math.abs(Number(v) || 0)); return (v < 0 && w ? '-' : '') + '₹' + w.toLocaleString('en-IN'); };
const cut = (v, d) => String(Math.round((Number(v) || 0) * 10 ** d) / 10 ** d);
const one = (v) => cut(v, 1), two = (v) => cut(v, 2);

const TYPES = { ONGRID: { label: 'On-grid', subsidy: true }, HYBRID: { label: 'Hybrid', subsidy: true }, CHAKKI: { label: 'Aatta Chakki', subsidy: false } };

/** A system: { type, name, custom, rows: [[label, value]] } with everything the quotation reads from it. */
function pack(o) {
  const type = TYPES[o.type] ? o.type : 'ONGRID', rows = (o.rows || []).map(([l, v]) => [String(l || ''), String(v || '').trim()]);
  const low = rows.map(([l]) => l.toLowerCase());
  const v = (...words) => { const i = low.findIndex((l) => words.every((w) => l.includes(w))); return i < 0 ? '' : rows[i][1]; };
  const plain = (word) => { const i = low.findIndex((l) => l.includes(word) && !l.includes('warranty')); return i < 0 ? '' : rows[i][1]; };
  // "No. of Panels" stands under the wattage row it belongs to
  const under = (match) => { const i = low.findIndex(match); if (i < 0) return [0, 0]; const wp = n0(rows[i][1]); return [wp, wp > 0 && low[i + 1] && low[i + 1].includes('no') ? Math.trunc(n0(rows[i + 1][1])) : 0]; };
  const dcr = under((l) => l.includes('dcr panel wattage') && !l.includes('non'));
  let non = under((l) => l.includes('non') && l.includes('wattage')); if (!(non[1] > 0)) non = under((l) => l.startsWith('panel wattage'));
  const totalWp = n0(v('total panel wattage')) > 0 ? n0(v('total panel wattage')) : dcr[0] * dcr[1] + non[0] * non[1];
  const name = String(o.name || ''), kwp = totalWp / 1000, t = TYPES[type], chakki = type === 'CHAKKI';
  return {
    type, label: t.label, name, custom: !!o.custom, rows, v, isChakki: chakki, subsidyType: t.subsidy,
    tier: o.custom ? 'Custom' : /exec/i.test(name) ? 'Executive' : /smart/i.test(name) ? 'Smart' : /saathi/i.test(name) ? 'Saathi' : name.split(' ').slice(2).join(' ').trim() || 'Standard',
    kw: o.custom ? kwp : Number((name.match(/\d+(?:\.\d+)?/) || [0])[0]),
    panelBrand: v('panel brand') || v('topcon panel') || v('panel'), panelWarranty: v('panel warranty'),
    inverter: v('inverter brand') || v('hybrid inverter') || v('inverter') || plain('vfd'), inverterWarranty: v('inverter warranty') || v('vfd warranty'),
    motor: v('motor'), chakki: plain('chakki'), battery: plain('battery'), batteryWarranty: v('battery warranty'), structure: v('structure'),
    dcrWp: dcr[0], dcrCount: dcr[1], nonWp: non[0], nonCount: non[1], dcrSplit: low.some((l) => l.includes('dcr')), topcon: low.some((l) => l.includes('topcon')),
    panels: Math.trunc(n0(v('total no'))) || dcr[1] + non[1], totalWp, kwp, dcrKw: dcr[0] * dcr[1] / 1000, price: n0(v('price')), maxDiscount: n0(v('discount')),
    panelLine() { return [dcr[1] ? `${dcr[1]} × ${two(dcr[0])} W DCR` : '', non[1] ? `${non[1]} × ${two(non[0])} W${this.dcrSplit ? ' Non-DCR' : ''}` : ''].filter(Boolean).join(' + ') || `${this.panels} panels`; },
    // rows a founder added to the list that no other line of the quotation shows
    extra: rows.filter(([l, x]) => { const k = l.toLowerCase(); return x && !/price|discount|wattage|total|panel|inverter|vfd|motor|chakki|battery|acdb|structure|dc wire|ac wire|earthing|category|particulars/.test(k) && !/^no[. ]/.test(k); }),
    json: { type, name, custom: !!o.custom, rows },
  };
}

/** The published systems the team may quote, by list: { ONGRID: [..], HYBRID: [..], CHAKKI: [..] }; null = nothing published yet. */
async function catalog() {
  const pub = await systems.latest(); if (!pub) return null;
  const out = {};
  for (const k of Object.keys(TYPES)) {
    const t = pub.data.tabs[k] || { cols: [], rows: [] };
    out[k] = t.cols.map((c, i) => (c.hidden || !c.name ? null : pack({ type: k, name: c.name, rows: t.rows.map((r) => [r.label, r.cells[i]]) }))).filter((p) => p && p.price > 0);
  }
  return out;
}

// ---- a system that is not in the list, typed in for one customer (the app's Custom tab)
const F = (key, label, hint, o) => Object.assign({ key, label, hint: hint || '' }, o);
const HOME = [F('brand', 'Panel brand *', 'e.g. Waaree'), F('pw', 'Panel warranty', '30 Years', { def: '30 Years' }), F('dw', 'DCR panel watt (Wp)', 'e.g. 545', { n: 1 }), F('dn', 'No. of DCR panels', 'e.g. 6', { n: 1 }),
  F('nw', 'Non-DCR panel watt (Wp)', 'optional', { n: 1 }), F('nn', 'No. of Non-DCR panels', 'optional', { n: 1 }), F('inv', 'Inverter *', 'e.g. Deye 5 kW'), F('iw', 'Inverter warranty', '10 Years', { def: '10 Years' })];
const REST = [F('str', 'Structure', '', { def: 'APL Apollo / Magnelis' }), F('dc', 'DC wire', '', { def: '4 mm' }), F('ac', 'AC wire', '', { def: '4 mm' }), F('earth', 'Earthing', '', { def: '1 meter * 3 pc' }), F('price', 'Price including GST (₹) *', 'Final selling price', { n: 1 })];
const CUSTOM = {
  ONGRID: HOME.concat(REST),
  HYBRID: HOME.concat([F('bat', 'Battery *', 'e.g. Deye 100 AH, 51.2 V'), F('bw', 'Battery warranty', '10 Years', { def: '10 Years' })], REST),
  CHAKKI: [HOME[0], HOME[1], F('nw', 'Panel watt (Wp)', 'e.g. 580', { n: 1 }), F('nn', 'No. of panels', 'e.g. 18', { n: 1 }), F('inv', 'Solar VFD *', 'e.g. 10 HP solar VFD'), F('iw', 'VFD warranty', 'e.g. 2 Years'), F('motor', 'Motor', 'optional, e.g. 7.5 HP'), F('mill', 'Aatta Chakki', 'optional, e.g. 16 inch')].concat(REST),
};
function custom(type, f) {
  const g = (k) => String(f['c_' + k] || '').replace(/\s+/g, ' ').trim().slice(0, 120), chakki = type === 'CHAKKI';
  const cnt = (k) => Math.trunc(n0(g(k))), dw = chakki ? 0 : n0(g('dw')), dn = chakki ? 0 : cnt('dn'), nw = n0(g('nw')), nn = cnt('nn'), wp = dw * dn + nw * nn;
  const rows = [['Panel Brand', g('brand')], ['Panel Warranty', g('pw')]].concat(
    chakki ? [['Panel Wattage', g('nw')], ['No. of Panels', String(nn)], ['Solar VFD', g('inv')], ['VFD Warranty', g('iw')], ['Motor', g('motor')], ['Aatta Chakki', g('mill')]]
      : [['DCR Panel Wattage', g('dw')], ['No. of Panels', String(dn)], ['Non-DCR Panel Wattage', g('nw')], ['No. of Panels', String(nn)], ['Inverter Brand and Specification', g('inv')], ['Inverter Warranty', g('iw')]],
    type === 'HYBRID' ? [['Lithium Battery', g('bat')], ['Battery Warranty', g('bw')]] : [],
    [['Structure', g('str')], ['DC Wire', g('dc')], ['AC Wire', g('ac')], ['Earthing Rod', g('earth')], ['Price (GST Included)', g('price')], ['Total No. of Panels', String(dn + nn)], ['Total Panel Wattage', String(wp)], ['Maximum Discount', '0']]);
  const price = n0(g('price'));
  const error = !g('brand') ? 'Enter the panel brand.' : !(wp > 0) || dw < 0 || dn < 0 || nw < 0 || nn < 0 ? 'Enter the panel watt and the number of panels.' : wp > 1e6 ? 'The panels come to more than 1,000 kW. Check the watt and the number.'
    : !g('inv') ? (chakki ? 'Enter the solar VFD.' : 'Enter the inverter.') : type === 'HYBRID' && !g('bat') ? 'Enter the battery.' : !(price > 0 && price < 1e9) ? 'Enter the price.' : '';
  return { error, pack: error ? null : pack({ type, name: `${one(wp / 1000)} kW Custom`, custom: true, rows }) };
}

/** The sums of a quotation. q: { pack, discount, loan (true = bank loan) }, s: the settings in force (key → value). */
function money(q, s) {
  const p = q.pack, set = (k, d) => { const v = num(s[k]); return v === null ? d : v; };
  const total = Math.max(0, p.price - (q.discount || 0));
  let central = 0;
  if (p.subsidyType && !(p.type === 'HYBRID' && !/^y/i.test(s.subsidy_hybrid || ''))) {
    const kw = p.dcrKw > 0 ? p.dcrKw : p.kwp;
    central = Math.round(Math.min(Math.min(kw, 2) * set('subsidy_per_kw_first_2', 30000) + Math.max(0, Math.min(kw, 3) - 2) * set('subsidy_per_kw_3rd', 18000), set('subsidy_max', 78000)));
  }
  const state = central > 0 ? set('state_subsidy', 20000) : 0, subsidy = central + state;
  const units = p.kwp * set('units_per_kw_per_day', 4) * 365, saving = units * set('tariff_per_unit', 7), years = Math.max(1, Math.trunc(set('savings_years', 30)));
  const share = Math.min(100, Math.max(0, set('gst_goods_share', 70))), gr = set('gst_goods_rate', 5), sr = set('gst_service_rate', 18);
  const taxable = total / (1 + share / 100 * gr / 100 + (100 - share) / 100 * sr / 100), goods = taxable * share / 100, service = taxable - goods;
  const out = { total, central, state, subsidy, units, saving, years, lifetime: saving * years, payback: saving > 0 ? (total - subsidy) / saving : 0,
    gst: { share, gr, sr, taxable, goods, goodsGst: goods * gr / 100, service, serviceGst: service * sr / 100 }, loan: null };
  if (q.loan) {
    const margin = Math.min(90, Math.max(0, p.kwp <= 3.0005 ? set('loan_margin_upto_3kw', 10) : set('loan_margin_above_3kw', 20))), step = Math.max(1, set('loan_round_to', 1000));
    const amount = Math.min(total, Math.max(0, Math.floor(total * (100 - margin) / 100 / step + 1e-9) * step));
    const rate = amount <= set('loan_rate_slab', 200000) ? set('loan_rate_upto_slab', 6) : set('loan_rate_above_slab', 8.25);
    const y = Math.max(1, Math.min(10, Math.trunc(set('loan_max_years', 10)))), n = y * 12, r = rate / 1200, f = (1 + r) ** n;
    const emi = amount <= 0 ? 0 : r === 0 ? amount / n : amount * r * f / (f - 1);
    if (emi > 0) out.loan = { amount, own: total - amount, rate, years: y, months: n, emi, interest: emi * n - amount };
  }
  return out;
}

module.exports = { TYPES, CUSTOM, pack, catalog, custom, money, num, inr, one, two };
