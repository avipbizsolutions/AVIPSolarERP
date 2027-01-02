'use strict';
// B2B for the people who have a role in the app's B2B section: who they are there, the products as they are counted, the stock statement.
const ci = require('./circle'), pr = require('./prices');
const { inr } = require('./sales-money');
const { qty } = require('./b2b-views');

const ROLES = ['Founder', 'Sales Manager', 'Sales Executive', 'Accountant', 'Dispatch'];
let kept = { at: 0, list: null, busy: null };
const ten = (x) => String(x || '').replace(/\D/g, '').slice(-10);
/** The B2B role of a logged-in person, as the common login has it ('' = none). The founders of the web are founders here too. */
async function role(gas, user) {
  if (Date.now() - kept.at > 120000 && !kept.busy) kept.busy = Promise.resolve().then(() => gas.expense.admin({ type: 'roster', app: 'circle' })).then((r) => { if (r && r.ok) kept.list = r.people; }).catch(() => {}).then(() => { kept.at = Date.now(); kept.busy = null; });
  if (!kept.list && kept.busy) await kept.busy;
  const p = (kept.list || []).find((x) => x.id && String(x.id) === String(user.id)) || {}, mine = ROLES.includes(p.role) ? p.role : '';
  return { role: user.admin ? 'Founder' : mine, mobile: ten(p.mobile || user.mobile) };
}
const forget = () => { kept = { at: 0, list: null, busy: null }; };
const is = (r, ...list) => list.includes(r);
const rights = (r) => ({ founder: r === 'Founder', stock: !!r, count: is(r, 'Founder', 'Sales Manager', 'Accountant', 'Dispatch'), qty: is(r, 'Founder', 'Sales Manager', 'Accountant', 'Dispatch'), value: r === 'Founder',
  installers: is(r, 'Founder', 'Sales Manager', 'Sales Executive', 'Accountant'), transporters: !!r, directory: is(r, 'Founder', 'Sales Manager', 'Accountant'), invoice: is(r, 'Founder', 'Sales Manager'), cancel: r === 'Founder', outreach: r === 'Founder' });

