'use strict';
// Read-only numbers for the Sales pages.
const { pool, T } = require('./db');
const { today } = require('./expense');

const STAGES = ['New', 'Called', 'Visit booked', 'Quoted', 'Negotiation', 'Booked', 'Lost'];
const OPEN = ['New', 'Called', 'Visit booked', 'Quoted', 'Negotiation'];

/** Whose work: 'own' = the company's own team, 'fr' = franchisees (founders only), anything else = everyone. */
const scopeSql = (scope) => (scope === 'own' ? ' AND franchise = 0' : scope === 'fr' ? ' AND franchise = 1' : '');

async function overview(per, scope) {
  const S = scopeSql(scope);
  const range = [per.from + ' 00:00:00', per.to + ' 23:59:59'], days = [per.from, per.to], t = today();
  const [stage] = await pool.query(`SELECT stage, COUNT(*) n FROM ${T('sales_leads')} WHERE 1=1${S} GROUP BY stage`);
  const [[newLeads]] = await pool.query(`SELECT COUNT(*) n FROM ${T('sales_leads')} WHERE created BETWEEN ? AND ?${S}`, range);
  const [source] = await pool.query(`SELECT COALESCE(NULLIF(source,''),'(not given)') source, COUNT(*) n, SUM(stage='Booked') booked, SUM(stage='Lost') lost FROM ${T('sales_leads')} WHERE created BETWEEN ? AND ?${S} GROUP BY 1 ORDER BY n DESC`, range);
  const [[v]] = await pool.query(`SELECT COUNT(*) n, COALESCE(SUM(kwp),0) kwp, COALESCE(SUM(final_price),0) value, SUM(lead_status='Converted') conv, COALESCE(SUM(IF(lead_status='Converted',final_price,0)),0) conv_value,
    COALESCE(SUM(IF(lead_status='Converted',kwp,0)),0) conv_kwp, SUM(lead_status='Lost') lost, COALESCE(SUM(quick),0) quick FROM ${T('sales_visits')} WHERE visit_date BETWEEN ? AND ?${S}`, days);
  const [[due]] = await pool.query(`SELECT COUNT(*) n, SUM(next_followup < ?) overdue FROM ${T('sales_visits')} WHERE lead_status = 'Open' AND next_followup IS NOT NULL AND next_followup <= ?${S}`, [t, t]);
  const [[act]] = await pool.query(`SELECT COUNT(*) n FROM ${T('sales_leads')} WHERE stage IN (?) AND next_action_at IS NOT NULL AND next_action_at < ?${S}`, [OPEN, t + ' 00:00:00']);
  const [[calls]] = await pool.query(`SELECT COUNT(*) n FROM ${T('sales_followups')} f WHERE f.received BETWEEN ? AND ?${scope === 'own' || scope === 'fr' ? ` AND ${scope === 'fr' ? '' : 'NOT '}EXISTS (SELECT 1 FROM ${T('sales_visits')} v WHERE v.visit_no = f.visit_no AND v.franchise = 1)` : ''}`, range);
  // per executive: period activity, plus what is waiting on them today
  const [ev] = await pool.query(`SELECT executive, COUNT(*) visits, COALESCE(SUM(final_price),0) value, SUM(lead_status='Converted') conv, COALESCE(SUM(IF(lead_status='Converted',final_price,0)),0) conv_value FROM ${T('sales_visits')} WHERE visit_date BETWEEN ? AND ?${S} GROUP BY executive`, days);
  const [el] = await pool.query(`SELECT executive, COUNT(*) leads FROM ${T('sales_leads')} WHERE created BETWEEN ? AND ?${S} GROUP BY executive`, range);
  const [ec] = await pool.query(`SELECT f.executive, COUNT(*) calls FROM ${T('sales_followups')} f WHERE f.received BETWEEN ? AND ?${scope === 'own' || scope === 'fr' ? ` AND ${scope === 'fr' ? '' : 'NOT '}EXISTS (SELECT 1 FROM ${T('sales_visits')} v WHERE v.visit_no = f.visit_no AND v.franchise = 1)` : ''} GROUP BY f.executive`, range);
  const [ed] = await pool.query(`SELECT executive, COUNT(*) due FROM ${T('sales_visits')} WHERE lead_status = 'Open' AND next_followup IS NOT NULL AND next_followup <= ?${S} GROUP BY executive`, [t]);
  const [eo] = await pool.query(`SELECT executive, COUNT(*) open FROM ${T('sales_leads')} WHERE stage IN (?)${S} GROUP BY executive`, [OPEN]);
  const people = new Map();
  const row = (name) => { const k = String(name || '').trim() || '(not assigned)'; if (!people.has(k)) people.set(k, { name: k, leads: 0, visits: 0, value: 0, conv: 0, conv_value: 0, calls: 0, due: 0, open: 0 }); return people.get(k); };
  for (const r of ev) Object.assign(row(r.executive), { visits: Number(r.visits), value: Number(r.value), conv: Number(r.conv), conv_value: Number(r.conv_value) });
  for (const r of el) row(r.executive).leads = Number(r.leads);
  for (const r of ec) row(r.executive).calls = Number(r.calls);
  for (const r of ed) row(r.executive).due = Number(r.due);
  for (const r of eo) row(r.executive).open = Number(r.open);
  return { stage, newLeads: Number(newLeads.n), source, v, due: { n: Number(due.n), overdue: Number(due.overdue || 0) }, lateActions: Number(act.n), calls: Number(calls.n),
    people: [...people.values()].sort((a, b) => b.visits - a.visits || b.leads - a.leads || a.name.localeCompare(b.name)) };
}

