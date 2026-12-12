// node test/apps.test.js : the one app's upload, update answer and download (no database needed)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
process.env.ERP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-apps-'));
const apps = require('../apps');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const apk = (fill) => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(150000, fill)]);
const sign = (buf, code, name, key = privateKey) => crypto.sign('sha256', Buffer.from(apps.message(code, name, apps.sha(buf))), key).toString('base64');
const refuses = (fn, re) => assert.throws(fn, re);

assert.strictEqual(apps.answer().versionCode, 0, 'nothing yet');
assert.strictEqual(apps.download(), null);

const a = apk(1);
refuses(() => apps.put(a, 105, '1.0.105', 'nonsense', publicKey), /Signature/);
refuses(() => apps.put(a, 105, '1.0.105', sign(a, 106, '1.0.106'), publicKey), /Signature/); // signed for another version
refuses(() => apps.put(a, 105, '1.0.105', sign(a, 105, '1.0.105')), /Signature/); // not the app's real key
refuses(() => apps.put(Buffer.alloc(200000, 7), 105, '1.0.105', sign(Buffer.alloc(200000, 7), 105, '1.0.105'), publicKey), /Not an app file/);
refuses(() => apps.put(a, 105, '../x', sign(a, 105, '../x'), publicKey), /Bad version name/);

apps.put(a, 105, '1.0.105', sign(a, 105, '1.0.105'), publicKey);
let now = apps.answer();
assert.strictEqual(now.versionCode, 105); assert.strictEqual(now.size, a.length); assert.strictEqual(now.sha256, apps.sha(a));
assert.ok(fs.readFileSync(apps.download().file).equals(a));
assert.strictEqual(apps.download().name, 'AVIP-Solar-1.0.105.apk');

// the same or an older version is refused (an old build cannot be sent again to push phones back)
refuses(() => apps.put(a, 105, '1.0.105', sign(a, 105, '1.0.105'), publicKey), /Not newer/);
refuses(() => apps.put(a, 104, '1.0.104', sign(a, 104, '1.0.104'), publicKey), /Not newer/);

const b = apk(2), c = apk(3);
apps.put(b, 106, '1.0.106', sign(b, 106, '1.0.106'), publicKey);
apps.put(c, 107, '1.0.107', sign(c, 107, '1.0.107'), publicKey);
now = apps.answer();
assert.strictEqual(now.versionName, '1.0.107');
assert.ok(fs.readFileSync(apps.download().file).equals(c));
const kept = fs.readdirSync(path.join(process.env.ERP_DATA_DIR, 'apps')).filter((f) => f.endsWith('.apk')).sort();
assert.deepStrictEqual(kept, ['avip-solar-106.apk', 'avip-solar-107.apk'], 'only the newest and the one before stay');

fs.rmSync(process.env.ERP_DATA_DIR, { recursive: true, force: true });
console.log('apps test: ok');
