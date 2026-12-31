'use strict';
// Sites that a founder deleted in the Installation section. The site itself stays in the Installation sheet (its number is never
// given again, and a converted visit that is sent once more does not bring it back); the app leaves out the ones listed here.
// Any Installation login may read the list; only a founder may delete a site or bring it back.
const { pool, T } = require('./db');
const text = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 120);

/** The same rule as the Users page: Sales App Role "Founder" or Expense App Role "Admin". */
const isFounder = (u) => { const r = (u && u.roles) || {}; return r.sales === 'Founder' || r.expense === 'Admin'; };

async function removed() {
  const [rows] = await pool.query(`SELECT site_id, removed_by, removed_at FROM ${T('install_removed')} ORDER BY removed_at DESC LIMIT 5000`);
  return rows.map((r) => ({ id: r.site_id, by: r.removed_by, at: new Date(r.removed_at).getTime() }));
}

/** A founder deletes a site or brings it back ('delete' | 'restore'). */
async function change(kind, id, customer, status, by) {
  if (!/^[\w-]{3,40}$/.test(id)) throw new Error('Which site?');
  if (kind === 'delete') await pool.query(`INSERT IGNORE INTO ${T('install_removed')} (site_id, customer, status, removed_by, removed_at) VALUES (?, ?, ?, ?, NOW())`, [id, text(customer), text(status, 60), text(by)]);
  else await pool.query(`DELETE FROM ${T('install_removed')} WHERE site_id = ?`, [id]);
  console.log(new Date().toISOString(), 'installation site', id, kind === 'delete' ? 'deleted' : 'restored', 'by', text(by));
}

/** The app's message: { kind: 'removed' | 'delete' | 'restore', token, siteId, customer, status }. The answer always carries the list as it now is. */
async function handle(body, auth) {
  let d; try { d = JSON.parse(body); } catch (_) { return { ok: false, error: 'Bad message' }; }
  try {
    const u = await auth.verify('installation', d.token);
    if (!u) return { ok: false, error: 'Please log in again.' };
    if (d.kind === 'delete' || d.kind === 'restore') {
      if (!isFounder(u)) return { ok: false, error: 'Only a founder can delete a site.' };
      const id = text(d.siteId, 40); if (!/^[\w-]{3,40}$/.test(id)) return { ok: false, error: 'Which site?' };
      await change(d.kind, id, d.customer, d.status, u.name);
    } else if (d.kind !== 'removed') return { ok: false, error: 'unknown kind' };
    return { ok: true, founder: isFounder(u), removed: await removed() };
  } catch (e) { console.error('installation sites:', e.message); return { ok: false, error: 'The office server is busy. Try again in a minute.' }; }
}

module.exports = { handle, change, removed, isFounder };
