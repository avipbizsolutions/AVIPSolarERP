'use strict';
// The frame around every page, laid out like the phone app: the sections at the side in the app's names and colours (a bar at the
// bottom on phones), the coloured ribbon with the page's name, the search box and the person, and the tabs of the pages that share one place in the menu. Plain HTML, no script: most pages may not run any.
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  sales: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5.5a3.5 3.5 0 010 6M18 14.5c1.9.9 3 2.9 3 5.5"/>',
  billing: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>',
  install: '<path d="M20.500 7.500a5 5 0 01-6.700 5.200L7.300 19.200a1.800 1.800 0 01-2.500-2.500l6.500-6.500a5 5 0 015.200-6.700l-2.700 2.700.5 3 3 .5z"/>', plus: '<path d="M12 5v14M5 12h14"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  b2b: '<path d="M3 5h3l2 10h9l2-7H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="16" cy="19" r="1.4"/>',
  prices: '<path d="M4 7h16v13H4zM4 7l2-3h12l2 3M10 12h4"/>',
  expense: '<path d="M7 5h10M7 9h10M7 5c7 0 7 8 0 8l7 7"/>', wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M15 15h3"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', pin: '<path d="M12 21s7-6.500 7-11.500a7 7 0 00-14 0C5 14.500 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>', page: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  team: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-7 8-7s8 3 8 7"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', menu: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>', right: '<path d="M10 7l5 5-5 5"/>',
};
const icon = (n, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

const accounts = (u) => u.admin || u.role === 'Accounts' || u.backend;
const b2b = (u) => require('./b2b').rights(u.admin ? 'Founder' : (u.circle && u.circle.role) || '');
/** Tax invoices of the three kinds, one place in the menu. */
const invoiceTabs = (u) => [[u.sales, '/sales/invoices', 'Projects'], [accounts(u), '/accounts/invoices', 'Accounts'], [b2b(u).invoice, '/circle/invoices', 'B2B app']].filter((x) => x[0]).map((x) => x.slice(1));
const settingTabs = (u) => [[u.admin, '/settings', 'Sales and Expense apps'], [u.admin, '/settings/documents', 'Sales documents'], [accounts(u), '/accounts/settings', 'Accounts'], [u.admin, '/circle/settings', 'B2B app'], [u.admin, '/sales/invoices/warranty/makers', 'Panel and inverter makers']].filter((x) => x[0]).map((x) => x.slice(1));

/** What this person may open: groups of pages, [key, name, pages]; a group with a link of its own has no pages. */
function menu(u) {
  const ok = (list) => list.filter((x) => x[0]).map((x) => x.slice(1));
  const inv = invoiceTabs(u), set = settingTabs(u);
  return [
    { key: 'home', name: 'Home', href: '/' },
    { key: 'sales', name: 'Sales', pages: ok([[u.sales && !u.backend, '/sales', 'Overview'], [u.sales, '/sales/leads', 'Leads'], [u.sales, '/sales/visits', 'Site visits'], [u.sales, '/sales/quote', 'Quotations'], [u.admin || ['Manager', 'Backend Team'].includes(u.salesRole), '/sales/receipts', 'Cash receipts'], [u.admin, '/sales/calls', 'Calls'], [u.admin, '/sales/map', 'Team map']]) },
    { key: 'expense', name: 'Expense', pages: ok([[u.expense, '/expense', 'Overview'], [u.expense, '/expense/claims', 'Claims'], [u.expense, '/expense/advances', 'Advances'], [u.expense, '/expense/statement', 'Statement'], [['Member', 'Approver', 'Accounts', 'Admin'].includes(u.role), '/expense/mine', 'My claims']]) },
    { key: 'install', name: 'Installation', pages: ok([[u.install, '/installation', 'Sites'], [['Sales', 'Manager'].includes(u.install), '/installation/new', 'New site']]) },
    { key: 'b2b', name: 'B2B', pages: ok([[u.admin, '/circle', 'Overview'], [b2b(u).outreach, '/b2b/outreach', 'Outreach'], [b2b(u).stock, '/b2b/stock', 'Stock'], [b2b(u).installers, '/b2b/installers', 'Installers'], [b2b(u).transporters, '/b2b/transporters', 'Transporters']]) },
    { key: 'billing', office: 1, name: 'Billing', pages: ok([[accounts(u), '/accounts', 'Overview'], [accounts(u), '/accounts/quotes', 'Quotations'], [inv.length, inv.length ? inv[0][0] : '', 'Tax invoices'], [accounts(u), '/accounts/payments', 'Payments'],
      [accounts(u), '/accounts/ewaybills', 'E-way bills'], [u.sales, '/sales/invoices/warranty', 'Warranty packs'], [accounts(u), '/accounts/parties', 'Parties'], [accounts(u), '/accounts/tally', 'Tally export']]) },
    { key: 'prices', office: 1, name: 'Prices', pages: ok([[u.admin, '/prices', 'B2B price list'], [u.admin, '/prices/systems', 'Sales systems'], [u.admin, '/prices/photos', 'Product photos'],
      [u.admin, '/prices/hsn', 'HSN codes'], [u.admin, '/prices/history', 'Change history'], [u.admin, '/prices/offer', 'Printable price list']]) },
    { key: 'team', office: 1, name: 'Team', pages: ok([[u.admin, '/users', 'Users'], [u.admin, '/users?f=attention', 'Phones to check']]) },
    { key: 'settings', office: 1, name: 'Settings', href: set.length ? set[0][0] : '' },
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
  if (under('/b2b/outreach')) return { at: '/b2b/outreach', tabs: [['/b2b/outreach', 'Report'], ['/b2b/outreach/vendors', 'Vendors'], ['/b2b/outreach/team', 'Team and targets']], name: 'Outreach', tab: t };
  if (under('/prices/stock')) return { at: '/b2b/stock' };
  if (t === '/accounts/ewaybill') return { at: '/accounts/ewaybills' };
  // the longest address that fits
  const all = menu(u).flatMap((g) => (g.pages ? g.pages.map((x) => x[0]) : [g.href]));
  return { at: all.filter((h) => t === h || (h !== '/' && under(h))).sort((a, b) => b.length - a.length)[0] || '' };
}

// how much waits in a group, as a founder's Home page last counted it (forgotten after half an hour)
let waiting = { at: 0 };
const setWaiting = (w) => { waiting = Object.assign({ at: Date.now() }, w); };
const count = (u, key) => (u.admin && waiting[key] && Date.now() - waiting.at < 30 * 60000 ? `<em>${waiting[key]}</em>` : '');

/** The group of the menu a page belongs to. */
const groupOf = (u, at) => menu(u).find((g) => (g.pages ? g.pages.some(([h]) => h === at) : g.href === at)) || { key: '' };
// the app's colour of each section: [colour, dark, light]; everything else is AVIP green
const COLOUR = { expense: ['#6b3fa0', '#4e2c78', '#f1ebf8'], install: ['#1e56a0', '#153f78', '#e8f0fa'], b2b: ['#a8470a', '#8a3a08', '#fbeee5'] };
const GREEN = ['#0e6b3a', '#08402a', '#e8f3ec'];
const vars = (key) => { const [p, d, l] = COLOUR[key] || GREEN; return `--p:${p};--pd:${d};--pl:${l}`; };

const items = (u, at) => {
  const one = (g) => {
    const face = g.office ? icon(g.key) : `<b class="sq">${icon(g.key, 18)}</b>`;
    if (!g.pages) return `<a style="${vars(g.key)}" class="mi${g.href === at ? ' on' : ''}"${g.href === at ? ' aria-current="page"' : ''} href="${g.href}">${face}<span>${g.name}</span></a>`;
    const open = g.pages.some(([h]) => h === at);
    return `<details class="mg" name="menu" style="${vars(g.key)}"${open ? ' open' : ''}><summary class="mi">${face}<span>${g.name}</span>${count(u, g.key)}<i>${icon('right', 16)}</i></summary><div>${g.pages.map(([h, t]) => `<a href="${esc(h)}"${h === at ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</div></details>`;
  };
  const all = menu(u), office = all.filter((g) => g.office);
  return all.filter((g) => !g.office).map(one).join('') + (office.length ? `<small class="off">Office only</small>${office.map(one).join('')}` : '');
};

// the bar at the bottom of a phone, like the app's: Home, then the sections (on Home) or the open section's own pages, then More
const FACE = { '/installation': 'install', '/installation/new': 'plus', '/sales/leads': 'people', '/sales/visits': 'pin', '/sales/quote': 'page', '/sales/receipts': 'wallet', '/accounts/quotes': 'page', '/expense/claims': 'expense', '/expense/mine': 'page', '/expense/advances': 'wallet', '/b2b/stock': 'prices', '/b2b/outreach': 'phone', '/b2b/installers': 'people', '/b2b/transporters': 'pin', '/users': 'team' };
const BRIEF = { 'B2B price list': 'Price list', 'Sales systems': 'Systems', 'Product photos': 'Photos', 'Phones to check': 'Phones', 'Warranty packs': 'Warranty' };
function bar(u, at) {
  const g = groupOf(u, at), inside = g.pages && g.pages.length > 1;
  const list = inside ? g.pages.slice(0, 3).map(([h, t]) => [h, BRIEF[t] || t, FACE[h] || (t === 'Overview' ? 'grid' : g.key), h === at])
    : menu(u).filter((x) => x.pages).slice(0, 4).map((x) => [x.pages[0][0], x.key === 'install' ? 'Install' : x.name, x.key, x === g || x.key === g.key]);
  return [['/', 'Home', 'home', at === '/']].concat(list).map(([h, t, i, on]) => `<a href="${esc(h)}"${on ? ' class="on" aria-current="page"' : ''}>${icon(i, 23)}<span>${t}</span></a>`).join('');
}

const roleOf = (u) => (u.role === 'Admin' || u.salesRole === 'Founder' ? 'Founder' : u.role === 'Approver' ? 'Manager' : u.role === 'Accounts' ? 'Accounts' : u.backend ? 'Backend team' : 'Sales manager');
const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

const CSS = `body.app{display:flex;min-height:100vh}.side{width:236px;flex:none;box-sizing:border-box;background:#fff;border-right:1px solid var(--line);padding:16px 12px;display:flex;flex-direction:column;gap:14px;position:sticky;top:0;height:100vh;overflow-y:auto}
.logo{display:block;padding:0 8px}.logo img{display:block;width:168px;height:auto}.side nav,.mnav nav{display:flex;flex-direction:column;gap:3px}
.mi{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 10px;border-radius:10px;color:var(--ink);font-weight:500;text-decoration:none;cursor:pointer;list-style:none}.mi::-webkit-details-marker{display:none}.mi svg{flex:none}.mi>svg{margin:0 5px}.mi i{margin-left:auto;display:flex;color:var(--mut)}
.sq{width:30px;height:30px;flex:none;border-radius:9px;background:var(--p);color:#fff;display:grid;place-items:center}.mi em{margin-left:auto;font-style:normal;font-size:13px;font-weight:700;color:var(--pd);background:var(--pl);border-radius:10px;padding:1px 8px}.mi em+i{margin-left:0}
.off{color:var(--mut);font-size:13px;border-top:1px solid var(--line);margin-top:9px;padding:11px 15px 3px}
.mi:not(.on):hover,.mg>div a:not(.on):hover{background:#f1f5f2}.mi.on,.mg[open]>.mi{background:var(--pl);color:var(--pd);font-weight:700}.mg[open]>.mi i{transform:rotate(90deg)}
.mg>div{display:flex;flex-direction:column;gap:2px;padding:3px 0 8px 42px}.mg>div a{display:flex;align-items:center;min-height:36px;padding:0 12px;border-radius:8px;color:#33413a;text-decoration:none}.mg>div a.on{background:var(--p);color:#fff;font-weight:600}
.page{flex:1;min-width:0}.top{background:var(--p);color:#fff;padding:14px 28px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px}.name{flex:1 1 240px;min-width:0}.name h1{margin:0;font-size:25px;font-weight:700;letter-spacing:-.01em}.name h1 a{color:#fff}.name>span{font-size:14.5px}
.find{flex:0 1 400px;display:flex;align-items:center;gap:9px;background:#fff;border-radius:22px;padding:0 16px;min-height:44px;color:var(--mut)}.find:focus-within{outline:3px solid #f6a21b;outline-offset:1px}.find input{border:0;outline:0;background:none;flex:1;min-width:0;padding:0}
.who{position:relative}.who>summary{width:44px;height:44px;border-radius:22px;background:#fff;color:var(--pd);font-weight:700;display:grid;place-items:center;cursor:pointer;list-style:none}.who>summary::-webkit-details-marker{display:none}.who>summary:focus-visible{outline:3px solid #f6a21b;outline-offset:1px}
.who>div{position:absolute;right:0;top:52px;z-index:30;width:230px;background:#fff;color:var(--ink);border:1px solid var(--line);border-radius:14px;box-shadow:0 10px 30px rgba(20,40,30,.18);padding:14px 16px}.who b{display:block}.who small{color:var(--mut)}.who form{margin:12px 0 0}.who button{width:100%;min-height:44px;border-radius:22px;font-weight:600}
.pbtn{border-radius:22px;min-height:44px}.pbtn.sun{background:#f6a21b;border-color:#f6a21b;color:var(--ink)}
.bbar{display:none}.ptabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--line);margin:0 0 16px}.ptabs a{padding:9px 14px;text-decoration:none;color:var(--mut);font-weight:600;border-bottom:3px solid transparent;margin-bottom:-1px}.ptabs a.on{color:var(--p);border-color:var(--p)}
@media(max-width:900px){body.app{display:block;padding-bottom:calc(66px + env(safe-area-inset-bottom))}.side{display:none}.top{padding:14px 14px 15px;gap:12px}.name{flex:1 1 0}.name h1{font-size:21px}.find{order:3;flex:1 1 100%}
.bbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:40;background:#fff;border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}.bbar>a,.mnav{flex:1 1 0;min-width:0}.bbar>a,.mnav>summary{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 2px;min-height:58px;font-size:12.5px;line-height:1.2;text-align:center;text-decoration:none;color:var(--mut);cursor:pointer;list-style:none}.bbar>a.on,.mnav[open]>summary{color:var(--p);font-weight:700}
.mnav>summary::-webkit-details-marker{display:none}.mnav>div{position:fixed;left:0;right:0;bottom:calc(59px + env(safe-area-inset-bottom));max-height:calc(100vh - 120px);overflow-y:auto;background:#fff;border-top:1px solid var(--line);border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(20,40,30,.2);padding:18px 14px}.mnav .logo{padding:0 8px 12px}.page #pbar{bottom:calc(59px + env(safe-area-inset-bottom));margin:24px -12px 0;padding:12px 14px}}
@media print{.side,.ptabs,.bbar,.find,.who,.top.own{display:none!important}body.app{display:block;padding:0}.top{background:none;color:#000;padding:0}.name>span{display:none}}`;

/** The page: o.user, o.tab (its address), o.body. The page's own heading moves up into the ribbon; a heading with class "keep" stays where it is. */
function frame(o) {
  const u = o.user, w = place(o.tab, u), g = groupOf(u, w.at), nav = items(u, w.at);
  const tabs = w.tabs && w.tabs.length > 1 ? `<nav class="ptabs" aria-label="${w.name}">${w.tabs.map(([h, t]) => `<a href="${h}"${h === w.tab || (h !== '/settings' && h !== '/b2b/outreach' && w.tab.startsWith(h + '/')) ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : '';
  let body = String(o.body), name = '';
  const h = body.match(/<h1(?![^>]*\bkeep\b)[^>]*>([\s\S]*?)<\/h1>/);
  if (h) { name = h[1]; body = body.slice(0, h.index) + body.slice(h.index + h[0].length); }
  const day = new Date(Date.now() + 5.5 * 3600000).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const under = [g.key === 'home' ? day : g.name === name ? '' : g.name, roleOf(u)].filter(Boolean).join(' · ');
  const logo = '<a class="logo" href="/"><img src="/logo-web.png" alt="AVIP Solar, home" width="420" height="110"></a>';
  return `<body class="app" style="${vars(g.key)}"><aside class="side">${logo}<nav aria-label="Main menu">${nav}</nav></aside>
<div class="page"><header class="top${h ? '' : ' own'}"><div class="name">${h ? `<h1>${name}</h1>` : `<b>${esc(o.title || '')}</b><br>`}<span>${esc(under)}</span></div>
<form class="find" method="get" action="/search" role="search">${icon('search', 18)}<input type="search" name="q" aria-label="Search" placeholder="Search a party, mobile, quotation or page" maxlength="80" value="${esc(o.find || '')}"></form>
<details class="who"><summary aria-label="${esc(u.name)}: your login">${esc(initials(u.name))}</summary><div><b>${esc(u.name)}</b><small>${roleOf(u)}</small><form method="post" action="/logout"><input type="hidden" name="csrf" value="${esc(u.csrf)}"><button>Log out</button></form></div></details></header>
<main>${tabs}${body}</main></div>
<nav class="bbar" aria-label="Bottom bar">${bar(u, w.at)}<details class="mnav"><summary>${icon('menu', 23)}<span>More</span></summary><div>${logo}<nav aria-label="All pages">${nav.replace(/name="menu"/g, 'name="menu2"')}</nav></div></details></nav></body></html>`;
}

/** The pages whose name fits the words, for the search. */
function pages(u, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const all = menu(u).flatMap((g) => (g.pages || []).map(([h, t]) => [h, t, g.name]))
    .concat(u.admin ? [['/circle', 'Solar Circle dealers', 'B2B']] : [], invoiceTabs(u).map(([h, t]) => [h, 'Tax invoices: ' + t, 'Billing']), settingTabs(u).map(([h, t]) => [h, 'Settings: ' + t, 'Settings']))
    .concat(u.sales ? [['/sales/leads/new', 'New lead', 'Sales'], ['/sales/invoices/new', 'New tax invoice: Projects', 'Billing']] : [], accounts(u) ? [['/accounts/quotes/new', 'New quotation', 'Billing'], ['/accounts/invoices/new', 'New tax invoice: Accounts', 'Billing'], ['/accounts/parties/new', 'New party', 'Billing']] : []);
  return !words.length ? [] : all.filter(([, t, g]) => words.every((w) => (g + ' ' + t).toLowerCase().includes(w)));
}

module.exports = { icon, CSS, frame, menu, place, pages, accounts, setWaiting, vars };
