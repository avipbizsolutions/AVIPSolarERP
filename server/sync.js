'use strict';
// Copies the Expense app's Google Sheet into the database. The sheet stays the master in Stage 1:
// every run replaces the copy completely, inside one transaction, so the dashboard never sees half a copy.
const { pool, T } = require('./db');

const s = (v, max) => { const t = v === undefined || v === null ? '' : String(v).trim(); return max ? t.slice(0, max) : t; };
const n = (v) => { const x = typeof v === 'number' ? v : Number(String(v === undefined || v === null ? '' : v).replace(/[₹,\s]/g, '')); return isFinite(x) ? x : 0; };
const nOrNull = (v) => (s(v) === '' ? null : n(v));
const dt = (v) => { const m = s(v).match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?)?/); return m ? m[1] + ' ' + (m[2] || '00:00') + ':' + (m[3] || '00') : null; };
const day = (v) => { const d = dt(v); return d ? d.slice(0, 10) : null; };

/** Sheet rows ([rowNumber, ...cells]) → objects by header; the first column with a header wins. */
function objects(tab) {
  const headers = (tab && tab.headers) || [];
  return ((tab && tab.rows) || []).map((r) => {
    const o = { _row: r[0] };
    headers.forEach((h, j) => { if (h && !(h in o)) o[h] = r[j + 1]; });
    return o;
  });
}

async function importExpense(data) {
  const claims = objects(data.claims).filter((c) => s(c['Team Member']) !== '' || s(c['Amount (₹)']) !== '');
  const advs = objects(data.advances).filter((a) => s(a['Advance ID']) !== '');
  const reqs = objects(data.requests).filter((r) => s(r['Request ID']) !== '');
  const people = (data.people || []).filter((p) => s(p.id) !== '');
  const raw = (o) => { const c = Object.assign({}, o); c['GPS Route'] = /;/.test(s(c['GPS Route'])) ? 'recorded' : ''; return JSON.stringify(c); }; // the route itself stays with the office script (large); the map page asks for it

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const t of ['exp_claims', 'exp_advances', 'exp_adv_requests', 'people']) await conn.query(`DELETE FROM ${T(t)}`);
    const ins = async (table, cols, rows) => {
      for (let i = 0; i < rows.length; i += 200) {
        await conn.query(`INSERT INTO ${T(table)} (${cols.join(',')}) VALUES ?`, [rows.slice(i, i + 200)]);
      }
    };
    const seen = new Set();
    const key = (id, row, p) => { let k = s(id, 90) || p + '-ROW-' + row; while (seen.has(p + k)) k = (k + '~').slice(0, 90); seen.add(p + k); return k; };
    await ins('people', ['emp_id', 'name', 'team', 'expense_role'], people.map((p) => [s(p.id, 40), s(p.name, 120), s(p.team, 80), s(p.role, 40)]));
    await ins('exp_claims', ['claim_id', 'sheet_row', 'date', 'member', 'emp_id', 'team', 'category', 'description', 'site', 'district', 'km', 'amount',
      'pay_mode', 'paid_by', 'status', 'approved_by', 'approved_on', 'reimbursed_on', 'reimbursed_via', 'pay_ref', 'remarks', 'submitted_on',
      'bike', 'via', 'gps_km', 'has_bill', 'raw'],
    claims.map((c) => [key(c['Claim ID'], c._row, 'c'), c._row, day(c['Date']), s(c['Team Member'], 120), s(c['Employee ID'], 40), s(c['Team'], 80),
      s(c['Category'], 120), s(c['Description / Purpose']), s(c['Customer / Site'], 200), s(c['District / Location'], 200), nOrNull(c['KM Travelled']), n(c['Amount (₹)']),
      s(c['Payment Mode'], 40), s(c['Paid By'], 40), s(c['Status'], 40) || 'Pending', s(c['Approved By'], 120), dt(c['Approved On']), day(c['Reimbursed On']),
      s(c['Reimbursed Via'], 40), s(c['Payment Reference'], 120), s(c['Remarks']), dt(c['Submitted On']), s(c['Bike'], 120), s(c['Claimed Via'], 40),
      nOrNull(c['GPS Distance (km)']), s(c['Bill Photo Link']) ? 1 : 0, raw(c)]));
    await ins('exp_advances', ['adv_id', 'sheet_row', 'date', 'member', 'amount', 'via', 'pay_ref', 'purpose', 'given_by', 'remarks', 'raw'],
      advs.map((a) => [key(a['Advance ID'], a._row, 'a'), a._row, day(a['Date']), s(a['Team Member'], 120), n(a['Amount (₹)']), s(a['Paid Via'], 40),
        s(a['Payment Reference'], 120), s(a['Purpose']), s(a['Given By'], 120), s(a['Remarks']), raw(a)]));
    await ins('exp_adv_requests', ['req_id', 'sheet_row', 'requested_on', 'member', 'emp_id', 'team', 'amount', 'purpose', 'needed_by', 'pay_via', 'status',
      'approved_by', 'approved_on', 'remarks', 'paid_on', 'paid_by', 'pay_ref', 'adv_id', 'raw'],
    reqs.map((r) => [key(r['Request ID'], r._row, 'r'), r._row, dt(r['Requested On']), s(r['Team Member'], 120), s(r['Employee ID'], 40), s(r['Team'], 80),
      n(r['Amount (₹)']), s(r['Purpose']), day(r['Needed By']), s(r['Pay Via'], 40), s(r['Status'], 40), s(r['Approved By'], 120), dt(r['Approved On']),
      s(r['Remarks']), dt(r['Paid On']), s(r['Paid By'], 120), s(r['Payment Reference'], 120), s(r['Advance ID'], 90), raw(r)]));
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return { claims: claims.length, advances: advs.length, requests: reqs.length, people: people.length };
}

async function log(source, ok, rows, message) {
  try {
    await pool.query(`INSERT INTO ${T('sync_log')} (source, at, ok, row_count, message) VALUES (?, CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), ?, ?, ?)`, [source, ok ? 1 : 0, rows, s(message, 500)]);
    await pool.query(`DELETE FROM ${T('sync_log')} WHERE at < CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') - INTERVAL 14 DAY`);
  } catch (_) {}
}

/** One pull from the Expense office script. Never throws: the result is written to sync_log. */
async function pullExpense() {
  const url = process.env.EXPENSE_ENDPOINT, key = process.env.EXPENSE_APP_KEY, syncKey = process.env.EXPENSE_SYNC_KEY;
  if (!url || !key || !syncKey) { return { ok: false, connected: false }; }
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ key, kind: 'erpExport', syncKey }), signal: AbortSignal.timeout(120000) });
    const data = JSON.parse(await res.text());
    if (!data.ok) throw new Error(data.error || 'refused');
    const c = await importExpense(data);
    await log('expense', true, c.claims + c.advances + c.requests, `${c.claims} claims, ${c.advances} advances, ${c.requests} requests`);
    return { ok: true, connected: true, counts: c };
  } catch (e) {
    await log('expense', false, 0, String((e && e.message) || e));
    return { ok: false, connected: true, error: String((e && e.message) || e) };
  }
}

async function lastSync(source) {
  const [[good]] = await pool.query(`SELECT at, message FROM ${T('sync_log')} WHERE source = ? AND ok = 1 ORDER BY id DESC LIMIT 1`, [source]);
  const [[last]] = await pool.query(`SELECT at, ok, message FROM ${T('sync_log')} WHERE source = ? ORDER BY id DESC LIMIT 1`, [source]);
  return { good: good || null, last: last || null };
}

module.exports = { importExpense, pullExpense, lastSync, log };
