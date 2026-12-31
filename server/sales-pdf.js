'use strict';
// The customer's papers made on the Sales pages: the quotation and the cash receipt, drawn like the ones the Sales app makes (its Pdfs.kt).
const path = require('path');
const PDFDocument = require('pdfkit');
const { inr, one, two, num } = require('./sales-money');

const file = (n) => path.join(__dirname, 'fonts', n);
const BRAND = '#0e6b3a', DARK = '#08402a', LIGHT = '#e8f3ec', SUN = '#f7a21b', SUNL = '#fff4e0', INK = '#17211b', MUTED = '#5f6b64', RULE = '#d5ddd8', GREEN = '#2e7d32', BLUE = '#1565c0', WHITE = '#ffffff', SOFT = '#f6f9f7', NIGHT = '#263238';
const TIER = { saathi: '#2e7d32', smart: '#1565c0', executive: '#b7791f' };
const PW = 595, PH = 842, L = 36, R = PW - 36, W = R - L;
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

/** A sheet of A4 pages with the app's frame: s = the settings in force. */
function sheet(title, s) {
  const doc = new PDFDocument({ size: [PW, PH], margin: 0, autoFirstPage: false, info: { Title: title, Author: s.company_name } });
  const parts = []; doc.on('data', (b) => parts.push(b));
  const done = new Promise((res, rej) => { doc.on('end', () => res(Buffer.concat(parts))); doc.on('error', rej); });
  doc.registerFont('r', file('FiraSans-Regular.ttf')); doc.registerFont('b', file('FiraSans-SemiBold.ttf'));
  const c = { doc, y: 0, no: 0 };
  const font = (o) => doc.font(o.b ? 'b' : 'r').fontSize(o.s || 8);
  c.w = (t, o) => font(o || {}).widthOfString(String(t));
  /** Text on a line: x is its left end, its middle (a: 'c') or its right end (a: 'r'). */
  c.t = (t, x, y, o) => { o = o || {}; t = String(t); const w = c.w(t, o); font(o).fillColor(o.c || INK).text(t, o.a === 'c' ? x - w / 2 : o.a === 'r' ? x - w : x, y, { baseline: 'alphabetic', lineBreak: false }); };
  c.fill = (x1, y1, x2, y2, col, r) => { (r ? doc.roundedRect(x1, y1, x2 - x1, y2 - y1, r) : doc.rect(x1, y1, x2 - x1, y2 - y1)).fill(col); };
  c.box = (x1, y1, x2, y2, col, r, w) => { doc.lineWidth(w || 0.8).roundedRect(x1, y1, x2 - x1, y2 - y1, r || 0.01).stroke(col); };
  c.line = (x1, y1, x2, y2, col, w) => { doc.lineWidth(w || 0.6).moveTo(x1, y1).lineTo(x2, y2).stroke(col); };
  c.poly = (pts, col) => { doc.polygon(...pts).fill(col); };
  c.dot = (x, y, r, col) => { doc.circle(x, y, r).fill(col); };
  c.wrap = (text, w, o) => {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (let word of para.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (c.w(next, o) <= w) { line = next; continue; }
        if (line) out.push(line);
        while (c.w(word, o) > w && word.length > 1) { let n = word.length - 1; while (n > 1 && c.w(word.slice(0, n), o) > w) n--; out.push(word.slice(0, n)); word = word.slice(n); }
        line = word;
      }
      out.push(line);
    }
    return out;
  };
  const foot = () => { if (!c.no) return; c.line(L, PH - 34, R, PH - 34, RULE); c.t([s.brand_name, s.phone, s.email, s.website].filter(Boolean).join('  ·  '), L, PH - 22, { s: 7.3, c: MUTED }); c.t('Page ' + c.no, R, PH - 22, { s: 7.3, c: MUTED, a: 'r' }); };
  c.page = () => { foot(); c.no++; doc.addPage(); c.fill(0, 0, PW, 6, BRAND); c.fill(PW * 0.7, 0, PW, 6, SUN); c.y = 36; };
  c.need = (h) => { if (c.y + h > PH - 50) c.page(); };
  /** Wrapped text from the line y; gives the line after it. */
  c.p = (text, x, y, w, lh, o) => { if (!String(text || '').trim()) return y; for (const l of c.wrap(text, w, o)) { if (y > PH - 50) { c.page(); y = c.y + lh; } c.t(l, x, y, o); y += lh; } return y; };
  c.heading = (t) => { c.need(40); c.fill(L, c.y + 1, L + 3, c.y + 12, SUN); c.t(t.toUpperCase(), L + 9, c.y + 10.5, { s: 8.8, c: BRAND, b: 1 }); c.y += 20; };
  c.section = (t, lines) => { const h = 22 + lines.reduce((a, l) => a + c.wrap(l, W, { s: 8 }).length * 10.5, 0); c.need(Math.min(h, 120)); c.t(t.toUpperCase(), L, c.y + 10, { s: 7.8, c: BRAND, b: 1 }); c.y += 22; for (const l of lines) c.y = c.p(l, L, c.y, W, 10.5, { s: 8 }); c.y += 6; };
  c.head = (t, lines, under) => {
    const top = c.y, bw = 160, hw = W - bw - 10; let y = top + 15;
    try { doc.image(file('avip-logo.png'), L, top, { height: 44 }); y = top + 56; } catch (_) {}
    y = c.p(s.company_name, L, y, hw, 12.5, { s: 10.5, b: 1 }); y = c.p(s.address, L, y, hw, 10.5, { s: 8 });
    y = c.p([s.phone, s.email, s.website].filter(Boolean).join('  ·  '), L, y, hw, 10.5, { s: 8 }); y = c.p('GSTIN: ' + s.gstin, L, y, hw, 10.5, { s: 8, b: 1 });
    const cx = R - bw / 2; c.fill(R - bw, top, R, top + 60, BRAND, 8);
    c.t(t, cx, top + 20, { s: t.length > 12 ? 11.5 : 15, c: WHITE, b: 1, a: 'c' }); lines.forEach((l, i) => c.t(l, cx, top + 35 + i * 12, { s: 8, c: WHITE, a: 'c' })); c.t(under, cx, top + 71, { s: 7.5, c: MUTED, a: 'c' });
    c.y = Math.max(y, top + 74) + 4; c.fill(L, c.y, R, c.y + 3, SUN); c.y += 17;
  };
  c.signs = (left, leftName, right, rightName) => {
    c.need(90); c.y += 10; const w = (W - 40) / 2, ox = R - w, y = c.y;
    c.line(L, y + 54, L + w, y + 54, INK); c.t(left, L, y + 66, { s: 8.5, b: 1 }); c.t(leftName, L, y + 77, { c: MUTED });
    c.t('For ' + s.company_name, ox, y + 14, { s: 8.5, b: 1 }); c.line(ox, y + 54, R, y + 54, INK); c.t(right, ox, y + 66, { s: 8.5, b: 1 }); c.t(rightName, ox, y + 77, { c: MUTED }); c.y += 90;
  };
  c.end = () => { foot(); doc.end(); return done; };
  c.page();
  return c;
}

