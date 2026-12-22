'use strict';
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/); if (!m) return ''; return `${m[3]}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]}-${m[1]}`; };
const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

const CSS = `:root{--p:#4a2a85;--pl:#efe9f9;--ink:#1f1a2b;--mut:#6b6478;--line:#e4dfee;--bg:#f6f4fa;--ok:#1b7f4c;--warn:#a15c00;--bad:#b3261e}
*{box-sizing:border-box}body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink);margin:0;font-size:15px;line-height:1.45}
.subnav{background:#fff;border-bottom:1px solid var(--line)}.subnav>div{max-width:1280px;margin:0 auto;padding:6px 20px;display:flex;gap:4px;flex-wrap:wrap}.subnav a{padding:8px 14px;border-radius:8px;text-decoration:none;color:var(--ink);font-size:14.5px}.subnav a.on{background:var(--pl);color:var(--p);font-weight:600}
.pbtn{display:inline-flex;align-items:center;min-height:42px;padding:0 18px;border-radius:10px;font-weight:600;text-decoration:none;background:var(--p);color:#fff;border:1px solid var(--p)}.pbtn.o{background:#fff;color:var(--p)}
.box{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px 20px}.chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600;white-space:nowrap;margin:1px 4px 1px 0}
.need{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}.need>b{width:44px;font-size:22px;color:var(--p)}.need>div{flex:1;min-width:220px}
.urow{border-top:1px solid var(--line)}.urow>summary{display:grid;grid-template-columns:minmax(200px,1.7fr) minmax(110px,.9fr) minmax(300px,2.6fr) minmax(150px,1.2fr) minmax(150px,1.2fr) minmax(120px,.9fr) 64px;gap:10px;align-items:center;padding:12px 16px;cursor:pointer;list-style:none}.urow>summary::-webkit-details-marker{display:none}.urow[open]>summary{background:var(--bg)}
.uhead{display:grid;grid-template-columns:minmax(200px,1.7fr) minmax(110px,.9fr) minmax(300px,2.6fr) minmax(150px,1.2fr) minmax(150px,1.2fr) minmax(120px,.9fr) 64px;gap:10px;padding:10px 16px;font-size:13px;color:var(--mut);font-weight:600}
.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}.fgrid label,.lbl{display:block;font-size:14px;font-weight:600;margin-bottom:6px}.fin{width:100%;min-height:44px;padding:0 12px;border:1px solid #b9b1c9;border-radius:10px;font:inherit;background:#fff}
.opt{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid #b9b1c9;background:#fff;margin:0 8px 8px 0;cursor:pointer}.opt:has(input:checked){border-color:var(--p);background:var(--pl);font-weight:600}
.num{text-align:right;white-space:nowrap}th.num{text-align:right}a{color:var(--p)}header{background:var(--p);color:#fff;padding:10px 20px;display:flex;gap:18px;align-items:center;flex-wrap:wrap}
header b{font-size:17px}header nav{display:flex;gap:4px;flex-wrap:wrap;flex:1}header nav a{color:#e6dcf7;text-decoration:none;padding:6px 12px;border-radius:8px}
header nav a.on,header nav a:hover{background:rgba(255,255,255,.16);color:#fff}header .who{font-size:13px;color:#e6dcf7}header .who a{color:#fff}
main{max-width:1280px;margin:0 auto;padding:18px 20px 60px}h1{font-size:22px;margin:4px 0 2px}h2{font-size:16px;margin:26px 0 8px}
.sub{color:var(--mut);font-size:13px;margin:0 0 14px}.pills{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 16px;align-items:center}
.pills a{padding:6px 13px;border-radius:999px;background:#fff;border:1px solid var(--line);text-decoration:none;color:var(--ink);font-size:13px}.pills a.on{background:var(--p);color:#fff;border-color:var(--p)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.card small{color:var(--mut);display:block;font-size:12.5px}.card b{font-size:22px;display:block;margin-top:2px;font-variant-numeric:tabular-nums}.card i{font-style:normal;color:var(--mut);font-size:12.5px}
.tw{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:auto}table{border-collapse:collapse;width:100%;font-size:13.5px}
th,td{padding:8px 11px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{background:var(--pl);font-weight:600;white-space:nowrap;position:sticky;top:0}
tr:last-child td{border-bottom:0}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}tfoot td{font-weight:600;background:#faf8fd}
.tag{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;background:#eee9f6;color:#4b3f63}.Pending{background:#fff3dc;color:var(--warn)}.Approved{background:#e3ecfb;color:#1d4f9c}
.Reimbursed,.Paid,.Booked,.Converted{background:#e1f3e8;color:var(--ok)}.Rejected,.Lost{background:#fbe4e2;color:var(--bad)}.Correction{background:#ffe8d6;color:#b45309}.Open,.Quoted,.Negotiation{background:#e3ecfb;color:#1d4f9c}.late{color:var(--bad);font-weight:600}
form.f{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:0 0 14px}form.f label{font-size:12px;color:var(--mut);display:flex;flex-direction:column;gap:3px}
input,select,button{font:inherit;padding:7px 10px;border:1px solid #cfc7de;border-radius:9px;background:#fff;color:var(--ink)}button,.btn{background:var(--p);color:#fff;border-color:var(--p);cursor:pointer;text-decoration:none;padding:7px 14px;border-radius:9px;display:inline-block}
.btn.o{background:#fff;color:var(--p)}.note{background:#fff8e6;border:1px solid #f0dca8;border-radius:12px;padding:10px 14px;margin:0 0 14px;font-size:13.5px}.note.bad{background:#fdeceb;border-color:#f3c3bf}
.mut{color:var(--mut)}.login{display:grid;place-items:center;min-height:100vh;padding:20px}.login main{background:#fff;border-radius:18px;padding:32px 34px;max-width:380px;width:100%;box-shadow:0 6px 24px rgba(74,42,133,.12)}
.login h1{color:var(--p)}.login label{display:block;font-size:13px;color:var(--mut);margin:14px 0 4px}.login input{width:100%;font-size:17px}.login button{width:100%;margin-top:20px;font-size:16px;padding:10px}
.err{color:var(--bad);font-size:14px;margin:12px 0 0}.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:18px}
@media(max-width:640px){main{padding:14px 12px 50px}th,td{padding:7px 8px}}`;

const head = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · AVIP Solar ERP</title><style>${CSS}</style></head>`;

function layout(o) {
  const u = o.user, tab = String(o.tab || '');
  // five places; what is inside Sales and Expense is on a second line
  const main = [['home', '/', 'Home', true], ['sales', u.backend ? '/sales/leads' : '/sales', 'Sales', u.sales], ['expense', '/expense', 'Expense', u.expense],
    ['invoices', '/sales/invoices', 'Tax invoices', u.sales], ['accounts', '/accounts', 'Accounts', u.admin || u.role === 'Accounts' || u.backend], ['prices', '/prices', 'Prices', u.admin], ['circle', '/circle', 'Solar Circle', u.admin], ['users', '/users', 'Users', u.admin], ['settings', '/settings', 'Settings', u.admin]].filter((x) => x[3]);
  const at = tab === '/' ? 'home' : tab.startsWith('/accounts') ? 'accounts' : tab.startsWith('/sales/invoices') ? 'invoices' : tab.startsWith('/sales') ? 'sales' : tab.startsWith('/users') ? 'users' : tab.startsWith('/settings') ? 'settings' : tab.startsWith('/prices') ? 'prices' : tab.startsWith('/circle') ? 'circle' : 'expense';
  const sub = at === 'sales' ? [].concat(u.backend ? [] : [['/sales', 'Overview']], [['/sales/leads', 'Leads'], ['/sales/visits', 'Site visits']], u.admin ? [['/sales/receipts', 'Cash receipts'], ['/sales/calls', 'Calls'], ['/sales/map', 'Team map']] : [])
    : at === 'expense' ? [['/expense', 'Overview'], ['/expense/claims', 'Claims'], ['/expense/advances', 'Advances']]
      : at === 'invoices' ? [['/sales/invoices', 'Tax invoices'], ['/sales/invoices/warranty', 'Warranty packs']].concat(u.admin ? [['/sales/invoices/warranty/makers', 'Manufacturers']] : [])
      : at === 'accounts' ? [['/accounts', 'Overview'], ['/accounts/quotes', 'Quotations'], ['/accounts/invoices', 'Tax invoices'], ['/accounts/payments', 'Payments'], ['/accounts/parties', 'Parties'], ['/accounts/ewaybills', 'E-way bills'], ['/accounts/tally', 'Tally export'], ['/accounts/settings', 'Settings']]
      : at === 'circle' ? [['/circle', 'Overview'], ['/circle/partners', 'Partners'], ['/circle/estimates', 'Estimates'], ['/circle/invoices', 'Tax invoices'], ['/circle/settings', 'App settings']]
      : at === 'settings' ? [['/settings', 'App settings'], ['/settings/documents', 'Sales documents']]
      : at === 'prices' ? [['/prices', 'B2B Price Offer'], ['/prices/systems', 'Sales systems'], ['/prices/hsn', 'HSN codes'], ['/prices/stock', 'Stock'], ['/prices/photos', 'Product photos'], ['/prices/history', 'Change history'], ['/prices/offer', 'Printable price list']] : [];
  const subOn = (h) => (h === '/sales' || h === '/expense' || h === '/prices' || h === '/settings' || h === '/circle' || h === '/sales/invoices' || h === '/accounts' ? tab === h
    : h === '/sales/invoices/warranty' ? tab.startsWith(h) && !tab.startsWith(h + '/makers') : tab.startsWith(h));
  const s = o.sync || {}, src = o.sales ? 'visit log sheet' : 'Expense sheet';
  let note = '';
  if (o.quiet) note = '';
  else if (!o.connected) note = `<div class="note bad"><b>Not connected to the ${src} yet.</b> The office has one key to add; until then these pages stay empty.</div>`;
  else if (!s.good) note = `<div class="note bad"><b>No copy of the ${src} has arrived yet.</b>${s.last ? ' Last try: ' + esc(s.last.message) : ' The first copy is on its way; refresh in a minute.'}</div>`;
  else if (s.last && !s.last.ok) note = `<div class="note">The latest copy from the ${src} failed (${esc(s.last.message)}). Showing the copy of ${esc(dmy(s.good.at))} ${esc(String(s.good.at).slice(11, 16))}.</div>`;
  if (o.live && o.mirror && (o.mirror.error || o.mirror.waiting > 20)) note += `<div class="note">The copy into the Google Sheet is behind (${o.mirror.waiting} change(s) waiting${o.mirror.error ? ': ' + esc(o.mirror.error) : ''}). Nothing is lost: the figures here are right and the sheet catches up by itself.</div>`;
  const foot = o.quiet ? '' : o.live ? (s.good ? `Live data from the ${o.sales ? 'Sales' : 'Expense'} app · updated ${esc(String(s.good.at).slice(11, 16))} on ${esc(dmy(s.good.at))} · ${esc(s.good.message)}` : '')
    : s.good ? `Copied from the ${src} at ${esc(String(s.good.at).slice(11, 16))} on ${esc(dmy(s.good.at))} · ${esc(s.good.message)} · refreshed every 5 minutes · read-only` : '';
  const role = u.role === 'Admin' || u.salesRole === 'Founder' ? 'Founder' : u.role === 'Approver' ? 'Manager' : u.role === 'Accounts' ? 'Accounts' : u.backend ? 'Backend team' : 'Sales manager';
  return `${head(o.title)}<body><header><b>AVIP Solar ERP</b><nav>${main.map(([k, h, t]) => `<a href="${h}" class="${at === k ? 'on' : ''}">${t}</a>`).join('')}</nav>
<span class="who">${esc(u.name)} · ${role} · <form method="post" action="/logout" style="display:inline"><input type="hidden" name="csrf" value="${esc(u.csrf)}"><button style="background:none;border:0;color:#fff;text-decoration:underline;padding:0">Log out</button></form></span></header>
${sub.length ? `<div class="subnav"><div>${sub.map(([h, t]) => `<a href="${h}" class="${subOn(h) ? 'on' : ''}">${t}</a>`).join('')}</div></div>` : ''}
<main>${note}${o.body}<p class="sub" style="margin-top:26px">${foot}</p></main></body></html>`;
}

const loginPage = (err, mobile) => `${head('Log in')}<body class="login"><main><h1>AVIP Solar ERP</h1><p class="sub">Founders, managers and accounts. Use your team app mobile number and PIN.</p>
<form method="post" action="/login" autocomplete="off"><label for="m">Mobile number</label><input id="m" name="mobile" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" required value="${esc(mobile || '')}" autofocus>
<label for="p">PIN</label><input id="p" name="pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required autocomplete="off">
<button>Log in</button>${err ? `<p class="err">${esc(err)}</p>` : ''}</form></main></body></html>`;

const pills = (base, per, extra) => `<div class="pills">${[['month', 'This month'], ['last', 'Last month'], ['30', 'Last 30 days'], ['fy', 'Financial year'], ['all', 'All time']]
  .map(([k, t]) => `<a class="${per.key === k ? 'on' : ''}" href="${base}?${qs(Object.assign({}, extra, { p: k }))}">${t}</a>`).join('')}${per.key === 'custom' ? `<a class="on">${esc(per.label)}</a>` : ''}</div>`;

// how a claim's status reads on the page (the sheet keeps the short word)
const stName = (s) => (s === 'Correction' ? 'Sent for correction' : s);

function overviewPage(d) {
  const st = (name) => d.ov.status.find((x) => x.s === name) || { n: 0, amt: 0 };
  const spent = ['Pending', 'Correction', 'Approved', 'Reimbursed'].reduce((a, k) => a + Number(st(k).amt || 0), 0);
  const count = ['Pending', 'Correction', 'Approved', 'Reimbursed'].reduce((a, k) => a + Number(st(k).n || 0), 0);
  const tot = (k) => d.bal.reduce((a, r) => a + (r.hidden ? 0 : r[k]), 0);
  const link = (extra) => `/expense/claims?${qs(Object.assign({ p: d.per.key === 'custom' ? '' : d.per.key, from: d.per.key === 'custom' ? d.per.from : '', to: d.per.key === 'custom' ? d.per.to : '' }, extra))}`;
  const inPeriod = new Map(d.ov.members.map((m) => [d.norm(m.member), m]));
  const people = d.bal.filter((r) => inPeriod.has(d.norm(r.name)) || r.given || r.pending || r.toReimburse);
  const catMax = Math.max(1, ...d.ov.cats.map((c) => Number(c.amt)));
  return `<h1>Expense</h1><p class="sub">${esc(d.per.label)}${d.per.key !== 'all' ? ' · ' + esc(dmy(d.per.from)) + ' to ' + esc(dmy(d.per.to)) : ''} · by date of expense</p>${pills('/expense', d.per, {})}
