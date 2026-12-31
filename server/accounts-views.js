'use strict';
// The Accounts pages: overview, parties, quotations, tax invoices, payments, e-way bills, Tally export, settings.
const A = require('./accounts');
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0 = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const dmy = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]}-${m[1]}` : ''; };
const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
const sel = (name, opts, cur, extra) => `<select name="${name}" ${extra || ''}>${opts.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
const states = Object.entries(A.STATES).map(([k, v]) => [k, k + ' · ' + v]);
const hidden = (k, v) => `<input type="hidden" name="${k}" value="${esc(v)}">`;
const notes = (d) => (d.note ? `<div class="note">${esc(d.note)}</div>` : '') + (d.error ? `<div class="note bad">${esc(d.error)}</div>` : '');
const STYLE = `<style>.acc-in{width:100%}.acc-lines td{padding:4px 5px;vertical-align:top}.acc-lines input,.acc-lines select{width:100%;padding:6px 7px}.acc-lines .w-desc{min-width:220px}
.acc-tot{display:grid;grid-template-columns:auto auto;gap:4px 18px;justify-content:end;font-variant-numeric:tabular-nums;margin:10px 0}.acc-tot b{text-align:right}
.acc-form label{font-size:12.5px;color:var(--mut);display:flex;flex-direction:column;gap:3px}.acc-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px 14px;margin:8px 0 14px}
.acc-seg{display:inline-flex;flex-wrap:wrap;max-width:100%;border:1px solid #c9d3cc;border-radius:10px;overflow:hidden}.acc-seg label{flex-direction:row!important;align-items:center;gap:6px;padding:7px 12px;color:var(--ink)!important;font-size:14px!important;cursor:pointer}
.acc-seg label:has(input:checked){background:var(--pl);font-weight:600}.acc-act{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}.acc-act form{margin:0}
@media(max-width:640px){.acc-g{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}}textarea{font:inherit;padding:7px 10px;border:1px solid #c9d3cc;border-radius:9px;width:100%}</style>`;

// ------------------------------------------------------------ overview
function overviewPage(d) {
  const o = d.o;
  return `${STYLE}<h1>Accounts</h1><p class="sub">Financial year from ${dmy(o.fyFrom)} · ${o.parties} parties</p>${notes(d)}
<div class="acc-act"><a class="btn" href="/accounts/quotes/new">New quotation</a><a class="btn" href="/accounts/invoices/new">New tax invoice</a><a class="btn o" href="/accounts/payments/new?dir=in">Payment in</a><a class="btn o" href="/accounts/payments/new?dir=out">Payment out</a><a class="btn o" href="/accounts/parties/new">New party</a></div>
<div class="cards">
<div class="card"><small>Invoiced this month</small><b>${inr0(o.inv.m)}</b><i>this year ${inr0(o.inv.s)} · ${o.inv.n} invoices</i></div>
<div class="card"><small>Received this month</small><b>${inr0(o.pin.m)}</b><i>this year ${inr0(o.pin.s)}</i></div>
<div class="card"><small>Paid out this month</small><b>${inr0(o.pout.m)}</b><i>this year ${inr0(o.pout.s)}</i></div>
<div class="card"><small>To receive from parties</small><b>${inr0(o.receivable)}</b><i>all open balances</i></div>
<div class="card"><small>To pay to parties</small><b>${inr0(o.payable)}</b><i>from opening balances and advances</i></div>
<div class="card"><small>Open quotations</small><b>${inr0(o.quotes.s)}</b><i>${o.quotes.n} still valid</i></div></div>
${o.ewbDue ? `<div class="note" style="margin-top:14px">${o.ewbDue} invoice(s) of the last 30 days above ₹50,000 have no e-way bill number. <a href="/accounts/ewaybills">See them</a>. An e-way bill is needed only when goods move; ignore this for services.</div>` : ''}
<h2>Largest amounts to receive</h2><div class="tw"><table><thead><tr><th>Party</th><th>GSTIN</th><th class="n">Balance</th><th></th></tr></thead><tbody>
${o.topDue.map((p) => `<tr><td><a href="/accounts/parties/view?id=${p.id}">${esc(p.name)}</a></td><td>${esc(p.gstin)}</td><td class="n">${inr(p.balance)}</td><td><a href="/accounts/payments/new?dir=in&party=${p.id}">Record payment</a></td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nothing to receive.</td></tr>'}
</tbody></table></div>`;
}

// ------------------------------------------------------------ parties
/** Is the party in the app's B2B list, and can it log in there? */
function inApp(r) {
  const l = r.logins || [];
  const why = r.kind === 'Supplier' ? 'Not shown (supplier)' : !r.gstin ? 'Not shown (no GSTIN)' : r.app_hide ? 'Not shown (hidden)' : '';
  const login = l.length ? (l.every((c) => c.blocked) ? '<b style="color:var(--bad)">Login blocked</b>' : 'Has a login') : '';
  return (why ? `<span class="mut">${why}</span>` : 'Shown') + (login ? '<br><span class="mut" style="font-size:12px">' + login + '</span>' : '');
}
const contactOf = (r) => { const n = [...new Set((r.logins || []).map((c) => c.contact).filter((x) => x && x.toLowerCase() !== String(r.name).toLowerCase()))].join(', '); return n ? `<br><span class="mut" style="font-size:12px">${esc(n)}</span>` : ''; };
/** The party's logins in the Bihar Solar Circle app; founders can block one or reset its PIN. */
function loginBox(d) {
  const p = d.st.party, l = d.logins || [], when = (x) => (x instanceof Date ? dmy(new Date(x.getTime() + 330 * 60000).toISOString().slice(0, 10)) : '');
  if (!l.length) return '';
  const b = (c, op, label) => `<form method="post" action="/circle/partner" style="display:inline">${hidden('csrf', d.user.csrf)}${hidden('mobile', c.mobile)}${hidden('party', p.id)}${hidden('op', op)}<button class="btn o">${label}</button></form>`;
  const act = d.user && d.user.admin;
  return `<h2>Login in the Bihar Solar Circle app</h2><div class="tw"><table><thead><tr><th>Mobile (login)</th><th>Contact</th><th>Registered</th><th>Last login</th><th>Status</th>${act ? '<th></th>' : ''}</tr></thead><tbody>
${l.map((c) => `<tr><td>${esc(c.mobile)}</td><td>${esc(c.contact)}</td><td>${when(c.registered)}</td><td>${when(c.lastLogin) || '<span class="mut">Not yet</span>'}</td><td>${c.blocked ? '<b style="color:var(--bad)">Blocked</b>' : 'Active'}${c.resetPin ? '<br><span class="mut">PIN reset waiting</span>' : ''}</td>${act ? `<td style="white-space:nowrap">${c.blocked ? b(c, 'unblock', 'Unblock') : b(c, 'block', 'Block')} ${b(c, 'reset', 'Reset PIN')}</td>` : ''}</tr>`).join('')}
</tbody></table></div>${act ? '<p class="sub" style="margin-top:8px">Block stops the login. Reset PIN makes the PIN 1234 at the next login, and they then set a new one.</p>' : ''}`;
}
function partiesPage(d) {
  const tot = d.rows.reduce((a, r) => a + Number(r.balance), 0);
  return `<h1>Parties</h1><p class="sub">${d.rows.length} parties · net balance ${inr(tot)} (+ means they owe us). One list for Billing and the app: the app's B2B section shows the parties that have a GSTIN.</p>${notes(d)}
<form class="f" method="get" action="/accounts/parties"><label>Search<input name="q" value="${esc(d.q)}" placeholder="name, GSTIN, mobile, town"></label><label>Type${sel('kind', [['', 'All'], 'Customer', 'Franchisee', 'Supplier'], d.kind)}</label><button>Show</button>
<a class="btn" href="/accounts/parties/new">New party</a><a class="btn o" href="/accounts/parties.csv">Download CSV</a></form>
<div class="tw"><table><thead><tr><th>Name</th><th>Type</th><th>GSTIN</th><th>Mobile</th><th>Town / State</th><th>In the app</th><th class="n">Invoiced</th><th class="n">Received</th><th class="n">Paid out</th><th class="n">Balance</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td><a href="/accounts/parties/view?id=${r.id}"><b>${esc(r.name)}</b></a>${contactOf(r)}</td><td>${esc(r.kind)}</td><td>${esc(r.gstin) || '<span class="mut">Unregistered</span>'}</td><td>${esc(r.mobile)}</td>
<td>${esc([r.place, A.STATES[r.state]].filter(Boolean).join(', '))}</td><td>${inApp(r)}</td><td class="n">${inr(r.billed)}${r.app ? `<br><span class="mut" style="font-size:12px">incl. ${r.app} from the app</span>` : ''}</td><td class="n">${inr(r.got)}</td><td class="n">${inr(r.paid)}</td><td class="n"><b style="color:${r.balance > 0 ? 'var(--ok)' : r.balance < 0 ? 'var(--bad)' : 'inherit'}">${inr(r.balance)}</b></td>
<td style="white-space:nowrap"><a href="/accounts/parties/edit?id=${r.id}">Edit</a></td></tr>`).join('') || '<tr><td colspan="11" class="mut">No parties yet. They are also added when you make a quotation or invoice for a new name.</td></tr>'}
</tbody></table></div>`;
}
function partiesCsv(rows) {
  const q = (v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
  return '\ufeff' + [['Name', 'Type', 'GSTIN', 'Mobile', 'Email', 'Address', 'Town', 'PIN', 'State', 'Opening', 'Invoiced', 'Received', 'Paid out', 'Balance']]
    .concat(rows.map((r) => [r.name, r.kind, r.gstin, r.mobile, r.email, r.address, r.place, r.pincode, A.STATES[r.state], r.opening, r.billed, r.got, r.paid, r.balance]))
    .map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}
function partyFormPage(d) {
  const p = d.p || {};
  return `${STYLE}<h1>${p.id ? 'Edit party' : 'New party'}</h1>${notes(d)}
<form method="post" action="/accounts/parties/save" class="acc-form box">${hidden('csrf', d.user.csrf)}${p.id ? hidden('id', p.id) : ''}
<div class="acc-g"><label>Name (as it should appear in Tally)<input name="name" required maxlength="160" value="${esc(p.name)}"></label><label>Type${sel('kind', A.KINDS, p.kind || 'Customer')}</label>
<label>GSTIN (blank if unregistered)<input name="gstin" maxlength="15" value="${esc(p.gstin)}" style="text-transform:uppercase"></label><label>Mobile<input name="mobile" inputmode="numeric" maxlength="13" value="${esc(p.mobile)}"></label>
<label>Email<input name="email" type="email" maxlength="120" value="${esc(p.email)}"></label></div>
<div class="acc-g"><label style="grid-column:1/-1">Address<input name="address" maxlength="300" value="${esc(p.address)}"></label><label>Town / city<input name="place" maxlength="80" value="${esc(p.place)}"></label>
<label>PIN code<input name="pincode" inputmode="numeric" maxlength="6" value="${esc(p.pincode)}"></label><label>State (taken from the GSTIN when there is one)${sel('state', states, p.state || '10')}</label></div>
<div class="acc-g"><label>Opening balance (₹; + they owe us, − we owe them)<input name="opening" value="${esc(p.opening || '')}" placeholder="0"></label><label style="grid-column:span 2">Notes<input name="notes" maxlength="300" value="${esc(p.notes)}"></label></div>
<label style="display:flex;flex-direction:row;justify-content:flex-start;gap:8px;align-items:center;margin:4px 0 12px">${hidden('app_form', 1)}<input type="checkbox" name="app_show" value="1"${p.app_form ? (p.app_show ? ' checked' : '') : p.app_hide ? '' : ' checked'} style="width:auto"> Show in the app's B2B list (only a party with a GSTIN is shown)</label>
<div class="acc-act"><button>Save party</button><a class="btn o" href="${p.id ? '/accounts/parties/view?id=' + p.id : '/accounts/parties'}">Back</a></div></form>`;
}
function statementPage(d) {
  const st = d.st, p = st.party;
  return `<h1>${esc(p.name)}</h1><p class="sub">${esc(p.kind)} · ${esc(p.gstin || 'Unregistered')} · ${esc([p.address, p.place, p.pincode, A.STATES[p.state]].filter(Boolean).join(', '))}${p.mobile ? ' · ' + esc(p.mobile) : ''}</p>${notes(d)}
<div class="acc-act"><a class="btn" href="/accounts/invoices/new?party=${p.id}">New invoice</a><a class="btn o" href="/accounts/quotes/new?party=${p.id}">New quotation</a><a class="btn o" href="/accounts/payments/new?dir=in&party=${p.id}">Payment in</a><a class="btn o" href="/accounts/payments/new?dir=out&party=${p.id}">Payment out</a><a href="/accounts/parties/edit?id=${p.id}">Edit party</a></div>
<form class="f" method="get" action="/accounts/parties/view">${hidden('id', p.id)}<label>From<input type="date" name="from" value="${esc(d.from)}"></label><label>To<input type="date" name="to" value="${esc(d.to)}"></label><button>Show</button>
<a class="btn o" href="/accounts/parties/statement.csv?${qs({ id: p.id, from: d.from, to: d.to })}">Download CSV</a></form>
<div class="cards"><div class="card"><small>Opening${d.from ? ' on ' + dmy(d.from) : ''}</small><b>${inr(st.opening)}</b></div><div class="card"><small>Closing</small><b>${inr(st.closing)}</b><i>${st.closing > 0 ? 'they owe us' : st.closing < 0 ? 'we owe them' : 'settled'}</i></div></div>
${loginBox(d)}
<h2>Account</h2><div class="tw"><table><thead><tr><th>Date</th><th>Entry</th><th>Number</th><th>Details</th><th class="n">Debit</th><th class="n">Credit</th><th class="n">Balance</th></tr></thead><tbody>
<tr><td></td><td>Opening balance</td><td></td><td></td><td></td><td></td><td class="n">${inr(st.opening)}</td></tr>
${st.rows.map((r) => `<tr><td>${dmy(r.date)}</td><td>${esc(r.kind)}</td><td><a href="${r.link}">${esc(r.no)}</a></td><td>${esc(r.note || '')}</td><td class="n">${r.dr ? inr(r.dr) : ''}</td><td class="n">${r.cr ? inr(r.cr) : ''}</td><td class="n">${inr(r.balance)}</td></tr>`).join('')}
</tbody></table></div>`;
}
function statementCsv(st) {
  const q = (v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
  return '\ufeff' + [['Date', 'Entry', 'Number', 'Details', 'Debit', 'Credit', 'Balance'], ['', 'Opening balance', '', '', '', '', st.opening]]
    .concat(st.rows.map((r) => [r.date, r.kind, r.no, r.note || '', r.dr || '', r.cr || '', r.balance])).map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

// ------------------------------------------------------------ quotations and invoices
const KIND = { quote: { one: 'quotation', One: 'Quotation', many: 'Quotations', base: '/accounts/quotes' }, invoice: { one: 'tax invoice', One: 'Tax invoice', many: 'Tax invoices', base: '/accounts/invoices' } };
const statusTag = (d) => `<span class="tag ${d.status === 'Cancelled' || d.status === 'Lost' ? 'Rejected' : d.status === 'Converted' || d.status === 'Accepted' ? 'Paid' : 'Open'}">${esc(d.status)}</span>`;
function docsPage(kind, d) {
  const K = KIND[kind], f = d.f;
  const live = d.rows.filter((r) => r.status !== 'Cancelled');
  const sum = (k) => live.reduce((a, r) => a + Number(r[k] || 0), 0);
  const stOpts = kind === 'quote' ? [['', 'All'], 'Open', 'Accepted', 'Converted', 'Lost', 'Cancelled'] : [['', 'All'], 'Issued', 'Cancelled'];
  return `<h1>${K.many}</h1><p class="sub">${live.length} · ${inr(sum('total'))}${kind === 'invoice' ? ' · received ' + inr(sum('received')) + ' · GST ' + inr(sum('cgst') + sum('sgst') + sum('igst')) : ''}</p>${notes(d)}
<form class="f" method="get" action="${K.base}"><label>From<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label>
<label>Status${sel('status', stOpts, f.status)}</label><label>Search<input name="q" value="${esc(f.q)}" placeholder="number or party"></label><button>Show</button><a class="btn" href="${K.base}/new">New ${K.one}</a>
${kind === 'invoice' ? `<a class="btn o" href="/accounts/invoices.csv?${qs(f)}">Invoice register (CSV)</a>` : ''}</form>
<div class="tw"><table><thead><tr><th>Date</th><th>Number</th><th>Party</th><th>Type</th><th class="n">Taxable</th><th class="n">GST</th><th class="n">Total</th>${kind === 'invoice' ? '<th class="n">Due</th><th>E-way bill</th>' : '<th>Valid till</th>'}<th>Status</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td style="white-space:nowrap">${dmy(r.date)}</td><td><a href="${K.base}/view?id=${r.id}"><b>${esc(r.number)}</b></a></td><td>${esc(r.party.name)}${r.party.gstin ? '<br><span class="mut">' + esc(r.party.gstin) + '</span>' : ''}</td>
<td>${r.b2b ? 'B2B' : 'B2C'}</td><td class="n">${inr(r.taxable)}</td><td class="n">${inr(Number(r.cgst) + Number(r.sgst) + Number(r.igst))}</td><td class="n"><b>${inr(r.total)}</b></td>
${kind === 'invoice' ? `<td class="n">${r.status === 'Cancelled' ? '' : inr(Number(r.total) - Number(r.received))}</td><td>${r.ewb_no ? esc(r.ewb_no) : r.status !== 'Cancelled' && r.total > 50000 ? `<a href="/accounts/ewaybill?id=${r.id}">Make</a>` : ''}</td>` : `<td>${dmy(r.valid_till)}${r.converted_to ? '<br><span class="mut">' + esc(r.converted_to) + '</span>' : ''}</td>`}
<td>${statusTag(r)}</td><td style="white-space:nowrap">${kind === 'quote' && r.status !== 'Converted' && r.status !== 'Cancelled' ? `<a href="${K.base}/edit?id=${r.id}">Edit</a> · ` : ''}${kind === 'quote' ? `<a href="${K.base}/new?copy=${r.id}">Duplicate</a> · ` : ''}<a href="${K.base}/pdf?id=${r.id}">PDF</a></td></tr>`).join('') || `<tr><td colspan="11" class="mut">No ${K.many.toLowerCase()} match.</td></tr>`}
</tbody></table></div>`;
}

/** The quotations: the list, and the picked one's details beside it (above the list on a phone). */
function quotesPage(d) {
  const f = d.f, base = '/accounts/quotes', one = d.rows.find((r) => String(r.id) === String(d.sel)) || d.rows[0];
  const link = (o) => esc(base + '?' + qs(Object.assign({ from: f.from, to: f.to, q: f.q, status: f.status }, o)));
  const web = d.rows.filter((r) => !r.app), app = d.app, total = web.filter((r) => r.status !== 'Cancelled').reduce((a, r) => a + Number(r.total || 0), 0);
  const count = (st) => (st === 'App' ? app.n : d.all.filter((r) => !st || r.status === st).length + (!st && app ? app.n : 0));
  const sums = [f.status === 'App' ? '' : `${web.length} quotation${web.length === 1 ? '' : 's'} · ${inr(total)}`, app && (!f.status || f.status === 'App') ? `${app.n} app estimate${app.n === 1 ? '' : 's'} · ${inr(app.total)}${app.n > 500 ? ' (newest 500 shown)' : ''}` : ''].filter(Boolean).join(' &nbsp;|&nbsp; ');
  const appTag = '<span class="tag" style="background:#e3eefb;color:#1d4f8c">App estimate</span>';
  const chips = ['', 'Open', 'Accepted', 'Converted', 'Lost', 'Cancelled'].concat(app ? ['App'] : []).map((st) => `<a href="${link({ status: st })}"${st === (f.status || '') ? ' class="on"' : ''}>${st === 'App' ? 'App estimates' : st || 'All'} ${count(st)}</a>`).join('');
  const can = (r) => r.status !== 'Converted' && r.status !== 'Cancelled';
  const acts = (r, c) => r.app ? `<a${c} href="${base}/new?estimate=${r.id}">Make quotation</a>` : `${can(r) ? `<a${c} href="${base}/edit?id=${r.id}">Edit</a>` : ''}<a${c} href="${base}/new?copy=${r.id}">Duplicate</a><a${c} href="${base}/pdf?id=${r.id}">PDF</a>`;
  const line = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  return `<style>.qchips{display:flex;flex-wrap:wrap;gap:4px;padding:10px 12px;border-bottom:1px solid var(--line)}.qchips a{padding:8px 12px;border-radius:9px;text-decoration:none;color:var(--mut);font-weight:600}.qchips a.on{background:var(--pl);color:var(--p)}
.qlist{flex:999 1 560px;min-width:0}.qlist th{background:#fff;color:var(--mut)}.qlist td{padding:11px}.qlist tr.on td{background:#f3f9f5}.qacts{display:flex;gap:14px;justify-content:flex-end;white-space:nowrap;font-weight:600}
.qone{flex:1 1 290px;display:flex;flex-direction:column;gap:12px}.qone .ln>div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line)}.qone .ln span{color:var(--mut)}.qone .ln b{font-variant-numeric:tabular-nums}
@media(max-width:900px){.qone.picked{order:-1}.qone:not(.picked){display:none}}</style>
<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><div><h1>Quotations</h1><p class="sub">${sums}</p></div><a class="pbtn" href="${base}/new">+ New quotation</a></div>${notes(d)}${app && app.failed ? '<div class="note bad">The app estimates could not be read just now, so some may be missing here. Refresh in a minute.</div>' : ''}
<form class="f" method="get" action="${base}">${f.status ? hidden('status', f.status) : ''}<label>From<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label><label>Search<input name="q" value="${esc(f.q)}" placeholder="number or party"></label><button class="btn o">Show</button></form>
<div class="cols"><section class="tw qlist"><div class="qchips">${chips}</div><table><thead><tr><th>Number</th><th>Party</th><th class="n">Total</th><th>Status</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr${one && r.id === one.id ? ' class="on"' : ''}><td style="white-space:nowrap"><a href="${link({ sel: r.id })}"><b>${esc(r.number)}</b></a><br><span class="mut">${dmy(r.date)}</span></td>${r.app ? `<td>${esc(r.name)}<br><span class="mut">${esc(r.gstin || r.mobile)}</span></td><td class="n"><b>${inr(r.total)}</b></td>
<td>${appTag}<br><span class="mut">${esc(r.by)}</span></td><td><div class="qacts">${acts(r, '')}</div></td></tr>` : `<td>${esc(r.party.name)}<br><span class="mut">${esc(r.party.gstin || (r.b2b ? '' : 'B2C'))}</span></td><td class="n"><b>${inr(r.total)}</b></td>
<td style="white-space:nowrap">${statusTag(r)}<br><span class="mut">${r.converted_to ? esc(r.converted_to) : r.valid_till ? 'till ' + dmy(r.valid_till) : ''}</span></td><td><div class="qacts">${acts(r, '')}</div></td></tr>`}`).join('') || '<tr><td colspan="5" class="mut">No quotations match.</td></tr>'}
</tbody></table></section>
${one && one.app ? `<aside class="box qone${d.sel ? ' picked' : ''}" aria-label="Selected estimate"><div><b style="font-size:17px">${esc(one.number)}</b> ${appTag}<div style="font-weight:600;margin-top:8px">${d.party ? `<a href="/accounts/parties/view?id=${d.party.id}">${esc(one.name)}</a>` : esc(one.name)}</div><div class="mut" style="font-size:13px">${[one.contact !== one.name ? esc(one.contact) : '', esc(one.mobile), one.gstin ? 'GSTIN ' + esc(one.gstin) : ''].filter(Boolean).join(' · ')}</div></div>
<div class="mut" style="font-size:13px">${one.items.map(esc).join('<br>')}</div>
<div class="ln">${line('Date', dmy(one.date))}${line('Taxable', inr(one.taxable))}${line('GST', inr(one.gst))}${line('Total', inr(one.total))}${line('Made by', esc(one.by))}${one.special ? line('Special rates', esc(one.special)) : ''}</div>
<a class="pbtn" style="justify-content:center" href="${base}/new?estimate=${one.id}">Make quotation</a><div class="mut" style="font-size:13px">Made in the app. To change the estimate itself, edit it in the app.</div></aside>` : one ? `<aside class="box qone${d.sel ? ' picked' : ''}" aria-label="Selected quotation"><div><b style="font-size:17px">${esc(one.number)}</b> ${statusTag(one)}<div style="font-weight:600;margin-top:8px"><a href="/accounts/parties/view?id=${one.party_id}">${esc(one.party.name)}</a></div><div class="mut" style="font-size:13px">${one.party.gstin ? 'GSTIN ' + esc(one.party.gstin) + ' · ' : ''}${one.b2b ? 'B2B' : 'B2C'}</div></div>
<div class="mut" style="font-size:13px">${one.lines.slice(0, 4).map((l) => `${esc(l.desc)} × ${l.qty}`).join('<br>')}${one.lines.length > 4 ? `<br>and ${one.lines.length - 4} more` : ''}</div>
<div class="ln">${line('Date', dmy(one.date))}${one.valid_till ? line('Valid till', dmy(one.valid_till)) : ''}${line('Taxable', inr(one.taxable))}${line('GST', inr(Number(one.cgst) + Number(one.sgst) + Number(one.igst)))}${line('Total', inr(one.total))}</div>
${can(one) ? `<a class="pbtn" style="justify-content:center" href="/accounts/invoices/new?quote=${one.id}">Make tax invoice</a>` : ''}<div style="display:flex;flex-wrap:wrap;gap:8px">${acts(one, ' class="btn o"')}</div><a href="${base}/view?id=${one.id}">Open the full quotation</a></aside>` : ''}</div>`;
}

/**
 * The quotation or invoice form. f holds the values (from a party, a quotation being converted, an edit, or a form sent back
 * with an error). Works without JavaScript; the script adds rows, fills party and product details and shows the totals as you type.
 */
function docFormPage(kind, d) {
  const K = KIND[kind], f = d.f, s = d.s;
  const lines = (f.lines || []).slice();
  const blanks = Math.max(3, 5 - lines.length); for (let i = 0; i < blanks; i++) lines.push({ desc: '', hsn: '', qty: '', unit: 'NOS', rate: '', disc: '', gst: 18 });
  const b2b = f.btype ? f.btype === 'B2B' : !!f.p_gstin;
  const incl = f.inclusive === undefined ? !b2b : f.inclusive === '1';
  const known = (d.parties || []).find((p) => p.id === Number(f.party_id));
  const pkind = f.p_kind || (known && known.kind) || 'Customer';
  const action = d.editing ? `${K.base}/edit` : `${K.base}/new`;
  const row = (l, i) => `<tr><td class="w-desc"><input name="l${i}_desc" value="${esc(l.desc)}" maxlength="300" list="acc-products" placeholder="Item or service"></td>
<td style="width:92px"><input name="l${i}_hsn" value="${esc(l.hsn)}" inputmode="numeric" maxlength="8"></td><td style="width:80px"><input name="l${i}_qty" value="${esc(l.qty)}" inputmode="decimal"></td>
<td style="width:80px">${sel('l' + i + '_unit', A.UNITS, l.unit || 'NOS')}</td><td style="width:110px"><input name="l${i}_rate" value="${esc(l.rate)}" inputmode="decimal"></td>
<td style="width:70px"><input name="l${i}_disc" value="${esc(l.disc || '')}" inputmode="decimal" placeholder="0"></td><td style="width:80px">${sel('l' + i + '_gst', A.RATES.map((r) => [r, r + '%']), l.gst === '' || l.gst === undefined ? 18 : l.gst)}</td>
<td class="n acc-amt" style="width:110px"></td><td style="width:30px"><button type="button" class="btn o acc-del" title="Remove" style="padding:4px 9px">×</button></td></tr>`;
  const products = (d.products || []).slice(0, 600);
  const data = { parties: (d.parties || []).map((p) => ({ id: p.id, name: p.name, kind: p.kind, gstin: p.gstin, mobile: p.mobile, email: p.email, address: p.address, place: p.place, pincode: p.pincode, state: p.state })),
    products, home: s.state, roundOff: s.roundOff !== '0' };
  return `${STYLE}<h1>${d.editing ? 'Edit ' + K.one + ' ' + esc(f.no) : 'New ' + K.one}</h1>${notes(d)}
${d.editing && kind === 'invoice' ? '<div class="note">The number stays. The earlier values are kept in the invoice\'s history.</div>' : ''}
<form method="post" action="${action}" class="acc-form" id="acc-doc">${hidden('csrf', d.user.csrf)}${hidden('ref', f.ref)}${d.editing ? hidden('id', f.id) : ''}${f.from_quote ? hidden('from_quote', f.from_quote) : ''}${hidden('party_id', f.party_id || '')}
<div class="box"><div class="acc-act" style="margin-top:0"><span class="acc-seg"><label><input type="radio" name="btype" value="B2B"${b2b ? ' checked' : ''}> B2B · business with GSTIN</label><label><input type="radio" name="btype" value="B2C"${b2b ? '' : ' checked'}> B2C · consumer</label></span>
<span class="acc-seg"><label><input type="radio" name="inclusive" value="0"${incl ? '' : ' checked'}> Rates without GST</label><label><input type="radio" name="inclusive" value="1"${incl ? ' checked' : ''}> Rates include GST</label></span></div>
<div class="acc-g"><label>${kind === 'quote' ? 'Quotation' : 'Invoice'} date<input type="date" name="date" value="${esc(f.date)}" max="${esc(A.today())}" required></label>
${kind === 'quote' ? `<label>Valid till<input type="date" name="valid_till" value="${esc(f.valid_till || '')}"></label>` : `<label>Payment due (optional)<input type="date" name="due_date" value="${esc(f.due_date || '')}"></label>
<label>Buyer's order no. (optional)<input name="po_no" maxlength="40" value="${esc(f.po_no || '')}"></label><label>Order date<input type="date" name="po_date" value="${esc(f.po_date || '')}"></label>`}</div>
<h2 style="margin-top:4px">Party</h2>
<div class="acc-g"><label>Name<input name="p_name" required maxlength="160" list="acc-parties" value="${esc(f.p_name)}" autocomplete="off" placeholder="Pick or type a new name"></label>
<label>GSTIN<input name="p_gstin" maxlength="15" value="${esc(f.p_gstin)}" style="text-transform:uppercase"></label><label>Mobile<input name="p_mobile" inputmode="numeric" maxlength="13" value="${esc(f.p_mobile)}"></label>
<label>Email<input name="p_email" type="email" maxlength="120" value="${esc(f.p_email)}"></label><label style="grid-column:span 2">Address<input name="p_address" maxlength="300" value="${esc(f.p_address)}"></label>
<label>Town / city<input name="p_place" maxlength="80" value="${esc(f.p_place)}"></label><label>PIN code<input name="p_pincode" inputmode="numeric" maxlength="6" value="${esc(f.p_pincode)}"></label>
<label>State / place of supply${sel('p_state', states, f.p_state || s.state)}</label><label>Party type${sel('p_kind', A.KINDS, pkind)}</label></div>
<p class="sub" style="margin:-6px 0 0">A new name is saved as a new party. With a GSTIN the place of supply is the GSTIN's state; ${esc(A.STATES[s.state])} means CGST + SGST, any other state IGST. The party type is saved with the party; a Franchisee gets the franchisee rates.</p></div>
<h2>Items</h2><div class="tw"><table class="acc-lines"><thead><tr><th>Description</th><th>HSN/SAC</th><th>Qty</th><th>Unit</th><th>Rate (₹)</th><th>Disc %</th><th>GST</th><th class="n">Amount</th><th></th></tr></thead>
<tbody id="acc-rows">${lines.map(row).join('')}</tbody></table></div>${hidden('n', lines.length)}
<div class="acc-act"><button type="button" class="btn o" id="acc-add">+ Add item</button><span class="mut" style="font-size:13px">Pick a product from the B2B price list or type any item. Blank rows are left out.</span></div>
<p class="sub" id="acc-ratenote" aria-live="polite" style="margin:0"></p>
<div class="acc-tot" id="acc-tot"></div>
<div class="acc-g"><label style="grid-column:1/-1">Notes printed on the ${K.one} (optional)<textarea name="notes" rows="2" maxlength="500">${esc(f.notes || '')}</textarea></label>
<label style="grid-column:1/-1">Terms and conditions (one per line)<textarea name="terms" rows="4" maxlength="1500">${esc(f.terms === undefined ? (kind === 'quote' ? s.quoteTerms : s.invTerms) : f.terms)}</textarea></label></div>
<div class="acc-act"><button name="go" value="check">Check ${K.one}</button><a class="btn o" href="${d.editing ? K.base + '/view?id=' + f.id : K.base}">Cancel</a></div>
<datalist id="acc-parties">${data.parties.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist><datalist id="acc-products">${products.map((p) => `<option value="${esc(p.desc)}">`).join('')}</datalist>
</form><script type="application/json" id="acc-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script src="/accounts/app.js?v=2"></script>`;
}

/** Before saving: the document as it will be, with the total in words; "Looks right" saves it, "Change" goes back to the form. */
function docCheckPage(kind, d) {
  const K = KIND[kind], f = d.f, c = d.c, p = d.party;
  const intra = d.pos === d.s.state;
  const keep = Object.entries(f).filter(([k]) => k !== 'go' && k !== 'csrf').map(([k, v]) => hidden(k, v)).join('');
  return `${STYLE}<h1>Check the ${K.one}</h1><p class="sub">Nothing is saved until you press "Looks right".</p>
<div class="box"><p style="margin:0"><b style="font-size:17px">${esc(p.name)}</b> · ${p.gstin ? 'GSTIN ' + esc(p.gstin) + ' · B2B' : 'Unregistered · B2C'}${p.kind === 'Franchisee' ? ' · <b>Franchisee</b>' : ''}<br><span class="mut">${esc([p.address, p.place, p.pincode].filter(Boolean).join(', '))} · place of supply ${esc(A.STATES[d.pos])} (${intra ? 'CGST + SGST' : 'IGST'}) · ${d.inclusive ? 'rates include GST' : 'rates without GST'} · dated ${dmy(f.date)}</span></p>
<div class="tw" style="margin-top:12px"><table><thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Taxable</th><th class="n">GST</th><th class="n">Amount</th></tr></thead><tbody>
${c.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.desc)}</td><td>${esc(l.hsn)}</td><td class="n">${l.qty} ${esc(l.unit)}</td><td class="n">${inr(l.rate)}${l.disc ? '<br><span class="mut">less ' + l.disc + '%</span>' : ''}</td><td class="n">${inr(l.taxable)}</td><td class="n">${inr(l.cgst + l.sgst + l.igst)}<br><span class="mut">@ ${l.gst}%</span></td><td class="n">${inr(l.amount)}</td></tr>`).join('')}
</tbody><tfoot><tr><td colspan="5">Taxable value</td><td class="n">${inr(c.taxable)}</td><td></td><td></td></tr>
${intra ? `<tr><td colspan="7">CGST</td><td class="n">${inr(c.cgst)}</td></tr><tr><td colspan="7">SGST</td><td class="n">${inr(c.sgst)}</td></tr>` : `<tr><td colspan="7">IGST</td><td class="n">${inr(c.igst)}</td></tr>`}
${Math.abs(c.roundOff) >= 0.005 ? `<tr><td colspan="7">Round off</td><td class="n">${inr(c.roundOff)}</td></tr>` : ''}<tr><td colspan="7"><b>Total</b></td><td class="n"><b>${inr(c.total)}</b></td></tr></tfoot></table></div>
<div class="note" style="font-size:15px;margin-top:12px">Total <b>${inr(c.total)}</b> · ${esc(d.words(c.total))}</div></div>
<form method="post" action="${d.action}" class="acc-act">${hidden('csrf', d.user.csrf)}${keep}<button name="go" value="save">Looks right, save</button><button name="go" value="back" class="btn o">Change something</button></form>`;
}

function docViewPage(kind, d) {
  const K = KIND[kind], r = d.d, can = d.can, live = r.status !== 'Cancelled';
  const due = Number(r.total) - Number(d.received || 0);
  const intra = r.pos === d.s.state;
  const post = (action, label, extra, style) => `<form method="post" action="${action}">${hidden('csrf', d.user.csrf)}${hidden('id', r.id)}${extra || ''}<button class="btn ${style || 'o'}">${label}</button></form>`;
  return `${STYLE}<h1>${K.One} ${esc(r.number)} ${statusTag(r)}</h1><p class="sub">${dmy(r.date)} · ${r.b2b ? 'B2B' : 'B2C'} · made by ${esc(r.created_by)}${r.updated_by && r.updated_at !== r.created_at ? ' · last changed by ' + esc(r.updated_by) : ''}</p>${notes(d)}
<div class="acc-act"><a class="btn" href="${K.base}/pdf?id=${r.id}">Download PDF</a><a class="btn o" href="${K.base}/pdf?id=${r.id}&inline=1" target="_blank" rel="noopener">Open PDF to print</a>
${kind === 'quote' && live && r.status !== 'Converted' ? `<a class="btn" href="/accounts/invoices/new?quote=${r.id}">Make tax invoice</a>${r.status !== 'Accepted' ? post('/accounts/quotes/status', 'Mark accepted', hidden('status', 'Accepted')) : ''}${r.status !== 'Lost' ? post('/accounts/quotes/status', 'Mark lost', hidden('status', 'Lost')) : ''}` : ''}
${kind === 'quote' && r.status !== 'Converted' && live ? `<a class="btn o" href="/accounts/quotes/edit?id=${r.id}">Edit</a>` : ''}
${kind === 'invoice' && live ? `<a class="btn o" href="/accounts/payments/new?dir=in&party=${r.party_id}&doc=${r.id}">Record payment</a><a class="btn o" href="/accounts/ewaybill?id=${r.id}">E-way bill</a>${can.manage && !r.irn && !r.ewb_no ? `<a class="btn o" href="/accounts/invoices/edit?id=${r.id}">Edit</a>` : ''}` : ''}
<a class="btn o" href="${kind === 'quote' ? '/accounts/quotes/new?copy=' + r.id : '/accounts/invoices/new?copy=' + r.id}">${kind === 'quote' ? 'Duplicate' : 'Copy to new'}</a>
${live && can.manage ? `<a href="${K.base}/cancel?id=${r.id}" style="color:var(--bad)">Cancel ${K.one}</a>` : ''}</div>
<div class="grid2"><div class="box"><span class="mut" style="font-size:12px;font-weight:600">${kind === 'quote' ? 'QUOTATION FOR' : 'BILLED TO'}</span><br><b><a href="/accounts/parties/view?id=${r.party_id}">${esc(r.party.name)}</a></b><br>
${esc([r.party.address, r.party.place, r.party.pincode].filter(Boolean).join(', '))}<br>GSTIN: ${esc(r.party.gstin || 'Unregistered')}${r.party.mobile ? '<br>Mobile: ' + esc(r.party.mobile) : ''}<br>Place of supply: ${esc(A.STATES[r.pos])} (${esc(r.pos)})</div>
<div class="box"><div class="acc-tot" style="justify-content:start;margin:0"><span>Taxable value</span><b>${inr(r.taxable)}</b>${intra ? `<span>CGST</span><b>${inr(r.cgst)}</b><span>SGST</span><b>${inr(r.sgst)}</b>` : `<span>IGST</span><b>${inr(r.igst)}</b>`}
${Number(r.round_off) ? `<span>Round off</span><b>${inr(r.round_off)}</b>` : ''}<span>Total</span><b style="font-size:20px">${inr(r.total)}</b>
${kind === 'invoice' ? `<span>Received</span><b>${inr(d.received)}</b><span>Due</span><b style="color:${due > 0 && live ? 'var(--bad)' : 'var(--ok)'}">${inr(due)}</b>` : `<span>Valid till</span><b>${dmy(r.valid_till)}</b>`}</div>
${r.converted_to ? `<p>Made into tax invoice <b>${esc(r.converted_to)}</b>.</p>` : ''}${r.from_quote ? `<p class="mut">From <a href="/accounts/quotes/view?id=${r.from_quote}">quotation</a>.</p>` : ''}</div></div>
<h2>Items</h2><div class="tw"><table><thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Taxable</th><th class="n">GST</th><th class="n">Amount</th></tr></thead><tbody>
${r.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.desc)}</td><td>${esc(l.hsn)}</td><td class="n">${l.qty} ${esc(l.unit)}</td><td class="n">${inr(l.rate)}${l.disc ? '<br><span class="mut">less ' + l.disc + '%</span>' : ''}</td><td class="n">${inr(l.taxable)}</td><td class="n">${inr(l.cgst + l.sgst + l.igst)} <span class="mut">@ ${l.gst}%</span></td><td class="n">${inr(l.amount)}</td></tr>`).join('')}</tbody></table></div>
${kind === 'invoice' ? `<h2>E-way bill and e-invoice</h2><div class="box">${r.ewb_no ? `E-way bill <b>${esc(r.ewb_no)}</b> dated ${dmy(r.ewb_date)}${r.ewb_valid ? ', valid till ' + dmy(r.ewb_valid) : ''}.` : r.ewb ? 'Transport details are saved; the JSON for the portal is ready on the <a href="/accounts/ewaybill?id=' + r.id + '">e-way bill page</a>.' : 'No e-way bill yet.'}
${live ? `<form method="post" action="/accounts/invoices/irn" class="f" style="margin-top:12px">${hidden('csrf', d.user.csrf)}${hidden('id', r.id)}<label>IRN (if an e-invoice was made)<input name="irn" maxlength="64" size="40" value="${esc(r.irn || '')}"></label><label>Ack No<input name="ack_no" maxlength="30" value="${esc(r.ack_no || '')}"></label><label>Ack date<input type="date" name="ack_date" value="${esc(r.ack_date || '')}"></label><button class="btn o">Save</button></form>` : ''}</div>
<h2>Payments received</h2><div class="tw"><table><thead><tr><th>Date</th><th>Number</th><th>Mode</th><th>Reference</th><th class="n">Amount</th></tr></thead><tbody>
${(d.payments || []).map((m) => `<tr><td>${dmy(m.date)}</td><td><a href="/accounts/payments/view?id=${m.id}">${esc(m.number)}</a></td><td>${esc(m.mode)}</td><td>${esc(m.ref)}</td><td class="n">${inr(m.amount)}${m.status === 'Cancelled' ? ' <span class="tag Rejected">Cancelled</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">None yet.</td></tr>'}</tbody></table></div>` : ''}
${r.notes ? `<h2>Notes</h2><p>${esc(r.notes)}</p>` : ''}${(r.log || []).length ? `<h2>History</h2><ul class="mut" style="font-size:13px">${r.log.map((x) => `<li>${esc(String(x.at).slice(0, 16).replace('T', ' '))} UTC · ${esc(x.by)}: ${x.cancelled !== undefined ? 'cancelled' + (x.cancelled ? ' (' + esc(x.cancelled) + ')' : '') : 'edited; before it was ' + esc(dmy(x.was.date)) + ', ' + esc(x.was.party) + ', ' + inr(x.was.total)}</li>`).join('')}</ul>` : ''}`;
}
function cancelPage(what, d) {
  return `<h1>Cancel ${esc(what)} ${esc(d.number)}?</h1><div class="note">${d.text}</div>
<form method="post" action="${d.action}" class="f">${hidden('csrf', d.user.csrf)}${hidden('id', d.id)}<label>Reason (kept in the record)<input name="reason" maxlength="200" size="50"></label>
<button style="background:var(--bad);border-color:var(--bad)">Cancel it</button><a class="btn o" href="${d.back}">Keep it</a></form>`;
}

// ------------------------------------------------------------ payments
function paymentsPage(d) {
  const f = d.f, live = d.rows.filter((r) => r.status !== 'Cancelled');
  const tin = live.filter((r) => r.dir === 'in').reduce((a, r) => a + Number(r.amount), 0), tout = live.filter((r) => r.dir === 'out').reduce((a, r) => a + Number(r.amount), 0);
  return `<h1>Payments</h1><p class="sub">In ${inr(tin)} · out ${inr(tout)} · net ${inr(tin - tout)}</p>${notes(d)}
<form class="f" method="get" action="/accounts/payments"><label>Direction${sel('dir', [['', 'In and out'], ['in', 'Payment in'], ['out', 'Payment out']], f.dir)}</label><label>From<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label><button>Show</button>
<a class="btn" href="/accounts/payments/new?dir=in">Payment in</a><a class="btn" href="/accounts/payments/new?dir=out">Payment out</a><a class="btn o" href="/accounts/payments.csv?${qs(f)}">Download CSV</a></form>
<div class="tw"><table><thead><tr><th>Date</th><th>Number</th><th></th><th>Party</th><th>Mode</th><th>Reference</th><th>Invoice</th><th class="n">Amount</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr${r.status === 'Cancelled' ? ' style="opacity:.55"' : ''}><td>${dmy(r.date)}</td><td><a href="/accounts/payments/view?id=${r.id}">${esc(r.number)}</a></td><td>${r.dir === 'in' ? '<span class="tag Paid">In</span>' : '<span class="tag Pending">Out</span>'}</td>
<td><a href="/accounts/parties/view?id=${r.party_id}">${esc(r.party_name)}</a></td><td>${esc(r.mode)}${r.mode !== 'Cash' ? '<br><span class="mut">' + esc(r.bank) + '</span>' : ''}</td><td>${esc(r.ref)}</td><td>${r.doc_no ? `<a href="/accounts/invoices/view?id=${r.doc_id}">${esc(r.doc_no)}</a>` : ''}</td>
<td class="n"><b>${inr(r.amount)}</b>${r.status === 'Cancelled' ? '<br><span class="tag Rejected">Cancelled</span>' : ''}</td><td><a href="/accounts/payments/pdf?id=${r.id}">PDF</a></td></tr>`).join('') || '<tr><td colspan="9" class="mut">No payments match.</td></tr>'}
</tbody></table></div>`;
}
function paymentsCsv(rows) {
  const q = (v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
  return '\ufeff' + [['Date', 'Number', 'Direction', 'Party', 'GSTIN', 'Mode', 'Bank / cash ledger', 'Reference', 'Invoice', 'Amount', 'Status', 'Notes']]
    .concat(rows.map((r) => [r.date, r.number, r.dir === 'in' ? 'In' : 'Out', r.party_name, r.party_gstin, r.mode, r.bank, r.ref, r.doc_no, r.amount, r.status, r.notes])).map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}
function paymentFormPage(d) {
  const f = d.f, isIn = f.dir !== 'out';
  const banks = A.banksOf(d.s);
  return `${STYLE}<h1>${isIn ? 'Payment in (money received)' : 'Payment out (money paid)'}</h1>${notes(d)}
<form method="post" action="/accounts/payments/new" class="acc-form box">${hidden('csrf', d.user.csrf)}${hidden('dir', isIn ? 'in' : 'out')}${hidden('form_ref', f.form_ref)}
<div class="acc-g"><label>Party${sel('party_id', [['', 'Choose…']].concat(d.parties.map((p) => [p.id, p.name + (p.balance ? ' (balance ' + inr(p.balance) + ')' : '')])), f.party_id, 'required')}</label>
<label>Date<input type="date" name="date" value="${esc(f.date)}" max="${esc(A.today())}" required></label><label>Amount (₹)<input name="amount" required inputmode="decimal" value="${esc(f.amount || '')}"></label>
<label>Mode${sel('mode', A.MODES, f.mode || 'Bank transfer')}</label><label>Bank account (not for cash)${sel('bank', banks.length ? banks : ['Bank Account'], f.bank)}</label>
<label>UTR / cheque no. / reference<input name="ref" maxlength="60" value="${esc(f.ref || '')}"></label></div>
${isIn ? `<div class="acc-g"><label style="grid-column:span 2">Against invoice (optional)${sel('doc_id', [['', 'On account (no particular invoice)']].concat((d.invoices || []).map((x) => [x.id, `${x.number} · ${dmy(x.date)} · ${x.party.name} · due ${inr(Number(x.total) - Number(x.received))}`])), f.doc_id)}</label></div>` : ''}
<div class="acc-g"><label style="grid-column:1/-1">Notes<input name="notes" maxlength="300" value="${esc(f.notes || '')}"></label></div>
<p class="sub">${isIn ? 'Lowers what the party owes. ' : 'For a supplier, enter what you owed them as the party\'s opening balance (minus) so the balance comes right. '}A new party is added on the <a href="/accounts/parties/new">Parties</a> page.</p>
<div class="acc-act"><button>Save payment</button><a class="btn o" href="/accounts/payments">Cancel</a></div></form>`;
}
function paymentViewPage(d) {
  const m = d.m;
  return `<h1>${m.dir === 'in' ? 'Payment in' : 'Payment out'} ${esc(m.number)} ${m.status === 'Cancelled' ? '<span class="tag Rejected">Cancelled</span>' : ''}</h1>${notes(d)}
<div class="acc-act"><a class="btn" href="/accounts/payments/pdf?id=${m.id}">Download ${m.dir === 'in' ? 'receipt' : 'voucher'} (PDF)</a>${m.status !== 'Cancelled' && d.can.manage ? `<a href="/accounts/payments/cancel?id=${m.id}" style="color:var(--bad)">Cancel payment</a>` : ''}</div>
<div class="tw"><table><tbody><tr><th>Date</th><td>${dmy(m.date)}</td></tr><tr><th>Party</th><td><a href="/accounts/parties/view?id=${m.party_id}">${esc(m.party_name)}</a></td></tr><tr><th>Amount</th><td><b>${inr(m.amount)}</b> · ${esc(d.words(m.amount))}</td></tr>
<tr><th>Mode</th><td>${esc(m.mode)}${m.mode !== 'Cash' ? ' · ' + esc(m.bank) : ''}</td></tr><tr><th>Reference</th><td>${esc(m.ref)}</td></tr><tr><th>Invoice</th><td>${m.doc_no ? `<a href="/accounts/invoices/view?id=${m.doc_id}">${esc(m.doc_no)}</a>` : 'On account'}</td></tr>
<tr><th>Notes</th><td>${esc(m.notes)}</td></tr><tr><th>Recorded by</th><td>${esc(m.created_by)} · ${esc(String(m.created_at).slice(0, 16))}</td></tr></tbody></table></div>`;
}

// ------------------------------------------------------------ e-way bills
function ewbPage(d) {
  const r = d.d, s = d.s, e = Object.assign({ mode: '1', vehicleType: 'R', fromPincode: s.pincode, fromPlace: s.place, toPincode: r.party.pincode || '', toPlace: r.party.place || '', toAddr: r.party.address || '', distance: '' }, r.ewb || {}, d.f || {});
  return `${STYLE}<h1>E-way bill for ${esc(r.number)}</h1><p class="sub">${esc(r.party.name)} · ${inr(r.total)} · ${dmy(r.date)}</p>${notes(d)}
<div class="note"><b>How it works.</b> 1. Fill the transport details and save. 2. Download the JSON file. 3. On <b>ewaybillgst.gov.in</b> log in, go to e-Waybill → Generate Bulk, choose the file and upload. 4. Type the 12-digit e-way bill number it gives back in the box at the bottom, so it is printed on the invoice.
${r.total <= 50000 ? '<br>This invoice is ₹50,000 or less: an e-way bill is usually not needed.' : ''}</div>
<form method="post" action="/accounts/ewaybill/save" class="acc-form box">${hidden('csrf', d.user.csrf)}${hidden('id', r.id)}
<div class="acc-g"><label>Mode of transport${sel('mode', Object.entries(A.EWB_MODES), e.mode)}</label><label>Vehicle number<input name="vehicleNo" maxlength="15" value="${esc(e.vehicleNo || '')}" placeholder="BR01AB1234" style="text-transform:uppercase"></label>
<label>Vehicle type${sel('vehicleType', [['R', 'Regular'], ['O', 'Over-dimensional cargo']], e.vehicleType)}</label><label>Approximate distance (km)<input name="distance" inputmode="numeric" value="${esc(e.distance)}" placeholder="0 = portal works it out"></label></div>
<div class="acc-g"><label>Transporter name (optional)<input name="transporterName" maxlength="100" value="${esc(e.transporterName || '')}"></label><label>Transporter ID / GSTIN (optional)<input name="transporterId" maxlength="15" value="${esc(e.transporterId || '')}" style="text-transform:uppercase"></label>
<label>LR / RR / transport doc. no.<input name="transDocNo" maxlength="15" value="${esc(e.transDocNo || '')}"></label><label>Its date<input type="date" name="transDocDate" value="${esc(e.transDocDate || '')}"></label></div>
<div class="acc-g"><label>Dispatch from: town<input name="fromPlace" maxlength="50" value="${esc(e.fromPlace)}"></label><label>Dispatch from: PIN<input name="fromPincode" inputmode="numeric" maxlength="6" value="${esc(e.fromPincode)}"></label>
<label>Ship to: address<input name="toAddr" maxlength="120" value="${esc(e.toAddr)}"></label><label>Ship to: town<input name="toPlace" maxlength="50" value="${esc(e.toPlace)}"></label><label>Ship to: PIN<input name="toPincode" inputmode="numeric" maxlength="6" value="${esc(e.toPincode)}"></label></div>
<div class="acc-act"><button>Save transport details</button>${r.ewb ? `<a class="btn" href="/accounts/ewaybill.json?id=${r.id}">Download JSON for the portal</a>` : ''}<a class="btn o" href="/accounts/invoices/view?id=${r.id}">Back to invoice</a></div></form>
<h2>E-way bill number from the portal</h2>
<form method="post" action="/accounts/ewaybill/number" class="f">${hidden('csrf', d.user.csrf)}${hidden('id', r.id)}<label>E-way bill no.<input name="ewb_no" inputmode="numeric" maxlength="14" value="${esc(r.ewb_no || '')}"></label>
<label>Generated on<input type="date" name="ewb_date" value="${esc(r.ewb_date || '')}"></label><label>Valid till<input type="date" name="ewb_valid" value="${esc(r.ewb_valid || '')}"></label><button class="btn o">Save number</button></form>`;
}
function ewbListPage(d) {
  return `<h1>E-way bills</h1><p class="sub">Tax invoices above ₹50,000 in the period, and any with transport details or a number</p>${notes(d)}
<form class="f" method="get" action="/accounts/ewaybills"><label>From<input type="date" name="from" value="${esc(d.f.from)}"></label><label>To<input type="date" name="to" value="${esc(d.f.to)}"></label><button>Show</button>
${d.ready ? `<a class="btn" href="/accounts/ewaybills.json?${qs(d.f)}">Download JSON for all ${d.ready} ready without a number</a>` : ''}</form>
<div class="tw"><table><thead><tr><th>Invoice</th><th>Date</th><th>Party</th><th class="n">Total</th><th>Vehicle</th><th>E-way bill</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td><a href="/accounts/invoices/view?id=${r.id}">${esc(r.number)}</a></td><td>${dmy(r.date)}</td><td>${esc(r.party.name)}</td><td class="n">${inr(r.total)}</td><td>${esc(r.ewb ? r.ewb.vehicleNo || A.EWB_MODES[r.ewb.mode] : '')}</td>
<td>${r.ewb_no ? '<b>' + esc(r.ewb_no) + '</b><br><span class="mut">' + dmy(r.ewb_date) + '</span>' : r.ewb ? '<span class="tag Open">Details saved</span>' : '<span class="tag Pending">Not made</span>'}</td><td><a href="/accounts/ewaybill?id=${r.id}">Open</a></td></tr>`).join('') || '<tr><td colspan="7" class="mut">Nothing in this period.</td></tr>'}
</tbody></table></div>`;
}

// ------------------------------------------------------------ Tally
function tallyPage(d) {
  const f = d.f;
  return `<h1>Export to Tally</h1><p class="sub">Tax invoices as Sales vouchers, payments in as Receipt and payments out as Payment vouchers, with the party, sales and GST ledgers they use</p>${notes(d)}
