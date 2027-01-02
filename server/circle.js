// Bihar Solar Circle: the godown stock and the product photos, kept here instead of the Google Sheet.
// The app still talks to its Google office script (which knows who is logged in); that script hands the stock and photo
// requests to this server with a key only the two of them know. The first such request copies the sheet's tabs over, once.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pool, T, setting } = require('./db');

const SHEET = '1TEhXDY6fUY93h63IZzhWFwxA0pXwFkNflybA9hO9DVc';
const SITE = process.env.PUBLIC_URL || 'https://erp.avipsolar.in';
const DIR = path.join(process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data'), 'circle-photos');
const GODOWN = 'Chirora, Patna';
const RIGHTS = { // as in the app's office script
  stockCount: ['Founder', 'Sales Manager', 'Accountant', 'Dispatch'], stockQty: ['Founder', 'Sales Manager', 'Accountant', 'Dispatch'],
  photo: ['Founder', 'Sales Manager', 'Dispatch'],
  directory: ['Founder', 'Sales Manager', 'Accountant'],
};
const PHOTO_COLS = ['Product ID', 'Photo URL', 'Preview', 'Category', 'Product', 'Brand', 'In Price List', 'Updated By', 'Updated On'];

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n || 120);
const last10 = (v) => String(v == null ? '' : v).replace(/\D/g, '').slice(-10);
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v) || 0);
const can = (u, right) => RIGHTS[right].includes(String(u.circle || ''));
const need = (u, right) => { if (!can(u, right)) throw new Error('NOACCESS: Your role (' + (u.circle || '') + ') cannot do this. Please ask a manager.'); };
/** India time of a moment, as the pieces of a date. */
const ist = (ms) => new Date(ms + 5.5 * 3600 * 1000);
const two = (n) => String(n).padStart(2, '0');
const countId = (ms) => { const t = ist(ms); return 'SC-' + String(t.getUTCFullYear()).slice(2) + two(t.getUTCMonth() + 1) + two(t.getUTCDate()) + '-' + two(t.getUTCHours()) + two(t.getUTCMinutes()); };
const when = (ms) => { if (!ms) return ''; const t = ist(ms), h = t.getUTCHours(); return `${t.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getUTCMonth()]}, ${h % 12 || 12}:${two(t.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`; };

// ---- the key the Google script shows, and whether the sheet's tabs have been copied
async function key() {
  let k = await setting('circle_key');
  if (!k) { k = crypto.randomBytes(24).toString('hex'); await setting('circle_key', k); }
  return k;
}
const moved = async () => Number(await setting('circle_moved_at')) || 0;

