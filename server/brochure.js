'use strict';
// The B2B price list as a brochure (A4 PDF, a few pages): on top the godown and its map QR, then every category in two
// columns: the product's small photo, its sizes, rate and pallet rate. Always made from the latest published list, the stock and the photos.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const qrcode = require('qrcode-generator');

const FONT = path.join(__dirname, 'fonts', 'FiraSans-Regular.ttf');
const BOLD = path.join(__dirname, 'fonts', 'FiraSans-SemiBold.ttf');
const LOGO = path.join(__dirname, 'fonts', 'avip-logo.png');
const GREEN = '#0e6b3c', INK = '#16241c', MUTED = '#5b6a61', LINE = '#dfe6e1', SOFT = '#f3f6f4', TAG_BG = '#e1f3e8', TAG = '#1b7f4b';
// What the cover says about us. The map link is also the QR code.
const US = {
  name: 'AVIP Business Solutions LLP', godown: 'AVIP Solar Godown',
  address: 'AIIMS - Naubatpur New Nahar Road, Patna - 801109, Bihar',
  map: 'https://share.google/xbETo9rk1LruzfEMC',
  phones: ['99394 76289', '99394 00735'], email: 'support@avipsolar.in', web: 'avipsolar.in',
};
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Today in India, as "21 December 2026" and "21-Dec-2026". */
function day() { const d = new Date(Date.now() + 330 * 60000); return { long: `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`, short: `${String(d.getUTCDate()).padStart(2, '0')}-${MON[d.getUTCMonth()].slice(0, 3)}-${d.getUTCFullYear()}` }; }
/** A stored time ("2026-12-21 10:05:00", or a Date) as "21-Dec-2026". */
function dmy(at) { const t = at instanceof Date ? new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString() : String(at || ''); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); return m ? `${m[3]}-${MON[+m[2] - 1].slice(0, 3)}-${m[1]}` : ''; }
const money = (x) => Number(x).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const isPallet = (it) => /^pallet$/i.test(it.pack || '');
const hasRate = (it) => String(it.rate == null ? '' : it.rate).trim() !== '' && Number.isFinite(Number(it.rate));

/**
 * The cards of the brochure: one per product and brand inside a category, with a line per size. A pallet line joins the size
 * above it. Lines without a rate are left out (not available as of now). `stock` is prices.stockView, `photos` circle.photoRows.
 */
function cards(items, stock, photos) {
  const pic = new Map(); for (const r of photos || []) if (r.url) pic.set(r.pid, r.url);
  const byName = new Map(); for (const r of photos || []) if (r.url) byName.set((r.product + '|' + r.brand).toLowerCase(), r.url);
  const cats = []; let cat = null, card = null, line = null;
  for (const it of items || []) {
    if (!cat || cat.name !== it.category) { cat = { name: it.category, gst: new Set(), cards: [] }; cats.push(cat); card = null; line = null; }
    if (isPallet(it)) {
      if (line && hasRate(it) && String(line.brand) === String(it.brand || '') && String(line.spec) === String(it.spec || '')) line.pallet = { rate: Number(it.rate), qty: String(it.min_qty || '').trim() };
      continue;
    }
    line = null;
    if (!hasRate(it)) continue;
    const key = (String(it.product || '') + '|' + String(it.brand || '')).toLowerCase();
    if (!card || card.key !== key) { card = { key, product: String(it.product || ''), brand: String(it.brand || ''), photo: '', inStock: false, basis: '', lines: [] }; cat.cards.push(card); }
    const st = stock && stock[it.pid];
    if (st && !st.manual ? st.on : Number(it.in_stock)) card.inStock = true;
    if (!card.photo) card.photo = pic.get(it.pid) || byName.get(key) || '';
    if (it.gst) cat.gst.add(String(it.gst));
    const basis = String(it.rate_basis || '').trim();
    if (!card.basis) card.basis = basis;
    line = { brand: String(it.brand || ''), spec: String(it.spec || ''), rate: Number(it.rate), basis, min: Number(it.min_qty) > 1 ? String(it.min_qty) : '', pallet: null };
    card.lines.push(line);
  }
  return cats.filter((c) => c.cards.length).map((c) => ({ name: c.name, gst: [...c.gst].join(' / '), cards: c.cards }));
}