<form class="box acc-form" method="get" action="/accounts/tally/vouchers.xml"><div class="acc-g"><label>From<input type="date" name="from" value="${esc(f.from)}" required></label><label>To<input type="date" name="to" value="${esc(f.to)}" required></label></div>
<p><label style="flex-direction:row;gap:8px;color:var(--ink);font-size:14px"><input type="checkbox" name="inv" value="1" checked> Tax invoices made here</label>
<label style="flex-direction:row;gap:8px;color:var(--ink);font-size:14px"><input type="checkbox" name="pay" value="1" checked> Payments in and out</label>
${d.solar ? `<label style="flex-direction:row;gap:8px;color:var(--ink);font-size:14px"><input type="checkbox" name="solar" value="1"> Solar project tax invoices (AVS/…, from the Tax invoices tab)</label>` : ''}</p>
<div class="acc-act"><button formaction="/accounts/tally/masters.xml">1. Download ledgers (masters.xml)</button><button>2. Download vouchers (vouchers.xml)</button><button class="btn o" formaction="/accounts/tally/check">Count what goes in</button></div></form>
${d.counts ? `<div class="note">For these dates: ${d.counts.invoices} sales voucher(s), ${d.counts.receipts} receipt(s), ${d.counts.payments} payment(s), using ${d.counts.ledgers} ledger(s).</div>` : ''}
<h2>Importing in Tally</h2><div class="box"><ol style="margin:0;padding-left:20px;line-height:1.7">
<li>Open the company in Tally (TallyPrime or Tally.ERP 9).</li>
<li><b>TallyPrime:</b> Import → Masters → file <i>masters.xml</i> (choose "Ignore duplicates" for ledgers that already exist). Then Import → Transactions → file <i>vouchers.xml</i>.<br>
<b>Tally.ERP 9:</b> Gateway of Tally → Import of Data → Masters → <i>masters.xml</i>, then Import of Data → Vouchers → <i>vouchers.xml</i>.</li>
<li>Check the Day Book for the dates. Import each period only once: Tally adds the vouchers again if the same file is imported twice.</li></ol>
<p class="sub" style="margin-top:10px">The ledger names used are set in <a href="/accounts/settings">Accounts settings</a>: ${esc(d.s.tSales.replace('{rate}', '18'))}, ${esc(d.s.tCgst)}, ${esc(d.s.tSgst)}, ${esc(d.s.tIgst)}, ${esc(d.s.tRound)}, ${esc(d.s.tCash)} and the bank accounts. If your Tally already has ledgers with other names, change them there first so the vouchers land in your existing ledgers. For GST returns from Tally, set the GST rate on each sales ledger in Tally once.</p></div>`;
}

// ------------------------------------------------------------ settings
function settingsPage(d) {
  const s = d.s, inp = (k, label, o) => `<label${o && o.wide ? ' style="grid-column:1/-1"' : ''}>${label}<input name="${k}" value="${esc(s[k])}" maxlength="${(o && o.max) || 200}"></label>`;
  const ta = (k, label, rows) => `<label style="grid-column:1/-1">${label}<textarea name="${k}" rows="${rows || 4}">${esc(s[k])}</textarea></label>`;
  return `${STYLE}<h1>Accounts settings</h1><p class="sub">Printed on quotations, invoices and receipts, and used for the Tally export</p>${notes(d)}
