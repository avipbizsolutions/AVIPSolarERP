'use strict';
// Quotations made in the app are quotations here too: one record, with the number the customer has on the PDF. The app sends each one to
// the Solar Circle office ("Quotations Log"); this puts it among the web portal's quotations, and writes a web edit back for the app.
const crypto = require('crypto');
const { pool, T } = require('./db');
const A = require('./accounts');
const AC = require('./accounts-circle');
const co = require('./circle-office');

const LOG = 'Quotations Log', INV = 'Tax Invoices';
const APP = 'Solar Circle app';
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const num = (x) => { const n = Number(String(x == null ? '' : x).replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const last10 = (x) => String(x == null ? '' : x).replace(/\D/g, '').slice(-10);
const fail = (what, e) => console.error('App quotations:', what, String((e && e.message) || e).slice(0, 160));

/** Changes whenever the app sends the quotation again. */
const sigOf = (e) => crypto.createHash('sha1').update(JSON.stringify([e.at, e.total, e.taxable, e.gst, e.items, e.name, e.gstin, e.by])).digest('hex');
const docOf = (e) => { try { const o = JSON.parse(e.doc); return o && Array.isArray(o.lines) ? o : null; } catch (_) { return null; } };
const descOf = (l) => [l.name, l.spec].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 300);

/** The items and sums, as on the PDF the customer has. */
function sums(e, intra) {
  const lines = ((docOf(e) || {}).lines || []).filter((l) => l && l.name && num(l.qty) > 0).map((l) => ({ desc: descOf(l), hsn: String(l.hsn || '').replace(/\D/g, '').slice(0, 8), qty: num(l.qty), unit: A.unitOf(l.unit), rate: r2(num(l.price)), disc: 0, gst: num(l.gst) }));
  if (!lines.length) {
    // an older version of the app saved the items and the totals, not each rate: one line, marked (asQuoted) so the page can say so
    const tv = e.taxable || e.total, tax = e.taxable ? e.gst : 0, half = r2(tax / 2), avg = tv ? r2((tax / tv) * 100) : 0;
    const s = { cgst: intra ? half : 0, sgst: intra ? r2(tax - half) : 0, igst: intra ? 0 : r2(tax) };
    return { taxable: r2(tv), ...s, roundOff: r2(e.total - tv - tax), total: r2(e.total),
      lines: [Object.assign({ desc: (e.items.join('; ') || 'Items as quoted').slice(0, 300), hsn: '', qty: 1, unit: 'NOS', rate: r2(tv), disc: 0, gst: A.RATES.find((x) => Math.abs(x - avg) < 0.03) ?? avg, asQuoted: true, taxable: r2(tv), amount: r2(tv + tax) }, s)] };
  }
  const c = A.compute(lines, { intra, inclusive: false });
  if (e.total && e.total !== c.total) { c.roundOff = r2(c.roundOff + e.total - c.total); c.total = r2(e.total); } // the app rounds each line a little differently
  return c;
}

async function partyFor(e) {
  const all = async () => (await pool.query(`SELECT * FROM ${T('acc_parties')}`))[0];
  let p = AC.partyOf(e, await all());
  if (!p) { // no longer (or never) in the app's customer list: a party for the account, which does not come back into that list
    await AC.sync({ customers: [{ name: e.name.length >= 2 ? e.name : 'Customer ' + (e.mobile || e.number), contact: e.contact, mobile: e.mobile, gstin: e.gstin, place: '' }], invoices: [] });
    p = AC.partyOf(e.name.length >= 2 ? e : Object.assign({}, e, { name: 'Customer ' + (e.mobile || e.number) }), await all());
    if (p) await pool.query(`UPDATE ${T('acc_parties')} SET app_hide = 1 WHERE id = ?`, [p.id]);
  }
  return p;
}

async function save(e, was, s, days) {
  if (was && was.status === 'Converted') { await pool.query(`UPDATE ${T('acc_docs')} SET app_sig = ? WHERE id = ?`, [sigOf(e), was.id]); return; } // already an invoice: it stays as invoiced
  const p = await partyFor(e); if (!p) throw new Error('no party for ' + e.number);
  const gstin = p.gstin || e.gstin || '', pos = A.STATES[gstin.slice(0, 2)] ? gstin.slice(0, 2) : p.state, c = sums(e, pos === s.state);
  const party = { kind: p.kind, name: p.name, gstin, mobile: p.mobile || e.mobile, email: p.email || '', address: p.address || '', place: p.place || '', pincode: p.pincode || '', state: pos };
  const date = A.isDay(e.date) ? e.date : A.today(), at = new Date(e.at || Date.now());
  const row = { date, party_id: p.id, party: JSON.stringify(party), b2b: gstin ? 1 : 0, pos, inclusive: 0, items: JSON.stringify(c.lines), taxable: c.taxable, cgst: c.cgst, sgst: c.sgst, igst: c.igst, round_off: c.roundOff, total: c.total,
    status: 'Open', valid_till: A.addDays(date, days), notes: was ? was.notes : '', app_key: e.id, app_sig: sigOf(e), updated_by: e.by || APP, updated_at: at };
  if (was) { const k = Object.keys(row); await pool.query(`UPDATE ${T('acc_docs')} SET ${k.map((x) => x + ' = ?').join(', ')} WHERE id = ?`, [...k.map((x) => row[x]), was.id]); return; }
  Object.assign(row, { kind: 'quote', terms: '', ref: 'app-' + crypto.randomUUID(), created_by: e.by || APP, created_at: at });
  const cols = ['number', ...Object.keys(row)];
  for (let i = 1; i < 60; i++) { // two phones could give the same number: the later one gets /2
    try { await pool.query(`INSERT INTO ${T('acc_docs')} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, [(i > 1 ? e.number.slice(0, 26) + '/' + i : e.number.slice(0, 30)), ...Object.keys(row).map((k) => row[k])]); return; }
    catch (x) { if (x.code !== 'ER_DUP_ENTRY' || !/number/.test(x.message)) throw x; }
  }
}

async function run(gas) {
  if (!(await co.moved())) return;
  const tabs = await co.read(gas, [LOG, INV]), pick = (list) => { const seen = new Set(); return list.filter((e) => !seen.has(e.id) && seen.add(e.id)); };
  let rows = pick(AC.estimatesOf(co.objects(tabs[LOG] || []))); // newest first; a quotation sent twice counts once
  const ids = new Set(rows.map((e) => e.id)), mine = async () => new Map((await pool.query(`SELECT id, number, app_key, app_sig, status, converted_to, notes, created_by, party FROM ${T('acc_docs')} WHERE app_key IS NOT NULL`))[0].map((d) => [d.app_key, d]));
  let have = await mine();
  for (const e of rows) { // the app fills in the phone when an old row without one is edited: still the same quotation
    const bare = AC.keyOf(e.number, e.mobile, ''), d = have.get(bare);
    if (!have.has(e.id) && d && !ids.has(bare)) { await pool.query(`UPDATE ${T('acc_docs')} SET app_key = ? WHERE id = ?`, [e.id, d.id]); have.delete(bare); have.set(e.id, d); }
  }
  const todo = new Set(rows.filter((e) => { const d = have.get(e.id); return !d || d.app_sig !== sigOf(e); }).map((e) => e.id));
  if (todo.size) {
    const s = await A.settings(), set = co.objects((await co.read(gas, ['App Settings']))['App Settings'] || []).find((r) => String(r.Key).trim() === 'quote_validity_days'), days = Math.min(90, Math.max(1, Math.round(num(set && set.Value)) || 7));
    await AC.sync(await AC.read(gas)); // the app's customers first, so each quotation finds its party
    rows = pick(AC.estimatesOf(co.objects((await co.read(gas, [LOG], false))[LOG] || []))); // the everyday reading leaves out the long cells
    for (const e of rows.slice().reverse()) if (todo.has(e.id)) try { await save(e, have.get(e.id), s, days); } catch (x) { fail(e.number, x); }
    have = await mine();
  }
  // a tax invoice made from it in the app; and back to open when that invoice was cancelled
  const inv = new Map(), all = new Set();
  for (const r of co.objects(tabs[INV] || [])) { const no = String(r['Invoice No'] || ''); if (!no) continue; all.add(no); if (String(r.Status) !== 'Cancelled' && r['Estimate No']) inv.set(String(r['Estimate No']) + '|' + last10(r.Mobile), no); }
  for (const e of rows) {
    const d = have.get(e.id), no = inv.get(e.number + '|' + e.mobile); if (!d) continue;
    if (no && d.status !== 'Converted' && d.status !== 'Cancelled') await pool.query(`UPDATE ${T('acc_docs')} SET status = 'Converted', converted_to = ? WHERE id = ?`, [no, d.id]);
    else if (!no && d.status === 'Converted' && all.has(d.converted_to)) await pool.query(`UPDATE ${T('acc_docs')} SET status = 'Open', converted_to = NULL WHERE id = ?`, [d.id]);
  }
  // a dealer who deleted their own account in the app: the quotations they made themselves go with it, as the app promises
  if (rows.length) for (const d of have.values()) if (!ids.has(d.app_key) && d.created_by === 'Surya Saathi' && d.status !== 'Converted') await pool.query(`DELETE FROM ${T('acc_docs')} WHERE id = ? AND kind = 'quote'`, [d.id]);
}

let busy = null, again = false, at = 0;
/** Brings in what the app sent. One run at a time; a call during a run is answered by one more run. */
function sync(gas) {
  if (busy) { again = true; return busy; }
  at = Date.now();
  busy = (async () => { do { again = false; await run(gas || require('./gas')); } while (again); })().finally(() => { busy = null; });
  return busy;
}
/** On the Accounts pages, at most once a minute (the app's own message also starts a run at once). */
async function keepUp() { if (Date.now() - at < 60000) return; try { await sync(); } catch (e) { fail('reading', e); } }
const soon = (gas) => { setImmediate(() => sync(gas).catch((e) => fail('reading', e))); };

/** A quotation changed on the web: the app's record gets the same items, sums and customer. Returns a sentence for the person, or ''. */
async function push(id, gas) {
  const d = await A.doc(id); if (!d || !d.app_key) return '';
  gas = gas || require('./gas');
  try {
    if (busy) await busy.catch(() => {});
    const e = AC.estimatesOf(co.objects((await co.read(gas, [LOG], false))[LOG] || [])).find((x) => x.id === d.app_key);
    if (!e) return '';
    const was = docOf(e) || { number: e.number, createdAt: e.at, madeBy: e.by.replace(/ \(.*$/, ''), invoice: null }, old = new Map((was.lines || []).map((l) => [descOf(l), l]));
    const lines = d.lines.map((l, i) => {
      const o = old.get(l.desc), price = l.qty ? r2(l.taxable / l.qty) : l.rate; // before GST, after any discount
      return Object.assign({ key: 'web-' + (i + 1), productId: null, name: l.desc, spec: '', wp: 0, minQty: 1, icon: 'other' }, o || {}, { unit: o && A.unitOf(o.unit) === l.unit ? o.unit : l.unit, price, gst: l.gst, qty: l.qty, hsn: l.hsn || '', special: (o && o.special) || !o || Math.abs(num(o.price) - price) > 0.004 });
    });
    const p = d.party, same = was.buyer && last10(was.buyer.mobile) === last10(p.mobile);
    const buyer = Object.assign({ contact: same ? was.buyer.contact || '' : '', city: p.place || '', status: 'Active' }, same ? was.buyer : {}, { company: p.name, mobile: p.mobile || '', gst: p.gstin || '', address: p.address || '' });
    const doc = JSON.stringify(Object.assign({}, was, { lines, buyer, grandTotal: Number(d.total) }));
    if (doc.length > 45000) return 'It is too long for the app, so the app still shows the earlier version.';
    const first = e.by.replace(/ \(edited\)$/, '').replace(/ · edited by .*$/, '');
    const r = await gas.circle.admin({ type: 'circleQuote', number: e.number, mobile: e.mobile, device: e.device, set: { 'Surya Saathi Company': p.name, 'Contact Person': buyer.contact, Mobile: p.mobile || '', GSTIN: p.gstin || '',
      Items: lines.map((l) => `${l.name} ${l.spec} x ${l.qty}`.replace(/ {2}/g, ' ')).join('; ').slice(0, 2000), 'Sub Total': Number(d.taxable), GST: r2(Number(d.cgst) + Number(d.sgst) + Number(d.igst)), 'Grand Total': Number(d.total),
      'Made By': `${first} · edited by ${d.updated_by}`.slice(0, 200), 'Special Rates': lines.filter((l) => l.special).map((l) => `${l.name} @ ${l.price}`).join('; ').slice(0, 500), 'Estimate Data (app)': doc } });
    if (!r.ok) throw new Error(r.error);
    // the record's mark follows, so the next run does not take this for a change made in the app
    const id2 = AC.keyOf(e.number, p.mobile, e.device), now = AC.estimatesOf(co.objects((await co.read(gas, [LOG]))[LOG] || [])).find((x) => x.id === id2);
    if (now) await pool.query(`UPDATE ${T('acc_docs')} SET app_key = ?, app_sig = ? WHERE id = ?`, [now.id, sigOf(now), d.id]);
    return '';
  } catch (e) { fail('writing back ' + d.number, e); return 'The app could not be updated just now and still shows the earlier version. Open the quotation and save it once more in a minute.'; }
}

/** Why the app may not make a tax invoice from this quotation (already done on the web, or cancelled there), or ''. */
async function blocked(number, mobile) {
  const [rows] = await pool.query(`SELECT d.status, d.converted_to, d.party, i.id inv FROM ${T('acc_docs')} d LEFT JOIN ${T('acc_docs')} i ON i.number = d.converted_to AND i.kind = 'invoice' AND i.status <> 'Cancelled' WHERE d.kind = 'quote' AND d.app_key IS NOT NULL AND (d.status = 'Cancelled' OR (d.status = 'Converted' AND i.id IS NOT NULL)) AND (d.number = ? OR d.number LIKE ?)`, [String(number || ''), String(number || '').replace(/[\\%_]/g, (c) => '\\' + c) + '/%']);
  const hit = rows.find((r) => last10((typeof r.party === 'string' ? JSON.parse(r.party) : r.party).mobile) === last10(mobile));
  return !hit ? '' : hit.status === 'Cancelled' ? 'This quotation was cancelled on the web portal.' : `This quotation is already tax invoice ${hit.converted_to}, made on the web portal.`;
}

module.exports = { sync, keepUp, soon, push, blocked };
