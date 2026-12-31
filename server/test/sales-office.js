'use strict';
// Sample Sales office for the tests of the web pages: people, leads and a published price list, put in the database as the office scripts keep them.
const fs = require('fs'), path = require('path'), db = require('../db'), rt = require('../gas/runtime');
const { T, pool } = db, dir = (n) => path.join(__dirname, '../gas', n);
const available = () => ['sales/Code.gs', 'sales/AuthClient.gs', 'sales/ErpBridge.gs'].every((f) => fs.existsSync(dir(f)));
const PEOPLE = [['E2', 'Asha Founder', 'Founder', 'Admin'], ['E3', 'Neha Manager', 'Manager', 'Approver'], ['E4', 'Accounts Person', '', 'Accounts'], ['E5', 'Back Office', 'Backend Team', 'Member'], ['E6', 'Vikash Kumar', 'Sales Executive', 'Member'], ['E7', 'Franchise One', 'Franchisee', 'Member']]
  .map(([id, name, sales, expense]) => ({ id, name, sales, expense, mobile: '900000000' + id.slice(1) }));
const LEAD = ['Lead ID', 'Created', 'Customer', 'Mobile', 'Area', 'Monthly Bill', 'Source', 'Referred By', 'Type', 'Finance', 'Notes', 'Stage', 'Lost Reason', 'Executive', 'Exec Mobile', 'Next Action', 'Next Action At', 'Visit At', 'Visit Address', 'Visit Location', 'Visit No', 'Updated', 'Created By', 'History'];
const USER = ['Employee ID', 'Name', 'Mobile', 'Designation', 'Team', 'Status', 'Sales App Role', 'Installation App Role', 'Expense App Role', 'Solar Circle Role', 'PIN', 'PIN Salt', 'Must Set PIN', 'Failed Attempts', 'Locked Until', 'Device ID', 'Last Login', 'PIN Set On'];
const col = (name, wp, n, inv, price, off, more) => ({ name, cells: ['Waaree TOPCon', '30 Years', String(wp), String(n), inv, '10 Years'].concat(more || [], ['APL Apollo', String(wp * n), String(price), String(off)]) });
const tab = (cols, more) => ({ cols: cols.map((c) => ({ name: c.name })), rows: ['Panel Brand', 'Panel Warranty', 'DCR Panel Wattage', 'No. of Panels', 'Inverter Brand and Specification', 'Inverter Warranty'].concat(more || [], ['Structure', 'Total Panel Wattage', 'Best Price (GST Included)', 'Maximum Discount']).map((label, i) => ({ label, cells: cols.map((c) => c.cells[i]) })) });
const PRICES = { tabs: { ONGRID: tab([col('3 kW Saathi', 625, 5, 'Microtek 3 kW', 200580, 5000), col('3 kW Smart', 545, 6, 'Deye 3 kW', 215000, 0), col('5 kW Executive', 625, 8, 'Deye 5 kW', 325000, 10000)]), HYBRID: tab([col('5 kW Smart', 625, 8, 'Deye 5 kW hybrid', 480000, 0, ['Deye 100 AH, 51.2 V', '10 Years'])], ['Lithium Battery', 'Battery Warranty']) } };

/** now: ms. Leads: LD-1 Sita (New, nobody), L2 Ramesh (Quoted, Vikash), L3 Anil (visit booked tomorrow 11 AM, Vikash), L4 of a franchisee, L5 lost, L6 with the back office. */
async function seed(now) {
  const H = 3600000, D = 24 * H, day = Math.floor((now + 5.5 * H) / D) * D - 5.5 * H, d = (t) => new Date(t), h = (kind, text, at) => JSON.stringify([{ id: 'h' + at, at, by: 'Vikash Kumar', kind, text }]);
  const lead = (id, name, mob, area, bill, src, stage, o) => { o = o || {}; const p = PEOPLE.find((x) => x.name === o.exec); return [id, d(o.created || now - D), name, mob, area, bill, src, '', 'Home', o.fin || 'Loan', o.notes || '', stage, o.lost || '', p ? p.name : '', p ? p.mobile : '', o.next || '', o.nextAt ? d(o.nextAt) : '', o.visit ? d(o.visit) : '', o.addr || '', '', '', d(o.upd || now - 2 * H), o.by || 'Back Office', o.hist || '[]']; };
  const sheets = { Leads: [LEAD,
    lead('LD-1', 'Sita Devi', '9431000001', 'Bihta', '2800', 'Ad Campaign', 'New', { upd: now - H }), lead('LD-2', 'Ramesh <b>Kumar', '9431000002', 'Danapur', '3500', 'Referral', 'Quoted', { exec: 'Vikash Kumar', next: 'Decides after the bank visit', nextAt: now - 5 * H, hist: h('call', 'Call: interested', now - D) }),
    lead('LD-3', 'Anil Kumar', '9431000003', 'Hajipur', '4200', 'Walk-in', 'Visit booked', { exec: 'Vikash Kumar', visit: day + D + 11 * H, addr: 'Near the college gate', hist: h('visit', 'Visit booked', now - D) }), lead('LD-4', 'Franchise Lead', '9431000004', 'Gaya', '', 'Referral', 'Called', { exec: 'Franchise One' }),
    lead('LD-5', 'Mohan Lal', '9431000005', 'Patna', '1200', 'Cold Calling', 'Lost', { exec: 'Neha Manager', lost: 'Price high' }), lead('LD-6', 'Usha Singh', '9431000006', 'Phulwari', '3100', 'Ad Campaign', 'Called', { exec: 'Back Office', next: 'Call back', nextAt: day + D + 10 * H })] };
  const put = async (table, name, rows) => { for (let i = 0; i < rows.length; i++) await pool.query(`INSERT INTO ${T(table)} (sheet, row_no, cells) VALUES (?, ?, ?)`, [name, i + 1, JSON.stringify(rt.encodeRow(rows[i]))]); };
  for (const t of ['sales_rows', 'auth_rows', 'sales_webquotes', 'sales_systems']) await pool.query(`DELETE FROM ${T(t)}`);
  await put('sales_rows', 'Leads', sheets.Leads);
  await put('auth_rows', 'Users', [USER].concat(PEOPLE.map((p) => [p.id, p.name, p.mobile, '', 'Team', 'Active', p.sales, '', p.expense, '', '#' + 'a'.repeat(40), 'salt', false, 0, '', '', '', ''])));
  await put('auth_rows', 'Login Log', [['Time', 'Mobile', 'App', 'Result', 'Device', 'Version']]);
  await pool.query(`INSERT INTO ${T('sales_systems')} (kind, at, by_name, data) VALUES ('pub', UTC_TIMESTAMP(), 'x', ?)`, [JSON.stringify(PRICES)]);
  for (const [k, v] of [['auth_master', 'server'], ['auth_secret', 'sek-1234567890'], ['auth_server_key', 'avk_test'], ['sales_master', 'server']]) await db.setting(k, v);
}
module.exports = { available, seed, PEOPLE, PRICES };
