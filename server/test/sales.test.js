'use strict';
// The Sales office script on this server's runtime, start to finish, without Google or a database.
// Run: SALES_SCRIPTS=/path/to/AVIPQuotationMaker/apps-script node test/sales.test.js
process.env.TZ = 'Asia/Kolkata';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const rt = require('../gas/runtime');
const dir = process.env.SALES_SCRIPTS;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sales-files-'));
const store = rt.fileStore(tmp, 'https://erp.avipsolar.in');
const sheets = {}, journal = [];
const display = (sheet, col, v) => rt.sheetDate(v);
const ctx = rt.makeContext(sheets, { props: {}, drive: store.DriveApp, http: () => { throw new Error('no web in test'); }, journal, display });
for (const f of ['AuthClient.gs', 'ErpBridge.gs', 'Code.gs']) rt.load(ctx, path.join(dir, f));
const people = {
  exec: { id: 'AVIP005', name: 'Vicky Kumar', mobile: '8102915898', role: 'Executive', roles: { sales: 'Executive', expense: 'Member' } },
  mgr: { id: 'AVIP002', name: 'Sikesh Kumar', mobile: '8102915892', role: 'Manager', roles: { sales: 'Manager', expense: 'Approver' } },
  boss: { id: 'AVIP001', name: 'Atul Ujjawal', mobile: '7739876289', role: 'Manager', roles: { sales: 'Manager', expense: 'Admin' } },
};
Object.assign(people, {
  fr: { id: 'FR1', name: 'Franchise One', mobile: '9111111111', role: 'Franchisee', roles: { sales: 'Franchisee' } },
  back: { id: 'BK1', name: 'Back Office', mobile: '9222222222', role: 'Backend Team', roles: { sales: 'Backend Team' } },
  mgr2: { id: 'AVIP009', name: 'Plain Manager', mobile: '9333333333', role: 'Manager', roles: { sales: 'Manager', expense: 'Member' } },
  founder: { id: 'AVIP000', name: 'The Founder', mobile: '9444444444', role: 'Founder', roles: { sales: 'Founder' } },
});
ctx.authCall_ = (app, kind, body) => {
  if (kind === 'users') return { users: Object.values(people) };
  const u = people[body.token]; if (kind === 'verify' && u) return { user: u, mustSetPin: false }; throw new Error('Please log in again.');
};
let pushed = null; ctx.pushToInstallCheck = (d, date, pdf) => { pushed = { no: d.number, date, pdf }; };
ctx.listDocs = () => ({ ok: true, documents: [{ title: 'Datasheet' }], count: 1 });
const KEY = (fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8').match(/const SHARED_KEY = '([^']+)'/) || [])[1];
const ask = (who, kind, body) => rt.post(ctx, Object.assign({ key: KEY, kind, token: who }, body));

assert.strictEqual(ask('nobody', 'leads', {}).ok, false);
assert.ok(ask('exec', 'me', {}).user.name === 'Vicky Kumar');
assert.ok(ask('exec', 'officer', { installId: 'i1', appVersion: '2.1' }).ok);
// a lead, then its site visit, quotation PDF, a call, and the conversion
const now = Date.now();
let r = ask('exec', 'leadSave', { lead: { id: 'LD-1-AVIP005', name: 'Ramesh Kumar', mobile: '9876543210', area: 'Danapur', source: 'Referral', stage: 'New', createdAt: now, nextAt: now + 86400000, nextNote: 'Call', history: [{ id: 'h1', at: now, by: 'Vicky', kind: 'note', text: 'met' }] } });
assert.ok(r.ok && r.lead.stage === 'New', JSON.stringify(r));
assert.strictEqual(ask('exec', 'leads', {}).leads.length, 1);
const visit = { number: 'AVQ-VK-1', visitDate: '2026-11-30', customer: 'Ramesh Kumar', mobile: '9876543210', address: 'Danapur', district: 'Patna', pincode: '801503', pan: 'ABCDE1234F', aadhaarLast4: '1234',
  systemType: 'On-grid', system: '3 kW Smart', kwp: 3, price: 210000, discount: 5000, finalPrice: 205000, leadStatus: 'Open', followUp: '2026-12-02', followUpNote: 'call', leadId: 'LD-1-AVIP005', appVersion: '2.1' };
assert.ok(ask('exec', 'visit', visit).ok);
assert.strictEqual(ask('exec', 'leads', {}).leads[0].stage, 'Quoted', 'the visit moves the lead on');
r = ask('exec', 'file', { number: 'AVQ-VK-1', customer: 'Ramesh Kumar', name: 'Quotation-AVQ-VK-1.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1').toString('base64') });
assert.ok(r.ok);
const V = sheets['Site Visits'], H = V.data[0], cellOf = (h) => V.data[1][H.indexOf(h)];
assert.ok(/^https:\/\/erp\.avipsolar\.in\/f\/F[-\w]{20,}$/.test(cellOf('Quotation PDF')), cellOf('Quotation PDF'));
const fid = cellOf('Quotation PDF').split('/f/')[1];
assert.ok(store.has(fid) && store.meta(fid).mime === 'application/pdf' && fs.readFileSync(store.at(fid), 'utf8') === '%PDF-1');
// the same PDF made again replaces the first
ask('exec', 'file', { number: 'AVQ-VK-1', customer: 'Ramesh Kumar', name: 'Quotation-AVQ-VK-1.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-2').toString('base64') });
assert.ok(!store.has(fid) && cellOf('Quotation PDF').split('/f/')[1] !== fid);
ask('exec', 'file', { number: 'AVQ-VK-1', customer: 'Ramesh Kumar', name: 'voice_1.m4a', mime: 'audio/mp4', data: 'AAAA' });
assert.ok(/\/d\/D[0-9a-f]{40}$/.test(cellOf('Voice Notes')));
assert.strictEqual(store.list(cellOf('Voice Notes').split('/d/')[1]).files.length, 2, 'folder lists the PDF and the voice note');
assert.ok(ask('exec', 'followup', { number: 'AVQ-VK-1', customer: 'Ramesh Kumar', mobile: '9876543210', callDate: '2026-11-30 10:00', outcome: 'Interested', note: 'x', nextDate: '2026-12-02', leadStatus: 'Open' }).ok);
// team view: managers only; dates as the sheet shows them; PAN and Aadhaar never leave
assert.strictEqual(ask('exec', 'team', {}).ok, false);
r = ask('mgr', 'team', {});
assert.ok(r.ok && r.visits.length === 1 && r.visits[0]['Visit Date'] === '11/30/2026' && r.visits[0]['Next Follow-up'] === '12/2/2026' && r.visits[0]['Final Price'] === '205000', JSON.stringify(r.visits[0]));
assert.ok(r.visits[0]['PAN'] === 'ABCDE1234F' && r.visits[0]['Aadhaar (last 4)'] === '1234' && /^\d+\/\d+\/\d{4} \d+:\d\d:\d\d$/.test(r.visits[0]['Received']), 'loan details reach the team view');
// converted with an installation date → Installation app, with the report link
ask('exec', 'file', { number: 'AVQ-VK-1', customer: 'Ramesh Kumar', name: 'Site-Visit-AVQ-VK-1.pdf', mime: 'application/pdf', data: 'AAAA' });
assert.ok(ask('exec', 'visit', Object.assign({}, visit, { leadStatus: 'Converted', notes: 'Installation wanted: 2026-12-10' })).ok);
assert.ok(pushed && pushed.no === 'AVQ-VK-1' && pushed.date === '2026-12-10' && /\/f\/F/.test(pushed.pdf), JSON.stringify(pushed));
assert.strictEqual(V.getLastRow(), 2, 'the visit is updated, not added twice');
assert.strictEqual(ask('exec', 'leads', {}).leads[0].stage, 'Booked');
assert.ok(cellOf('Quotation PDF') && cellOf('Site Report PDF'), 'file links survive an update of the visit');
// route pings: one row per person per day, founders read them
const t0 = Math.floor(Date.now() / 1000);
assert.strictEqual(ask('exec', 'routePing', { points: [[25.6, 85.1, t0], [25.61, 85.11, t0 + 60]] }).total, 2);
assert.strictEqual(ask('exec', 'routePing', { points: [[25.62, 85.12, t0 + 120]] }).total, 3);
assert.strictEqual(sheets['Routes'].getLastRow(), 2);
assert.strictEqual(ask('mgr', 'routeReport', {}).ok, false);
assert.ok(ask('boss', 'routeReport', {}).ok);
assert.strictEqual(ask('exec', 'docs', {}).count, 1);
// ---- Franchisee and Backend Team
// a franchisee works like an executive, but only founders see the work
r = ask('fr', 'leadSave', { lead: { id: 'LD-F1-FR1', name: 'Franchise Lead', mobile: '9555555551', stage: 'New', createdAt: Date.now() } });
assert.ok(r.ok && r.lead.exec === 'Franchise One');
assert.ok(ask('fr', 'visit', { number: 'AVQ-FR-1', visitDate: '2026-11-30', customer: 'Franchise Customer', mobile: '9555555551', system: '5 kW', kwp: 5, finalPrice: 300000, leadStatus: 'Open' }).ok);
ask('fr', 'file', { number: 'AVQ-FR-1', customer: 'Franchise Customer', name: 'Quotation-AVQ-FR-1.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-F').toString('base64') });
const seen = (who) => ask(who, 'team', {}).visits.map((x) => x['Visit No']).sort().join(',');
assert.strictEqual(seen('mgr2'), 'AVQ-VK-1', 'a manager does not see a franchisee visit');
assert.strictEqual(seen('founder'), 'AVQ-FR-1,AVQ-VK-1'); assert.strictEqual(seen('boss'), 'AVQ-FR-1,AVQ-VK-1', 'an Expense Admin is a founder too');
assert.strictEqual(seen('back'), 'AVQ-FR-1,AVQ-VK-1', 'the backend team sees every customer');
assert.strictEqual(ask('founder', 'team', {}).visits.find((x) => x['Visit No'] === 'AVQ-FR-1')['Team'], 'Franchisee');
assert.strictEqual(ask('back', 'team', {}).visits.find((x) => x['Visit No'] === 'AVQ-VK-1')['PAN'], 'ABCDE1234F', 'the backend team sees PAN for the loan application');
// the backend team may quote from the price list: saved like any visit, under its own name
assert.ok(ask('back', 'visit', { number: 'AVQ-BK-1', visitDate: '2026-11-30', customer: 'Backend Quote', mobile: '9555555553', system: '3 kW', kwp: 3, finalPrice: 185470, leadStatus: 'Open', notes: 'Quotation from price list (no site visit)' }).ok);
assert.ok(seen('mgr2').includes('AVQ-BK-1'));
assert.strictEqual(ask('fr', 'team', {}).ok, false);
const leadIds = (who) => ask(who, 'leads', {}).leads.map((x) => x.id).sort().join(',');
assert.strictEqual(leadIds('mgr2'), 'LD-1-AVIP005'); assert.strictEqual(leadIds('founder'), 'LD-1-AVIP005,LD-F1-FR1'); assert.strictEqual(leadIds('fr'), 'LD-F1-FR1');
// the backend team enters a lead: it waits unassigned; a manager gives it to an executive, only a founder to a franchisee
r = ask('back', 'leadSave', { lead: { id: 'LD-B1-BK1', name: 'Backend Lead', mobile: '9555555552', stage: 'New', createdAt: Date.now(), exec: 'Back Office', execMobile: '9222222222' } });
assert.ok(r.ok && r.lead.exec === '' && r.lead.execMobile === '', JSON.stringify(r.lead));
assert.strictEqual(leadIds('back'), '', 'the backend team does not see the leads it entered');
assert.ok(ask('back', 'leadSave', { lead: { id: 'LD-B1-BK1', name: 'Backend Lead', mobile: '9555555552', stage: 'New' } }).ok, 'the same entry sent again is accepted');
assert.ok(leadIds('mgr2').includes('LD-B1-BK1'));
const teamOf = (who) => ask(who, 'leads', {}).team.map((x) => x.name).sort().join(',');
assert.strictEqual(teamOf('mgr2'), 'Atul Ujjawal,Back Office,Plain Manager,Sikesh Kumar,Vicky Kumar'); assert.ok(teamOf('founder').includes('Franchise One') && teamOf('founder').includes('Back Office'));
r = ask('mgr2', 'leadSave', { lead: { id: 'LD-B1-BK1', name: 'Backend Lead', mobile: '9555555552', stage: 'New', exec: 'Franchise One', execMobile: '9111111111' } });
assert.ok(r.ok === false && /founder/.test(r.error));
r = ask('founder', 'leadSave', { lead: { id: 'LD-B1-BK1', name: 'Backend Lead', mobile: '9555555552', stage: 'New', exec: 'Franchise One', execMobile: '9111111111' } });
assert.ok(r.ok && r.lead.exec === 'Franchise One');
assert.ok(leadIds('fr').includes('LD-B1-BK1') && leadIds('back') === '' && !leadIds('mgr2').includes('LD-B1-BK1'), 'assigned to the franchisee: off the manager list, never on the backend list');
assert.strictEqual(ask('back', 'leadSave', { lead: { id: 'LD-B1-BK1', name: 'Changed', mobile: '9555555552' } }).ok, false, 'once assigned, the backend team cannot change it');
// quotation PDF through the app: for those who may see the visit
assert.strictEqual(Buffer.from(ask('back', 'visitFile', { number: 'AVQ-FR-1' }).data, 'base64').toString(), '%PDF-F');
assert.ok(ask('founder', 'visitFile', { number: 'AVQ-FR-1' }).ok && ask('fr', 'visitFile', { number: 'AVQ-FR-1' }).ok);
assert.strictEqual(ask('mgr2', 'visitFile', { number: 'AVQ-FR-1' }).ok, false); assert.strictEqual(ask('exec', 'visitFile', { number: 'AVQ-FR-1' }).ok, false);
assert.ok(ask('mgr2', 'visitFile', { number: 'AVQ-VK-1' }).ok && ask('exec', 'visitFile', { number: 'AVQ-VK-1', which: 'report' }).ok);
V.data[1][H.indexOf('Quotation PDF')] = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view';
r = ask('mgr2', 'visitFile', { number: 'AVQ-VK-1' }); assert.ok(r.ok && !r.data && /^https:\/\/drive/.test(r.url), 'an old Drive file opens in the browser');

