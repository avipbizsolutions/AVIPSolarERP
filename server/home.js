'use strict';
// The home page, with the blocks of the phone app's Home: the figures of today, this week or this month, what is waiting for this person,
// stock, the latest quotations and money, by what they may see.
const { pool, T } = require('./db');
const ex = require('./expense');
const sl = require('./sales');
const devices = require('./devices');
const A = require('./accounts');
const { accounts, setWaiting } = require('./shell');
const n = (x) => Number(x || 0);

/** Today, this week (from Monday) or this month, as the app's Home counts them. */
function period(p) {
  const t = ex.today();
  if (p === 'today') return { key: 'today', from: t, to: t };
  if (p === 'week') { const d = new Date(t + 'T00:00:00Z'), at = (k) => new Date(d.getTime() + k * 86400000).toISOString().slice(0, 10), back = (d.getUTCDay() + 6) % 7; return { key: 'week', from: at(-back), to: at(6 - back) }; }
  return ex.period({ p: 'month' });
}
/** ₹1,95,000 below a lakh; ₹38.6 L; ₹1.42 Cr, as in the app. */
const short = (v) => { const x = n(v), cut = (y, d) => String(Number(y.toFixed(d))); return x >= 1e7 ? '₹' + cut(x / 1e7, 2) + ' Cr' : x >= 1e5 ? '₹' + cut(x / 1e5, 1) + ' L' : money(x); };
const s1 = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;