// ---- photos: made small once (a phone photo is 1200 px, the list shows it small), kept in memory by its link
const small = new Map(); // link -> { buf } or { none: time }
const SIDE = 150, KEEP = 400;
function shrink(buf) {
  let w, h, data;
  if (buf[0] === 0xff && buf[1] === 0xd8) { const d = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 200, maxResolutionInMP: 40 }); w = d.width; h = d.height; data = d.data; }
  else if (buf[0] === 0x89 && buf[1] === 0x50) { const d = PNG.sync.read(buf); w = d.width; h = d.height; data = d.data; }
  else return null;
  const k = Math.min(1, SIDE / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const out = Buffer.alloc(W * H * 4), sx = w / W, sy = h / H;
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < h; yy++) for (let xx = x0; xx < x1 && xx < w; xx++) {
        const i = (yy * w + xx) * 4, a = data[i + 3] / 255; // a see-through PNG sits on white
        r += data[i] * a + 255 * (1 - a); g += data[i + 1] * a + 255 * (1 - a); b += data[i + 2] * a + 255 * (1 - a); n++;
      }
      const o = (y * W + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return jpeg.encode({ data: out, width: W, height: H }, 82).data;
}
const driveSrc = (u) => { const m = /(?:\/d\/|[?&]id=)([-\w]{20,})/.exec(u); return /drive\.google\.com|docs\.google\.com/.test(u) && m ? 'https://lh3.googleusercontent.com/d/' + m[1] : u; };
/** A photo kept on this server is read from its file; a link is fetched (https only, 6 s, 8 MB). */
async function original(url, ownFile) {
  const f = ownFile && ownFile(url);
  if (f) return fs.readFileSync(f);
  const u = new URL(driveSrc(url));
  if (u.protocol !== 'https:' || /^(localhost|\[|\d+\.\d+\.\d+\.\d+$)/i.test(u.hostname) || !u.hostname.includes('.')) return null;
  const r = await fetch(u, { signal: AbortSignal.timeout(6000), headers: { Accept: 'image/jpeg,image/png' } });
  if (!r.ok || Number(r.headers.get('content-length') || 0) > 8e6) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length > 8e6 ? null : buf;
}
async function photo(url, ownFile) {
  if (!url) return null;
  const had = small.get(url);
  if (had && (had.buf || Date.now() - had.none < 10 * 60000)) return had.buf || null;
  let buf = null;
  try { const o = await original(url, ownFile); buf = o ? shrink(o) : null; } catch (e) { console.error('Brochure photo:', String(e.message || e).slice(0, 120)); }
  if (small.size >= KEEP) small.delete(small.keys().next().value);
  small.set(url, buf ? { buf } : { none: Date.now() });
  return buf;
}

// ---- drawing
function qr(doc, text, x, y, size) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), quiet = 2, m = size / (n + quiet * 2);
  doc.rect(x, y, size, size).fill('#fff');
  doc.fillColor('#000');
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(x + (c + quiet) * m, y + (r + quiet) * m, m + 0.05, m + 0.05).fill();
}
/** A picture inside a soft square, whole and centred; without one, a plain square (with the words "Photo soon" when it is large). */
function picture(doc, buf, x, y, w, h, r) {
  doc.roundedRect(x, y, w, h, r).fill(buf ? '#fff' : SOFT);
  if (buf) { try { doc.save(); doc.roundedRect(x, y, w, h, r).clip(); doc.image(buf, x, y, { fit: [w, h], align: 'center', valign: 'center' }); doc.restore(); doc.roundedRect(x, y, w, h, r).lineWidth(0.6).strokeColor(LINE).stroke(); return; } catch (_) { doc.restore(); doc.roundedRect(x, y, w, h, r).fill(SOFT); } }
  if (w >= 60) doc.font('r').fontSize(7.5).fillColor('#9aa69f').text('Photo soon', x, y + h / 2 - 4, { width: w, align: 'center', lineBreak: false });
}