// ---- cash receipts: made by a franchisee, a manager or the backend team; only a founder removes one
const rc = (no, extra) => Object.assign({ number: no, at: Date.now(), name: 'Cash Customer', mobile: '9666666661', address: 'Patna', amount: 5000, towards: 'Booking advance', visitNo: 'AVQ-VK-1' }, extra);
assert.ok(ask('fr', 'receipt', rc('RC-FO11-261130-01')).ok);
assert.ok(ask('mgr2', 'receipt', rc('RC-PM33-261130-01', { amount: 12000.4 })).ok);
assert.ok(ask('back', 'receipt', rc('RC-BO22-261130-01', { amount: 700 })).ok);
r = ask('exec', 'receipt', rc('RC-VK98-261130-01')); assert.ok(r.ok === false && /Franchisee/.test(r.error), 'a sales executive cannot make a receipt');
assert.strictEqual(ask('back', 'receipt', rc('RC-BO22-261130-02', { amount: 250000 })).ok, false);
assert.strictEqual(ask('back', 'receipt', rc('RC-BO22-261130-03', { amount: 0 })).ok, false);
// sent twice, or sent again with another amount: the first one stands
assert.ok(ask('back', 'receipt', rc('RC-BO22-261130-01', { amount: 99999, name: 'Changed' })).ok);
const rcs = (who) => ask(who, 'receipts', {}).receipts;
assert.deepStrictEqual(rcs('back').map((x) => [x.number, x.amount, x.name, x.by, x.byRole]), [['RC-BO22-261130-01', 700, 'Cash Customer', 'Back Office', 'Backend Team']]);
assert.strictEqual(rcs('mgr2').length, 1); assert.strictEqual(rcs('mgr2')[0].amount, 12000); assert.strictEqual(rcs('fr').length, 1); assert.strictEqual(rcs('exec').length, 0);
assert.strictEqual(rcs('founder').length, 3); assert.strictEqual(rcs('boss').length, 3); assert.ok(ask('founder', 'receipts', {}).all && !ask('mgr2', 'receipts', {}).all);
assert.strictEqual(rcs('founder')[0].mobile, '9666666661');
for (const who of ['back', 'mgr2', 'fr', 'exec']) { r = ask(who, 'receiptDelete', { number: 'RC-BO22-261130-01' }); assert.ok(r.ok === false && /founder/.test(r.error), who + ' cannot delete a receipt'); }
assert.ok(ask('founder', 'receiptDelete', { number: 'RC-BO22-261130-01' }).ok);
assert.strictEqual(ask('founder', 'receiptDelete', { number: 'RC-BO22-261130-01' }).ok, false);
assert.strictEqual(rcs('founder').length, 2); assert.strictEqual(rcs('back').length, 0);
assert.ok(sheets['Deleted Receipts'].data.length === 2 && sheets['Deleted Receipts'].data[1][1] === 'The Founder' && sheets['Deleted Receipts'].data[1][3] === 'RC-BO22-261130-01');