// ---- the one-time copy from the sheet (typed values, so a date is a date whatever the sheet's language)
function gvizTable(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  const t = JSON.parse(text.slice(a, b + 1)).table || {};
  const val = (c) => {
    if (!c || c.v === null || c.v === undefined) return '';
    const m = typeof c.v === 'string' && /^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?\)$/.exec(c.v);
    return m ? Date.UTC(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - 5.5 * 3600 * 1000 : c.v;
  };
  return { labels: (t.cols || []).map((c) => String(c.label || '').trim()), rows: (t.rows || []).map((r) => (r.c || []).map(val)) };
}
/** Rows of a tab, checked against the headers it must have (Google answers with the first tab when the name is wrong). */
function tabRows(text, first) {
  const t = gvizTable(text);
  let rows = t.rows;
  if (t.labels[0] !== first) { if (rows.length && String(rows[0][0]).trim() === first) rows = rows.slice(1); else throw new Error(`The tab did not come back with "${first}" as its first column.`); }
  return rows.filter((r) => String(r[0] == null ? '' : r[0]).trim());
}
async function fetchTab(tab) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tab)}`, { signal: AbortSignal.timeout(25000) });
  const t = r.ok ? await r.text() : '';
  if (!t || t.trimStart().startsWith('<')) throw new Error(`Could not read the "${tab}" tab of the sheet.`);
  return t;
}
const ms = (v) => (typeof v === 'number' && v > 1e11 ? Math.round(v) : 0);
async function load(tabs) {
  const counts = tabRows(tabs.counts, 'Count ID'), cur = tabRows(tabs.current, 'Product ID'), photos = tabRows(tabs.photos, 'Product ID');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const t of ['stock_counts', 'stock_current', 'product_photos']) await conn.query(`DELETE FROM ${T(t)}`);
    for (const r of counts) await conn.query(`INSERT INTO ${T('stock_counts')} (count_id, at_ms, by_name, godown, pid, category, product, unit, qty, last_qty, diff, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [clean(r[0], 40), ms(r[1]), clean(r[2]), clean(r[3], 80) || GODOWN, clean(r[4], 190), clean(r[5]), clean(r[6], 300), clean(r[7], 40), Number(r[8]) || 0, num(r[9]), num(r[10]), clean(r[11], 300)]);
    for (const r of cur) await conn.query(`REPLACE INTO ${T('stock_current')} (pid, category, product, unit, qty, min_level, last_counted, by_name, count_id, note) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [clean(r[0], 190), clean(r[1]), clean(r[2], 300), clean(r[3], 40), num(r[4]), num(r[5]), ms(r[6]), clean(r[7]), clean(r[8], 40), clean(r[9], 300)]);
    for (const r of photos) if (clean(r[1], 500)) await conn.query(`REPLACE INTO ${T('product_photos')} (pid, url, category, product, brand, by_name, at_ms) VALUES (?,?,?,?,?,?,?)`,
      [clean(r[0], 190), clean(r[1], 500), clean(r[3]), clean(r[4], 200), clean(r[5], 80), clean(r[7]), ms(r[8])]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  await setting('circle_moved_at', Date.now());
  return { counts: counts.length, current: cur.length, photos: photos.filter((r) => clean(r[1], 500)).length };
}
let copying = null;
/** Copies the three tabs once. Many phones may ask at the same moment: they all wait for the one copy. */
function importFromSheet() {
  if (!copying) copying = (async () => {
    try {
      if (await moved()) return null;
      const r = await load({ counts: await fetchTab('Stock Counts'), current: await fetchTab('Current Stock'), photos: await fetchTab('Product Photos') });
      console.log(new Date().toISOString(), 'Solar Circle stock and photos copied from the sheet:', JSON.stringify(r));
      return r;
    } finally { copying = null; }
  })();
  return copying;
}

// ---- stock, as the office script did it
async function draft() {
  let dr = null; try { dr = JSON.parse((await setting('circle_stock_draft')) || 'null'); } catch (_) {}
  return dr && Date.now() - dr.started < 12 * 3600 * 1000 ? dr : null;
}
const setDraft = (dr) => setting('circle_stock_draft', dr ? JSON.stringify(dr) : '');
async function current() { const [rows] = await pool.query(`SELECT * FROM ${T('stock_current')}`); return rows; }
async function history(n) {
  const [rows] = await pool.query(`SELECT count_id id, MAX(at_ms) date, MAX(by_name) \`by\`, COUNT(*) items, SUM(diff IS NOT NULL AND diff <> 0) changed FROM ${T('stock_counts')} GROUP BY count_id ORDER BY date DESC LIMIT ?`, [n || 20]);
  return rows.map((r) => ({ id: r.id, date: Number(r.date) || 0, by: r.by || '', items: Number(r.items), changed: Number(r.changed) || 0 }));
}
async function stockStatus(u) {
  let cur = (await current()).map((r) => ({ id: r.pid, qty: Number(r.qty) || 0, min: r.min_level === null ? null : Number(r.min_level), lastCounted: Number(r.last_counted) || 0, by: r.by_name || '', note: r.note || '' }));
  if (!can(u, 'stockQty')) cur = cur.map((c) => ({ id: c.id, qty: c.qty > 0 ? 1 : 0, low: c.qty > 0 && c.min !== null && c.qty < c.min, min: null, lastCounted: c.lastCounted, by: '', note: '' }));
  return { ok: true, current: cur, history: await history(20), draft: await draft(), godown: GODOWN };
}
async function countDetail(id) {
  const [rows] = await pool.query(`SELECT * FROM ${T('stock_counts')} WHERE count_id = ? ORDER BY id`, [clean(id, 40)]);
  if (!rows.length) return null;
  return { countId: rows[0].count_id, date: Number(rows[0].at_ms) || 0, by: rows[0].by_name || '', godown: rows[0].godown || GODOWN,
    items: rows.map((r) => ({ id: r.pid, category: r.category || '', name: r.product || '', unit: r.unit || '', qty: Number(r.qty) || 0, last: r.last_qty === null ? null : Number(r.last_qty), diff: r.diff === null ? null : Number(r.diff), note: r.note || '' })) };
}
async function stockCountDetail(u, d) {
  need(u, 'stockQty');
  const c = await countDetail(d.countId);
  return c ? Object.assign({ ok: true }, c) : { ok: false, error: 'This count was not found.' };
}
async function stockStart(u, d) {
  need(u, 'stockCount');
  const mobile = last10(u.mobile), dr = await draft();
  if (dr && dr.mobile !== mobile && !d.force) return { ok: false, error: 'BUSY: ' + dr.by + ' is already counting (started ' + when(dr.started) + ').' };
  const mine = dr && dr.mobile === mobile ? dr : { by: u.name, mobile, started: Date.now(), id: countId(Date.now()) };
  await setDraft(mine);
  return { ok: true, draft: mine };
}
async function stockCancel(u) {
  const dr = await draft();
  if (dr && (dr.mobile === last10(u.mobile) || u.circle === 'Founder')) await setDraft(null);
  return { ok: true };
}
async function stockSubmit(u, d) {
  need(u, 'stockCount');
  const dr = await draft();
  if (dr && dr.mobile !== last10(u.mobile)) return { ok: false, error: 'BUSY: ' + dr.by + ' is counting now. Submit after they finish.' };
  const items = (Array.isArray(d.items) ? d.items : []).filter((it) => it && clean(it.id, 190)).slice(0, 2000);
  if (!items.length) return { ok: false, error: 'EMPTY: Nothing counted yet.' };
  const id = clean(d.countId, 40) || (dr && dr.id) || countId(Date.now());
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // the same count sent twice (slow network): keep the first
    const [[dup]] = await conn.query(`SELECT 1 x FROM ${T('stock_counts')} WHERE count_id = ? LIMIT 1 FOR UPDATE`, [id]);
    if (dup) { await conn.rollback(); await setDraft(null); return { ok: true, duplicate: true, countId: id }; }
    const now = Date.now(); let saved = 0;
    for (const it of items) {
      const pid = clean(it.id, 190), qty = Number(it.qty) || 0, note = clean(it.note, 300);
      const [[c]] = await conn.query(`SELECT qty, min_level FROM ${T('stock_current')} WHERE pid = ?`, [pid]);
      const last = !c || c.qty === null ? null : Number(c.qty) || 0;
      await conn.query(`INSERT INTO ${T('stock_counts')} (count_id, at_ms, by_name, godown, pid, category, product, unit, qty, last_qty, diff, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, now, clean(u.name), GODOWN, pid, clean(it.category), clean(it.name, 300), clean(it.unit, 40), qty, last, last === null ? null : Math.round((qty - last) * 1000) / 1000, note]);
      await conn.query(`REPLACE INTO ${T('stock_current')} (pid, category, product, unit, qty, min_level, last_counted, by_name, count_id, note) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [pid, clean(it.category), clean(it.name, 300), clean(it.unit, 40), qty, c ? c.min_level : null, now, clean(u.name), id, note]);
      saved++;
    }
    await conn.commit();
    await setDraft(null);
    return { ok: true, countId: id, saved };
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; } finally { conn.release(); }
}
/** The office's "do not go below" level for a product ('' = none). */
async function setMin(pid, v) {
  const t = String(v == null ? '' : v).replace(/[,\s]/g, '');
  if (t !== '' && !/^\d{1,9}(\.\d{1,3})?$/.test(t)) throw new Error('A minimum level must be a number.');
  const [r] = await pool.query(`UPDATE ${T('stock_current')} SET min_level = ? WHERE pid = ?`, [t === '' ? null : Number(t), clean(pid, 190)]);
  return r.affectedRows > 0;
}