/** The price of one piece before GST: panels are priced per Wp. */
const unitPrice = (it) => { const r = String(it.rate || '') === '' ? null : Number(it.rate), wp = Number(it.wp) || 0; return r === null || !isFinite(r) ? null : /wp/i.test(it.rate_basis || '') && wp > 0 ? Math.round(r * wp * 100) / 100 : r; };
/** HSN of a product: a line of the category with a word that begins in its name, the longest first, else the category's own. */
function hsnOf(rules, category, name) {
  const rows = (rules || []).filter((h) => String(h.category).trim().toLowerCase() === String(category).trim().toLowerCase()), n = ' ' + String(name).toLowerCase();
  const hit = rows.filter((h) => String(h.word || '').trim() && new RegExp('\\b' + String(h.word).trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(n)).sort((a, b) => b.word.length - a.word.length)[0];
  return String((hit || rows.find((h) => !String(h.word || '').trim()) || {}).code || '');
}
/** Every product that is counted (pallet lines are only a price), with its latest count as the person `u` may see it. */
async function products(u) {
  const pub = await pr.latest(), st = await ci.stockStatus(u), cur = new Map(st.current.map((c) => [c.id, c])), out = [], seen = new Set();
  for (const it of pub ? pub.data.items || [] : []) {
    if (/^pallet$/i.test(it.pack || '')) continue;
    const id = !cur.has(it.pid) && it.spec && cur.has(it.pid + ' | ' + it.spec) ? it.pid + ' | ' + it.spec : it.pid, c = cur.get(id); if (seen.has(id)) continue; seen.add(id);
    const title = [it.brand, it.product].filter(Boolean).join(' '), price = unitPrice(it), q = c ? c.qty : null;
    out.push({ id, category: it.category, label: [title, it.spec].filter(Boolean).join(' · '), unit: it.unit || '', qty: q, min: c ? c.min : null, low: !!c && (c.low || (c.qty > 0 && c.min !== null && c.qty < c.min)), at: c ? c.lastCounted : 0, by: c ? c.by : '', note: c ? c.note : '', price, value: q > 0 && price !== null ? price * q : 0, hsn: hsnOf(pub.data.hsn, it.category, title) });
  }
  const cats = [...new Set(out.map((i) => i.category))]; // one block for each category, in the order of the price list
  return { items: cats.flatMap((c) => out.filter((i) => i.category === c)), history: st.history, draft: st.draft, godown: st.godown };
}

/** What the statement holds: the stock now (every counted product, at its latest count) or one past count. */
async function statement(u, countId, values) {
  const d = await products(u), by = new Map(d.items.map((i) => [i.id, i])), money = values && u.circle === 'Founder';
  let c = null; if (countId) { c = await ci.countDetail(countId); if (!c) return null; }
  const pub = c ? await pr.latest() : null;
  const rows = c ? c.items.map((i) => { const p = by.get(i.id) || {}; return { category: i.category, label: i.name, unit: i.unit, hsn: p.hsn || hsnOf(pub && pub.data.hsn, i.category, i.name), qty: i.qty, before: i.last, price: p.price === undefined ? null : p.price, note: i.note, min: p.min === undefined ? null : p.min, at: c.date }; })
    : d.items.filter((i) => i.qty !== null).map((i) => Object.assign({ before: null }, i));
  const cats = [...new Set(rows.map((r) => r.category))], last = d.history[0];
  return { rows: cats.flatMap((k) => rows.filter((r) => r.category === k)), cats, money, change: !!c, at: c ? c.date : (last && last.date) || Date.now(), by: c ? c.by : [...new Set(d.history.map((h) => h.by).filter(Boolean))].slice(0, 3).join(', '), ref: c ? c.countId : 'Current stock (latest count of each product)', godown: c ? c.godown : d.godown, all: c ? null : d.items };
}
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
function csv(s) {
  const q = (x) => { let t = String(x === null || x === undefined ? '' : x).replace(/[\r\n]+/g, ' '); if (typeof x !== 'number' && /^[=+\-@\t]/.test(t)) t = "'" + t; return typeof x === 'number' ? t : '"' + t.replace(/"/g, '""') + '"'; };
  const head = ['Category', 'Product', 'HSN', 'Unit', 'Quantity'].concat(s.change ? ['Before', 'Difference'] : ['Minimum level', 'Last counted'], s.money ? ['Rate (before GST)', 'Value (before GST)'] : [], ['Note']);
  const rows = (s.all || s.rows).map((r) => [r.category, r.label, r.hsn, r.unit, r.qty === null ? '' : r.qty].concat(s.change ? [r.before === null ? '' : r.before, r.before === null ? '' : Math.round((r.qty - r.before) * 1000) / 1000] : [r.min === null ? '' : r.min, r.at ? dayOf(r.at) : ''], s.money ? [r.price === null ? '' : r.price, r.price === null || r.qty === null ? '' : Math.round(r.price * r.qty * 100) / 100] : [], [r.note]));
  return '\ufeff' + [head].concat(rows).map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}
/** The stock statement for the accountant or the bank, laid out as the app's own (its StockPdf.kt). */
function pdf(s, by, words) {
  const S = require('./appsettings').DEFAULTS, c = require('./sales-pdf').sheet('Stock statement ' + dayOf(s.at), S), L = 36, R = 559, INK = '#17211b', MUT = '#5f6b64', B = '#0e6b3a', RED = '#c0392b', RULE = '#d5ddd8';
  const val = (r) => (r.price === null ? 0 : r.price * r.qty), total = s.rows.reduce((a, r) => a + val(r), 0), diff = (r) => (r.before === null ? null : Math.round((r.qty - r.before) * 1000) / 1000), inS = s.rows.filter((r) => r.qty > 0).length;
  c.head('STOCK STATEMENT', ['As on ' + dayOf(s.at)], '');
  const sums = [['Godown', s.godown], ['Counted on', ci.when(s.at)], ['Counted by', s.by || 'not known'], ['Reference', s.ref], ['Products', `${s.rows.length} listed, ${inS} in stock, ${s.rows.length - inS} at zero`]];
  if (s.change) { const d = s.rows.map(diff); sums.push(['Change since the previous count', `${d.filter((x) => x > 0).length} more, ${d.filter((x) => x < 0).length} less, ${d.filter((x) => x === null).length} first time`]); }
  if (s.money) sums.push(['Total stock value', inr(total) + ' (before GST)']);
  const top = c.y; let y = top + 14; for (const [k, v] of sums) { c.t(k, L + 10, y, { s: 8.5, c: MUT }); y = c.p(v, L + 170, y, R - L - 180, 11.5, { s: 8.8, b: k === 'Total stock value' }) + 1.5; } c.box(L, top, R, y - 4, RULE, 6); c.y = y + 12;
  const cols = [['#', 20, 'c'], ['Product', 0], ['HSN', 50], ['Unit', 36, 'c'], ['Qty', 50, 'r']].concat(s.change ? [['Change', 46, 'r']] : [], s.money ? [['Rate', 60, 'r'], ['Value', 74, 'r']] : []); cols[1][1] = R - L - cols.reduce((a, x) => a + x[1], 0);
  const at = []; cols.reduce((x, k) => { at.push(k[2] === 'r' ? x + k[1] - 4 : k[2] === 'c' ? x + k[1] / 2 : x + 4); return x + k[1]; }, L);
  const head = () => { c.fill(L, c.y, R, c.y + 18, B); cols.forEach((k, i) => c.t(k[0], at[i], c.y + 12.5, { s: 8, b: 1, c: '#fff', a: k[2] })); c.y += 18; }, room = (h) => { if (c.y + h > 842 - 56) { c.page(); head(); } };
  head(); let n = 0;
  for (const cat of s.cats) {
    const rows = s.rows.filter((r) => r.category === cat); room(40); c.fill(L, c.y, R, c.y + 16, '#e8f3ec'); c.t(cat.toUpperCase(), L + 6, c.y + 11.5, { s: 8, b: 1, c: B }); c.t(`${rows.length} product${rows.length === 1 ? '' : 's'}${s.money ? ', ' + inr(rows.reduce((a, r) => a + val(r), 0)) : ''}`, R - 4, c.y + 11.5, { s: 8, b: 1, c: B, a: 'r' }); c.y += 16;
    for (const r of rows) {
      const lines = c.wrap(r.label, cols[1][1] - 8, { s: 8.4 }), h = 9 + lines.length * 10.5; room(h); n++; const b = c.y + 12, d = diff(r);
      const cell = { '#': () => [n, { c: MUT, s: 8 }], HSN: () => [r.hsn, { c: MUT, s: 8 }], Unit: () => [r.unit, { s: 8.2 }], Qty: () => [qty(r.qty), { b: 1, s: 8.6, c: r.qty <= 0 ? RED : INK }], Change: () => (d === null ? ['new', { s: 7.8, c: MUT }] : d === 0 ? ['same', { s: 7.8, c: MUT }] : [(d > 0 ? '+' : '') + qty(d), { b: 1, s: 8.2, c: d > 0 ? B : RED }]), Rate: () => [r.price === null ? '-' : inr(r.price), { s: 8.2 }], Value: () => [r.price === null ? '-' : inr(val(r)), { s: 8.2 }] };
      cols.forEach((k, i) => { if (i === 1) lines.forEach((l, j) => c.t(l, at[1], b + j * 10.5, { s: 8.4 })); else { const [t, o] = cell[k[0]](); c.t(t, at[i], b, Object.assign({ a: k[2] }, o)); } });
      c.y += h; c.line(L, c.y, R, c.y, RULE, 0.5);
    }
  }
  room(24); c.fill(L, c.y, R, c.y + 21, B); c.t(`TOTAL, ${s.rows.length} products`, L + 8, c.y + 14.5, { s: 9, b: 1, c: '#fff' }); if (s.money) c.t(inr(total), R - 4, c.y + 14.5, { s: 10, b: 1, c: '#fff', a: 'r' }); c.y += 34;
  if (s.money) c.y = c.p('Total stock value in words: ' + words(total), L, c.y, R - L, 11, { s: 8.6, b: 1 }) + 6;
  const notes = s.rows.filter((r) => r.note), part = (t, lines) => { c.need(34); c.t(t.toUpperCase(), L, c.y + 8, { s: 7.8, b: 1, c: B }); c.y += 20; for (const l of lines) c.y = c.p(l, L, c.y, R - L, 10.5, { s: 8.3 }); c.y += 5; };
  if (notes.length) part('Notes from the count', notes.map((r) => `${r.label}: ${r.note}`));
  part('Basis', [`Quantities are as physically counted at the godown${s.change ? ' on ' + dayOf(s.at) : ', each product at its latest count up to ' + dayOf(s.at)}${s.by ? ' by ' + s.by : ''}.`].concat(s.money ? ['Values are at AVIP\'s selling rates before GST as on the date this statement was made (from the AVIP price list).'] : []));
  c.need(104); c.y += 12; c.y = c.p(`Certified that the above is a true and correct statement of the stock held at our godown, ${s.godown}, as on ${dayOf(s.at)}.`, L, c.y, R - L, 11, { s: 8.6 }) + 48;
  c.t('For ' + S.company_name, R, c.y - 36, { s: 9, b: 1, a: 'r' }); try { c.doc.image(require('path').join(__dirname, 'fonts', 'signatory.png'), R - 118, c.y - 34, { fit: [112, 34], align: 'right', valign: 'bottom' }); } catch (_) {}
  c.t('Prepared by: ' + by, L, c.y, { s: 8.5, c: MUT }); c.t('Made on ' + ci.when(Date.now()), L, c.y + 12, { s: 7.5, c: MUT }); c.t('Authorised Signatory', R, c.y + 12, { s: 8, c: MUT, a: 'r' });
  return c.end();
}
module.exports = { role, forget, rights, products, statement, csv, pdf, unitPrice, hsnOf, dayOf };