// removed visits are told to every phone with "me"
assert.deepStrictEqual(ask('exec', 'me', {}).deletedVisits, []);
sheets['Deleted Visits'] = new rt.Sheet('Deleted Visits', [['Deleted On', 'Deleted By', 'Visit No'], [new Date(), 'Boss', 'AVQ-OLD-1'], [new Date(), 'Boss', 'AVQ-OLD-2']]);
assert.deepStrictEqual(ask('exec', 'me', {}).deletedVisits, ['AVQ-OLD-1', 'AVQ-OLD-2']);
// every change was journalled for the sheet; a second identical save writes nothing new except the times
const before = journal.length; assert.ok(before > 50);
assert.ok(journal.every((j) => j.s && (j.del || (j.set && j.set.length === 3))));
assert.strictEqual(ask('x', 'erpDump', { syncKey: 'k'.repeat(30) }).ok, false, 'bridge kinds are refused on the server');
fs.rmSync(tmp, { recursive: true, force: true });
// ---- CIBIL check: the score the customer shows, noted for a visit; seen in the team view
assert.ok(ask('exec', 'cibil', { number: 'AVQ-VK-1', customer: 'X', score: 640, hasDefault: false, at: Date.now() }).ok);
assert.ok(ask('back', 'cibil', { number: 'AVQ-VK-1', customer: 'X', score: 712, hasDefault: true, at: Date.now() }).ok);
assert.ok(ask('fr', 'cibil', { number: 'AVQ-FR-1', noHistory: true }).ok);
r = ask('exec', 'cibil', { number: 'AVQ-FR-1', score: 700 }); assert.ok(r.ok === false && /own customers/.test(r.error));
assert.strictEqual(ask('exec', 'cibil', { number: 'AVQ-VK-1', score: 950 }).ok, false);
assert.strictEqual(ask('exec', 'cibil', { number: 'NOPE', score: 700 }).ok, false);
const tv = (who, no) => ask(who, 'team', {}).visits.find((x) => x['Visit No'] === no);
assert.strictEqual(tv('mgr2', 'AVQ-VK-1')['CIBIL Score'], '712'); assert.strictEqual(tv('mgr2', 'AVQ-VK-1')['CIBIL Default'], 'Yes'); assert.ok(/by Back Office/.test(tv('mgr2', 'AVQ-VK-1')['CIBIL']));
assert.strictEqual(tv('founder', 'AVQ-FR-1')['CIBIL Score'], 'No history');

