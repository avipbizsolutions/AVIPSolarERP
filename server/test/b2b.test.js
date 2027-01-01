'use strict';
// The working pages of B2B on sample data: a stock count (start, check, submit, sent twice, someone else counting), the statement, installers and transporters,
// payment and cancelling of an app invoice by the app's real office script, and who may do what. No link to Google or to the real records. Needs the database (test tables).
// Run: node server/test/b2b.test.js (skips itself when the office script is not in gas/circle)
process.env.TZ = 'Asia/Kolkata'; process.env.TABLE_PREFIX = 'tst_b_';
require('../env');
const assert = require('assert'), fs = require('fs'), path = require('path'), { Readable } = require('stream'), { Worker } = require('worker_threads');
const db = require('../db'), B = require('../b2b'), R = require('../b2b-routes'), ci = require('../circle'), v = require('../views'), shell = require('../shell'), DIR = path.join(__dirname, '../gas/circle'), { T, pool } = db;
if (!fs.existsSync(path.join(DIR, 'Code.gs'))) { console.log('b2b pages test: skipped (office script not here)'); process.exit(0); }

const ITEMS = [['Solar Panels', 'Microtek', '625 Wp DCR Panel', '625 Wp', '18', 'Per Wp', '625', ''], ['Solar Panels', 'Microtek', '625 Wp DCR Panel pallet', '625 Wp', '17', 'Per Wp', '625', 'Pallet'], ['Inverters', 'Microtek', '3 kW <On-grid>', '3 kW', '15000', 'Per Unit', '', ''], ['Cables', 'Polycab', 'DC cable 6 mm', '', '48', 'Per Unit', '', ''], ['Solar Panels', 'Waaree', '545 Wp Panel', '', '', 'Per Wp', '545', '']]
  .map(([category, brand, product, spec, rate, rate_basis, wp, pack]) => ({ pid: category + ' | ' + product, category, brand, product, spec, rate, rate_basis, wp, pack, unit: category === 'Cables' ? 'm' : 'pcs', in_stock: 1, gst: '5', min_qty: '1' }));
const PEOPLE = [['E1', 'Asha Founder', 'Founder'], ['E2', 'Neha Manager', 'Sales Manager'], ['E3', 'Amit Accounts', 'Accountant'], ['E4', 'Ravi Seller', 'Sales Executive'], ['E5', 'Dev Dispatch', 'Dispatch'], ['E6', 'Nobody Here', '']].map(([id, name, role]) => ({ id, name, role, mobile: '90000000' + id.slice(1).padStart(2, '0') }));

