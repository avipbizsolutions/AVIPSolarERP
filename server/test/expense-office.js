'use strict';
// Sample Expense office for the tests of the web pages: the claims, advances and lists of test/expense-dump.json, put in the database as the office script keeps them.
const fs = require('fs'), path = require('path'), { Worker } = require('worker_threads'), db = require('../db');
const { T, pool } = db, DIR = path.join(__dirname, '../gas/expense');
const available = () => ['Code.gs', 'AuthClient.gs'].every((f) => fs.existsSync(path.join(DIR, f)));
const PEOPLE = [['AVIP001', 'Atul Ujjawal', 'Management', 'Admin'], ['AVIP003', 'Sikesh Kumar', 'Sales', 'Approver'], ['AVIP005', 'Vicky Kumar', 'Sales', 'Member'], ['AVIP008', 'Rounak', 'Accounts', 'Accounts'], ['AVIP009', 'Pankaj Kumar', 'Office & Admin', 'Approver']]
  .map(([id, name, team, role]) => ({ id, name, team, role, mobile: '90000000' + id.slice(-2) }));
async function seed() {
  await pool.query(`DELETE FROM ${T('gas_rows')}`);
  for (const s of require('./expense-dump.json').sheets) for (let i = 0; i < s.rows.length; i++) await pool.query(`INSERT INTO ${T('gas_rows')} (sheet, row_no, cells) VALUES (?, ?, ?)`, [s.name, i + 1, JSON.stringify(s.rows[i])]);
}
/** The server's own worker with the office script in it: no link to Google, to the login service or to the real photos. */
function office(photoDir) {
  const w = new Worker(path.join(__dirname, '../gas/worker.js'), { workerData: { app: 'expense', scriptDir: DIR, photoDir, testUser: PEOPLE[0], testPeople: PEOPLE.slice(1) } }), wait = new Map(); let n = 0;
  w.on('message', (m) => { const x = wait.get(m.id); wait.delete(m.id); if (x) m.error ? x[1](new Error(m.error)) : x[0](m.result); });
  return { ask: (m) => new Promise((ok, no) => { if ('id' in m) throw new Error('id is the number of the message to the worker'); wait.set(++n, [ok, no]); w.postMessage(Object.assign({ id: n }, m)); }), stop: () => w.terminate() };
}
module.exports = { available, seed, office, PEOPLE };
