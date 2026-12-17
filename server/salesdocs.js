'use strict';
/**
 * Sales documents: the brochures, rate cards and forms the Sales team opens from the app's Documents screen.
 * They used to be rows of the price sheet's "Documents" tab (Title, Category, Link, Note, Active); founders
 * keep them here now and the app gets the same table as CSV.
 */
const { pool, T } = require('./db');
const { toCsv } = require('./prices');

const s = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
async function list() { const [rows] = await pool.query(`SELECT id, pos, title, category, link, note, active FROM ${T('sales_docs')} ORDER BY pos, id`); return rows.map((r) => Object.assign({}, r, { active: r.active ? 1 : 0 })); }
/** The whole list as typed on the page: [{ title, category, link, note, active }]. A row without a title is dropped. Throws with a plain reason. */
async function save(rows, by) {
  const out = [];
  for (const r of (rows || []).slice(0, 100)) {
    const title = s(r.title, 120), link = s(r.link, 600);
    if (!title && !link) continue;
    if (!title) throw new Error('A document needs a title.');
    if (!/^https:\/\/[^\s]+\.[^\s]+/.test(link)) throw new Error(`"${title}": paste the full link, starting with https://`);
    out.push([out.length + 1, title, s(r.category, 60) || 'General', link, s(r.note, 200), r.active ? 1 : 0, s(by, 120)]);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${T('sales_docs')}`);
    for (const o of out) await conn.query(`INSERT INTO ${T('sales_docs')} (pos, title, category, link, note, active, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`, o);
    await conn.commit();
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; } finally { conn.release(); }
  return out.length;
}
/** The app's table: the sheet tab's shape. */
function csvOf(rows) { return toCsv([['Title', 'Category', 'Link', 'Note', 'Active']].concat(rows.map((r) => [r.title, r.category, r.link, r.note || '', r.active ? 'Yes' : 'No']))); }

module.exports = { list, save, csvOf };
