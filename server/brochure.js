'use strict';
// The B2B price list as a brochure (A4 PDF): a cover with the godown and its map QR, then every category as cards with the
// product's photo, its sizes, rate and pallet rate. Always made from the latest published list, the stock and the photos.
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

// ---- photos: made small once (a phone photo is 1200 px, a card needs 330), kept in memory by its link
const small = new Map(); // link -> { buf } or { none: time }
const SIDE = 330, KEEP = 400;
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
/** A picture inside a soft square, whole and centred; without one, the words "Photo soon". */
function picture(doc, buf, x, y, w, h, r) {
  doc.roundedRect(x, y, w, h, r).fill(buf ? '#fff' : SOFT);
  if (buf) { try { doc.save(); doc.roundedRect(x, y, w, h, r).clip(); doc.image(buf, x, y, { fit: [w, h], align: 'center', valign: 'center' }); doc.restore(); doc.roundedRect(x, y, w, h, r).lineWidth(0.6).strokeColor(LINE).stroke(); return; } catch (_) { doc.restore(); doc.roundedRect(x, y, w, h, r).fill(SOFT); } }
  doc.font('r').fontSize(7.5).fillColor('#9aa69f').text('Photo soon', x, y + h / 2 - 4, { width: w, align: 'center', lineBreak: false });
}

