'use strict';
// The search box on every page: pages, parties, quotations and invoices, leads and site visits, only what this person may open.
const shell = require('./shell');
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (v) => '₹' + Math.round(Number(v || 0)).toLocaleString('en-IN');
const MAX = 8;
const enc = encodeURIComponent;

/** [{ title, n, more, rows: [{ href, name, sub, right }] }]; inv asks the project invoices ('list'). */
async function find(user, q, inv) {
  const out = [], low = q.toLowerCase();
  const add = (title, list, more, row) => { if (list.length) out.push({ title, n: list.length, more: list.length > MAX ? more : '', rows: list.slice(0, MAX).map(row) }); };
  add('Pages', shell.pages(user, q), '', ([href, name, sub]) => ({ href, name, sub }));
  if (q.length < 2) return out;
  if (shell.accounts(user)) {
    const A = require('./accounts');
    add('Parties', await A.parties({ q }), '/accounts/parties?q=' + enc(q), (r) => ({ href: '/accounts/parties/view?id=' + r.id, name: r.name, sub: [r.kind, r.mobile, r.gstin, r.place].filter(Boolean).join(' · ') }));
    for (const [kind, title, base] of [['quote', 'Quotations', '/accounts/quotes'], ['invoice', 'Tax invoices: Accounts', '/accounts/invoices']]) {
      add(title, await A.docs(kind, { q }), base + '?q=' + enc(q), (r) => ({ href: base + '/view?id=' + r.id, name: r.number, sub: r.party.name + ' · ' + r.status, right: inr(r.total) }));
    }
  }
  if (user.sales) {
    const sl = require('./sales'), scope = user.salesScope;
    let list = [];
    try { const r = await inv('list'); if (r.ok) list = (r.list.invoices || []).filter((x) => [x.number, x.name, x.mobile, x.gstin].some((t) => String(t || '').toLowerCase().includes(low))); } catch (_) {}
    add('Tax invoices: Projects', list, '', (r) => ({ href: '/sales/invoices/view?no=' + enc(r.number), name: r.number, sub: r.name + (r.cancelled ? ' · Cancelled' : ''), right: inr(r.total) }));
    // the backend team sees only the leads assigned to it, as on the Leads page
    add('Leads', await sl.leads(Object.assign({ q, scope }, user.backend ? { exec: user.name } : {})), '/sales/leads?q=' + enc(q), (r) => ({ href: '/sales/leads?q=' + enc(r.mobile || r.customer), name: r.customer, sub: [r.mobile, r.area, r.stage, r.executive].filter(Boolean).join(' · ') }));
    add('Site visits', await sl.visits({ q, scope }), '/sales/visits?q=' + enc(q), (r) => ({ href: '/sales/visits?q=' + enc(r.visit_no), name: r.customer, sub: [r.visit_no, r.whatsapp, r.system_name].filter(Boolean).join(' · ') }));
  }
  if (user.install) {
    try {
      const I = require('./installation'), d = await I.soon(user, 1500);
      if (d) add('Installation sites', d.list.filter((s) => [s['Customer Name'], s.Mobile, s['Site ID'], s['CA No.'], s['PM Surya Ghar App No.']].some((t) => String(t || '').toLowerCase().includes(low))), '/installation?f=all&q=' + enc(q), (s) => ({ href: '/installation/site?id=' + enc(I.idOf(s)), name: s['Customer Name'], sub: [I.idOf(s), s.Mobile, s.District, I.label(s.Status)].filter(Boolean).join(' · ') }));
    } catch (_) {}
  }
  return out;
}

const page = (q, found) => `<h1>Search</h1><p class="sub">${q ? `Results for “${esc(q)}”` : 'Type a name, mobile number, quotation or invoice number, or the name of a page.'}</p>
${found.map((g) => `<section class="box" style="padding:0;margin-bottom:16px;overflow:hidden"><div style="display:flex;padding:12px 18px"><h2 style="margin:0">${esc(g.title)}</h2>${g.more ? `<a href="${esc(g.more)}" style="margin-left:auto;font-weight:600">See all ${g.n}</a>` : ''}</div>
${g.rows.map((r) => `<a class="todo" href="${esc(r.href)}"><span><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span>${r.right ? `<em>${esc(r.right)}</em>` : ''}</a>`).join('')}</section>`).join('')}
${q && !found.length ? '<div class="box">Nothing found. Try part of the name, or the last digits of the mobile number.</div>' : ''}`;

module.exports = { find, page };