/** The top of the first page: who we are and the date on the left, the godown with its map QR on the right. Returns the y below. */
function masthead(doc, dy, L, R, y) {
  const bw = 292, bx = R - bw, bh = 92;
  try { doc.image(LOGO, L, y, { fit: [150, 52] }); } catch (_) {}
  doc.font('b').fontSize(19).fillColor(INK).text('B2B Price List', L, y + 54, { lineBreak: false });
  const label = 'Rates as on ', py = y + 78;
  doc.font('r').fontSize(8.5); const lw = doc.widthOfString(label); doc.font('b'); const dw = doc.widthOfString(dy.long);
  doc.roundedRect(L, py, lw + dw + 18, 16, 8).fill(GREEN);
  doc.fillColor('#fff').font('r').text(label, L + 9, py + 3.5, { lineBreak: false }).font('b').text(dy.long, L + 9 + lw, py + 3.5, { lineBreak: false });
  doc.roundedRect(bx, y, bw, bh, 9).lineWidth(1.2).strokeColor(GREEN).stroke();
  const qs = 68, qx = bx + bw - qs - 9, qy = y + 6;
  qr(doc, US.map, qx, qy, qs); doc.link(qx, qy, qs, qs, US.map);
  doc.font('r').fontSize(6.5).fillColor(MUTED).text('Scan for Google location', qx - 6, qy + qs + 2, { width: qs + 12, align: 'center', lineBreak: false });
  const tx = bx + 10, tw = qx - tx - 8;
  doc.save().translate(tx, y + 8).scale(0.5).path('M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z').fill(GREEN).circle(12, 9, 2.6).fill('#fff').restore();
  doc.font('b').fontSize(10.5).fillColor(GREEN).text('Visit our godown', tx + 15, y + 8, { lineBreak: false });
  doc.font('b').fontSize(8.5).fillColor(INK).text(US.godown, tx, y + 24, { width: tw, lineBreak: false });
  doc.font('r').fontSize(8).text(US.address, tx, y + 35, { width: tw });
  const my = doc.y + 1, mt = US.map.replace(/^https:\/\//, '');
  doc.fontSize(7.5).fillColor(GREEN).text(mt, tx, my, { lineBreak: false }); doc.link(tx, my, doc.widthOfString(mt), 10, US.map);
  let px = tx; const cy = y + bh - 19;
  doc.font('b').fontSize(11.5).fillColor(INK);
  for (const p of US.phones) { const pw = doc.widthOfString(p); doc.text(p, px, cy, { lineBreak: false }); doc.link(px, cy, pw, 13, 'tel:+91' + p.replace(/\D/g, '')); px += pw + 10; }
  return y + bh + 12;
}

const PIC = 24, LINE_H = 10, CAT_H = 19;
/** A text cut to a width, with ... when it is longer. */
function fit(doc, t, w) { t = String(t); if (doc.widthOfString(t) <= w) return t; while (t.length > 1 && doc.widthOfString(t + '…') > w) t = t.slice(0, -1); return t.trimEnd() + '…'; }
/** One product and brand in a column: a small photo, its name, then a line per size. */
function plan(doc, c, w) {
  const tw = w - PIC - 6;
  doc.font('b').fontSize(8.5);
  const head = c.product + (c.brand ? '  ' + c.brand : ''), nameH = Math.min(doc.heightOfString(head, { width: tw - (c.inStock ? 36 : 0) }), 21);
  return { tw, nameH, h: Math.max(PIC + 4, nameH + 1 + c.lines.length * LINE_H + 4) };
}
function drawItem(doc, c, p, buf, x, y, w, catBasis) {
  picture(doc, buf, x, y, PIC, PIC, 4);
  const tx = x + PIC + 6;
  if (c.inStock) { doc.font('r').fontSize(6.5); const t = doc.widthOfString('In stock') + 8; doc.roundedRect(x + w - t, y, t, 9.5, 4.7).fill(TAG_BG); doc.fillColor(TAG).text('In stock', x + w - t + 4, y + 1.6, { lineBreak: false }); }
  doc.font('b').fontSize(8.5).fillColor(INK).text(c.product, tx, y, { width: p.tw - (c.inStock ? 36 : 0), height: 21, ellipsis: true, continued: !!c.brand });
  if (c.brand) doc.font('b').fontSize(7.5).fillColor(GREEN).text('  ' + c.brand.toUpperCase());
  let ty = y + p.nameH + 1;
  const rateR = tx + p.tw * 0.62, end = x + w;
  for (const l of c.lines) {
    doc.font('r').fontSize(8).fillColor('#34433a').text(fit(doc, (l.spec || '-') + (l.min ? '  (min ' + l.min + ')' : ''), p.tw * 0.62 - 50), tx, ty, { lineBreak: false });
    doc.font('b').fontSize(8.5).fillColor(INK).text('₹ ' + money(l.rate), rateR - 60, ty - 0.3, { width: 60, align: 'right', lineBreak: false });
    const side = l.pallet ? 'pallet ₹ ' + money(l.pallet.rate) + (l.pallet.qty ? ' · ' + l.pallet.qty + ' pcs' : '') : (!catBasis && l.basis ? l.basis.toLowerCase() : '');
    if (side) doc.font('r').fontSize(7).fillColor(MUTED).text(side, rateR + 4, ty + 0.8, { width: end - rateR - 4, align: 'right', lineBreak: false });
    ty += LINE_H;
  }
  doc.moveTo(x, y + p.h - 2).lineTo(x + w, y + p.h - 2).lineWidth(0.4).strokeColor('#e6ebe7').stroke();
}

/** The brochure as a PDF. d: { cats (from cards()), updated (the day the list was published, as text), ownFile(url) -> file path or null }. */
async function pdf(d) {
  const cats = d.cats || [], dy = day(), updated = d.updated || dy.short;
  // every photo first, a few at a time
  const urls = [...new Set(cats.flatMap((c) => c.cards.map((k) => k.photo)).filter(Boolean))], bufs = new Map();
  for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map(async (u) => bufs.set(u, await photo(u, d.ownFile))));
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: 'AVIP Solar B2B Price List ' + dy.short, Author: US.name } });
  const parts = []; doc.on('data', (b) => parts.push(b));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(parts))); doc.on('error', rej); });
  doc.registerFont('r', FONT); doc.registerFont('b', BOLD);

  // two columns, filled top to bottom, left then right, page after page
  const L = 30, R = doc.page.width - 30, GAP = 16, cw = (R - L - GAP) / 2, BOTTOM = doc.page.height - 40;
  let top = masthead(doc, dy, L, R, 26), col = 0, y = top;
  doc.moveTo(L, top - 5).lineTo(R, top - 5).lineWidth(1.5).strokeColor(GREEN).stroke(); top += 3; y = top;
  const next = () => { if (col === 0) col = 1; else { doc.addPage(); col = 0; top = 30; } y = top; };
  const x = () => L + col * (cw + GAP);
  const band = (c, basis, again) => {
    doc.roundedRect(x(), y, cw, CAT_H - 4, 3).fill(GREEN);
    doc.font('b').fontSize(9).fillColor('#fff').text(c.name + (again ? ' (continued)' : ''), x() + 6, y + 3, { width: cw - 120, lineBreak: false, ellipsis: true });
    doc.font('r').fontSize(7).text((basis ? 'Rate ' + basis.toLowerCase().replace(/\bwp\b/, 'Wp') + ' · ' : '') + (c.gst ? 'GST ' + c.gst + '% extra' : 'before GST'), x() + cw - 116, y + 4.3, { width: 110, align: 'right', lineBreak: false });
    y += CAT_H;
  };
  for (const c of cats) {
    const lines = c.cards.flatMap((k) => k.lines), b0 = lines.length ? lines[0].basis : '';
    const basis = b0 && lines.every((l) => l.basis.toLowerCase() === b0.toLowerCase()) ? b0 : '';
    c.cards.forEach((k, i) => {
      const p = plan(doc, k, cw);
      if (i === 0) { if (y > top) y += 5; if (y + CAT_H + p.h > BOTTOM) next(); band(c, basis, false); }
      else if (y + p.h > BOTTOM) { next(); band(c, basis, true); }
      drawItem(doc, k, p, bufs.get(k.photo), x(), y, cw, basis);
      y += p.h;
    });
  }
  if (!cats.length) { doc.font('r').fontSize(11).fillColor(MUTED).text('The price list has no rates right now. Please call us.', L, y, { width: R - L }); y = doc.y + 8; }
  const note = 'Tentative price list: certain rates can have a minor change during billing based on procurement prices. A product not listed here is not available as of now. Rates are before GST. A pallet rate applies on a full pallet.';
  doc.font('r').fontSize(7.5); const nh = doc.heightOfString(note, { width: cw - 14, lineGap: 1 }) + 12;
  if (y + nh + 6 > BOTTOM) next(); else y += 6;
  doc.roundedRect(x(), y, cw, nh, 5).fill(SOFT);
  doc.fillColor('#34433a').text(note, x() + 7, y + 6, { width: cw - 14, lineGap: 1 });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i); const fy = doc.page.height - 30;
    doc.moveTo(L, fy).lineTo(R, fy).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.font('r').fontSize(7.5).fillColor(MUTED).text(`${US.name} · B2B Price List · rates updated ${updated} · ${US.email}`, L, fy + 6, { lineBreak: false });
    doc.text(`${US.phones.join(' / ')}  ·  Page ${i + 1} of ${range.count}`, L, fy + 6, { width: R - L, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

// ---- the latest brochure, made again only when the list, the stock or a photo has changed
let last = null; // { key, buf, until }: with a photo that could not be fetched it is kept ten minutes only
let making = null;
async function latest(d) {
  const cats = cards(d.items, d.stock, d.photos);
  const key = crypto.createHash('sha1').update(JSON.stringify([cats, day().short, d.updated])).digest('hex');
  if (last && last.key === key && Date.now() < last.until) return last;
  if (making && making.key === key) return making.job;
  const job = pdf({ cats, updated: d.updated, ownFile: d.ownFile }).then((buf) => {
    const missed = cats.some((c) => c.cards.some((k) => k.photo && !(small.get(k.photo) || {}).buf));
    last = { key, buf, until: missed ? Date.now() + 10 * 60000 : Infinity }; return last;
  }).finally(() => { if (making && making.key === key) making = null; });
  making = { key, job };
  return job;
}

module.exports = { US, cards, pdf, latest, shrink, day, dmy };