/** Panels, inverter, battery, home, meter and grid (or motor and mill) in a row with their wires. */
function diagram(c, p) {
  const h = 128; c.need(h + 10);
  const top = c.y, cy = top + 58, hy = p.type === 'HYBRID', d = c.doc, n = hy ? 6 : p.isChakki ? 4 : 5, xs = Array.from({ length: n }, (_, i) => L + 34 + i * (W - 68) / (n - 1));
  c.fill(L, top, R, top + h, '#f7faf8', 8);
  for (let i = 0; i < n - 1; i++) {
    c.line(xs[i] + 22, cy - 2, xs[i + 1] - 22, cy - 2, i ? NIGHT : '#d64545', 2); c.line(xs[i] + 22, cy + 2, xs[i + 1] - 22, cy + 2, i ? BLUE : NIGHT, 2);
    const a = xs[i + 1] - 26; c.poly([[a - 5, cy - 5], [a + 1, cy], [a - 5, cy + 5]], SUN);
  }
  const label = (x, t, sub) => { c.t(t, x, top + 98, { s: 7.8, b: 1, a: 'c' }); let u = String(sub || ''); const o = { s: 6.8 }, room = Math.min(92, (W - 68) / (n - 1) - 4); if (c.w(u, o) > room) { while (u.length > 3 && c.w(u + '…', o) > room) u = u.slice(0, -1); u = u.trim() + '…'; } c.t(u, x, top + 107, { s: 6.8, c: MUTED, a: 'c' }); };
  const ribbon = (x, t) => { if (!t) return; const w = c.w(t + ' warranty', { s: 6.5, b: 1 }) + 10; c.fill(x - w / 2, top + h - 14, x + w / 2, top + h - 4, GREEN, 4); c.t(t + ' warranty', x, top + h - 6.6, { s: 6.5, c: WHITE, b: 1, a: 'c' }); };
  const px = xs[0];
  for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) { const x = px - 24 + k * 16.5, y = cy - 26 + r * 22; c.fill(x, y, x + 15, y + 20, '#1a3a6b'); c.line(x + 7.5, y, x + 7.5, y + 20, '#5c7fb0', 0.5); c.line(x, y + 10, x + 15, y + 10, '#5c7fb0', 0.5); }
  c.dot(px + 26, top + 14, 7, SUN); label(px, `${p.panels} Solar Panels`, p.panelBrand);
  const ix = xs[1];
  c.fill(ix - 18, cy - 24, ix + 18, cy + 24, WHITE, 4); c.box(ix - 18, cy - 24, ix + 18, cy + 24, MUTED, 4, 1.2); c.fill(ix - 11, cy - 15, ix + 11, cy - 4, NIGHT);
  d.lineWidth(1.6).moveTo(ix - 8, cy + 8).bezierCurveTo(ix - 4, cy, ix - 3, cy + 2, ix, cy + 8).bezierCurveTo(ix + 3, cy + 14, ix + 4, cy + 16, ix + 8, cy + 8).stroke(BRAND);
  label(ix, hy ? 'Hybrid Inverter' : p.isChakki ? 'Solar VFD (Drive)' : 'Inverter', p.inverter);
  if (p.isChakki) {
    const m = xs[2], g = xs[3];
    c.fill(m - 20, cy - 14, m + 12, cy + 14, '#455a64', 5); for (let k = 0; k < 4; k++) c.line(m - 14 + k * 7, cy - 14, m - 14 + k * 7, cy + 14, '#90a4ae', 1); c.fill(m + 12, cy - 3, m + 22, cy + 3, NIGHT); c.fill(m - 16, cy + 14, m + 8, cy + 18, NIGHT);
    label(m, 'Motor', p.motor || 'your chakki motor');
    c.poly([[g - 16, cy - 28], [g + 16, cy - 28], [g + 6, cy - 12], [g - 6, cy - 12]], '#b45309'); c.fill(g - 22, cy - 12, g + 22, cy, '#8d6e63', 3); c.fill(g - 20, cy + 2, g + 20, cy + 14, '#a1887f', 3); c.fill(g - 12, cy + 16, g + 12, cy + 24, '#f3e3c3');
    label(g, 'Aatta Chakki', p.chakki || 'runs on solar in the day');
  } else {
    let i = 2;
    if (hy) { const b = xs[i++]; c.fill(b - 14, cy - 22, b + 14, cy + 24, GREEN, 3); c.fill(b - 5, cy - 26, b + 5, cy - 22, GREEN); c.t('Li', b, cy + 5, { s: 11, c: WHITE, b: 1, a: 'c' }); label(b, 'Lithium Battery', p.battery.split(',')[0].trim()); ribbon(b, p.batteryWarranty); }
    const hx = xs[i++], mx = xs[i++], gx = xs[i];
    c.poly([[hx - 24, cy - 4], [hx, cy - 26], [hx + 24, cy - 4]], '#b5462e'); c.fill(hx - 18, cy - 4, hx + 18, cy + 24, '#f3e3c3'); c.fill(hx - 5, cy + 8, hx + 5, cy + 24, '#8d6e63'); label(hx, 'Your Home', 'uses solar first');
    c.fill(mx - 15, cy - 20, mx + 15, cy + 22, WHITE, 5); c.box(mx - 15, cy - 20, mx + 15, cy + 22, MUTED, 5, 1.2); c.fill(mx - 10, cy - 13, mx + 10, cy - 3, NIGHT); c.t('kWh', mx, cy - 6, { s: 5.5, c: '#7cf29a', b: 1, a: 'c' });
    c.line(mx - 7, cy + 7, mx + 5, cy + 7, BLUE, 1.4); c.poly([[mx + 4, cy + 4], [mx + 9, cy + 7], [mx + 4, cy + 10]], BLUE); c.line(mx - 5, cy + 14, mx + 7, cy + 14, BLUE, 1.4); c.poly([[mx - 4, cy + 11], [mx - 9, cy + 14], [mx - 4, cy + 17]], BLUE); label(mx, 'Net Meter', 'export extra units');
    c.line(gx, cy - 28, gx, cy + 26, '#455a64', 2); c.line(gx - 14, cy - 20, gx + 14, cy - 20, '#455a64', 2); c.line(gx - 10, cy - 10, gx + 10, cy - 10, '#455a64', 2); label(gx, 'DISCOM Grid', 'backup and net credit');
  }
  ribbon(px, p.panelWarranty); ribbon(ix, p.inverterWarranty);
  c.y = top + h + 12;
}

