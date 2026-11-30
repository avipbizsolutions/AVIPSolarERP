'use strict';
// Copies the Sales app's visit log sheet (leads, site visits, follow-up calls) into the database for the
// dashboard. The sheet is the master; each run replaces the copy completely, in one transaction.
const { pool, T, setting } = require('./db');
const { sales } = require('./gas/bridge');
const { log } = require('./sync');

const s = (v, max) => { const t = v === undefined || v === null ? '' : String(v).trim(); return max ? t.slice(0, max) : t; };
const nOrNull = (v) => { if (s(v) === '') return null; const x = Number(String(v).replace(/[₹,\s]/g, '')); return isFinite(x) ? x : null; };
const pad = (x) => String(x).padStart(2, '0');
const ist = (ms) => { const d = new Date(ms + 19800000); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
/** A date cell ({d: ms}), a time in ms, or text like 2026-11-29 → India date-time text, or null. */
function dt(v) {
  if (v && typeof v === 'object' && 'd' in v) return ist(v.d);
  if (typeof v === 'number') return v > 1e11 ? ist(v) : null;
  const m = s(v).match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?)?/);
  if (m) return m[1] + ' ' + (m[2] || '00:00') + ':' + (m[3] || '00');
  return /^\d{12,}$/.test(s(v)) ? ist(Number(s(v))) : null;
}
const day = (v) => { const d = dt(v); return d ? d.slice(0, 10) : null; };
// a file link is kept only if it points to this server or to Google Drive
const link = (v) => { const u = s(v, 300); return /^https:\/\/(erp\.avipsolar\.in|drive\.google\.com|docs\.google\.com)\//.test(u) ? u : null; };
const mob = (v) => s(v).replace(/\D/g, '').slice(-10);

function objects(sheet) {
  if (!sheet || !sheet.rows.length) return [];
  const headers = sheet.rows[0].map((h) => s(h));
  return sheet.rows.slice(1).map((r, i) => { const o = { _row: i + 2 }; headers.forEach((h, j) => { if (h && !(h in o)) o[h] = r[j]; }); return o; });
}

async function importSales(dump) {
  const tab = (n) => (dump.sheets || []).find((x) => x.name === n);
  const leads = objects(tab('Leads')).filter((l) => s(l['Lead ID']) !== '');
  const visits = objects(tab('Site Visits')).filter((v) => s(v['Visit No']) !== '');
  const receipts = objects(tab('Receipts')).filter((r) => s(r['Receipt No']) !== '');
  const calls = objects(tab('Follow-ups')).filter((c) => s(c['Visit No']) !== '' || s(c['Customer']) !== '');
  // who is a franchisee: from the team directory sent with the copy; if it did not come, the last known list
  let fr;
  if (Array.isArray(dump.people)) { fr = dump.people.filter((p) => s(p.role) === 'Franchisee').map((p) => mob(p.mobile)).filter(Boolean); await setting('sales_franchisees', JSON.stringify(fr)).catch(() => {}); }
  else { try { fr = JSON.parse((await setting('sales_franchisees')) || '[]'); } catch (_) { fr = []; } }
  const isFr = (m) => (fr.includes(mob(m)) ? 1 : 0);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const t of ['sales_leads', 'sales_visits', 'sales_followups', 'sales_receipts']) await conn.query(`DELETE FROM ${T(t)}`);
    const ins = async (table, cols, rows) => { for (let i = 0; i < rows.length; i += 200) await conn.query(`INSERT INTO ${T(table)} (${cols.join(',')}) VALUES ? ON DUPLICATE KEY UPDATE sheet_row = VALUES(sheet_row)`, [rows.slice(i, i + 200)]); };
    await ins('sales_leads', ['lead_id', 'sheet_row', 'created', 'customer', 'mobile', 'area', 'monthly_bill', 'source', 'referred_by', 'type', 'finance', 'notes', 'stage', 'lost_reason', 'executive', 'exec_mobile',
      'next_action', 'next_action_at', 'visit_at', 'visit_no', 'updated', 'created_by', 'franchise'],
    leads.map((l) => [s(l['Lead ID'], 60), l._row, dt(l['Created']), s(l['Customer'], 160), mob(l['Mobile']), s(l['Area'], 200), s(l['Monthly Bill'], 40), s(l['Source'], 80), s(l['Referred By'], 160), s(l['Type'], 60),
      s(l['Finance'], 60), s(l['Notes']), s(l['Stage'], 40) || 'New', s(l['Lost Reason'], 200), s(l['Executive'], 120), mob(l['Exec Mobile']), s(l['Next Action'], 200), dt(l['Next Action At']), dt(l['Visit At']),
      s(l['Visit No'], 60), dt(l['Updated']), s(l['Created By'], 120), isFr(l['Exec Mobile'])]));
    await ins('sales_visits', ['visit_no', 'sheet_row', 'received', 'visit_date', 'executive', 'exec_mobile', 'customer', 'whatsapp', 'address', 'district', 'funding', 'system_type', 'system_name', 'kwp', 'list_price',
      'discount', 'final_price', 'lead_status', 'next_followup', 'followup_note', 'calls', 'last_call', 'has_quote', 'has_report', 'site_notes', 'quote_url', 'report_url', 'quick', 'franchise'],
    visits.map((v) => [s(v['Visit No'], 60), v._row, dt(v['Received']), day(v['Visit Date']), s(v['Sales Executive'], 120), mob(v['Exec Mobile']), s(v['Customer'], 160), mob(v['WhatsApp']), s(v['Address']), s(v['District'], 120),
      s(v['Funding'], 60), s(v['System Type'], 60), s(v['System'], 200), nOrNull(v['kWp']), nOrNull(v['List Price']), nOrNull(v['Discount']), nOrNull(v['Final Price']), s(v['Lead Status'], 40) || 'Open',
      day(v['Next Follow-up']), s(v['Follow-up Note']), nOrNull(v['Calls']), s(v['Last Call']), s(v['Quotation PDF']) ? 1 : 0, s(v['Site Report PDF']) ? 1 : 0, s(v['Site Notes']), link(v['Quotation PDF']), link(v['Site Report PDF']), /Quotation from price list/i.test(s(v['Site Notes'])) ? 1 : 0, isFr(v['Exec Mobile'])]));
    for (let i = 0; i < calls.length; i += 200) {
      await conn.query(`INSERT INTO ${T('sales_followups')} (received, call_time, visit_no, executive, customer, result, note, next_followup, lead_status) VALUES ?`,
        [calls.slice(i, i + 200).map((c) => [dt(c['Received']), s(c['Call Time'], 60), s(c['Visit No'], 60), s(c['Sales Executive'], 120), s(c['Customer'], 160), s(c['Result'], 120), s(c['Note']), day(c['Next Follow-up']), s(c['Lead Status'], 40)])]);
    }
    await ins('sales_receipts', ['receipt_no', 'sheet_row', 'received', 'at', 'customer', 'mobile', 'address', 'amount', 'towards', 'visit_no', 'remarks', 'received_by', 'receiver_mobile', 'receiver_role'],
      receipts.map((r) => [s(r['Receipt No'], 60), r._row, dt(r['Received']), dt(r['Date']), s(r['Customer'], 160), mob(r['Mobile']), s(r['Address']), nOrNull(r['Amount']) || 0, s(r['Towards'], 80), s(r['Visit No'], 60),
        s(r['Remarks']), s(r['Received By'], 120), mob(r['Receiver Mobile']), s(r['Receiver Role'], 40)]));
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return { leads: leads.length, visits: visits.length, calls: calls.length };
}

/** One pull from the visit log sheet. Never throws: the result is written to sync_log. */
async function pullSales() {
  if (!sales.ready()) return { ok: false, connected: false };
  try {
    const c = await importSales(await sales.ask('erpDump', { tabs: ['Leads', 'Site Visits', 'Follow-ups'] }, 180000));
    await log('sales', true, c.leads + c.visits + c.calls, `${c.leads} leads, ${c.visits} site visits, ${c.calls} follow-up calls`);
    return { ok: true, connected: true, counts: c };
  } catch (e) {
    await log('sales', false, 0, String((e && e.message) || e));
    return { ok: false, connected: true, error: String((e && e.message) || e) };
  }
}

module.exports = { importSales, pullSales, dt };
