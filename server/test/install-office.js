'use strict';
// A stand-in for the Installation sheet: its real office script (Code.gs of AVIPSolarInstallCheck) on sample sites, answering over HTTP as Google does.
const http = require('http'), fs = require('fs'), path = require('path');
const rt = require('../gas/runtime');
const SCRIPT = process.env.INSTALL_SCRIPT || path.join(__dirname, '..', 'gas', 'install', 'Code.gs');
const available = () => fs.existsSync(SCRIPT);
const HEAD = {
  Sites: ['Site ID', 'Created On', 'Sales Person', 'Customer Name', 'Mobile', 'WhatsApp', 'Address', 'District', 'Latitude', 'Longitude', 'Google Map Link', 'Site Size (kW)', 'System Type', 'PM Surya Ghar App No.', 'DISCOM', 'CA No.', 'Survey By', 'Survey Date', 'Sales Note', 'Status', 'Verified By', 'Verified On', 'Manager Note', 'Dispatch Date', 'Installation Team', 'Installation Date', 'Site Incharge', 'Last Updated', 'Source', 'Sales Visit No.', 'Quoted System', 'Site Report PDF'],
  'Site Materials': ['Site ID', 'Sr. No.', 'Item', 'Make / Size', 'Unit', 'Qty Required (Sales)', 'Qty Approved (Manager)', 'Qty Dispatched', 'Dispatch Date', 'Dispatched By', 'Remarks'],
  'Serial Numbers': ['Site ID', 'Item Type', 'Make / Model', 'Serial No.', 'Label Photo Link', 'Scanned By (Dispatch)', 'Scanned On', 'Matched at Site', 'Matched By', 'Matched On'],
  'Checklist Results': ['Site ID', 'Item ID', 'Checklist Item', 'Result', 'Remark', 'Photo Link', 'Checked By', 'Checked On', 'Round'],
  Photos: ['Photo ID', 'Site ID', 'Stage', 'Photo Type', 'Drive Link', 'Latitude', 'Longitude', 'Taken On', 'Taken By', 'Linked Item ID'],
  'Pending Work': ['Site ID', 'Pending Item', 'Reason', 'Expected Date', 'Status', 'Added By', 'Added On', 'Closed On'],
  'Sign-off & QC': ['Site ID', 'Team Leader', 'Team Leader Signature Link', 'Customer Signature Link', 'Customer OTP Verified', 'Customer Demo Given', 'Submitted On', 'Report PDF Link', 'Sent to Customer On', 'QC By', 'QC Result', 'QC On', 'QC Remarks', 'Portal Upload Done', 'Portal Upload On'],
  'Dispatch Log': ['Dispatch ID', 'Site ID', 'Dispatch Date', 'Vehicle No.', 'Driver Mobile', 'Loading Photo Link', 'Dispatched By', 'Balance Pending', 'Notes'],
  'Status Log': ['Timestamp', 'Site ID', 'From Status', 'To Status', 'Changed By', 'Team', 'Note'],
  'BOM Master': ['Sr. No.', 'Section', 'Item', 'Make / Size', 'Unit', 'Default Qty (per site)', 'Serial No. Photo Needed', 'Active'],
  'Checklist Master': ['Item ID', 'Section', 'Checklist Item (App text)', 'Critical', 'Photo Needed on Not OK', 'Active'],
};
const BOM = [['1.1', 'Main equipment', 'Solar panel', '600 Wp DCR', 'Nos', 5, 'Yes'], ['1.2', 'Main equipment', 'Inverter', '3 kW', 'Nos', 1, 'Yes'], ['2.1', 'Structure', 'Structure set', 'GI', 'Set', 1, 'No'], ['3.1', 'Cables', 'DC cable', '4 sq mm', 'm', 40, 'No'], ['3.10', 'Cables', 'AC cable', '', 'm', 20, 'No'], ['4.1', 'Safety', 'Earthing kit', '', 'Nos', 3, 'No'], ['5.1', 'Other', 'Cement', '', 'Bag', 0, 'No']];

