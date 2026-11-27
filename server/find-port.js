'use strict';
// One-time helper: listens on every free port from 3000 to 3400 for 40 seconds and answers with
// the port number, so the deploy can learn which port the web server forwards erp.avipsolar.in to.
const http = require('http');
for (let p = 3000; p <= 3400; p++) {
  const s = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ERPPORT=' + p); });
  s.on('error', () => {});
  s.listen(p, '127.0.0.1');
}
setTimeout(() => process.exit(0), 40000);
