'use strict';
// The Accounts pages (/accounts/…). Founders and accounts staff use everything; the backend team makes quotations,
// invoices and payments but cannot cancel or change settings. Every form that saves checks the login's form token.
const crypto = require('crypto');
const A = require('./accounts');
const AV = require('./accounts-views');
const PDF = require('./accounts-pdf');

const JS_CSP = { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };

/** Who may do what here. */
function rights(user) {
  const manage = !!(user.admin || user.role === 'Accounts');
  return { use: manage || !!user.backend, manage };
}

/** The published B2B price list as items for the invoice form: description, HSN, unit, rate per unit (without GST), GST %. */
async function products() {
  let pub = null; try { pub = await require('./prices').latest(); } catch (_) {}
  if (!pub) return [];
  const hsn = pub.data.hsn || [];
  const out = [], seen = new Set();
  for (const it of pub.data.items || []) {
    if (String(it.rate || '') === '') continue;
    const desc = [it.product, it.brand, it.spec].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (!desc || seen.has(desc.toLowerCase())) continue; seen.add(desc.toLowerCase());
    const cands = hsn.filter((h) => h.category === it.category);
    const h = cands.find((x) => x.word && desc.toLowerCase().includes(String(x.word).toLowerCase())) || cands.find((x) => !x.word);
    const each = (r) => { const n = Number(r) || 0; return /wp/i.test(it.rate_basis || '') && Number(it.wp) > 0 ? Math.round(n * Number(it.wp) * 100) / 100 : n; };
    out.push({ desc, hsn: h ? String(h.code).replace(/\D/g, '').slice(0, 8) : '', unit: A.unitOf(it.unit), rate: each(it.rate), fr: each(it.rate_fr), gst: it.gst === '' ? '' : Number(it.gst) });
  }
  return out;
}

/** A saved document as form values (to edit, copy or convert). */
function formOf(d) {
  const p = d.party || {};
  const f = { party_id: d.party_id, p_name: p.name, p_gstin: p.gstin, p_mobile: p.mobile, p_email: p.email, p_address: p.address, p_place: p.place, p_pincode: p.pincode, p_state: p.state,
    btype: d.b2b ? 'B2B' : 'B2C', inclusive: d.inclusive ? '1' : '0', notes: d.notes || '', terms: d.terms || '', po_no: d.po_no || '', po_date: d.po_date || '', due_date: d.due_date || '', valid_till: d.valid_till || '',
    lines: d.lines.map((l) => ({ desc: l.desc, hsn: l.hsn, qty: l.qty, unit: l.unit, rate: l.rate, disc: l.disc || '', gst: l.gst })) };
  return f;
}
/** A party as values for the form. */
const partyValues = (r) => ({ party_id: r.id, p_name: r.name, p_gstin: r.gstin, p_mobile: r.mobile, p_email: r.email, p_address: r.address, p_place: r.place, p_pincode: r.pincode, p_state: r.state });
/** The posted form's item rows back into rows for the form, when it is shown again with an error. */
function linesOf(f) {
  const out = [];
  for (let i = 0; i < Math.min(Number(f.n) || 0, 60); i++) {
    const g = (k) => f['l' + i + '_' + k] || '';
    if (g('desc') || g('qty') || g('rate')) out.push({ desc: g('desc'), hsn: g('hsn'), qty: g('qty'), unit: g('unit'), rate: g('rate'), disc: g('disc'), gst: g('gst') });
  }
  return out;
}