<form method="post" action="/accounts/settings" class="acc-form">${hidden('csrf', d.user.csrf)}
<div class="box"><h2 style="margin-top:0">Company</h2><div class="acc-g">${inp('name', 'Name')}${inp('gstin', 'GSTIN', { max: 15 })}${inp('addr1', 'Address line 1')}${inp('addr2', 'Address line 2')}${inp('place', 'Town / city')}${inp('pincode', 'PIN code', { max: 6 })}
<label>State${sel('state', states, s.state)}</label>${inp('phone', 'Phone')}${inp('email', 'Email')}${inp('web', 'Website')}</div>
<h2>Bank details printed for payment</h2><div class="acc-g">${inp('bankName', 'Bank')}${inp('bankAc', 'Account number')}${inp('bankIfsc', 'IFSC')}${inp('bankBranch', 'Branch')}</div>
<h2>Numbers</h2><div class="acc-g">${inp('invPrefix', 'Tax invoice prefix', { max: 6 })}${inp('quotePrefix', 'Quotation prefix', { max: 6 })}${inp('rcptPrefix', 'Payment-in prefix', { max: 6 })}${inp('payPrefix', 'Payment-out prefix', { max: 6 })}
${inp('quoteDays', 'Quotation valid for (days)', { max: 3 })}<label>Round totals to whole rupees${sel('roundOff', [['1', 'Yes'], ['0', 'No']], s.roundOff)}</label></div>
<p class="sub">Numbers run per financial year: ${esc(s.invPrefix)}/${esc(A.fyOf(A.today()))}/001, 002 … Solar project invoices keep their own AVS series in the Tax invoices tab. Change a prefix only at the start of a financial year.</p>
<h2>Terms</h2><div class="acc-g">${ta('quoteTerms', 'Quotation terms (one per line)')}${ta('invTerms', 'Invoice terms (one per line)')}</div>
<h2>Tally ledger names</h2><div class="acc-g">${inp('tallyCompany', 'Company name in Tally (blank = the open company)')}${inp('tSales', 'Sales ledger, within the state ({rate} = GST %)')}${inp('tSalesInter', 'Sales ledger, inter-state')}
${inp('tCgst', 'CGST ledger')}${inp('tSgst', 'SGST ledger')}${inp('tIgst', 'IGST ledger')}${inp('tRound', 'Round-off ledger')}${inp('tCash', 'Cash ledger')}${inp('tDebtors', 'Group for customers')}${inp('tCreditors', 'Group for suppliers')}
${ta('banks', 'Bank ledgers (one per line, the first is the default)', 3)}</div>
<div class="acc-act"><button>Save settings</button></div></div></form>`;
}

module.exports = { overviewPage, partiesPage, partiesCsv, partyFormPage, statementPage, statementCsv, docsPage, quotesPage, docFormPage, docCheckPage, docViewPage, cancelPage,
  paymentsPage, paymentsCsv, paymentFormPage, paymentViewPage, ewbPage, ewbListPage, tallyPage, settingsPage, KIND };