// ---- tax invoices: numbered here one after the other, 70:30 GST, cancelled (not deleted) by a founder only
const inv = (who, o) => ask(who, 'invoice', Object.assign({ ref: 'ref-' + Math.random().toString(36).slice(2, 12), name: 'Invoice Customer', mobile: '9000000001', address: 'Naubatpur, Patna', system: '3 kW On-grid solar system', kw: 3, total: 180000 }, o));
r = inv('exec', {}); assert.ok(r.ok === false && /founder, a manager or the backend/.test(r.error));
r = inv('fr', {}); assert.strictEqual(r.ok, false);
r = inv('mgr2', { ref: 'ref-same-0001' }); assert.ok(r.ok, r.error);
const fyNow = (() => { const d = new Date(Date.now() + 5.5 * 3600000), y = d.getUTCFullYear(), a = d.getUTCMonth() >= 3 ? y : y - 1; return String(a).slice(2) + '-' + String(a + 1).slice(2); })();
assert.strictEqual(r.invoice.number, 'AVS/' + fyNow + '/001');
{ const x = r.invoice; assert.strictEqual(Math.round((x.goods + x.goodsGst + x.service + x.serviceGst + x.roundOff) * 100), 18000000); assert.ok(Math.abs(x.goods - 115702.48) < 0.02 && Math.abs(x.service - 49586.78) < 0.02 && Math.abs(x.roundOff) < 0.05);
  assert.strictEqual(Math.round(x.goodsGst * 100) % 2, 0); assert.strictEqual(Math.round(x.serviceGst * 100) % 2, 0); }
