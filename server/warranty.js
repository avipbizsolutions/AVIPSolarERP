'use strict';
// Warranty packs: for one customer, the tax invoice, a warranty card for the solar panels, the inverter and the battery,
// and the certificates as issued (DCR, the manufacturer's own warranty certificate), put together as one PDF.
// The cards are issued by AVIP as the supplier and installer: they record what was installed and say plainly that the
// warranty is the manufacturer's and claims go to the manufacturer. They never copy a manufacturer's branding.
const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFKit = require('pdfkit');
const { PDFDocument } = require('pdf-lib');
const db = require('./db');

let DIR = path.join(process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data'), 'warranty');
const setDir = (d) => { DIR = d; };

const FONT = path.join(__dirname, 'fonts', 'FiraSans-Regular.ttf');
const BOLD = path.join(__dirname, 'fonts', 'FiraSans-SemiBold.ttf');
const LOGO = path.join(__dirname, 'fonts', 'avip-logo.png');
const C = { ink: '#1d2421', mut: '#5f6b66', line: '#d9dfdc', blue: '#2f6db5', blueBg: '#eef4fb', orange: '#f7a21b', green: '#0e6b3a', greenBg: '#e8f3ec', rowBg: '#f6f8fa' };
const SLOTS = ['invoice', 'dcr', 'cert1', 'cert2', 'cert3', 'invdoc', 'batdoc'];
const KINDS = ['Solar panels', 'Inverter', 'Battery'];

// ---------------------------------------------------------------- uploads (multipart/form-data, no browser script needed)

function multipart(req, max) {
  return new Promise((resolve, reject) => {
    const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers['content-type'] || '');
    if (!m) return reject(new Error('not a file form'));
    const boundary = Buffer.from('--' + (m[1] || m[2]).trim());
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
    req.on('error', reject);
    req.on('end', () => {
      const buf = Buffer.concat(parts), fields = {}, files = [];
      let i = buf.indexOf(boundary);
      while (i >= 0) {
        const start = i + boundary.length;
        if (buf.slice(start, start + 2).toString() === '--') break;
        const next = buf.indexOf(boundary, start);
        if (next < 0) break;
        const part = buf.slice(start + 2, next - 2); // without the CRLF after the boundary and before the next one
        const he = part.indexOf('\r\n\r\n');
        if (he > 0) {
          const head = part.slice(0, he).toString('utf8'), body = part.slice(he + 4);
          const name = (/name="([^"]*)"/i.exec(head) || [])[1], filename = (/filename="([^"]*)"/i.exec(head) || [])[1];
          if (name !== undefined) {
            if (filename !== undefined) { if (body.length) files.push({ name, filename, data: body }); }
            else fields[name] = body.toString('utf8');
          }
        }
        i = next;
      }
      resolve({ fields, files });
    });
  });
}

const isPdf = (b) => Buffer.isBuffer(b) && b.slice(0, 5).toString() === '%PDF-';

// ---------------------------------------------------------------- reading the documents

async function pdfText(buf) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  let t = '';
  for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    t += c.items.map((x) => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  await doc.destroy();
  return t.replace(/[ \t]+/g, ' ').replace(/(\w) - (?=\w)/g, '$1-').replace(/ *\n */g, '\n');
}