async function handle(c) {
  const { req, res, p, q, user, send, go, raw, sameSite, v } = c;
  if (!(p === '/accounts' || p.startsWith('/accounts/'))) return false;
  const can = rights(user);
  if (!can.use) { send(res, 403, 'The Accounts pages are for founders, accounts and the backend team.', 'text/plain'); return true; }
  const s = await A.settings();
  if (req.method === 'GET') await require('./accounts-circle').keepUp();
  const page = (title, body, code, js) => send(res, code || 200, v.layout({ tab: p, title, body, user, quiet: true, connected: true, sync: null, live: true }), undefined, js ? JS_CSP : undefined);
  const clip = (x, n) => String(x || '').slice(0, n || 100);
  const note = clip(q.note, 300), error = clip(q.bad, 300);
  const back = (to, msg, bad) => go(res, to + (to.includes('?') ? '&' : '?') + (bad ? 'bad=' : 'note=') + encodeURIComponent(String(msg).slice(0, 300)));
  const words = v.rupeesInWords;

  if (p === '/accounts/app.js') { send(res, 200, require('fs').readFileSync(require('path').join(__dirname, 'static', 'accounts.js')), 'text/javascript; charset=utf-8', { 'Cache-Control': 'private, max-age=600' }); return true; }

  // ---------------------------------------------------------------- saving
  let f = null;
  if (req.method === 'POST') {
    try { f = Object.fromEntries(new URLSearchParams(await raw(req, 400000))); } catch (_) { send(res, 413, 'Too much in one form.', 'text/plain'); return true; }
    if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) { page('Not saved', '<h1>Not saved</h1><div class="note bad">This page was open from an earlier login. Go back, refresh and try again.</div>', 403); return true; }
    const by = user.name;
    try {
      if (p === '/accounts/settings') {
        if (!can.manage) throw new Error('Only founders and accounts can change the settings.');
        await A.saveSettings(f); back('/accounts/settings', 'Saved.'); return true;
      }
      if (p === '/accounts/parties/save') {
        let id;
        const CP = require('./circle-parties'), was = f.id ? await CP.before(f.id) : null;
        try { if (was) CP.check(was, f); id = await A.saveParty(f, by); } catch (e) { page(f.id ? 'Edit party' : 'New party', AV.partyFormPage({ user, p: Object.assign({}, f, { id: Number(f.id) || 0 }), error: e.message }), 409); return true; }
        const said = was ? await CP.push(was, id) : '';
        back('/accounts/parties/view?id=' + id, 'Party saved.' + (said ? ' ' + said : '')); return true;
      }
      for (const kind of ['quote', 'invoice']) {
        const base = AV.KIND[kind].base;
        if (p === base + '/new' || p === base + '/edit') {
          const editing = p.endsWith('/edit');
          if (editing && kind === 'invoice' && !can.manage) throw new Error('Only founders and accounts can edit a tax invoice.');
          const again = async (err) => page((editing ? 'Edit ' : 'New ') + AV.KIND[kind].one, AV.docFormPage(kind, { user, s, editing, error: err, f: Object.assign({}, f, { lines: linesOf(f), id: f.id, no: f.no }), parties: await A.parties(), products: await products() }), err ? 409 : 200, true);
          if (f.go === 'back') { await again(''); return true; }
          if (f.go !== 'save') {
            // the check page: everything worked out, nothing saved
            let d;
            try {
              const pr = A.partyIn({ kind: f.p_kind, name: f.p_name, gstin: f.p_gstin, mobile: f.p_mobile, email: f.p_email, address: f.p_address, place: f.p_place, pincode: f.p_pincode, state: f.p_state });
              const di = await A.docIn(kind, f);
              d = { party: Object.assign(pr, { gstin: pr.gstin || '' }), c: di.c, pos: di.pos, inclusive: di.inclusive };
            } catch (e) { await again(e.message); return true; }
            page('Check the ' + AV.KIND[kind].one, AV.docCheckPage(kind, Object.assign(d, { f, s, user, words, action: p })));
            return true;
          }
          let id;
          try { id = editing ? await A.editDoc(f.id, f, by) : await A.createDoc(kind, f, by); } catch (e) { await again(e.message); return true; }
          const d = await A.doc(id);
          console.log(new Date().toISOString(), 'accounts', kind, editing ? 'edited' : 'made', d.number, 'by', by);
          back(base + '/view?id=' + id, `${AV.KIND[kind].One} ${d.number} ${editing ? 'changed' : 'saved'}.`); return true;
        }
        if (p === base + '/cancel') {
          if (!can.manage) throw new Error('Only founders and accounts can cancel.');
          await A.cancelDoc(f.id, by, f.reason); const d = await A.doc(f.id);
          console.log(new Date().toISOString(), 'accounts', kind, 'cancelled', d.number, 'by', by);
          back(base + '/view?id=' + d.id, 'Cancelled. The number is not used again.'); return true;
        }
      }
      if (p === '/accounts/quotes/status') { await A.setQuoteStatus(f.id, f.status, by); back('/accounts/quotes/view?id=' + Number(f.id), 'Marked ' + f.status.toLowerCase() + '.'); return true; }
      if (p === '/accounts/invoices/irn') { await A.setIrn(f.id, f, by); back('/accounts/invoices/view?id=' + Number(f.id), 'Saved.'); return true; }
      if (p === '/accounts/payments/new') {
        let id;
        try { id = await A.createPayment(f, by); } catch (e) { page('Payment', AV.paymentFormPage({ user, s, f, error: e.message, parties: await A.parties(), invoices: await openInvoices() }), 409); return true; }
        const m = await A.payment(id);
        console.log(new Date().toISOString(), 'accounts payment', m.number, m.amount, 'by', by);
        back('/accounts/payments/view?id=' + id, `${m.number} saved: ${m.dir === 'in' ? 'received from' : 'paid to'} ${m.party_name}.`); return true;
      }
      if (p === '/accounts/payments/cancel') {
        if (!can.manage) throw new Error('Only founders and accounts can cancel a payment.');
        await A.cancelPayment(f.id, by, f.reason); back('/accounts/payments/view?id=' + Number(f.id), 'Payment cancelled.'); return true;
      }
      if (p === '/accounts/ewaybill/save') {
        try { await A.saveEwb(f.id, f, by); } catch (e) { const d = await A.doc(f.id); if (!d) throw e; page('E-way bill', AV.ewbPage({ user, s, d, f, error: e.message }), 409); return true; }
        back('/accounts/ewaybill?id=' + Number(f.id), 'Transport details saved. Download the JSON and upload it on the e-way bill portal.'); return true;
      }
      if (p === '/accounts/ewaybill/number') { await A.setEwbNo(f.id, f, by); back('/accounts/ewaybill?id=' + Number(f.id), 'E-way bill number saved. It now prints on the invoice.'); return true; }
      send(res, 404, 'Not found', 'text/plain'); return true;
    } catch (e) {
      page('Not saved', `<h1>Not saved</h1><div class="note bad">${v.esc(e.message || 'Something went wrong.')}</div><p><a href="javascript:history.back()">Go back</a></p>`, 409);
      return true;
    }
  }
  if (req.method !== 'GET') { send(res, 405, 'Not allowed', 'text/plain'); return true; }

  // ---------------------------------------------------------------- pages
  const pdfOut = (buf, name, inline) => send(res, 200, buf, 'application/pdf', { 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\w.-]+/g, '-')}"`, 'Cache-Control': 'private, no-store' });
  const csvOut = (text, name) => send(res, 200, text, 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${name}"` });
  const fyFrom = A.fyRange(A.today())[0];
  const range = { from: A.isDay(q.from) ? q.from : '', to: A.isDay(q.to) ? q.to : '' };

  if (p === '/accounts') { page('Accounts', AV.overviewPage({ o: await A.overview(), note, error })); return true; }
  if (p === '/accounts/settings') { page('Accounts settings', AV.settingsPage({ user, s, note, error, canEdit: can.manage })); return true; }

  if (p === '/accounts/parties' || p === '/accounts/parties.csv') {
    const AC = require('./accounts-circle'); await AC.sync(); // the app's B2B customers are parties too, even ones added a moment ago
    const app = await AC.logins(), words = (id) => (app.get(id) || []).map((c) => c.contact + ' ' + c.mobile).join(' ');
    const rows = await AC.addTo(await A.parties({ q: clip(q.q, 60), kind: ['Customer', 'Franchisee', 'Supplier'].includes(q.kind) ? q.kind : '', words }));
    for (const r of rows) r.logins = app.get(r.id) || [];
    if (p.endsWith('.csv')) { csvOut(AV.partiesCsv(rows), `parties-${A.today()}.csv`); return true; }
    page('Parties', AV.partiesPage({ rows, q: clip(q.q, 60), kind: q.kind || '', note, error })); return true;
  }
  if (p === '/accounts/parties/new') { page('New party', AV.partyFormPage({ user, p: { kind: A.KINDS.includes(q.kind) ? q.kind : 'Customer', state: s.state } })); return true; }
  if (p === '/accounts/parties/edit') { const r = await A.party(q.id); if (!r) return go(res, '/accounts/parties'), true; page('Edit party', AV.partyFormPage({ user, p: r })); return true; }
  if (p === '/accounts/parties/view' || p === '/accounts/parties/statement.csv') {
    const st = await A.statement(q.id, range.from, range.to, await require('./accounts-circle').entries(q.id)); if (!st) return go(res, '/accounts/parties'), true;
    if (p.endsWith('.csv')) { csvOut(AV.statementCsv(st), `statement-${st.party.name.replace(/[^\w]+/g, '-')}.csv`); return true; }
    page(st.party.name, AV.statementPage({ user, st, logins: (await require('./accounts-circle').logins()).get(st.party.id) || [], from: range.from, to: range.to, note, error })); return true;
  }

  for (const kind of ['quote', 'invoice']) {
    const K = AV.KIND[kind], base = K.base;
    if (p === base || (kind === 'invoice' && p === '/accounts/invoices.csv')) {
      const fl = { from: range.from || (p.endsWith('.csv') ? fyFrom : ''), to: range.to, status: clip(q.status, 12), q: clip(q.q, 60) };
      const all = await A.docs(kind, kind === 'quote' ? Object.assign({}, fl, { status: '' }) : fl), rows = kind === 'quote' && fl.status ? all.filter((r) => r.status === fl.status) : all;
      if (p.endsWith('.csv')) { csvOut(A.registerCsv(rows), `invoice-register-${fl.from || 'all'}-to-${fl.to || A.today()}.csv`); return true; }
      if (kind === 'quote') {
        // the cost estimates made in the app stand in the same list, for everyone who uses Accounts
        const AC = require('./accounts-circle'), got = await AC.estimates(), app = AC.pick(got.rows, fl);
        const both = (list) => list.concat(app.slice(0, 500)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        const shown = fl.status === 'App' ? app.slice(0, 500) : fl.status ? rows : both(rows);
        const sel = shown.find((r) => String(r.id) === String(q.sel)) || shown[0], party = sel && sel.app ? AC.partyOf(sel, await A.parties()) : null;
        page(K.many, AV.quotesPage({ all, rows: shown, app: { n: app.length, total: app.reduce((a, r) => a + r.total, 0), failed: got.failed }, party, f: fl, sel: clip(q.sel, 20), note, error })); return true;
      }
      page(K.many, AV.docsPage(kind, { rows, f: fl, note, error })); return true;
    }
    if (p === base + '/new' || p === base + '/edit') {
      const editing = p.endsWith('/edit');
      let f = { date: A.today(), ref: crypto.randomUUID(), lines: [] }, copied = '';
      if (editing) {
        const d = await A.doc(q.id); if (!d || d.kind !== kind) return go(res, base), true;
        if (kind === 'invoice' && !can.manage) return back(base + '/view?id=' + d.id, 'Only founders and accounts can edit a tax invoice.', true), true;
        f = Object.assign(formOf(d), { id: d.id, no: d.number, date: d.date, ref: d.ref });
      } else if (q.quote || q.copy) {
        const d = await A.doc(q.quote || q.copy);
        if (d) Object.assign(f, formOf(d), q.quote && d.kind === 'quote' ? { from_quote: d.id, terms: undefined } : {}, kind !== d.kind ? { terms: undefined, valid_till: '' } : {});
        if (kind === 'quote') f.valid_till = '';
        if (d && q.copy && d.kind === kind) copied = `Copied from ${d.number}. Check it and save; it is saved under a new number and ${d.number} stays as it is.`;
      } else if (kind === 'quote' && q.estimate) {
        const AC = require('./accounts-circle'); let e = null;
        try { e = await AC.estimate(String(q.estimate)); } catch (_) { return back(base + '?status=App', 'The app estimates cannot be read right now. Try again in a minute.', true), true; }
        if (!e || !e.lines.length) return back(base + '?status=App', e ? `${e.number} was made by an older app that did not save its items, so it cannot be turned into a quotation.` : 'That estimate is no longer there.', true), true;
        const r = AC.partyOf(e, await A.parties());
        Object.assign(f, r ? partyValues(r) : { p_name: e.name, p_gstin: e.gstin, p_mobile: e.mobile, p_state: e.gstin ? e.gstin.slice(0, 2) : s.state }, { lines: e.lines, inclusive: '0' });
        f.btype = f.p_gstin ? 'B2B' : 'B2C';
        copied = `Filled from app estimate ${e.number} (₹${Math.round(e.total).toLocaleString('en-IN')}) with the rates given there. Check it and save; it gets its own quotation number and the estimate stays as it is.`;
      } else if (q.party) {
        const r = await A.party(q.party);
        if (r) Object.assign(f, partyValues(r));
      }
      page((editing ? 'Edit ' : 'New ') + K.one, AV.docFormPage(kind, { user, s, f, editing, parties: await A.parties(), products: await products(), note: note || copied, error }), 200, true); return true;
    }
    if (p === base + '/view' || p === base + '/pdf' || p === base + '/cancel') {
      const d = await A.doc(q.id); if (!d || d.kind !== kind) return go(res, base), true;
      if (p.endsWith('/pdf')) { pdfOut(await PDF.docPdf(d, s, words), `${kind === 'quote' ? 'Quotation' : 'Tax-Invoice'}-${d.number}.pdf`, q.inline === '1'); return true; }
      if (p.endsWith('/cancel')) {
        if (!can.manage || d.status === 'Cancelled') return go(res, base + '/view?id=' + d.id), true;
        page('Cancel', AV.cancelPage(K.one, { user, number: d.number, id: d.id, action: base + '/cancel', back: base + '/view?id=' + d.id,
          text: kind === 'invoice' ? 'The invoice stays in the list marked Cancelled and its number is never used again. If an e-way bill or e-invoice (IRN) was made for it, cancel those on the government portals too (within 24 hours). For a mistake found after the invoice reached the buyer, a credit note is usually the right step; ask your accountant.' : 'The quotation stays in the list marked Cancelled.' }));
        return true;
      }
      const pays = kind === 'invoice' ? (await A.payments({})).filter((m) => m.doc_id === d.id) : [];
      page(K.One + ' ' + d.number, AV.docViewPage(kind, { d, s, user, can, received: kind === 'invoice' ? await A.received(d.id) : 0, payments: pays, note, error })); return true;
    }
  }

  if (p === '/accounts/payments' || p === '/accounts/payments.csv') {
    const fl = { dir: ['in', 'out'].includes(q.dir) ? q.dir : '', from: range.from, to: range.to };
    const rows = await A.payments(fl);
    if (p.endsWith('.csv')) { csvOut(AV.paymentsCsv(rows), `payments-${A.today()}.csv`); return true; }
    page('Payments', AV.paymentsPage({ rows, f: fl, note, error })); return true;
  }
  if (p === '/accounts/payments/new') {
    const f = { dir: q.dir === 'out' ? 'out' : 'in', date: A.today(), form_ref: crypto.randomUUID(), party_id: q.party || '', doc_id: q.doc || '' };
    if (q.doc) { const d = await A.doc(q.doc); if (d && d.kind === 'invoice') f.amount = Math.max(0, Math.round((Number(d.total) - await A.received(d.id)) * 100) / 100) || ''; }
    page('Payment', AV.paymentFormPage({ user, s, f, parties: await A.parties(), invoices: await openInvoices(q.party) })); return true;
  }
  if (p === '/accounts/payments/view' || p === '/accounts/payments/pdf' || p === '/accounts/payments/cancel') {
    const m = await A.payment(q.id); if (!m) return go(res, '/accounts/payments'), true;
    if (p.endsWith('/pdf')) { pdfOut(await PDF.paymentPdf(m, s, words), `${m.dir === 'in' ? 'Receipt' : 'Payment'}-${m.number}.pdf`, q.inline === '1'); return true; }
    if (p.endsWith('/cancel')) {
      if (!can.manage || m.status === 'Cancelled') return go(res, '/accounts/payments/view?id=' + m.id), true;
      page('Cancel payment', AV.cancelPage('payment', { user, number: m.number, id: m.id, action: '/accounts/payments/cancel', back: '/accounts/payments/view?id=' + m.id, text: 'The payment stays in the list marked Cancelled and no longer counts in the party\'s balance. Its number is not used again.' }));
      return true;
    }
    page('Payment ' + m.number, AV.paymentViewPage({ m, can, words, note, error })); return true;
  }

  if (p === '/accounts/ewaybill' || p === '/accounts/ewaybill.json') {
    const d = await A.doc(q.id); if (!d || d.kind !== 'invoice') return go(res, '/accounts/ewaybills'), true;
    if (p.endsWith('.json')) {
      if (!d.ewb) return back('/accounts/ewaybill?id=' + d.id, 'Save the transport details first.', true), true;
      send(res, 200, JSON.stringify(A.ewbJson([{ d, e: d.ewb }], s), null, 1), 'application/json', { 'Content-Disposition': `attachment; filename="EWB-${d.number.replace(/[^\w-]+/g, '-')}.json"` }); return true;
    }
    page('E-way bill ' + d.number, AV.ewbPage({ user, s, d, note, error })); return true;
  }
  if (p === '/accounts/ewaybills' || p === '/accounts/ewaybills.json') {
    const fl = { from: range.from || A.addDays(A.today(), -30), to: range.to };
    const rows = (await A.docs('invoice', fl)).filter((d) => d.status !== 'Cancelled' && (Number(d.total) > 50000 || d.ewb || d.ewb_no));
    const ready = rows.filter((d) => d.ewb && !d.ewb_no);
    if (p.endsWith('.json')) {
      if (!ready.length) return back('/accounts/ewaybills', 'No invoice has transport details waiting for an e-way bill.', true), true;
      send(res, 200, JSON.stringify(A.ewbJson(ready.map((d) => ({ d, e: d.ewb })), s), null, 1), 'application/json', { 'Content-Disposition': `attachment; filename="EWB-bulk-${A.today()}.json"` }); return true;
    }
    page('E-way bills', AV.ewbListPage({ rows, f: fl, ready: ready.length, note, error })); return true;
  }

  if (p.startsWith('/accounts/tally')) {
    const fl = { from: range.from || fyFrom, to: range.to || A.today() };
    if (p === '/accounts/tally') { page('Export to Tally', AV.tallyPage({ f: fl, s, solar: !!c.solarInvoices, note, error })); return true; }
    const inv = q.inv === '1' ? (await A.docs('invoice', fl)).reverse() : [];
    const pays = q.pay === '1' ? (await A.payments(fl)).reverse() : [];
    let solar = [];
    if (q.solar === '1' && c.solarInvoices) {
      const istDay = (ms) => new Date(Number(ms) + 5.5 * 3600000).toISOString().slice(0, 10);
      solar = (await c.solarInvoices()).map((r) => Object.assign({}, r, { dateIso: istDay(r.date) })).filter((r) => r.dateIso >= fl.from && r.dateIso <= fl.to).sort((a, b) => (a.dateIso < b.dateIso ? -1 : 1));
    }
    const x = A.tallyXml({ invoices: inv, payments: pays, solar }, s);
    if (p === '/accounts/tally/check') { page('Export to Tally', AV.tallyPage({ f: fl, s, solar: !!c.solarInvoices, counts: x.counts })); return true; }
    const tag = `${fl.from}-to-${fl.to}`;
    if (p === '/accounts/tally/masters.xml') { send(res, 200, x.masters, 'application/xml; charset=utf-8', { 'Content-Disposition': `attachment; filename="tally-masters-${tag}.xml"` }); return true; }
    if (p === '/accounts/tally/vouchers.xml') { send(res, 200, x.vouchers, 'application/xml; charset=utf-8', { 'Content-Disposition': `attachment; filename="tally-vouchers-${tag}.xml"` }); return true; }
  }
  send(res, 404, 'Not found', 'text/plain');
  return true;
}

async function openInvoices(party) {
  const rows = await A.docs('invoice', party ? { party } : {});
  return rows.filter((d) => d.status !== 'Cancelled' && Number(d.total) - Number(d.received) > 0.004).slice(0, 300);
}
module.exports = { handle, rights, products };