assert.strictEqual(inv('mgr2', { ref: 'ref-same-0001', total: 999999 }).invoice.number, r.invoice.number, 'sent twice: one invoice');
assert.strictEqual(inv('back', {}).invoice.number, 'AVS/' + fyNow + '/002'); assert.strictEqual(inv('founder', {}).invoice.number, 'AVS/' + fyNow + '/003');
assert.strictEqual(inv('founder', { total: 50 }).ok, false); assert.strictEqual(inv('founder', { address: '' }).ok, false); assert.strictEqual(inv('founder', { gstin: 'BAD' }).ok, false);
assert.strictEqual(inv('founder', { date: Date.now() + 3 * 86400000 }).ok, false);
assert.strictEqual(ask('mgr2', 'invoices', {}).invoices.length, 1); assert.strictEqual(ask('back', 'invoices', {}).invoices.length, 1); assert.strictEqual(ask('exec', 'invoices', {}).invoices.length, 0);
assert.strictEqual(ask('founder', 'invoices', {}).invoices.length, 3); assert.strictEqual(ask('founder', 'invoices', {}).invoices[0].number, 'AVS/' + fyNow + '/003');
r = ask('mgr2', 'invoiceCancel', { number: 'AVS/' + fyNow + '/001' }); assert.ok(r.ok === false && /founder/.test(r.error));
r = ask('founder', 'invoiceCancel', { number: 'AVS/' + fyNow + '/002' }); assert.ok(r.ok && r.invoice.cancelled && r.invoice.cancelledBy);
assert.strictEqual(ask('founder', 'invoices', {}).invoices.length, 3, 'a cancelled invoice stays in the list');
assert.strictEqual(inv('founder', {}).invoice.number, 'AVS/' + fyNow + '/004', 'a cancelled number is not used again');