/** A DCR certificate from the national DCR portal: the customer, the scheme numbers, the module and the panel serials. */
function parseDcr(text) {
  const one = (re) => { const m = re.exec(text); return m ? m[1].replace(/\s+/g, ' ').trim() : ''; };
  const flat = text.replace(/\n/g, ' ');
  const o = {
    dcrNo: one(/DCR Certificate Number\s*:\s*([\d-]{10,})/),
    dcrDate: one(/Revision\s*:\s*\d+\s*Date\s*:\s*(\d{1,2}-[A-Za-z]{3}-\d{4})/),
    appNo: one(/Application Number\s*#?\s*([A-Z0-9][A-Z0-9-]{5,})/),
    scheme: one(/Subsidy Scheme\s*:\s*([^\n]+)/),
    customer: (/\bTo\s*\n?\s*([^,\n]+),\s*\n?\s*State/.exec(text) || [])[1] || '',
    pin: one(/Pin Code\s*:\s*(\d{6})/),
    manufacturer: (/Solar Module Manufactured By\s*:\s*(.+?)\s*Address\s*:/.exec(flat) || [])[1] || '',
    cellMaker: (/Solar Cell Manufactured By\s*:\s*(.+?)\s*Address\s*:/.exec(flat) || [])[1] || '',
    model: '', code: '', wp: '', efficiency: '', tech: '', qty: '', kw: '', serials: [],
  };
  const it = /([A-Z0-9][A-Z0-9-]*)\s*\(Wp\s*:\s*(\d+),\s*Efficiency\s*:\s*([\d.]+),\s*Cell Technology\s*:\s*([A-Za-z]+)\)\s*([A-Z0-9][A-Z0-9-]+)\s+(\d+)\s+([\d.]+)/.exec(flat);
  if (it) Object.assign(o, { code: it[1], wp: it[2], efficiency: it[3], tech: it[4], model: it[5], qty: it[6], kw: it[7] });
  const seen = new Set(), re = /\b([A-Z0-9]{8,24})\s*\(\s*(\d{2,4})\s*Wp\s*\)/g;
  let m;
  while ((m = re.exec(flat))) if (!seen.has(m[1])) { seen.add(m[1]); o.serials.push({ sn: m[1], wp: m[2] }); }
  o.customer = o.customer.trim();
  return o;
}

/** A manufacturer's warranty certificate with a table of serials (pallet, serial, valid till), such as Adani Solar's. */
function parseCert(text) {
  const out = [], re = /\b\d{1,4}\s+(\d{6,})\s+([A-Z0-9]{8,24})\s+(\d{1,2}[-./]\d{1,2}[-./]\d{4})/g;
  let m;
  while ((m = re.exec(text.replace(/\n/g, ' ')))) out.push({ pallet: m[1], sn: m[2], validTill: m[3].replace(/[./]/g, '-') });
  return out;
}

/** Serial numbers in any document (an inverter or battery invoice, a test report): values next to "Serial No", "S/N", "SN". */
function parseSerials(text) {
  const out = [], seen = new Set();
  const re = /(?:serial\s*(?:no\.?|number|#)?|s\s*\/\s*n|\bsn\b|\bsr\.?\s*no\.?)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9/-]{5,30})/gi;
  let m;
  while ((m = re.exec(text))) {
    const v = m[1].replace(/[-/]+$/, '');
    if (/\d/.test(v) && /^[A-Z0-9/-]+$/i.test(v) && !/^\d{1,4}$/.test(v) && !seen.has(v.toUpperCase())) { seen.add(v.toUpperCase()); out.push(v.toUpperCase()); }
  }
  return out.slice(0, 60);
}

// ---------------------------------------------------------------- manufacturers (who gives the warranty, how to claim)

const DEFAULT_MAKERS = [
  { name: 'Adani Solar', kind: 'Solar panels', manufacturer: 'Mundra Solar PV Limited (Adani Solar)', phone: 'Sales +91 90990 08886 · Technical +91 90990 08887',
    email: 'cs@adani.com', website: 'www.adanisolar.com', product: '', performance: '' },
];
async function makers() {
  try { const v = JSON.parse((await db.setting('warranty_makers')) || 'null'); if (Array.isArray(v)) return v; } catch (_) {}
  return DEFAULT_MAKERS.slice();
}
async function saveMakers(list) {
  const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const v = list.map((x) => ({ name: clean(x.name, 60), kind: KINDS.includes(x.kind) ? x.kind : 'Solar panels', manufacturer: clean(x.manufacturer, 140),
    phone: clean(x.phone, 120), email: clean(x.email, 80), website: clean(x.website, 80), product: clean(x.product, 160), performance: clean(x.performance, 160) }))
    .filter((x) => x.name).slice(0, 40);
  await db.setting('warranty_makers', JSON.stringify(v));
  return v;
}
/** The maker for a brand typed on a pack: by name, or the manufacturer's legal name, or the brand word in it. */
function makerFor(list, kind, brand, manufacturer) {
  const b = String(brand || '').toLowerCase(), mf = String(manufacturer || '').toLowerCase();
  return list.find((x) => x.kind === kind && b && x.name.toLowerCase() === b)
    || list.find((x) => x.kind === kind && mf && (x.manufacturer.toLowerCase().includes(mf) || mf.includes(x.manufacturer.toLowerCase().split(' (')[0])))
    || list.find((x) => x.kind === kind && b && (b.includes(x.name.toLowerCase().split(' ')[0]) || x.name.toLowerCase().includes(b)))
    || list.find((x) => x.kind === kind && mf && mf.includes(x.name.toLowerCase().split(' ')[0]))
    || null;
}

// ---------------------------------------------------------------- packs

const dirOf = (id) => path.join(DIR, String(Number(id)));
function putFile(id, slot, buf) { if (!SLOTS.includes(slot)) throw new Error('slot'); fs.mkdirSync(dirOf(id), { recursive: true }); fs.writeFileSync(path.join(dirOf(id), slot + '.pdf'), buf); }
function getFile(id, slot) { try { return SLOTS.includes(slot) ? fs.readFileSync(path.join(dirOf(id), slot + '.pdf')) : null; } catch (_) { return null; } }
function dropFile(id, slot) { try { if (SLOTS.includes(slot)) fs.unlinkSync(path.join(dirOf(id), slot + '.pdf')); } catch (_) {} }
const hasFile = (id, slot) => SLOTS.includes(slot) && fs.existsSync(path.join(dirOf(id), slot + '.pdf'));

async function list() {
  const [rows] = await db.pool.query(`SELECT id, invoice_no, customer, created_by, created_at, updated_by, updated_at FROM ${db.T('warranty_packs')} ORDER BY id DESC LIMIT 500`);
  return rows;
}
async function get(id) {
  const [[r]] = await db.pool.query(`SELECT * FROM ${db.T('warranty_packs')} WHERE id = ?`, [Number(id) || 0]);
  if (!r) return null;
  let data = {}; try { data = JSON.parse(r.data); } catch (_) {}
  return Object.assign({ id: r.id, invoiceNo: r.invoice_no || '', createdBy: r.created_by, updatedBy: r.updated_by, updatedAt: r.updated_at }, data);
}
async function byInvoice(no) {
  const [[r]] = await db.pool.query(`SELECT id FROM ${db.T('warranty_packs')} WHERE invoice_no = ? ORDER BY id DESC LIMIT 1`, [String(no || '')]);
  return r ? get(r.id) : null;
}
async function save(id, data, by) {
  const now = new Date(), body = JSON.stringify(data), cust = String((data.customer || {}).name || '').slice(0, 120);
  if (id) {
    await db.pool.query(`UPDATE ${db.T('warranty_packs')} SET invoice_no = ?, customer = ?, data = ?, updated_by = ?, updated_at = ? WHERE id = ?`, [data.invoiceNo || null, cust, body, by, now, Number(id)]);
    return Number(id);
  }
  const [r] = await db.pool.query(`INSERT INTO ${db.T('warranty_packs')} (invoice_no, customer, data, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.invoiceNo || null, cust, body, by, now, by, now]);
  return r.insertId;
}

// ---------------------------------------------------------------- the PDF

const pdfBuf = (draw, title) => new Promise((resolve, reject) => {
  const doc = new PDFKit({ size: 'A4', margin: 40, autoFirstPage: false, info: { Title: title, Author: 'AVIP Business Solutions LLP' } });
  const parts = [];
  doc.on('data', (b) => parts.push(b)); doc.on('end', () => resolve(Buffer.concat(parts))); doc.on('error', reject);
  doc.registerFont('r', FONT); doc.registerFont('b', BOLD);
  try { draw(doc); } catch (e) { reject(e); return; }
  doc.end();
});

const day = (ms) => { if (!ms) return ''; const d = new Date(Number(ms) + 5.5 * 3600 * 1000); return String(d.getUTCDate()).padStart(2, '0') + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + '-' + d.getUTCFullYear(); };

/** One warranty card (one product kind), over as many pages as its serial numbers need. */
function card(doc, pk, part, o) {
  const L = 40, W = 515, R = L + W, cu = pk.customer || {};
  const top = () => {
    doc.addPage();
    doc.image(LOGO, L, 34, { width: 150 });
    doc.font('b').fontSize(21).fillColor(C.blue).text('WARRANTY CARD', L, 34, { width: W, align: 'right' });
    doc.font('b').fontSize(12).fillColor(C.ink).text(o.title, L, doc.y + 1, { width: W, align: 'right' });
    doc.font('r').fontSize(8.5).fillColor(C.mut).text('Card no. ' + o.cardNo, L, doc.y + 1, { width: W, align: 'right' });
    doc.rect(L, 100, W, 3).fill(C.orange);
    return 114;
  };
  let y = top();
  // customer and installation
  const box = (x, w, h, head, lines) => {
    doc.roundedRect(x, y, w, h, 6).fill(C.blueBg);
    doc.font('b').fontSize(8).fillColor(C.blue).text(head, x + 12, y + 10);
    let yy = y + 24;
    lines.forEach(([k, v, bold]) => {
      if (!v) return;
      if (k) { doc.font('r').fontSize(7.5).fillColor(C.mut).text(k.toUpperCase(), x + 12, yy, { width: w - 24 }); yy = doc.y; }
      doc.font(bold ? 'b' : 'r').fontSize(bold ? 11.5 : 9.5).fillColor(C.ink).text(v, x + 12, yy, { width: w - 24 }); yy = doc.y + 4;
    });
  };
  const half = (W - 12) / 2;
  box(L, half, 128, 'CUSTOMER', [['', cu.name, true], ['', cu.address + (cu.pin && !String(cu.address).includes(cu.pin) ? ' - ' + cu.pin : '')], ['', cu.mobile ? 'Mobile: ' + cu.mobile : ''],
    ['PM Surya Ghar application no.', (pk.scheme || {}).appNo]]);
  box(L + half + 12, half, 128, 'INSTALLATION', [['Tax invoice', pk.invoiceNo ? pk.invoiceNo + (pk.invoiceDate ? ' · ' + day(pk.invoiceDate) : '') : ''], ['Solar power system', pk.system],
    ['Supplied, installed and commissioned by', 'AVIP Business Solutions LLP'], ['DCR certificate', (pk.scheme || {}).dcrNo ? pk.scheme.dcrNo + (pk.scheme.dcrDate ? ' · ' + pk.scheme.dcrDate : '') : '']]);
  y += 140;
  // the product
  doc.font('b').fontSize(10).fillColor(C.ink).text('Product', L, y); y = doc.y + 4;
  const facts = o.facts.filter((f) => f[1]);
  const colW = W / 3;
  facts.forEach((f, i) => {
    const x = L + (i % 3) * colW, yy = y + Math.floor(i / 3) * 34;
    doc.font('r').fontSize(7.5).fillColor(C.mut).text(f[0].toUpperCase(), x, yy, { width: colW - 10 });
    doc.font('b').fontSize(10).fillColor(C.ink).text(f[1], x, yy + 10, { width: colW - 10, height: 22, ellipsis: true });
  });
  y += Math.ceil(facts.length / 3) * 34 + 6;
  doc.moveTo(L, y).lineTo(R, y).lineWidth(0.7).strokeColor(C.line).stroke(); y += 10;
  // serial numbers
  const rows = part.serials || [];
  const cols = [{ t: 'Sr.', w: 0.08 }, { t: 'Serial number', w: 0.34 }];
  if (rows.some((r) => r.wp)) cols.push({ t: 'Rating', w: 0.14, k: (r) => (r.wp ? r.wp + ' Wp' : '') });
  if (rows.some((r) => r.pallet)) cols.push({ t: 'Pallet ID', w: 0.2, k: (r) => r.pallet || '' });
  if (rows.some((r) => r.validTill)) cols.push({ t: 'Warranty valid till*', w: 0.24, k: (r) => r.validTill || '' });
  const sum = cols.reduce((a, c) => a + c.w, 0); let x = L; cols.forEach((c) => { c.px = (c.w / sum) * W; c.x = x; x += c.px; });
  const head = () => {
    doc.font('b').fontSize(10).fillColor(C.ink).text(rows.length === 1 ? 'Serial number' : 'Serial numbers (' + rows.length + ')', L, y); y = doc.y + 4;
    doc.rect(L, y, W, 20).fill(C.blue);
    cols.forEach((c) => doc.font('b').fontSize(8.5).fillColor('#fff').text(c.t, c.x + 8, y + 6, { width: c.px - 16, lineBreak: false, ellipsis: true }));
    y += 20;
  };
  if (rows.length) head();
  rows.forEach((r, i) => {
    if (y > 600) { y = top(); head(); }
    if (i % 2) doc.rect(L, y, W, 18).fill(C.rowBg);
    cols.forEach((c, j) => {
      const v = j === 0 ? String(i + 1) : j === 1 ? r.sn : c.k(r);
      doc.font(j === 1 ? 'b' : 'r').fontSize(9).fillColor(C.ink).text(v, c.x + 8, y + 5, { width: c.px - 16, lineBreak: false });
    });
    y += 18;
  });
  if (!rows.length) { doc.font('r').fontSize(9.5).fillColor(C.mut).text('Serial numbers: not given.', L, y); y = doc.y; }
  y += 12;
  if (y > 640) y = top();
  // the warranty: the manufacturer's
  const mk = o.maker || {}, who = mk.manufacturer || o.manufacturer || o.brand || 'the manufacturer';
  const terms = [];
  if (o.terms.product) terms.push(['Product warranty', o.terms.product]);
  if (o.terms.performance) terms.push(['Performance warranty', o.terms.performance]);
  if (!terms.length) terms.push(['Warranty', "As per the manufacturer's warranty certificate and terms"]);
  const contact = [mk.phone, mk.email, mk.website].filter(Boolean).join(' · ');
  const steps = [
    contact ? `Contact ${mk.name || who}: ${contact}.` : `Contact ${who} through its customer care (see the manufacturer's warranty certificate).`,
    'Keep ready: this card, the tax invoice, and photos of the serial number label and of the fault.',
    'AVIP Solar will help you raise the claim: +91 92881 76289 · contact@avipsolar.in.',
  ];
  const tw = W - 32;
  // the lines of the box: [font, size, colour, text, gap after]
  const lines = [['b', 8, C.green, 'WARRANTY — GIVEN BY THE MANUFACTURER', 4], ['b', 11, C.ink, who, 4]]
    .concat(terms.map(([k, v]) => ['b', 9.5, C.ink, k + ': ' + v, 2]))
    .concat([['r', 9, C.ink, `Warranty claims are made to, and decided by, ${who} under its own warranty terms and conditions.`, 8], ['b', 9.5, C.ink, 'How to make a claim', 2]])
    .concat(steps.map((t, i) => ['r', 9, C.ink, `${i + 1}.  ${t}`, 2]))
    .concat(rows.some((r) => r.validTill) ? [['r', 8, C.mut, "* As stated in the manufacturer's warranty certificate for these serial numbers.", 0]] : []);
  const h = 24 + lines.reduce((a, [f, sz, , t, g]) => a + doc.font(f).fontSize(sz).heightOfString(t, { width: tw }) + g, 0);
  if (y + h > 765) y = top();
  doc.roundedRect(L, y, W, h, 6).fill(C.greenBg);
  doc.rect(L, y, 4, h).fill(C.green);
  let yy = y + 12;
  lines.forEach(([f, sz, col, t, g]) => {
    const k = terms.find(([kk, vv]) => t === kk + ': ' + vv);
    if (k) doc.font('b').fontSize(sz).fillColor(col).text(k[0] + ': ', L + 16, yy, { width: tw, continued: true }).font('r').text(k[1]);
    else doc.font(f).fontSize(sz).fillColor(col).text(t, L + 16, yy, { width: tw });
    yy = doc.y + g;
  });
  // footer
  doc.page.margins.bottom = 0; // the footer sits below the normal margin; without this pdfkit starts a new page
  doc.moveTo(L, 772).lineTo(R, 772).lineWidth(0.7).strokeColor(C.line).stroke();
  doc.font('r').fontSize(7.5).fillColor(C.mut).text('Issued by AVIP Business Solutions LLP, the supplier and installer, as a record of the products installed at the customer\'s premises. It does not change or extend the manufacturer\'s warranty. GSTIN 10ABNFA7064N1Z7 · AIIMS - Naubatpur New Nahar Road, Patna - 801109 · avipsolar.in',
    L, 778, { width: W - 110 });
  doc.text('Issued on ' + day(o.issued), R - 100, 778, { width: 100, align: 'right' });
}

/** The cards for a pack (only the kinds it has), as one PDF, with the page where each card starts. */
async function cardsPdf(pk, mk, issued) {
  const starts = [];
  const buf = await pdfBuf((doc) => {
    const base = 'WC/' + String(pk.invoiceNo || 'AVIP-' + pk.id).replace(/[^\w-]+/g, '-');
    const m = pk.modules || {};
    if ((m.serials || []).length || m.brand) {
      starts.push(['Solar panels warranty card', doc.bufferedPageRange().count]);
      card(doc, pk, m, { title: 'Solar PV Modules', cardNo: base + '/M', issued, brand: m.brand, manufacturer: m.manufacturer,
        maker: makerFor(mk, 'Solar panels', m.brand, m.manufacturer),
        facts: [['Manufacturer', m.manufacturer || m.brand], ['Brand / model', [m.brand, m.model].filter(Boolean).join(' ')], ['Rating', m.wp ? m.wp + ' Wp per panel' : ''],
          ['Quantity', (m.serials || []).length ? (m.serials || []).length + ' panels' : m.qty], ['Total capacity', m.kw ? m.kw + ' kWp' : ''],
          ['Cell technology', [m.tech, m.efficiency ? m.efficiency + '% efficiency' : ''].filter(Boolean).join(', ')], ['Made in India (DCR)', (pk.scheme || {}).dcrNo ? 'Yes, DCR certified' : '']],
        terms: termsFor(makerFor(mk, 'Solar panels', m.brand, m.manufacturer), m) });
    }
    [['inverter', 'Inverter', 'Solar Inverter'], ['battery', 'Battery', 'Battery']].forEach(([k, kind, title]) => {
      const p = pk[k] || {};
      if (!(p.serials || []).length && !p.brand) return;
      starts.push([kind + ' warranty card', doc.bufferedPageRange().count]);
      card(doc, pk, p, { title, cardNo: base + '/' + kind[0], issued, brand: p.brand, manufacturer: p.manufacturer, maker: makerFor(mk, kind, p.brand, p.manufacturer),
        facts: [['Manufacturer', p.manufacturer || p.brand], ['Brand / model', [p.brand, p.model].filter(Boolean).join(' ')], ['Capacity', p.capacity], ['Quantity', (p.serials || []).length ? String((p.serials || []).length) : '']],
        terms: termsFor(makerFor(mk, kind, p.brand, p.manufacturer), p) });
    });
  }, 'Warranty cards');
  return { buf, starts };
}
function termsFor(mk, p) {
  return { product: p.productWarranty || (mk && mk.product) || '', performance: p.performanceWarranty || (mk && mk.performance) || '' };
}

function coverPdf(pk, sections, issued) {
  return pdfBuf((doc) => {
    doc.addPage({ size: 'A4', margin: 0 });
    const L = 50, W = 495, cu = pk.customer || {};
    doc.rect(0, 0, 595, 10).fill(C.orange);
    doc.image(LOGO, L, 60, { width: 230 });
    doc.font('b').fontSize(30).fillColor(C.ink).text('Solar Power System', L, 175);
    doc.font('r').fontSize(16).fillColor(C.blue).text('Tax invoice and warranty documents', L, doc.y + 2);
    let y = doc.y + 28;
    doc.roundedRect(L, y, W, 120, 8).fill(C.blueBg);
    doc.font('b').fontSize(8.5).fillColor(C.blue).text('PREPARED FOR', L + 18, y + 16);
    doc.font('b').fontSize(17).fillColor(C.ink).text(cu.name || '', L + 18, y + 30, { width: W - 36 });
    doc.font('r').fontSize(10.5).fillColor(C.ink).text(cu.address || '', L + 18, doc.y + 2, { width: W - 36 });
    doc.text([pk.system, pk.invoiceNo ? 'Tax invoice ' + pk.invoiceNo + (pk.invoiceDate ? ', ' + day(pk.invoiceDate) : '') : ''].filter(Boolean).join(' · '), L + 18, doc.y + 4, { width: W - 36 });
    y += 150;
    doc.font('b').fontSize(12).fillColor(C.ink).text('In this file', L, y); y = doc.y + 8;
    sections.forEach(([name, page, note]) => {
      doc.font('r').fontSize(11).fillColor(C.ink).text(name, L, y, { width: W - 90 });
      if (note) doc.font('r').fontSize(8.5).fillColor(C.mut).text(note, L, doc.y + 1, { width: W - 90 });
      const below = doc.y;
      doc.font('b').fontSize(11).fillColor(C.ink).text('Page ' + page, L + W - 70, y, { width: 70, align: 'right' });
      y = Math.max(below, doc.y) + 6; doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.6).strokeColor(C.line).stroke(); y += 8;
    });
    y = Math.max(y + 16, 620);
    doc.roundedRect(L, y, W, 74, 8).fill(C.greenBg);
    doc.font('b').fontSize(10).fillColor(C.green).text('About the warranties', L + 16, y + 12);
    const kinds = [['modules', 'solar panels'], ['inverter', 'inverter'], ['battery', 'battery']].filter(([k]) => ((pk[k] || {}).serials || []).length || (pk[k] || {}).brand).map((x) => 'the ' + x[1]);
    const which = kinds.length ? kinds.slice(0, -1).join(', ') + (kinds.length > 1 ? ' and ' : '') + kinds[kinds.length - 1] : 'the products';
    doc.font('r').fontSize(9).fillColor(C.ink).text(which.charAt(0).toUpperCase() + which.slice(1) + ' carry the warranties of their manufacturers. Claims are made to the manufacturer under its terms; the warranty cards in this file show how. AVIP Solar will help you with any claim.', L + 16, doc.y + 3, { width: W - 32 });
    doc.font('r').fontSize(8).fillColor(C.mut).text('Prepared on ' + day(issued), L, 776, { lineBreak: false });
    doc.rect(0, 800, 595, 42).fill(C.blue);
    doc.font('r').fontSize(8.5).fillColor('#fff').text('AVIP Business Solutions LLP · AIIMS - Naubatpur New Nahar Road, Patna - 801109 · +91 92881 76289 · contact@avipsolar.in · avipsolar.in', 20, 816, { width: 555, align: 'center', lineBreak: false });
  }, 'Solar system documents');
}

/**
 * The final PDF: cover, tax invoice (ours, or the one uploaded), the warranty cards, then the certificates as issued.
 * invoice: the ERP invoice row (or null); makeInvoice(row) gives its PDF.
 */
async function build(pk, invoice, makeInvoice) {
  const issued = Date.now(), mk = await makers();
  const parts = []; // [name, buffer, note]
  const up = getFile(pk.id, 'invoice');
  if (up) parts.push(['Tax invoice', up, 'as uploaded']);
  else if (invoice) parts.push(['Tax invoice ' + invoice.number, await makeInvoice(invoice), '']);
  const cards = await cardsPdf(pk, mk, issued);
  const cardIdx = parts.length;
  if (cards.starts.length) parts.push(['cards', cards.buf]);
  const att = [['dcr', 'DCR certificate' + ((pk.scheme || {}).dcrNo ? ' ' + pk.scheme.dcrNo : ''), 'as issued; verify at solardcrportal.nise.res.in/verifydcr'],
    ['cert1', "Manufacturer's warranty certificate", 'as issued by the manufacturer'], ['cert2', "Manufacturer's warranty certificate", 'as issued by the manufacturer'],
    ['cert3', "Manufacturer's warranty certificate", 'as issued by the manufacturer'], ['invdoc', 'Inverter documents', 'as uploaded'], ['batdoc', 'Battery documents', 'as uploaded']];
  att.forEach(([slot, name, note]) => { const b = getFile(pk.id, slot); if (b) parts.push([name, b, note]); });
  // count pages, then the cover with the page where each part starts
  const loaded = [];
  for (const [name, buf, note] of parts) {
    try { loaded.push([name, await PDFDocument.load(buf, { ignoreEncryption: true }), note]); } catch (_) { /* a broken upload is left out */ }
  }
  const sections = []; let page = 2;
  loaded.forEach(([name, d, note], i) => {
    if (name === 'cards' && i === cardIdx) cards.starts.forEach(([n, at]) => sections.push([n, page + at, '']));
    else sections.push([name, page, note]);
    page += d.getPageCount();
  });
  const cover = await PDFDocument.load(await coverPdf(pk, sections, issued));
  const out = await PDFDocument.create();
  out.setTitle('Solar system documents - ' + ((pk.customer || {}).name || ''));
  out.setAuthor('AVIP Business Solutions LLP');
  for (const d of [cover].concat(loaded.map((x) => x[1]))) {
    const pages = await out.copyPages(d, d.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return Buffer.from(await out.save());
}

module.exports = { setDir, multipart, isPdf, pdfText, parseDcr, parseCert, parseSerials, makers, saveMakers, makerFor, KINDS, SLOTS,
  putFile, getFile, dropFile, hasFile, list, get, byInvoice, save, build, cardsPdf, day };
