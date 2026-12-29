'use strict';
// The installers or transporters list as an A4 PDF, for the team to send to dealers and vendors from the app: always the list as it is now.
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const { US, day } = require('./brochure');

const FONT = path.join(__dirname, 'fonts', 'FiraSans-Regular.ttf');
const BOLD = path.join(__dirname, 'fonts', 'FiraSans-SemiBold.ttf');
const LOGO = path.join(__dirname, 'fonts', 'avip-logo.png');
const GREEN = '#0e6b3c', INK = '#16241c', MUTED = '#5b6a61', LINE = '#dfe6e1', SOFT = '#f3f6f4', NOTE_BG = '#fff4e0';

/** "mir zafar" as "Mir Zafar"; codes in capitals (AIIMS) stay. The same as the app shows it. */
const title = (s) => String(s || '').split(/\s+/).filter(Boolean).map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(' ');
const phone = (p) => String(p).replace(/^(\d{5})(\d{5})$/, '$1 $2');

/** The rows of one list in groups: transporters by vehicle type, installers in one group. `type` keeps one vehicle type. */
function groups(kind, rows, type) {
  const out = new Map(), want = title(type).toLowerCase();
  for (const r of rows) {
    const t = kind === 'transporters' ? title(r.vehicle_type) || 'Other vehicles' : '';
    if (want && t.toLowerCase() !== want) continue;
    if (!out.has(t)) out.set(t, []);
    out.get(t).push({ name: title(r.name), phone: String(r.phone), location: title(r.location), extra: kind === 'transporters' ? String(r.vehicle_no || '') : title(r.area) });
  }
  return [...out].map(([name, list]) => ({ name, list }));
}

function make(kind, gs) {
  const tr = kind === 'transporters', what = tr ? 'Transporters' : 'Solar Installers', dy = day(), total = gs.reduce((n, g) => n + g.list.length, 0);
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `AVIP Solar ${what} ${dy.short}`, Author: US.name } });
  const parts = []; doc.on('data', (b) => parts.push(b));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(parts))); doc.on('error', rej); });
  doc.registerFont('r', FONT); doc.registerFont('b', BOLD);
  const L = 36, R = doc.page.width - 36, W = R - L, BOTTOM = doc.page.height - 44;
  // number, name, location, vehicle number or work area, phone
  const X = [L + 8, L + 34, L + 180, L + 318, R - 100], CW = [22, 140, 132, R - 108 - (L + 318), 92];
  let y = 30;
  try { doc.image(LOGO, L, y, { fit: [140, 48] }); } catch (_) {}
  doc.font('b').fontSize(20).fillColor(INK).text(what, L, y + 4, { width: W, align: 'right', lineBreak: false });
  doc.font('r').fontSize(9.5).fillColor(MUTED).text(`${total} listed · as on ${dy.long}`, L, y + 30, { width: W, align: 'right', lineBreak: false });
  y += 58;
  doc.moveTo(L, y).lineTo(R, y).lineWidth(1.5).strokeColor(GREEN).stroke(); y += 10;
  const note = 'Listed by AVIP for your convenience. Please agree rates and work terms directly with them. Tap a number to call.';
  doc.roundedRect(L, y, W, 22, 5).fill(NOTE_BG); doc.font('r').fontSize(9).fillColor(INK).text(note, L + 9, y + 6, { lineBreak: false }); y += 32;

  const head = (g, again) => {
    if (g.name) { doc.font('b').fontSize(12).fillColor(GREEN).text(g.name + (again ? ' (continued)' : `  (${g.list.length})`), L, y, { lineBreak: false }); y += 18; }
    doc.roundedRect(L, y, W, 18, 3).fill(GREEN); doc.font('b').fontSize(8.5).fillColor('#fff');
    ['#', 'Name', 'Location', tr ? 'Vehicle number' : 'Works in', 'Mobile'].forEach((t, i) => doc.text(t, X[i], y + 4.5, { lineBreak: false }));
    y += 18;
  };
  for (const g of gs) {
    if (y + 36 + 26 > BOTTOM) { doc.addPage(); y = 30; }
    head(g, false);
    g.list.forEach((e, i) => {
      doc.font('b').fontSize(10); const hs = [doc.heightOfString(e.name, { width: CW[1] })];
      doc.font('r').fontSize(9.5); hs.push(doc.heightOfString(e.location || '-', { width: CW[2] }), doc.heightOfString(e.extra || '-', { width: CW[3] }));
      const h = Math.max(...hs) + 11;
      if (y + h > BOTTOM) { doc.addPage(); y = 30; head(g, true); }
      if (i % 2) doc.rect(L, y, W, h).fill(SOFT);
      const ty = y + 5.5;
      doc.font('r').fontSize(9.5).fillColor(MUTED).text(String(i + 1), X[0], ty, { lineBreak: false });
      doc.font('b').fontSize(10).fillColor(INK).text(e.name, X[1], ty, { width: CW[1] });
      doc.font('r').fontSize(9.5).fillColor(INK).text(e.location || '-', X[2], ty, { width: CW[2] }).text(e.extra || '-', X[3], ty, { width: CW[3] });
      doc.font('b').fontSize(10.5).fillColor(GREEN).text(phone(e.phone), X[4], ty - 0.5, { lineBreak: false });
      doc.link(X[4], y, CW[4], h, 'tel:+91' + e.phone);
      y += h; doc.moveTo(L, y).lineTo(R, y).lineWidth(0.4).strokeColor(LINE).stroke();
    });
    y += 16;
  }
  if (!gs.length) doc.font('r').fontSize(11).fillColor(MUTED).text('No one is in this list right now.', L, y, { lineBreak: false });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i); const fy = doc.page.height - 32;
    doc.moveTo(L, fy).lineTo(R, fy).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.font('r').fontSize(8).fillColor(MUTED).text(`${US.name} · ${US.phones.join(' / ')} · ${US.web}`, L, fy + 7, { lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, L, fy + 7, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

const last = new Map(); // list and type -> { key, buf }: made again only when the list or the day changes
async function latest(kind, rows, type) {
  const gs = groups(kind, rows, type), slot = kind + '|' + gs.map((g) => g.name).join(','), key = crypto.createHash('sha1').update(JSON.stringify([gs, day().short])).digest('hex');
  const had = last.get(slot);
  if (had && had.key === key) return had.buf;
  const buf = await make(kind, gs);
  if (last.size > 20) last.clear();
  last.set(slot, { key, buf });
  return buf;
}

module.exports = { groups, latest };