function material(c, p) {
  const rows = [], add = (a, b, q, w) => rows.push([a, b, q || '', w || '']), tech = p.topcon ? 'TOPCon ' : '', hy = p.type === 'HYBRID';
  if (p.dcrCount) add(tech + 'Solar Panels (DCR)', `${p.panelBrand} · ${two(p.dcrWp)} Wp · made-in-India cells`, p.dcrCount + ' nos', p.panelWarranty);
  if (p.nonCount) add(tech + 'Solar Panels' + (p.dcrSplit ? ' (Non-DCR)' : ''), `${p.panelBrand} · ${two(p.nonWp)} Wp`, p.nonCount + ' nos', p.panelWarranty);
  if (!p.dcrCount && !p.nonCount) add('Solar Panels', p.panelBrand, p.panels + ' nos', p.panelWarranty);
  add(hy ? 'Hybrid Inverter' : p.isChakki ? 'Solar VFD (Drive)' : 'Grid-tie Inverter', p.inverter, '1 no', p.inverterWarranty);
  if (p.isChakki && p.motor) add('Motor', p.motor, '1 no', p.v('motor warranty'));
  if (p.isChakki && p.chakki) add('Aatta Chakki', p.chakki, '1 no', p.v('chakki warranty'));
  if (p.battery) add('Lithium Battery', p.battery, '1 no', p.batteryWarranty);
  if (hy) add('MCB Changeover', 'Grid / backup switching', '1 no');
  if (p.v('acdb')) add('ACDB + DCDB', p.v('acdb') + ' · with protection', '1 set');
  if (p.structure) add('Mounting Structure', p.structure, '1 set');
  if (p.v('dc wire')) add('DC Cable', p.v('dc wire'), 'As required');
  if (p.v('ac wire')) add('AC Cable', p.v('ac wire'), 'As required');
  if (p.v('earthing')) add('Earthing', p.v('earthing'), '1 set');
  add('Lightning Arrester', 'Standard', '1 no');
  for (const [l, v] of p.extra) add(l, v);
  add('Installation & Commissioning', 'Transport, fitting, testing', 'Included');
  if (p.subsidyType) add('PM Surya Ghar Paperwork', 'Application, net-meter & subsidy support', 'Included');
  const cols = [22, 150, W - 300, 62, 66], bold = { s: 8.3, b: 1 };
  const head = () => { c.fill(L, c.y, R, c.y + 18, BRAND); let x = L; ['#', 'Item', 'Brand / Specification', 'Qty', 'Warranty'].forEach((t, i) => { c.t(t, i ? x + 6 : x + 11, c.y + 12.3, { s: 7.8, c: WHITE, b: 1, a: i ? '' : 'c' }); x += cols[i]; }); c.y += 18; };
  c.need(40); head();
  rows.forEach((r, i) => {
    const a = c.wrap(r[0], cols[1] - 10, bold), b = c.wrap(r[1], cols[2] - 10, { s: 8 }), h = 10 + Math.max(a.length, b.length) * 10.5;
    if (c.y + h > PH - 60) { c.page(); head(); }
    if (i % 2) c.fill(L, c.y, R, c.y + h, SOFT);
    const y = c.y + 13; let x = L;
    c.t(i + 1, x + 11, y, { c: MUTED, a: 'c' }); x += cols[0]; a.forEach((t, k) => c.t(t, x + 6, y + k * 10.5, bold)); x += cols[1]; b.forEach((t, k) => c.t(t, x + 6, y + k * 10.5, { s: 8 })); x += cols[2];
    c.t(r[2], x + 6, y, { s: 8 }); x += cols[3]; if (r[3]) c.t(r[3], x + 6, y, { s: 8, c: GREEN, b: 1 });
    c.y += h; c.line(L, c.y, R, c.y, RULE, 0.5);
  });
  c.y += 12;
}

