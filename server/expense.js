'use strict';
// Read-only numbers for the Expense pages. The balance rules are the same as in the Expense app.
const { pool, T } = require('./db');

const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10); // India date
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** Period from the address: ?p=month|last|30|fy|all or ?from=&to=. */
function period(q) {
  const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
  const pad = (x) => String(x).padStart(2, '0');
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (isDay(q.from) && isDay(q.to) && q.from <= q.to) return { key: 'custom', from: q.from, to: q.to, label: `${q.from} to ${q.to}` };
  switch (q.p) {
    case 'last': { const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1; return { key: 'last', from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${lastDay(ly, lm)}`, label: 'Last month' }; }
    case '30': return { key: '30', from: new Date(Date.now() + 5.5 * 3600000 - 29 * 86400000).toISOString().slice(0, 10), to: t, label: 'Last 30 days' };
    case 'fy': { const fy = m >= 4 ? y : y - 1; return { key: 'fy', from: `${fy}-04-01`, to: `${fy + 1}-03-31`, label: `Financial year ${fy}-${String(fy + 1).slice(2)}` }; }
    case 'all': return { key: 'all', from: '2000-01-01', to: '2999-12-31', label: 'All time' };
    default: return { key: 'month', from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${lastDay(y, m)}`, label: 'This month' };
  }
}

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Advance position of every person, all time (a balance is not tied to a period). */
async function balances() {
  const [people] = await pool.query(`SELECT emp_id, name, team, expense_role FROM ${T('people')}`);
  const [claims] = await pool.query(`SELECT member, emp_id, amount, paid_by, status FROM ${T('exp_claims')}`);
  const [advs] = await pool.query(`SELECT member, amount FROM ${T('exp_advances')}`);
  const byKey = new Map();
  const rowFor = (name, id) => {
    let p = (id && people.find((x) => x.emp_id === id)) || people.find((x) => norm(x.name) === norm(name));
    const k = p ? p.emp_id : 'n:' + norm(name);
    if (!byKey.has(k)) byKey.set(k, { id: p ? p.emp_id : '', name: p ? p.name : String(name || '').trim(), team: p ? p.team : '', role: p ? p.expense_role : '',
      given: 0, advClaims: 0, advPending: 0, pending: 0, toReimburse: 0, reimbursed: 0 });
    return byKey.get(k);
  };
  for (const p of people) rowFor(p.name, p.emp_id);
  for (const a of advs) if (norm(a.member)) rowFor(a.member, '').given += Number(a.amount);
  for (const c of claims) {
    if (!norm(c.member) && !c.emp_id) continue;
    const r = rowFor(c.member, c.emp_id), amt = Number(c.amount), st = c.status || 'Pending';
    if (c.paid_by === 'Advance' && (st === 'Approved' || st === 'Reimbursed')) r.advClaims += amt;
    if (c.paid_by === 'Advance' && st === 'Pending') r.advPending += amt;
    if (st === 'Pending') r.pending += amt;
    if (c.paid_by === 'Self' && st === 'Approved') r.toReimburse += amt;
    if (st === 'Reimbursed') r.reimbursed += amt;
  }
  return [...byKey.values()].map((r) => Object.assign(r, { adjusted: Math.min(r.advClaims, r.given), balance: r.given - Math.min(r.advClaims, r.given) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function overview(per) {
  const range = [per.from, per.to];
  const [status] = await pool.query(`SELECT COALESCE(NULLIF(status,''),'Pending') s, COUNT(*) n, SUM(amount) amt FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? GROUP BY s`, range);
  const [cats] = await pool.query(`SELECT category, COUNT(*) n, SUM(amount) amt FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? AND status <> 'Rejected' GROUP BY category ORDER BY amt DESC`, range);
  const [members] = await pool.query(`SELECT member, COUNT(*) n, SUM(IF(status<>'Rejected',amount,0)) amt, SUM(IF(status='Pending' OR status='',amount,0)) pending
    FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? GROUP BY member`, range);
  const [[noBill]] = await pool.query(`SELECT COUNT(*) n FROM ${T('exp_claims')} WHERE date BETWEEN ? AND ? AND has_bill = 0 AND status <> 'Rejected' AND category NOT LIKE '%Own bike%' AND amount > 0`, range);
  const [[undated]] = await pool.query(`SELECT COUNT(*) n FROM ${T('exp_claims')} WHERE date IS NULL`);
  return { status, cats, members, noBill: noBill.n, undated: undated.n };
}

const CLAIM_COLS = `claim_id, date, member, emp_id, team, category, description, site, district, km, amount, pay_mode, paid_by, status, approved_by, approved_on, reimbursed_on, reimbursed_via, pay_ref, remarks, bike, via, gps_km, has_bill,
  submitted_on, CASE WHEN COALESCE(NULLIF(status,''),'Pending') = 'Pending' AND submitted_on IS NOT NULL THEN GREATEST(0, TIMESTAMPDIFF(DAY, submitted_on, CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))) END wait_days,
  CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(raw, '$."Bill Read (₹)"')), '') AS DECIMAL(12,2)) bill_read,
  COALESCE(JSON_UNQUOTE(JSON_EXTRACT(raw, '$."GPS Route"')) = 'recorded', 0) has_route`;
async function claims(per, f) {
  const where = ['(date BETWEEN ? AND ?' + (per.key === 'all' ? ' OR date IS NULL)' : ')')], args = [per.from, per.to];
  if (f.member) { where.push('member = ?'); args.push(f.member); }
  if (f.status) { where.push("COALESCE(NULLIF(status,''),'Pending') = ?"); args.push(f.status); }
  if (f.category) { where.push('category = ?'); args.push(f.category); }
  if (f.paidBy) { where.push('paid_by = ?'); args.push(f.paidBy); }
  if (f.q) { where.push('(description LIKE ? OR site LIKE ? OR district LIKE ? OR claim_id LIKE ? OR remarks LIKE ?)'); const like = '%' + f.q.replace(/[\\%_]/g, '\\$&') + '%'; args.push(like, like, like, like, like); }
  const [rows] = await pool.query(`SELECT ${CLAIM_COLS} FROM ${T('exp_claims')} WHERE ${where.join(' AND ')} ORDER BY date DESC, sheet_row DESC LIMIT 5000`, args);
  return rows;
}
/** Every claim of one person in a period: by the employee id, or by the name for old rows without one. */
async function personClaims(per, p) {
  const [rows] = await pool.query(`SELECT ${CLAIM_COLS} FROM ${T('exp_claims')} WHERE (date BETWEEN ? AND ?${per.key === 'all' ? ' OR date IS NULL' : ''}) AND ${p.id ? "(emp_id = ? OR (COALESCE(emp_id,'') = '' AND member = ?))" : 'member = ?'} ORDER BY date DESC, sheet_row DESC LIMIT 5000`, [per.from, per.to].concat(p.id ? [p.id, p.name] : [p.name]));
  return rows;
}
async function claimChoices() {
  const [m] = await pool.query(`SELECT DISTINCT member v FROM ${T('exp_claims')} WHERE member <> '' ORDER BY v`);
  const [c] = await pool.query(`SELECT DISTINCT category v FROM ${T('exp_claims')} WHERE category <> '' ORDER BY v`);
  return { members: m.map((x) => x.v), categories: c.map((x) => x.v) };
}
async function advances() {
  const [given] = await pool.query(`SELECT adv_id, date, member, amount, via, pay_ref, purpose, given_by, remarks FROM ${T('exp_advances')} ORDER BY date DESC, sheet_row DESC LIMIT 2000`);
  const [reqs] = await pool.query(`SELECT req_id, requested_on, member, amount, purpose, needed_by, pay_via, status, approved_by, paid_on, paid_by, pay_ref, adv_id FROM ${T('exp_adv_requests')} ORDER BY requested_on DESC, sheet_row DESC LIMIT 2000`);
  return { given, reqs };
}

module.exports = { period, balances, overview, claims, personClaims, claimChoices, advances, today, norm };
