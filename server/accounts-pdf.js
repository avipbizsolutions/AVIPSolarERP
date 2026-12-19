'use strict';
// Quotations, tax invoices and payment receipts of the Accounts pages as A4 PDFs. Fira Sans (in ./fonts) has the ₹ sign.
const path = require('path');
const PDFDocument = require('pdfkit');
const A = require('./accounts');

const FONT = path.join(__dirname, 'fonts', 'FiraSans-Regular.ttf');
const BOLD = path.join(__dirname, 'fonts', 'FiraSans-SemiBold.ttf');
const LOGO = path.join(__dirname, 'fonts', 'avip-logo.png');
// The authorised signatory's signature, drawn above the line on every document that is not cancelled.
const SIGN = path.join(__dirname, 'fonts', 'signatory.png');
function sign(doc, right, lineY) { try { doc.image(SIGN, right - 118, lineY - 38, { fit: [112, 38], align: 'right', valign: 'bottom' }); } catch (_) {} }
const GREEN = '#0e6b3a', ORANGE = '#f7a21b', INK = '#1d2421', MUTED = '#5f6b66', LINE = '#d9dfdc', HEAD_BG = '#eef3f0', TOTAL_BG = '#e8f3ec';
const m2 = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qf = (v) => String(Math.round(Number(v) * 1000) / 1000);
const dmy = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]}-${m[1]}` : ''; };

function start(title, author) {
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: title, Author: author } });
  const parts = []; doc.on('data', (b) => parts.push(b));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(parts))); doc.on('error', rej); });
  doc.registerFont('r', FONT); doc.registerFont('b', BOLD);
  return { doc, done };
}

/** The seller's block on the left, a green box with the title, number and date on the right. Returns the y below. */
function header(doc, s, title, rows) {
  const L = 36, W = doc.page.width - 72, R = L + W;
  let x = L;
  try { doc.image(LOGO, L, 36, { fit: [54, 54] }); x = L + 64; } catch (_) {}
  doc.font('b').fontSize(14).fillColor(INK).text(s.name, x, 38, { width: W - 230 });
  doc.font('r').fontSize(8.5).fillColor(MUTED);
  for (const t of A.companyLines(s)) doc.text(t, { width: W - 230 });
  doc.text([s.phone, s.email, s.web].filter(Boolean).join(' · '), { width: W - 230 }).text('GSTIN: ' + s.gstin + ' · State: ' + (A.STATES[s.state] || '') + ' (' + s.state + ')', { width: W - 230 });
  const below = doc.y;
  const bw = 170, bx = R - bw, bh = 20 + rows.length * 12;
  doc.roundedRect(bx, 36, bw, bh, 6).fill(GREEN);
  doc.fillColor('#fff').font('b').fontSize(12).text(title, bx, 42, { width: bw, align: 'center' });
  doc.font('r').fontSize(8.5); rows.forEach((t, i) => doc.text(t, bx + 6, 58 + i * 12, { width: bw - 12, align: 'center' }));
  const y = Math.max(below, 36 + bh, 96) + 6;
  doc.moveTo(L, y).lineTo(R, y).lineWidth(2).strokeColor(ORANGE).stroke();
  return y + 8;
}

function partyBlock(doc, y, label, p, right) {
  const L = 36, W = doc.page.width - 72, half = W / 2 - 8;
  doc.font('b').fontSize(7.5).fillColor(MUTED).text(label, L, y);
  doc.font('b').fontSize(11).fillColor(INK).text(p.name, L, doc.y + 1, { width: half });
  doc.font('r').fontSize(8.5);
  if (p.address) doc.text(p.address, { width: half });
  const town = [p.place, p.pincode].filter(Boolean).join(' - '); if (town) doc.text(town, { width: half });
  doc.text('State: ' + (A.STATES[p.state] || '') + ' (' + p.state + ')', { width: half });
  doc.text('GSTIN: ' + (p.gstin || 'Unregistered'), { width: half });
  if (p.mobile) doc.text('Mobile: ' + p.mobile, { width: half });
  const yl = doc.y;
  let yr = y;
  doc.font('r').fontSize(8.5);
  for (const [k, v] of right) { if (!v) continue; doc.fillColor(MUTED).text(k, L + half + 16, yr, { width: 110 }); doc.fillColor(INK).text(v, L + half + 126, yr, { width: half - 110 }); yr = doc.y + 2; }
  return Math.max(yl, yr) + 10;
}

/** A quotation or tax invoice (d from accounts.doc). */
function docPdf(d, s, words) {
  const isQ = d.kind === 'quote';
  const { doc, done } = start((isQ ? 'Quotation ' : 'Tax invoice ') + d.number, s.name);
  const L = 36, W = doc.page.width - 72, R = L + W, BOTTOM = doc.page.height - 50;
  const intra = d.pos === s.state;
  let y = header(doc, s, isQ ? 'QUOTATION' : 'TAX INVOICE', ['No: ' + d.number, 'Date: ' + dmy(d.date)].concat(isQ ? ['Valid till: ' + dmy(d.valid_till)] : [d.b2b ? 'B2B' : 'B2C']));
  y = partyBlock(doc, y, isQ ? 'QUOTATION FOR' : 'BILLED TO', d.party, [
    ['Place of supply', (A.STATES[d.pos] || '') + ' (' + d.pos + ')'], ['Supply type', intra ? 'Within the state (CGST + SGST)' : 'Inter-state (IGST)'],
    ['Buyer\'s order', d.po_no ? d.po_no + (d.po_date ? ' dt. ' + dmy(d.po_date) : '') : ''], ['Payment due', d.due_date ? dmy(d.due_date) : ''],
    ['E-way bill', d.ewb_no ? d.ewb_no + (d.ewb_date ? ' dt. ' + dmy(d.ewb_date) : '') : ''], ['Vehicle', d.ewb && d.ewb.vehicleNo ? d.ewb.vehicleNo : ''],
    ['Prices', d.inclusive ? 'Rates include GST' : 'Rates exclude GST'],
  ]);

  // the item table
  const cols = intra
    ? [['#', 18], ['Description', 0], ['HSN/SAC', 44], ['Qty', 50, 1], [d.inclusive ? 'Rate incl. GST' : 'Rate', 58, 1], ['Disc %', 32, 1], ['Taxable', 66, 1], ['GST %', 32, 1], ['CGST', 50, 1], ['SGST', 50, 1], ['Amount', 66, 1]]
    : [['#', 18], ['Description', 0], ['HSN/SAC', 44], ['Qty', 54, 1], [d.inclusive ? 'Rate incl. GST' : 'Rate', 62, 1], ['Disc %', 34, 1], ['Taxable', 70, 1], ['GST %', 34, 1], ['IGST', 62, 1], ['Amount', 70, 1]];
  const fixed = cols.reduce((a, c) => a + c[1], 0); cols[1][1] = W - fixed;
  let cx = L; const C = cols.map(([t, w, n]) => { const c = { t, w, n, x: cx }; cx += w; return c; });
  const cell = (c, text, yy, o) => doc.font(o && o.b ? 'b' : 'r').fontSize(o && o.size || 8).fillColor(INK).text(String(text), c.x + 3, yy, { width: c.w - 6, align: c.n ? 'right' : 'left' });
  const headRow = () => { doc.rect(L, y, W, 18).fill(HEAD_BG); C.forEach((c) => cell(c, c.t, y + 5, { b: true, size: 7.5 })); y += 18; };
  const newPage = () => { doc.addPage(); y = 40; headRow(); };
  headRow();
  d.lines.forEach((l, i) => {
    const h = Math.max(doc.font('r').fontSize(8).heightOfString(l.desc, { width: C[1].w - 6 }), 10) + 8;
    if (y + h > BOTTOM) newPage();
    const vals = intra ? [i + 1, l.desc, l.hsn || '', qf(l.qty) + ' ' + l.unit, m2(l.rate), l.disc ? qf(l.disc) : '', m2(l.taxable), qf(l.gst), m2(l.cgst), m2(l.sgst), m2(l.amount)]
      : [i + 1, l.desc, l.hsn || '', qf(l.qty) + ' ' + l.unit, m2(l.rate), l.disc ? qf(l.disc) : '', m2(l.taxable), qf(l.gst), m2(l.igst), m2(l.amount)];
    C.forEach((c, k) => cell(c, vals[k], y + 4));
    y += h; doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor(LINE).stroke();
  });
  // totals
  const tot = [['Taxable value', d.taxable]].concat(intra ? [['CGST', d.cgst], ['SGST', d.sgst]] : [['IGST', d.igst]]);
  if (Math.abs(d.round_off) >= 0.005) tot.push(['Round off', d.round_off]);
  if (y + 30 + tot.length * 14 + 40 > BOTTOM) { doc.addPage(); y = 40; }
  y += 6;
  for (const [k, v] of tot) { doc.font('r').fontSize(9).fillColor(MUTED).text(k, R - 250, y, { width: 150, align: 'right' }); doc.fillColor(INK).text(m2(v), R - 96, y, { width: 90, align: 'right' }); y += 14; }
  doc.rect(L, y + 2, W, 34).fill(TOTAL_BG);
  doc.font('b').fontSize(8).fillColor(MUTED).text(isQ ? 'TOTAL (INCLUDING GST)' : 'INVOICE TOTAL (INCLUDING GST)', L + 10, y + 7);
  doc.font('b').fontSize(15).fillColor(INK).text('₹ ' + m2(d.total), L + 10, y + 17, { width: 200 });
  doc.font('b').fontSize(9).text(words(d.total), L + 220, y + 13, { width: W - 230, align: 'right' });
  y += 46;

  // HSN summary (shown on B2B invoices and on quotations with more than one rate)
  const hs = A.hsnSummary(d.lines);
  if (!isQ || hs.length > 1) {
    if (y + 30 + hs.length * 14 > BOTTOM) { doc.addPage(); y = 40; }
    const H = intra ? [['HSN/SAC', 90], ['GST %', 60, 1], ['Taxable value', 120, 1], ['CGST', 100, 1], ['SGST', 100, 1], ['Total tax', 0, 1]] : [['HSN/SAC', 90], ['GST %', 60, 1], ['Taxable value', 140, 1], ['IGST', 140, 1], ['Total tax', 0, 1]];
    H[H.length - 1][1] = W - H.reduce((a, c) => a + c[1], 0);
    let hx = L; const HC = H.map(([t, w, n]) => { const c = { t, w, n, x: hx }; hx += w; return c; });
    doc.rect(L, y, W, 16).fill(HEAD_BG); HC.forEach((c) => cell(c, c.t, y + 4, { b: true, size: 7.5 })); y += 16;
    for (const r of hs) {
      const v = intra ? [r.hsn, qf(r.gst), m2(r.taxable), m2(r.cgst), m2(r.sgst), m2(r.cgst + r.sgst)] : [r.hsn, qf(r.gst), m2(r.taxable), m2(r.igst), m2(r.igst)];
      HC.forEach((c, k) => cell(c, v[k], y + 3)); y += 14; doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor(LINE).stroke();
    }
    y += 8;
  }
  if (d.irn) {
    if (y + 40 > BOTTOM) { doc.addPage(); y = 40; }
    doc.font('r').fontSize(7.5).fillColor(MUTED).text('IRN: ' + d.irn + (d.ack_no ? '   Ack No: ' + d.ack_no : '') + (d.ack_date ? '   Ack Date: ' + dmy(d.ack_date) : ''), L, y, { width: W }); y = doc.y + 6;
  }
  // bank, terms, notes, signature
  const bank = [s.bankName && 'Bank: ' + s.bankName, s.bankAc && 'A/c No: ' + s.bankAc, s.bankIfsc && 'IFSC: ' + s.bankIfsc, s.bankBranch && 'Branch: ' + s.bankBranch].filter(Boolean);
  const terms = String(d.terms || '').split('\n').map((t) => t.trim()).filter(Boolean);
  const blockH = 20 + Math.max(bank.length, 1) * 11 + terms.length * 11 + (d.notes ? 30 : 0) + 70;
  if (y + blockH > BOTTOM) { doc.addPage(); y = 40; }
  if (d.notes) { doc.font('b').fontSize(8).fillColor(MUTED).text('NOTES', L, y); doc.font('r').fontSize(8.5).fillColor(INK).text(d.notes, L, doc.y + 1, { width: W }); y = doc.y + 8; }
  const half = W / 2 - 10;
  const ty = y;
  if (terms.length) { doc.font('b').fontSize(8).fillColor(MUTED).text('TERMS AND CONDITIONS', L, y); doc.font('r').fontSize(8).fillColor(INK); terms.forEach((t, i) => doc.text((i + 1) + '. ' + t, L, doc.y + 1, { width: half })); }
  const ly = doc.y;
  if (bank.length) { doc.font('b').fontSize(8).fillColor(MUTED).text('BANK DETAILS FOR PAYMENT', L + half + 20, ty); doc.font('r').fontSize(8.5).fillColor(INK); bank.forEach((t) => doc.text(t, L + half + 20, doc.y + 1, { width: half })); }
  y = Math.max(ly, doc.y) + 14;
  if (!isQ) { doc.font('r').fontSize(7.5).fillColor(MUTED).text('We declare that this invoice shows the actual price of the goods and services described and that all particulars are true and correct.', L, y, { width: half }); }
  doc.font('r').fontSize(8.5).fillColor(INK).text('For ' + s.name, L + half + 20, y, { width: half, align: 'right' });
  if (d.status !== 'Cancelled') sign(doc, R, y + 48);
  doc.moveTo(R - 160, y + 48).lineTo(R, y + 48).lineWidth(0.7).strokeColor('#333').stroke();
  doc.text('Authorised signatory', R - 160, y + 52, { width: 160, align: 'right' });
  if (d.status === 'Cancelled') {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i); doc.save(); doc.rotate(-28, { origin: [doc.page.width / 2, doc.page.height / 2] });
      doc.font('b').fontSize(90).fillColor('#d64545').opacity(0.25).text('CANCELLED', 0, doc.page.height / 2 - 50, { width: doc.page.width, align: 'center' }); doc.restore(); doc.opacity(1);
    }
  }
  // page numbers
  const range = doc.bufferedPageRange();
  if (range.count > 1) for (let i = range.start; i < range.start + range.count; i++) { doc.switchToPage(i); doc.font('r').fontSize(7.5).fillColor(MUTED).text(`${d.number} · page ${i + 1} of ${range.count}`, L, doc.page.height - 30, { width: W, align: 'right', lineBreak: false }); }
  doc.end();
  return done;
}

/** A payment receipt (money in) or payment voucher (money out). */
function paymentPdf(m, s, words) {
  const isIn = m.dir === 'in';
  const { doc, done } = start((isIn ? 'Receipt ' : 'Payment voucher ') + m.number, s.name);
  const L = 36, W = doc.page.width - 72;
  let y = header(doc, s, isIn ? 'PAYMENT RECEIPT' : 'PAYMENT VOUCHER', ['No: ' + m.number, 'Date: ' + dmy(m.date)]);
  y += 6;
  doc.font('r').fontSize(10.5).fillColor(INK).text(isIn ? `Received with thanks from ${m.party_name}` : `Paid to ${m.party_name}`, L, y, { width: W });
  if (m.party_gstin) doc.fontSize(9).fillColor(MUTED).text('GSTIN: ' + m.party_gstin);
  y = doc.y + 10;
  doc.rect(L, y, W, 40).fill(TOTAL_BG);
  doc.font('b').fontSize(16).fillColor(INK).text('₹ ' + m2(m.amount), L + 12, y + 12, { width: 200 });
  doc.font('b').fontSize(10).text(words(m.amount), L + 220, y + 15, { width: W - 232, align: 'right' });
  y += 54;
  const rows = [['Mode', m.mode + (m.mode !== 'Cash' && m.bank ? ' · ' + m.bank : '')], ['Reference', m.ref], [isIn ? 'Against invoice' : '', m.doc_no], ['Notes', m.notes], ['Status', m.status === 'Cancelled' ? 'CANCELLED' : '']];
  for (const [k, v] of rows) { if (!v || !k) continue; doc.font('r').fontSize(9.5).fillColor(MUTED).text(k, L, y, { width: 120 }); doc.fillColor(INK).text(v, L + 130, y, { width: W - 130 }); y = doc.y + 4; }
  y += 40;
  doc.fontSize(9).fillColor(INK).text('For ' + s.name, L, y, { width: W, align: 'right' });
  if (m.status !== 'Cancelled') sign(doc, L + W, y + 44);
  doc.moveTo(L + W - 160, y + 44).lineTo(L + W, y + 44).lineWidth(0.7).strokeColor('#333').stroke();
  doc.text('Authorised signatory', L + W - 160, y + 48, { width: 160, align: 'right' });
  doc.fontSize(7.5).fillColor(MUTED).text(`Recorded by ${m.created_by || ''}. ${isIn && m.mode === 'Cheque' ? 'Subject to realisation of the cheque.' : ''}`, L, y + 70, { width: W });
  doc.end();
  return done;
}

module.exports = { SIGN, docPdf, paymentPdf };
