'use strict';
// AVIP Solar ERP server. Stage 0: proves the server, the database and the web address work.
const http = require('http');
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

// settings come from .env beside this file (written by the deploy; never in the repository)
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const PORT = Number(process.env.PORT) || 3210;
const VERSION = process.env.APP_VERSION || 'dev';
const started = Date.now();

const pool = mysql.createPool({
  host: '127.0.0.1', port: 3306,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  connectionLimit: 5, timezone: '+05:30', charset: 'utf8mb4',
});

async function health() {
  const out = { ok: true, version: VERSION, upMinutes: Math.round((Date.now() - started) / 60000), database: false };
  try { await pool.query('select 1'); out.database = true; } catch (_) { out.ok = false; }
  return out;
}

const page = (h) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>AVIP Solar ERP</title>
<style>body{font-family:system-ui,sans-serif;background:#f4f2f8;color:#1f1a2b;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border-radius:18px;padding:36px 40px;max-width:440px;box-shadow:0 6px 24px rgba(74,42,133,.12)}
h1{color:#4a2a85;margin:0 0 6px;font-size:26px}p{margin:8px 0;line-height:1.5}.ok{color:#1b7f4c;font-weight:600}.bad{color:#b3261e;font-weight:600}small{color:#6b6478}</style></head>
<body><main><h1>AVIP Solar ERP</h1><p>The server is being set up. The dashboard will open here.</p>
<p>Server: <span class="ok">running</span><br>Database: <span class="${h.database ? 'ok">connected' : 'bad">not connected'}</span></p>
<small>Version ${h.version}</small></main></body></html>`;

http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0];
  try {
    if (url === '/health') {
      const h = await health();
      res.writeHead(h.ok ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(h));
    }
    if (url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
      return res.end(page(await health()));
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end('Server error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`AVIP Solar ERP ${VERSION} listening on 127.0.0.1:${PORT}`));
