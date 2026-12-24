'use strict';
// The home page: this month's figures, what is waiting for this person, the latest quotations and money still open, by what they may see.
const { pool, T } = require('./db');
const ex = require('./expense');
const sl = require('./sales');
const devices = require('./devices');
const A = require('./accounts');
const { accounts, setWaiting } = require('./shell');
const n = (x) => Number(x || 0);

async function data(user, gas, inv) {
  const per = ex.period({ p: 'month' });
  const out = { needs: [], kpis: [], quotes: null, money: [], per }, spent = [];
  let late = 0;
  const range = [per.from + ' 00:00:00', per.to + ' 23:59:59'];
  if (user.expense) {
    const [[pend]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt, COUNT(DISTINCT member) who FROM ${T('exp_claims')} WHERE status = 'Pending' OR status = '' OR status IS NULL`);
    const [[appr]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE status = 'Approved'`);
    const [[month]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? AND status <> 'Rejected'`, [per.from, per.to]);
    const [[fix]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM ${T('exp_claims')} WHERE status = 'Correction'`);
    // claims left waiting: two days is late, a week is for the founders
    const [[lateC]] = await pool.query(`SELECT COALESCE(SUM(submitted_on <= ? - INTERVAL 2 DAY),0) d2, COALESCE(SUM(submitted_on <= ? - INTERVAL 7 DAY),0) d7 FROM ${T('exp_claims')} WHERE (status = 'Pending' OR status = '' OR status IS NULL) AND submitted_on IS NOT NULL`, [nowIst(), nowIst()]);
    if (n(lateC.d7)) out.needs.push({ n: n(lateC.d7), what: `Expense claim${n(lateC.d7) === 1 ? ' has' : 's have'} waited a week or more`, sub: 'Not approved, rejected or sent back yet', act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    else if (n(lateC.d2)) out.needs.push({ n: n(lateC.d2), what: `Expense claim${n(lateC.d2) === 1 ? ' has' : 's have'} waited 2 days or more`, sub: 'Not approved, rejected or sent back yet', act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    if (n(pend.c)) out.needs.push({ n: n(pend.c), what: `Expense claim${n(pend.c) === 1 ? '' : 's'} waiting for approval`, sub: `${money(pend.amt)} from ${n(pend.who)} ${n(pend.who) === 1 ? 'person' : 'people'}`, act: 'Review claims', href: '/expense/claims?p=all&status=Pending' });
    if (n(fix.c)) out.needs.push({ n: n(fix.c), what: `Expense claim${n(fix.c) === 1 ? '' : 's'} sent back for correction`, sub: money(fix.amt) + ', waiting for the person to correct it', act: 'See claims', href: '/expense/claims?p=all&status=Correction' });
    spent.push([money(month.amt), 'Expenses claimed']);
    out.money.push(['/expense/claims?p=all&status=Approved', 'Approved claims to settle', money(appr.amt)], ['/expense/claims?p=all&status=Pending', 'Claims waiting for approval', money(pend.amt)]);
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
    const work = [[String(ov.newLeads), 'New leads'], [String(n(ov.v.n)), 'Visits and quotes'], [String(n(ov.v.conv)), 'Converted']];
    let invs = [];
    try { const r = await inv('list'); if (r.ok) invs = (r.list.invoices || []).filter((x) => !x.cancelled); } catch (_) {}
    const from = Date.parse(per.from + 'T00:00:00+05:30');
    const mine = invs.filter((x) => x.date >= from);
    out.kpis.push([money(mine.reduce((a, x) => a + n(x.total), 0)), user.admin ? 'Project invoices' : 'Project invoices you made']);
    if (user.admin) {
      const [[rm]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at BETWEEN ? AND ?`, range);
      const [[rw]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at >= NOW() - INTERVAL 7 DAY`);
      out.kpis.push([money(rm.amt), 'Cash receipts']);
      if (n(rw.c)) out.needs.push({ n: n(rw.c), what: `Cash receipt${n(rw.c) === 1 ? '' : 's'} made in the last 7 days`, sub: money(rw.amt) + ' in total', act: 'Open receipts', href: '/sales/receipts' });
    }
    out.kpis.push(...work);
  }
  if (user.admin) {
    let dir = null;
    try { dir = await devices.access(gas, user, 'directory'); } catch (_) {}
    const t = await devices.table(gas, dir), st = devices.summary(t);
    setWaiting({ sales: late, team: st.attention });
    if (st.attention) out.needs.push({ n: st.attention, what: `${st.attention === 1 ? 'Person has' : 'People have'} a phone to check`, sub: [st.old ? `${st.old} waiting for the app update` : '', st.off ? `${st.off} with a permission switched off` : ''].filter(Boolean).join(' · '), act: 'See phones', href: '/users?f=attention' });
  }
  if (accounts(user)) {
    const o = await A.overview();
    if (!user.sales) out.kpis.push([money(o.inv.m), 'Invoiced in Accounts'], [money(o.pin.m), 'Received'], [money(o.pout.m), 'Paid out']);
    out.quotes = (await A.docs('quote')).slice(0, 5).map((r) => ({ id: r.id, number: r.number, party: r.party.name, total: money(r.total) }));
    out.money.push(['/accounts/quotes', 'Open quotations', money(o.quotes.s)], ['/accounts/parties', 'To receive from parties', money(o.receivable)]);
  }
  out.kpis.push(...spent);
  out.quick = [].concat(user.sales ? [['/sales/leads/new', 'New lead'], ['/sales/invoices/new', 'New tax invoice']] : [], accounts(user) ? [['/accounts/quotes/new', 'New quotation']] : []);
  return out;
}
const money = (v) => '₹' + Math.round(n(v)).toLocaleString('en-IN');

// India time as 'YYYY-MM-DD HH:MM:SS' (the claim times are kept in India time)
function nowIst() { return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 19).replace('T', ' '); }

module.exports = { data };