<div class="cards">
<div class="card"><small>Claimed (not rejected)</small><b>${inr(spent)}</b><i>${count} claims</i></div>
<div class="card"><small>Waiting for approval</small><b>${inr(st('Pending').amt)}</b><i><a href="${link({ status: 'Pending' })}">${st('Pending').n} claims</a></i></div>
<div class="card"><small>Sent back for correction</small><b>${inr(st('Correction').amt)}</b><i><a href="${link({ status: 'Correction' })}">${st('Correction').n} claims</a> · with the claimant</i></div>
<div class="card"><small>Approved, not yet settled</small><b>${inr(st('Approved').amt)}</b><i><a href="${link({ status: 'Approved' })}">${st('Approved').n} claims</a></i></div>
<div class="card"><small>Reimbursed</small><b>${inr(st('Reimbursed').amt)}</b><i>${st('Reimbursed').n} claims</i></div>
<div class="card"><small>Rejected</small><b>${inr(st('Rejected').amt)}</b><i>${st('Rejected').n} claims</i></div>
<div class="card"><small>Claims without a bill photo</small><b>${d.ov.noBill}</b><i>own-bike travel left out</i></div></div>
<h2>Position today (all time)</h2><div class="cards">
<div class="card"><small>To pay to the team now</small><b>${inr(tot('toReimburse'))}</b><i>approved, paid from own money</i></div>
<div class="card"><small>Advance lying with the team</small><b>${inr(tot('balance'))}</b><i>given ${inr(tot('given'))} · used ${inr(tot('adjusted'))}</i></div>
<div class="card"><small>Waiting for approval</small><b>${inr(tot('pending'))}</b><i>all dates</i></div></div>
<div class="grid2"><div><h2>By person</h2><div class="tw"><table><thead><tr><th>Person</th><th class="n">Claims</th><th class="n">Claimed</th><th class="n">To pay now</th><th class="n">Advance balance</th></tr></thead><tbody>
${people.map((r) => { const m = inPeriod.get(d.norm(r.name)) || { n: 0, amt: 0 }; return `<tr><td><a href="${link({ member: r.name })}">${esc(r.name)}</a><br><span class="mut">${esc(r.team)}</span></td><td class="n">${m.n}</td><td class="n">${inr(m.amt)}</td><td class="n">${r.toReimburse ? inr(r.toReimburse) : '–'}</td><td class="n">${r.hidden ? '–' : r.given ? inr(r.balance) : '–'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="mut">Nothing in this period.</td></tr>'}
</tbody></table></div><p class="sub" style="margin-top:6px">Claims and Claimed are for the period; To pay now and Advance balance are as of today.</p></div>
<div><h2>By category</h2><div class="tw"><table><thead><tr><th>Category</th><th class="n">Claims</th><th class="n">Amount</th><th style="width:30%"></th></tr></thead><tbody>
${d.ov.cats.map((c) => `<tr><td><a href="${link({ category: c.category })}">${esc(c.category || '(none)')}</a></td><td class="n">${c.n}</td><td class="n">${inr(c.amt)}</td><td><div style="height:9px;border-radius:5px;background:var(--p);width:${Math.max(2, Math.round(100 * Number(c.amt) / catMax))}%"></div></td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nothing in this period.</td></tr>'}
</tbody></table></div></div></div>${d.ov.undated ? `<p class="sub">${d.ov.undated} claim(s) in the sheet have no readable date; they appear only under All time.</p>` : ''}`;
}

function claimsPage(d) {
  const f = d.f, base = { p: d.per.key === 'custom' ? '' : d.per.key, from: d.per.key === 'custom' ? d.per.from : '', to: d.per.key === 'custom' ? d.per.to : '' };
  const sel = (name, list, cur, any) => `<select name="${name}"><option value="">${any}</option>${list.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  const total = d.rows.reduce((a, r) => a + (r.status === 'Rejected' ? 0 : Number(r.amount)), 0);
  const st = (r) => r.status || 'Pending';
  // what can be ticked: a waiting claim (approver), an approved claim paid from the person's own pocket (accounts)
  const canApprove = (r) => d.approver && st(r) === 'Pending', canPay = (r) => d.accounts && st(r) === 'Approved' && r.paid_by === 'Self';
  const nApprove = d.rows.filter(canApprove).length, nPay = d.rows.filter(canPay).length, act = nApprove + nPay > 0;
  const wait = (r) => (st(r) !== 'Pending' || r.wait_days === null || r.wait_days === undefined || Number(r.wait_days) < 1 ? '' : `<br><span style="font-size:12.5px;font-weight:600;color:${Number(r.wait_days) >= 7 ? 'var(--bad)' : Number(r.wait_days) >= 2 ? '#b45309' : 'var(--mut)'}">Waiting ${Number(r.wait_days)} day${Number(r.wait_days) === 1 ? '' : 's'}</span>`);
  const late = d.rows.filter((r) => st(r) === 'Pending' && Number(r.wait_days) >= 2).length;
  const bar = !act ? '' : `<div class="box" style="display:flex;flex-wrap:wrap;gap:12px 22px;align-items:center;margin:14px 0">
${nApprove ? `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="pbtn" formaction="/expense/claims/approve" style="font:inherit;font-weight:600;background:#1b7f4b;border-color:#1b7f4b">Approve the ticked claims</button><span class="mut" style="font-size:13px">${nApprove} waiting here. To reject or send one back, press Review.</span></div>` : ''}
${nPay ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>Paid back by</b><select name="via"><option value="">Choose</option><option>UPI</option><option>Bank Transfer</option><option>Cash</option></select>
<input name="ref" maxlength="60" placeholder="Reference / UTR (optional)" style="min-width:200px"><input type="date" name="on" value="${esc(d.today || '')}" max="${esc(d.today || '')}">
<button class="pbtn o" formaction="/expense/claims/paid" style="font:inherit;font-weight:600">Mark the ticked claims as paid</button><span class="mut" style="font-size:13px">${nPay} to pay back here.</span></div>` : ''}</div>`;
  return `<h1>Claims</h1><p class="sub">${esc(d.per.label)} · ${d.rows.length} claims · ${inr(total)} (rejected left out)${d.rows.length >= 5000 ? ' · showing the first 5,000' : ''}${late ? ` · <span style="color:#b45309;font-weight:600">${late} waiting 2 days or more</span>` : ''}</p>
${d.done ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4"><b>Done.</b> ${esc(d.done)}</div>` : ''}${d.back ? `<div class="note bad">${esc(d.back)}</div>` : ''}${pills('/expense/claims', d.per, f)}
${d.approver || d.accounts ? `<p style="margin:10px 0 0;display:flex;gap:16px;flex-wrap:wrap">${d.approver ? `<a href="/expense/claims?${qs({ p: 'all', status: 'Pending' })}">Claims waiting for approval</a>` : ''}${d.accounts ? `<a href="/expense/claims?${qs({ p: 'all', status: 'Approved', paidBy: 'Self' })}">Approved claims to pay back</a>` : ''}</p>` : ''}
<form class="f" method="get" action="/expense/claims"><label>From<input type="date" name="from" value="${esc(d.per.key === 'all' ? '' : d.per.from)}"></label><label>To<input type="date" name="to" value="${esc(d.per.key === 'all' ? '' : d.per.to)}"></label>
<label>Person${sel('member', d.ch.members, f.member, 'Everyone')}</label><label>Status<select name="status"><option value="">Any</option>${['Pending', 'Correction', 'Approved', 'Reimbursed', 'Rejected'].map((x) => `<option value="${x}"${x === f.status ? ' selected' : ''}>${stName(x)}</option>`).join('')}</select></label>
<label>Category${sel('category', d.ch.categories, f.category, 'Any')}</label><label>Paid from${sel('paidBy', ['Self', 'Advance'], f.paidBy, 'Any')}</label>
<label>Search<input name="q" value="${esc(f.q)}" placeholder="site, purpose, claim no."></label><button>Show</button>
<a class="btn o" href="/expense/claims.csv?${qs(Object.assign({}, base, f))}">Download CSV</a></form>
${act ? `<form method="post" action="/expense/claims/approve"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">${bar}` : ''}
<div class="tw"><table><thead><tr>${act ? '<th></th>' : ''}<th>Date</th><th>Person</th><th>Category</th><th>Purpose</th><th>Site</th><th class="n">KM</th><th class="n">Amount</th><th>Paid from</th><th>Status</th><th>Decided by</th><th>Bill</th>${d.approver ? '<th></th>' : ''}</tr></thead><tbody>
${d.rows.map((r) => `<tr>${act ? `<td>${canApprove(r) || canPay(r) ? `<input type="checkbox" name="id" value="${esc(r.claim_id)}" aria-label="Tick ${esc(r.member)} ${esc(String(r.amount))}" style="width:18px;height:18px">` : ''}</td>` : ''}<td style="white-space:nowrap">${esc(dmy(r.date))}</td><td>${esc(r.member)}</td><td>${esc(r.category)}${r.bike ? '<br><span class="mut">' + esc(r.bike) + '</span>' : ''}</td><td>${esc(r.description)}${r.remarks ? (r.status === 'Correction' ? '<br><span style="color:#b45309">To correct: ' + esc(r.remarks) + '</span>' : r.status === 'Rejected' ? '<br><span class="late">Rejected: ' + esc(r.remarks) + '</span>' : '<br><span class="mut">' + esc(r.remarks) + '</span>') : ''}</td><td>${esc(r.site)}${r.district ? '<br><span class="mut">' + esc(r.district) + '</span>' : ''}</td>
<td class="n">${r.km === null ? '' : r.km}${r.gps_km !== null ? '<br><span class="mut">GPS ' + r.gps_km + '</span>' : ''}</td><td class="n">${inr(r.amount)}${Number(r.bill_read) > 0 ? `<br><span class="late" style="font-size:12.5px;white-space:nowrap">Bill seems to say ${inr(r.bill_read)}</span>` : ''}</td><td>${esc(r.paid_by)}</td><td><span class="tag ${esc(st(r))}">${esc(stName(st(r)))}</span>${wait(r)}${r.reimbursed_on ? '<br><span class="mut">' + esc(dmy(r.reimbursed_on)) + (r.reimbursed_via ? ' · ' + esc(r.reimbursed_via) : '') + '</span>' : ''}</td><td>${esc(r.approved_by)}${r.approved_by && r.status === 'Correction' ? '<br><span class="mut">sent back</span>' : ''}</td><td>${r.has_bill ? `<a href="/expense/photo?${qs({ claim: r.claim_id })}" target="_blank" rel="noopener">View</a>` : '<span class="mut">No</span>'}</td>${d.approver ? `<td>${st(r) === 'Pending' ? `<a class="btn" style="white-space:nowrap" href="/expense/claims/review?${qs({ claim: r.claim_id })}">Review</a>` : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="13" class="mut">No claims match.</td></tr>'}
</tbody></table></div>${act ? '</form>' : ''}`;
}

// ---- B2B Price Offer
const dmyhm = (x) => { const t = x instanceof Date ? new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString() : String(x || ''); return t ? dmy(t.slice(0, 10)) + ' ' + t.slice(11, 16) : ''; };
const PRICE_CSS = `<style>
#grid{background:#fff;border:1px solid #e3ddef;border-radius:14px;overflow-x:auto;margin-top:12px}
main{max-width:1800px}.subnav>div{max-width:1800px}
#grid table{table-layout:fixed;border-collapse:collapse;font-size:14.5px}
#grid th{overflow:hidden;text-overflow:ellipsis}#grid td.calc{overflow:hidden;text-overflow:ellipsis}#grid td.acts{overflow:hidden}
#grid .grip{position:absolute;top:0;right:-1px;bottom:0;width:11px;cursor:col-resize;touch-action:none;user-select:none}#grid .grip::after{content:'';position:absolute;top:7px;bottom:7px;right:4px;width:2px;border-radius:2px;background:#cfc7de}#grid .grip:hover::after,#grid .grip.on::after{background:var(--p);top:0;bottom:0}
#grid th{padding:9px 10px;text-align:left;font-size:12.5px;font-weight:600;color:#4a4458;background:#efeaf7;border-bottom:1px solid #e3ddef;white-space:nowrap;position:sticky;top:0;z-index:1}
#grid td{padding:0;border-bottom:1px solid #eee9f5;border-right:1px solid #f1edf7}
#grid td input{display:block;width:100%;box-sizing:border-box;border:0;background:transparent;font:inherit;color:inherit;padding:9px 10px;min-height:38px;border-radius:0}
#grid td input:focus{outline:2px solid var(--p);outline-offset:-2px;background:#fff}
#grid td input.num{text-align:right;font-variant-numeric:tabular-nums}#grid td input.rate{font-weight:700}
#grid td input.name{font-weight:600}#grid td input.sub{padding-left:30px;color:#5b5470}
#grid td input.cellchg{box-shadow:inset 0 -2px 0 #d98a00}
#grid td input::placeholder{color:#a59fb3;font-weight:400}
#grid tr.chg{background:#fff7dc}#grid tr.new{background:#e9f6ee}
#grid td.mark{font-size:11px;font-weight:700;color:#1b7f4b;text-align:center;padding:0 4px}
#grid td.calc{padding:9px 10px;text-align:right;color:#6b6578;font-variant-numeric:tabular-nums;white-space:nowrap}
#grid td.none{padding:18px;color:#6b6578}
#grid tr.cat td{background:#e9e3f4;padding:9px 12px;border-top:1px solid #e3ddef;border-right:0}
#grid tr.cat div{display:flex;align-items:center;gap:12px;flex-wrap:wrap}#grid tr.cat b{font-size:15px}#grid tr.cat span{font-size:12.5px;color:#6b6578;flex:1}
#grid tr.cat button,#grid td.acts button{font:inherit;font-size:13px;font-weight:600;color:var(--p);background:#fff;border:1px solid #cfc7de;border-radius:8px;padding:5px 10px;cursor:pointer}
#grid td.acts{white-space:nowrap;padding:0 8px;border-right:0}#grid td.acts button{margin-right:4px;font-weight:500;padding:4px 8px}#grid td.acts button.del{color:var(--bad)}
#grid .sw{border:0;cursor:pointer;width:38px;height:22px;border-radius:99px;background:#c9c3d6;position:relative;margin:8px 10px;padding:0}
#grid .sw span{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .12s}
#grid .sw.auto{cursor:not-allowed;opacity:.55}#grid td.stk{white-space:nowrap;overflow:hidden}#grid .sw{vertical-align:middle}#grid .rule{font:inherit;font-size:11.5px;font-weight:600;vertical-align:middle;padding:3px 7px;border-radius:99px;border:1px solid #cfc7de;background:#fff;color:#6b6578;cursor:pointer}#grid .rule[aria-pressed=true]{background:#fff7dc;border-color:#e6c36a;color:#7a5200}#grid td.qty{padding:9px 10px;text-align:right;font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap;overflow:hidden}#grid td.qty.none,#grid td.qty.par{color:#a59fb3;font-weight:400}#grid td.qty.out{color:#b3261e;background:#fde7e5}#grid td.qty.low{color:#8a5a00;background:#fff1d6}
#grid .sw[aria-pressed=true]{background:#1b7f4b}#grid .sw[aria-pressed=true] span{left:19px}
#jump{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}#jump a{font-size:13px;padding:5px 11px;border-radius:99px;background:#fff;border:1px solid #e3ddef;color:var(--ink);text-decoration:none;white-space:nowrap}
.ptool{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:16px}.ptool button{font:inherit;padding:9px 14px;border-radius:10px;border:1px solid #cfc7de;background:#fff;color:var(--ink);cursor:pointer;font-weight:500}
.ptool button[aria-pressed=true]{background:#fff7dc;border-color:#e6c36a;color:#7a5200;font-weight:600}
#pbar{position:sticky;bottom:0;background:#1d1a26;color:#fff;padding:14px 24px;display:none;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:24px -24px -24px;z-index:2}
#pbar a.go{font-weight:700;padding:10px 20px;border-radius:10px;background:#2fa866;color:#fff;text-decoration:none}
kbd{font-family:ui-monospace,monospace;font-size:12px;background:#fff;border:1px solid #cfc7de;border-radius:5px;padding:1px 6px}
</style>`;

function pricesPage(d) {
  if (!d.pub) return `<h1>B2B Price Offer</h1><p class="sub">The price list partners see in Bihar Solar Circle.</p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}
<div class="box" style="max-width:720px"><h2 style="margin-top:0">Bring the price list here</h2>
<p>The list is still kept in the Google Sheet. Press the button to copy every product, rate, GST % and HSN code from the sheet's "App Prices" and "HSN Codes" tabs into this page.</p>
<p class="mut">Nothing changes in the sheet or in the app. The copy becomes the starting point here; you can then check it against the sheet before anything is switched over.</p>
<form method="post" action="/prices/import"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn" style="font:inherit;font-weight:600">Copy the price list from the Google Sheet</button></form></div>`;
  return `${PRICE_CSS}<div style="display:flex;flex-wrap:wrap;gap:12px 20px;align-items:flex-start"><div style="flex:1 1 420px;min-width:0"><h1 style="margin:0">B2B Price Offer</h1>
<p class="sub" style="margin-top:6px">The price list partners see in Bihar Solar Circle. ${d.count} products in ${d.cats} categories · last published ${esc(dmyhm(d.pub.at))} by ${esc(d.pub.by || '—')}.</p></div>
<form method="post" action="/prices/category" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">
<label for="nc" style="position:absolute;left:-9999px">New category name</label><input id="nc" name="name" maxlength="120" placeholder="New category name" style="min-width:200px">
<label for="ng" style="position:absolute;left:-9999px">GST %</label><input id="ng" name="gst" maxlength="5" placeholder="GST %" style="width:80px" inputmode="decimal"><button class="pbtn o" style="font:inherit;font-weight:600">+ Add category</button></form></div>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${d.note ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">${esc(d.note)}</div>` : ''}
<div class="ptool"><label for="pq" style="position:absolute;left:-9999px">Search products</label><input id="pq" placeholder="Search product or brand" autocomplete="off" style="min-width:260px">
<button type="button" id="onlynorate" aria-pressed="false">Only without a rate</button><button type="button" id="onlychanged" aria-pressed="false">Only changed</button><button type="button" id="colreset" style="display:none" title="Put every column back to its usual width">Reset column widths</button>
<span id="pstatus" role="status" class="mut" style="font-size:13.5px"></span></div>
<div id="jump" aria-label="Jump to a category"></div>
<div style="background:#efe9f8;border-radius:10px;padding:9px 14px;margin-top:14px;font-size:13.5px;color:#3d3550;display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center">
<b>Works like the sheet:</b><span>click a cell and type</span><span><kbd>Tab</kbd> next cell</span><span><kbd>Enter</kbd> or <kbd>↓</kbd> cell below</span><span><kbd>Esc</kbd> cancel</span><span><kbd>Ctrl</kbd> + <kbd>Z</kbd> undo</span><span>paste a column of rates from Excel</span><span>empty rate = not available</span><span>drag the line beside a heading to make a column wider</span></div>
<div id="grid"><p class="mut" style="padding:18px">Loading the price list…</p></div>
<noscript><div class="note bad">This page needs JavaScript switched on in the browser.</div></noscript>
<p class="sub" style="margin-top:12px">"Stock" is the latest count by the team in the app (see <a href="/prices/stock">Stock</a>). A counted product is in stock for partners only while its count is above zero, so its switch is set for you (Auto). Press Auto to make it Manual for a product you sell on order: then your own switch decides, whatever the count. A product never counted keeps your own switch. "Works out to" is calculated for you. A yellow line is changed and a green line is new: partners keep seeing the published list until you publish.</p>
<div id="pbar"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#f0b429"></span><b id="pcount" style="flex:1 1 240px"></b>
<a class="go" href="/prices/review">Review and publish</a></div>
<script src="/prices/app.js"></script>`;
}

function pricesReviewPage(d) {
  const ch = d.changes, byKind = (k) => ch.filter((c) => c.kind === k);
  const val = (x) => (String(x == null ? '' : x) === '' ? '<span class="mut">(empty)</span>' : esc(x));
  const rows = byKind('change').map((c) => `<tr><td>${esc(c.category)}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.label)}</td><td class="n">${val(c.from)}</td><td class="n"><b>${val(c.to)}</b></td></tr>`).join('');
  return `<h1>Review and publish</h1><p class="sub">${ch.length ? `${ch.length} change${ch.length === 1 ? '' : 's'} since the list published ${esc(dmyhm(d.pub.at))} by ${esc(d.pub.by || '—')}.` : 'Nothing has changed since the last publish.'} <a href="/prices">Back to the price list</a></p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}
${rows ? `<h2>Changed</h2><div class="tw"><table><thead><tr><th>Category</th><th>Product</th><th>What</th><th class="n">Partners see now</th><th class="n">After publishing</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
${byKind('new').length ? `<h2>New products</h2><div class="tw"><table><thead><tr><th>Category</th><th>Product</th><th class="n">Rate</th></tr></thead><tbody>${byKind('new').map((c) => `<tr><td>${esc(c.category)}</td><td><b>${esc(c.name)}</b></td><td class="n">${val(c.to)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${byKind('removed').length ? `<h2>Removed</h2><div class="tw"><table><thead><tr><th>Category</th><th>Product</th><th class="n">Rate was</th></tr></thead><tbody>${byKind('removed').map((c) => `<tr><td>${esc(c.category)}</td><td><b>${esc(c.name)}</b></td><td class="n">${val(c.from)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${byKind('hsn').length ? `<p><b>HSN codes:</b> ${byKind('hsn')[0].n} line${byKind('hsn')[0].n === 1 ? '' : 's'} changed.</p>` : ''}
${ch.length ? `<div class="box" style="margin-top:18px;display:flex;flex-wrap:wrap;gap:14px;align-items:center">
<form method="post" action="/prices/publish"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn" style="font:inherit;font-weight:700;background:#1b7f4b;border-color:#1b7f4b;padding:11px 22px">Publish ${ch.length} change${ch.length === 1 ? '' : 's'}</button></form>
<span class="mut" style="flex:1 1 260px">Partners see the new list from now on, with today's date as "last updated". It is saved in Change history with your name.</span>
<form method="post" action="/prices/discard"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn o" style="font:inherit;font-weight:600;color:var(--bad);border-color:#f3c3bf">Discard all these changes</button></form></div>` : ''}`;
}

const SYS_CSS = `<style>
main{max-width:1800px}.subnav>div{max-width:1800px}
#sgrid{background:#fff;border:1px solid #e3ddef;border-radius:14px;overflow:auto;margin-top:12px;max-height:78vh}
#sgrid table{border-collapse:separate;border-spacing:0;font-size:14.5px}
#sgrid thead th{position:sticky;top:0;z-index:2;background:#efeaf7;border-bottom:1px solid #e3ddef;border-right:1px solid #e3ddef;padding:8px;text-align:left;vertical-align:top;min-width:150px}
#sgrid th.lab{position:sticky;left:0;z-index:1;background:#faf8fd;border-right:1px solid #e3ddef;border-bottom:1px solid #eee9f5;padding:0 6px 0 0;min-width:300px;font-size:14px}
#sgrid thead th.lab{z-index:3;background:#efeaf7;padding:9px 10px;font-size:12.5px;color:#4a4458}
#sgrid th.lab div{display:flex;align-items:center;gap:4px}#sgrid th.lab i{font-style:normal;font-weight:400;font-size:11px;color:#8a84a0;white-space:nowrap}
#sgrid td{padding:0;border-bottom:1px solid #eee9f5;border-right:1px solid #f1edf7}
#sgrid input{display:block;width:100%;box-sizing:border-box;border:0;background:transparent;font:inherit;color:inherit;padding:9px 10px;min-height:38px;border-radius:0}
#sgrid input:focus{outline:2px solid var(--p);outline-offset:-2px;background:#fff}
#sgrid input.rlab{font-weight:600;flex:1;min-width:0}#sgrid input.cname{font-weight:700;padding:6px 8px;border:1px solid transparent;border-radius:8px;background:#fff}
#sgrid input.num{text-align:right;font-variant-numeric:tabular-nums}#sgrid tr.price input{font-weight:700}#sgrid tr.price th.lab,#sgrid tr.price td{background:#f3fbf6}
#sgrid input.cellchg{background:#fff7dc;box-shadow:inset 0 -2px 0 #d98a00}
#sgrid td.ro{padding:9px 10px;color:#8a84a0;background:#fbfafd}#sgrid td.off,#sgrid td.off input{color:#a59fb3;background:#f7f6f9}
#sgrid th.sys.off{background:#e9e6ee}#sgrid th.sys.new{box-shadow:inset 0 3px 0 #2fa866}
#sgrid .tools{display:flex;align-items:center;gap:4px;margin-top:6px;flex-wrap:wrap}#sgrid .st{font-size:11.5px;font-weight:400;color:#6b6578}
#sgrid .mini{font:inherit;font-size:12px;font-weight:500;color:var(--p);background:#fff;border:1px solid #cfc7de;border-radius:7px;padding:3px 7px;cursor:pointer}#sgrid .mini.del{color:var(--bad)}
#sgrid .mini.x{visibility:hidden;padding:1px 7px}#sgrid tr:hover .mini.x,#sgrid .mini.x:focus{visibility:visible}
#sgrid .sw{border:0;cursor:pointer;width:34px;height:20px;border-radius:99px;background:#c9c3d6;position:relative;padding:0;flex:none}
#sgrid .sw span{position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .12s}
#sgrid .sw[aria-pressed=true]{background:#1b7f4b}#sgrid .sw[aria-pressed=true] span{left:17px}
#stabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px}#stabs button{font:inherit;padding:9px 16px;border-radius:10px;border:1px solid #cfc7de;background:#fff;color:var(--ink);cursor:pointer;font-weight:500}
#stabs button[aria-pressed=true]{background:var(--p);border-color:var(--p);color:#fff;font-weight:600}#stabs button.add{color:var(--p);font-weight:600}
#pbar{position:sticky;bottom:0;background:#1d1a26;color:#fff;padding:14px 24px;display:none;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:24px -24px -24px;z-index:4}
#pbar a.go{font-weight:700;padding:10px 20px;border-radius:10px;background:#2fa866;color:#fff;text-decoration:none}
kbd{font-family:ui-monospace,monospace;font-size:12px;background:#fff;border:1px solid #cfc7de;border-radius:5px;padding:1px 6px}
</style>`;
function salesSystemsPage(d) {
  const msgs = `${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${d.note ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">${esc(d.note)}</div>` : ''}`;
  if (!d.pub) return `<h1>Sales systems</h1><p class="sub">The On-grid, Hybrid and Aatta Chakki systems and prices the Sales team quotes from.</p>${msgs}
<div class="box" style="max-width:720px"><h2 style="margin-top:0">Bring the systems here</h2>
<p>The systems are still kept in the Google Sheet "AVIP Customer Prices (App)". Press the button to copy every system, detail and price from its "Ongrid Project" and "Hybrid Project" tabs into this page.</p>
<p class="mut">Nothing changes in the sheet. The Sales team gets these same systems from this page once their app is updated; until then the app keeps reading the sheet.</p>
<form method="post" action="/prices/systems/import"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn" style="font:inherit;font-weight:600">Copy the systems from the Google Sheet</button></form></div>`;
  return `${SYS_CSS}<h1 style="margin:0">Sales systems</h1>
<p class="sub" style="margin-top:6px">The On-grid, Hybrid and Aatta Chakki systems and prices the Sales team quotes from. ${d.counts.map((c) => `${c.n} ${esc(c.label.toLowerCase())}`).join(', ')} systems · last published ${esc(dmyhm(d.pub.at))} by ${esc(d.pub.by || '—')}. <a href="/prices/systems/history">Change history</a></p>
${msgs}
<div id="stabs">${d.counts.map((c, i) => `<button type="button" data-tab="${esc(c.key)}" aria-pressed="${i === 0}">${esc(c.label)} (${c.n})</button>`).join('')}
<span id="pstatus" role="status" class="mut" style="font-size:13.5px;flex:1"></span>
<button type="button" class="add" id="addsys">+ Add system</button><button type="button" class="add" id="addrow">+ Add detail row</button></div>
<div style="background:#efe9f8;border-radius:10px;padding:9px 14px;margin-top:14px;font-size:13.5px;color:#3d3550;display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center">
<b>Works like the sheet:</b><span>click a cell and type</span><span><kbd>Tab</kbd> next cell</span><span><kbd>Enter</kbd> or <kbd>↓</kbd> cell below</span><span><kbd>Esc</kbd> cancel</span><span>a new system stays hidden until you switch it on</span><span>an empty or zero price = not offered</span></div>
<div id="sgrid"><p class="mut" style="padding:18px">Loading the systems…</p></div>
<noscript><div class="note bad">This page needs JavaScript switched on in the browser.</div></noscript>
<p class="sub" style="margin-top:12px">A yellow cell is changed. The Sales team keeps seeing the published systems until you publish. The totals are calculated from the wattage and panel rows.</p>
<div id="pbar"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#f0b429"></span><b id="pcount" style="flex:1 1 240px"></b>
<a class="go" href="/prices/systems/review">Review and publish</a></div>
<script src="/prices/systems/app.js"></script>`;
}
function salesSystemsReviewPage(d) {
  const ch = d.changes, val = (x) => (String(x == null ? '' : x) === '' ? '<span class="mut">(empty)</span>' : esc(x));
  const changed = ch.filter((c) => c.kind === 'change'), other = ch.filter((c) => c.kind !== 'change');
  const what = (c) => (c.kind === 'new system' ? `New system <b>${esc(c.system)}</b>${c.to ? ' at ' + esc(c.to) : ''}` : c.kind === 'removed system' ? `System <b>${esc(c.system)}</b> removed` : c.kind === 'new row' ? `New row <b>${esc(c.row)}</b>` : c.kind === 'removed row' ? `Row <b>${esc(c.row)}</b> removed` : esc(c.row || c.kind));
  return `<h1>Review and publish</h1><p class="sub">${ch.length ? `${ch.length} change${ch.length === 1 ? '' : 's'} since the systems published ${esc(dmyhm(d.pub.at))} by ${esc(d.pub.by || '—')}.` : 'Nothing has changed since the last publish.'} <a href="/prices/systems">Back to Sales systems</a></p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}
${changed.length ? `<h2>Changed</h2><div class="tw"><table><thead><tr><th>List</th><th>System</th><th>What</th><th class="n">Team sees now</th><th class="n">After publishing</th></tr></thead><tbody>${changed.map((c) => `<tr><td>${esc(c.tab)}</td><td><b>${esc(c.system)}</b></td><td>${esc(c.row)}</td><td class="n">${val(c.from)}</td><td class="n"><b>${val(c.to)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
${other.length ? `<h2>Added and removed</h2><div class="tw"><table><thead><tr><th>List</th><th>What</th></tr></thead><tbody>${other.map((c) => `<tr><td>${esc(c.tab)}</td><td>${what(c)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${ch.length ? `<div class="box" style="margin-top:18px;display:flex;flex-wrap:wrap;gap:14px;align-items:center">
<form method="post" action="/prices/systems/publish"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn" style="font:inherit;font-weight:700;background:#1b7f4b;border-color:#1b7f4b;padding:11px 22px">Publish ${ch.length} change${ch.length === 1 ? '' : 's'}</button></form>
<span class="mut" style="flex:1 1 260px">The Sales team gets the new systems and prices the next time their app opens. Quotations already made keep their price.</span>
<form method="post" action="/prices/systems/discard"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><button class="pbtn o" style="font:inherit;font-weight:600;color:var(--bad);border-color:#f3c3bf">Discard all these changes</button></form></div>` : ''}`;
}
function salesSystemsHistoryPage(d) {
  const line = (c) => (c.kind === 'change' ? `${esc(c.tab)} · ${esc(c.system)}: ${esc(c.row)} ${esc(String(c.from) === '' ? '(empty)' : c.from)} → <b>${esc(String(c.to) === '' ? '(empty)' : c.to)}</b>` : c.kind === 'import' ? esc(c.row) : `${esc(c.tab || '')} · ${esc(c.kind)}: ${esc(c.system || c.row || '')}`);
  return `<h1>Sales systems: change history</h1><p class="sub">Every time the systems were published, with who did it and what changed. <a href="/prices/systems">Back to Sales systems</a></p>
<div class="tw"><table><thead><tr><th>Published</th><th>By</th><th class="n">Changes</th><th>What changed</th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td style="white-space:nowrap">${esc(dmyhm(r.at))}</td><td>${esc(r.by)}</td><td class="n">${r.n}</td><td style="font-size:13.5px">${r.changes.slice(0, 40).map(line).join('<br>')}${r.changes.length > 40 ? `<br><span class="mut">and ${r.changes.length - 40} more</span>` : ''}</td></tr>`).join('')}
</tbody></table></div>`;
}

function salesDocsPage(d) {
  const inp = 'style="width:100%;box-sizing:border-box;font:inherit;padding:7px 9px;border:1px solid #cfc7de;border-radius:8px"';
  const rows = (d.rows || []).concat([{}, {}, {}]).map((r) => ({ title: r.title || '', category: r.category || '', link: r.link || '', note: r.note || '', active: r.title === undefined ? 1 : (r.active ? 1 : 0), blank: r.title === undefined }));
  const cats = ['Brochure', 'Rate Card', 'Forms', 'Datasheet', 'General'];
  return `<h1>Sales documents</h1><p class="sub">Brochures, rate cards and forms the Sales team opens from Documents in the app. Paste a link that anyone can open (for a Google Drive file: Share, "Anyone with the link"). The team sees only the lines marked Show.</p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${d.saved ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4"><b>Saved.</b> ${esc(d.saved)} Phones pick them up when the app next opens.</div>` : ''}
<form method="post" action="/settings/documents"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="n" value="${rows.length}">
<datalist id="dcats">${cats.map((c) => `<option value="${c}">`).join('')}</datalist>
<div class="tw"><table><thead><tr><th style="width:22%">Title</th><th style="width:13%">Category</th><th>Link</th><th style="width:20%">Note for the team</th><th style="width:110px">Show</th><th style="width:70px">Remove</th></tr></thead><tbody>
${rows.map((r, i) => `<tr${r.blank ? ' style="background:#faf8fd"' : ''}><td><input name="title_${i}" value="${esc(r.title)}" maxlength="120" aria-label="Title ${i + 1}" placeholder="${r.blank ? 'New document' : ''}" ${inp}></td>
<td><input name="category_${i}" value="${esc(r.category)}" maxlength="60" list="dcats" aria-label="Category ${i + 1}" ${inp}></td>
<td><input name="link_${i}" value="${esc(r.link)}" maxlength="600" inputmode="url" aria-label="Link ${i + 1}" placeholder="https://" ${inp}></td>
<td><input name="note_${i}" value="${esc(r.note)}" maxlength="200" aria-label="Note ${i + 1}" ${inp}></td>
<td><select name="active_${i}" aria-label="Show ${i + 1}" ${inp}><option value="1"${r.active ? ' selected' : ''}>Show</option><option value="0"${r.active ? '' : ' selected'}>Hide</option></select></td>
<td style="text-align:center">${r.blank ? '' : `<input type="checkbox" name="del_${i}" value="1" aria-label="Remove ${esc(r.title)}">`}</td></tr>`).join('')}
</tbody></table></div>
<p style="margin-top:14px"><button class="pbtn" style="font:inherit;font-weight:600">Save documents</button> <span class="mut" style="font-size:13px">The three empty lines at the end are for new documents; save to get more.</span></p></form>`;
}

function pricesHistoryPage(d) {
  const line = (c) => (c.kind === 'change' ? `${esc(c.name)}: ${esc(c.label)} ${esc(String(c.from) === '' ? '(empty)' : c.from)} → <b>${esc(String(c.to) === '' ? '(empty)' : c.to)}</b>` : c.kind === 'new' ? `New: ${esc(c.name)}${c.to ? ' at ' + esc(c.to) : ''}` : c.kind === 'removed' ? `Removed: ${esc(c.name)}` : c.kind === 'hsn' ? `HSN codes: ${c.n} changed` : `${esc(c.name)}${c.n ? ' (' + c.n + ' products)' : ''}`);
  return `<h1>Change history</h1><p class="sub">Every time the price list was published, with who did it and what changed.</p>
<div class="tw"><table><thead><tr><th>Published</th><th>By</th><th class="n">Changes</th><th>What changed</th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td style="white-space:nowrap">${esc(dmyhm(r.at))}</td><td>${esc(r.by || '')}</td><td class="n">${r.n}</td><td>${r.changes.slice(0, 40).map(line).join('<br>')}${r.changes.length > 40 ? `<br><span class="mut">and ${r.changes.length - 40} more</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">Nothing published yet.</td></tr>'}
</tbody></table></div>`;
}

function pricesHsnPage(d) {
  const rows = d.rows.concat([{}, {}, {}]);
  const opt = (cur) => `<option value="">Choose</option>` + d.cats.map((c) => `<option${c === cur ? ' selected' : ''}>${esc(c)}</option>`).join('') + (cur && !d.cats.includes(cur) ? `<option selected>${esc(cur)}</option>` : '');
  return `<h1>HSN codes</h1><p class="sub">The HSN/SAC code printed on estimates and tax invoices. One line per category; add a second line with a word (e.g. "Battery") when some products of a category have another code. They go live with the next publish.</p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${d.note ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">${esc(d.note)}</div>` : ''}
<form method="post" action="/prices/hsn"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">
<div class="tw"><table><thead><tr><th>Category</th><th>Only when the product name contains (optional)</th><th>HSN / SAC</th><th>Note</th></tr></thead><tbody>
${rows.map((r, i) => `<tr><td><select name="category_${i}" aria-label="Category, line ${i + 1}">${opt(r.category || '')}</select></td><td><input name="word_${i}" value="${esc(r.word || '')}" maxlength="80" aria-label="Word, line ${i + 1}"></td><td><input name="code_${i}" value="${esc(r.code || '')}" maxlength="8" inputmode="numeric" aria-label="HSN code, line ${i + 1}" style="width:120px"></td><td><input name="note_${i}" value="${esc(r.note || '')}" maxlength="200" aria-label="Note, line ${i + 1}" style="min-width:240px"></td></tr>`).join('')}
</tbody></table></div><input type="hidden" name="n" value="${rows.length}">
<p style="margin-top:14px"><button class="pbtn" style="font:inherit;font-weight:600">Save HSN codes</button> <span class="mut">Empty a line's category and code to remove it. The last lines are spare, for new ones.</span></p></form>`;
}

// ---- Bihar Solar Circle: godown stock and product photos (founders)
const qtyOf = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));
const istWhen = (ms) => { if (!ms) return ''; const t = new Date(Number(ms) + 5.5 * 3600 * 1000).toISOString(); return dmy(t.slice(0, 10)) + ' ' + t.slice(11, 16); };
function connectBox(d) {
  return `<div class="note"><b>One step is left: connect the Bihar Solar Circle app.</b> Until then the app keeps using the Google Sheet and this page stays empty.
<ol style="margin:8px 0 0 18px;line-height:1.7"><li>Open the price sheet → Extensions → Apps Script.</li><li>Replace everything in <b>Code.gs</b> with the new script (Claude gives the link).</li>
<li>Left side → Project Settings (gear) → Script Properties → Add: property <code>ERP_CIRCLE_KEY</code>, value below → Save.</li><li>Deploy → Manage deployments → pencil → Version: New version → Deploy.</li>
<li>Open Stock in the app once. The sheet's stock and photos are copied here at that moment.</li></ol>
<p style="margin:10px 0 0">Value for <code>ERP_CIRCLE_KEY</code> (keep it private): <input readonly value="${esc(d.key)}" aria-label="Key for the script" style="width:min(100%,460px);font-family:monospace"></p></div>`;
}
function pricesStockPage(d) {
  const ok = (m) => (m ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">${esc(m)}</div>` : '');
  if (!d.moved) return `<h1>Stock</h1><p class="sub">What is in the godown, as counted in the Bihar Solar Circle app.</p>${connectBox(d)}`;
  if (d.count) {
    const c = d.count;
    return `<h1>Stock count ${esc(c.countId)}</h1><p class="sub">${esc(istWhen(c.date))} · counted by ${esc(c.by)} · ${esc(c.godown)} · <a href="/prices/stock">Back to stock</a></p>
<div class="tw"><table><thead><tr><th>Category</th><th>Product</th><th>Unit</th><th class="r">Counted</th><th class="r">Before</th><th class="r">Difference</th><th>Note</th></tr></thead><tbody>
${c.items.map((i) => `<tr><td>${esc(i.category)}</td><td>${esc(i.name)}</td><td>${esc(i.unit)}</td><td class="r">${qtyOf(i.qty)}</td><td class="r">${qtyOf(i.last)}</td><td class="r"${i.diff ? ' style="font-weight:600;color:' + (i.diff < 0 ? '#b3261e' : '#1c6e3d') + '"' : ''}>${i.diff ? (i.diff > 0 ? '+' : '') + qtyOf(i.diff) : ''}</td><td>${esc(i.note)}</td></tr>`).join('')}
</tbody></table></div>`;
  }
  const rows = d.current.slice().sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.product).localeCompare(String(b.product)));
  const state = (r) => { const q = Number(r.qty) || 0; return q <= 0 ? '<span class="chip bad">Out</span>' : r.min_level !== null && q < Number(r.min_level) ? '<span class="chip warn">Low</span>' : ''; };
  const out = rows.filter((r) => (Number(r.qty) || 0) <= 0).length, low = rows.filter((r) => (Number(r.qty) || 0) > 0 && r.min_level !== null && Number(r.qty) < Number(r.min_level)).length;
  return `<style>.chip{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12.5px;font-weight:600}.chip.bad{background:#fde7e5;color:#b3261e}.chip.warn{background:#fff1d6;color:#8a5a00}.minl{width:90px;text-align:right}</style>
<h1>Stock</h1><p class="sub">What is in the godown (${esc(d.godown)}), as counted in the Bihar Solar Circle app. ${rows.length} products · ${out} out · ${low} below the minimum level. Counting is done in the app; here you set the minimum levels and read the counts.</p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${ok(d.note)}
${rows.length ? `<form method="post" action="/prices/stock/min"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">
<div class="tw"><table><thead><tr><th>Category</th><th>Product</th><th>Unit</th><th class="r">Quantity</th><th class="r">Minimum level</th><th></th><th>Last counted</th><th>By</th><th>Note</th></tr></thead><tbody>
${rows.map((r, i) => `<tr><td>${esc(r.category)}</td><td>${esc(r.product)}</td><td>${esc(r.unit)}</td><td class="r"><b>${qtyOf(r.qty)}</b></td><td class="r"><input type="hidden" name="pid_${i}" value="${esc(r.pid)}"><input class="minl" name="min_${i}" value="${r.min_level === null ? '' : esc(Number(r.min_level))}" inputmode="decimal" maxlength="12" aria-label="Minimum level for ${esc(r.product)}"></td><td>${state(r)}</td><td>${esc(istWhen(r.last_counted))}</td><td>${esc(r.by_name)}</td><td>${esc(r.note)}</td></tr>`).join('')}
</tbody></table></div><input type="hidden" name="n" value="${rows.length}">
<p style="margin-top:14px"><button class="pbtn" style="font:inherit;font-weight:600">Save minimum levels</button> <span class="mut">A product shows "Low" in the app when its quantity is below this. Leave empty for none.</span></p></form>` : '<p class="mut">No stock has been counted yet. Start a count in the app.</p>'}
<h2 style="margin-top:28px;font-size:17px">Past counts</h2>
${d.history.length ? `<div class="tw"><table><thead><tr><th>Count</th><th>When</th><th>Counted by</th><th class="r">Products</th><th class="r">Changed</th></tr></thead><tbody>
${d.history.map((h) => `<tr><td><a href="/prices/stock?count=${encodeURIComponent(h.id)}">${esc(h.id)}</a></td><td>${esc(istWhen(h.date))}</td><td>${esc(h.by)}</td><td class="r">${h.items}</td><td class="r">${h.changed}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="mut">None yet.</p>'}`;
}
const photoSrc = (u) => { const m = /(?:\/d\/|[?&]id=)([-\w]{20,})/.exec(String(u || '')); return /drive\.google\.com|docs\.google\.com/.test(String(u || '')) && m ? 'https://lh3.googleusercontent.com/d/' + m[1] : String(u || ''); };
function pricesPhotosPage(d) {
  if (!d.moved) return `<h1>Product photos</h1><p class="sub">The photo partners see for each product in the Bihar Solar Circle app.</p>${connectBox(d)}`;
  const card = (r) => `<div class="ph" data-pid="${esc(r.pid)}" data-category="${esc(r.category)}" data-product="${esc(r.product)}" data-brand="${esc(r.brand)}">
<div class="pic">${r.url ? `<img src="${esc(photoSrc(r.url))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span>No photo</span>'}</div>
<div class="pn"><b>${esc(r.product)}</b>${r.brand ? ' · ' + esc(r.brand) : ''}${r.listed ? '' : ' <span class="mut">(not in the price list now)</span>'}<div class="mut">${r.by ? esc(r.by) + (r.at ? ' · ' + esc(istWhen(r.at)) : '') : ''}</div></div>
<div class="pa"><label class="pbtn2">${r.url ? 'Change' : 'Add photo'}<input type="file" accept="image/jpeg,image/png" hidden aria-label="Photo for ${esc(r.product)}"></label>${r.url ? ' <button type="button" class="rm">Delete</button>' : ''}</div></div>`;
  const cats = []; for (const r of d.rows) if (!cats.includes(r.category)) cats.push(r.category);
  const missing = d.rows.filter((r) => r.listed && !r.url).length;
  return `<style>.phg{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.ph{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px}.pic{aspect-ratio:4/3;background:#f3f5f4;border-radius:8px;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#6b7772;font-size:13px}.pic img{width:100%;height:100%;object-fit:contain}.pn{font-size:14px;line-height:1.35}.pbtn2,.ph .rm{display:inline-block;font:inherit;font-size:13.5px;padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:#fff;cursor:pointer}.pbtn2{background:var(--pl);color:var(--p);font-weight:600;border-color:transparent}.ph .rm{color:#b3261e;border-color:#e6b8b4;font-weight:600}.ph .rm:hover{background:#fde7e5}.pbtn2:focus-within{outline:2px solid var(--p)}.ph.busy{opacity:.55}.phc{margin:22px 0 8px;font-size:16px}</style>
<h1>Product photos</h1><p class="sub">The photo partners see for each product in the Bihar Solar Circle app. ${d.rows.filter((r) => r.listed).length} products · ${missing} without a photo (the app shows the category icon for those). A photo you add here appears in the app within about an hour.</p>
<div id="pmsg" class="note bad" hidden></div><input type="hidden" id="pcsrf" value="${esc(d.user.csrf)}">
${cats.map((c) => `<h2 class="phc">${esc(c || 'Other')}</h2><div class="phg">${d.rows.filter((r) => r.category === c).map(card).join('')}</div>`).join('')}
<script src="/prices/photos/app.js"></script>`;
}

// ---- Team map (founders): the field staff's recorded locations
function teamMapPage(d) {
  return `<link rel="stylesheet" href="/sales/map/leaflet.css">
<style>.tm{display:grid;grid-template-columns:300px 1fr;gap:12px}@media(max-width:820px){.tm{grid-template-columns:1fr}}#tmap{height:72vh;border:1px solid var(--line);border-radius:12px}
.tl{background:#fff;border:1px solid var(--line);border-radius:12px;overflow:auto;max-height:72vh}.tp{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:0;border-bottom:1px solid var(--line);cursor:pointer;width:100%;text-align:left;background:none;font:inherit;color:#1d2421}.tp b{color:#1d2421}.tp .mut{color:#59625e}.tp:hover,.tp.on{background:var(--pl)}.tp:disabled{cursor:default;opacity:.65}
.dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-top:4px;flex:none}.g{background:#1c8a4a}.a{background:#e0a100}.o{background:#9aa5a0}.n{background:#fff;border:2px solid #c8d0cc}
.tmk{background:#fff;border:2px solid #1c8a4a;border-radius:99px;padding:1px 7px;font:600 12px system-ui,sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.25);display:inline-block}.tmk.a{border-color:#e0a100}.tmk.o{border-color:#9aa5a0;color:#59625e}</style>
<h1>Team map</h1><p class="sub">Where the field staff are, from the Sales app's route recording (working days, 9 AM – 8 PM). Phones send their position about every 5 minutes; this page refreshes every minute. <span class="dot g"></span> seen in the last 15 min · <span class="dot a"></span> up to an hour · <span class="dot o"></span> older.</p>
<p style="margin:0 0 10px"><label>Day <input type="date" id="tday" value="${esc(d.today)}" max="${esc(d.today)}"></label> <span id="tinfo" class="mut" aria-live="polite"></span></p>
<div id="terr" class="note bad" hidden></div>
<div class="tm"><div class="tl" id="tlist" aria-label="Team members"></div><div id="tmap" role="region" aria-label="Map"></div></div>
<script src="/sales/map/leaflet.js"></script><script src="/sales/map/app.js"></script>`;
}

// ---- Warranty packs: tax invoice + warranty cards (panels, inverter, battery) + certificates, as one PDF
const WSTYLE = `<style>.wf fieldset{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 18px 16px;margin:0 0 14px;max-width:860px}.wf legend{font-weight:700;padding:0 6px}
.wf .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:4px 14px}.wf label{display:block;font-size:13px;color:var(--mut);margin:10px 0 3px}.wf input[type=text],.wf textarea{width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:6px 8px}
.wf textarea{min-height:110px;font-family:ui-monospace,Consolas,monospace;font-size:13px}.wf .f{font-size:13px;margin:6px 0}.wf .ok{color:var(--ok);font-weight:600}.wf small{color:var(--mut)}</style>`;
const wIn = (label, name, value, extra) => `<div><label>${label}<input type="text" name="${name}" value="${esc(value || '')}" ${extra || ''}></label></div>`;
const serialLines = (list) => (list || []).map((x) => [x.sn, x.wp ? x.wp + ' Wp' : '', x.pallet ? 'pallet ' + x.pallet : '', x.validTill ? 'till ' + x.validTill : ''].filter(Boolean).join(' | ')).join('\n');

function warrantyListPage(d) {
  const rows = d.packs.map((r) => `<tr><td><a href="/sales/invoices/warranty/pack?id=${r.id}"><b>${esc(r.customer || '(no name)')}</b></a></td><td>${esc(r.invoice_no || '')}</td><td>${esc(r.updated_by || '')}<br><span class="mut">${esc(dmyhm(r.updated_at))}</span></td>
<td style="white-space:nowrap"><a href="/sales/invoices/warranty/pdf?id=${r.id}">Download PDF</a> · <a href="/sales/invoices/warranty/pack?id=${r.id}">Open</a></td></tr>`).join('');
  return `<h1>Warranty packs</h1><p class="sub">One PDF for the customer: the tax invoice, a warranty card for the solar panels, the inverter and the battery, and the DCR and manufacturer certificates as issued. Start from a tax invoice (its <b>Warranty</b> link), or <a href="/sales/invoices/warranty/pack">without one</a>.</p>
${d.saved ? `<div class="note">Saved.</div>` : ''}
<div class="tw"><table><thead><tr><th>Customer</th><th>Tax invoice</th><th>Last saved</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="mut">No warranty packs yet. Open Tax invoices and press Warranty on an invoice.</td></tr>'}</tbody></table></div>`;
}

function warrantyPackPage(d) {
  const pk = d.pack || {}, cu = pk.customer || {}, sc = pk.scheme || {}, m = pk.modules || {}, iv = pk.inverter || {}, bt = pk.battery || {};
  const brands = (kind) => d.makers.filter((x) => x.kind === kind).map((x) => `<option value="${esc(x.name)}">`).join('');
  const has = (slot) => d.files.includes(slot);
  const fileRow = (slot, label, note) => `<div class="f">${has(slot) ? `<span class="ok">✓ ${label} attached</span> <label style="display:inline;margin:0 0 0 10px;font-size:13px"><input type="checkbox" name="remove_${slot}" value="1"> remove</label> · replace:` : label + ':'} <input type="file" name="${slot}" accept="application/pdf">${note ? ` <small>${note}</small>` : ''}</div>`;
  const part = (k, title, p, kind, docSlot, docNote) => `<fieldset><legend>${title}</legend>
<div class="g">${wIn('Brand', k + '_brand', p.brand, `list="dl_${k}" placeholder="e.g. ${kind === 'Solar panels' ? 'Adani Solar' : kind === 'Inverter' ? 'the inverter brand' : 'the battery brand'}"`)}${wIn('Manufacturer (company)', k + '_manufacturer', p.manufacturer)}${wIn('Model', k + '_model', p.model)}
${kind === 'Solar panels' ? wIn('Rating per panel (Wp)', 'modules_wp', p.wp) + wIn('Total capacity (kWp)', 'modules_kw', p.kw) + wIn('Cell technology', 'modules_tech', p.tech) + wIn('Efficiency (%)', 'modules_efficiency', p.efficiency) : wIn('Capacity', k + '_capacity', p.capacity, 'placeholder="e.g. 3 kW"')}</div>
<datalist id="dl_${k}">${brands(kind)}</datalist>
${docSlot ? fileRow(docSlot, docNote[0], docNote[1]) : ''}
<label>Serial numbers, one per line${kind === 'Solar panels' ? ' (filled from the DCR certificate; "| 615 Wp | pallet … | till dd-mm-yyyy" is optional)' : ''}<textarea name="${k}_serials" spellcheck="false">${esc(serialLines(p.serials))}</textarea></label>
<div class="g">${wIn('Product warranty (optional)', k + '_productWarranty', p.productWarranty, 'placeholder="from Manufacturers if blank"')}${kind === 'Solar panels' ? wIn('Performance warranty (optional)', 'modules_performanceWarranty', p.performanceWarranty, 'placeholder="from Manufacturers if blank"') : ''}</div></fieldset>`;
  return `${WSTYLE}<h1>Warranty pack${cu.name ? ' · ' + esc(cu.name) : ''}</h1><p class="sub">${pk.invoiceNo ? 'Tax invoice ' + esc(pk.invoiceNo) + ' · ' : ''}<a href="/sales/invoices/warranty">All warranty packs</a></p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${(d.notes || []).length ? `<div class="note">${d.notes.map(esc).join('<br>')}</div>` : ''}
${pk.id ? `<p><a href="/sales/invoices/warranty/pdf?id=${pk.id}" style="display:inline-block;background:#0e6b3a;color:#fff;padding:10px 18px;border-radius:9px;text-decoration:none;font-weight:600">Download the final PDF</a> <span class="mut" style="margin-left:8px">cover, tax invoice, warranty cards, certificates: one file</span></p>` : ''}
<form class="wf" method="post" action="/sales/invoices/warranty/save" enctype="multipart/form-data" autocomplete="off"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="id" value="${esc(pk.id || '')}"><input type="hidden" name="invoiceNo" value="${esc(pk.invoiceNo || '')}">
<fieldset><legend>Customer and tax invoice</legend>
${pk.invoiceNo ? `<p class="f">The tax invoice <b>${esc(pk.invoiceNo)}</b> from this ERP goes in the PDF${has('invoice') ? ' — <b>but the uploaded invoice below is used instead</b>' : ''}.</p>` : '<p class="f">No ERP tax invoice: upload the invoice PDF below, or start from <a href="/sales/invoices">Tax invoices</a>.</p>'}
${fileRow('invoice', 'Tax invoice PDF', pk.invoiceNo ? 'only if the invoice was made outside this ERP' : '')}
<div class="g">${wIn('Customer name', 'cu_name', cu.name, 'required maxlength="120"')}${wIn('Mobile', 'cu_mobile', cu.mobile, 'maxlength="15"')}${wIn('PIN code', 'cu_pin', cu.pin, 'maxlength="6"')}</div>
${wIn('Address', 'cu_address', cu.address, 'maxlength="300"')}
<div class="g">${wIn('Solar power system', 'system', pk.system, 'maxlength="200" placeholder="3 kW On-grid solar power system"')}${wIn('PM Surya Ghar application no.', 'appNo', sc.appNo, 'maxlength="40"')}${wIn('DCR certificate no.', 'dcrNo', sc.dcrNo, 'maxlength="40"')}${wIn('DCR certificate date', 'dcrDate', sc.dcrDate, 'maxlength="20"')}</div></fieldset>
<fieldset><legend>Certificates (attached to the PDF as issued)</legend>
${fileRow('dcr', 'DCR certificate PDF', 'panel serials, model and the application no. are read from it')}
${fileRow('cert1', "Manufacturer's warranty certificate", 'e.g. the Adani Solar certificate; pallet IDs and warranty dates are read from it')}
${fileRow('cert2', "Second manufacturer's certificate", 'e.g. the inverter maker\'s')}
${fileRow('cert3', "Third manufacturer's certificate", '')}</fieldset>
${part('modules', 'Solar panels', m, 'Solar panels')}
${part('inverter', 'Inverter', iv, 'Inverter', 'invdoc', ['Inverter document PDF', 'its serial numbers are read from it; attached to the PDF'])}
${part('battery', 'Battery (leave empty if none)', bt, 'Battery', 'batdoc', ['Battery document PDF', 'its serial numbers are read from it; attached to the PDF'])}
<p><button class="pbtn" style="font:inherit;font-weight:600;padding:9px 20px">Save and read the documents</button> <span class="mut" style="margin-left:8px">PDF files only, up to 25 MB in all.</span></p></form>
<p class="sub" style="max-width:820px">The warranty cards are issued by AVIP as the supplier and installer. They list what was installed and state that the warranty is the manufacturer's: claims go to the manufacturer under its terms, with its contact details from <a href="/sales/invoices/warranty/makers">Manufacturers</a>.</p>`;
}

function warrantyMakersPage(d) {
  const rows = d.makers.concat([{}, {}, {}]).map((x, i) => `<tr><td><input name="name_${i}" value="${esc(x.name || '')}" style="width:120px" placeholder="Brand"></td>
<td><select name="kind_${i}">${['Solar panels', 'Inverter', 'Battery'].map((k) => `<option${k === x.kind ? ' selected' : ''}>${k}</option>`).join('')}</select></td>
<td><input name="manufacturer_${i}" value="${esc(x.manufacturer || '')}" style="width:220px"></td><td><input name="phone_${i}" value="${esc(x.phone || '')}" style="width:200px"></td>
<td><input name="email_${i}" value="${esc(x.email || '')}" style="width:150px"><br><input name="website_${i}" value="${esc(x.website || '')}" style="width:150px;margin-top:3px" placeholder="website"></td>
<td><input name="product_${i}" value="${esc(x.product || '')}" style="width:200px" placeholder="e.g. 12 years from invoice"><br><input name="performance_${i}" value="${esc(x.performance || '')}" style="width:200px;margin-top:3px" placeholder="panels: performance warranty"></td></tr>`).join('');
  return `<h1>Manufacturers</h1><p class="sub">Who gives each warranty and how the customer claims it. The warranty cards print these. Write the warranty periods exactly as the manufacturer's warranty document gives them; if left empty the card says "As per the manufacturer's warranty certificate and terms". To remove a row, clear its brand.</p>
${d.saved ? '<div class="note">Saved.</div>' : ''}
<form method="post" action="/sales/invoices/warranty/makers"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="n" value="${d.makers.length + 3}">
<div class="tw"><table><thead><tr><th>Brand</th><th>Product</th><th>Manufacturer (company)</th><th>Phone</th><th>Email / website</th><th>Warranty (product / performance)</th></tr></thead><tbody>${rows}</tbody></table></div>
<p><button class="pbtn" style="font:inherit;font-weight:600">Save manufacturers</button></p></form>`;
}

// ---- Calls (founders): the Sales app's calls with the leads' customers, from the phones' call history
function callsPage(d) {
  const r = d.r || {}, people = r.people || [], pend = r.pending || [], calls = r.calls || [];
  const ist = (ms) => new Date(Number(ms) + 5.5 * 3600 * 1000);
  const tm = (ms) => { if (!ms) return ''; const x = ist(ms); let h = x.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + String(x.getUTCMinutes()).padStart(2, '0') + ' ' + ap; };
  const dt = (ms) => { if (!ms) return ''; const x = ist(ms); return x.getUTCDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][x.getUTCMonth()] + ', ' + tm(ms); };
  const dur = (s) => { s = Number(s) || 0; return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min'; };
  const hm = (s) => { s = Number(s) || 0; return s < 3600 ? Math.round(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min'; };
  const sum = (k) => people.reduce((a, p) => a + Number(p[k] || 0), 0);
  const day = (n) => new Date(Date.now() + 5.5 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10);
  const quick = [['Today', day(0), day(0)], ['Yesterday', day(1), day(1)], ['Last 7 days', day(6), day(0)], ['Last 30 days', day(29), day(0)]];
  const execs = (d.execs || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const ex = d.exec ? { execMobile: d.exec } : {};
  return `<h1>Calls</h1><p class="sub">Calls of the sales team and franchisees with the customers of their leads, read by the Sales app from the phone's call history (staff told in writing; personal calls are never sent). ${esc(dmy(r.from || d.from))}${(r.to || d.to) !== (r.from || d.from) ? ' to ' + esc(dmy(r.to || d.to)) : ''}.${d.off ? ' <b>Call tracking is off</b> in Settings.' : ''}</p>
<div class="pills">${quick.map(([l, f, t]) => `<a class="${f === d.from && t === d.to ? 'on' : ''}" href="/sales/calls?${qs(Object.assign({ from: f, to: t }, ex))}">${l}</a>`).join('')}</div>
<form method="get" action="/sales/calls" style="margin:10px 0"><label>From <input type="date" name="from" value="${esc(d.from)}" max="${esc(d.today)}"></label> <label>To <input type="date" name="to" value="${esc(d.to)}" max="${esc(d.today)}"></label>
<label>Person <select name="execMobile"><option value="">Everyone</option>${execs.map((p) => `<option value="${esc(p.mobile)}"${p.mobile === d.exec ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label> <button class="pbtn">Show</button></form>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : `
<div class="cards"><div class="card"><small>Calls dialled</small><b>${sum('dialled')}</b><i>${sum('notAnswered')} not answered</i></div>
<div class="card"><small>Connected</small><b>${sum('connected')}</b><i>outgoing calls that were answered</i></div>
<div class="card"><small>Talk time</small><b>${hm(sum('talkSec'))}</b><i>outgoing and incoming</i></div>
<div class="card"><small>Incoming</small><b>${sum('incoming')}</b><i>${sum('missed')} missed or rejected</i></div>
<div class="card"><small>Leads not spoken with yet</small><b class="${r.pendingCount ? 'late' : ''}">${Number(r.pendingCount || 0)}</b><i>open, as of now</i></div></div>
<h2>By person</h2><div class="tw"><table><thead><tr><th>Person</th><th class="n">Dialled</th><th class="n">Connected</th><th class="n">Not answered</th><th class="n">Incoming</th><th class="n">Missed</th><th class="n">Customers</th><th class="n">Talk time</th><th class="n">Average call</th><th>First – last call</th><th class="n">Not spoken with</th></tr></thead><tbody>
${people.length ? people.map((p) => { const n = Number(p.connected) + Number(p.incoming); return `<tr><td><a href="/sales/calls?${qs({ from: d.from, to: d.to, execMobile: p.mobile })}">${esc(p.name)}</a></td><td class="n">${p.dialled}</td><td class="n">${p.connected}</td><td class="n">${p.notAnswered}</td><td class="n">${p.incoming}</td><td class="n">${p.missed}</td><td class="n">${p.customers}</td><td class="n">${hm(p.talkSec)}</td><td class="n">${n ? dur(Math.round(p.talkSec / n)) : ''}</td><td>${p.firstAt ? esc(tm(p.firstAt) + ' – ' + tm(p.lastAt)) : ''}</td><td class="n">${p.pending ? `<b class="late">${p.pending}</b>` : '0'}</td></tr>`; }).join('') : '<tr><td colspan="11" class="mut">No calls with leads in this period. Calls are recorded once a person has Sales app 1.0.184 or newer and has allowed call history.</td></tr>'}
</tbody></table></div>
${pend.length ? `<h2>Not spoken with yet <span class="mut" style="font-weight:400;font-size:13px">· open leads whose customer has not been spoken with since the lead was given · oldest first</span></h2>
<div class="tw"><table><thead><tr><th>Customer</th><th>Mobile</th><th>Given to</th><th>Stage</th><th>Given</th><th class="n">Waiting</th><th>Tries</th></tr></thead><tbody>
${pend.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.mobile)}</td><td>${esc(x.exec)}</td><td>${esc(x.stage)}</td><td>${esc(dt(x.assignedAt))}</td><td class="n${x.hours >= 24 ? ' late' : ''}">${x.hours < 24 ? x.hours + ' h' : Math.floor(x.hours / 24) + ' d'}</td><td>${x.tries ? x.tries + ' not answered' + (x.lastTry ? ', last ' + esc(dt(x.lastTry)) : '') : 'not dialled'}</td></tr>`).join('')}
</tbody></table></div>${r.pendingCount > pend.length ? `<p class="sub">Showing the oldest ${pend.length} of ${r.pendingCount}.</p>` : ''}` : ''}
${calls.length ? `<h2>Calls <span class="mut" style="font-weight:400;font-size:13px">· newest first${r.callCount > calls.length ? ' · showing ' + calls.length + ' of ' + r.callCount : ''}</span></h2>
<div class="tw"><table><thead><tr><th>When</th><th>Person</th><th>Customer</th><th>Mobile</th><th>Call</th><th class="n">Duration</th></tr></thead><tbody>
${calls.map((c) => { const ok = Number(c.dur) > 0 && (c.dir === 'Outgoing' || c.dir === 'Incoming'); return `<tr><td>${esc(dt(c.at))}</td><td>${esc(c.exec)}</td><td>${esc(c.customer)}</td><td>${esc(c.mobile)}</td><td>${esc(c.dir)}${c.dir === 'Outgoing' && !ok ? ' <span class="late">not answered</span>' : ''}</td><td class="n">${ok ? esc(dur(c.dur)) : ''}</td></tr>`; }).join('')}
</tbody></table></div>` : ''}`}`;
}

// ---- Bihar Solar Circle's office (founders)
const CIRCLE_FIXED = ['saathi_log_url', 'price_last_updated']; // set by this server, not typed
const istOf = (v) => (v instanceof Date ? istWhen(v.getTime()) : String(v == null ? '' : v));
const okNote = (m) => (m ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">${esc(m)}</div>` : '');
const badNote = (m) => (m ? `<div class="note bad">${esc(m)}</div>` : '');
const csrfIn = (u) => `<input type="hidden" name="csrf" value="${esc(u.csrf)}">`;
const yes = (v) => v === true || String(v).toUpperCase() === 'TRUE';
function circleMovePage(d) {
  const st = d.st, pr = d.prog;
  const steps = `<ol style="margin:8px 0 0 18px;line-height:1.75"><li>Open the price sheet → Extensions → Apps Script.</li><li>Replace everything in <b>Code.gs</b> with the new script Claude gave you. Save.</li>
<li>Deploy → Manage deployments → pencil → Version: <b>New version</b> → Deploy.</li><li>Refresh this page. When it says the script is ready, press <b>Move the office now</b>.</li></ol>`;
  return `<h1>Solar Circle</h1><p class="sub">The Bihar Solar Circle app's office: partners' accounts and PINs, the estimates log, tax invoices and the app's settings. Today it runs on Google; this moves it to this server. The Google Sheet stays as a full copy, updated after every change.</p>
${badNote(d.error)}${okNote(d.note)}
${pr.running ? `<meta http-equiv="refresh" content="8"><div class="note">Moving now… (started by ${esc(pr.by || '')}). This page refreshes by itself.</div>` : ''}
${pr.error && !pr.running ? `<div class="note bad"><b>The last try did not finish:</b> ${esc(pr.error)}<br>Nothing was lost: the Google script kept the office. You can try again.</div>` : ''}
${!pr.running ? (st.script ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4"><b>The new script is in place.</b> The move takes a minute or two. During it, partners who try something are asked to try again in a minute.</div>
<form method="post" action="/circle/move" style="margin-top:14px">${csrfIn(d.user)}<button class="pbtn" style="font:inherit;font-weight:600">Move the office now</button></form>`
    : `<div class="note"><b>One step first: paste the new script.</b>${st.error ? ' <span class="mut">(' + esc(st.error) + ')</span>' : ''}${steps}</div>`) : ''}`;
}
function circleHomePage(d) {
  const active = d.partners.filter((r) => String(r.Mobile)).length, blocked = d.partners.filter((r) => /blocked/i.test(r.Status)).length;
  const day = 24 * 3600 * 1000, now = Date.now();
  const recent = d.estimates.filter((r) => r['Created On'] instanceof Date && now - r['Created On'].getTime() < 30 * day).length;
  const inv = d.invoices.filter((r) => String(r['Invoice No']));
  const due = inv.filter((r) => String(r.Status) !== 'Cancelled').reduce((t, r) => t + (Number(r.Balance) || 0), 0);
  const noIrn = inv.filter((r) => String(r.Status) !== 'Cancelled' && !String(r.IRN || '')).length;
  const m = d.mirror || {};
  return `<h1>Solar Circle</h1><p class="sub">The Bihar Solar Circle app's office runs on this server. The Google Sheet is kept as a copy${m.waiting ? ` (${m.waiting} change(s) on their way${m.error ? ': ' + esc(m.error) : ''})` : ', up to date'}.</p>${badNote(d.error)}${okNote(d.note)}
<div class="tw"><table><tbody>
<tr><td><a href="/circle/partners">Partners</a></td><td class="r"><b>${active}</b></td><td class="mut">${blocked} blocked</td></tr>
<tr><td><a href="/circle/estimates">Estimates</a></td><td class="r"><b>${d.estimates.length}</b></td><td class="mut">${recent} in the last 30 days</td></tr>
<tr><td><a href="/circle/invoices">Tax invoices</a></td><td class="r"><b>${inv.length}</b></td><td class="mut">${inr(due)} to be received · ${noIrn} without an IRN</td></tr>
</tbody></table></div>`;
}
function circlePartnersPage(d) {
  const q = String(d.q || '').toLowerCase();
  const rows = d.rows.filter((r) => String(r.Mobile)).filter((r) => !q || [r['Surya Saathi Company'], r['Contact Person'], r.Mobile, r.City, r['GST No']].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b['Last Login'] instanceof Date ? b['Last Login'].getTime() : 0) - (a['Last Login'] instanceof Date ? a['Last Login'].getTime() : 0));
  const act = (r, op, label, cls) => `<form method="post" action="/circle/partner" style="display:inline">${csrfIn(d.user)}<input type="hidden" name="mobile" value="${esc(r.Mobile)}"><input type="hidden" name="op" value="${op}"><button class="${cls || ''}" style="font:inherit;font-size:13px;padding:4px 10px;border-radius:7px;border:1px solid var(--line);background:#fff;cursor:pointer">${label}</button></form>`;
  return `<h1>Partners</h1><p class="sub">Surya Saathis registered in the Bihar Solar Circle app. ${rows.length} shown. Block stops a login; Reset PIN makes the PIN 1234 at the next login (the partner then sets a new one).</p>${badNote(d.error)}${okNote(d.note)}
<form method="get" action="/circle/partners" style="margin:0 0 12px"><input name="q" value="${esc(d.q)}" placeholder="Search name, mobile, city, GST" aria-label="Search partners" style="width:min(100%,320px)"> <button class="pbtn" style="font:inherit">Search</button></form>
<div class="tw"><table><thead><tr><th>Company</th><th>Contact</th><th>Mobile</th><th>City</th><th>GST</th><th>Registered</th><th>Last login</th><th class="r">Logins</th><th>App</th><th>Status</th><th></th></tr></thead><tbody>
${rows.map((r) => { const bl = /blocked/i.test(r.Status); return `<tr><td>${esc(r['Surya Saathi Company'])}</td><td>${esc(r['Contact Person'])}</td><td>${esc(r.Mobile)}</td><td>${esc(r.City)}</td><td>${esc(r['GST No'])}</td><td>${esc(istOf(r['Registered On']))}</td><td>${esc(istOf(r['Last Login']))}</td><td class="r">${esc(r.Logins)}</td><td>${esc(r['App Version'])}</td><td>${bl ? '<b style="color:#b3261e">Blocked</b>' : 'Active'}${yes(r['Reset PIN']) ? '<br><span class="mut">PIN reset waiting</span>' : ''}</td><td style="white-space:nowrap">${bl ? act(r, 'unblock', 'Unblock') : act(r, 'block', 'Block')} ${act(r, 'reset', 'Reset PIN')}</td></tr>`; }).join('')}
</tbody></table></div>`;
}
function circleEstimatesPage(d) {
  const q = String(d.q || '').toLowerCase();
  const rows = d.rows.filter((r) => String(r['Quotation No'])).filter((r) => !q || [r['Quotation No'], r['Surya Saathi Company'], r['Contact Person'], r.Mobile, r['Made By']].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b['Created On'] instanceof Date ? b['Created On'].getTime() : 0) - (a['Created On'] instanceof Date ? a['Created On'].getTime() : 0)).slice(0, 500);
  return `<h1>Estimates</h1><p class="sub">Cost estimates made in the Bihar Solar Circle app, newest first (at most 500 shown).</p>
<form method="get" action="/circle/estimates" style="margin:0 0 12px"><input name="q" value="${esc(d.q)}" placeholder="Search number, customer, mobile, made by" aria-label="Search estimates" style="width:min(100%,340px)"> <button class="pbtn" style="font:inherit">Search</button></form>
<div class="tw"><table><thead><tr><th>Date</th><th>No.</th><th>Customer</th><th>Mobile</th><th>Items</th><th class="r">Total</th><th>Made by</th></tr></thead><tbody>
${rows.map((r) => `<tr><td>${esc(istOf(r['Created On']))}</td><td>${esc(r['Quotation No'])}</td><td>${esc(r['Surya Saathi Company'])}${r['Contact Person'] ? '<br><span class="mut">' + esc(r['Contact Person']) + '</span>' : ''}</td><td>${esc(r.Mobile)}</td><td style="max-width:380px;font-size:13px">${esc(String(r.Items || '').slice(0, 300))}</td><td class="r">${inr(r['Grand Total'])}</td><td>${esc(r['Made By'])}</td></tr>`).join('')}
</tbody></table></div>`;
}
function circleInvoicesPage(d) {
  const rows = d.rows.filter((r) => String(r['Invoice No'])).sort((a, b) => (b['Invoice Date'] instanceof Date ? b['Invoice Date'].getTime() : 0) - (a['Invoice Date'] instanceof Date ? a['Invoice Date'].getTime() : 0));
  return `<h1>Tax invoices</h1><p class="sub">Tax invoices made in the Bihar Solar Circle app. Open one to enter its e-invoice IRN, Ack No, Ack Date and signed QR code from the e-invoice portal; the app then prints them.</p>${badNote(d.error)}${okNote(d.note)}
<div class="tw"><table><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th class="r">Total</th><th class="r">Received</th><th class="r">Balance</th><th>Payment</th><th>IRN</th><th>Status</th></tr></thead><tbody>
${rows.map((r) => { const c = String(r.Status) === 'Cancelled'; return `<tr${c ? ' style="opacity:.6"' : ''}><td><a href="/circle/invoices?no=${encodeURIComponent(r['Invoice No'])}">${esc(r['Invoice No'])}</a></td><td>${esc(istOf(r['Invoice Date']))}</td><td>${esc(r.Customer)}<br><span class="mut">${esc(r.GSTIN)}</span></td><td class="r">${inr(r['Invoice Total'])}</td><td class="r">${inr(r['Amount Received'])}</td><td class="r">${inr(r.Balance)}</td><td>${esc(r['Payment Status'])}</td><td>${String(r.IRN || '') ? 'Entered' : c ? '' : '<b style="color:#8a5a00">Pending</b>'}</td><td>${esc(r.Status || 'Issued')}</td></tr>`; }).join('')}
</tbody></table></div>`;
}
function circleInvoicePage(d) {
  const r = d.inv;
  return `<h1>Tax invoice ${esc(r['Invoice No'])}</h1><p class="sub">${esc(istOf(r['Invoice Date']))} · ${esc(r.Customer)} · ${inr(r['Invoice Total'])} · ${esc(r.Status || 'Issued')} · <a href="/circle/invoices">All invoices</a></p>${badNote(d.error)}${okNote(d.note)}
${String(r.Status) === 'Cancelled' ? `<div class="note">Cancelled: ${esc(r['Cancel Reason'])}</div>` : ''}
<form method="post" action="/circle/invoice" style="max-width:720px;display:grid;gap:12px">${csrfIn(d.user)}<input type="hidden" name="no" value="${esc(r['Invoice No'])}">
<label>IRN<br><input name="irn" value="${esc(r.IRN)}" maxlength="64" style="width:100%;font-family:monospace"></label>
<label>Ack No<br><input name="ack" value="${esc(r['Ack No'])}" maxlength="40" style="width:260px"></label>
<label>Ack Date (as on the portal)<br><input name="ackdate" value="${esc(istOf(r['Ack Date']))}" maxlength="40" style="width:260px"></label>
<label>Signed QR Code<br><textarea name="qr" rows="5" maxlength="4000" style="width:100%;font-family:monospace;font-size:12px">${esc(r['Signed QR Code'])}</textarea></label>
<p><button class="pbtn" style="font:inherit;font-weight:600">Save</button></p></form>`;
}
function circleSettingsPage(d) {
  const rows = d.rows.slice(1).map((r) => ({ k: String(r[0] == null ? '' : r[0]).trim(), v: r[1] instanceof Date ? r[1].toISOString().slice(0, 10) : String(r[1] == null ? '' : r[1]), what: String(r[2] == null ? '' : r[2]) })).filter((r) => r.k);
  return `<h1>App settings</h1><p class="sub">What the Bihar Solar Circle app shows and prints: company details, bank, terms, links. Phones get changes when the app next refreshes its prices. The price date and the office address are set by this server.</p>${badNote(d.error)}${okNote(d.note)}
<form method="post" action="/circle/settings">${csrfIn(d.user)}<input type="hidden" name="n" value="${rows.length}">
<div class="tw"><table><thead><tr><th>Setting</th><th>Value</th><th>What it controls</th></tr></thead><tbody>
${rows.map((r, i) => { const fixed = CIRCLE_FIXED.includes(r.k); const long = r.v.length > 60 || /^(price_note|terms_|announcement|address)/.test(r.k); return `<tr><td><code>${esc(r.k)}</code><input type="hidden" name="k_${i}" value="${esc(r.k)}"></td><td>${fixed ? `<span class="mut">${esc(r.v)}</span>` : long ? `<textarea name="v_${i}" rows="2" maxlength="2000" style="width:min(100%,460px)" aria-label="${esc(r.k)}">${esc(r.v)}</textarea>` : `<input name="v_${i}" value="${esc(r.v)}" maxlength="2000" style="width:min(100%,460px)" aria-label="${esc(r.k)}">`}</td><td class="mut" style="font-size:13px">${esc(r.what)}</td></tr>`; }).join('')}
</tbody></table></div><p style="margin-top:14px"><button class="pbtn" style="font:inherit;font-weight:600">Save settings</button></p></form>`;
}

// what partners are given: the published list, laid out to print or save as PDF from the browser
function pricesOfferPage(d) {
  const items = d.data.items || [], cats = [...new Set(items.map((i) => i.category))];
  const money = (x) => (String(x || '') === '' ? '<span class="mut">—</span>' : Number(x).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
  return `<style>@media print{nav,.subnav,header,.noprint{display:none!important}body{background:#fff}main{max-width:none;padding:0}.offer table{font-size:11.5px}.offer h2{break-after:avoid}}.offer h2{font-size:16px;margin:18px 0 6px}.offer td,.offer th{padding:5px 8px}</style>
<div class="offer"><div style="display:flex;flex-wrap:wrap;gap:10px 20px;align-items:flex-start"><div style="flex:1 1 380px"><h1 style="margin:0">AVIP Business Solutions LLP</h1><p class="sub" style="margin-top:4px">B2B Price Offer · last updated ${esc(dmyhm(d.at).slice(0, 11))}</p></div>
<p class="noprint" style="text-align:right;margin:0"><a class="pbtn" href="/price-list.pdf" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none;font-weight:600">Download brochure (PDF)</a><br><span class="mut" style="font-size:13px">Link for dealers, always the latest rates and photos:<br><b style="user-select:all">https://erp.avipsolar.in/price-list.pdf</b></span><br><span class="mut" style="font-size:13px">Plain list: press Ctrl + P in the browser.</span></p></div>
<p style="font-size:13.5px">This is a tentative price list. Certain rates can have a minor change during billing based on procurement prices. A rate not mentioned means not available as of now. Rates are before GST.</p>
${cats.map((c) => { const rows = items.filter((i) => i.category === c); const gst = [...new Set(rows.map((r) => r.gst).filter(Boolean))].join(' / ');
    return `<h2>${esc(c)} <span class="mut" style="font-weight:400;font-size:13px">+ GST ${esc(gst)}%</span></h2><div class="tw"><table><thead><tr><th>Product</th><th>Brand</th><th>Spec</th><th class="n">Min qty</th><th class="n">Rate (₹)</th><th>Rate is</th></tr></thead><tbody>
${rows.map((r) => `<tr><td>${r.pack ? '&nbsp;&nbsp;&nbsp;↳ ' : ''}${esc(r.product)}</td><td>${esc(r.brand)}</td><td>${esc(r.spec)}</td><td class="n">${esc(r.min_qty)}</td><td class="n"><b>${money(r.rate)}</b></td><td>${esc(String(r.rate_basis || '').toLowerCase())}</td></tr>`).join('')}</tbody></table></div>`; }).join('')}</div>`;
}

// the office settings of the apps, for founders
function settingsPage(d) {
  const csrf = `<input type="hidden" name="csrf" value="${esc(d.user.csrf)}">`;
  const inp = 'style="width:100%;box-sizing:border-box;font:inherit;padding:8px 10px;border:1px solid #cfc7de;border-radius:9px"';
  const src = { web: ['Set here', '#e1f3e8', '#1b7f4b'], sheet: ['From the price sheet', '#fff3d6', '#8a5a00'], app: ['Standard', '#efeaf7', '#5b5470'] };
  const field = ([k, label, kind, hint]) => {
    const c = d.cur[k], val = d.typed && d.typed[k] !== undefined ? d.typed[k] : c.v, id = 's_' + k, s = src[c.from];
    const two = (a, b, la, lb) => `<select id="${id}" name="${k}" ${inp}><option value="${a}"${val !== b ? ' selected' : ''}>${la}</option><option value="${b}"${val === b ? ' selected' : ''}>${lb}</option></select>`;
    const box = kind === 'onoff' ? two('on', 'off', 'On', 'Off') : kind === 'yesno' ? two('yes', 'no', 'Yes', 'No')
      : kind === 'long' ? `<textarea id="${id}" name="${k}" rows="2" maxlength="600" ${inp}>${esc(val)}</textarea>`
        : `<input id="${id}" name="${k}" value="${esc(val)}" maxlength="${kind === 'text' ? 200 : 12}" ${kind === 'text' ? '' : 'inputmode="decimal"'} ${inp}>`;
    return `<div style="margin:0 0 14px"><label for="${id}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-weight:600;margin-bottom:4px">${esc(label)}<span style="font-weight:500;font-size:12px;padding:1px 8px;border-radius:99px;background:${s[1]};color:${s[2]}">${s[0]}</span></label>${box}${hint ? `<div class="mut" style="font-size:13px;margin-top:3px">${esc(hint)}</div>` : ''}</div>`;
  };
  const sales = !d.salesOn ? '<div class="note">The Sales settings cannot be changed here right now.</div>' : !d.cur ? `<div class="note bad">${esc(d.salesError || 'Could not read the settings.')}</div>`
    : `${(() => { const n = Object.values(d.cur).filter((c) => c.from === 'sheet').length; return n ? `<div class="box" style="margin:0 0 12px;display:flex;flex-wrap:wrap;gap:12px;align-items:center"><div style="flex:1 1 320px"><b>${n} setting${n === 1 ? ' still comes' : 's still come'} from the Google price sheet</b> (marked "From the price sheet" below).<div class="mut" style="font-size:13.5px">Copy them here once, and the sheet's App Settings tab is no longer needed. Nothing changes for the team: the same values are saved here.</div></div><form method="post" action="/settings">${csrf}<input type="hidden" name="which" value="bring"><button class="pbtn" style="font:inherit;font-weight:600">Bring every setting here</button></form></div>` : (d.sheetOk ? '<div class="note" style="background:#e1f3e8;border-color:#b5dcc4">All Sales settings are kept here. The Google price sheet is not used for them.</div>' : ''); })()}${d.sheetOk ? '' : '<div class="note bad"><b>The price sheet could not be read just now.</b> A setting that was changed only in the price sheet may show its standard value below. Change only the fields you mean to change; the others are left as they are.</div>'}
<form method="post" action="/settings">${csrf}<input type="hidden" name="which" value="sales">
${d.groups.map(([title, sub, fields]) => `<details class="box" style="margin:0 0 12px"${title === 'Team' ? ' open' : ''}><summary style="cursor:pointer;font-weight:700;font-size:17px">${esc(title)}${sub ? ` <span class="mut" style="font-weight:400;font-size:14px">· ${esc(sub)}</span>` : ''}</summary><div style="padding-top:14px">${fields.map(field).join('')}</div></details>`).join('')}
<p><button class="pbtn" style="font:inherit;font-weight:600">Save Sales app settings</button> <span class="mut" style="font-size:13px">Only the fields you changed are saved. Phones pick them up within a few minutes of opening the app.</span></p></form>`;
  const e = d.exp, et = d.expTyped || {};
  const expense = !d.expenseOn ? '<div class="note">The Expense settings cannot be changed here right now.</div>' : !e ? `<div class="note bad">${esc(d.expError || 'Could not read the settings.')}</div>`
    : `<form method="post" action="/settings" class="box">${csrf}<input type="hidden" name="which" value="expense">
<div style="display:flex;flex-wrap:wrap;gap:18px"><div style="flex:1 1 240px"><label for="e_fuel" style="display:block;font-weight:600;margin-bottom:4px">Fuel rate (₹ per km)</label><input id="e_fuel" name="fuelRate" value="${esc(et.fuelRate !== undefined ? et.fuelRate : e.fuelRate)}" inputmode="decimal" maxlength="8" ${inp}><div class="mut" style="font-size:13px;margin-top:3px">Paid per km on fuel claims made from now on.</div></div>
<div style="flex:1 1 240px"><label for="e_lim" style="display:block;font-weight:600;margin-bottom:4px">Manager approval limit (₹)</label><input id="e_lim" name="approvalLimit" value="${esc(et.approvalLimit !== undefined ? et.approvalLimit : e.approvalLimit)}" inputmode="numeric" maxlength="8" ${inp}><div class="mut" style="font-size:13px;margin-top:3px">A claim above this amount can be approved only by a founder.</div></div></div>
<p style="margin:16px 0 0"><button class="pbtn" style="font:inherit;font-weight:600">Save Expense app settings</button></p></form>`;
  return `<h1>Settings</h1><p class="sub">The office settings the apps read. Founders only. Every change is saved with your name.</p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}${d.saved ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4"><b>Saved.</b> ${esc(d.saved)}</div>` : ''}
<h2>Sales app</h2>${sales}
<h2 style="margin-top:28px">Expense app</h2>${expense}`;
}

// one claim, for an approver: everything the app shows, the photos, and the three answers
function claimReviewPage(d) {
  const r = d.row, raw = d.raw, c = d.check || {}, st = r.status || 'Pending';
  const kv = (k, val) => (val === '' || val === null || val === undefined ? '' : `<tr><td class="mut" style="width:38%">${esc(k)}</td><td>${val}</td></tr>`);
  const num = (x) => (x === '' || x === null || x === undefined || isNaN(Number(x)) ? '' : esc(String(Number(x))));
  const fuel = /fuel|petrol/i.test(r.category || '');
  return `<h1>Review claim</h1><p class="sub">${esc(r.claim_id)} · <a href="${esc(d.listUrl)}">Back to claims waiting for approval</a></p>
${d.error ? `<div class="note bad">${esc(d.error)}</div>` : ''}
<div class="grid2"><div><div class="tw"><table><tbody>
${kv('Person', esc(r.member) + (r.team ? ' <span class="mut">· ' + esc(r.team) + '</span>' : ''))}${kv('Date of expense', esc(dmy(r.date)))}${kv('Category', esc(r.category) + (r.bike ? ' <span class="mut">· ' + esc(r.bike) + '</span>' : ''))}
${kv('Amount', '<b style="font-size:18px">' + inr(r.amount) + '</b>')}${kv('Paid from', esc(r.paid_by) + (r.pay_mode ? ' <span class="mut">· ' + esc(r.pay_mode) + '</span>' : ''))}${kv('Purpose', esc(r.description))}
${kv('Customer / site', esc(r.site || ''))}${kv('District', esc(r.district || ''))}${kv('Bill / voucher no.', esc(String(raw['Bill / Voucher No.'] || '').replace(/^'/, '')))}
${fuel ? kv('Odometer', num(raw['Odometer Start']) && num(raw['Odometer End']) ? num(raw['Odometer Start']) + ' → ' + num(raw['Odometer End']) + ' km' : '') + kv('Distance', r.km === null ? '' : esc(String(r.km)) + ' km' + (num(raw['Rate per KM (₹)']) && Number(raw['Rate per KM (₹)']) > 0 ? ' <span class="mut">× ₹' + num(raw['Rate per KM (₹)']) + ' per km</span>' : '')) + kv('GPS distance', r.gps_km === null ? '' : esc(String(r.gps_km)) + ' km') + kv('Claimed through', esc(r.via || '')) : kv('KM', r.km === null ? '' : esc(String(r.km)))}
${Number(r.bill_read) > 0 ? kv('Bill check', `<span class="late">The bill photo seems to say <b>${inr(r.bill_read)}</b>, and the claim is for ${inr(r.amount)}.</span> <span class="mut">Read from the photo by the phone; it can be wrong.</span>`) : ''}${st === 'Pending' && Number(r.wait_days) >= 1 ? kv('Waiting', `<span style="font-weight:600;color:${Number(r.wait_days) >= 7 ? 'var(--bad)' : Number(r.wait_days) >= 2 ? '#b45309' : 'inherit'}">${Number(r.wait_days)} day${Number(r.wait_days) === 1 ? '' : 's'}</span>`) : ''}
${kv('Status', `<span class="tag ${esc(st)}">${esc(stName(st))}</span>${r.approved_by ? ' <span class="mut">· ' + esc(r.approved_by) + '</span>' : ''}`)}${kv('Note on the claim', esc(r.remarks || ''))}
</tbody></table></div>
${c.dupOf && c.dupOf.length ? `<div class="note" style="margin-top:12px"><b>Possible double claim.</b> This person has a similar claim: ${c.dupOf.map(esc).join(', ')}.</div>` : ''}
${c.can ? `<form method="post" action="/expense/claims/review" style="margin-top:16px"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="claim" value="${esc(r.claim_id)}">
<label style="display:block;font-weight:600;margin-bottom:6px" for="rv_note">Note for the person</label>
<textarea id="rv_note" name="note" rows="3" maxlength="300" style="width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border:1px solid #cfc7de;border-radius:9px" placeholder="Needed to send for correction or to reject. e.g. Bill photo is blurred, take it again">${esc(d.note || '')}</textarea>
<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
<button name="action" value="approve" style="background:#1b7f4b;border-color:#1b7f4b;padding:10px 22px">Approve</button>
<button name="action" value="correct" style="background:#ffe8d6;border-color:#f0c9a4;color:#b45309;padding:10px 18px">Send for correction</button>
<button name="action" value="reject" style="background:#fdeceb;border-color:#f3c3bf;color:var(--bad);padding:10px 18px">Reject</button></div>
<p class="sub" style="margin-top:10px">Send for correction returns the claim to the person with your note; they correct it in the Expense app and send it again. Reject closes it.</p></form>`
    : `<div class="note" style="margin-top:16px">${esc(c.why || (st === 'Pending' ? 'You cannot decide this claim.' : 'This claim is not waiting for approval any more.'))}</div>`}
</div><div><h2 style="margin-top:0">Photos</h2>
${d.pics.length ? d.pics.map((p) => `<div style="margin:0 0 14px"><div class="mut" style="margin-bottom:4px">${esc(p.label)}</div>${p.has ? `<a href="${esc(p.href)}" target="_blank" rel="noopener"><img src="${esc(p.href)}" alt="${esc(p.label)}" style="max-width:100%;max-height:520px;border-radius:10px;border:1px solid #e3ddef"></a>` : '<span class="mut">Not copied to this server yet. Open it in the Expense app.</span>'}</div>`).join('') : '<p class="mut">This claim has no photo.</p>'}
</div></div>`;
}

function advancesPage(d) {
  const csrf = d.user ? `<input type="hidden" name="csrf" value="${esc(d.user.csrf)}">` : '';
  const todo = d.todo || [];
  const act = (r) => (r.status === 'Pending'
    ? (r.canDecide ? `<form method="post" action="/expense/advances/decide" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${csrf}<input type="hidden" name="id" value="${esc(r.id)}">
<button name="action" value="approve" style="background:#1b7f4b;border-color:#1b7f4b">Approve</button><input name="note" maxlength="200" placeholder="Reason (needed to reject)" aria-label="Reason for rejecting" style="min-width:190px"><button name="action" value="reject" style="background:#fdeceb;border-color:#f3c3bf;color:var(--bad)">Reject</button></form>`
      : `<span class="mut">${esc(r.adminReason ? 'Only Atul or Rahul: ' + r.adminReason : 'Another approver decides this one')}</span>`)
    : `<form method="post" action="/expense/advances/pay" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${csrf}<input type="hidden" name="id" value="${esc(r.id)}">
<select name="via" aria-label="Paid by">${['Cash', 'UPI', 'Bank Transfer'].map((x) => `<option${x === (r.payVia || 'Cash') ? ' selected' : ''}>${x}</option>`).join('')}</select><input name="ref" maxlength="60" placeholder="Reference / UTR (optional)" aria-label="Payment reference" style="min-width:180px"><button>Mark as paid</button></form>`);
  return `<h1>Advances</h1><p class="sub">Balances as of today.${d.limited ? ' Founders’ advances are not shown.' : ''}</p>
${d.done ? `<div class="note" style="background:#e1f3e8;border-color:#b5dcc4"><b>Done.</b> ${esc(d.done)}</div>` : ''}${d.back ? `<div class="note bad">${esc(d.back)}</div>` : ''}
${d.todo ? `<h2>Advance requests to act on</h2><div class="tw"><table><thead><tr><th>Asked on</th><th>Person</th><th class="n">Amount</th><th>Purpose</th><th>Needed by</th><th>Status</th><th>Action</th></tr></thead><tbody>
${todo.map((r) => `<tr><td style="white-space:nowrap">${esc(dmy(String(r.requestedOn || '').slice(0, 10)))}</td><td>${esc(r.member)}<br><span class="mut">${esc(r.team || '')}</span></td><td class="n"><b>${inr(r.amount)}</b></td><td>${esc(r.purpose)}</td><td>${esc(dmy(r.neededBy))}</td><td><span class="tag ${esc(r.status)}">${r.status === 'Approved' ? 'Approved, to pay' : esc(r.status)}</span>${r.approvedBy ? '<br><span class="mut">' + esc(r.approvedBy) + '</span>' : ''}</td><td>${act(r)}</td></tr>`).join('') || '<tr><td colspan="7" class="mut">Nothing is waiting for you.</td></tr>'}
</tbody></table></div>` : ''}
<div class="tw"><table><thead><tr><th>Person</th><th class="n">Advance given</th><th class="n">Used in approved claims</th><th class="n">Balance with person</th><th class="n">Advance claims waiting</th></tr></thead><tbody>
${d.bal.filter((r) => r.given || r.advPending).map((r) => `<tr><td>${esc(r.name)}<br><span class="mut">${esc(r.team)}</span></td><td class="n">${inr(r.given)}</td><td class="n">${inr(r.adjusted)}</td><td class="n"><b>${inr(r.balance)}</b></td><td class="n">${r.advPending ? inr(r.advPending) : '–'}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">No advances yet.</td></tr>'}
</tbody></table></div>
<h2>Advances given</h2><div class="tw"><table><thead><tr><th>Date</th><th>No.</th><th>Person</th><th class="n">Amount</th><th>Paid via</th><th>Reference</th><th>Purpose</th><th>Given by</th></tr></thead><tbody>
${d.adv.given.map((a) => `<tr><td style="white-space:nowrap">${esc(dmy(a.date))}</td><td>${esc(a.adv_id)}</td><td>${esc(a.member)}</td><td class="n">${inr(a.amount)}</td><td>${esc(a.via)}</td><td>${esc(a.pay_ref)}</td><td>${esc(a.purpose)}</td><td>${esc(a.given_by)}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">None.</td></tr>'}
</tbody></table></div>
<h2>Advance requests</h2><div class="tw"><table><thead><tr><th>Asked on</th><th>Person</th><th class="n">Amount</th><th>Purpose</th><th>Needed by</th><th>Status</th><th>Approved by</th><th>Paid</th></tr></thead><tbody>
${d.adv.reqs.map((r) => `<tr><td style="white-space:nowrap">${esc(dmy(r.requested_on))}</td><td>${esc(r.member)}</td><td class="n">${inr(r.amount)}</td><td>${esc(r.purpose)}</td><td>${esc(dmy(r.needed_by))}</td><td><span class="tag ${esc(r.status)}">${esc(r.status)}</span></td><td>${esc(r.approved_by)}</td><td>${r.paid_on ? esc(dmy(r.paid_on)) + ' · ' + esc(r.paid_by) + (r.pay_ref ? '<br><span class="mut">' + esc(r.pay_ref) + '</span>' : '') : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">None.</td></tr>'}
</tbody></table></div>`;
}

const hm = (v) => { const d = dmy(v); return d ? d + (String(v).slice(11, 16) && String(v).slice(11, 16) !== '00:00' ? ' ' + String(v).slice(11, 16) : '') : ''; };
const pct = (a, b) => (b ? Math.round(100 * a / b) + '%' : '–');
const selBox = (name, list, cur, any) => `<select name="${name}"><option value="">${any}</option>${list.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;

/** Founders only: what the franchisees did in the period, apart from the company's own team. */
function franchiseBlock(d, perQ) {
  const o = d.fr, v = o.v;
  if (!o.people.length) return `<h2>Franchisees</h2><p class="sub">No franchisee work yet. A person becomes a franchisee when the Team Directory shows "Franchisee" as their Sales App Role.</p>`;
  return `<h2>Franchisees <span class="mut" style="font-weight:400;font-size:13px">· report to the founders · not included in the figures above</span></h2>
<div class="cards"><div class="card"><small>New leads</small><b>${o.newLeads}</b><i><a href="/sales/leads?${qs(Object.assign({ team: 'fr' }, perQ))}">see them</a></i></div>
<div class="card"><small>Site visits and quotations</small><b>${v.n}</b><i><a href="/sales/visits?${qs(Object.assign({ team: 'fr' }, perQ))}">${Number(v.kwp).toLocaleString('en-IN')} kWp quoted</a></i></div>
<div class="card"><small>Value quoted</small><b>${inr(v.value)}</b><i>final price</i></div>
<div class="card"><small>Converted</small><b>${Number(v.conv || 0)}</b><i>${inr(v.conv_value)} · ${pct(Number(v.conv || 0), Number(v.n))} of visits</i></div>
<div class="card"><small>Follow-ups due today</small><b class="${o.due.n ? 'late' : ''}">${o.due.n}</b><i>${o.due.overdue} overdue</i></div></div>
<div class="tw" style="margin-top:12px"><table><thead><tr><th>Franchisee</th><th class="n">New leads</th><th class="n">Visits</th><th class="n">Converted</th><th class="n">Value won</th><th class="n">Calls</th><th class="n">Due today</th><th class="n">Open leads</th></tr></thead><tbody>
${o.people.map((p) => `<tr><td><a href="/sales/visits?${qs(Object.assign({ exec: p.name, team: 'fr' }, perQ))}">${esc(p.name)}</a></td><td class="n">${p.leads}</td><td class="n">${p.visits}</td><td class="n">${p.conv}${p.visits ? ' <span class="mut">(' + pct(p.conv, p.visits) + ')</span>' : ''}</td><td class="n">${p.conv_value ? inr(p.conv_value) : '–'}</td><td class="n">${p.calls}</td><td class="n${p.due ? ' late' : ''}">${p.due || '–'}</td><td class="n">${p.open}</td></tr>`).join('')}
</tbody></table></div>`;
}

function salesPage(d) {
  const o = d.ov, v = o.v, perQ = d.per.key === 'custom' ? { from: d.per.from, to: d.per.to } : d.per.key === 'all' ? {} : { from: d.per.from, to: d.per.to };
  const st = (n) => Number((o.stage.find((x) => x.stage === n) || { n: 0 }).n);
  const open = d.OPEN.reduce((a, n) => a + st(n), 0), max = Math.max(1, ...d.STAGES.map(st));
  return `<h1>Sales</h1><p class="sub">${esc(d.per.label)}${d.per.key !== 'all' ? ' · ' + esc(dmy(d.per.from)) + ' to ' + esc(dmy(d.per.to)) : ''} · the company's own team${d.fr ? ' (franchisees are shown separately below)' : ''}</p>${pills('/sales', d.per, {})}
<div class="cards">
<div class="card"><small>New leads</small><b>${o.newLeads}</b><i><a href="/sales/leads?${qs(perQ)}">see them</a></i></div>
<div class="card"><small>Site visits and quotations</small><b>${v.n}</b><i>${Number(v.kwp).toLocaleString('en-IN')} kWp quoted${Number(v.quick) ? ` · <a href="/sales/visits?${qs(Object.assign({ kind: 'quote' }, perQ))}">${Number(v.quick)} from the price list</a>` : ''}</i></div>
<div class="card"><small>Value quoted</small><b>${inr(v.value)}</b><i>final price of the visits</i></div>
<div class="card"><small>Converted</small><b>${Number(v.conv || 0)}</b><i>${inr(v.conv_value)} · ${Number(v.conv_kwp).toLocaleString('en-IN')} kWp · ${pct(Number(v.conv || 0), Number(v.n))} of visits</i></div>
<div class="card"><small>Lost</small><b>${Number(v.lost || 0)}</b><i>${pct(Number(v.lost || 0), Number(v.n))} of visits</i></div>
<div class="card"><small>Follow-up calls logged</small><b>${o.calls}</b><i>in the period</i></div></div>
<h2>Waiting today</h2><div class="cards">
<div class="card"><small>Follow-ups due</small><b class="${o.due.n ? 'late' : ''}">${o.due.n}</b><i><a href="/sales/visits?status=Due">${o.due.overdue} overdue</a></i></div>
<div class="card"><small>Leads with a missed next action</small><b class="${o.lateActions ? 'late' : ''}">${o.lateActions}</b><i><a href="/sales/leads?stage=Open">open leads</a></i></div>
<div class="card"><small>Open leads in the pipeline</small><b>${open}</b><i>${st('Booked')} booked · ${st('Lost')} lost, all time</i></div></div>
${d.fr ? franchiseBlock(d, perQ) : ''}
<div class="grid2"><div><h2>By sales executive</h2><div class="tw"><table><thead><tr><th>Executive</th><th class="n">New leads</th><th class="n">Visits</th><th class="n">Converted</th><th class="n">Value won</th><th class="n">Calls</th><th class="n">Due today</th><th class="n">Open leads</th></tr></thead><tbody>
${o.people.map((p) => `<tr><td><a href="/sales/visits?${qs(Object.assign({ exec: p.name }, perQ))}">${esc(p.name)}</a></td><td class="n">${p.leads}</td><td class="n">${p.visits}</td><td class="n">${p.conv}${p.visits ? ' <span class="mut">(' + pct(p.conv, p.visits) + ')</span>' : ''}</td><td class="n">${p.conv_value ? inr(p.conv_value) : '–'}</td><td class="n">${p.calls}</td><td class="n${p.due ? ' late' : ''}">${p.due || '–'}</td><td class="n">${p.open}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">Nothing yet.</td></tr>'}
</tbody></table></div><p class="sub" style="margin-top:6px">Leads, visits, converted, value and calls are for the period; Due today and Open leads are as of now.</p></div>
<div><h2>Lead pipeline (all leads)</h2><div class="tw"><table><thead><tr><th>Stage</th><th class="n">Leads</th><th style="width:45%"></th></tr></thead><tbody>
${d.STAGES.map((n) => `<tr><td><a href="/sales/leads?${qs({ stage: n })}">${esc(n)}</a></td><td class="n">${st(n)}</td><td><div style="height:9px;border-radius:5px;background:${n === 'Lost' ? '#d9a09b' : n === 'Booked' ? 'var(--ok)' : 'var(--p)'};width:${st(n) ? Math.max(2, Math.round(100 * st(n) / max)) : 0}%"></div></td></tr>`).join('')}
</tbody></table></div>
<h2>Where the new leads came from</h2><div class="tw"><table><thead><tr><th>Source</th><th class="n">Leads</th><th class="n">Booked</th><th class="n">Lost</th></tr></thead><tbody>
${o.source.map((r) => `<tr><td>${esc(r.source)}</td><td class="n">${r.n}</td><td class="n">${Number(r.booked) || '–'}</td><td class="n">${Number(r.lost) || '–'}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">No new leads in this period.</td></tr>'}
</tbody></table></div></div></div>`;
}

function leadsPage(d) {
  const f = d.f, t = d.today + ' 00:00:00', A = d.assign, n = d.rows.length;
  const hid = (o) => Object.entries(o).filter(([, x]) => x).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(x)}">`).join('');
  const bar = A ? `<div class="box" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0;padding:12px 16px">
<input type="hidden" name="csrf" value="${esc(A.csrf)}">${hid({ from: f.from, to: f.to, team: d.pickTeam && f.scope !== 'all' ? f.scope : '', stage: f.stage, exec: f.exec, source: f.source, q: f.q })}
<label for="to_person" style="font-weight:600">Give leads to</label>
<select class="fin" id="to_person" name="to_person" style="width:auto;min-width:220px"><option value="">Choose a person</option>${A.team.map((p) => `<option value="${esc(p.mobile)}">${esc(p.name)}${p.role === 'Franchisee' ? ' (Franchisee)' : ''}</option>`).join('')}</select>
<button class="pbtn" name="mode" value="ticked" style="font:inherit;font-weight:600">Assign the ticked leads</button>
<button class="pbtn o" name="mode" value="all" style="font:inherit;font-weight:600">Assign all ${n > 500 ? 'first 500 of ' + n : n} shown</button>
<span class="mut" style="font-size:13px">Tick leads in the list, or use the filters above and assign everything shown.</span>
${A.canDelete ? `<button class="pbtn o" formaction="/sales/leads/delete" style="font:inherit;font-weight:600;margin-left:auto;color:var(--bad);border-color:#f3c3bf">Delete the ticked leads</button>` : ''}</div>` : '';
  return `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center"><h1>Leads</h1><a class="pbtn" href="/sales/leads/new">New lead</a></div><p class="sub">${n} leads${n >= 5000 ? ' (first 5,000)' : ''} · newest change first</p>
${d.note ? `<div class="note">${esc(d.note)}.</div>` : ''}${d.bad ? `<div class="note bad">${esc(d.bad)}</div>` : ''}
<form class="f" method="get" action="/sales/leads"><label>Created from<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label>
${d.pickTeam ? `<label>Team<select name="team"><option value="">Everyone</option><option value="own"${f.scope === 'own' ? ' selected' : ''}>Own team</option><option value="fr"${f.scope === 'fr' ? ' selected' : ''}>Franchisees</option></select></label>` : ''}
<label>Stage${selBox('stage', ['Open'].concat(d.STAGES), f.stage, 'Any')}</label><label>Executive${selBox('exec', ['(not assigned)'].concat(d.ch.execs.filter((x) => x !== '(not assigned)')), f.exec, 'Everyone')}</label><label>Source${selBox('source', d.ch.sources, f.source, 'Any')}</label>
<label>Search<input name="q" value="${esc(f.q)}" placeholder="name, mobile, area"></label><button>Show</button><a class="btn o" href="/sales/leads.csv?${qs(Object.assign({}, f, { scope: '', team: d.pickTeam && f.scope !== 'all' ? f.scope : '' }))}">Download CSV</a></form>
${A ? '<form method="post" action="/sales/leads/assign">' : ''}${bar}
<div class="tw"><table><thead><tr>${A ? '<th><span style="position:absolute;left:-9999px">Tick</span></th>' : ''}<th>Created</th><th>Customer</th><th>Area</th><th>Source</th><th>Stage</th><th>Executive</th><th>Next action</th><th>Notes</th></tr></thead><tbody>
${d.rows.map((r) => `<tr>${A ? `<td><input type="checkbox" name="id" value="${esc(r.lead_id)}" aria-label="Tick ${esc(r.customer)}" style="width:20px;height:20px;accent-color:var(--p)"></td>` : ''}<td style="white-space:nowrap">${esc(dmy(r.created))}</td><td>${esc(r.customer)}<br><span class="mut">${esc(r.mobile)}</span></td><td>${esc(r.area)}${r.monthly_bill ? '<br><span class="mut">Bill ' + esc(r.monthly_bill) + '</span>' : ''}</td>
<td>${esc(r.source)}${r.referred_by ? '<br><span class="mut">' + esc(r.referred_by) + '</span>' : ''}</td><td><span class="tag ${esc(String(r.stage).split(' ')[0])}">${esc(r.stage)}</span>${r.lost_reason ? '<br><span class="mut">' + esc(r.lost_reason) + '</span>' : ''}</td><td>${r.executive ? esc(r.executive) : '<span class="mut">Not assigned</span>'}${r.franchise ? '<br><span class="tag">Franchisee</span>' : ''}</td>
<td>${esc(r.next_action)}${r.next_action_at ? `<br><span class="${d.OPEN.includes(r.stage) && r.next_action_at < t ? 'late' : 'mut'}">${esc(hm(r.next_action_at))}</span>` : ''}</td><td>${esc(String(r.notes || '').slice(0, 160))}</td></tr>`).join('') || `<tr><td colspan="${A ? 9 : 8}" class="mut">No leads match.</td></tr>`}
</tbody></table></div>${A ? '</form>' : ''}`;
}

function assignConfirmPage(d) {
  return `<h1>Give ${d.count} lead${d.count === 1 ? '' : 's'} to ${esc(d.person.name)}?</h1>
<div class="note">Every lead the filters show${d.total > d.count ? ` (the first ${d.count} of ${d.total})` : ''} will be given to <b>${esc(d.person.name)}</b>${d.person.role === 'Franchisee' ? ' (Franchisee)' : ''}. Leads already with someone else move to ${esc(d.person.name)} and leave the other person's app. Each lead's history records the change with your name.</div>
<form method="post" action="/sales/leads/assign"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">${Object.entries(d.fields).filter(([, x]) => x).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(x)}">`).join('')}
<p><button class="pbtn" style="font:inherit;font-weight:600">Yes, give ${d.count} lead${d.count === 1 ? '' : 's'}</button> &nbsp; <a href="${esc(d.backTo)}">Cancel</a></p></form>`;
}

// a founder is about to delete leads: the list, a reason, and a clear yes
function deleteLeadsPage(d) {
  const can = d.rows.filter((r) => !r.visit_no), held = d.rows.filter((r) => r.visit_no);
  const hid = Object.entries(d.keep).filter(([, x]) => x).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(x)}">`).join('');
  return `<h1>Delete ${can.length} lead${can.length === 1 ? '' : 's'}?</h1>
<div class="note bad">${can.length ? `<b>This cannot be undone from the dashboard.</b> ${can.length === 1 ? 'This lead leaves' : 'These leads leave'} the Leads list, the reports and every phone, with ${can.length === 1 ? 'its' : 'their'} call history and notes. A line for each stays in the "Deleted Leads" tab of the sales sheet, with your name and the reason.` : 'None of the ticked leads can be deleted.'}</div>
${can.length ? `<div class="tw"><table><thead><tr><th>Customer</th><th>Mobile</th><th>Area</th><th>Stage</th><th>Executive</th></tr></thead><tbody>
${can.map((r) => `<tr><td>${esc(r.customer)}</td><td>${esc(r.mobile)}</td><td>${esc(r.area)}</td><td>${esc(r.stage || 'New')}</td><td>${esc(r.executive) || '<span class="mut">Not assigned</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}
${held.length ? `<div class="note" style="margin-top:14px"><b>${held.length} will not be deleted</b> because ${held.length === 1 ? 'it has' : 'they have'} a site visit or quotation: ${held.map((r) => esc(r.customer) + ' (' + esc(r.visit_no) + ')').join(', ')}. Mark ${held.length === 1 ? 'it' : 'them'} Lost in the app instead.</div>` : ''}
${can.length ? `<form method="post" action="/sales/leads/delete" style="margin-top:16px"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="confirm" value="yes">${hid}${can.map((r) => `<input type="hidden" name="id" value="${esc(r.lead_id)}">`).join('')}
<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:end"><label>Reason<select name="reason" style="display:block;margin-top:4px;min-width:260px">${d.REASONS.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>
<label>Note (optional)<input name="why" maxlength="80" style="display:block;margin-top:4px;min-width:260px"></label></div>
<p style="margin-top:16px"><button class="pbtn" style="font:inherit;font-weight:600;background:var(--bad);border-color:var(--bad)">Yes, delete ${can.length} lead${can.length === 1 ? '' : 's'}</button> &nbsp; <a href="${esc(d.backTo)}">Cancel</a></p></form>` : `<p><a href="${esc(d.backTo)}">Back to leads</a></p>`}`;
}

function visitsPage(d) {
  const f = d.f, total = d.rows.reduce((a, r) => a + Number(r.final_price || 0), 0);
  return `<h1>Site visits and quotations</h1><p class="sub">${d.rows.length} entries · ${inr(total)} quoted${f.status === 'Due' ? ' · follow-up due today or earlier, oldest first' : ''}</p>
<form class="f" method="get" action="/sales/visits"><label>Visit from<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label>
${d.pickTeam ? `<label>Team<select name="team"><option value="">Everyone</option><option value="own"${f.scope === 'own' ? ' selected' : ''}>Own team</option><option value="fr"${f.scope === 'fr' ? ' selected' : ''}>Franchisees</option></select></label>` : ''}
<label>Kind<select name="kind"><option value="">All</option><option value="visit"${f.kind === 'visit' ? ' selected' : ''}>Site visits</option><option value="quote"${f.kind === 'quote' ? ' selected' : ''}>Price-list quotations</option></select></label>
<label>Status${selBox('status', ['Open', 'Converted', 'Lost', 'Due'], f.status, 'Any')}</label><label>Executive${selBox('exec', d.ch.execs, f.exec, 'Everyone')}</label>
<label>Search<input name="q" value="${esc(f.q)}" placeholder="name, mobile, place"></label><button>Show</button><a class="btn o" href="/sales/visits.csv?${qs(Object.assign({}, f, { scope: '', team: d.pickTeam && f.scope !== 'all' ? f.scope : '' }))}">Download CSV</a></form>
${d.removed ? `<div class="note">Visit ${esc(d.removed)} was removed. It is listed in the "Deleted Visits" tab of the visit log sheet.</div>` : ''}
<div class="tw"><table><thead><tr><th>Visit</th><th>Customer</th><th>Place</th><th>System</th><th class="n">Final price</th><th>Status</th><th>Executive</th><th>Next follow-up</th><th>Papers</th>${d.admin ? '<th></th>' : ''}</tr></thead><tbody>
${d.rows.map((r) => `<tr><td style="white-space:nowrap">${esc(dmy(r.visit_date))}<br><span class="mut">${esc(r.visit_no)}</span></td><td>${esc(r.customer)}<br><span class="mut">${esc(r.whatsapp)}</span></td><td>${esc(r.district)}<br><span class="mut">${esc(String(r.address || '').slice(0, 80))}</span></td>
<td>${esc(r.system_name)}<br><span class="mut">${r.kwp === null ? '' : r.kwp + ' kWp · '}${esc(r.system_type)}${r.funding ? ' · ' + esc(r.funding) : ''}</span></td><td class="n">${r.final_price === null ? '' : inr(r.final_price)}${Number(r.discount) ? '<br><span class="mut">disc. ' + inr(r.discount) + '</span>' : ''}</td>
<td><span class="tag ${esc(r.lead_status)}">${esc(r.lead_status)}</span>${r.quick ? '<br><span class="tag">Quote only</span>' : ''}</td><td>${esc(r.executive)}${r.franchise ? '<br><span class="tag">Franchisee</span>' : ''}</td><td>${r.next_followup ? `<span class="${r.lead_status === 'Open' && r.next_followup <= d.today ? 'late' : ''}">${esc(dmy(r.next_followup))}</span>` : ''}${r.followup_note ? '<br><span class="mut">' + esc(String(r.followup_note).slice(0, 100)) + '</span>' : ''}${r.calls ? '<br><span class="mut">' + r.calls + ' call(s)</span>' : ''}</td>
<td>${[r.quote_url ? `<a href="${esc(r.quote_url)}" target="_blank" rel="noopener">Quotation</a>` : r.has_quote ? 'Quotation' : '', r.report_url ? `<a href="${esc(r.report_url)}" target="_blank" rel="noopener">Report</a>` : r.has_report ? 'Report' : ''].filter(Boolean).join(' · ')}</td>${d.admin ? `<td><a href="/sales/visits/delete?${qs({ no: r.visit_no })}" style="color:var(--bad)">Remove</a></td>` : ''}</tr>`).join('') || '<tr><td colspan="10" class="mut">No visits match.</td></tr>'}
</tbody></table></div>`;
}

function deleteVisitPage(d) {
  const r = d.row;
  return `<h1>Remove this visit?</h1><p class="sub">For trial or wrong entries. This cannot be undone from here.</p>
<div class="tw"><table><tbody>
<tr><th>Visit</th><td>${esc(r.visit_no)} · ${esc(dmy(r.visit_date))}</td></tr>
<tr><th>Customer</th><td>${esc(r.customer)} · ${esc(r.whatsapp)}</td></tr>
<tr><th>Place</th><td>${esc(r.district)} · ${esc(String(r.address || '').slice(0, 120))}</td></tr>
<tr><th>System</th><td>${esc(r.system_name)}${r.final_price === null ? '' : ' · ' + inr(r.final_price)}</td></tr>
<tr><th>Status</th><td>${esc(r.lead_status)}</td></tr>
<tr><th>Sales executive</th><td>${esc(r.executive)}</td></tr></tbody></table></div>
<div class="note" style="margin-top:14px"><b>What happens:</b> the visit${d.calls ? ' and its ' + d.calls + ' follow-up call(s)' : ''} are removed from the Sales app, this dashboard and the visit log sheet. A line is kept in the sheet's "Deleted Visits" tab with your name.
If the executive's phone still holds this visit and sends it again, it is ignored. Its quotation and report files are kept. A site already created from it in the Installation app is not removed.</div>
<form method="post" action="/sales/visits/delete" style="display:flex;gap:10px"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="no" value="${esc(r.visit_no)}">
<button style="background:var(--bad);border-color:var(--bad)">Remove permanently</button><a class="btn o" href="/sales/visits">Cancel</a></form>`;
}

// "Rupees Twelve Thousand Five Hundred Only" (Indian counting: thousand, lakh, crore)
function rupeesInWords(amount) {
  const one = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const ten = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => (n < 20 ? one[n] : ten[Math.floor(n / 10)] + (n % 10 ? ' ' + one[n % 10] : ''));
  const three = (n) => [Math.floor(n / 100) ? one[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');
  let n = Math.round(Number(amount) || 0); if (n <= 0) return 'Rupees Zero Only';
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000; const lakh = Math.floor(n / 100000); n %= 100000; const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(three(crore) + ' Crore'); if (lakh) parts.push(two(lakh) + ' Lakh'); if (thousand) parts.push(two(thousand) + ' Thousand'); if (n) parts.push(three(n));
  return 'Rupees ' + parts.join(' ') + ' Only';
}

function receiptsPage(d) {
  const f = d.f, total = d.rows.reduce((a, r) => a + Number(r.amount || 0), 0);
  return `<h1>Cash receipts</h1><p class="sub">${d.rows.length} receipts · ${inr(total)} · made in the Sales app by franchisees, managers and the backend team · only founders see this page</p>
${d.removed ? `<div class="note">Receipt ${esc(d.removed)} was deleted. It is listed in the "Deleted Receipts" tab of the visit log sheet.</div>` : ''}
<form class="f" method="get" action="/sales/receipts"><label>From<input type="date" name="from" value="${esc(f.from)}"></label><label>To<input type="date" name="to" value="${esc(f.to)}"></label>
<label>Received by${selBox('by', d.people, f.by, 'Everyone')}</label><label>Search<input name="q" value="${esc(f.q)}" placeholder="customer, mobile, receipt no."></label><button>Show</button>
<a class="btn o" href="/sales/receipts.csv?${qs(f)}">Download CSV</a></form>
<div class="tw"><table><thead><tr><th>Date</th><th>Receipt no.</th><th>Customer</th><th class="n">Amount</th><th>Towards</th><th>Received by</th><th>Remarks</th><th></th></tr></thead><tbody>
${d.rows.map((r) => `<tr><td style="white-space:nowrap">${esc(hm(r.at))}</td><td><a href="/sales/receipts/view?${qs({ no: r.receipt_no })}" target="_blank" rel="noopener">${esc(r.receipt_no)}</a></td><td>${esc(r.customer)}<br><span class="mut">${esc(r.mobile)}</span></td>
<td class="n"><b>${inr(r.amount)}</b></td><td>${esc(r.towards)}${r.visit_no ? '<br><span class="mut">' + esc(r.visit_no) + '</span>' : ''}</td><td>${esc(r.received_by)}<br><span class="mut">${esc(r.receiver_role)}</span></td><td>${esc(String(r.remarks || '').slice(0, 120))}</td>
<td>${d.canDelete ? `<a href="/sales/receipts/delete?${qs({ no: r.receipt_no })}" style="color:var(--bad)">Delete</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">No receipts match.</td></tr>'}
</tbody></table></div>`;
}

function deleteReceiptPage(d) {
  const r = d.row;
  return `<h1>Delete this receipt?</h1><p class="sub">This cannot be undone from here.</p>
<div class="tw"><table><tbody>
<tr><th>Receipt</th><td>${esc(r.receipt_no)} · ${esc(hm(r.at))}</td></tr>
<tr><th>Customer</th><td>${esc(r.customer)} · ${esc(r.mobile)}</td></tr>
<tr><th>Amount</th><td><b>${inr(r.amount)}</b> in cash · ${esc(rupeesInWords(r.amount))}</td></tr>
<tr><th>Towards</th><td>${esc(r.towards)}${r.visit_no ? ' · ' + esc(r.visit_no) : ''}</td></tr>
<tr><th>Received by</th><td>${esc(r.received_by)} (${esc(r.receiver_role)})</td></tr></tbody></table></div>
<div class="note" style="margin-top:14px"><b>What happens:</b> the receipt disappears from this page, from the founders' list in the app and from the list of the person who made it. A line is kept in the sheet's "Deleted Receipts" tab with your name.
The PDF already given to the customer is not recalled: if cash was taken, settle that with the person who received it.</div>
<form method="post" action="/sales/receipts/delete" style="display:flex;gap:10px"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="no" value="${esc(r.receipt_no)}">
<button style="background:var(--bad);border-color:var(--bad)">Delete permanently</button><a class="btn o" href="/sales/receipts">Cancel</a></form>`;
}

/** A receipt on one page, for printing from the browser (Ctrl+P). */
function receiptPrintPage(r, co) {
  return `${head('Receipt ' + r.receipt_no)}<body style="background:#fff"><main style="max-width:720px;border:1px solid var(--line);border-radius:10px;margin:24px auto;padding:28px 32px">
<div style="display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:3px solid #f7a21b;padding-bottom:14px">
<div><b style="font-size:17px">${esc(co.name)}</b><br><span class="mut" style="font-size:12.5px">${esc(co.address)}<br>${esc(co.contact)}<br>GSTIN: ${esc(co.gstin)}</span></div>
<div style="background:#0e6b3a;color:#fff;border-radius:8px;padding:10px 16px;text-align:center;white-space:nowrap"><b>CASH RECEIPT</b><br><span style="font-size:12.5px">No: ${esc(r.receipt_no)}<br>${esc(hm(r.at))}</span></div></div>
<p class="mut" style="margin:18px 0 2px;font-size:12px;font-weight:600">RECEIVED WITH THANKS FROM</p><p style="margin:0;font-size:17px"><b>${esc(r.customer)}</b></p><p style="margin:2px 0 0">${esc([r.mobile ? 'Mobile: ' + r.mobile : '', r.address].filter(Boolean).join(' · '))}</p>
<div style="background:#e8f3ec;border-radius:8px;padding:14px 16px;margin:16px 0;display:flex;justify-content:space-between;gap:16px;align-items:center"><div><span class="mut" style="font-size:12px;font-weight:600">AMOUNT RECEIVED IN CASH</span><br><b style="font-size:26px">${inr(r.amount)}</b></div><b style="max-width:55%">${esc(rupeesInWords(r.amount))}</b></div>
<table style="font-size:14px"><tbody><tr><th style="background:none;width:200px">Received towards</th><td>${esc(r.towards || '-')}</td></tr><tr><th style="background:none">Quotation / visit no.</th><td>${esc(r.visit_no || '-')}</td></tr>
<tr><th style="background:none">Payment mode</th><td>Cash</td></tr><tr><th style="background:none">Received by</th><td>${esc(r.received_by)} (${esc(r.receiver_role)}) ${esc(r.receiver_mobile)}</td></tr>${r.remarks ? `<tr><th style="background:none">Remarks</th><td>${esc(r.remarks)}</td></tr>` : ''}</tbody></table>
<div style="display:flex;justify-content:space-between;margin-top:70px;font-size:13px"><div style="border-top:1px solid #333;padding-top:6px;width:40%">Customer's signature</div><div style="border-top:1px solid #333;padding-top:6px;width:40%">For ${esc(co.name)}<br>Received by: ${esc(r.received_by)}</div></div>
<p class="mut" style="font-size:12px;margin-top:22px">Office copy printed from the AVIP Solar ERP. The customer's copy is the PDF made in the Sales app.</p></main></body></html>`;
}
const receiptsCsv = (rows) => csvOf([['receipt_no', 'Receipt No'], ['at', 'Date'], ['customer', 'Customer'], ['mobile', 'Mobile'], ['address', 'Address'], ['amount', 'Amount'], ['towards', 'Towards'], ['visit_no', 'Visit No'],
  ['remarks', 'Remarks'], ['received_by', 'Received By'], ['receiver_mobile', 'Receiver Mobile'], ['receiver_role', 'Receiver Role']], rows);

const csvCell = (v) => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(t) && isNaN(Number(t))) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const csvOf = (cols, rows) => '﻿' + [cols.map((c) => c[1]).join(',')].concat(rows.map((r) => cols.map(([k]) => csvCell(r[k])).join(','))).join('\r\n') + '\r\n';
const leadsCsv = (rows) => csvOf([['lead_id', 'Lead ID'], ['created', 'Created'], ['customer', 'Customer'], ['mobile', 'Mobile'], ['area', 'Area'], ['monthly_bill', 'Monthly Bill'], ['source', 'Source'], ['referred_by', 'Referred By'], ['type', 'Type'],
  ['finance', 'Finance'], ['stage', 'Stage'], ['lost_reason', 'Lost Reason'], ['executive', 'Executive'], ['next_action', 'Next Action'], ['next_action_at', 'Next Action At'], ['visit_at', 'Visit At'], ['visit_no', 'Visit No'], ['updated', 'Updated'], ['notes', 'Notes']], rows);
const visitsCsv = (rows) => csvOf([['visit_no', 'Visit No'], ['visit_date', 'Visit Date'], ['executive', 'Sales Executive'], ['customer', 'Customer'], ['whatsapp', 'WhatsApp'], ['address', 'Address'], ['district', 'District'], ['funding', 'Funding'],
  ['system_type', 'System Type'], ['system_name', 'System'], ['kwp', 'kWp'], ['list_price', 'List Price'], ['discount', 'Discount'], ['final_price', 'Final Price'], ['lead_status', 'Lead Status'], ['next_followup', 'Next Follow-up'],
  ['followup_note', 'Follow-up Note'], ['calls', 'Calls'], ['last_call', 'Last Call'], ['site_notes', 'Site Notes']], rows);

function csv(rows) {
  const cols = [['claim_id', 'Claim ID'], ['date', 'Date'], ['member', 'Team Member'], ['emp_id', 'Employee ID'], ['team', 'Team'], ['category', 'Category'], ['description', 'Purpose'], ['site', 'Customer / Site'], ['district', 'District'],
    ['km', 'KM'], ['gps_km', 'GPS KM'], ['bike', 'Bike'], ['amount', 'Amount'], ['pay_mode', 'Payment Mode'], ['paid_by', 'Paid From'], ['status', 'Status'], ['approved_by', 'Approved By'], ['approved_on', 'Approved On'],
    ['reimbursed_on', 'Reimbursed On'], ['reimbursed_via', 'Reimbursed Via'], ['pay_ref', 'Payment Reference'], ['remarks', 'Remarks'], ['has_bill', 'Bill Photo']];
  const cell = (v) => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(t) && isNaN(Number(t))) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return '﻿' + [cols.map((c) => c[1]).join(',')].concat(rows.map((r) => cols.map(([k]) => cell(k === 'has_bill' ? (r[k] ? 'Yes' : 'No') : r[k])).join(','))).join('\r\n') + '\r\n';
}


// ---- founders: people, their apps and their phones
const PERM_NAMES = { location: 'Location', locationAlways: 'Location all the time', camera: 'Camera', mic: 'Microphone', notifications: 'Notifications', battery: 'Runs in background', updates: 'Can install updates' };
// The four sections of the one AVIP Solar app, in the app's own colours
const SEC_STYLE = { sales: ['#e6f4ea', '#14602b', '#1b7f4c'], expense: ['#efe9f9', '#4a2a85', '#6b4aa8'], installation: ['#e3eefc', '#0d4a9a', '#1565c0'], circle: ['#fdeede', '#8a3a08', '#a8470a'] };
const secChip = (app, label, text) => { const c = SEC_STYLE[app] || ['#f0eef4', '#6b6478', '#6b6478'];
  return `<span class="usec" style="background:${c[0]};color:${c[1]}"><i style="background:${c[2]}">${esc(label)}</i>${esc(text)}</span>`; };
const USERS_CSS = `<style>.upage{max-width:1060px}.upage .note{max-width:none}.urow2{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px;align-items:stretch;margin-bottom:18px}.ucols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:stretch;margin-bottom:18px}.upage .ub{background:#fff;border-radius:14px;padding:6px 22px 22px;margin:0;max-width:none;min-width:0}.urow2>.box{max-width:none!important;margin:0}.ufg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 16px}.ufg input,.ufg select,.ub .ufull input{width:100%;min-width:0!important;box-sizing:border-box}.ufull{max-width:320px}@media(max-width:900px){.urow2,.ucols{grid-template-columns:minmax(0,1fr)}}@media(max-width:560px){.ufg{grid-template-columns:minmax(0,1fr)}}
.usec{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 4px;border-radius:999px;font-size:13px;font-weight:600;margin:2px 4px 2px 0;white-space:nowrap}.usec i{font-style:normal;color:#fff;border-radius:999px;padding:1px 8px;font-size:11.5px}
.utiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:18px 0 4px}.utile{display:block;background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;text-decoration:none;color:var(--ink)}.utile b{font-size:26px;display:block;line-height:1.1}.utile span{font-size:13px;color:var(--mut)}
.utile.on{border-color:var(--p);box-shadow:0 0 0 2px var(--pl)}.utile .bar{height:6px;border-radius:9px;background:#eee;margin-top:10px;overflow:hidden}.utile .bar u{display:block;height:100%;background:#1b7f4c}
.usmall{font-size:12.5px;color:var(--mut);display:block;margin-top:2px}.udbox{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:22px}.udbox h4{margin:0 0 8px;font-size:14px}.udbox .kv{font-size:13.5px;color:#4a4458;line-height:1.7}
.utip{background:#fff8e6;border:1px solid #f0dca8;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:8px;color:#6a4a00}</style>`;
// what to tell the person when a permission is off
const PERM_FIX = { location: 'Settings → Apps → AVIP Solar → Permissions → Location → "Allow only while using the app"', locationAlways: 'Settings → Apps → AVIP Solar → Permissions → Location → "Allow all the time" (Sales uses it for the day\'s route)',
  camera: 'Settings → Apps → AVIP Solar → Permissions → Camera → Allow', mic: 'Settings → Apps → AVIP Solar → Permissions → Microphone → Allow', notifications: 'Settings → Apps → AVIP Solar → Notifications → switch on',
  battery: 'Settings → Apps → AVIP Solar → Battery → "Unrestricted" (so the app keeps working in the background)', updates: 'Settings → Apps → AVIP Solar → "Install unknown apps" → Allow (so the app can update itself)' };
function usersPage(d) {
  const chip = (t, fg, bg) => `<span class="chip" style="color:${fg};background:${bg}">${t}</span>`;
  const OK = ['#14602B', '#E6F4EA'], WARN = ['#8A4F00', '#FFF3DC'], BAD = ['#A12626', '#FDECEC'], GREY = ['#6b6478', '#f0eef4'];
  const perm = (ok, t) => chip((ok ? '✓ ' : '✗ ') + t, ...(ok ? OK : BAD));
  const when = (x) => (x ? esc(dmy(x)) + ' ' + esc(String(x).slice(11, 16)) : '');
  const sections = d.sections || d.apps;
  const q = String(d.q || '').toLowerCase().trim(), f = d.f || '', t = d.t || '', sec = sections.some(([a]) => a === d.sec) ? d.sec : '';
  const teamOf = (p) => String(p.team || (Object.values(p.apps || {}).find((x) => x && x.team) || {}).team || '').trim();
  const teams = d.teams || [], noTeam = d.people.filter((p) => !teamOf(p)).length;
  const inTeam = d.people.filter((p) => (t === '-' ? !teamOf(p) : t ? teamOf(p).toLowerCase() === t.toLowerCase() : true))
    .map((p) => ({ p, st: d.status(p) })).filter(({ st }) => !sec || st.sections.some(([a]) => a === sec));
  const TESTS = { attention: ({ st }) => st.attention, noaccess: ({ st }) => !st.apps, disabled: ({ p }) => p.active === false, latest: ({ st }) => st.active && st.app === 'latest',
    pending: ({ st }) => st.active && st.app === 'pending', permoff: ({ st }) => st.active && st.off, notopened: ({ st }) => st.active && (st.app === 'notone' || st.app === 'none') };
  const count = { all: inTeam.length }; for (const k of Object.keys(TESTS)) count[k] = inTeam.filter(TESTS[k]).length;
  const expected = inTeam.filter(({ st }) => st.active && st.apps).length;
  const shown = inTeam.filter((x) => (TESTS[f] ? TESTS[f](x) : true) && (!q || String(x.p.name).toLowerCase().includes(q) || String(x.p.mobile).includes(q)));
  // sorting: click a column heading; click it again for the opposite order
  const SORTS = { person: 'Person', team: 'Team', sections: 'Sections in the app', app: 'App', phone: 'Phone', seen: 'Last opened' };
  const sk = SORTS[d.s] ? d.s : 'person', desc = d.o === 'desc';
  const sortVal = { person: ({ p }) => String(p.name || ''), team: ({ p }) => teamOf(p), sections: ({ st }) => (st.active ? st.sections.map(([, l]) => l).join(' ') : ''),
    app: ({ st }) => (!st.active ? '' : { pending: '1', notone: '2', none: '3', latest: '4' }[st.app] || ''), phone: ({ st }) => (!st.active || !st.phone ? '' : st.off ? '1' : '2'), seen: ({ st }) => String(st.seen || '') }[sk];
  shown.sort((a, b) => { const x = sortVal(a), y = sortVal(b);
    if (!x !== !y) return x ? -1 : 1; // blanks ("No access", "No team", "Never") stay at the bottom either way
    return (desc ? -1 : 1) * x.localeCompare(y, 'en', { sensitivity: 'base', numeric: true }) || String(a.p.name || '').localeCompare(String(b.p.name || '')); });
  const sq = sk === 'person' && !desc ? {} : { s: sk, o: desc ? 'desc' : '' };
  const th = (k) => `<div><a href="/users?${qs({ f, q: d.q, t: d.t, sec, s: k, o: sk === k && !desc ? 'desc' : '' })}" title="Sort by ${SORTS[k]}" style="color:${sk === k ? 'var(--p)' : 'inherit'};text-decoration:none;white-space:nowrap">${SORTS[k]} ${sk === k ? (desc ? '▼' : '▲') : '<span style="opacity:.35">↕</span>'}</a></div>`;
  const href = (k) => `/users?${qs(Object.assign({ f: k, q: d.q, t: d.t, sec }, sq))}`;
  const fl = (k, label, c) => `<a href="${href(k)}" style="display:inline-flex;align-items:center;min-height:42px;padding:0 16px;border-radius:999px;text-decoration:none;font-size:14px;border:1px solid ${f === k ? 'var(--p)' : 'var(--line)'};background:${f === k ? 'var(--p)' : '#fff'};color:${f === k ? '#fff' : 'var(--ink)'};font-weight:${f === k ? 600 : 500}">${label} ${c}</a>`;
  const tile = (k, n, label, color, extra) => `<a class="utile${f === k ? ' on' : ''}" href="${href(f === k ? '' : k)}"><b${color ? ` style="color:${color}"` : ''}>${n}</b><span>${label}</span>${extra || ''}</a>`;
  const rows = shown.map(({ p, st }) => {
    const off = p.active === false, ph = st.phone;
    const secs = off ? '<span class="mut">Blocked from the app</span>' : st.sections.map(([a, l]) => secChip(a, l, p.apps[a].role)).join('') || '<span class="mut">No access</span>';
    const app = off || !st.app ? '<span class="mut">—</span>'
      : st.app === 'latest' ? `${chip('Latest', ...OK)}<span class="usmall">${esc(ph.version || '')}</span>`
        : st.app === 'pending' ? `${chip('Update pending', ...WARN)}<span class="usmall">has ${esc(ph.version || '—')}</span>`
          : st.app === 'notone' ? `${chip('Not on the one app yet', ...GREY)}<span class="usmall">last used the old ${esc(st.legacy.label)} app</span>`
            : chip('Not opened yet', ...GREY);
    const names = st.offs.map((k) => PERM_NAMES[k]);
    const phone = off || !ph ? '<span class="mut">—</span>' : st.off ? `${chip(names.length === 1 ? '1 permission off' : names.length + ' permissions off', ...BAD)}<span class="usmall">${esc(names.join(', '))}</span>` : chip('All fine', ...OK);
    const keys = Object.keys(PERM_NAMES).filter((k) => typeof st.perms[k] === 'boolean');
    const detail = ph ? `<div><h4>Phone</h4><div class="kv">${esc(ph.model || 'Phone')}${ph.android ? ' · Android ' + esc(ph.android) : ''}<br>AVIP Solar ${esc(ph.version || '—')} ${st.app === 'pending' ? `<b style="color:#8A4F00">(latest is ${esc(d.oneLatest)})</b>` : '<b style="color:#14602B">(latest)</b>'}<br>Last opened ${when(ph.seen)}</div>
${st.app === 'pending' ? '<div class="utip">The app updates by itself the next time it is opened with internet on.</div>' : ''}</div>
<div><h4>Permissions needed for ${esc(String(p.name || 'this person').split(' ')[0])}'s sections</h4>${keys.map((k) => perm(st.perms[k], PERM_NAMES[k])).join('') || '<span class="mut" style="font-size:13.5px">These sections need no phone permissions.</span>'}
${st.offs.map((k) => `<div class="utip"><b>${PERM_NAMES[k]}:</b> ask ${esc(String(p.name || 'the person').split(' ')[0])} to open ${esc(PERM_FIX[k])}.</div>`).join('')}</div>
<div><h4>Sections last used</h4><div class="kv">${sections.filter(([a]) => st.last[a]).map(([a, l]) => `${l} · ${when(st.last[a])}`).join('<br>') || '—'}</div></div>`
      : st.legacy ? `<div><h4>Phone</h4><div class="kv">Nothing has come from the one AVIP Solar app yet.<br>Last report: the old ${esc(st.legacy.label)} app, version ${esc(st.legacy.version || '—')}, ${when(st.legacy.seen)}.</div>
<div class="utip">Ask them to install AVIP Solar from erp.avipsolar.in/app/avip-solar.apk and log in. A phone that has the one app shows here after it takes the next update.</div></div>`
        : `<div class="mut">${st.apps ? 'Has not opened the app yet.' : 'No access to any section.'}</div>`;
    return `<details class="urow"><summary><div><b>${esc(p.name || '—')}</b>${off ? ' ' + chip('Disabled', ...BAD) : ''}<br><span class="mut" style="font-size:13px">${esc(p.mobile)}${p.designation ? ' · ' + esc(p.designation) : ''}</span></div>
<div>${teamOf(p) ? `<a href="/users?${qs({ t: teamOf(p) })}" style="color:var(--ink)">${esc(teamOf(p))}</a>` : '<span class="mut">No team</span>'}</div><div>${secs}</div><div>${app}</div><div>${phone}</div><div class="mut" style="font-size:13.5px">${st.seen ? when(st.seen) : 'Never'}</div>
<div>${d.editable && p.id ? `<a href="/users/edit?id=${encodeURIComponent(p.id)}" style="font-weight:600">Change</a>` : ''}</div></summary>
<div style="padding:4px 16px 16px"><div class="udbox">${detail}</div>
${d.editable && d.moved && p.id ? `<form method="post" action="/users/team" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 4px 0"><input type="hidden" name="csrf" value="${esc(d.csrf)}"><input type="hidden" name="id" value="${esc(p.id)}"><input type="hidden" name="back_t" value="${esc(t)}">
<label for="tm_${esc(p.id)}" style="font-weight:600">Team</label><select id="tm_${esc(p.id)}" name="team" style="min-width:200px"><option value="">No team</option>${teams.map((x) => `<option${x.toLowerCase() === teamOf(p).toLowerCase() ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
<button>Save team</button><span class="mut" style="font-size:13px">A new team name is added under Change.</span></form>` : ''}</div></details>`;
  }).join('');
  return `${USERS_CSS}<div style="display:flex;flex-wrap:wrap;gap:12px 20px;justify-content:space-between;align-items:center"><div><h1 style="font-size:26px;margin:0">Users</h1><div class="mut">${t ? esc(t === '-' ? 'No team' : t) + ' · ' : ''}${count.all} ${count.all === 1 ? 'person' : 'people'} · AVIP Solar app${d.oneLatest ? ', latest version ' + esc(d.oneLatest) : ''}${t ? ' · <a href="/users">Show all teams</a>' : ''}</div></div>
${d.editable && d.moved ? '<a class="pbtn" href="/users/new">Add a person</a>' : ''}</div>
${d.saved ? `<div class="note" style="margin-top:14px">${esc(d.saved)}.</div>` : ''}
${d.dirError ? `<div class="note bad" style="margin-top:14px"><b>Roles cannot be changed here right now.</b> ${esc(d.dirError)} Showing only active people.</div>` : ''}
${d.errors.length ? `<div class="note bad" style="margin-top:14px">Could not read the people list for ${esc(d.errors.join('; '))}. Refresh in a minute.</div>` : ''}
<div class="utiles">${tile('latest', `${count.latest} <span style="font-size:14px">of ${expected}</span>`, 'on the latest app version', '', `<div class="bar"><u style="width:${expected ? Math.round(count.latest * 100 / expected) : 0}%"></u></div>`)}
${tile('pending', count.pending, 'update pending', count.pending ? '#8A4F00' : '')}${tile('permoff', count.permoff, 'a needed permission is off', count.permoff ? '#A12626' : '')}${tile('notopened', count.notopened, 'have not opened the one app yet', '')}${tile('disabled', count.disabled, 'disabled', '')}</div>
<form method="get" action="/users" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0 14px"><input type="hidden" name="f" value="${esc(f)}">${sq.s ? `<input type="hidden" name="s" value="${esc(sq.s)}"><input type="hidden" name="o" value="${esc(sq.o)}">` : ''}
<label for="u_q" style="position:absolute;left:-9999px">Search people</label><input class="fin" id="u_q" name="q" type="search" value="${esc(d.q || '')}" placeholder="Search name or mobile" style="flex:1;min-width:200px;max-width:300px">
<label for="u_t" style="position:absolute;left:-9999px">Team</label><select class="fin" id="u_t" name="t" style="width:auto;min-width:160px"><option value="">All teams (${d.people.length})</option>${teams.map((x) => `<option value="${esc(x)}"${x.toLowerCase() === t.toLowerCase() ? ' selected' : ''}>${esc(x)} (${d.people.filter((p) => teamOf(p).toLowerCase() === x.toLowerCase()).length})</option>`).join('')}${noTeam ? `<option value="-"${t === '-' ? ' selected' : ''}>No team (${noTeam})</option>` : ''}</select>
<label for="u_s" style="position:absolute;left:-9999px">Section</label><select class="fin" id="u_s" name="sec" style="width:auto;min-width:150px"><option value="">All sections</option>${sections.map(([a, l]) => `<option value="${a}"${a === sec ? ' selected' : ''}>${l}</option>`).join('')}</select>
<button class="pbtn o" style="font:inherit;font-weight:600">Show</button>
${fl('', 'All', count.all)}${fl('attention', 'Needs attention', count.attention)}${fl('noaccess', 'No access', count.noaccess)}</form>
<div style="background:#fff;border:1px solid var(--line);border-radius:14px;overflow-x:auto"><div style="min-width:1080px">
<div class="uhead">${Object.keys(SORTS).map(th).join('')}<div></div></div>
${rows || '<div class="mut" style="padding:16px;border-top:1px solid var(--line)">Nobody matches.</div>'}</div></div>
${d.editable && d.moved && t && t !== '-' && count.all && teams.length > 1 ? `<form method="post" action="/users/team-move" class="box" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0"><input type="hidden" name="csrf" value="${esc(d.csrf)}"><input type="hidden" name="from" value="${esc(t)}">
<label for="tm_all" style="font-weight:600">Merge this team: move all ${inTeam.length} of ${esc(t)} to</label><select id="tm_all" name="to" style="min-width:200px"><option value="">Choose a team</option>${teams.filter((x) => x.toLowerCase() !== t.toLowerCase()).map((x) => `<option>${esc(x)}</option>`).join('')}</select>
<button class="pbtn o" style="font:inherit;font-weight:600">Move everyone</button><span class="mut" style="font-size:13px">The team ${esc(t)} then no longer exists. Section roles are not changed.</span></form>` : ''}
<p class="sub">Click a line for the phone details; click a column heading to sort. "Update pending" means the phone has not yet taken the version last published; it updates by itself the next time the app is opened. Permissions are judged only for the sections a person has. ${d.moved ? 'People, roles and PINs are kept on this server; the Team Directory sheet is only a copy.' : ''}</p>`;
}


// ---- home
function homePage(d) {
  const hour = Number(new Date(Date.now() + 5.5 * 3600000).getUTCHours());
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const day = new Date(Date.now() + 5.5 * 3600000).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const box = (b) => `<div class="box" style="display:flex;flex-direction:column;gap:12px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><b style="font-size:17px">${esc(b.title)}</b><span class="mut" style="font-size:13px">${esc(b.period)}</span></div>
<div style="display:grid;grid-template-columns:repeat(${b.stats.length},minmax(0,1fr));gap:12px">${b.stats.map(([a, t]) => `<div><div style="font-size:22px;font-weight:700">${esc(a)}</div><div class="mut" style="font-size:13px">${esc(t)}</div></div>`).join('')}</div>
<div style="display:flex;flex-wrap:wrap;gap:4px 20px;border-top:1px solid var(--line);padding-top:10px">${b.links.map(([h, t]) => `<a href="${h}" style="font-weight:600;padding:6px 0">${esc(t)}</a>`).join('')}</div></div>`;
  return `<div style="display:flex;flex-wrap:wrap;gap:12px 20px;justify-content:space-between;align-items:center;margin-bottom:20px">
<div><h1 style="font-size:26px;margin:0">${hello}, ${esc(String(d.user.name).split(' ')[0])}</h1><div class="mut">${esc(day)}</div></div>
<div style="display:flex;flex-wrap:wrap;gap:10px">${d.quick.map(([h, t], i) => `<a class="pbtn${i ? ' o' : ''}" href="${h}">${esc(t)}</a>`).join('')}</div></div>
<div class="box" style="margin-bottom:20px"><b style="font-size:17px;display:block;padding-bottom:10px">Needs you today</b>
${d.needs.length ? d.needs.map((x) => `<div class="need"><b>${x.n}</b><div><div style="font-weight:600">${esc(x.what)}</div><div class="mut" style="font-size:13px">${esc(x.sub)}</div></div><a class="pbtn o" href="${esc(x.href)}">${esc(x.act)}</a></div>`).join('') : '<div class="need mut">Nothing is waiting for you.</div>'}</div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px">${d.boxes.map(box).join('')}</div>`;
}

// ---- new lead
function leadFormPage(d) {
  const f = d.f || {};
  const opts = (name, list, sel) => list.map((o) => `<label class="opt"><input type="radio" name="${name}" value="${esc(o)}"${o === sel ? ' checked' : ''} style="accent-color:var(--p)">${esc(o)}</label>`).join('');
  const inp = (id, label, name, ph, extra) => `<div><label for="${id}">${label}</label><input class="fin" id="${id}" name="${name}" value="${esc(f[name] || '')}" placeholder="${esc(ph || '')}" ${extra || ''}></div>`;
  return `<p class="sub" style="margin:0"><a href="/sales/leads">Leads</a> › New lead</p><h1 style="font-size:26px">New lead</h1><p class="sub">The lead appears at once in the Sales app of the person it is given to.</p>
${d.saved ? `<div class="note"><b>Saved:</b> ${esc(d.saved)}. You can add the next one.</div>` : ''}${d.error ? `<div class="note bad"><b>Not saved.</b> ${esc(d.error)}</div>` : ''}
${d.dup ? `<div class="note bad"><b>This mobile number is already a lead:</b> ${esc(d.dup.name)} · ${esc(d.dup.stage)} · with ${esc(d.dup.exec)}. Tick the box below the mobile number if you still want to add it.</div>` : ''}
<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
<form method="post" action="/sales/leads/new" class="box" style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:18px" autocomplete="off">
<input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="ref" value="${esc(f.ref || '')}">
<div class="fgrid">${inp('l_name', 'Customer name *', 'name', 'Full name', 'required maxlength="100"')}
<div><label for="l_mob">Mobile *</label><input class="fin" id="l_mob" name="mobile" value="${esc(f.mobile || '')}" placeholder="10-digit mobile" required inputmode="numeric" pattern="[0-9]{10}" maxlength="10">
${d.dup ? `<label style="font-weight:400;margin-top:6px"><input type="checkbox" name="again" value="yes"> Add it even though this number is already a lead</label>` : '<div class="mut" style="font-size:13px;padding-top:4px">Checked against the leads already entered.</div>'}</div></div>
<div class="fgrid">${inp('l_area', 'Area / village *', 'area', 'e.g. Naubatpur', 'required maxlength="120"')}${inp('l_bill', 'Monthly electricity bill (₹)', 'bill', 'e.g. 3000', 'inputmode="numeric" maxlength="8"')}</div>
<fieldset style="border:0;margin:0;padding:0"><legend class="lbl">Lead came from *</legend>${opts('source', d.SOURCES, f.source || '')}</fieldset>
<fieldset style="border:0;margin:0;padding:0"><legend class="lbl">Payment</legend>${opts('finance', d.PAYMENTS, f.finance || 'Unknown')}</fieldset>
<div class="fgrid">${d.team ? `<div><label for="l_exec">Give this lead to</label><select class="fin" id="l_exec" name="exec"><option value="">Not assigned yet</option>${d.team.map((p) => `<option value="${esc(p.mobile)}"${f.exec === p.mobile ? ' selected' : ''}>${esc(p.name)}${p.role === 'Franchisee' ? ' (Franchisee)' : ''}</option>`).join('')}</select></div>` : ''}
<div><label for="l_next">Call the customer on</label><input class="fin" id="l_next" name="next" type="datetime-local" value="${esc(f.next || '')}"></div></div>
<div><label class="lbl" for="l_note">Note</label><textarea class="fin" id="l_note" name="notes" rows="3" maxlength="500" style="padding:10px 12px" placeholder="e.g. roof 1200 sq ft, home in the evening">${esc(f.notes || '')}</textarea></div>
<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><button class="pbtn" name="then" value="list" style="font:inherit;font-weight:600">Save lead</button><button class="pbtn o" name="then" value="more" style="font:inherit;font-weight:600">Save and add another</button><a href="/sales/leads" style="padding:10px 6px">Cancel</a></div>
</form>
${d.today ? `<div class="box" style="flex:1 1 280px;min-width:0"><b style="font-size:17px;display:block;padding-bottom:10px">Leads you added today</b>
${d.today.length ? d.today.map((r) => `<div style="padding:10px 0;border-top:1px solid var(--line)"><div style="font-weight:600">${esc(r.customer)}</div><div class="mut" style="font-size:13px">${esc([r.area, r.source].filter(Boolean).join(' · '))}</div><div class="mut" style="font-size:13px">${r.executive ? 'Given to ' + esc(r.executive) : 'Not assigned yet'}</div></div>`).join('') : '<div class="mut" style="border-top:1px solid var(--line);padding-top:10px">None yet today.</div>'}
<div style="border-top:1px solid var(--line);padding-top:10px;margin-top:6px"><a href="/sales/leads" style="font-weight:600">See all leads</a></div></div>` : ''}</div>
${d.team ? '' : '<p class="sub">A manager or founder gives your leads to the sales team. A lead shows in your own list only when it is assigned to you.</p>'}`;
}
const fld = (id, label, name, value, extra) => `<label for="${id}" style="display:block;font-size:13px;color:var(--mut);margin:14px 0 4px">${label}</label><input id="${id}" name="${name}" value="${esc(value || '')}" style="min-width:260px;font-size:15px;padding:6px" ${extra || ''}>`;
// one line per section of the AVIP Solar app: a role shows the section, "Not shown" hides it
const SEC_LABEL = { sales: 'Sales', expense: 'Expense', installation: 'Installation', circle: 'B2B' };
const roleSel = (d, pick) => ([app]) => `<div style="display:grid;grid-template-columns:minmax(120px,150px) 1fr;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)">
<label for="r_${app}" style="margin:0">${secChip(app, SEC_LABEL[app] || app, 'section')}</label>
<select id="r_${app}" name="${app}" data-sec="${app}" style="width:100%;font-size:15px;padding:8px"><option value=""${pick(app) === '' ? ' selected' : ''}>Not shown</option>${((d.choices || {})[app] || []).map((r) => `<option value="${esc(r)}"${pick(app) === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`;
/** A small phone showing the person's Home in the app: the sections they get. /users/app.js keeps it in step with the form. */
const appPreview = (d, pick, name, sub) => `<div class="box" style="flex:1 1 260px;max-width:340px"><h2 style="margin:0;font-size:17px">Preview</h2><div class="mut" style="font-size:13.5px">Home in the AVIP Solar app after login</div>
<div id="uprev" style="width:230px;margin:12px auto 0;border:8px solid #1f1a2b;border-radius:28px;background:#fff;overflow:hidden">
<div style="padding:14px 14px 6px"><span style="font-size:11.5px;color:var(--mut)">Namaste</span><b id="uprev_name" style="display:block;font-size:15px">${esc(name || 'New person')}</b><span id="uprev_sub" style="font-size:11.5px;color:var(--mut)">${esc(sub || '')}</span></div>
${d.apps.map(([app]) => { const c = SEC_STYLE[app]; return `<div data-prev="${app}" style="margin:8px 12px;border-radius:12px;padding:10px 12px;font-size:12.5px;font-weight:600;background:${c[0]};color:${c[1]}"${pick(app) ? '' : ' hidden'}>${SEC_LABEL[app]}<span data-prev-role="${app}" style="display:block;font-weight:400;font-size:11px;opacity:.85">${esc(pick(app))}</span></div>`; }).join('')}
<div id="uprev_none" class="mut" style="margin:14px 12px;font-size:12.5px"${d.apps.some(([a]) => pick(a)) ? ' hidden' : ''}>No section: the person cannot use the app.</div>
<div style="display:flex;border-top:1px solid var(--line);margin-top:12px"><span style="flex:1;text-align:center;font-size:10.5px;padding:8px 0 10px;color:var(--mut)"><b style="display:block;width:18px;height:18px;border-radius:6px;margin:0 auto 3px;background:#1f1a2b"></b>Home</span>
${d.apps.map(([app]) => `<span data-prev-tab="${app}" style="flex:1;text-align:center;font-size:10.5px;padding:8px 0 10px;color:var(--mut)"${pick(app) ? '' : ' hidden'}><b style="display:block;width:18px;height:18px;border-radius:6px;margin:0 auto 3px;background:${SEC_STYLE[app][2]}"></b>${app === 'installation' ? 'Install' : SEC_LABEL[app]}</span>`).join('')}
<span style="flex:1;text-align:center;font-size:10.5px;padding:8px 0 10px;color:var(--mut)"><b style="display:block;width:18px;height:18px;border-radius:6px;margin:0 auto 3px;background:#cfc7de"></b>More</span></div></div>
<div id="uprev_off" class="note bad" style="margin-top:12px"${d.blocked ? '' : ' hidden'}>Disabled: the app does not open for this person.</div></div><script src="/users/app.js"></script>`;
const cell = (html) => `<div>${html}</div>`;
const BOX = 'background:#fff;border-radius:14px;padding:6px 22px 22px;max-width:520px;margin-bottom:18px';
const BTN = 'font-size:15px;padding:8px 20px';

// Team: one of the teams already in use, or a new name typed below it
const teamFld = (id, cur, teams) => { const c = String(cur || '').trim(), list = (teams || []).slice(); if (c && !list.some((x) => x.toLowerCase() === c.toLowerCase())) list.push(c);
  return `<label for="${id}" style="display:block;font-size:13px;color:var(--mut);margin:14px 0 4px">Team</label><select id="${id}" name="team" style="min-width:260px;font-size:15px;padding:6px"><option value="">No team</option>${list.map((x) => `<option${x.toLowerCase() === c.toLowerCase() ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select><!--cut-->
<label for="${id}_new" style="display:block;font-size:13px;color:var(--mut);margin:10px 0 4px">Or start a new team (type its name)</label><input id="${id}_new" name="team_new" maxlength="40" style="min-width:260px;font-size:15px;padding:6px" placeholder="e.g. Service">`; };

function userEditPage(d) {
  const p = d.person, me = p.id === d.user.id, csrf = `<input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="id" value="${esc(p.id)}">`;
  const active = p.active !== false;
  const teamCells = teamFld('d_team', p.team, d.teams).split('<!--cut-->').map(cell).join('');
  return `${USERS_CSS}<div class="upage"><h1>${esc(p.name)}</h1><p class="sub">${esc(p.mobile)}${p.designation ? ' · ' + esc(p.designation) : ''}${p.team ? ' · ' + esc(p.team) : ''} · Employee ID ${esc(p.id)} · <a href="/users">Back to Users</a></p>
${d.saved ? `<div class="note"><b>Saved.</b> ${esc(d.saved)}.</div>` : ''}${d.error ? `<div class="note bad"><b>Not saved.</b> ${esc(d.error)}</div>` : ''}
<div class="urow2"><form method="post" action="/users/save" class="ub">${csrf}<h2 style="margin:16px 0 0;font-size:17px">What ${esc(String(p.name || 'this person').split(' ')[0])} sees in the AVIP Solar app</h2>
<p class="sub" style="margin:4px 0 8px">Choose a role to show a section. "Not shown" hides it from the app.</p>
${d.apps.map(roleSel(d, (app) => p.roles[app] || '')).join('')}
<div style="display:grid;grid-template-columns:minmax(120px,150px) 1fr;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)"><label for="r_active" style="font-weight:600;margin:0">Status</label>
<select id="r_active" name="active" style="width:100%;font-size:15px;padding:8px"><option value="yes"${active ? ' selected' : ''}>Active</option><option value="no"${active ? '' : ' selected'}>Disabled (blocked from the app)</option></select></div>
<p style="margin:14px 0 0"><button style="${BTN}">Save access</button></p></form>
${appPreview(Object.assign({}, d, { blocked: !active }), (app) => p.roles[app] || '', p.name, p.designation)}</div>
${d.moved ? `<div class="ucols"><form method="post" action="/users/details" class="ub">${csrf}<h2 style="margin:16px 0 0;font-size:17px">Details</h2>
<div class="ufg">${cell(fld('d_name', 'Name', 'name', p.name, 'required maxlength="80"'))}${cell(fld('d_mobile', 'Mobile number (the login)', 'mobile', p.mobile, 'required inputmode="numeric" pattern="[0-9]{10}" maxlength="10"'))}
${cell(fld('d_des', 'Designation', 'designation', p.designation, 'maxlength="60"'))}${teamCells}</div>
<p style="margin:18px 0 0"><button style="${BTN}">Save details</button></p></form>
<form method="post" action="/users/pin" class="ub" autocomplete="off">${csrf}<h2 style="margin:16px 0 0;font-size:17px">Temporary PIN</h2>
<p class="sub" style="margin:6px 0 0">For a forgotten PIN or a locked number. The person is logged out of every app, logs in once with this PIN and must then choose their own. Tell it to them yourself; it is not shown again.</p>
<div class="ufull">${fld('d_pin', 'New temporary PIN (4 digits)', 'pin', '', 'required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off"')}</div>
<p style="margin:18px 0 0"><button style="${BTN}">Give this PIN</button></p></form></div>` : ''}
${d.moved && !me ? `<div class="ub" style="border:1px solid #f1c8c8;margin-bottom:18px"><h2 style="margin:16px 0 0;font-size:17px;color:#A12626">Delete this person</h2>
<p class="sub" style="margin:6px 0 0">For someone who has left the company. ${active ? 'Set the Status above to Disabled and save first; then the delete button appears here.' : 'This removes the person from Users for good.'}</p>
${active ? '' : `<p style="margin:14px 0 0"><a href="/users/delete?id=${encodeURIComponent(p.id)}" style="display:inline-block;${BTN};border:1px solid #A12626;border-radius:10px;color:#A12626;font-weight:600;text-decoration:none">Delete ${esc(String(p.name || '').split(' ')[0] || 'this person')}…</a></p>`}</div>` : ''}
<p class="sub">"Not shown" means the person does not get that section; with no section at all the app does not open for them. Changes count ${d.moved ? 'at once' : 'within about 10 minutes'}. Every change is written, with your name, to the Access Log.${me ? ' You cannot remove your own founder role or disable yourself; another founder does that.' : ''}</p></div>`;
}

/** The last step before a person is deleted: what goes, what stays, and a box to tick. */
function userDeletePage(d) {
  const p = d.person, me = p.id === d.user.id, active = p.active !== false;
  const head = `<h1>Delete ${esc(p.name)}?</h1><p class="sub">${esc(p.mobile)}${p.designation ? ' · ' + esc(p.designation) : ''}${p.team ? ' · ' + esc(p.team) : ''} · Employee ID ${esc(p.id)} · <a href="/users/edit?id=${encodeURIComponent(p.id)}">Back</a></p>`;
  if (me) return `${head}<div class="note bad">You cannot delete yourself. Another founder does that.</div>`;
  if (active) return `${head}<div class="note bad">${esc(p.name)} is still Active. Set the Status to Disabled first; only a disabled person can be deleted.</div>`;
  return `${head}${d.error ? `<div class="note bad"><b>Not deleted.</b> ${esc(d.error)}</div>` : ''}
<form method="post" action="/users/delete" style="${BOX};border:1px solid #f1c8c8;max-width:600px"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="id" value="${esc(p.id)}">
<h2 style="margin:16px 0 0;font-size:17px">This cannot be undone</h2>
<p style="margin:10px 0 4px;font-weight:600">What goes</p><ul style="margin:0;padding-left:20px;line-height:1.7"><li>${esc(p.name)} is removed from Users, with the roles and the PIN.</li><li>The mobile number ${esc(p.mobile)} can no longer log in, and can be given to a new person.</li><li>The phone details kept for this person.</li></ul>
<p style="margin:12px 0 4px;font-weight:600">What stays</p><ul style="margin:0;padding-left:20px;line-height:1.7"><li>Expense claims, site visits, quotations, leads and tax invoices made by ${esc(String(p.name || '').split(' ')[0])}. They keep the name as it was written.</li><li>A line in the Access Log saying who deleted whom and when.</li><li>The Employee ID ${esc(p.id)} is not given to anyone else.</li></ul>
<p class="sub" style="margin:12px 0 0">Leads still assigned to ${esc(String(p.name || '').split(' ')[0])} stay with that name. Give them to someone else under Sales → Leads.</p>
<label style="display:flex;gap:10px;align-items:flex-start;margin:16px 0 0;font-weight:600"><input type="checkbox" name="sure" value="yes" required style="width:20px;height:20px;accent-color:#A12626"> I want to delete ${esc(p.name)} for good.</label>
<p style="margin:18px 0 0;display:flex;gap:14px;align-items:center"><button style="${BTN};background:#A12626;border:1px solid #A12626;color:#fff;border-radius:10px;font-weight:600">Delete for good</button><a href="/users/edit?id=${encodeURIComponent(p.id)}">Cancel</a></p></form>`;
}

function userAddPage(d) {
  const f = d.f || {};
  return `<h1>Add a person</h1><p class="sub"><a href="/users">Back to Users</a></p>
${d.error ? `<div class="note bad"><b>Not added.</b> ${esc(d.error)}</div>` : ''}
${USERS_CSS}<div style="display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;margin-bottom:18px"><form method="post" action="/users/add" style="${BOX};flex:2 1 420px;max-width:600px;margin-bottom:0" autocomplete="off"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}">
${fld('a_name', 'Name', 'name', f.name, 'required maxlength="80"')}${fld('a_mobile', 'Mobile number (the login)', 'mobile', f.mobile, 'required inputmode="numeric" pattern="[0-9]{10}" maxlength="10"')}
${fld('a_des', 'Designation', 'designation', f.designation, 'maxlength="60"')}${teamFld('a_team', f.team_new || f.team, d.teams)}
<h2 style="margin:22px 0 0;font-size:17px">Sections in the AVIP Solar app</h2><p class="sub" style="margin:4px 0 8px">Choose a role to show a section. "Not shown" hides it.</p>
${d.apps.map(roleSel(d, (app) => (typeof f[app] === 'string' ? f[app] : ''))).join('')}
${fld('a_pin', 'Temporary PIN (4 digits)', 'pin', '', 'required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off"')}
<p style="margin:18px 0 0"><button style="${BTN}">Add</button></p></form>
${appPreview(d, (app) => (typeof f[app] === 'string' ? f[app] : ''), f.name, f.designation)}</div>
<p class="sub" style="max-width:560px">The Employee ID is given automatically. The person logs in with the mobile number and the temporary PIN, and chooses their own PIN at the first login.</p>`;
}

// ---- tax invoices
const money2 = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const istDay = (ms) => { const d = new Date(Number(ms || 0) + 5.5 * 3600000); return `${String(d.getUTCDate()).padStart(2, '0')}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}-${d.getUTCFullYear()}`; };
function invoicesPage(d) {
  const live = d.rows.filter((r) => !r.cancelled);
  const rows = d.rows.map((r) => `<tr${r.cancelled ? ' style="color:#888"' : ''}><td style="white-space:nowrap"><a href="/sales/invoices/view?no=${encodeURIComponent(r.number)}" target="_blank" rel="noopener"><b>${esc(r.number)}</b></a>${r.cancelled ? '<br><span style="color:#A12626;font-size:12px;font-weight:600">CANCELLED' + (r.cancelledBy ? ' by ' + esc(r.cancelledBy) : '') + '</span>' : ''}</td>
<td style="white-space:nowrap">${esc(istDay(r.date))}</td><td><b>${esc(r.name)}</b><br><span class="mut">${esc(r.address)}</span></td><td>${esc(r.system)}</td><td class="num">${money2(r.goods + r.service)}</td><td class="num">${money2(r.goodsGst + r.serviceGst)}</td><td class="num"><b>${inr(r.total)}</b></td>
<td>${esc(r.by)}<br><span class="mut">${esc(r.byRole)}</span>${r.editedBy ? `<br><span class="mut" style="font-size:12px">edited by ${esc(r.editedBy)}${r.editedOn ? ', ' + esc(istDay(r.editedOn)) : ''}</span>` : ''}</td><td style="white-space:nowrap"><a href="/sales/invoices/view?no=${encodeURIComponent(r.number)}" target="_blank" rel="noopener">Print</a> · <a href="/sales/invoices/pdf?no=${encodeURIComponent(r.number)}">PDF</a>${!r.cancelled ? ` · <a href="/sales/invoices/warranty/pack?no=${encodeURIComponent(r.number)}">Warranty</a>` : ''}${d.canCancel && !r.cancelled ? ` · <a href="/sales/invoices/edit?no=${encodeURIComponent(r.number)}">Edit</a> · <a href="/sales/invoices/cancel?no=${encodeURIComponent(r.number)}" style="color:#A12626">Cancel</a>` : ''}</td></tr>`).join('');
  return `<h1>Tax invoices</h1><p class="sub">${d.all ? 'Every tax invoice' : 'The tax invoices you made'} · ${live.length} invoice${live.length === 1 ? '' : 's'} · ${inr(live.reduce((a, r) => a + r.total, 0))}${d.rows.length > live.length ? ` · ${d.rows.length - live.length} cancelled` : ''}</p>
${d.made ? `<div class="note">Invoice <b>${esc(d.made)}</b> is made. <a href="/sales/invoices/view?no=${encodeURIComponent(d.made)}" target="_blank" rel="noopener">Open it to print</a> · <a href="/sales/invoices/pdf?no=${encodeURIComponent(d.made)}">Download PDF</a>.</div>` : ''}${d.edited ? `<div class="note">Invoice <b>${esc(d.edited)}</b> is changed. <a href="/sales/invoices/view?no=${encodeURIComponent(d.edited)}" target="_blank" rel="noopener">Open it</a> · <a href="/sales/invoices/pdf?no=${encodeURIComponent(d.edited)}">Download PDF</a>.</div>` : ''}${d.cancelled ? `<div class="note">Invoice <b>${esc(d.cancelled)}</b> is cancelled. Its number will not be used again.</div>` : ''}
<p><a href="/sales/invoices/new" style="display:inline-block;background:var(--p);color:#fff;padding:8px 16px;border-radius:9px;text-decoration:none">New tax invoice</a></p>
<div class="tw"><table><thead><tr><th>Invoice no.</th><th>Date</th><th>Customer</th><th>System</th><th class="num">Taxable value</th><th class="num">GST</th><th class="num">Total</th><th>Made by</th><th></th></tr></thead>
<tbody>${rows || '<tr><td colspan="9" class="mut">No tax invoices yet.</td></tr>'}</tbody></table></div>
<p class="sub">Numbers run one after the other within the financial year. A founder can edit an invoice (the number stays, and what it said before is kept in the sheet's Edit Log) or cancel it; a cancelled number is never used again. The GST parts add up exactly to the project cost. GST: 70% of the value as goods at 5%, 30% as installation service at 18%.</p>`;
}

function invoiceFormPage(d) {
  const f = d.f || {}, type = f.type || 'On-grid', ed = !!d.editing;
  return `<h1>${ed ? 'Edit tax invoice ' + esc(f.no) : 'New tax invoice'}</h1><p class="sub">${ed ? 'The invoice keeps its number. The GST is worked out again from the project cost.' : 'For the bank, after the project is complete'} · <a href="/sales/invoices">Back to tax invoices</a></p>
${d.error ? `<div class="note bad"><b>Not saved.</b> ${esc(d.error)}</div>` : ''}
<form method="post" action="/sales/invoices/${ed ? 'edit' : 'new'}" style="${BOX}" autocomplete="off"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="ref" value="${esc(f.ref || '')}">${ed ? `<input type="hidden" name="no" value="${esc(f.no)}">` : ''}
${fld('i_date', 'Invoice date', 'date', f.date || d.today, `type="date" required min="${esc(d.fyStart)}" max="${esc(d.today)}"`)}
${fld('i_name', 'Customer name (as in the bank papers)', 'name', f.name, 'required maxlength="100"')}
${fld('i_addr', 'Address', 'address', f.address, 'required maxlength="300" size="52"')}
${fld('i_mob', 'Mobile (optional)', 'mobile', f.mobile, 'inputmode="numeric" pattern="[0-9]{10}" maxlength="10"')}
${fld('i_gst', 'Customer GSTIN (only if they have one)', 'gstin', f.gstin, 'maxlength="15"')}
${f.sysfree ? `${fld('i_sys', 'Solar system (as printed)', 'sysfree', f.sysfree, 'required maxlength="200" size="52"')}` : `<label for="i_type" style="display:block;font-size:13px;color:var(--mut);margin:14px 0 4px">Solar system type</label>
<select id="i_type" name="type" style="min-width:260px;font-size:15px;padding:6px">${['On-grid', 'Hybrid', 'Off-grid'].map((t) => `<option${t === type ? ' selected' : ''}>${t}</option>`).join('')}</select>`}
${fld('i_kw', 'Capacity (kW)', 'kw', f.kw, 'required type="number" step="0.01" min="0.1" max="1000"')}
${f.sysfree ? '' : fld('i_det', 'Make / details (optional)', 'details', f.details, 'maxlength="120"')}
${fld('i_total', 'Project cost in ₹, GST included (for example 1,99,000)', 'total', f.total, 'required inputmode="numeric" maxlength="14" pattern="[0-9,. ₹]+"')}
${fld('i_visit', 'Quotation / visit no. (optional)', 'visitNo', f.visitNo, 'maxlength="40"')}
<p style="margin:18px 0 0"><button style="${BTN}">Next: check the invoice</button></p></form>
<p class="sub" style="max-width:560px">The next page shows the invoice with the amount in words before anything is saved.${ed ? '' : ' A new invoice gets the next invoice number. The date can be today or an earlier day of this financial year.'}</p>`;
}

/** The invoice as it will be printed, before it is made or changed: the fields go back as hidden inputs. */
function invoiceConfirmPage(d) {
  const f = d.f || {}, r = d.row, ed = !!d.editing;
  const keep = ['ref', 'no', 'date', 'name', 'address', 'mobile', 'gstin', 'type', 'kw', 'details', 'sysfree', 'total', 'visitNo']
    .map((k) => `<input type="hidden" name="${k}" value="${esc(f[k] || '')}">`).join('');
  return `<h1>Check the invoice</h1><p class="sub">${ed ? 'Invoice ' + esc(f.no) + ' changes only when you press the green button.' : 'Nothing is saved yet. The invoice gets its number when you press the green button.'}</p>
<div class="note" style="font-size:15px">Project cost <b>${inr(r.total)}</b> · ${esc(rupeesInWords(r.total))}</div>
<div style="background:#fff;border-radius:14px;padding:16px 22px;max-width:760px;margin-bottom:14px">
<p style="margin:0 0 8px"><b>${esc(r.name)}</b><br><span class="mut">${esc(r.address)}${r.mobile ? ' · ' + esc(r.mobile) : ''}${r.gstin ? ' · GSTIN ' + esc(r.gstin) : ''}</span><br>Dated ${esc(dmy(f.date))} · ${esc(r.system)}${r.visitNo ? ' · Ref. ' + esc(r.visitNo) : ''}</p>
<div class="tw"><table><thead><tr><th></th><th class="num">Taxable value</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Amount</th></tr></thead><tbody>
<tr><td>Solar power system (goods, 5%)</td><td class="num">${money2(r.goods)}</td><td class="num">${money2(r.goodsGst / 2)}</td><td class="num">${money2(r.goodsGst / 2)}</td><td class="num">${money2(r.goods + r.goodsGst)}</td></tr>
<tr><td>Installation (service, 18%)</td><td class="num">${money2(r.service)}</td><td class="num">${money2(r.serviceGst / 2)}</td><td class="num">${money2(r.serviceGst / 2)}</td><td class="num">${money2(r.service + r.serviceGst)}</td></tr>
${Math.abs(r.roundOff) >= 0.005 ? `<tr><td colspan="4">Round off</td><td class="num">${money2(r.roundOff)}</td></tr>` : ''}
<tr><td><b>Total</b></td><td class="num"><b>${money2(r.goods + r.service)}</b></td><td class="num"><b>${money2((r.goodsGst + r.serviceGst) / 2)}</b></td><td class="num"><b>${money2((r.goodsGst + r.serviceGst) / 2)}</b></td><td class="num"><b>${money2(r.total)}</b></td></tr></tbody></table></div></div>
<form method="post" action="/sales/invoices/${ed ? 'edit' : 'new'}"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="step" value="confirm">${keep}
<button style="${BTN};background:#0e6b3a;color:#fff;border:0;border-radius:8px">${ed ? 'Looks right: save the changes' : 'Looks right: make the invoice'}</button> &nbsp; <button name="back" value="1" style="${BTN}">Change something</button></form>`;
}

function invoiceCancelPage(d) {
  const r = d.row;
  return `<h1>Cancel invoice ${esc(r.number)}?</h1><div class="note bad">${inr(r.total)} for <b>${esc(r.name)}</b>, dated ${esc(istDay(r.date))}, made by ${esc(r.by)}.<br>It stays in the list marked CANCELLED with your name, and its number is not used again. This cannot be undone. Tell your accountant.</div>
<form method="post" action="/sales/invoices/cancel"><input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="no" value="${esc(r.number)}">
<p><button style="${BTN};background:#A12626;color:#fff;border:0;border-radius:8px">Cancel this invoice</button> &nbsp; <a href="/sales/invoices">Keep it</a></p></form>`;
}

function invoicePrintPage(r, co, o) {
  o = o || {};
  const half = (x) => money2(x / 2), pct = (x) => (x / 2) + '%';
  const line = (desc, code, val, gst, rate) => `<tr><td>${desc}</td><td>${code}</td><td class="num">${money2(val)}</td><td class="num">${half(gst)}<br><span class="mut" style="font-size:11px">@ ${pct(rate)}</span></td><td class="num">${half(gst)}<br><span class="mut" style="font-size:11px">@ ${pct(rate)}</span></td><td class="num"><b>${money2(val + gst)}</b></td></tr>`;
  const gst = r.goodsGst + r.serviceGst;
  const bar = `<style>@media print{.nop{display:none!important}}</style><div class="nop" style="max-width:780px;margin:16px auto 0;display:flex;gap:14px;align-items:center;font-size:14px">
<a href="/sales/invoices/pdf?no=${encodeURIComponent(r.number)}" style="background:#0e6b3a;color:#fff;padding:8px 16px;border-radius:8px;text-decoration:none">Download PDF</a>${o.canEdit ? `<a href="/sales/invoices/edit?no=${encodeURIComponent(r.number)}">Edit</a>` : ''}<a href="/sales/invoices">Back to tax invoices</a><span class="mut">To print: Ctrl + P</span></div>`;
  return `${head('Tax invoice ' + r.number)}<body style="background:#fff">${bar}<main style="max-width:780px;border:1px solid var(--line);border-radius:10px;margin:24px auto;padding:28px 32px;position:relative">
${r.cancelled ? '<div style="position:absolute;top:40%;left:0;right:0;text-align:center;font-size:96px;font-weight:800;color:rgba(214,69,69,.3);transform:rotate(-28deg);pointer-events:none">CANCELLED</div>' : ''}
<div style="display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:3px solid #f7a21b;padding-bottom:14px">
<div><b style="font-size:17px">${esc(co.name)}</b><br><span class="mut" style="font-size:12.5px">${esc(co.address)}<br>${esc(co.contact)}<br>GSTIN: ${esc(co.gstin)}</span></div>
<div style="background:#0e6b3a;color:#fff;border-radius:8px;padding:10px 16px;text-align:center;white-space:nowrap"><b>TAX INVOICE</b><br><span style="font-size:12.5px">No: ${esc(r.number)}<br>Date: ${esc(istDay(r.date))}</span></div></div>
<p class="mut" style="margin:18px 0 2px;font-size:12px;font-weight:600">BILLED TO</p><p style="margin:0;font-size:17px"><b>${esc(r.name)}</b></p>
<p style="margin:2px 0 0;font-size:14px">${esc(r.address)}${r.mobile ? '<br>Mobile: ' + esc(r.mobile) : ''}<br>GSTIN: ${esc(r.gstin || 'Unregistered')}<br>Place of supply: Bihar (10)${r.visitNo ? '<br>Reference: ' + esc(r.visitNo) : ''}</p>
<table style="font-size:13.5px;margin-top:16px"><thead><tr><th>Description</th><th>HSN / SAC</th><th class="num">Taxable value (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th class="num">Amount (₹)</th></tr></thead><tbody>
${line('Supply of solar power generating system: ' + esc(r.system), '8541', r.goods, r.goodsGst, r.goodsRate)}
${line('Installation and commissioning of the solar power generating system', '9954', r.service, r.serviceGst, r.serviceRate)}
<tr><td><b>Total</b></td><td></td><td class="num"><b>${money2(r.goods + r.service)}</b></td><td class="num"><b>${half(gst)}</b></td><td class="num"><b>${half(gst)}</b></td><td class="num"><b>${money2(r.goods + r.service + gst)}</b></td></tr>
${Math.abs(r.roundOff) >= 0.005 ? `<tr><td colspan="5">Round off</td><td class="num">${money2(r.roundOff)}</td></tr>` : ''}</tbody></table>
<div style="background:#e8f3ec;border-radius:8px;padding:14px 16px;margin:16px 0;display:flex;justify-content:space-between;gap:16px;align-items:center"><div><span class="mut" style="font-size:12px;font-weight:600">INVOICE TOTAL (INCLUDING GST)</span><br><b style="font-size:24px">₹${money2(r.total)}</b></div><b style="max-width:55%">${esc(rupeesInWords(r.total))}</b></div>
<p style="font-size:12.5px">Value of supply is taken as 70% goods and 30% service, as provided under GST for a solar power generating system supplied with installation. The solar system named above has been supplied, installed and commissioned at the customer's address.</p>
<p style="font-size:12.5px">We declare that this invoice shows the actual price of the goods and services described and that all particulars are true and correct.</p>
<div style="display:flex;justify-content:space-between;margin-top:70px;font-size:13px"><div class="mut">Made by ${esc(r.by)}${r.byRole ? ' (' + esc(r.byRole) + ')' : ''}</div><div style="width:40%;position:relative">${r.cancelled ? '' : '<img src="/sales/invoices/signatory.png" alt="" style="position:absolute;left:0;bottom:100%;height:52px">'}<div style="border-top:1px solid #333;padding-top:6px">For ${esc(co.name)}<br>Authorised signatory</div></div></div>
</main></body></html>`;
}

module.exports = { userDeletePage, salesDocsPage, salesSystemsPage, salesSystemsReviewPage, salesSystemsHistoryPage, warrantyListPage, warrantyPackPage, warrantyMakersPage, rupeesInWords, invoiceConfirmPage, callsPage, teamMapPage, CIRCLE_FIXED, circleMovePage, circleHomePage, circlePartnersPage, circleEstimatesPage, circleInvoicesPage, circleInvoicePage, circleSettingsPage, pricesStockPage, pricesPhotosPage, assignConfirmPage, deleteLeadsPage, homePage, leadFormPage, invoicesPage, invoiceFormPage, invoiceCancelPage, invoicePrintPage, userAddPage, userEditPage, usersPage, layout, loginPage, overviewPage, claimsPage, claimReviewPage, settingsPage, pricesPage, pricesReviewPage, pricesHistoryPage, pricesHsnPage, pricesOfferPage, advancesPage, csv, esc, salesPage, leadsPage, visitsPage, deleteVisitPage, leadsCsv, visitsCsv, receiptsPage, deleteReceiptPage, receiptPrintPage, receiptsCsv, rupeesInWords };