function price(c, q, m, s, words) {
  const lw = W * 0.56, wl = c.wrap(words(m.total), lw - 24, { s: 7.3 }).length, h = Math.max(18 + (q.discount > 0 ? 26 : 13) + 26 + wl * 9 + 22 + 34.5 + 6, m.subsidy > 0 ? 112 : 96), pale = '#dcebe2', g = m.gst;
  c.need(h + 10); const top = c.y, rr = L + lw - 12; let y = top + 18;
  c.fill(L, top, L + lw, top + h, BRAND, 8);
  const line = (a, b) => { c.t(a, L + 12, y, { s: 8.8, c: pale }); c.t(b, rr, y, { s: 8.8, c: WHITE, a: 'r' }); y += 13; };
  line('System price (incl. GST)', inr(q.pack.price)); if (q.discount > 0) line('Special discount', '− ' + inr(q.discount));
  y += 6; c.t('FINAL PRICE (incl. GST)', L + 12, y + 2, { s: 8, c: SUN, b: 1 }); c.t(inr(m.total), rr, y + 6, { s: 20, c: WHITE, b: 1, a: 'r' }); y += 20;
  y = c.p(words(m.total), L + 12, y, lw - 24, 9, { s: 7.3, c: pale }) + 2; c.line(L + 12, y, rr, y, '#5f9c7c'); y += 10;
  c.t('GST BILLING', L + 12, y, { s: 7, c: SUN, b: 1 }); y += 11.5;
  const tax = (a, b, bold) => { c.t(a, L + 12, y, { s: 7.6, c: bold ? WHITE : pale, b: bold }); c.t(b, rr, y, { s: 7.6, c: WHITE, b: bold, a: 'r' }); y += 11.5; };
  tax(`${two(g.share)}% supply · taxable ${inr(g.goods)} @ ${two(g.gr)}%`, 'GST ' + inr(g.goodsGst)); tax(`${two(100 - g.share)}% services · taxable ${inr(g.service)} @ ${two(g.sr)}%`, 'GST ' + inr(g.serviceGst)); tax('Total taxable value ' + inr(g.taxable), 'Total GST ' + inr(g.goodsGst + g.serviceGst), 1);
  const x = L + lw + 22, e = R - 12; y = top + 18; c.fill(L + lw + 10, top, R, top + h, m.subsidy > 0 ? '#eaf6ec' : '#f3f5f4', 8);
  if (m.subsidy > 0) {
    c.t('GOVERNMENT SUBSIDY', x, y, { s: 7.5, c: GREEN, b: 1 }); y += 14;
    for (const [a, b] of [['PM Surya Ghar (central)', m.central], [s.state_subsidy_name || 'State subsidy', m.state]]) if (b > 0) { c.t(a, x, y, { s: 8 }); c.t('− ' + inr(b), e, y, { s: 8.5, c: GREEN, b: 1, a: 'r' }); y += 12; }
    c.line(x, y - 6, e, y - 6, RULE); c.t('Total subsidy', x, y + 3, { s: 8, b: 1 }); c.t('− ' + inr(m.subsidy), e, y + 3, { s: 10, c: GREEN, b: 1, a: 'r' }); y += 12;
    c.t(q.loan ? 'credited directly to your loan account' : 'credited to your bank account', x, y + 2, { s: 6.8, c: MUTED }); y += 18; c.t('YOUR EFFECTIVE COST', x, y, { s: 7.5, b: 1 }); c.t(inr(m.total - m.subsidy), x, y + 17, { s: 17, c: DARK, b: 1 });
  } else {
    c.t('PRICE INCLUDES', x, y, { s: 7.5, b: 1 }); y += 14;
    for (const t of ['GST', 'Transport and installation', 'Wiring, earthing, lightning arrester', q.pack.isChakki ? 'Fitting with your chakki motor' : 'Paperwork support']) { c.dot(x + 3, y - 3, 2, GREEN); c.t(t, x + 10, y, { s: 8.5 }); y += 12; }
  }
  c.y = top + h + 14;
}

