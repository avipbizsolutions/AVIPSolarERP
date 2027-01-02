'use strict';
// MySQL: one pool, table names behind T() so the self-test can use its own throw-away tables.
const mysql = require('mysql2/promise');

const PREFIX = process.env.TABLE_PREFIX || '';
const T = (name) => '`' + PREFIX + name + '`';

const pool = mysql.createPool({
  host: '127.0.0.1', port: 3306,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  connectionLimit: 5, charset: 'utf8mb4', dateStrings: true, decimalNumbers: true,
});

const TABLES = {
  people: `emp_id VARCHAR(40) PRIMARY KEY, name VARCHAR(120) NOT NULL, team VARCHAR(80), expense_role VARCHAR(40)`,
  exp_claims: `claim_id VARCHAR(90) PRIMARY KEY, sheet_row INT, date DATE NULL, member VARCHAR(120), emp_id VARCHAR(40), team VARCHAR(80),
    category VARCHAR(120), description TEXT, site VARCHAR(200), district VARCHAR(200), km DECIMAL(10,1) NULL, amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    pay_mode VARCHAR(40), paid_by VARCHAR(40), status VARCHAR(40), approved_by VARCHAR(120), approved_on DATETIME NULL,
    reimbursed_on DATE NULL, reimbursed_via VARCHAR(40), pay_ref VARCHAR(120), remarks TEXT, submitted_on DATETIME NULL,
    bike VARCHAR(120), via VARCHAR(40), gps_km DECIMAL(10,1) NULL, has_bill TINYINT NOT NULL DEFAULT 0, raw JSON,
    KEY (date), KEY (member), KEY (status)`,
  exp_advances: `adv_id VARCHAR(90) PRIMARY KEY, sheet_row INT, date DATE NULL, member VARCHAR(120), amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    via VARCHAR(40), pay_ref VARCHAR(120), purpose TEXT, given_by VARCHAR(120), remarks TEXT, raw JSON, KEY (member)`,
  exp_adv_requests: `req_id VARCHAR(90) PRIMARY KEY, sheet_row INT, requested_on DATETIME NULL, member VARCHAR(120), emp_id VARCHAR(40), team VARCHAR(80),
    amount DECIMAL(12,2) NOT NULL DEFAULT 0, purpose TEXT, needed_by DATE NULL, pay_via VARCHAR(40), status VARCHAR(40), approved_by VARCHAR(120),
    approved_on DATETIME NULL, remarks TEXT, paid_on DATETIME NULL, paid_by VARCHAR(120), pay_ref VARCHAR(120), adv_id VARCHAR(90), raw JSON, KEY (member)`,
  sync_log: `id BIGINT AUTO_INCREMENT PRIMARY KEY, source VARCHAR(40) NOT NULL, at DATETIME NOT NULL, ok TINYINT NOT NULL, row_count INT NOT NULL DEFAULT 0, message VARCHAR(500), KEY (source, id)`,
  sessions: `id CHAR(64) PRIMARY KEY, user JSON NOT NULL, expires DATETIME NOT NULL, KEY (expires)`,
  // what each phone says about itself when a team app opens (version, model, permissions): for the founders' Users page
  app_devices: `app VARCHAR(20) NOT NULL, mobile VARCHAR(15) NOT NULL, install_id VARCHAR(80) NOT NULL, name VARCHAR(120), app_version VARCHAR(30),
    model VARCHAR(120), android VARCHAR(30), perms JSON, first_seen DATETIME NOT NULL, seen_at DATETIME NOT NULL, PRIMARY KEY (app, mobile, install_id), KEY (seen_at)`,
  // B2B Price Offer: the working copy the founders edit (price_items, price_cats, price_hsn) and every published list (price_publish).
  // Partners and the Bihar Solar Circle app only ever see the latest row of price_publish.
  price_items: `pid VARCHAR(190) PRIMARY KEY, pos INT NOT NULL DEFAULT 0, category VARCHAR(120) NOT NULL, icon VARCHAR(30), product VARCHAR(200) NOT NULL, brand VARCHAR(80),
    spec VARCHAR(80), unit VARCHAR(40), rate VARCHAR(20), rate_basis VARCHAR(20), wp VARCHAR(12), gst VARCHAR(8), min_qty VARCHAR(10), in_stock TINYINT NOT NULL DEFAULT 1,
    notes VARCHAR(200), grp VARCHAR(200), pack VARCHAR(40), updated_by VARCHAR(120), updated_at DATETIME NULL, KEY (category), KEY (pos)`,
  price_cats: `name VARCHAR(120) PRIMARY KEY, pos INT NOT NULL DEFAULT 0, icon VARCHAR(30), gst VARCHAR(8), rate_basis VARCHAR(20), unit VARCHAR(40)`,
  price_hsn: `id INT AUTO_INCREMENT PRIMARY KEY, pos INT NOT NULL DEFAULT 0, category VARCHAR(120) NOT NULL, word VARCHAR(80), code VARCHAR(20) NOT NULL, note VARCHAR(200)`,
  sales_systems: `id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(8) NOT NULL, at DATETIME NOT NULL, by_name VARCHAR(120), n_changes INT NOT NULL DEFAULT 0, changes MEDIUMTEXT, data MEDIUMTEXT NOT NULL, KEY (kind, id)`,
  sales_docs: `id INT AUTO_INCREMENT PRIMARY KEY, pos INT NOT NULL DEFAULT 0, title VARCHAR(120) NOT NULL, category VARCHAR(60), link VARCHAR(600) NOT NULL, note VARCHAR(200), active TINYINT NOT NULL DEFAULT 1, updated_by VARCHAR(120), updated_at DATETIME`,
  price_publish: `id INT AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, by_name VARCHAR(120), n_changes INT NOT NULL DEFAULT 0, changes MEDIUMTEXT, data MEDIUMTEXT NOT NULL, KEY (at)`,
  // Bihar Solar Circle: godown stock (every count, and the latest quantity per product) and product photos. Times are epoch milliseconds.
  stock_counts: `id INT AUTO_INCREMENT PRIMARY KEY, count_id VARCHAR(40) NOT NULL, at_ms BIGINT NOT NULL DEFAULT 0, by_name VARCHAR(120), godown VARCHAR(80), pid VARCHAR(190) NOT NULL, category VARCHAR(120),
    product VARCHAR(300), unit VARCHAR(40), qty DECIMAL(14,3) NOT NULL DEFAULT 0, last_qty DECIMAL(14,3) NULL, diff DECIMAL(14,3) NULL, note VARCHAR(300), KEY (count_id), KEY (at_ms)`,
  stock_current: `pid VARCHAR(190) PRIMARY KEY, category VARCHAR(120), product VARCHAR(300), unit VARCHAR(40), qty DECIMAL(14,3) NULL, min_level DECIMAL(14,3) NULL, last_counted BIGINT NOT NULL DEFAULT 0,
    by_name VARCHAR(120), count_id VARCHAR(40), note VARCHAR(300)`,
  product_photos: `pid VARCHAR(190) PRIMARY KEY, url VARCHAR(500) NOT NULL, category VARCHAR(120), product VARCHAR(200), brand VARCHAR(80), by_name VARCHAR(120), at_ms BIGINT NOT NULL DEFAULT 0`,
  // Stage 2: the Expense office script runs on this server; its "sheet" lives here, row by row
  gas_rows: `sheet VARCHAR(80) NOT NULL, row_no INT NOT NULL, cells JSON NOT NULL, PRIMARY KEY (sheet, row_no)`,
  mirror_outbox: `seq BIGINT AUTO_INCREMENT PRIMARY KEY, ops JSON NOT NULL, sent TINYINT NOT NULL DEFAULT 0, at DATETIME NOT NULL, KEY (sent, seq)`,
  settings: `k VARCHAR(60) PRIMARY KEY, v TEXT`,
  // warranty packs: a customer's tax invoice, warranty cards (panels, inverter, battery) and the certificates, as one PDF.
  // data holds the details and serial numbers; the uploaded PDFs are files in erp-data/warranty/<id>/
  warranty_packs: `id INT AUTO_INCREMENT PRIMARY KEY, invoice_no VARCHAR(40), customer VARCHAR(120), data MEDIUMTEXT NOT NULL,
    created_by VARCHAR(120), created_at DATETIME NOT NULL, updated_by VARCHAR(120), updated_at DATETIME NOT NULL, KEY (invoice_no)`,
  // Installation: sites a founder deleted (the app leaves them out)
  install_removed: `site_id VARCHAR(40) PRIMARY KEY, customer VARCHAR(120), status VARCHAR(60), removed_by VARCHAR(120), removed_at DATETIME NOT NULL`,
  sales_receipts: `receipt_no VARCHAR(60) PRIMARY KEY, sheet_row INT, received DATETIME NULL, at DATETIME NULL, customer VARCHAR(160), mobile VARCHAR(20), address TEXT, amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    towards VARCHAR(80), visit_no VARCHAR(60), remarks TEXT, received_by VARCHAR(120), receiver_mobile VARCHAR(20), receiver_role VARCHAR(40), KEY (at), KEY (received_by)`,
  // Accounts: parties, quotations and tax invoices (acc_docs), payments in and out, and the number series of each financial year
  acc_parties: `id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(12) NOT NULL DEFAULT 'Customer', name VARCHAR(160) NOT NULL, gstin VARCHAR(15), mobile VARCHAR(10), email VARCHAR(120),
    address VARCHAR(300), place VARCHAR(80), pincode VARCHAR(6), state CHAR(2) NOT NULL DEFAULT '10', opening DECIMAL(14,2) NOT NULL DEFAULT 0, notes VARCHAR(300),
    created_by VARCHAR(120), created_at DATETIME NOT NULL, updated_by VARCHAR(120), updated_at DATETIME NOT NULL, UNIQUE KEY (name), KEY (gstin)`,
  acc_docs: `id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(10) NOT NULL, number VARCHAR(30) NOT NULL, date DATE NOT NULL, party_id INT NOT NULL, party JSON NOT NULL,
    b2b TINYINT NOT NULL DEFAULT 0, pos CHAR(2) NOT NULL, inclusive TINYINT NOT NULL DEFAULT 0, items JSON NOT NULL, taxable DECIMAL(14,2) NOT NULL, cgst DECIMAL(14,2) NOT NULL,
    sgst DECIMAL(14,2) NOT NULL, igst DECIMAL(14,2) NOT NULL, round_off DECIMAL(8,2) NOT NULL DEFAULT 0, total DECIMAL(14,2) NOT NULL, status VARCHAR(12) NOT NULL,
    valid_till DATE NULL, po_no VARCHAR(40), po_date DATE NULL, due_date DATE NULL, from_quote INT NULL, converted_to VARCHAR(30), notes VARCHAR(500), terms TEXT,
    irn VARCHAR(64), ack_no VARCHAR(30), ack_date DATE NULL, ewb JSON NULL, ewb_no VARCHAR(12), ewb_date DATE NULL, ewb_valid DATE NULL, log JSON NULL,
    ref VARCHAR(60) NOT NULL, created_by VARCHAR(120), created_at DATETIME NOT NULL, updated_by VARCHAR(120), updated_at DATETIME NOT NULL,
    UNIQUE KEY (number), UNIQUE KEY (ref), KEY (kind, date), KEY (party_id)`,
  acc_payments: `id INT AUTO_INCREMENT PRIMARY KEY, dir VARCHAR(3) NOT NULL, number VARCHAR(30) NOT NULL, date DATE NOT NULL, party_id INT NOT NULL, amount DECIMAL(14,2) NOT NULL,
    mode VARCHAR(20) NOT NULL, bank VARCHAR(100), ref VARCHAR(60), doc_id INT NULL, notes TEXT, status VARCHAR(12) NOT NULL DEFAULT 'Done', form_ref VARCHAR(60) NOT NULL,
    created_by VARCHAR(120), created_at DATETIME NOT NULL, UNIQUE KEY (number), UNIQUE KEY (form_ref), KEY (party_id), KEY (doc_id), KEY (date)`,
  acc_counters: `k VARCHAR(40) PRIMARY KEY, n INT NOT NULL`,
  sales_rows: `sheet VARCHAR(80) NOT NULL, row_no INT NOT NULL, cells JSON NOT NULL, PRIMARY KEY (sheet, row_no)`,
  sales_outbox: `seq BIGINT AUTO_INCREMENT PRIMARY KEY, ops JSON NOT NULL, sent TINYINT NOT NULL DEFAULT 0, at DATETIME NOT NULL, KEY (sent, seq)`,
  // the login service (Team Directory): people, roles and PIN codes live here after its move; the sheet is kept as a copy
  // Bihar Solar Circle's office (partners, estimates log, tax invoices, app settings) once it runs here: its "sheet", and the copy back into the Google Sheet
  circle_rows: `sheet VARCHAR(80) NOT NULL, row_no INT NOT NULL, cells JSON NOT NULL, PRIMARY KEY (sheet, row_no)`,
  // B2B outreach: the vendors, who has them, and every call, message and result
  outreach_vendors: `id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(160) NOT NULL, contact VARCHAR(120) NOT NULL DEFAULT '', mobile VARCHAR(10) NOT NULL, email VARCHAR(120) NOT NULL DEFAULT '', district VARCHAR(60) NOT NULL DEFAULT '', installs INT NULL,
    joined TINYINT NOT NULL DEFAULT 0, source VARCHAR(40) NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'New', note VARCHAR(300) NOT NULL DEFAULT '', owner VARCHAR(10) NOT NULL DEFAULT '', owner_at BIGINT NOT NULL DEFAULT 0,
    next_on VARCHAR(10) NOT NULL DEFAULT '', last_at BIGINT NOT NULL DEFAULT 0, call_at BIGINT NOT NULL DEFAULT 0, result_at BIGINT NOT NULL DEFAULT 0, added_at BIGINT NOT NULL, UNIQUE KEY (mobile), KEY (owner), KEY (district)`,
  outreach_team: `mobile VARCHAR(10) PRIMARY KEY, name VARCHAR(120) NOT NULL, calls INT NOT NULL, wa INT NOT NULL, fresh INT NOT NULL, districts VARCHAR(600) NOT NULL DEFAULT '', active TINYINT NOT NULL DEFAULT 1, since VARCHAR(10) NOT NULL`,
  outreach_log: `id INT AUTO_INCREMENT PRIMARY KEY, ref VARCHAR(70) NOT NULL, vendor_id INT NOT NULL, mobile VARCHAR(10) NOT NULL, by_name VARCHAR(120) NOT NULL DEFAULT '', at_ms BIGINT NOT NULL, kind VARCHAR(8) NOT NULL, dir VARCHAR(10) NOT NULL DEFAULT '', dur INT NOT NULL DEFAULT 0,
    result VARCHAR(20) NOT NULL DEFAULT '', note VARCHAR(300) NOT NULL DEFAULT '', next_on VARCHAR(10) NOT NULL DEFAULT '', UNIQUE KEY (ref), KEY (mobile, at_ms), KEY (vendor_id, at_ms), KEY (at_ms)`,
  circle_directory: `id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20) NOT NULL, name VARCHAR(120) NOT NULL, phone VARCHAR(10) NOT NULL, location VARCHAR(120) NOT NULL DEFAULT '', area VARCHAR(200) NOT NULL DEFAULT '', vehicle_type VARCHAR(60) NOT NULL DEFAULT '', vehicle_no VARCHAR(30) NOT NULL DEFAULT '', by_name VARCHAR(120) NOT NULL DEFAULT '', at_ms BIGINT NOT NULL DEFAULT 0, KEY (kind)`,
  circle_outbox: `seq BIGINT AUTO_INCREMENT PRIMARY KEY, ops JSON NOT NULL, sent TINYINT NOT NULL DEFAULT 0, at DATETIME NOT NULL, KEY (sent, seq)`,
  auth_rows: `sheet VARCHAR(80) NOT NULL, row_no INT NOT NULL, cells JSON NOT NULL, PRIMARY KEY (sheet, row_no)`,
  auth_outbox: `seq BIGINT AUTO_INCREMENT PRIMARY KEY, ops JSON NOT NULL, sent TINYINT NOT NULL DEFAULT 0, at DATETIME NOT NULL, KEY (sent, seq)`,
  // Sales app: a readable copy of the visit log sheet (PAN and Aadhaar digits are never copied)
  sales_leads: `lead_id VARCHAR(60) PRIMARY KEY, sheet_row INT, created DATETIME NULL, customer VARCHAR(160), mobile VARCHAR(20), area VARCHAR(200), monthly_bill VARCHAR(40),
    source VARCHAR(80), referred_by VARCHAR(160), type VARCHAR(60), finance VARCHAR(60), notes TEXT, stage VARCHAR(40), lost_reason VARCHAR(200), executive VARCHAR(120), exec_mobile VARCHAR(20),
    next_action VARCHAR(200), next_action_at DATETIME NULL, visit_at DATETIME NULL, visit_no VARCHAR(60), updated DATETIME NULL, created_by VARCHAR(120), KEY (stage), KEY (executive), KEY (created)`,
  sales_visits: `visit_no VARCHAR(60) PRIMARY KEY, sheet_row INT, received DATETIME NULL, visit_date DATE NULL, executive VARCHAR(120), exec_mobile VARCHAR(20), customer VARCHAR(160), whatsapp VARCHAR(20),
    address TEXT, district VARCHAR(120), funding VARCHAR(60), system_type VARCHAR(60), system_name VARCHAR(200), kwp DECIMAL(8,2) NULL, list_price DECIMAL(12,2) NULL, discount DECIMAL(12,2) NULL, final_price DECIMAL(12,2) NULL,
    lead_status VARCHAR(40), next_followup DATE NULL, followup_note TEXT, calls INT NULL, last_call TEXT, has_quote TINYINT NOT NULL DEFAULT 0, has_report TINYINT NOT NULL DEFAULT 0, site_notes TEXT,
    KEY (visit_date), KEY (executive), KEY (lead_status)`,
  // quotations made on the web: what was filled in, so that the details can be changed and the PDF made again (the office list itself is in the visit log)
  sales_webquotes: `number VARCHAR(40) PRIMARY KEY, ref VARCHAR(40) NOT NULL, by_name VARCHAR(120) NOT NULL DEFAULT '', by_mobile VARCHAR(20) NOT NULL DEFAULT '', data MEDIUMTEXT NOT NULL, file_id VARCHAR(90) NOT NULL DEFAULT '', updated DATETIME NULL, UNIQUE KEY (ref)`,
  sales_followups: `id BIGINT AUTO_INCREMENT PRIMARY KEY, received DATETIME NULL, call_time VARCHAR(60), visit_no VARCHAR(60), executive VARCHAR(120), customer VARCHAR(160), result VARCHAR(120), note TEXT,
    next_followup DATE NULL, lead_status VARCHAR(40), KEY (visit_no), KEY (received)`,
};

