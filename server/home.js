'use strict';
// The home page: what is waiting for this person, and one summary box for each part of the ERP they may open.
const { pool, T } = require('./db');
const ex = require('./expense');
const sl = require('./sales');
const devices = require('./devices');
const n = (x) => Number(x || 0);

async function data(user, gas, inv) {
  const per = ex.period({ p: 'month' });
  const out = { needs: [], boxes: [], per };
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
    out.boxes.push({ title: 'Expense', period: 'This month', stats: [[money(month.amt), 'Claimed'], [money(pend.amt), 'Waiting for approval'], [money(appr.amt), 'Approved, to settle']].concat(n(fix.c) ? [[String(n(fix.c)), 'Sent back for correction']] : []),
      links: [['/expense', 'Overview'], ['/expense/claims', 'Claims'], ['/expense/advances', 'Advances']] });
  }
  if (user.sales) {
    const scope = user.admin || user.backend ? 'all' : 'own';
    const ov = await sl.overview(per, scope);
    if (!user.backend) {
      const [[un]] = await pool.query(`SELECT COUNT(*) c FROM ${T('sales_leads')} WHERE (executive IS NULL OR executive = '') AND stage IN (?)${user.admin ? '' : ' AND franchise = 0'}`, [sl.OPEN]);
      if (n(un.c)) out.needs.push({ n: n(un.c), what: `Lead${n(un.c) === 1 ? '' : 's'} not assigned to anyone`, sub: 'Entered by the Backend Team' + (user.admin ? ' and franchisees' : ''), act: 'See leads', href: '/sales/leads?exec=' + encodeURIComponent('(not assigned)') });
      if (ov.lateActions) out.needs.push({ n: ov.lateActions, what: `Lead call${ov.lateActions === 1 ? '' : 's'} overdue`, sub: 'The call-back date has passed', act: 'See leads', href: '/sales/leads' });
    }
    out.boxes.push({ title: 'Sales', period: 'This month', stats: [[String(ov.newLeads), 'New leads'], [String(n(ov.v.n)), 'Visits and quotes'], [String(n(ov.v.conv)), 'Converted']],
      links: (user.backend ? [] : [['/sales', 'Overview']]).concat([['/sales/leads', 'Leads'], ['/sales/visits', 'Site visits'], ['/sales/leads/new', 'New lead']]) });
    let invs = [];
    try { const r = await inv('list'); if (r.ok) invs = (r.list.invoices || []).filter((x) => !x.cancelled); } catch (_) {}
    const from = Date.parse(per.from + 'T00:00:00+05:30');
    const mine = invs.filter((x) => x.date >= from);
    const stats = [[String(mine.length), user.admin ? 'Tax invoices' : 'Tax invoices you made'], [money(mine.reduce((a, x) => a + n(x.total), 0)), 'Invoiced']];
    const links = [['/sales/invoices', 'Tax invoices'], ['/sales/invoices/new', 'New tax invoice']];
    if (user.admin) {
      const [[rm]] = await pool.query(`SELECT COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at BETWEEN ? AND ?`, range);
      const [[rw]] = await pool.query(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM ${T('sales_receipts')} WHERE at >= NOW() - INTERVAL 7 DAY`);
      stats.push([money(rm.amt), 'Cash receipts']); links.push(['/sales/receipts', 'Cash receipts']);
      if (n(rw.c)) out.needs.push({ n: n(rw.c), what: `Cash receipt${n(rw.c) === 1 ? '' : 's'} made in the last 7 days`, sub: money(rw.amt) + ' in total', act: 'Open receipts', href: '/sales/receipts' });
    }
    out.boxes.push({ title: user.admin ? 'Tax invoices and receipts' : 'Tax invoices', period: 'This month', stats, links });
  }
  if (user.admin) {
    let dir = null;
    try { dir = await devices.access(gas, user, 'directory'); } catch (_) {}
    const t = await devices.table(gas, dir), st = devices.summary(t);
    if (st.attention) out.needs.push({ n: st.attention, what: `${st.attention === 1 ? 'Person has' : 'People have'} a phone to check`, sub: [st.old ? `${st.old} waiting for the app update` : '', st.off ? `${st.off} with a permission switched off` : ''].filter(Boolean).join(' · '), act: 'See phones', href: '/users?f=attention' });
    out.boxes.push({ title: 'Team and apps', period: 'Now', stats: [[String(st.people), 'People'], [String(st.disabled), 'Disabled'], [String(st.attention), 'Phones to check']],
      links: [['/users', 'Users']].concat(gas.auth.isMaster() ? [['/users/new', 'Add a person']] : []) });
  }
  out.quick = [].concat(user.sales ? [['/sales/leads/new', 'New lead'], ['/sales/invoices/new', 'New tax invoice']] : [], user.admin && gas.auth.isMaster() ? [['/users/new', 'Add a person']] : []);
  return out;
}
const money = (v) => '₹' + Math.round(n(v)).toLocaleString('en-IN');

// India time as 'YYYY-MM-DD HH:MM:SS' (the claim times are kept in India time)
function nowIst() { return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 19).replace('T', ' '); }

module.exports = { data };