// ---- product photos
const photoKey = (product, brand) => (String(product || '') + '|' + String(brand || '')).toLowerCase().replace(/\s+/g, ' ').trim();
function saveImage(b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64');
  const jpg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8, png = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (!jpg && !png) throw new Error('That is not a JPG or PNG photo.');
  if (buf.length > 6 * 1024 * 1024) throw new Error('The photo is too large. Take a smaller one.');
  fs.mkdirSync(DIR, { recursive: true });
  const name = crypto.randomBytes(12).toString('hex') + (jpg ? '.jpg' : '.png');
  fs.writeFileSync(path.join(DIR, name), buf, { mode: 0o640 });
  return `${SITE}/api/circle/photo/${name}`;
}
/** A photo file for the public link (the name is random and nothing else is in the folder). */
function photoFile(name) {
  if (!/^[a-f0-9]{24}\.(jpg|png)$/.test(name)) return null;
  const f = path.join(DIR, name);
  return fs.existsSync(f) ? { file: f, type: name.endsWith('.png') ? 'image/png' : 'image/jpeg' } : null;
}
const ownFile = (url) => { const m = /\/api\/circle\/photo\/([a-f0-9]{24}\.(?:jpg|png))$/.exec(String(url || '')); return m ? path.join(DIR, m[1]) : null; };
/** Sets a product's photo from a picture (base64) or a link; neither = remove it. */
async function putPhoto(d, by) {
  const pid = clean(d.id, 190);
  if (!pid) throw new Error('No product');
  let url = '';
  if (d.image) url = saveImage(d.image);
  else if (d.url) { url = clean(d.url, 500); if (!/^https:\/\/[^\s"'<>]+$/.test(url)) throw new Error('A photo link must start with https://'); }
  const [[old]] = await pool.query(`SELECT url FROM ${T('product_photos')} WHERE pid = ?`, [pid]);
  if (url) await pool.query(`REPLACE INTO ${T('product_photos')} (pid, url, category, product, brand, by_name, at_ms) VALUES (?,?,?,?,?,?,?)`, [pid, url, clean(d.category), clean(d.product, 200), clean(d.brand, 80), clean(by), Date.now()]);
  else await pool.query(`DELETE FROM ${T('product_photos')} WHERE pid = ?`, [pid]);
  const f = old && old.url !== url ? ownFile(old.url) : null; // the picture it replaces is not kept
  if (f) { try { fs.unlinkSync(f); } catch (_) {} }
  return url;
}
async function setPhoto(u, d) { need(u, 'photo'); return { ok: true, url: await putPhoto(d, u.name + ' (app)') }; }
/** One row per product of the published price list, with its photo if it has one; photos of products no longer listed stay at the end. */
async function photoRows(items) {
  const [have] = await pool.query(`SELECT * FROM ${T('product_photos')}`);
  const byId = new Map(have.map((r) => [r.pid, r])), byName = new Map(have.map((r) => [photoKey(r.product, r.brand), r]));
  const seen = new Set(), used = new Set(), rows = [];
  for (const it of items || []) {
    if (seen.has(it.pid)) continue; seen.add(it.pid);
    const r = byId.get(it.pid) || byName.get(photoKey(it.product, it.brand));
    if (r) used.add(r.pid);
    rows.push({ pid: it.pid, url: r ? r.url : '', category: it.category, product: it.product, brand: it.brand || '', listed: true, by: r ? r.by_name || '' : '', at: r ? Number(r.at_ms) || 0 : 0 });
  }
  for (const r of have) if (!seen.has(r.pid) && !used.has(r.pid)) rows.push({ pid: r.pid, url: r.url, category: r.category || '', product: r.product || '', brand: r.brand || '', listed: false, by: r.by_name || '', at: Number(r.at_ms) || 0 });
  return rows;
}
const csvCell = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
async function photosCsv(items) {
  const rows = await photoRows(items);
  return [PHOTO_COLS].concat(rows.map((r) => [r.pid, r.url, '', r.category, r.product, r.brand, r.listed ? 'Yes' : 'No', r.by, r.at ? when(r.at) : ''])).map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

// ---- installers and transporters: the two lists the app shows, kept here so the team can add to them and correct them from the app.
// They were two Google Sheets ("anyone with the link can view"); the first request copies both over, once.
const DIR_SHEETS = { installers: '1zvf2JgnTFn1r2lC1DLDl8e8w7lhmqr0y_R01JueQD9k', transporters: '1FCOUi-6FNZaxEYLiDk4fVUfYY2AqWRM2Ck_iIIMlrOw' };
const DIR_COLS = ['ID', 'Name', 'Phone', 'Base Location', 'Area Interested', 'Vehicle Type', 'Vehicle Number'];
const dirKind = (v) => (v === 'installers' || v === 'transporters' ? v : '');
/** Rows of one sheet as the app read them: columns found by their headings; a row needs a name and a 10-digit number. */
function dirFromTable(kind, t) {
  const h = t.labels.map((x) => String(x).trim().toLowerCase());
  let rows = t.rows;
  // a sheet whose headings Google did not recognise gives them as its first row
  if (!h.some((x) => x.includes('name')) && rows.length) { const f = rows[0].map((x) => String(x).trim().toLowerCase()); if (f.some((x) => x.includes('name'))) { h.splice(0, h.length, ...f); rows = rows.slice(1); } }
  const col = (...keys) => h.findIndex((x) => keys.some((k) => x.includes(k)));
  const c = { name: col('name'), phone: col('phone', 'mobile', 'contact'), loc: col('base location', 'location', 'city'), area: col('area'), type: col('vehicle type', 'type'), no: col('vehicle number', 'vehicle no', 'number plate') };
  const v = (r, i) => (i >= 0 && r[i] != null ? clean(String(r[i]).replace(/\s+/g, ' '), 200) : '');
  return rows.map((r) => ({ kind, name: v(r, c.name).slice(0, 120), phone: last10(v(r, c.phone)), location: v(r, c.loc).slice(0, 120), area: kind === 'installers' ? v(r, c.area) : '',
    vehicle_type: kind === 'transporters' ? v(r, c.type).slice(0, 60) : '', vehicle_no: kind === 'transporters' ? v(r, c.no).toUpperCase().replace(/\s/g, '').slice(0, 30) : '' }))
    .filter((x) => x.name && x.phone.length === 10);
}
async function dirLoad(lists) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${T('circle_directory')}`);
    for (const x of lists.installers.concat(lists.transporters)) await conn.query(`INSERT INTO ${T('circle_directory')} (kind, name, phone, location, area, vehicle_type, vehicle_no, by_name, at_ms) VALUES (?,?,?,?,?,?,?,?,?)`, [x.kind, x.name, x.phone, x.location, x.area, x.vehicle_type, x.vehicle_no, 'Copied from the sheet', 0]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  await setting('circle_dir_at', String(Date.now()));
}
let dirCopying = null;
/** Copies the two sheets over the first time; nothing is kept unless both came through. */
async function dirReady() {
  if (Number(await setting('circle_dir_at'))) return;
  if (!dirCopying) dirCopying = (async () => {
    const lists = {};
    for (const kind of Object.keys(DIR_SHEETS)) {
      const r = await fetch(`https://docs.google.com/spreadsheets/d/${DIR_SHEETS[kind]}/gviz/tq?tqx=out:json&headers=1`, { signal: AbortSignal.timeout(25000) });
      const t = r.ok ? await r.text() : '';
      if (!t || t.trimStart().startsWith('<')) throw new Error(`Could not read the ${kind} sheet.`);
      lists[kind] = dirFromTable(kind, gvizTable(t));
      if (!lists[kind].length) throw new Error(`The ${kind} sheet came back empty.`);
    }
    await dirLoad(lists);
  })().finally(() => { dirCopying = null; });
  return dirCopying;
}
async function dirRows(kind) {
  const [rows] = await pool.query(`SELECT * FROM ${T('circle_directory')} WHERE kind = ? ORDER BY id`, [kind]);
  return rows;
}
/** One list in the shape of its sheet (the app reads the columns by their headings), with the ID an edit needs. */
async function dirCsv(kind) {
  await dirReady();
  return [DIR_COLS].concat((await dirRows(kind)).map((r) => [r.id, r.name, r.phone, r.location, r.area, r.vehicle_type, r.vehicle_no])).map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
/** Adds a person to a list (no id) or corrects one (id). Founders, sales managers and accountants. */
async function dirSave(u, d) {
  need(u, 'directory');
  await dirReady();
  const kind = dirKind(d.list); if (!kind) throw new Error('Choose Installers or Transporters.');
  const x = { name: clean(d.name, 120), phone: String(d.phone == null ? '' : d.phone).replace(/\D/g, ''), location: clean(d.location, 120), area: kind === 'installers' ? clean(d.area, 200) : '',
    vehicle_type: kind === 'transporters' ? clean(d.vehicleType, 60) : '', vehicle_no: kind === 'transporters' ? clean(d.vehicleNo, 30).toUpperCase().replace(/\s/g, '') : '' };
  if (x.phone.length === 12 && x.phone.startsWith('91')) x.phone = x.phone.slice(2);
  if (x.name.length < 2) throw new Error('Enter the name.');
  if (!/^[6-9]\d{9}$/.test(x.phone)) throw new Error('Enter the 10-digit mobile number.');
  if (!x.location) throw new Error('Enter the location.');
  const id = Number(d.id) || 0;
  const [same] = await pool.query(`SELECT id, name FROM ${T('circle_directory')} WHERE kind = ? AND phone = ? AND id <> ?`, [kind, x.phone, id]);
  if (same.length) throw new Error(`${x.phone} is already in the list as ${same[0].name}.`);
  const vals = [x.name, x.phone, x.location, x.area, x.vehicle_type, x.vehicle_no, u.name, Date.now()];
  if (id) {
    const [r] = await pool.query(`UPDATE ${T('circle_directory')} SET name=?, phone=?, location=?, area=?, vehicle_type=?, vehicle_no=?, by_name=?, at_ms=? WHERE id = ? AND kind = ?`, vals.concat([id, kind]));
    if (!r.affectedRows) throw new Error('This entry is no longer in the list. Refresh and try again.');
    return { ok: true, id };
  }
  const [r] = await pool.query(`INSERT INTO ${T('circle_directory')} (kind, name, phone, location, area, vehicle_type, vehicle_no, by_name, at_ms) VALUES (?,?,?,?,?,?,?,?,?)`, [kind].concat(vals));
  return { ok: true, id: r.insertId, added: true };
}

// ---- what the Google office script asks
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
async function handle(body) {
  let b; try { b = JSON.parse(body); } catch (_) { return { ok: false, error: 'Could not read the request.' }; }
  if (!b || !b.key || !same(b.key, await key())) return { ok: false, error: 'unauthorised' };
  if (!(await moved())) {
    try { await importFromSheet(); } catch (e) { console.error('Solar Circle copy failed:', e.message); return { ok: false, notReady: true, error: String(e.message || e).slice(0, 200) }; }
  }
  const u = { name: clean(b.user && b.user.name), mobile: last10(b.user && b.user.mobile), circle: clean(b.user && b.user.circle, 40) }, d = b.d || {};
  if (!u.name || !u.circle) return { ok: false, error: 'unauthorised' };
  try {
    if (b.kind === 'ping') return { ok: true };
    if (b.kind === 'stockStatus') return await stockStatus(u);
    if (b.kind === 'stockCountDetail') return await stockCountDetail(u, d);
    if (b.kind === 'stockStart') return await stockStart(u, d);
    if (b.kind === 'stockCancel') return await stockCancel(u);
    if (b.kind === 'stockSubmit') return await stockSubmit(u, d);
    if (b.kind === 'setPhoto') return await setPhoto(u, d);
    if (b.kind === 'dirSave') return await dirSave(u, d);
    const reach = require('./outreach').KINDS[b.kind]; if (reach) return await reach(u, d);
    return { ok: false, error: 'unknown kind' };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 300) }; }
}