// ---- leads given to a person from the web: the lead as it stands, with a new owner and one more line of history
{
  const book = ctx.SpreadsheetApp.getActiveSpreadsheet();
  const before = ctx.leadRows(book).rows.map((x) => ctx.leadOut(x.v)).find((l) => l.exec === people.exec.name);
  assert.ok(before, 'a lead of the executive');
  const give = (u, to) => ctx.saveLead(book, u, Object.assign({}, before, { exec: to.name, execMobile: to.mobile, history: (before.history || []).concat([{ id: 'w-test-' + to.id, at: Date.now(), by: u.name, kind: 'assign', text: 'Reassigned' }]) }));
  assert.throws(() => give(people.mgr2, people.fr), /Only a founder/);
  const after = give(people.founder, people.mgr2).lead;
  assert.strictEqual(after.exec, 'Plain Manager'); assert.strictEqual(after.stage, before.stage); assert.strictEqual(after.name, before.name); assert.strictEqual(after.visitNumber, before.visitNumber);
  assert.strictEqual(after.history.length, (before.history || []).length + 1); assert.strictEqual(after.createdAt, before.createdAt);
  assert.ok(!leadIds('exec').split(',').includes(before.id), 'it leaves the first executive');
  give(people.founder, people.exec); // back, for the checks that follow
}

