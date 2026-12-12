// The one AVIP Solar app (com.avip.solar): its download link and its updates.
// The app's repository is private, so phones cannot fetch a release from GitHub as the older apps do.
// Its GitHub build sends every released APK here; this server keeps the newest one, gives it to anyone
// with the link (erp.avipsolar.in/app/avip-solar.apk) and tells the app which version is the newest.
// No password is involved: the build signs what it sends with the app's own signing key, and only a
// file with a valid signature and a higher version number is accepted.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');

const DIR = () => path.join(process.env.ERP_DATA_DIR || path.join(os.homedir(), 'erp-data'), 'apps');
const MAX = 80 * 1024 * 1024;
// public half of the app's signing key (app/release.keystore in AVIPSolarApp)
const KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAyxo4Ue9MI8loA1jjkYtk
WrWHqoCQhYKF2I/AtTCUvCzTXcgJZsUCYsXVdVx43+0mHCkfM3i+QfiLooWgoz6f
b/BxqqXsXm20gupVD3JJs+35dpMSg9UCJtUHwlDlx9tSwCcrBD+l1M5nRttzmgg6
zq9UsVwbAHup7BaQ/pdYxeTTumOKk4lEWlxxNGU4uGLA58IedJuExjKx3vKNw8LW
qaSbU9CIzkNfiaw4YZk5uoTOOs0AIqM0od9BPDwz1H/5dR+I7t8fri/wrxTNUlxb
/3ZW9izT4YTwSY+ysT0No6rAFeXnNRNrJMAbXbKGRFWGeTrds8ifhakhr4aE6Qxk
QwIDAQAB
-----END PUBLIC KEY-----`;

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
/** What the build signs: the app, its version and the file's fingerprint. */
const message = (code, name, digest) => `avip-solar|${code}|${name}|${digest}`;

function latest() {
  try {
    const o = JSON.parse(fs.readFileSync(path.join(DIR(), 'avip-solar.json'), 'utf8'));
    return o && o.versionCode > 0 && fs.existsSync(path.join(DIR(), o.file)) ? o : null;
  } catch (_) { return null; }
}

/** Takes a released APK from the build. Throws with a plain reason when it is not acceptable. */
function put(buf, versionCode, versionName, signature, key = KEY) {
  const code = Number(versionCode), name = String(versionName || '').trim();
  if (!Number.isInteger(code) || code < 1 || code > 2000000000) throw new Error('Bad version code');
  if (!/^[0-9A-Za-z.\-]{1,24}$/.test(name)) throw new Error('Bad version name');
  if (!Buffer.isBuffer(buf) || buf.length < 100000 || buf.length > MAX) throw new Error('Not an app file');
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('Not an app file');
  const digest = sha(buf);
  let ok = false;
  try { ok = crypto.verify('sha256', Buffer.from(message(code, name, digest)), key, Buffer.from(String(signature || ''), 'base64')); } catch (_) { ok = false; }
  if (!ok) throw new Error('Signature does not match');
  const now = latest();
  if (now && code <= now.versionCode) throw new Error('Not newer than version ' + now.versionName);
  fs.mkdirSync(DIR(), { recursive: true });
  const file = `avip-solar-${code}.apk`, tmp = path.join(DIR(), file + '.part');
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, path.join(DIR(), file));
  const info = { versionCode: code, versionName: name, size: buf.length, sha256: digest, file, at: new Date().toISOString() };
  fs.writeFileSync(path.join(DIR(), 'avip-solar.json.part'), JSON.stringify(info));
  fs.renameSync(path.join(DIR(), 'avip-solar.json.part'), path.join(DIR(), 'avip-solar.json'));
  // the one before stays (a phone may be half-way through downloading it); older ones go
  const keep = new Set([file, now && now.file]);
  for (const f of fs.readdirSync(DIR())) if (/^avip-solar-\d+\.apk$/.test(f) && !keep.has(f)) { try { fs.unlinkSync(path.join(DIR(), f)); } catch (_) {} }
  return info;
}

/** What the app asks on every start. */
function answer() {
  const o = latest();
  if (!o) return { ok: true, versionCode: 0 };
  return { ok: true, versionCode: o.versionCode, versionName: o.versionName, size: o.size, sha256: o.sha256, url: 'https://erp.avipsolar.in/app/avip-solar.apk' };
}

/** The newest APK on disk: { file, name, size } or null. */
function download() {
  const o = latest();
  return o ? { file: path.join(DIR(), o.file), name: `AVIP-Solar-${o.versionName}.apk`, size: o.size } : null;
}

module.exports = { put, latest, answer, download, message, sha, MAX };
