'use strict';
// S8a: the mobile crypto shim signs like Node (Zing MP3 needs HMAC-SHA512)
const test = require('node:test');
const assert = require('node:assert/strict');
const node = require('node:crypto');
const shim = require('../mobile/shims/crypto.js');

const inputs = ['', 'abc', 'x'.repeat(111), 'x'.repeat(112), 'x'.repeat(300), 'Sóng Gió 한국어 日本語'];

test('sha512, sha256, sha1, md5 hashes match Node', () => {
  for (const alg of ['sha512', 'sha256', 'sha1', 'md5']) {
    for (const s of inputs) assert.equal(shim.createHash(alg).update(s).digest('hex'), node.createHash(alg).update(s).digest('hex'), `${alg} ${s.length}`);
  }
});

test('HMAC matches Node for short and long keys', () => {
  for (const alg of ['sha512', 'sha256', 'sha1', 'md5']) {
    for (const key of ['2aa2d1c561e809b267f3638c4a307aab', 'k'.repeat(200), '']) {
      for (const s of inputs) {
        assert.equal(shim.createHmac(alg, key).update(Buffer.from(s, 'utf8')).digest('hex'), node.createHmac(alg, key).update(Buffer.from(s, 'utf8')).digest('hex'), `${alg} key${key.length} ${s.length}`);
      }
    }
  }
});

test('the Zing MP3 signature is computed the same way as on desktop', () => {
  const path = '/api/v2/lyric/get/lyric';
  const input = path + shim.createHash('sha256').update('ctime=1700000000id=ZWZB969Eversion=1.6.34').digest('hex');
  const want = node.createHmac('sha512', '2aa2d1c561e809b267f3638c4a307aab').update(path + node.createHash('sha256').update('ctime=1700000000id=ZWZB969Eversion=1.6.34').digest('hex')).digest('hex');
  assert.equal(shim.createHmac('sha512', '2aa2d1c561e809b267f3638c4a307aab').update(Buffer.from(input, 'utf8')).digest('hex'), want);
});

test('Zing cookies are read whether set-cookie is a list (Node) or one joined string (mobile)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
  const line = src.split('\n').find((l) => l.includes("const setCookies = Array.isArray(rawCookies)"));
  assert.ok(line);
  const read = (rawCookies) => new Function('rawCookies', `${line}; return setCookies.map((c) => c.split(';')[0]).join('; ');`)(rawCookies);
  assert.equal(read(['zmp3_rqid=abc; Path=/', 'zmp3_app_version.1=1634; Expires=Wed, 21 Oct 2027 07:28:00 GMT']), 'zmp3_rqid=abc; zmp3_app_version.1=1634');
  assert.equal(read('zmp3_rqid=abc; Path=/, zmp3_app_version.1=1634; Expires=Wed, 21 Oct 2027 07:28:00 GMT'), 'zmp3_rqid=abc; zmp3_app_version.1=1634');
});

test('Zing lyrics: text chunks from the mobile https shim are turned into Buffers before Buffer.concat', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');
  assert.match(src, /lRes\.on\('data', c => chunks\.push\(typeof c === 'string' \? Buffer\.from\(c, 'utf8'\) : c\)\);/);
});