const like = (q) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
/** The conditions of a leads list; the stage is left out for the counts above the list. */
function leadWhere(f, noStage) {
  const where = ['1=1' + scopeSql(f.scope)], args = [];
  if (noStage) { /* every stage */ } else if (f.stage === 'Call') { where.push('stage IN (?) AND ((next_action_at IS NOT NULL AND next_action_at <= ?) OR (stage = ? AND next_action_at IS NULL))'); args.push(OPEN, today() + ' 23:59:59', 'New'); } else if (f.stage === 'Open') { where.push('stage IN (?)'); args.push(OPEN); } else if (f.stage) { where.push('stage = ?'); args.push(f.stage); }
  if (f.exec === '(not assigned)') where.push("(executive IS NULL OR executive = '')"); else if (f.exec) { where.push('executive = ?'); args.push(f.exec); }
  if (f.source) { where.push('source = ?'); args.push(f.source); }
  if (f.from) { where.push('created >= ?'); args.push(f.from + ' 00:00:00'); }
  if (f.to) { where.push('created <= ?'); args.push(f.to + ' 23:59:59'); }
  if (f.q) { where.push('(customer LIKE ? OR mobile LIKE ? OR area LIKE ? OR notes LIKE ? OR lead_id LIKE ?)'); const l = like(f.q); args.push(l, l, l, l, l); }
  return [where.join(' AND '), args];
}
async function leads(f) {
  const [where, args] = leadWhere(f);
  const [rows] = await pool.query(`SELECT * FROM ${T('sales_leads')} WHERE ${where} ORDER BY ${f.stage === 'Call' ? 'COALESCE(next_action_at, created) ASC' : 'COALESCE(updated, created) DESC'} LIMIT 5000`, args);
  return rows;
}
/** How many leads of the same list stand at each stage, all together, and how many wait for a call today. */
async function stageCounts(f) {
  const [where, args] = leadWhere(f, true), [rows] = await pool.query(`SELECT stage, COUNT(*) n FROM ${T('sales_leads')} WHERE ${where} GROUP BY stage`, args), out = { All: 0, Open: 0 };
  for (const r of rows) { out[r.stage] = Number(r.n); out.All += Number(r.n); if (OPEN.includes(r.stage)) out.Open += Number(r.n); }
  const [w2, a2] = leadWhere(Object.assign({}, f, { stage: 'Call' })), [[c]] = await pool.query(`SELECT COUNT(*) n FROM ${T('sales_leads')} WHERE ${w2}`, a2); out.Call = Number(c.n);
  return out;
}
async function visits(f) {
  const where = ['1=1' + scopeSql(f.scope)], args = [];
  if (f.kind === 'quote') where.push('quick = 1'); else if (f.kind === 'visit') where.push('quick = 0');
  if (f.status === 'Due') { where.push("lead_status = 'Open' AND next_followup IS NOT NULL AND next_followup <= ?"); args.push(today()); } else if (f.status) { where.push('lead_status = ?'); args.push(f.status); }
  if (f.exec) { where.push('executive = ?'); args.push(f.exec); }
  if (f.from) { where.push('visit_date >= ?'); args.push(f.from); }
  if (f.to) { where.push('visit_date <= ?'); args.push(f.to); }
  if (f.q) { where.push('(customer LIKE ? OR whatsapp LIKE ? OR address LIKE ? OR district LIKE ? OR visit_no LIKE ? OR system_name LIKE ?)'); const l = like(f.q); args.push(l, l, l, l, l, l); }
  const [rows] = await pool.query(`SELECT * FROM ${T('sales_visits')} WHERE ${where.join(' AND ')} ORDER BY ${f.status === 'Due' ? 'next_followup ASC' : 'visit_date DESC, sheet_row DESC'} LIMIT 5000`, args);
  return rows;
}
async function choices(scope) {
  const S = scopeSql(scope);
  const [e] = await pool.query(`SELECT executive v FROM ${T('sales_leads')} WHERE executive <> ''${S} UNION SELECT executive FROM ${T('sales_visits')} WHERE executive <> ''${S} ORDER BY 1`);
  const [s] = await pool.query(`SELECT DISTINCT source v FROM ${T('sales_leads')} WHERE source <> '' ORDER BY 1`);
  return { execs: e.map((x) => x.v), sources: s.map((x) => x.v) };
}

/** Cash receipts: all of them, or with f.mine those one person made. */
async function receipts(f) {
  const where = ['1=1'], args = [];
  if (f.from) { where.push('at >= ?'); args.push(f.from + ' 00:00:00'); }
  if (f.to) { where.push('at <= ?'); args.push(f.to + ' 23:59:59'); }
  if (f.mine) { where.push('receiver_mobile = ?'); args.push(f.mine); }
  if (f.by) { where.push('received_by = ?'); args.push(f.by); }
  if (f.q) { where.push('(customer LIKE ? OR mobile LIKE ? OR receipt_no LIKE ? OR visit_no LIKE ?)'); const l = like(f.q); args.push(l, l, l, l); }
  const [rows] = await pool.query(`SELECT * FROM ${T('sales_receipts')} WHERE ${where.join(' AND ')} ORDER BY at DESC, sheet_row DESC LIMIT 5000`, args);
  const [by] = await pool.query(`SELECT DISTINCT received_by v FROM ${T('sales_receipts')} WHERE received_by <> '' ORDER BY 1`);
  return { rows, people: by.map((x) => x.v) };
}
async function receipt(no) { const [[r]] = await pool.query(`SELECT * FROM ${T('sales_receipts')} WHERE receipt_no = ?`, [no]); return r || null; }

module.exports = { overview, leads, stageCounts, visits, choices, receipts, receipt, STAGES, OPEN };
