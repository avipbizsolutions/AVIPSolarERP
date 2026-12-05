'use strict';
// Runs the Expense office script (Code.gs, written for Google Apps Script) on this server, unchanged.
// It gives the script the few Google services it uses: a spreadsheet (kept in memory, saved to MySQL by
// the worker), Drive (photo files on this server), cache, properties, lock, web fetch and date formatting.
const crypto = require('crypto');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const blank = (v) => v === '' || v === undefined || v === null;
const clone = (v) => (v instanceof Date ? new Date(v.getTime()) : v);
const toBuf = (v) => (Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => b & 255)));
const signed = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));

class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr === undefined ? 1 : nr; this.nc = nc === undefined ? 1 : nc; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const src = this.sh.data[this.r - 1 + i] || [], row = [];
      for (let j = 0; j < this.nc; j++) { const v = src[this.c - 1 + j]; row.push(v === undefined || v === null ? '' : clone(v)); }
      out.push(row);
    }
    return out;
  }
  // what a person would see in the sheet: each app says how its date columns are shown
  getDisplayValues() {
    const show = this.sh.display;
    return this.getValues().map((r) => r.map((v, j) => (v instanceof Date ? (show ? show(this.sh.name, this.c + j, v) : formatDate(v, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')) : String(v))));
  }
  getValue() { return this.getValues()[0][0]; }
  setValue(v) { this.sh.set(this.r, this.c, v); return this; }
  setValues(vals) { vals.forEach((row, i) => row.forEach((v, j) => this.sh.set(this.r + i, this.c + j, v))); return this; }
  setFormula(f) { return this.setValue(f); }
  setNumberFormat() { return this; } setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; } setFontSize() { return this; }
  setBackgrounds() { return this; } insertCheckboxes() { return this; } setNote() { return this; } setDataValidation() { return this; } setWrap() { return this; } setHorizontalAlignment() { return this; }
  getFormula() { const v = this.getValue(); return typeof v === 'string' && v.charAt(0) === '=' ? v : ''; }
}

class Sheet {
  constructor(name, data) { this.name = name; this.data = data || []; this.journal = null; this.dirty = new Set(); this.reshapedFrom = 0; }
  set(r, c, v) {
    if (!(r >= 1 && c >= 1)) throw new Error('Bad cell');
    while (this.data.length < r) this.data.push([]);
    const row = this.data[r - 1];
    while (row.length < c) row.push('');
    if (v === undefined || v === null) v = '';
    // a leading apostrophe means "keep as text" in a spreadsheet and is not part of the value
    const keep = typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : clone(v);
    const was = row[c - 1];
    // writing what is already there changes nothing: not saved again, not sent to the sheet again
    if (was === keep || (was instanceof Date && keep instanceof Date && was.getTime() === keep.getTime())) return;
    if (this.journal) this.journal.push({ s: this.name, set: [r, c, v instanceof Date ? { d: v.getTime() } : v] });
    row[c - 1] = keep;
    this.dirty.add(r);
  }
  getName() { return this.name; }
  getRange(r, c, nr, nc) {
    if (typeof r !== 'string') return new Range(this, r, c, nr, nc);
    // 'B2', 'A15:A39' or a whole column 'C:C'
    const m = r.replace(/\$/g, '').match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/i);
    if (!m) throw new Error('Bad range ' + r);
    const col = (t) => t.toUpperCase().split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
    const c1 = col(m[1]), r1 = m[2] ? Number(m[2]) : 1, c2 = m[3] ? col(m[3]) : c1, r2 = m[3] ? (m[4] ? Number(m[4]) : Math.max(this.getLastRow(), r1)) : (m[2] ? r1 : Math.max(this.getLastRow(), 1));
    return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
  clear() { this.data.forEach((row, i) => row.forEach((v, j) => { if (!blank(v)) this.set(i + 1, j + 1, ''); })); return this; }
  setColumnWidths() { return this; }
  getLastRow() { for (let i = this.data.length - 1; i >= 0; i--) if (this.data[i].some((v) => !blank(v))) return i + 1; return 0; }
  getLastColumn() { let n = 0; for (const row of this.data) for (let j = row.length - 1; j >= n; j--) if (!blank(row[j])) { n = j + 1; break; } return n; }
  getMaxRows() { return 1000000; }
  getMaxColumns() { return 1000; }
  insertRowsAfter() {} insertColumnAfter() {} insertColumnsAfter() {} setFrozenRows() {} hideColumns() {} showColumns() {} hideSheet() { return this; } setColumnWidth() { return this; } setRowHeights() { return this; }
  getDataRange() { return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((v, j) => this.set(r, j + 1, v)); }
  deleteRow(r) {
    if (r > this.data.length) return;
    this.data.splice(r - 1, 1);
    if (this.journal) this.journal.push({ s: this.name, del: r });
    this.reshapedFrom = this.reshapedFrom ? Math.min(this.reshapedFrom, r) : r;
  }
}

/** A date cell as Google Sheets shows it by default (the visit log sheet): 10/25/2026, or 11/10/2026 13:59:04 when it has a time. */
function sheetDate(v) {
  const d = new Date(Math.round(v.getTime() / 1000) * 1000);
  return formatDate(d, 'Asia/Kolkata', (d.getTime() + 19800000) % 86400000 === 0 ? 'M/d/yyyy' : 'M/d/yyyy H:mm:ss');
}

/** Java-style date patterns, for the few the script uses. India time has no summer time: a fixed +05:30. */
function formatDate(d, tz, f) {
  const off = tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' ? 19800000 : 0;
  const x = new Date(d.getTime() + off), p = (n, w) => String(n).padStart(w || 2, '0');
  const H = x.getUTCHours();
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return f.replace(/yyyy|MMM|MM|M|dd|d|HH|H|hh|h|mm|ss|a/g, (t) => ({ yyyy: p(x.getUTCFullYear(), 4), MMM: MON[x.getUTCMonth()], MM: p(x.getUTCMonth() + 1), M: String(x.getUTCMonth() + 1), dd: p(x.getUTCDate()), d: String(x.getUTCDate()),
    HH: p(H), H: String(H), hh: p(H % 12 === 0 ? 12 : H % 12), h: String(H % 12 === 0 ? 12 : H % 12), mm: p(x.getUTCMinutes()), ss: p(x.getUTCSeconds()), a: H < 12 ? 'AM' : 'PM' }[t]));
}

/** A blocking web request (the script is written that way). Runs in the worker, never in the web thread. */
function httpSync(url, o) {
  o = o || {};
  const args = ['-sS', '--max-time', String(o.timeout || 60), '-D', '-', '-o', '-'];
  const method = (o.method || 'get').toUpperCase();
  // a POST is implied by the payload: naming it would make curl POST again after Google's redirect, which must be a GET
  if (method !== 'GET' && !(method === 'POST' && o.payload !== undefined)) args.push('-X', method);
  if (o.followRedirects !== false) args.push('-L', '--max-redirs', '5');
  const headers = Object.assign({}, o.headers || {});
  if (o.contentType) headers['Content-Type'] = o.contentType;
  for (const k of Object.keys(headers)) args.push('-H', k + ': ' + headers[k]);
  if (o.payload !== undefined) args.push('--data-binary', '@-');
  args.push(url);
  const r = spawnSync('curl', args, { input: o.payload === undefined ? undefined : o.payload, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('Request failed: ' + String(r.stderr || '').trim().slice(0, 200));
  // with -L the output holds every answer in turn: the last header block and its body are the result
  let buf = r.stdout, head = '', code = 0;
  for (;;) {
    if (buf.slice(0, 5).toString() !== 'HTTP/') break;
    const end = buf.indexOf('\r\n\r\n'); if (end < 0) break;
    head = buf.slice(0, end).toString('latin1'); buf = buf.slice(end + 4);
    code = Number((head.match(/^HTTP\/\S+ (\d+)/) || [])[1] || 0);
    if (!(code >= 300 && code < 400 && o.followRedirects !== false) && code !== 100) break;
  }
  const hs = {};
  head.split('\r\n').slice(1).forEach((l) => { const i = l.indexOf(':'); if (i > 0) hs[l.slice(0, i).trim().replace(/(^|-)([a-z])/g, (m) => m.toUpperCase())] = l.slice(i + 1).trim(); });
  const blob = { getBytes: () => buf, getContentType: () => String(hs['Content-Type'] || '').split(';')[0] };
  return { getContentText: () => buf.toString('utf8'), getResponseCode: () => code, getHeaders: () => hs, getBlob: () => blob };
}

/** Photo files on this server. A file keeps the id it had in Google Drive, so old links keep working. */
function photoStore(dir, fetchOld) {
  const safe = (id) => { id = String(id || ''); if (!/^[-\w]{20,80}$/.test(id)) throw new Error('No such file'); return id; };
  const file = (id) => path.join(dir, safe(id));
  const meta = (id) => { try { return JSON.parse(fs.readFileSync(file(id) + '.json', 'utf8')); } catch (_) { return {}; } };
  const save = (id, bytes, mime, name) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file(id) + '.tmp', bytes); fs.renameSync(file(id) + '.tmp', file(id));
    fs.writeFileSync(file(id) + '.json', JSON.stringify({ mime, name, at: Date.now() }));
  };
  const has = (id) => { try { return fs.statSync(file(id)).isFile(); } catch (_) { return false; } };
  const fileObj = (id) => ({
    getId: () => id, getName: () => meta(id).name || id, getSize: () => fs.statSync(file(id)).size,
    getUrl: () => 'https://erp.avipsolar.in/p/' + id,
    getBlob: () => { const m = meta(id); return { getBytes: () => fs.readFileSync(file(id)), getContentType: () => m.mime || 'image/jpeg', getName: () => m.name || id }; },
    setSharing() { return this; },
    setTrashed(on) { if (on) { fs.mkdirSync(path.join(dir, 'trash'), { recursive: true }); for (const e of ['', '.json']) { try { fs.renameSync(file(id) + e, path.join(dir, 'trash', id + e)); } catch (_) {} } } return this; },
  });
  const folder = {
    getId: () => 'erp-photos', getUrl: () => 'https://erp.avipsolar.in/', getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => folder,
    createFile: (blob) => { const id = 'E' + crypto.randomBytes(24).toString('base64url'); save(id, toBuf(blob.getBytes()), blob.mime, blob.name); return fileObj(id); },
  };
  return {
    has, save, file, meta,
    DriveApp: {
      getFolderById: () => folder, getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => folder, Access: {}, Permission: {},
      getFileById: (id) => {
        safe(id);
        if (!has(id)) { if (!fetchOld) throw new Error('No such file'); const p = fetchOld(id); save(id, Buffer.from(p.data, 'base64'), p.mime, p.name); }
        return fileObj(id);
      },
    },
  };
}

/**
 * Files in named folders on this server (the Sales app's quotation PDFs, site reports, voice notes and videos):
 * what the office script used Google Drive for. Each file and folder gets a link on this site.
 */
function fileStore(dir, base) {
  const safe = (id) => { id = String(id || ''); if (!/^[-\w]{20,80}$/.test(id)) throw new Error('No such file'); return id; };
  const at = (id) => path.join(dir, safe(id));
  const json = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
  const put = (f, o) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
  const folderId = (name) => 'D' + crypto.createHash('sha256').update(String(name)).digest('hex').slice(0, 40);
  const index = (fid) => json(at(fid) + '.dir.json', null);
  const meta = (id) => json(at(id) + '.json', {});
  const has = (id) => { try { return fs.statSync(at(id)).isFile(); } catch (_) { return false; } };
  const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const fileObj = (id) => ({
    getId: () => id, getName: () => meta(id).name || id, getUrl: () => base + '/f/' + id, getSize: () => fs.statSync(at(id)).size, getLastUpdated: () => new Date(meta(id).at || 0),
    getBlob: () => { const m = meta(id); return { getBytes: () => fs.readFileSync(at(id)), getContentType: () => m.mime || 'application/octet-stream', getName: () => m.name || id }; },
    setTrashed(on) {
      if (!on) return this;
      const m = meta(id), ix = m.folder && index(m.folder);
      if (ix) { ix.files = ix.files.filter((x) => x !== id); put(at(m.folder) + '.dir.json', ix); }
      fs.mkdirSync(path.join(dir, 'trash'), { recursive: true });
      for (const e of ['', '.json']) { try { fs.renameSync(at(id) + e, path.join(dir, 'trash', id + e)); } catch (_) {} }
      return this;
    },
  });
  const folderObj = (name) => {
    const fid = folderId(name);
    if (!index(fid)) put(at(fid) + '.dir.json', { name: String(name), files: [] });
    return {
      getId: () => fid, getName: () => String(name), getUrl: () => base + '/d/' + fid,
      getFoldersByName: (sub) => iter(index(folderId(name + '/' + sub)) ? [folderObj(name + '/' + sub)] : []),
      createFolder: (sub) => folderObj(name + '/' + sub),
      getFilesByName: (n) => iter(index(fid).files.filter((id) => has(id) && meta(id).name === n).map(fileObj)),
      getFiles: () => iter(index(fid).files.filter(has).map(fileObj)), getFolders: () => iter([]),
      createFile: (blob) => {
        const id = 'F' + crypto.randomBytes(24).toString('base64url');
        put(at(id), toBuf(blob.getBytes())); put(at(id) + '.json', { mime: blob.mime || blob.getContentType(), name: blob.name || blob.getName(), folder: fid, at: Date.now() });
        const ix = index(fid); ix.files.push(id); put(at(fid) + '.dir.json', ix);
        return fileObj(id);
      },
    };
  };
  return {
    has, at, meta, index, list: (fid) => { const ix = index(safe(fid)); return ix ? { name: ix.name, files: ix.files.filter(has).map((id) => Object.assign({ id }, meta(id))) } : null; },
    DriveApp: { getFoldersByName: (n) => iter([folderObj(n)]), createFolder: (n) => folderObj(n), getFolderById: () => { throw new Error('not on this server'); }, getFileById: (id) => { if (!has(id)) throw new Error('No such file'); return fileObj(id); }, Access: {}, Permission: {} },
  };
}

/**
 * The world the script runs in. sheets: { name: Sheet }. opt: { props, photos (photoStore), http, journal (array that collects changes) }.
 * Called with only (sheets, extra) it behaves like the test mock, so the Expense app's test suite runs against it.
 */
function makeContext(sheets, opt) {
  opt = opt || {};
  const props = opt.props || {};
  const cache = new Map();
  const files = [];
  const newSheet = (n) => { const sh = new Sheet(n); sh.journal = opt.journal || null; sh.display = opt.display || null; sheets[n] = sh; return sh; };
  const book = { getSheetByName: (n) => sheets[n] || null, insertSheet: newSheet, getSheets: () => Object.values(sheets), getId: () => 'ERP', getSpreadsheetTimeZone: () => 'Asia/Kolkata' };
  const testFolder = { getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => testFolder, getId: () => 'FOLDER', getUrl: () => 'https://drive/folder',
    createFile: (blob) => { const f = { name: blob.name, getUrl: () => 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0' + files.length + '/view', getId: () => 'F' + files.length, setSharing() {} }; files.push(f); return f; } };
  const ctx = {
    console, Logger: { log() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => book, openById: () => book, flush() {},
      newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, setHelpText: () => b, requireCheckbox: () => b, build: () => ({}) }; return b; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (props[k] === undefined ? null : props[k]), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => { const e = cache.get(k); if (!e) return null; if (e.until < Date.now()) { cache.delete(k); return null; } return e.v; },
      put: (k, v, sec) => { if (cache.size > 5000) cache.clear(); cache.set(k, { v: String(v), until: Date.now() + (sec || 600) * 1000 }); },
      remove: (k) => { cache.delete(k); } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, tryLock: () => true }) },
    ContentService: { createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    DriveApp: opt.drive ? opt.drive : opt.photos ? opt.photos.DriveApp : { getFolderById: () => testFolder, getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => testFolder, Access: {}, Permission: {} },
    ScriptApp: { getOAuthToken: () => { throw new Error('not on Google'); } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'UTF-8' },
      computeDigest: (alg, v) => signed(crypto.createHash(alg).update(toBuf(v)).digest()),
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest()),
      base64EncodeWebSafe: (b) => toBuf(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => Buffer.from(String(s), 'base64'), base64Encode: (b) => toBuf(b).toString('base64'),
      getUuid: () => crypto.randomUUID(),
      newBlob: (data, mime, name) => ({ getBytes: () => (typeof data === 'string' ? signed(toBuf(data)) : toBuf(data)), getContentType: () => mime, getName: () => name, name, mime }),
      formatDate, sleep: (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(ms, 5000)); },
    },
    UrlFetchApp: { fetch: opt.http || (() => { throw new Error('no fetch in test'); }) },
    _props: props, _files: files, _clearCache: () => cache.clear(),
    Date, JSON, Math, String, Number, Object, Array, Error, isFinite, parseInt, parseFloat, RegExp, Buffer,
  };
  for (const sh of Object.values(sheets)) { sh.journal = opt.journal || null; sh.display = opt.display || null; }
  if (!opt.props && !opt.photos && !opt.drive) Object.assign(ctx, opt); // test use: (sheets, extra)
  vm.createContext(ctx);
  return ctx;
}

const load = (ctx, file) => vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
const post = (ctx, body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);

/** The three data tabs in the form the dashboard copy expects (same as the sheet's erpExport). */
function exportOf(sheets, people) {
  const dump = (name) => {
    const sh = sheets[name]; if (!sh) return { headers: [], rows: [] };
    const nc = sh.getLastColumn(), rows = [];
    const headers = (sh.data[0] || []).slice(0, nc).map((x) => String(blank(x) ? '' : x).trim()); while (headers.length < nc) headers.push('');
    let last = 0; sh.data.forEach((r, i) => { if (i > 0 && String(blank(r[0]) ? '' : r[0]).trim() !== '') last = i; });
    for (let i = 1; i <= last; i++) {
      const r = sh.data[i]; if (String(blank(r[0]) ? '' : r[0]).trim() === '') continue;
      const out = [i + 1]; for (let j = 0; j < nc; j++) { const v = r[j]; out.push(v instanceof Date ? formatDate(v, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss') : blank(v) ? '' : v); }
      rows.push(out);
    }
    return { headers, rows };
  };
  return { at: formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'), people: people || [], claims: dump('Expense Log'), advances: dump('Advances'), requests: dump('Advance Requests') };
}

const encodeRow = (row) => row.map((v) => (v instanceof Date ? { d: v.getTime() } : blank(v) ? '' : v));
const decodeRow = (row) => row.map((v) => (v && typeof v === 'object' && 'd' in v ? new Date(v.d) : v));

module.exports = { Sheet, Range, makeContext, load, post, formatDate, sheetDate, httpSync, photoStore, fileStore, exportOf, encodeRow, decodeRow };