function cover(doc, d, pics) {
  const W = doc.page.width, H = doc.page.height, L = 46, R = W - 46;
  try { doc.image(LOGO, L, 40, { fit: [170, 60] }); } catch (_) {}
  doc.font('b').fontSize(10.5).fillColor(GREEN).text('B2B PRICE LIST', L, 126, { characterSpacing: 2 });
  doc.font('b').fontSize(34).fillColor(INK).text('Solar products for\ndealers and installers', L, 144, { lineGap: -3 });
  doc.font('r').fontSize(12.5).fillColor(MUTED).text(d.catLine, L, doc.y + 8, { width: 400 });
  const py = doc.y + 14, label = 'Rates as on ', dt = d.day.long;
  doc.font('r').fontSize(11.5); const lw = doc.widthOfString(label); doc.font('b'); const dw = doc.widthOfString(dt);
  doc.roundedRect(L, py, lw + dw + 28, 26, 13).fill(GREEN);
  doc.fillColor('#fff').font('r').text(label, L + 14, py + 6.5, { lineBreak: false }).font('b').text(dt, L + 14 + lw, py + 6.5, { lineBreak: false });
  // the godown box and the strip sit at the bottom; the photos take what is between
  const stripH = 58, boxH = 132, boxY = H - stripH - 22 - boxH, gy = py + 46, gh = boxY - 20 - gy;
  if (pics.length && gh > 60) { const gap = 6, n = pics.length, w = (R - L - gap * (n - 1)) / n; pics.forEach((b, i) => picture(doc, b, L + i * (w + gap), gy, w, gh, 8)); }
  doc.roundedRect(L, boxY, R - L, boxH, 12).lineWidth(1.6).strokeColor(GREEN).stroke();
  const qs = 96, qx = R - 18 - qs, qy = boxY + 12;
  qr(doc, US.map, qx, qy, qs);
  doc.link(qx, qy, qs, qs, US.map);
  doc.font('r').fontSize(8).fillColor(MUTED).text('Scan for Google location', qx - 10, qy + qs + 4, { width: qs + 20, align: 'center' });
  const tx = L + 18, tw = qx - tx - 16;
  doc.save().translate(tx, boxY + 16).scale(0.72).path('M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z').fill(GREEN).circle(12, 9, 2.6).fill('#fff').restore();
  doc.font('b').fontSize(15).fillColor(GREEN).text('Visit our godown', tx + 22, boxY + 16, { lineBreak: false });
  doc.font('b').fontSize(11.5).fillColor(INK).text(US.godown, tx, boxY + 42, { width: tw });
  doc.font('r').fontSize(11).text(US.address, { width: tw });
  const my = doc.y, mt = US.map.replace(/^https:\/\//, '');
  doc.fontSize(10).fillColor(GREEN).text(mt, tx, my, { width: tw, lineBreak: false });
  doc.link(tx, my, doc.widthOfString(mt), 13, US.map);
  const cy = boxY + boxH - 32;
  doc.font('r').fontSize(9.5).fillColor(MUTED).text('Call / WhatsApp', tx, cy + 6, { lineBreak: false });
  let px = tx + doc.widthOfString('Call / WhatsApp') + 12;
  doc.font('b').fontSize(16).fillColor(INK);
  for (const p of US.phones) { const pw = doc.widthOfString(p); doc.text(p, px, cy, { lineBreak: false }); doc.link(px, cy, pw, 18, 'tel:+91' + p.replace(/\D/g, '')); px += pw + 14; }
  doc.rect(0, H - stripH, W, stripH).fill(GREEN);
  doc.fillColor('#fff').font('b').fontSize(10.5).text(US.name, L, H - stripH + 15, { lineBreak: false });
  doc.font('r').fontSize(10).text('Solar products for dealers and installers', L, H - stripH + 30, { lineBreak: false });
  doc.text(US.email, L, H - stripH + 15, { width: R - L, align: 'right', lineBreak: false }).text(US.web, L, H - stripH + 30, { width: R - L, align: 'right', lineBreak: false });
}

const PAD = 8, PIC = 78, GAP = 10;
/** How a card is laid out: the columns of its small table and its height. */
function plan(doc, c, w) {
  const iw = w - PAD * 3 - PIC, pallet = c.lines.some((l) => l.pallet);
  const cols = pallet ? [iw * 0.3, iw * 0.32, iw * 0.38] : [iw * 0.52, iw * 0.48];
  doc.font('b').fontSize(11.5); const nameH = doc.heightOfString(c.product, { width: iw });
  const rows = c.lines.map((l) => { doc.font('r').fontSize(8.5); return Math.max(15, doc.heightOfString(l.spec || '-', { width: cols[0] - 3 }) + 5 + (l.min ? 9 : 0)); });
  const h = Math.max(PIC + PAD * 2, PAD + 11 + nameH + 4 + 12 + rows.reduce((a, b) => a + b, 0) + PAD - 2);
  return { iw, cols, pallet, nameH, rows, h };
}
function drawCard(doc, c, p, buf, x, y, w) {
  doc.roundedRect(x, y, w, p.h, 9).lineWidth(0.8).strokeColor(LINE).stroke();
  picture(doc, buf, x + PAD, y + PAD, PIC, PIC, 6);
  const ix = x + PAD * 2 + PIC; let ty = y + PAD;
  if (c.inStock) { doc.font('r').fontSize(7.5); const tw = doc.widthOfString('In stock') + 12; doc.roundedRect(ix + p.iw - tw, ty - 1, tw, 11, 5.5).fill(TAG_BG); doc.fillColor(TAG).text('In stock', ix + p.iw - tw + 6, ty + 1, { lineBreak: false }); }
  doc.font('b').fontSize(8).fillColor(GREEN).text((c.brand || ' ').toUpperCase(), ix, ty + 1, { width: p.iw - 50, lineBreak: false, ellipsis: true, characterSpacing: 0.6 });
  ty += 11;
  doc.font('b').fontSize(11.5).fillColor(INK).text(c.product, ix, ty, { width: p.iw });
  ty += p.nameH + 4;
  const right = (t, col, yy, o) => doc.text(t, ix + p.cols.slice(0, col).reduce((a, b) => a + b, 0), yy, Object.assign({ width: p.cols[col], align: 'right', lineBreak: false }, o || {}));
  const basis = c.lines.every((l) => l.basis.toLowerCase() === c.basis.toLowerCase()) ? c.basis : '';
  doc.font('r').fontSize(7.5).fillColor(MUTED).text('Spec', ix, ty, { lineBreak: false });
  right('Rate' + (basis ? ' ' + basis.replace(/\bwp\b/i, 'Wp').replace(/^Per\b/, 'per') : ''), 1, ty);
  if (p.pallet) right('Pallet rate', 2, ty);
  ty += 11; doc.moveTo(ix, ty).lineTo(ix + p.iw, ty).lineWidth(0.6).strokeColor(LINE).stroke(); ty += 1;
  c.lines.forEach((l, i) => {
    doc.font('r').fontSize(8.5).fillColor(INK).text(l.spec || '-', ix, ty + 3, { width: p.cols[0] - 3 });
    if (l.min) doc.fontSize(7).fillColor(MUTED).text('min ' + l.min, ix, doc.y, { lineBreak: false });
    doc.font('b').fontSize(10).fillColor(INK); right('₹ ' + money(l.rate), 1, ty + 2);
    if (!basis && l.basis) { doc.font('r').fontSize(6.5).fillColor(MUTED); right(l.basis.toLowerCase(), 1, ty + 13); }
    if (p.pallet) { doc.font('r').fontSize(8).fillColor(MUTED); right(l.pallet ? '₹ ' + money(l.pallet.rate) + (l.pallet.qty ? ' · ' + l.pallet.qty + ' pcs' : '') : '—', 2, ty + 3.5); }
    ty += p.rows[i];
    if (i < c.lines.length - 1) doc.moveTo(ix, ty).lineTo(ix + p.iw, ty).lineWidth(0.4).strokeColor('#eef2ef').stroke();
  });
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
  const names = cats.map((c) => c.name);
  const coverPics = []; for (const c of cats) { const k = c.cards.find((x) => bufs.get(x.photo)); if (k && coverPics.length < 4) coverPics.push(bufs.get(k.photo)); }
  cover(doc, { day: dy, catLine: (names.length > 6 ? names.slice(0, 6).join(', ') + ' and more' : names.join(', ')) + (names.length ? ', from our godown in Patna.' : '') }, coverPics);

  const L = 38, R = doc.page.width - 38, TOP = 36, BOTTOM = doc.page.height - 48, cw = (R - L - GAP) / 2;
  let y = BOTTOM + 1, fresh = false;
  const page = () => { doc.addPage(); y = TOP; fresh = true; };
  const band = (c, again) => {
    let x = L;
    if (fresh) { try { doc.image(LOGO, L, y, { fit: [78, 28] }); x = L + 90; } catch (_) {} }
    doc.font('b').fontSize(17).fillColor(INK).text(c.name + (again ? ' (continued)' : ''), x, y, { width: R - x, lineBreak: false, ellipsis: true });
    doc.font('r').fontSize(8.5).fillColor(MUTED).text('Rates before GST' + (c.gst ? ' · GST ' + c.gst + '% extra' : ''), x, y + 20, { lineBreak: false });
    y += 36; doc.moveTo(L, y).lineTo(R, y).lineWidth(2).strokeColor(GREEN).stroke(); y += 12; fresh = false;
  };
  for (const c of cats) {
    const plans = c.cards.map((k) => plan(doc, k, cw));
    for (let i = 0; i < c.cards.length; i += 2) {
      const h = Math.max(plans[i].h, plans[i + 1] ? plans[i + 1].h : 0);
      if (i === 0) { if (y + 48 + h > BOTTOM) page(); else y += 14; band(c, false); }
      else if (y + h > BOTTOM) { page(); band(c, true); }
      drawCard(doc, c.cards[i], Object.assign({}, plans[i], { h }), bufs.get(c.cards[i].photo), L, y, cw);
      if (c.cards[i + 1]) drawCard(doc, c.cards[i + 1], Object.assign({}, plans[i + 1], { h }), bufs.get(c.cards[i + 1].photo), L + cw + GAP, y, cw);
      y += h + GAP;
    }
  }
  if (!cats.length) { page(); doc.font('r').fontSize(12).fillColor(MUTED).text('The price list has no rates right now. Please call us.', L, y, { width: R - L }); y = doc.y + 10; }
  const note = 'This is a tentative price list. Certain rates can have a minor change during billing based on procurement prices. A product not listed here is not available as of now. Rates are before GST. A pallet rate applies on a full pallet.';
  doc.font('r').fontSize(8.5); const nh = doc.heightOfString(note, { width: R - L - 24, lineGap: 2 }) + 34;
  if (y + nh + 6 > BOTTOM) page(); else y += 6;
  doc.roundedRect(L, y, R - L, nh, 9).fill(SOFT);
  doc.font('b').fontSize(9).fillColor(INK).text('Please note', L + 12, y + 10, { lineBreak: false });
  doc.font('r').fontSize(8.5).fillColor('#34433a').text(note, L + 12, y + 24, { width: R - L - 24, lineGap: 2 });

  const range = doc.bufferedPageRange();
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(i); const fy = doc.page.height - 34;
    doc.moveTo(L, fy).lineTo(R, fy).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.font('r').fontSize(7.5).fillColor(MUTED).text(`${US.name} · B2B Price List · rates updated ${updated}`, L, fy + 7, { lineBreak: false });
    doc.text(`${US.phones.join(' / ')}  ·  Page ${i + 1} of ${range.count}`, L, fy + 7, { width: R - L, align: 'right', lineBreak: false });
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