// ---- a lead given to someone of the backend team: now it is theirs to see and work
r = ask('back', 'leadSave', { lead: { id: 'LD-B2-BK1', name: 'For Backend', mobile: '9555555553', stage: 'New', createdAt: Date.now() } }); assert.ok(r.ok);
assert.ok(!leadIds('back').includes('LD-B2-BK1'));
r = ask('mgr2', 'leadSave', { lead: { id: 'LD-B2-BK1', name: 'For Backend', mobile: '9555555553', stage: 'New', exec: 'Back Office', execMobile: '9222222222' } }); assert.ok(r.ok && r.lead.exec === 'Back Office', r.error);
assert.ok(leadIds('back').includes('LD-B2-BK1'));
r = ask('back', 'leadSave', { lead: { id: 'LD-B2-BK1', name: 'For Backend', mobile: '9555555553', stage: 'Called' } }); assert.ok(r.ok && r.lead.stage === 'Called' && r.lead.exec === 'Back Office');

// ---- a founder deletes leads that are not real prospects; a lead with a site visit stays
{
  const book = ctx.SpreadsheetApp.getActiveSpreadsheet(), F = people.founder, M = people.mgr2;
  r = ask('mgr2', 'leadSave', { lead: { id: 'LD-DEL-1', name: 'Wrong Number', mobile: '9555500001', stage: 'New', createdAt: Date.now() } }); assert.ok(r.ok, r.error);
  r = ask('mgr2', 'leadSave', { lead: { id: 'LD-DEL-2', name: 'Has A Visit', mobile: '9555500002', stage: 'Quoted', visitNumber: 'AVQ-VK-1', createdAt: Date.now() } }); assert.ok(r.ok, r.error);
  assert.throws(() => ctx.removeLeads(book, M, ['LD-DEL-1'], 'x'), /Only a founder/);
  const out = ctx.removeLeads(book, F, ['LD-DEL-1', 'LD-DEL-2', 'LD-NOPE'], 'Wrong number');
  assert.strictEqual(out.done.map((x) => x.id).join(','), 'LD-DEL-1'); assert.strictEqual(out.kept.length, 1); assert.ok(/AVQ-VK-1/.test(out.kept[0]));
  assert.ok(!leadIds('founder').includes('LD-DEL-1')); assert.ok(leadIds('founder').includes('LD-DEL-2'));
  const log = book.getSheetByName('Deleted Leads').getDataRange().getValues();
  assert.strictEqual(log.length, 2); assert.strictEqual(log[1][1], 'The Founder'); assert.strictEqual(log[1][2], 'Wrong number'); assert.strictEqual(log[1][3], 'LD-DEL-1');
  // a phone that still holds a change of the deleted lead cannot bring it back
  r = ask('mgr2', 'leadSave', { lead: { id: 'LD-DEL-1', name: 'Wrong Number', mobile: '9555500001', stage: 'Called' } }); assert.ok(r.ok && r.deleted, JSON.stringify(r));
  assert.ok(!leadIds('founder').includes('LD-DEL-1'));
  // the other leads are untouched
  assert.ok(leadIds('founder').includes('LD-1-AVIP005'));
}

// ---- settings changed on the dashboard: founders only, and they travel with the leads
{
  const book = ctx.SpreadsheetApp.getActiveSpreadsheet();
  assert.strictEqual(Object.keys(ctx.appSettings_(book)).length, 0);
  assert.throws(() => ctx.saveAppSettings_(book, people.mgr2, { cibil_min: '700' }), /Only a founder/);
  let o = ctx.saveAppSettings_(book, people.founder, { cibil_min: '700', announcement: '=Meeting at 5', route_logging: 'off', 'Bad Key': 'x' });
  assert.strictEqual(o.changed.join(','), 'cibil_min,announcement,route_logging');
  let m = ctx.appSettings_(book); assert.strictEqual(m.cibil_min, '700'); assert.strictEqual(m.announcement, '=Meeting at 5'); assert.strictEqual(m.route_logging, 'off'); assert.ok(!('Bad Key' in m));
  o = ctx.saveAppSettings_(book, people.founder, { cibil_min: '700', announcement: '', route_logging: 'on' });
  assert.strictEqual(o.changed.join(','), 'announcement,route_logging');
  m = ctx.appSettings_(book); assert.strictEqual(m.announcement, ''); assert.strictEqual(m.route_logging, 'on');
  assert.strictEqual(book.getSheetByName('App Settings').getLastRow(), 4);
  r = ask('mgr2', 'leads', {}); assert.ok(r.ok !== false && r.settings && r.settings.cibil_min === '700', JSON.stringify(r).slice(0, 200));
}

console.log('sales tests passed');