/** For the health report: how much is here and a fingerprint of the quantities (says nothing about them), to check a copy against the sheet. */
async function state() {
  const at = await moved(); if (!at) return 'sheet';
  const cur = await current();
  const [[c]] = await pool.query(`SELECT COUNT(DISTINCT count_id) n, COUNT(*) r FROM ${T('stock_counts')}`), [[p]] = await pool.query(`SELECT COUNT(*) n FROM ${T('product_photos')}`);
  const mark = crypto.createHash('sha1').update(cur.map((r) => r.pid + '=' + (Number(r.qty) || 0)).sort().join('\n')).digest('hex').slice(0, 10);
  return { since: new Date(at).toISOString().slice(0, 16), products: cur.length, counts: Number(c.n), countRows: Number(c.r), photos: Number(p.n), mark, check: Math.round(cur.reduce((t, r) => t + (Number(r.qty) || 0) * r.pid.length, 0) * 1000) };
}

module.exports = { dirReady, dirLoad, dirFromTable, dirRows, dirCsv, dirSave, state, key, moved, handle, load, importFromSheet, gvizTable, tabRows, stockStatus, stockStart, stockSubmit, stockCancel, stockCountDetail, countDetail, current, history, setMin, putPhoto, photoRows, photosCsv, photoFile, ownFile, when, GODOWN };
