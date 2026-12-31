'use strict';
// (fonts: Fira Sans for everything; Noto Sans Devanagari, also under the OFL in fonts/OFL.txt, for Hindi words in an expense statement)
// One person's expense statement for a period, as the app makes it (its Statement.kt): the figures, the PDF and the file for Excel.
const path = require('path');
const { pool, T } = require('./db');
const ex = require('./expense');
const { inr } = require('./sales-money');
const { paidBy, day } = require('./expense-work-views');
const st = (r) => r.status || 'Pending', nameOf = (s) => (s === 'Reimbursed' ? 'Paid' : s === 'Correction' ? 'To correct' : s);

async function data(p, per) {
  const claims = await ex.personClaims(per, p), [advs] = await pool.query(`SELECT adv_id, date, member, amount, via, pay_ref, purpose, given_by FROM ${T('exp_advances')} WHERE (date BETWEEN ? AND ?${per.key === 'all' ? ' OR date IS NULL' : ''}) ORDER BY date DESC, sheet_row DESC`, [per.from, per.to]);
  const advances = advs.filter((a) => ex.norm(a.member) === ex.norm(p.name)), sum = (l) => l.reduce((a, r) => a + Number(r.amount), 0), live = claims.filter((r) => st(r) !== 'Rejected'), of = (s) => sum(claims.filter((r) => st(r) === s));
  return { name: p.name, period: per.key === 'all' ? 'All time' : `${day(per.from)} to ${day(per.to)}`, claims, advances, total: sum(live), given: sum(advances), rejected: claims.length > live.length,
    sums: [['Claims (not rejected)', `${live.length} · ${inr(sum(live))}`], ['Waiting for approval', inr(of('Pending'))]].concat(of('Correction') ? [['To correct', inr(of('Correction'))]] : [], [['Approved, to be paid', inr(of('Approved'))], ['Paid', inr(of('Reimbursed'))], ['Rejected', inr(of('Rejected'))],
      ['Spent from advance', inr(sum(live.filter((r) => r.paid_by === 'Advance')))], ['Own money', inr(sum(live.filter((r) => r.paid_by === 'Self')))], ['Advances given in this period', `${advances.length} · ${inr(sum(advances))}`], ['Advance with them today', inr(p.balance)]]) };
}

function csv(s) {
  const q = (x) => { let t = String(x === null || x === undefined ? '' : x).replace(/[\r\n]+/g, ' '); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }, out = [], row = (...c) => out.push(c.map((x) => (typeof x === 'number' ? String(x) : q(x))).join(','));
  row('AVIP Solar - Expense statement'); row('Person', s.name); row('Period', s.period); row('Made on', day(ex.today())); row(); s.sums.forEach(([k, x]) => row(k, x.replace('₹', 'Rs '))); row(); row('CLAIMS');
  row('Date', 'Claim ID', 'Category', 'Purpose', 'Site', 'Location', 'KM', 'Paid by', 'Payment mode', 'Status', 'Amount (Rs)', 'Approved by', 'Paid on', 'Paid via', 'Reference', 'Remarks');
  s.claims.forEach((c) => row(String(c.date || '').slice(0, 10), c.claim_id, c.category, c.description, c.site, c.district, c.km > 0 ? Number(c.km) : '', paidBy(c.paid_by), c.pay_mode, nameOf(st(c)), Number(c.amount), c.approved_by, String(c.reimbursed_on || '').slice(0, 10), c.reimbursed_via, c.pay_ref, c.remarks));
  row('', '', '', '', '', '', '', '', '', 'Total (not rejected)', s.total); row(); row('ADVANCES GIVEN'); row('Date', 'Advance ID', 'Paid via', 'Reference', 'Purpose', 'Given by', 'Amount (Rs)');
  s.advances.forEach((a) => row(String(a.date || '').slice(0, 10), a.adv_id, a.via, a.pay_ref, a.purpose, a.given_by, Number(a.amount))); row('', '', '', '', '', 'Total', s.given);
  return '\ufeff' + out.join('\r\n') + '\r\n';
}