/** Stock by product group from the last stock take: the first three groups of the price list, as the app shows them. */
async function stock() {
  const ci = require('./circle'), pr = require('./prices');
  if (!(await ci.moved())) return null;
  const cur = await ci.current(); if (!cur.length) return null;
  const pub = await pr.latest(), wp = new Map(), order = [];
  for (const it of pub ? pub.data.items : []) { wp.set(it.pid, n(it.wp)); if (!order.includes(it.category)) order.push(it.category); }
  const by = new Map();
  for (const r of cur) { const k = String(r.category || 'Other'); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const pos = (k) => { const i = order.indexOf(k); return i < 0 ? 999 : i; };
  const rows = [...by.entries()].sort((a, b) => pos(a[0]) - pos(b[0])).slice(0, 3).map(([name, list]) => {
    const qty = list.reduce((a, r) => a + n(r.qty), 0), kw = Math.round(list.reduce((a, r) => a + n(r.qty) * (wp.get(r.pid) || 0), 0) / 1000);
    const low = list.some((r) => n(r.qty) > 0 && r.min_level !== null && n(r.qty) < n(r.min_level));
    return { name, sub: `${Math.round(qty).toLocaleString('en-IN')} ${list[0].unit || 'pcs'}${kw >= 1 ? ` · ${kw.toLocaleString('en-IN')} kW` : ''}`, tag: qty <= 0 ? 'Out of stock' : low ? 'Low' : 'In stock', kind: qty <= 0 ? 'Rejected' : low ? 'Pending' : 'Paid' };
  });
  const [last] = await ci.history(1);
  return { rows, out: cur.filter((r) => n(r.qty) <= 0).length, took: last ? `Last stock take ${new Date(n(last.date) + 5.5 * 3600000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}${last.by ? ', by ' + last.by : ''}` : '' };
}

async function data(user, gas, inv, p) {
  const per = period(p);
  const out = { needs: [], kpis: [], quotes: null, money: [], stock: null, per };
  let late = 0, wait = 0, toDo = 0;
  const when = { today: 'today', week: 'this week', month: 'this month' }[per.key];
  const range = [per.from + ' 00:00:00', per.to + ' 23:59:59'];
  if (user.expense) {
    const [[pend]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt, COUNT(DISTINCT member) who FROM ${T('exp_claims')} WHERE status = 'Pending' OR status = '' OR status IS NULL`);
    const [[appr]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE status = 'Approved'`);
    const [[month]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? AND status <> 'Rejected'`, [per.from, per.to]);
    const [[fix]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE status = 'Correction'`);
    // claims left waiting: two days is late, a week is for the founders
    const [[lateC]] = await pool.query(`SELECT COALESCE(SUM(submitted_on <= ? - INTERVAL 2 DAY),0) d2, COALESCE(SUM(submitted_on <= ? - INTERVAL 7 DAY),0) d7 FROM ${T('exp_claims')} WHERE (status = 'Pending' OR status = '' OR status IS NULL) AND submitted_on IS NOT NULL`, [nowIst(), nowIst()]);
    if (n(lateC.d7)) out.needs.push({ n: n(lateC.d7), what: `Expense claim${n(lateC.d7) === 1 ? ' has' : 's have'} waited a week or more`, sub: 'Not approved, rejected or sent back yet', sec: 'expense', act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    else if (n(lateC.d2)) out.needs.push({ n: n(lateC.d2), what: `Expense claim${n(lateC.d2) === 1 ? ' has' : 's have'} waited 2 days or more`, sub: 'Not approved, rejected or sent back yet', sec: 'expense', act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    if (n(pend.c)) out.needs.push({ n: n(pend.c), what: `Expense claim${n(pend.c) === 1 ? '' : 's'} waiting for approval`, sub: `${money(pend.amt)} from ${n(pend.who)} ${n(pend.who) === 1 ? 'person' : 'people'}`, sec: 'expense', act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    if (n(fix.c)) out.needs.push({ n: n(fix.c), what: `Expense claim${n(fix.c) === 1 ? '' : 's'} sent back for correction`, sub: money(fix.amt) + ', waiting for the person to correct it', sec: 'expense', act: 'See claims', href: '/expense/claims?p=all&status=Correction' });
    wait = n(pend.c);
    out.money.push([`/expense/claims?from=${per.from}&to=${per.to}`, 'Expenses claimed ' + when, money(month.amt)], ['/expense/claims?p=all&status=Approved', 'Approved claims to settle', money(appr.amt)], ['/expense/claims?p=all&status=Pending', 'Claims waiting for approval', money(pend.amt)]);
  }
  if (user.sales) {
    const scope = user.admin || user.backend ? 'all' : 'own';
    const ov = await sl.overview(per, scope);
    late = ov.lateActions;
    if (!user.backend) {
      const [[un]] = await pool.query(`SELECT COUNT(*) c FROM ${T('sales_leads')} WHERE (executive IS NULL OR executive = '') AND stage IN (?)${user.admin ? '' : ' AND franchise = 0'}`, [sl.OPEN]);
      if (n(un.c)) out.needs.push({ n: n(un.c), what: `Lead${n(un.c) === 1 ? '' : 's'} not assigned to anyone`, sub: 'Entered by the Backend Team' + (user.admin ? ' and franchisees' : ''), act: 'See leads', href: '/sales/leads?exec=' + encodeURIComponent('(not assigned)') });
      if (ov.lateActions) out.needs.push({ n: ov.lateActions, what: `Lead call${ov.lateActions === 1 ? '' : 's'} overdue`, sub: 'The call-back date has passed', act: 'See leads', href: '/sales/leads' });
    }
    const openLeads = ov.stage.filter((x) => sl.OPEN.includes(x.stage)).reduce((a, x) => a + n(x.n), 0);
    // a quotation is a visit with a price, as the app counts them
    const [[qt]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(final_price),0) amt FROM ${T('sales_visits')} WHERE final_price > 0 AND visit_date BETWEEN ? AND ?${scope === 'own' ? ' AND franchise = 0' : ''}`, [per.from, per.to]);
    out.kpis.push([String(ov.newLeads), 'New leads', `${openLeads} open now`], [String(n(qt.c)), 'Quotations', n(qt.c) ? short(qt.amt) + ' quoted' : ''],
      [String(n(ov.v.conv)), 'Orders won', n(ov.v.conv) ? short(ov.v.conv_value) : '']);
    let invs = [];
    try { const r = await inv('list'); if (r.ok) invs = (r.list.invoices || []).filter((x) => !x.cancelled); } catch (_) {}
    const from = Date.parse(per.from + 'T00:00:00+05:30'), to = Date.parse(per.to + 'T23:59:59+05:30');
    const mine = invs.filter((x) => x.date >= from && x.date <= to);
    if (!user.admin) out.kpis.push([short(mine.reduce((a, x) => a + n(x.total), 0)), 'Project invoices you made', s1(mine.length, 'invoice')]);
    else out.money.push(['/sales/invoices', 'Project invoices ' + when, money(mine.reduce((a, x) => a + n(x.total), 0))]);
    if (user.admin) {
      const [[rm]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at BETWEEN ? AND ?`, range);
      const [[rw]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at >= NOW() - INTERVAL 7 DAY`);
      out.money.push(['/sales/receipts', 'Cash receipts ' + when, money(rm.amt)]);
      if (n(rw.c)) out.needs.push({ n: n(rw.c), what: `Cash receipt${n(rw.c) === 1 ? '' : 's'} made in the last 7 days`, sub: money(rw.amt) + ' in total', act: 'Open receipts', href: '/sales/receipts' });
    }
  }
  if (user.install) {
    try { // the sites, as the app's Home counts them; Home does not wait long for the sheet
      const I = require('./installation'), d = await I.soon(user, 1500);
      if (d) {
        const x = I.summary(d.list, ex.today()), add = (k, one, many, sub, act, f) => { if (k) out.needs.push({ n: k, what: k === 1 ? one : many, sub, sec: 'install', act, href: '/installation?f=' + f }); };
        if (user.install === 'Manager') { out.install = x; toDo = x.verify + x.qc; add(x.verify, 'Site to verify', 'Sites to verify', 'Material and dates before dispatch', 'Verify', 'verify'); add(x.qc, 'Site waiting for QC', 'Sites waiting for QC', 'Submitted by the installation team', 'Check', 'qc'); }
        if (user.install === 'Sales') add(x.back, 'Site sent back to you', 'Sites sent back to you', 'Correct it and send it again', 'Open', 'action');
      }
    } catch (e) { console.error('Home installation:', String(e.message || e).slice(0, 120)); }
  }
  if (user.admin) {
    try { // the B2B tax invoices made in the app, as its Home counts them
      const b = await require('./accounts-circle').read(gas), list = b ? b.invoices.filter((x) => x.date >= per.from && x.date <= per.to) : null;
      if (list) out.kpis.push([short(list.reduce((a, x) => a + x.total, 0)), 'B2B sales', s1(list.length, 'invoice')]);
    } catch (_) {}
    try { out.stock = await stock(); } catch (e) { console.error('Home stock:', String(e.message || e).slice(0, 120)); }
    let dir = null;
    try { dir = await devices.access(gas, user, 'directory'); } catch (_) {}
    const t = await devices.table(gas, dir), st = devices.summary(t);
    setWaiting({ sales: late, expense: wait, install: toDo, team: st.attention });
    if (st.attention) out.needs.push({ n: st.attention, what: `${st.attention === 1 ? 'Person has' : 'People have'} a phone to check`, sub: [st.old ? `${st.old} waiting for the app update` : '', st.off ? `${st.off} with a permission switched off` : ''].filter(Boolean).join(' · '), act: 'See phones', href: '/users?f=attention' });
  }
  if (accounts(user)) {
    const o = await A.overview();
    if (!user.sales) {
      const sum = async (sql) => { const [[x]] = await pool.query(sql, [per.from, per.to]); return short(x.s); };
      out.kpis.push([await sum(`SELECT COALESCE(SUM(total),0) s FROM ${T('acc_docs')} WHERE kind='invoice' AND status<>'Cancelled' AND date BETWEEN ? AND ?`), 'Invoiced in Accounts'],
        [await sum(`SELECT COALESCE(SUM(amount),0) s FROM ${T('acc_payments')} WHERE dir='in' AND status<>'Cancelled' AND date BETWEEN ? AND ?`), 'Received'],
        [await sum(`SELECT COALESCE(SUM(amount),0) s FROM ${T('acc_payments')} WHERE dir='out' AND status<>'Cancelled' AND date BETWEEN ? AND ?`), 'Paid out']);
    }
    out.quotes = (await A.docs('quote')).slice(0, 5).map((r) => ({ id: r.id, number: r.number, party: r.party.name, total: money(r.total) }));
    out.money.push(['/accounts/quotes', 'Open quotations', money(o.quotes.s)], ['/accounts/parties', 'To receive from parties', money(o.receivable)]);
  }
  out.quick = [].concat(user.sales ? [['/sales/leads/new', 'New lead'], ['/sales/quote', 'Price-list quotation']] : [], accounts(user) ? [['/accounts/quotes/new', 'New quotation']] : [], user.sales ? [['/sales/invoices/new', 'New tax invoice']] : [], ['Member', 'Approver', 'Accounts', 'Admin'].includes(user.role) ? [['/expense/mine/new', 'New expense claim']] : []);
  return out;
}
const money = (v) => '₹' + Math.round(n(v)).toLocaleString('en-IN');

// India time as 'YYYY-MM-DD HH:MM:SS' (the claim times are kept in India time)
function nowIst() { return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 19).replace('T', ' '); }

module.exports = { data };
