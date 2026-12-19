'use strict';
// A tax invoice as a PDF (A4), laid out like the printed page. Fira Sans (SIL Open Font License, in ./fonts) has the ₹ sign.
const path = require('path');
const PDFDocument = require('pdfkit');

const FONT = path.join(__dirname, 'fonts', 'FiraSans-Regular.ttf');
const BOLD = path.join(__dirname, 'fonts', 'FiraSans-SemiBold.ttf');
const SIGN = path.join(__dirname, 'fonts', 'signatory.png'); // the authorised signatory's signature
const GREEN = '#0e6b3a', ORANGE = '#f7a21b', MUTED = '#5f6b66', LINE = '#d9dfdc', HEAD_BG = '#efe9f7', TOTAL_BG = '#e8f3ec';

const money2 = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const istDay = (ms) => {
  const d = new Date(Number(ms) + 5.5 * 3600 * 1000);
  return String(d.getUTCDate()).padStart(2, '0') + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + '-' + d.getUTCFullYear();
};

function invoicePdf(r, co, words) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Tax invoice ' + r.number, Author: co.name } });
    const parts = [];
    doc.on('data', (b) => parts.push(b));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
    doc.registerFont('r', FONT);
    doc.registerFont('b', BOLD);
    const L = 40, W = doc.page.width - 80, R = L + W;

    // seller, and the green box with the number and date
    doc.font('b').fontSize(15).fillColor('#1d2421').text(co.name, L, 40, { width: W - 170 });
    doc.font('r').fontSize(9.5).fillColor(MUTED).text(co.address, { width: W - 170 }).text(co.contact, { width: W - 170 }).text('GSTIN: ' + co.gstin, { width: W - 170 });
    const boxW = 150, boxX = R - boxW;
    doc.roundedRect(boxX, 40, boxW, 62, 6).fill(GREEN);
    doc.fillColor('#fff').font('b').fontSize(13).text('TAX INVOICE', boxX, 48, { width: boxW, align: 'center' });
    doc.font('r').fontSize(9.5).text('No: ' + r.number, boxX, 68, { width: boxW, align: 'center' }).text('Date: ' + istDay(r.date), { width: boxW, align: 'center' });
    let y = Math.max(doc.y, 106) + 8;
    doc.moveTo(L, y).lineTo(R, y).lineWidth(2).strokeColor(ORANGE).stroke();

    // buyer
    y += 12;
    doc.font('b').fontSize(8.5).fillColor(MUTED).text('BILLED TO', L, y);
    doc.font('b').fontSize(13).fillColor('#1d2421').text(r.name, L, doc.y + 2, { width: W });
    doc.font('r').fontSize(10).text(r.address, { width: W });
    if (r.mobile) doc.text('Mobile: ' + r.mobile);
    doc.text('GSTIN: ' + (r.gstin || 'Unregistered'));
    doc.text('Place of supply: Bihar (10)');
    if (r.visitNo) doc.text('Reference: ' + r.visitNo);

    // the two lines: goods and installation
    const cols = [{ t: 'Description', w: 0.31 }, { t: 'HSN / SAC', w: 0.12 }, { t: 'Taxable value (₹)', w: 0.18, n: 1 }, { t: 'CGST (₹)', w: 0.12, n: 1 }, { t: 'SGST (₹)', w: 0.12, n: 1 }, { t: 'Amount (₹)', w: 0.15, n: 1 }];
    let x = L; cols.forEach((c) => { c.x = x; c.px = c.w * W; x += c.px; });
    const cell = (c, text, yy, o) => doc.font(o && o.bold ? 'b' : 'r').fontSize(o && o.size || 9.5).fillColor(o && o.color || '#1d2421')
      .text(text, c.x + 6, yy, { width: c.px - 12, align: c.n ? 'right' : 'left' });
    y = doc.y + 14;
    doc.rect(L, y, W, 22).fill(HEAD_BG);
    cols.forEach((c) => cell(c, c.t, y + 6, { bold: true, size: 9 }));
    y += 22;
    const half = (g) => money2(g / 2);
    const line = (desc, code, val, gst, rate) => {
      const top = y + 7;
      cell(cols[0], desc, top);
      const h = doc.heightOfString(desc, { width: cols[0].px - 12 });
      cell(cols[1], code, top); cell(cols[2], money2(val), top);
      cell(cols[3], half(gst), top); cell(cols[4], half(gst), top);
      cell(cols[3], '@ ' + rate / 2 + '%', top + 12, { size: 7.5, color: MUTED }); cell(cols[4], '@ ' + rate / 2 + '%', top + 12, { size: 7.5, color: MUTED });
      cell(cols[5], money2(val + gst), top, { bold: true });
      y = top + Math.max(h, 24) + 7;
      doc.moveTo(L, y).lineTo(R, y).lineWidth(0.7).strokeColor(LINE).stroke();
    };
    line('Supply of solar power generating system: ' + r.system, '8541', r.goods, r.goodsGst, r.goodsRate || 5);
    line('Installation and commissioning of the solar power generating system', '9954', r.service, r.serviceGst, r.serviceRate || 18);
    const gst = r.goodsGst + r.serviceGst;
    if (Math.abs(r.roundOff) >= 0.005) {
      cell(cols[0], 'Round off', y + 6); cell(cols[5], money2(r.roundOff), y + 6);
      y += 22; doc.moveTo(L, y).lineTo(R, y).lineWidth(0.7).strokeColor(LINE).stroke();
    }
    cell(cols[0], 'Total', y + 7, { bold: true });
    cell(cols[2], money2(r.goods + r.service), y + 7, { bold: true });
    cell(cols[3], half(gst), y + 7, { bold: true }); cell(cols[4], half(gst), y + 7, { bold: true });
    cell(cols[5], money2(r.total), y + 7, { bold: true });
    y += 28;

    // the total in figures and in words
    doc.roundedRect(L, y + 8, W, 58, 6).fill(TOTAL_BG);
    doc.font('b').fontSize(8.5).fillColor(MUTED).text('INVOICE TOTAL (INCLUDING GST)', L + 14, y + 18);
    doc.font('b').fontSize(20).fillColor('#1d2421').text('₹' + money2(r.total), L + 14, y + 32);
    doc.font('b').fontSize(10.5).text(words(r.total), L + W * 0.45, y + 22, { width: W * 0.55 - 14 });
    y += 80;

    doc.font('r').fontSize(9).fillColor('#1d2421')
      .text('Value of supply is taken as 70% goods and 30% service, as provided under GST for a solar power generating system supplied with installation. The solar system named above has been supplied, installed and commissioned at the customer\'s address.', L, y, { width: W })
      .moveDown(0.6)
      .text('We declare that this invoice shows the actual price of the goods and services described and that all particulars are true and correct.', { width: W });

    // signatures
    y = Math.max(doc.y + 60, 680);
    doc.font('r').fontSize(9).fillColor(MUTED).text('Made by ' + r.by + (r.byRole ? ' (' + r.byRole + ')' : ''), L, y + 6);
    if (!r.cancelled) { try { doc.image(SIGN, R - W * 0.4, y - 44, { fit: [124, 42], valign: 'bottom' }); } catch (_) {} }
    doc.moveTo(R - W * 0.4, y).lineTo(R, y).lineWidth(0.8).strokeColor('#333').stroke();
    doc.fillColor('#1d2421').text('For ' + co.name, R - W * 0.4, y + 6, { width: W * 0.4 }).text('Authorised signatory', { width: W * 0.4 });

    if (r.cancelled) {
      doc.save().rotate(-28, { origin: [doc.page.width / 2, doc.page.height / 2] })
        .font('b').fontSize(84).fillColor('#d64545').fillOpacity(0.28).text('CANCELLED', 0, doc.page.height / 2 - 50, { width: doc.page.width, align: 'center' }).restore();
    }
    doc.end();
  });
}

module.exports = { invoicePdf };