async function pdf(s) {
  const S = require('./appsettings').DEFAULTS, { sheet } = require('./sales-pdf'), c = sheet('Expense statement ' + s.name, S), doc = c.doc, L = 36, R = 559, INK = '#17211b', MUT = '#5f6b64';
  doc.registerFont('h', path.join(__dirname, 'fonts', 'NotoSansDevanagari-Regular.ttf'));
  // the text of a cell, cut to its width; Hindi words are drawn in their own font
  const runs = (t) => String(t || '').replace(/\s+/g, ' ').match(/[\u0900-\u097f\u200c\u200d]+(?: [\u0900-\u097f\u200c\u200d]+)*|[^\u0900-\u097f]+/g) || [], hindi = (x) => /[\u0900-\u097f]/.test(x);
  const wide = (x, o) => (hindi(x) ? doc.font('h').fontSize(o.s).widthOfString(x) : c.w(x, o));
  const cell = (t, x, y, w, o) => { const all = runs(t), full = all.reduce((a, r) => a + wide(r, o), 0); if (o.a === 'r') return c.t(t, x + w - 3, y, o); let at = x + 3, room = w - 6;
    for (let r of all) { let rw = wide(r, o), cut = false; const last = full <= w - 6; if (!last && rw > room - 6) { cut = true; while (r && wide(r + '…', o) > room) r = r.slice(0, -1); r = r.trimEnd(); rw = wide(r, o); }
      if (r) { if (hindi(r)) doc.font('h').fontSize(o.s).fillColor(o.c || INK).text(r, at, y, { baseline: 'alphabetic', lineBreak: false }); else c.t(r, at, y, o); } at += rw; room -= rw; if (cut) { c.t('…', at, y, o); break; } } };
  c.head('STATEMENT', ['Expense', 'Made on ' + day(ex.today())], '');
  c.t(s.name, L, c.y + 8, { s: 14, b: 1 }); c.t(s.period, L, c.y + 22, { s: 9, c: MUT }); c.y += 40;
  for (const [k, x] of s.sums) { c.t(k, L + 3, c.y, { s: 9 }); c.t(x, L + 320, c.y, { s: 9, b: 1, a: 'r' }); c.line(L, c.y + 4.5, L + 323, c.y + 4.5, '#d5ddd8'); c.y += 15; }
  const table = (title, cols, widths, rows, total, none) => {
    c.y += 14; c.need(60); c.t(title, L, c.y, { s: 11.5, b: 1 }); c.y += 18; if (!rows.length) { c.t(none, L + 3, c.y, { s: 9, c: MUT }); c.y += 14; return; }
    const draw = (cells, o) => { let x = L; cells.forEach((t, i) => { cell(t, x, c.y, widths[i], Object.assign({ s: 8.5 }, o, i === cells.length - 1 ? { a: 'r' } : {})); x += widths[i]; }); };
    const head = () => { c.fill(L, c.y - 11, R, c.y + 5, '#e8f3ec'); draw(cols, { b: 1 }); c.y += 17; }; head();
    for (const r of rows) { if (c.y + (r === rows[rows.length - 1] ? 32 : 15) > 842 - 50) { c.page(); c.y += 12; head(); } draw(r); c.line(L, c.y + 4.5, R, c.y + 4.5, '#d5ddd8'); c.y += 15; }
    c.need(18); c.y += 2; draw(total, { b: 1 }); c.y += 12;
  };
  table(`Claims (${s.claims.length})`, ['Date', 'Category', 'Purpose', 'Paid by', 'Status', 'Amount'], [58, 92, 178, 66, 59, 70], s.claims.map((x) => [day(x.date), x.category, x.description + (x.site ? ' · ' + x.site : '') + (x.km > 0 ? ` · ${Number(x.km)} km` : ''), paidBy(x.paid_by), nameOf(st(x)), inr(x.amount)]), ['', '', '', '', 'Total', inr(s.total)], 'No claims in this period.');
  if (s.rejected) { c.need(14); c.t('The total leaves out rejected claims.', L + 3, c.y, { s: 8, c: MUT }); c.y += 10; }
  table(`Advances given (${s.advances.length})`, ['Date', 'Paid via', 'Reference', 'Purpose', 'Given by', 'Amount'], [58, 62, 85, 163, 85, 70], s.advances.map((a) => [day(a.date), a.via, a.pay_ref, a.purpose, a.given_by, inr(a.amount)]), ['', '', '', '', 'Total', inr(s.given)], 'No advances in this period.');
  return c.end();
}
module.exports = { data, csv, pdf };