/** auth(kind, body): the login service. sites: [{ …fields, sent, serials, qc }] */
function office(auth, sites) {
  const sheets = {};
  for (const [n, h] of Object.entries(HEAD)) { sheets[n] = new rt.Sheet(n); sheets[n].data = [h.slice()]; }
  const put = (n, o) => sheets[n].data.push(HEAD[n].map((h) => (o[h] === undefined ? '' : o[h])));
  BOM.forEach((b) => put('BOM Master', { 'Sr. No.': b[0], Section: b[1], Item: b[2], 'Make / Size': b[3], Unit: b[4], 'Default Qty (per site)': b[5], 'Serial No. Photo Needed': b[6], Active: 'Yes' }));
  const link = (i) => `https://drive.google.com/file/d/1SamplePhotoFileNumber${String(i).padStart(6, '0')}/view`; let k = 0;
  for (const s of sites) {
    put('Sites', Object.assign({ 'Last Updated': new Date() }, s)); const id = s['Site ID'];
    BOM.slice(0, 6).forEach((b, i) => put('Site Materials', { 'Site ID': id, 'Sr. No.': b[0], Item: b[2], 'Make / Size': b[3], Unit: b[4], 'Qty Required (Sales)': b[5], 'Qty Dispatched': s.sent ? (s.sent === 'part' && i === 3 ? 25 : b[5]) : '' }));
    if (s.serials) ['Solar panel', 'Solar panel', 'Solar panel', 'Solar panel', 'Solar panel', 'Inverter'].slice(0, s.serials).forEach((t, i) => put('Serial Numbers', { 'Site ID': id, 'Item Type': t, 'Serial No.': `MT${id.slice(-3)}00${i + 1}`, 'Label Photo Link': link(++k), 'Matched at Site': s.qc ? 'Yes' : '' }));
    if (s.qc) {
      ['Structure tight and level', 'Earthing resistance checked', 'Inverter showing generation', 'Cables in conduit'].forEach((t, i) => put('Checklist Results', { 'Site ID': id, 'Item ID': 'C' + i, 'Checklist Item': t, Result: i === 3 ? 'Not OK' : 'OK', Remark: i === 3 ? '2 m of conduit still to be fixed' : '', Round: '1' }));
      ['Front of the house', 'Panels', 'Inverter', 'Earthing', 'Customer with system'].forEach((t, i) => put('Photos', { 'Photo ID': id + i, 'Site ID': id, Stage: 'Installation', 'Photo Type': t, 'Drive Link': link(++k), 'Taken By': 'Sanjay Kumar', 'Linked Item ID': '' }));
      put('Pending Work', { 'Site ID': id, 'Pending Item': 'Net meter', Reason: 'DISCOM visit awaited', 'Expected Date': new Date(2027, 0, 9), Status: 'Open' });
      put('Sign-off & QC', { 'Site ID': id, 'Team Leader': 'Sanjay Kumar', 'Customer Signature Link': link(++k), 'Customer Demo Given': 'Yes', 'Submitted On': new Date(), 'Portal Upload Done': 'No' });
    }
  }
  const ctx = rt.makeContext(sheets, { props: {}, journal: [] });
  ctx.authCall_ = auth;
  ctx.authUser_ = (app, d) => auth(app, 'verify', { token: d.token }).user;
  ctx.authUsers_ = (app) => auth(app, 'users', {}).users;
  rt.load(ctx, SCRIPT);
  const box = { sheets, ctx, delay: 0, calls: [], down: false };
  box.server = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => setTimeout(() => {
      if (box.down) { res.writeHead(500); return res.end('<html>error</html>'); }
      const d = JSON.parse(b); box.calls.push(d);
      res.end(JSON.stringify(rt.post(ctx, d)));
    }, box.delay));
  });
  box.key = fs.readFileSync(SCRIPT, 'utf8').match(/^const SHARED_KEY = '([^']*)'/m)[1];
  return box;
}
const base = (id, name, district, kw, type, status, sales, more) => Object.assign({ 'Site ID': id, 'Customer Name': name, Mobile: '94310' + id.slice(-5).padStart(5, '0'), WhatsApp: '94310' + id.slice(-5).padStart(5, '0'), Address: 'Ward 4, near the school', District: district, Latitude: 25.61, Longitude: 85.14, 'Google Map Link': 'https://maps.google.com/?q=25.61,85.14', 'Site Size (kW)': kw, 'System Type': type, 'PM Surya Ghar App No.': 'NP-BR-' + id.slice(-5), DISCOM: 'SBPDCL', 'CA No.': '1002' + id.slice(-5), 'Survey By': sales, 'Survey Date': new Date(2026, 11, 20), Status: status, 'Sales Person': sales }, more);
const plan = { 'Dispatch Date': new Date(2027, 0, 2), 'Installation Date': new Date(2027, 0, 4), 'Installation Team': 'Sanjay Kumar', 'Verified By': 'Neha Kumari', 'Verified On': new Date(2026, 11, 28) };
const SAMPLE = [
  base('AV-26-10001', 'Anil Kumar Sinha', 'Danapur', 3, 'On-grid', 'Submitted for Verification', 'Vikash Kumar', { 'Sales Note': 'Third-floor roof, long DC cable needed' }),
  base('AV-26-10002', 'Meena Devi', 'Bihta', 5, 'Hybrid', 'Submitted for Verification', 'Neha Kumari'),
  base('AV-26-10003', 'Rajiv Ranjan', 'Phulwari', 3, 'On-grid', 'Approved for Dispatch', 'Vikash Kumar', plan),
  base('AV-26-10004', 'Shanti Niwas', 'Khagaul', 10, 'On-grid', 'Balance Pending', 'Neha Kumari', Object.assign({ sent: 'part', serials: 6 }, plan)),
  base('AV-26-10005', 'Deepak Jha', 'Maner', 3, 'Hybrid', 'Installation Submitted', 'Vikash Kumar', Object.assign({ sent: 'all', serials: 6, qc: 1 }, plan)),
  base('AV-26-10006', 'Usha Singh', 'Naubatpur', 5, 'On-grid', 'Installation In Progress', 'Neha Kumari', Object.assign({ sent: 'all', serials: 6 }, plan)),
  base('AV-26-10007', 'Mohan Lal', 'Fatuha', 3, 'On-grid', 'Sent Back to Sales', 'Vikash Kumar', { 'Manager Note': 'Roof photo is missing' }),
  base('AV-26-10008', 'Kiran Bala', 'Patna City', 3, 'On-grid', 'Draft', 'Neha Kumari'),
  base('AV-26-10009', 'Suresh Prasad', 'Hajipur', 3, 'On-grid', 'QC Approved (Closed)', 'Vikash Kumar', Object.assign({ sent: 'all', serials: 6, qc: 1 }, plan)),
];
module.exports = { office, available, SAMPLE, base };