function boxes(c, items, h, center) {
  const gap = 6, w = (W - gap * (items.length - 1)) / items.length;
  items.forEach(([v, l, hot], i) => { const x = L + i * (w + gap); c.fill(x, c.y, x + w, c.y + h, hot ? '#eaf6ec' : SOFT, 6); c.t(v, x + w / 2, c.y + 21, { s: 11.5, c: hot ? GREEN : DARK, b: 1, a: 'c' }); c.t(l, x + w / 2, c.y + 35, { s: 7.2, c: MUTED, a: 'c' }); });
}

/**
 * The quotation. q: { number, at, name, mobile, address, district, loan, discount, pack, officer, officerMobile },
 * m: sales-money's sums, s: the settings, words: the amount in words.
 */
function quotation(q, m, s, words) {
  const c = sheet('Quotation ' + q.number, s), p = q.pack, days = num(s.quote_validity_days) || 7;
  c.head('QUOTATION', ['No: ' + q.number, 'Date: ' + day(q.at)], 'Valid till ' + day(q.at + days * 86400000));
  const half = (W - 12) / 2, top = c.y, rx = L + half + 22, by = `Prepared by ${q.officer}  ·  ${q.officerMobile}`; let y = top + 14;
  c.t('PREPARED FOR', L + 10, y, { s: 7.5, c: MUTED, b: 1 }); y = c.p(q.name, L + 10, y + 14, half - 20, 14, { s: 12, b: 1 });
  for (const t of ['WhatsApp: ' + q.mobile, [q.address, q.district].filter(Boolean).join(', '), 'Funding: ' + (q.loan ? 'Loan' : 'Own fund')]) y = c.p(t, L + 10, y, half - 20, 11, { s: 8.5 });
  const bottom = Math.max(y, top + 74 + c.wrap(by, half - 20, { s: 8.5 }).length * 11) + 4;
  c.box(L, top, L + half, bottom, RULE, 6); c.fill(L + half + 12, top, R, bottom, LIGHT, 6);
  c.t('YOUR SOLAR SYSTEM', rx, top + 14, { s: 7.5, c: MUTED, b: 1 }); c.t(`${one(p.kwp)} kWp ${p.label}`, rx, top + 34, { s: 17, c: BRAND, b: 1 });
  const tier = p.tier.toUpperCase(), tw = c.w(tier, { s: 8, b: 1 }) + 14; c.fill(rx, top + 39, rx + tw, top + 52, TIER[p.tier.toLowerCase()] || '#546e7a', 6); c.t(tier, rx + 7, top + 48, { s: 8, c: WHITE, b: 1 }); c.t(p.name, rx + tw + 8, top + 48, { s: 8.5, c: MUTED });
  c.t(`${p.panels} panels  ·  ${p.panelBrand}`, rx, top + 63, { s: 8.5 }); c.p(by, rx, top + 74, half - 20, 11, { s: 8.5 });
  c.y = bottom + 14;
  diagram(c, p);
  c.heading('What you get'); material(c, p);
  price(c, q, m, s, words);
  if (m.loan) {
    const n = m.loan, save = m.saving / 12; c.need(62); const t = c.y; c.fill(L, t, R, t + 52, '#eaf1fb', 8);
    c.t('SOLAR LOAN', L + 12, t + 15, { s: 7.5, c: BLUE, b: 1 }); c.t(inr(n.emi) + ' / month', L + 12, t + 35, { s: 17, c: BLUE, b: 1 }); c.t(`for ${n.months} months`, L + 12, t + 46, { s: 7.5, c: MUTED });
    [['Loan amount', inr(n.amount)], ['Own contribution', inr(n.own)], ['Interest rate', two(n.rate) + '% p.a.'], ['Total interest', inr(n.interest)]].forEach(([a, b], i) => { const x = L + 160 + i * 88; c.t(a.toUpperCase(), x, t + 20, { s: 6.5, c: MUTED, b: 1 }); c.t(b, x, t + 35, { s: 10, b: 1 }); });
    if (save > 0) c.t(`Your electricity saving of about ${inr(save)} a month pays a big part of this EMI.`, L + 160, t + 47, { s: 7, c: MUTED });
    c.y = t + 62;
  }
  c.need(100); c.heading('Your estimated savings');
  boxes(c, [[one(p.kwp) + ' kWp', 'system size'], [Math.trunc(m.units / 12) + ' units', 'generated per month'], [inr(m.saving / 12), 'saved per month'], [m.payback > 0 ? one(m.payback) + ' years' : '—', 'payback'], [inr(m.lifetime), `saved in ${m.years} years`, 1]], 46);
  c.y += 56; c.t(`Based on about ${two(num(s.units_per_kw_per_day) || 4)} units per kW per day and ₹${two(num(s.tariff_per_unit) || 7)} per unit.`, L, c.y, { s: 7.2, c: MUTED }); c.y += 14;
  if (m.subsidy > 0) {
    c.need(90); c.heading('How PM Surya Ghar works, we handle it with you');
    const steps = [['Register', 'on pmsuryaghar.gov.in with your CA No'], ['Approval', 'DISCOM feasibility for your connection'], ['Install', 'AVIP installs and commissions the system'], ['Net meter', 'DISCOM fits net meter and inspects'], ['Subsidy', 'central + Bihar subsidy to your ' + (q.loan ? 'loan account' : 'bank')]], w = W / 5, cy = c.y + 14;
    c.line(L + w / 2, cy, R - w / 2, cy, SUN, 2);
    steps.forEach(([t, u], i) => { const x = L + w * i + w / 2; c.dot(x, cy, 11, i === 4 ? GREEN : BRAND); c.t(i + 1, x, cy + 4, { s: 10, c: WHITE, b: 1, a: 'c' }); c.t(t, x, cy + 25, { s: 8.5, b: 1, a: 'c' }); c.wrap(u, w - 10, { s: 7 }).forEach((l, k) => c.t(l, x, cy + 35 + k * 8.5, { s: 7, c: MUTED, a: 'c' })); });
    c.y += 70;
  }
  c.need(28); c.fill(L, c.y, R, c.y + 22, SUNL, 6); c.t(`${s.installs_count} homes powered across Bihar under PM Surya Ghar  ·  Quality brands: Microtek, Adani, Waaree, Deye, APL Apollo, Finolex`, PW / 2, c.y + 14.5, { s: 7.9, b: 1, a: 'c' }); c.y += 32;
  c.section('Bank details for payment', ['A/c Name: ' + s.bank_account_name, `A/c No: ${s.bank_account_no}   ·   IFSC: ${s.bank_ifsc}   ·   ${s.bank_branch}`, 'GSTIN: ' + s.gstin]);
  const list = (k) => Array.from({ length: 12 }, (_, i) => String(s[`${k}_${i + 1}`] || '').trim()).filter(Boolean);
  let terms = list('q_terms'); if (q.loan) terms = terms.map((t) => t.replace(/bank account/g, 'loan account')).concat(list('q_loan_terms'));
  if (!p.subsidyType) terms = terms.filter((t) => !/subsidy|PM Surya Ghar/i.test(t));
  if (terms.length) c.section('Terms & conditions', terms.map((t, i) => `${i + 1}. ${t}`));
  c.section('Note', [p.subsidyType ? 'Savings and payback are estimates based on typical Bihar sunshine and your tariff; actual generation depends on weather, shading and usage. Subsidy is as per the PM Surya Ghar scheme rules on the date of application.'
    : 'The chakki runs on solar power in the day; hours of running and savings are estimates based on typical Bihar sunshine and depend on weather, shading and use. The PM Surya Ghar subsidy is for homes and does not apply to an aatta chakki.']);
  c.signs('Customer acceptance', q.name, 'Sales Executive', `${q.officer}  ·  ${q.officerMobile}`);
  return c.end();
}

