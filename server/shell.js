'use strict';
// The frame around every page: the menu at the side (a drop-down on phones), the search box, and the tabs of the pages that
// share one place in the menu. Plain HTML, no script: most pages may not run any.
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  sales: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5.5a3.5 3.5 0 010 6M18 14.5c1.9.9 3 2.9 3 5.5"/>',
  billing: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>',
  b2b: '<path d="M4 9l1.500-5h13L20 9M5 9v11h14V9M4 9h16M10 20v-6h4v6"/>',
  prices: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
  expense: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M15 15h3"/>',
  team: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-7 8-7s8 3 8 7"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', right: '<path d="M10 7l5 5-5 5"/>',
};
const icon = (n, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

const accounts = (u) => u.admin || u.role === 'Accounts' || u.backend;
/** Tax invoices of the three kinds, one place in the menu. */
const invoiceTabs = (u) => [[u.sales, '/sales/invoices', 'Projects'], [accounts(u), '/accounts/invoices', 'Accounts'], [u.admin, '/circle/invoices', 'B2B app']].filter((x) => x[0]).map((x) => x.slice(1));
const settingTabs = (u) => [[u.admin, '/settings', 'Sales and Expense apps'], [u.admin, '/settings/documents', 'Sales documents'], [accounts(u), '/accounts/settings', 'Accounts'], [u.admin, '/circle/settings', 'B2B app'], [u.admin, '/sales/invoices/warranty/makers', 'Panel and inverter makers']].filter((x) => x[0]).map((x) => x.slice(1));

/** What this person may open: groups of pages, [key, name, pages]; a group with a link of its own has no pages. */
function menu(u) {
  const ok = (list) => list.filter((x) => x[0]).map((x) => x.slice(1));
  const inv = invoiceTabs(u), set = settingTabs(u);
  return [
    { key: 'home', name: 'Home', href: '/' },
    { key: 'sales', name: 'Sales', pages: ok([[u.sales && !u.backend, '/sales', 'Overview'], [u.sales, '/sales/leads', 'Leads'], [u.sales, '/sales/visits', 'Site visits'], [u.admin, '/sales/calls', 'Calls'], [u.admin, '/sales/map', 'Team map']]) },
    { key: 'billing', name: 'Billing', pages: ok([[accounts(u), '/accounts', 'Overview'], [accounts(u), '/accounts/quotes', 'Quotations'], [inv.length, inv.length ? inv[0][0] : '', 'Tax invoices'], [accounts(u), '/accounts/payments', 'Payments'],
      [u.admin, '/sales/receipts', 'Cash receipts'], [accounts(u), '/accounts/ewaybills', 'E-way bills'], [u.sales, '/sales/invoices/warranty', 'Warranty packs'], [accounts(u), '/accounts/parties', 'Parties'], [accounts(u), '/accounts/tally', 'Tally export']]) },
    { key: 'b2b', name: 'B2B dealers', pages: ok([[u.admin, '/circle', 'Overview'], [u.admin, '/circle/partners', 'Partners']]) },
    { key: 'prices', name: 'Prices and stock', pages: ok([[u.admin, '/prices', 'B2B price list'], [u.admin, '/prices/systems', 'Sales systems'], [u.admin, '/prices/stock', 'Stock'], [u.admin, '/prices/photos', 'Product photos'],
      [u.admin, '/prices/hsn', 'HSN codes'], [u.admin, '/prices/history', 'Change history'], [u.admin, '/prices/offer', 'Printable price list']]) },
    { key: 'expense', name: 'Expense', pages: ok([[u.expense, '/expense', 'Overview'], [u.expense, '/expense/claims', 'Claims'], [u.expense, '/expense/advances', 'Advances']]) },
    { key: 'team', name: 'Team', pages: ok([[u.admin, '/users', 'Users'], [u.admin, '/users?f=attention', 'Phones to check']]) },
    { key: 'settings', name: 'Settings', href: set.length ? set[0][0] : '' },
  ].filter((g) => (g.pages ? g.pages.length : g.href));
}

/** The menu page (its address) that the open page belongs to, and the tabs shown above it. */
function place(tab, u) {
  const t = String(tab || '/'), under = (h) => t === h || t.startsWith(h + '/') || t.startsWith(h + '?');
  const set = settingTabs(u);
  if (set.some(([h]) => t === h || (h === '/sales/invoices/warranty/makers' && under(h)))) return { at: set[0][0], tabs: set, name: 'Settings', tab: t };
  if (under('/sales/invoices/warranty')) return { at: '/sales/invoices/warranty' };
  const inv = invoiceTabs(u), one = inv.find(([h]) => under(h));
  if (one) return { at: inv[0][0], tabs: inv, name: 'Tax invoices', tab: one[0] };
  if (t === '/accounts/ewaybill') return { at: '/accounts/ewaybills' };
  // the longest address that fits
  const all = menu(u).flatMap((g) => (g.pages ? g.pages.map((x) => x[0]) : [g.href]));
  return { at: all.filter((h) => t === h || (h !== '/' && under(h))).sort((a, b) => b.length - a.length)[0] || '' };
}

// how much waits in a group, as a founder's Home page last counted it (forgotten after half an hour)
let waiting = { at: 0 };
const setWaiting = (w) => { waiting = Object.assign({ at: Date.now() }, w); };
const count = (u, key) => (u.admin && waiting[key] && Date.now() - waiting.at < 30 * 60000 ? `<em>${waiting[key]}</em>` : '');

const items = (u, at) => menu(u).map((g) => {
  if (!g.pages) return `<a class="mi${g.href === at ? ' on' : ''}"${g.href === at ? ' aria-current="page"' : ''} href="${g.href}">${icon(g.key)}<span>${g.name}</span></a>`;
  const open = g.pages.some(([h]) => h === at);
  return `<details class="mg" name="menu"${open ? ' open' : ''}><summary class="mi">${icon(g.key)}<span>${g.name}</span>${count(u, g.key)}<i>${icon('right', 16)}</i></summary><div>${g.pages.map(([h, t]) => `<a href="${esc(h)}"${h === at ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</div></details>`;
}).join('');

const roleOf = (u) => (u.role === 'Admin' || u.salesRole === 'Founder' ? 'Founder' : u.role === 'Approver' ? 'Manager' : u.role === 'Accounts' ? 'Accounts' : u.backend ? 'Backend team' : 'Sales manager');
const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

const CSS = `body.app{display:flex;min-height:100vh}.side{width:236px;flex:none;box-sizing:border-box;background:#fff;border-right:1px solid var(--line);padding:16px 12px;display:flex;flex-direction:column;gap:14px;position:sticky;top:0;height:100vh;overflow-y:auto}
.logo{display:block;padding:0 8px}.logo img{display:block;height:38px;width:auto}.side nav,.mnav nav{display:flex;flex-direction:column;gap:2px}
.mi{display:flex;align-items:center;gap:11px;min-height:42px;padding:0 10px;border-radius:9px;color:var(--ink);font-weight:500;text-decoration:none;cursor:pointer;list-style:none}.mi::-webkit-details-marker{display:none}.mi svg{flex:none}.mi i{margin-left:auto;display:flex;color:var(--mut)}.mi em{margin-left:auto;font-style:normal;font-size:12px;font-weight:600;color:#8a4b00;background:#fff0d6;border-radius:9px;padding:1px 7px}.mi em+i{margin-left:0}
.mi:not(.on):hover,.mg>div a:not(.on):hover{background:#f1f5f2}.mi.on{background:var(--pl);color:var(--p);font-weight:600}.mg[open]>.mi{font-weight:600}.mg[open]>.mi i{transform:rotate(90deg)}
.mg>div{display:flex;flex-direction:column;gap:1px;padding:0 0 8px 31px}.mg>div a{display:flex;align-items:center;min-height:36px;padding:0 11px;border-radius:8px;color:#33413a;text-decoration:none}.mg>div a.on{background:var(--p);color:#fff;font-weight:600}
.me{margin-top:auto;border-top:1px solid var(--line);padding:12px 8px 0;display:flex;align-items:center;gap:10px;line-height:1.3}.me>span{width:34px;height:34px;flex:none;border-radius:17px;background:var(--p);color:#fff;font-weight:600;font-size:13px;display:grid;place-items:center}.me b{font-weight:600;display:block}.me small{color:var(--mut);font-size:12.5px}
.me form{display:inline}.me button{background:none;border:0;padding:0;color:var(--p);font-size:12.5px}.page{flex:1;min-width:0}.top{padding:18px 28px 0;display:flex;align-items:center;gap:10px}
.find{flex:0 1 420px;display:flex;align-items:center;gap:9px;background:#fff;border:1px solid #c9d3cc;border-radius:10px;padding:0 12px;min-height:42px;color:var(--mut)}.find:focus-within{outline:2px solid var(--p);outline-offset:1px}.find input{border:0;outline:0;background:none;flex:1;min-width:0;padding:0}
.mnav{display:none}.ptabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--line);margin:0 0 16px}.ptabs a{padding:9px 14px;text-decoration:none;color:var(--mut);font-weight:600;border-bottom:3px solid transparent;margin-bottom:-1px}.ptabs a.on{color:var(--p);border-color:var(--p)}
@media(max-width:900px){body.app{display:block}.side{display:none}.top{padding:10px 14px;background:#fff;border-bottom:1px solid var(--line);flex-wrap:wrap}.mnav{display:block;flex:1}.mnav>summary{list-style:none;display:flex;align-items:center;gap:4px;cursor:pointer;min-height:44px}.mnav>summary::-webkit-details-marker{display:none}.mnav>summary>svg{margin:0 6px 0 2px}
.mnav[open]{flex-basis:100%}.mnav nav{padding:8px 0}.mnav .me{margin:0}.mnav img{height:34px}.find{flex:1 1 100%}}
@media print{.side,.top,.ptabs{display:none!important}body.app{display:block}}`;

/** The page: o.user, o.tab (its address), o.body. */
function frame(o) {
  const u = o.user, w = place(o.tab, u), nav = items(u, w.at);
  const me = `<div class="me"><span aria-hidden="true">${esc(initials(u.name))}</span><div><b>${esc(u.name)}</b><small>${roleOf(u)} · </small><form method="post" action="/logout"><input type="hidden" name="csrf" value="${esc(u.csrf)}"><button>Log out</button></form></div></div>`;
  const tabs = w.tabs && w.tabs.length > 1 ? `<nav class="ptabs" aria-label="${w.name}">${w.tabs.map(([h, t]) => `<a href="${h}"${h === w.tab || (h !== '/settings' && w.tab.startsWith(h + '/')) ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : '';
  return `<body class="app"><aside class="side"><a class="logo" href="/"><img src="/logo.png" alt="AVIP Solar"></a><nav aria-label="Main menu">${nav}</nav>${me}</aside>
<div class="page"><div class="top"><details class="mnav"><summary aria-label="Menu">${icon('menu', 24)}<img src="/logo.png" alt="AVIP Solar"></summary><nav aria-label="Main menu">${nav.replace(/name="menu"/g, 'name="menu2"')}</nav>${me}</details>
<form class="find" method="get" action="/search" role="search">${icon('search', 18)}<input type="search" name="q" aria-label="Search" placeholder="Search a party, mobile, quotation or page" maxlength="80" value="${esc(o.find || '')}"></form></div>
<main>${tabs}${o.body}</main></div></body></html>`;
}

/** The pages whose name fits the words, for the search. */
function pages(u, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const all = menu(u).flatMap((g) => (g.pages || []).map(([h, t]) => [h, t, g.name]))
    .concat(invoiceTabs(u).map(([h, t]) => [h, 'Tax invoices: ' + t, 'Billing']), settingTabs(u).map(([h, t]) => [h, 'Settings: ' + t, 'Settings']))
    .concat(u.sales ? [['/sales/leads/new', 'New lead', 'Sales'], ['/sales/invoices/new', 'New tax invoice: Projects', 'Billing']] : [], accounts(u) ? [['/accounts/quotes/new', 'New quotation', 'Billing'], ['/accounts/invoices/new', 'New tax invoice: Accounts', 'Billing'], ['/accounts/parties/new', 'New party', 'Billing']] : [], u.admin ? [['/accounts/quotes?status=App', 'App estimates', 'Billing']] : []);
  return !words.length ? [] : all.filter(([, t, g]) => words.every((w) => (g + ' ' + t).toLowerCase().includes(w)));
}

module.exports = { CSS, frame, menu, place, pages, accounts, setWaiting };
