'use strict';
// The move itself, run by hand from the "Deploy server" workflow:
//   node cutover.js on expense|sales   – the sheet stops serving the app, its exact content is copied here, this server becomes the master
//   node cutover.js off expense|sales  – back to the sheet (every change is first copied into the sheet)
require('./env');
const db = require('./db');
const bridges = require('./gas/bridge');
const APP = process.argv[3] === 'sales' ? 'sales' : 'expense';
const bridge = APP === 'sales' ? bridges.sales : bridges;
const ROWS = APP === 'sales' ? 'sales_rows' : 'gas_rows', OUTBOX = APP === 'sales' ? 'sales_outbox' : 'mirror_outbox', MASTER = APP + '_master';
const NEED = APP === 'sales' ? ['Site Visits', 'Leads'] : ['Expense Log', 'Advances', 'Settings', 'Lists'];
const rt = require('./gas/runtime');

async function flushMirror() {
  for (;;) {
    const [rows] = await db.pool.query(`SELECT seq, ops FROM ${db.T(OUTBOX)} WHERE sent = 0 ORDER BY seq LIMIT 25`);
    if (!rows.length) return;
    const r = await bridge.ask('erpMirror', { batches: rows.map((x) => ({ seq: Number(x.seq), ops: typeof x.ops === 'string' ? JSON.parse(x.ops) : x.ops })) });
    if (!(r.mirrorSeq >= Number(rows[rows.length - 1].seq))) throw new Error('the sheet stopped at change ' + r.mirrorSeq);
    await db.pool.query(`UPDATE ${db.T(OUTBOX)} SET sent = 1 WHERE seq <= ?`, [r.mirrorSeq]);
  }
}

async function on() {
  if ((await db.setting(MASTER)) === 'server') { console.log('Already on the server: nothing to do.'); return; }
  await db.migrate();
  await bridge.ask('erpCutover', { on: true, resetMirror: true });
  console.log('1/3 the sheet no longer serves the apps');
  try {
    const dump = await bridge.ask('erpDump', {}, 300000);
    const rows = [];
    for (const sh of dump.sheets) sh.rows.forEach((r, i) => rows.push([String(sh.name).slice(0, 80), i + 1, JSON.stringify(r)]));
    const need = NEED.filter((n) => !dump.sheets.some((s) => s.name === n && s.rows.length));
    if (need.length) throw new Error('tabs missing in the copy: ' + need.join(', '));
    await db.pool.query(`DELETE FROM ${db.T(OUTBOX)}`);
    await db.pool.query(`ALTER TABLE ${db.T(OUTBOX)} AUTO_INCREMENT = 1`);
    const conn = await db.pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(`DELETE FROM ${db.T(ROWS)}`);
      for (let i = 0; i < rows.length; i += 200) await conn.query(`INSERT INTO ${db.T(ROWS)} (sheet, row_no, cells) VALUES ?`, [rows.slice(i, i + 200)]);
      await conn.query(`INSERT INTO ${db.T('settings')} (k, v) VALUES (?, 'server') ON DUPLICATE KEY UPDATE v = 'server'`, [MASTER]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    console.log(`2/3 copied ${dump.sheets.map((s) => s.name + ' ' + s.rows.length).join(', ')}`);
    console.log(`3/3 this server is now the master for ${APP} (restart follows)`);
  } catch (e) {
    await bridge.ask('erpCutover', { on: false }).catch(() => {});
    throw new Error('The move was stopped and the sheet serves the apps again: ' + e.message);
  }
}

async function off() {
  if ((await db.setting(MASTER)) !== 'server') { console.log('Already on the sheet: nothing to do.'); return; }
  await flushMirror();
  await db.setting(MASTER, 'sheet');
  await bridge.ask('erpCutover', { on: false });
  console.log('Back on the sheet. Every change made on the server is in the sheet. (Photos taken since the move are only on the server.)');
}

(async () => {
  const what = process.argv[2];
  if (what === 'on') await on(); else if (what === 'off') await off(); else throw new Error('say on or off');
  process.exit(0);
})().catch((e) => { console.error('::error::' + e.message); process.exit(1); });