/** The customer's cash receipt. r: { number, at (ms), name, mobile, address, amount, towards, visitNo, remarks, by, byMobile, byRole } */
function receipt(r, s, words) {
  const c = sheet('Receipt ' + r.number, s);
  c.head('CASH RECEIPT', ['No: ' + r.number, 'Date: ' + day(r.at)], clock(r.at));
  let top = c.y, y = top + 16;
  c.t('RECEIVED WITH THANKS FROM', L + 12, y, { s: 7.5, c: MUTED, b: 1 }); y = c.p(r.name, L + 12, y + 16, W - 24, 15, { s: 13, b: 1 });
  for (const t of [r.mobile ? 'Mobile: ' + r.mobile : '', r.address]) y = c.p(t, L + 12, y, W - 24, 12, { s: 9 });
  c.box(L, top, R, y + 4, RULE, 6); top = c.y = y + 18;
  c.fill(L, top, R, top + 62, LIGHT, 8); c.t('AMOUNT RECEIVED IN CASH', L + 12, top + 17, { s: 7.5, c: MUTED, b: 1 }); c.t(inr(r.amount), L + 12, top + 42, { s: 22, c: DARK, b: 1 });
  c.wrap(words(r.amount), W / 2 - 20, { s: 9.5, b: 1 }).forEach((l, i) => c.t(l, L + W / 2, top + 30 + i * 12.5, { s: 9.5, b: 1 })); c.y = top + 76;
  for (const [k, v] of [['Received towards', r.towards], ['Quotation / visit no.', r.visitNo], ['Payment mode', 'Cash'], ['Received by', [r.by, r.byRole ? `(${r.byRole})` : '', r.byMobile].filter(Boolean).join(' ')], ...(r.remarks ? [['Remarks', r.remarks]] : [])]) {
    c.t(k, L + 6, c.y + 12, { s: 8.5, c: MUTED }); c.y = c.p(v || '-', L + 150, c.y + 12, W - 156, 11.5, { s: 9 }) - 4; c.line(L, c.y, R, c.y, RULE); c.y += 2;
  }
  c.y += 12;
  c.section('Note', ['This receipt is for cash received as stated above. Keep it safely and quote the receipt number in any query.', 'The amount is adjusted against the price of the system as per the quotation. Refund, if any, is as per the terms of the quotation.', `To confirm this receipt, call ${s.phone}.`]);
  c.y += 10; c.signs("Customer's signature", r.name, 'Received by', [r.by, r.byMobile].filter(Boolean).join('  ·  '));
  return c.end();
}

module.exports = { quotation, receipt, sheet };