// columns added after a table first went live: [table, column, definition]
const ADDED = [
  ['sales_visits', 'quote_url', 'VARCHAR(300) NULL'],
  ['sales_visits', 'report_url', 'VARCHAR(300) NULL'],
  ['sales_visits', 'quick', 'TINYINT NOT NULL DEFAULT 0'], // a quotation from the Price List, without a site visit
  ['sales_visits', 'franchise', 'TINYINT NOT NULL DEFAULT 0'], // the executive is a franchisee (reports to the founders)
  ['sales_leads', 'franchise', 'TINYINT NOT NULL DEFAULT 0'],
  ['app_devices', 'push_token', 'VARCHAR(500) NULL'], // where Firebase reaches this phone (push notifications)
  // the franchisee's rate of a line; not part of the 16 columns the app reads. It starts equal to the rate, in the working copy
  // and in the list partners see now, so nothing shows as changed until a founder types a different one.
  ['price_items', 'rate_fr', 'VARCHAR(20) NULL', async () => {
    await pool.query(`UPDATE ${T('price_items')} SET rate_fr = rate`);
    const [[p]] = await pool.query(`SELECT id, data FROM ${T('price_publish')} ORDER BY id DESC LIMIT 1`);
    if (!p) return;
    const d = JSON.parse(p.data);
    for (const it of d.items || []) if (it.rate_fr === undefined) it.rate_fr = String(it.rate == null ? '' : it.rate);
    await pool.query(`UPDATE ${T('price_publish')} SET data = ? WHERE id = ?`, [JSON.stringify(d), p.id]);
  }],
  ['acc_parties', 'app_hide', 'TINYINT NOT NULL DEFAULT 0'], // 1 = not offered in the app's B2B list, though it has a GSTIN
  ['acc_docs', 'app_key', 'VARCHAR(12) NULL, ADD UNIQUE KEY (app_key)'], // a quotation made in the app: which one, and what it looked like when last read
  ['acc_docs', 'app_sig', 'VARCHAR(40) NULL'],
  ['app_devices', 'shell', "VARCHAR(20) NOT NULL DEFAULT ''"], // 'solar' when the report came from a section of the one AVIP Solar app
];
async function migrate() {
  for (const [name, cols] of Object.entries(TABLES)) {
    await pool.query(`CREATE TABLE IF NOT EXISTS ${T(name)} (${cols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  for (const [table, col, def, once] of ADDED) {
    const [[has]] = await pool.query('SELECT COUNT(*) n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [PREFIX + table, col]);
    if (!has.n) { await pool.query(`ALTER TABLE ${T(table)} ADD COLUMN ${col} ${def}`); if (once) await once(); } // `once` runs only when the column is new
  }
}
async function dropAll() { // self-test only: refuses to touch the real tables
  if (!PREFIX) throw new Error('dropAll needs TABLE_PREFIX');
  for (const name of Object.keys(TABLES)) await pool.query(`DROP TABLE IF EXISTS ${T(name)}`);
}
async function all(name, order) { const [rows] = await pool.query(`SELECT * FROM ${T(name)}` + (order ? ' ORDER BY ' + order : '')); return rows; }

async function setting(k, v) {
  if (v === undefined) { const [[r]] = await pool.query(`SELECT v FROM ${T('settings')} WHERE k = ?`, [k]); return r ? r.v : null; }
  await pool.query(`INSERT INTO ${T('settings')} (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)`, [k, String(v)]);
  return v;
}

module.exports = { pool, T, migrate, dropAll, all, setting, TABLES };
