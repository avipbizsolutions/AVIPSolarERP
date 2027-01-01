'use strict';
// Addresses of the working pages of B2B: stock and its counts, the stock statement, installers and transporters, tax invoices made in the app.
// Who may do what follows the person's B2B role in the common login, exactly as in the app (b2b.js `rights`).
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const B = require('./b2b'), ci = require('./circle'), V = require('./b2b-views');
const { num } = require('./sales-money');
const { txt } = require('./sales-acts');

const MINE = ['/b2b/stock', '/b2b/stock/count', '/b2b/stock/count.js', '/b2b/stock/past', '/b2b/stock/do', '/b2b/stock/statement.pdf', '/b2b/stock/statement.csv', '/b2b/installers', '/b2b/transporters', '/circle/invoices', '/circle/invoice/money'];
const JS_CSP = "default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

async function handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas }) {
  const who = user.circle || { role: '', mobile: '' }, can = B.rights(who.role), u = { name: user.name, mobile: who.mobile, circle: who.role }, enc = encodeURIComponent;
  const tab = p.startsWith('/b2b/stock') ? '/b2b/stock' : p.startsWith('/circle/invoice') ? '/circle/invoices' : p;
  const show = (title, body, code, extra) => send(res, code || 200, v.layout({ tab, title, body, user, quiet: true, connected: true, sync: null, live: true }), 'text/html; charset=utf-8', extra);
  const stop = (t, code) => show('B2B', `<h1>B2B</h1><div class="note bad">${t}</div><p><a class="btn o" href="${tab}">Go back</a></p>`, code || 409);
  const allowed = { '/b2b/stock': can.stock, '/b2b/installers': can.installers, '/b2b/transporters': can.transporters, '/circle/invoices': can.invoice }[tab];
  if (!allowed) return send(res, 403, 'Your role in B2B does not include this page.', 'text/plain; charset=utf-8');
  if (p === '/b2b/stock/count.js') return send(res, 200, fs.readFileSync(path.join(__dirname, 'static', 'count.js')), 'text/javascript; charset=utf-8');
  const post = req.method === 'POST'; let f = {};
  if (req.method !== 'GET' && !(post && ['/b2b/stock/do', '/b2b/installers', '/b2b/transporters', '/circle/invoice/money'].includes(p))) return stop('This page cannot be saved.', 405);
  if (post) {
    try { f = Object.fromEntries([...new URLSearchParams(await raw(req, 1500000))].map(([k, x]) => [k, x.slice(0, 500)])); } catch (_) { return stop('This form is too large.', 413); }
    if (!sameSite(req) || !f.csrf || f.csrf !== user.csrf) return stop('This page was open from an earlier login. Nothing was saved. Open it again.', 403);
  }

  // ---- installers and transporters
  if (p === '/b2b/installers' || p === '/b2b/transporters') {
    const kind = p.slice(5), page = async (o, code) => { await ci.dirReady(); return show(kind === 'installers' ? 'Installers' : 'Transporters', V.peoplePage(Object.assign({ user, kind, rows: (await ci.dirRows(kind)).sort((a, b) => a.name.localeCompare(b.name)), q: txt(q.q, 60), type: txt(q.type, 60), open: txt(q.open, 12), edit: can.directory, note: q.m === 'added' ? 'Added. It shows in the app too.' : q.m === 'saved' ? 'Saved. It shows in the app too.' : '' }, o)), code); };
    if (post) {
      try { const r = await ci.dirSave(u, Object.assign({}, f, { list: kind })); console.log(new Date().toISOString(), kind, r.added ? 'added' : 'corrected', r.id, 'by', user.name); return go(res, `${p}?m=${r.added ? 'added' : 'saved'}`); }
      catch (e) { return page({ f, open: Number(f.id) ? String(Number(f.id)) : 'new', error: String(e.message || e).replace(/^NOACCESS: /, '').slice(0, 200) }, 409); }
    }
    try { return await page({}); } catch (e) { console.error('Directory page:', e.message); return stop('The list could not be read. Try again in a minute.'); }
  }

  // ---- tax invoices made in the app
  if (tab === '/circle/invoices') {
    const co = require('./circle-office'); if (!(await co.moved())) return stop('Not available right now.');
    const one = async (no) => co.objects((await co.read(gas, ['Tax Invoices']))['Tax Invoices']).find((r) => String(r['Invoice No']) === String(no));
    const open = async (no, o, code) => { const inv = await one(no); return inv ? show('Tax invoices', v.circleInvoicePage(Object.assign({ user, inv, irn: user.admin, money: V.invoiceMoney(user, inv, can.cancel) }, o)), code) : stop('No such invoice.', 404); };
    try {
      if (post) {
        const no = txt(f.no, 40), amount = num(f.received); let body, op;
        if (f.what === 'pay') { if (amount === null || amount < 0) return await open(no, { error: 'Type the total received, in rupees.' }, 409); op = 'pay'; body = { number: no, received: amount }; const inv = await one(no); if (inv && amount > Number(inv['Invoice Total']) + 0.5) return await open(no, { error: 'That is more than the invoice total.' }, 409); }
        else if (f.what === 'cancel') { op = 'cancel'; body = { number: no, reason: txt(f.reason, 200) }; const inv = await one(no); if (inv && String(inv.Status) === 'Cancelled') return await open(no, {}); } else return stop('This form cannot be read.', 400);
        const r = await gas.circle.admin({ type: 'circleInvoice', op, user: u, body }); if (!r.ok) return await open(no, { error: String(r.error || '').replace(/^NOACCESS: /, '') }, 409);
        require('./accounts-circle').forget(); console.log(new Date().toISOString(), 'B2B invoice', no, op === 'pay' ? 'payment saved' : 'cancelled', 'by', user.name);
        return go(res, '/circle/invoices?no=' + enc(no) + '&note=' + enc(op === 'pay' ? 'Payment saved. It shows in the app too.' : 'The invoice is cancelled.'));
      }
      const said = { note: txt(q.note, 300), error: txt(q.bad, 300) };
      if (q.no) return await open(txt(q.no, 40), said);
      return show('Tax invoices', v.circleInvoicesPage(Object.assign({ rows: co.objects((await co.read(gas, ['Tax Invoices']))['Tax Invoices']) }, said)));
    } catch (e) { console.error('B2B invoices:', e.message); return stop('The invoices could not be read. Try again in a minute.'); }
  }

  // ---- stock
  if (!(await ci.moved())) return user.admin ? go(res, '/prices/stock') : stop('Not available right now.');
  const d = await B.products(u), mine = !!d.draft && d.draft.mobile === who.mobile;
  const stock = (o, code) => show('Stock', V.stockPage(Object.assign({ user, can, mine, show: ['Low', 'Out', 'Never'].includes(q.show) ? q.show : '', cat: txt(q.cat, 120), q: txt(q.q, 60), note: q.m === 'dropped' ? 'The count was dropped. The stock is as it was.' : '' }, d, o)), code);
  if (p === '/b2b/stock') return stock({});
  if (p === '/b2b/stock/past') { const c = can.qty ? await ci.countDetail(q.id) : null; return c ? show('Stock count', V.pastPage({ c, can, note: q.m === 'sent' ? 'The count is saved. Everyone sees the new stock now.' : '' })) : stop('This count was not found.', 404); }
  if (p.startsWith('/b2b/stock/statement')) {
    if (!can.qty) return stop('Your role does not include this.', 403);
    const s = await B.statement(u, txt(q.count, 40), q.values !== 'no'); if (!s || !s.rows.length) return stop(s ? 'Nothing has been counted yet.' : 'This count was not found.', 404);
    const name = `AVIP-Stock-Statement-${new Date(s.at + 19800000).toISOString().slice(0, 10)}`;
    return p.endsWith('.csv') ? send(res, 200, B.csv(s), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${name}.csv"` }) : send(res, 200, await B.pdf(s, user.name, v.rupeesInWords), 'application/pdf', { 'Content-Disposition': `inline; filename="${name}.pdf"` });
  }
  if (!can.count) return stop('Your role does not include counting the stock.', 403);
  const sheet = (o, code) => show('Stock count', V.countPage(Object.assign({ user, items: d.items, draft: d.draft, f: {}, no: `${d.draft.id}W${crypto.randomBytes(2).toString('hex').toUpperCase()}` }, o)), code, { 'Content-Security-Policy': JS_CSP });
  if (p === '/b2b/stock/count') return mine ? sheet({}) : go(res, '/b2b/stock');
  if (p !== '/b2b/stock/do') return go(res, '/b2b/stock');
  if (f.what === 'start' || f.what === 'force') { const r = await ci.stockStart(u, { force: f.what === 'force' && can.founder }); return r.ok ? go(res, '/b2b/stock/count') : stock({ error: r.error.replace(/^BUSY: /, '') }, 409); }
  if (f.what === 'cancel') { await ci.stockCancel(u); return go(res, '/b2b/stock?m=dropped'); }
  // the typed numbers, by product
  const no = String(f.no || ''), typed = {}, got = [], bad = [], item = new Map(d.items.map((i) => [i.id, i])); if (!/^SC-[0-9A-Z-]{6,30}$/.test(no)) return stop('This form cannot be read. Open the count again.', 400);
  for (let k = 0; k < Math.min(Number(f.n) || 0, 5000); k++) {
    const id = f['p_' + k], i = item.get(id), t = txt(f['q_' + k], 20), note = txt(f['n_' + k], 200); if (!i || (t === '' && !note)) continue;
    typed[id] = [t, note]; if (t === '') { bad.push(`${i.label}: a note without a quantity`); continue; }
    const n = num(t); if (n === null || n < 0 || n > 1e8) { bad.push(`${i.label}: "${t}" is not a quantity`); continue; }
    got.push({ item: i, qty: n, note, diff: i.qty === null ? null : Math.round((n - i.qty) * 1000) / 1000 });
  }
  const done = await ci.countDetail(no); if (done) return go(res, `/b2b/stock/past?id=${enc(no)}&m=sent`); // sent twice: the first one stands
  if (!mine) return stock({ error: d.draft ? `${d.draft.by} is counting now. Your numbers are still in this browser; submit them after that count is finished.` : 'This count is not open any more. Start a count again; your numbers were not saved.' }, 409);
  const again = (error, code) => sheet({ f: typed, no, kept: true, error }, code);
  if (f.what === 'edit') return again('');
  if (bad.length) return again('Check these: ' + bad.slice(0, 5).join('; ') + (bad.length > 5 ? ` and ${bad.length - 5} more` : '') + '.', 409);
  if (!got.length) return again('Nothing is counted yet.', 409);
  if (f.what !== 'submit') return show('Stock count', V.reviewPage({ user, items: d.items, got, no, f: typed }));
  const r = await ci.stockSubmit(u, { countId: no, items: got.map((g) => ({ id: g.item.id, category: g.item.category, name: g.item.label, unit: g.item.unit, qty: g.qty, note: g.note })) });
  if (!r.ok) return again(r.error.replace(/^[A-Z]+: /, ''), 409);
  console.log(new Date().toISOString(), 'stock count', no, got.length, 'products by', user.name); return go(res, `/b2b/stock/past?id=${enc(no)}&m=sent`);
}
module.exports = { handle, MINE };