(async () => {
  await db.dropAll(); await db.migrate(); await db.setting('circle_moved_at', String(Date.now())); await db.setting('circle_dir_at', String(Date.now())); await db.setting('circle_master', 'server');
  await pool.query(`INSERT INTO ${T('price_publish')} (at, by_name, n_changes, data) VALUES (UTC_TIMESTAMP(), 'x', 0, ?)`, [JSON.stringify({ items: ITEMS, hsn: [{ category: 'Solar Panels', word: '', code: '8541' }, { category: 'Inverters', word: '', code: '8504' }, { category: 'Inverters', word: 'hybrid', code: '9999' }] })]);
  await pool.query(`INSERT INTO ${T('stock_current')} (pid, category, product, unit, qty, min_level, last_counted, by_name) VALUES (?,?,?,?,?,?,?,?), (?,?,?,?,?,?,?,?)`, [ITEMS[0].pid, 'Solar Panels', 'x', 'pcs', 40, 50, Date.now() - 9e7, 'Dev', ITEMS[2].pid, 'Inverters', 'x', 'pcs', 0, null, Date.now() - 9e7, 'Dev']);
  const INV = fs.readFileSync(path.join(DIR, 'Code.gs'), 'utf8').match(/const INVOICE_COLS = (\[[\s\S]*?\]);/)[1], cols = Function('return ' + INV)(), row = (no, total) => cols.map((c) => ({ 'Invoice No': no, 'Invoice Date': { d: Date.now() }, Status: 'Issued', Customer: 'New <Solar>', Mobile: '9822222222', 'Invoice Total': total, 'Amount Received': 0, Balance: total, 'Payment Status': 'Unpaid' }[c] ?? ''));
  for (const [i, r] of [cols, row('BSC/26-27/0001', 1180), row('BSC/26-27/0002', 500)].entries()) await pool.query(`INSERT INTO ${T('circle_rows')} (sheet, row_no, cells) VALUES ('Tax Invoices', ?, ?)`, [i + 1, JSON.stringify(r)]);
  const w = new Worker(path.join(__dirname, '../gas/worker.js'), { workerData: { app: 'circle', scriptDir: DIR, testUser: { id: 'X', name: 'X', mobile: '9', roles: {} }, localUrl: 'http://127.0.0.1:9', testProps: { SAATHI_SECRET: 's'.repeat(72), ERP_CIRCLE_KEY: 'k'.repeat(48), ERP_CIRCLE_ON: '1' } } }), wait = new Map(); let k = 0;
  w.on('message', (m) => { const f = wait.get(m.id); wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m.result); });
  const ask = (m) => new Promise((ok, no) => { assert.ok(!('id' in m)); wait.set(++k, [ok, no]); w.postMessage(Object.assign({ id: k }, m)); }); await ask({ type: 'load' });
  const gas = { circle: { admin: ask }, expense: { admin: async (m) => { assert.deepStrictEqual(m, { type: 'roster', app: 'circle' }); return { ok: true, people: PEOPLE }; } } };
  const login = async (id) => { const p = PEOPLE.find((x) => x.id === id), u = { id, name: p.name, role: 'Member', salesRole: '', csrf: 'c', admin: p.role === 'Founder' }; u.circle = await B.role(gas, u); return u; };
  const [F, M, A, E, D, N] = await Promise.all(PEOPLE.map((p) => login(p.id)));
  async function call(user, url, form) {
    const u = new URL(url, 'http://x'), out = {}, req = Readable.from(form ? [Buffer.from(new URLSearchParams(Object.assign({ csrf: 'c' }, form)).toString())] : []); req.method = form ? 'POST' : 'GET'; req.headers = {};
    await R.handle({ req, res: {}, p: u.pathname, q: Object.fromEntries(u.searchParams), user, v, gas, sameSite: () => true, raw: async (r) => { const a = []; for await (const c of r) a.push(c); return Buffer.concat(a).toString(); },
      send: (_, code, b, type, extra) => Object.assign(out, { code, body: Buffer.isBuffer(b) ? b : String(b), type, extra }), go: (_, to) => Object.assign(out, { to }) });
    return out;
  }
  const bad = (r, re) => { assert.strictEqual(r.code, 409, JSON.stringify(r).slice(0, 300)); assert.ok(re.test(r.body), (r.body.match(/role="alert">.{0,200}/) || [r.body.slice(-500)])[0]); }, codes = async (user, ...urls) => { const o = []; for (const u of urls) o.push((await call(user, u)).code); return o.join(); };
  const doIt = (user, what, o) => call(user, '/b2b/stock/do', Object.assign({ what }, o)), qtyNow = async (i) => { const [[r]] = await pool.query(`SELECT qty FROM ${T('stock_current')} WHERE pid = ?`, [ITEMS[i].pid]); return r ? Number(r.qty) : null; };

  { // who sees what
    const all = ['/b2b/stock', '/b2b/installers', '/b2b/transporters', '/circle/invoices', '/b2b/stock/statement.csv'];
    assert.deepStrictEqual([await codes(F, ...all), await codes(M, ...all), await codes(A, ...all), await codes(E, ...all), await codes(D, ...all), await codes(N, ...all)], ['200,200,200,200,200', '200,200,200,200,200', '200,200,200,403,200', '200,200,200,403,403', '200,403,200,403,200', '403,403,403,403,403']);
    const f = (await call(F, '/b2b/stock')).body, m = (await call(M, '/b2b/stock')).body, e = (await call(E, '/b2b/stock')).body;
    assert.ok(f.includes('₹4,50,000') && f.includes('3 kW &lt;On-grid&gt;') && !f.includes('pallet') && f.includes('Minimum levels'), 'a founder sees the value; pallets are not counted'); assert.ok(!m.includes('4,50,000') && m.includes('<b>40</b>') && m.includes('Start a count')); assert.ok(!e.includes('<b>40</b>') && !e.includes('Start a count') && e.includes('Low'), 'a sales executive sees only Low, Out or In stock');
    assert.ok((await call(F, '/b2b/stock?show=Out')).body.includes('On-grid') && !(await call(F, '/b2b/stock?show=Out')).body.includes('625 Wp DCR'));
    const menu = (u) => v.layout({ tab: '/', title: 'x', body: '<h1>x</h1>', user: u, quiet: true }); assert.ok(menu(D).includes('/b2b/transporters') && !menu(D).includes('/b2b/installers') && !menu(N).includes('/b2b/')); void shell;
  }
  { // a count: started, checked, corrected, submitted once
    assert.strictEqual((await call(M, '/b2b/stock/count')).to, '/b2b/stock'); assert.strictEqual((await doIt(E, 'start')).code, 403); assert.strictEqual((await doIt(M, 'start')).to, '/b2b/stock/count');
    bad(await doIt(A, 'start'), /Neha Manager is already counting/); bad(await doIt(A, 'force'), /already counting/);
    const s = await call(M, '/b2b/stock/count'), no = s.body.match(/name="no" value="([^"]+)"/)[1], ids = [...s.body.matchAll(/name="p_(\d+)" value="([^"]+)"/g)]; assert.ok(/^SC-\d{6}-\d{4}W[0-9A-F]{4}$/.test(no), no); assert.strictEqual(ids.length, 4);
    const at = (i) => ids.find((x) => x[2] === ITEMS[i].pid.replace(/</g, '&lt;').replace(/>/g, '&gt;'))[1], sheet = (o) => Object.assign({ no, n: '4' }, Object.fromEntries(ITEMS.flatMap((it, i) => (i === 1 ? [] : [['p_' + at(i), it.pid]]))), o);
    bad(await doIt(M, 'review', sheet({})), /Nothing is counted/); bad(await doIt(M, 'review', sheet({ ['q_' + at(0)]: '4o' })), /is not a quantity/); bad(await doIt(M, 'submit', sheet({ ['q_' + at(0)]: '-3' })), /is not a quantity/); bad(await doIt(M, 'review', sheet({ ['n_' + at(0)]: 'broken' })), /note without a quantity/);
    const typed = sheet({ ['q_' + at(0)]: '1,038', ['n_' + at(0)]: '2 broken', ['q_' + at(2)]: '0', ['q_' + at(3)]: '12.5' }), r = await doIt(M, 'review', typed); assert.ok(r.code === 200 && r.body.includes('3 of 4') && r.body.includes('+998') && r.body.includes('Not counted (1)') && r.body.includes('first count')); assert.strictEqual(await qtyNow(0), 40, 'nothing is saved by looking');
    const back = await doIt(M, 'edit', typed); assert.ok(back.body.includes('value="1,038"') && back.body.includes('value="2 broken"') && back.body.includes(no) && back.body.includes('data-fresh=""'));
    assert.strictEqual((await doIt(M, 'submit', Object.assign({ csrf: 'no' }, typed))).code, 403); bad(await doIt(A, 'submit', typed), /Neha Manager is counting now/);
    assert.strictEqual((await doIt(M, 'submit', typed)).to, `/b2b/stock/past?id=${no}&m=sent`); assert.strictEqual((await doIt(M, 'submit', typed)).to, `/b2b/stock/past?id=${no}&m=sent`, 'sent twice');
    assert.deepStrictEqual([await qtyNow(0), await qtyNow(2), await qtyNow(3), await qtyNow(4)], [1038, 0, 12.5, null]); const c = await ci.countDetail(no); assert.ok(c.items.length === 3 && c.items[0].last === 40 && c.items[0].diff === 998 && c.items[0].note === '2 broken'); assert.ok((await call(M, '/b2b/stock/past?id=' + no)).body.includes('2 broken'));
    const [[mn]] = await pool.query(`SELECT min_level FROM ${T('stock_current')} WHERE pid = ?`, [ITEMS[0].pid]); assert.strictEqual(Number(mn.min_level), 50, 'the minimum level stays');
    bad(await doIt(M, 'submit', sheet({ no: 'SC-270101-0000WAAAA', ['q_' + at(0)]: '1' })), /not open any more/);
    // a founder takes over; the other person's count is dropped
    await doIt(A, 'start'); assert.ok((await call(F, '/b2b/stock')).body.includes('Start a new count anyway')); await doIt(M, 'cancel'); assert.strictEqual((await ci.stockStatus({ circle: 'Founder' })).draft.by, 'Amit Accounts', 'only the counter or a founder drops it'); assert.strictEqual((await doIt(F, 'force')).to, '/b2b/stock/count'); assert.strictEqual((await doIt(F, 'cancel')).to, '/b2b/stock?m=dropped'); assert.strictEqual((await ci.stockStatus({ circle: 'Founder' })).draft, null);
    // the statement
    const f = await call(F, '/b2b/stock/statement.csv'), a = await call(A, '/b2b/stock/statement.csv?count=' + no); assert.ok(f.body.startsWith('\ufeff') && f.body.includes(',11250,11677500,') && f.body.includes('"8541"')); assert.ok(!/Rate|11250/.test(a.body) && a.body.includes(',1038,40,998,'), a.body);
    for (const u of ['', '?values=no', '?count=' + no]) { const p = await call(F, '/b2b/stock/statement.pdf' + u); assert.ok(p.type === 'application/pdf' && p.body.slice(0, 4).toString() === '%PDF'); } assert.strictEqual((await call(F, '/b2b/stock/statement.pdf?count=SC-NONE')).code, 404);
    assert.strictEqual(B.hsnOf([{ category: 'Inverters', word: 'hybrid', code: '9' }, { category: 'inverters', word: '', code: '8' }], 'Inverters', 'Deye Hybrid 5 kW'), '9');
  }
  { // installers and transporters
    const add = (u, kind, o) => call(u, '/b2b/' + kind, Object.assign({ id: '', name: 'ravi kumar', phone: '98765 43210', location: 'danapur' }, o));
    bad(await add(E, 'installers', {}), /cannot do this/); bad(await add(A, 'installers', { phone: '123' }), /10-digit/); assert.strictEqual((await add(A, 'installers', { area: 'Patna' })).to, '/b2b/installers?m=added'); bad(await add(M, 'installers', { name: 'Other' }), /already in the list as ravi kumar/);
    await add(M, 'transporters', { vehicleType: 'pickup', vehicleNo: 'br 01 ga 1234' }); const t = (await call(D, '/b2b/transporters?q=BR01')).body; assert.ok(t.includes('Ravi Kumar') && t.includes('BR01GA1234') && t.includes('wa.me/919876543210') && !t.includes('>Edit<')); assert.ok((await call(D, '/b2b/transporters?q=zzz')).body.includes('Nobody matches'));
    const [r] = await ci.dirRows('installers'); assert.ok((await call(A, '/b2b/installers?open=' + r.id)).body.includes('value="danapur"')); assert.strictEqual((await add(A, 'installers', { id: String(r.id), location: 'Bihta' })).to, '/b2b/installers?m=saved'); const rows = await ci.dirRows('installers'); assert.ok(rows.length === 1 && rows[0].location === 'Bihta' && rows[0].by_name === 'Amit Accounts');
  }
  { // tax invoices made in the app
    const no = 'BSC/26-27/0001', co = require('../circle-office'), get = async () => co.objects((await co.read(gas, ['Tax Invoices']))['Tax Invoices'])[0], money = (u, o) => call(u, '/circle/invoice/money', Object.assign({ no }, o));
    assert.strictEqual((await money(A, { what: 'pay', received: '100' })).code, 403); bad(await money(M, { what: 'pay', received: 'x' }), /total received/); bad(await money(M, { what: 'pay', received: '2000' }), /more than the invoice total/);
    assert.ok((await money(M, { what: 'pay', received: '1,000' })).to.includes('note=Payment')); let i = await get(); assert.deepStrictEqual([i['Amount Received'], i.Balance, i['Payment Status']], [1000, 180, 'Partly Paid']);
    const pm = (await call(M, '/circle/invoices?no=' + encodeURIComponent(no))).body, pf = (await call(F, '/circle/invoices?no=' + encodeURIComponent(no))).body; assert.ok(!pm.includes('Cancel this invoice') && !pm.includes('name="irn"') && pf.includes('Cancel this invoice') && pf.includes('name="irn"') && pf.includes('New &lt;Solar&gt;'));
    bad(await money(M, { what: 'cancel', reason: 'mistake' }), /cannot do this/); bad(await money(F, { what: 'cancel', reason: 'x' }), /reason/); assert.ok((await money(F, { what: 'cancel', reason: 'Wrong party' })).to.includes('cancelled')); i = await get(); assert.ok(i.Status === 'Cancelled' && /^Wrong party — Asha Founder/.test(i['Cancel Reason'])); bad(await money(M, { what: 'pay', received: '1180' }), /cancelled/);
    const [[ob]] = await pool.query(`SELECT COUNT(*) n FROM ${T('circle_outbox')}`); assert.ok(Number(ob.n) >= 2, 'the sheet gets a copy');
  }
  await db.dropAll(); await w.terminate(); console.log('b2b pages test passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
