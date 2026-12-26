'use strict';
// Security regression tests for mobile/shims/crypto.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nodeCrypto = require('node:crypto');
const shim = require('../mobile/shims/crypto.js');

const SAMPLE_INPUTS = [
  '',
  'a',
  'abc',
  'x'.repeat(55),
  'x'.repeat(56),
  'x'.repeat(64),
  'x'.repeat(111),
  'x'.repeat(112),
  'x'.repeat(128),
  'x'.repeat(300),
  'Eclipse Mobile UTF-8 test — tiếng Việt / 日本語 / 한국어',
];

test('hashes match node:crypto reference vectors for strings and binary views', () => {
  for (const alg of ['sha1', 'sha256', 'sha512', 'md5']) {
    for (const input of SAMPLE_INPUTS) {
      for (const enc of ['hex', 'base64', 'base64url']) {
        assert.equal(
          shim.createHash(alg).update(input).digest(enc),
          nodeCrypto.createHash(alg).update(input, 'utf8').digest(enc),
          `${alg}/${enc}/len=${input.length}`,
        );
      }
    }

    // Buffer slice with non-zero byteOffset
    const backing = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
    const slice = backing.subarray(3, 12);
    assert.equal(
      shim.createHash(alg).update(slice).digest('hex'),
      nodeCrypto.createHash(alg).update(slice).digest('hex'),
      `${alg}/Buffer-subarray`,
    );

    // DataView, Uint16Array, and ArrayBuffer
    const u16 = new Uint16Array([0x0102, 0x0304, 0xabcd]);
    const dv = new DataView(u16.buffer, 1, 4);
    assert.equal(
      shim.createHash(alg).update(u16).digest('hex'),
      nodeCrypto.createHash(alg).update(new Uint8Array(u16.buffer, u16.byteOffset, u16.byteLength)).digest('hex'),
      `${alg}/Uint16Array`,
    );
    assert.equal(
      shim.createHash(alg).update(dv).digest('hex'),
      nodeCrypto.createHash(alg).update(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)).digest('hex'),
      `${alg}/DataView`,
    );
    assert.equal(
      shim.createHash(alg).update(backing.buffer.slice(backing.byteOffset, backing.byteOffset + backing.byteLength)).digest('hex'),
      nodeCrypto.createHash(alg).update(backing).digest('hex'),
      `${alg}/ArrayBuffer`,
    );
  }
  assert.equal(
    shim._sha1('eclipse-cache-key'),
    nodeCrypto.createHash('sha1').update('eclipse-cache-key', 'utf8').digest('hex'),
  );
});

test('HMAC matches node:crypto across empty, short, block-size, and long synthetic keys', () => {
  const keys = ['', 'short-synthetic-key', 'k'.repeat(64), 'k'.repeat(128), 'k'.repeat(200)];
  for (const alg of ['sha1', 'sha256', 'sha512', 'md5']) {
    for (const key of keys) {
      for (const input of ['', 'msg', 'x'.repeat(150), 'UTF-8 message ✓']) {
        assert.equal(
          shim.createHmac(alg, key).update(input, 'utf8').digest('hex'),
          nodeCrypto.createHmac(alg, key).update(input, 'utf8').digest('hex'),
          `${alg}/key=${key.length}/len=${input.length}`,
        );
        assert.equal(
          shim.createHmac(alg, key).update(input).digest('base64url'),
          nodeCrypto.createHmac(alg, key).update(input).digest('base64url'),
          `${alg}/b64url/key=${key.length}/len=${input.length}`,
        );
      }
    }
  }
});

test('update copies binary input so later mutation cannot change digest', () => {
  const buf = new Uint8Array([1, 2, 3, 4, 5]);
  const expected = nodeCrypto.createHash('sha256').update(buf).digest('hex');
  const h = shim.createHash('sha256').update(buf);
  buf.fill(0xff);
  assert.equal(h.digest('hex'), expected);
});

test('digest() without encoding returns Uint8Array with strict toString encodings', () => {
  const raw = shim.createHash('sha256').update('eclipse').digest();
  assert.ok(raw instanceof Uint8Array);
  assert.equal(raw.byteLength, 32);
  const expected = nodeCrypto.createHash('sha256').update('eclipse');
  assert.equal(raw.toString('hex'), expected.copy().digest('hex'));
  assert.equal(raw.toString('base64'), expected.copy().digest('base64'));
  assert.equal(raw.toString('base64url'), expected.copy().digest('base64url'));
  assert.throws(() => raw.toString('utf8'), RangeError);
  assert.throws(() => raw.toString('latin1'), RangeError);
});

test('randomBytes uses globalThis.crypto.getRandomValues exclusively and never calls Math.random', () => {
  const origRandom = Math.random;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const origCrypto = globalThis.crypto;
  const calls = [];
  Math.random = () => {
    throw new Error('Math.random must never be called by randomBytes');
  };
  try {
    const wrapped = {
      getRandomValues(arr) {
        calls.push(arr.byteLength);
        return origCrypto.getRandomValues(arr);
      },
    };
    Object.defineProperty(globalThis, 'crypto', { value: wrapped, configurable: true, writable: true });

    const a = shim.randomBytes(32);
    const b = shim.randomBytes(32);
    assert.equal(a.byteLength, 32);
    assert.equal(b.byteLength, 32);
    assert.notEqual(a.toString('hex'), b.toString('hex'));
    assert.match(a.toString('hex'), /^[0-9a-f]{64}$/);
    assert.match(a.toString('base64url'), /^[A-Za-z0-9_-]{43}$/);

    // Chunked fill for requests above WebCrypto's 65536-byte per-call quota
    calls.length = 0;
    const big = shim.randomBytes(70000);
    assert.equal(big.byteLength, 70000);
    assert.deepEqual(calls, [65536, 4464]);

    const empty = shim.randomBytes(0);
    assert.equal(empty.byteLength, 0);
  } finally {
    Math.random = origRandom;
    if (origDesc) Object.defineProperty(globalThis, 'crypto', origDesc);
  }
});

test('randomBytes fails closed when CSPRNG is missing or size is invalid', () => {
  const origRandom = Math.random;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Math.random = () => {
    throw new Error('Math.random fallback is forbidden');
  };
  try {
    for (const badSize of [-1, NaN, Infinity, -Infinity, 1.5, '16', null, undefined, true, {}]) {
      assert.throws(() => shim.randomBytes(badSize), RangeError, `badSize=${String(badSize)}`);
    }

    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
    assert.throws(() => shim.randomBytes(16), /CSPRNG unavailable/);

    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true, writable: true });
    assert.throws(() => shim.randomBytes(16), /CSPRNG unavailable/);
  } finally {
    Math.random = origRandom;
    if (origDesc) Object.defineProperty(globalThis, 'crypto', origDesc);
  }
});

test('timingSafeEqual compares exact byte views and fails closed on invalid types or length mismatch', () => {
  const a = Buffer.from('0123456789abcdef', 'hex');
  const b = Buffer.from('0123456789abcdef', 'hex');
  const cFirst = Buffer.from('ff23456789abcdef', 'hex');
  const cLast = Buffer.from('0123456789abcdee', 'hex');
  assert.equal(shim.timingSafeEqual(a, b), true);
  assert.equal(shim.timingSafeEqual(a, cFirst), false);
  assert.equal(shim.timingSafeEqual(a, cLast), false);

  // Buffer subarray with non-zero byteOffset and Uint16Array raw-byte comparison
  const padded = Buffer.from('ffff0123456789abcdefeeee', 'hex');
  assert.equal(shim.timingSafeEqual(padded.subarray(2, 10), a), true);
  assert.equal(shim.timingSafeEqual(new Uint16Array([0x0100]), new Uint16Array([0x0000])), false);
  assert.equal(shim.timingSafeEqual(new DataView(a.buffer, a.byteOffset, a.byteLength), b), true);

  assert.throws(() => shim.timingSafeEqual(a, a.subarray(0, 7)), RangeError);

  // Regression: strings and arrays must never coerce non-digits to 0 and return true
  for (const [x, y] of [
    ['abc', 'xyz'],
    ['same', 'same'],
    [['a'], ['b']],
    [null, null],
    [undefined, undefined],
    [{ length: 1, 0: 0 }, { length: 1, 0: 0 }],
    [a, '01234567'],
  ]) {
    assert.throws(() => shim.timingSafeEqual(x, y), TypeError);
  }
});

test('createHash and createHmac fail closed on unsupported algorithms, prototype keys, encodings, invalid inputs, and reuse', () => {
  for (const alg of ['sha384', 'blake2b512', '', 'constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.throws(() => shim.createHash(alg), /is not available on mobile/, `hash alg=${alg}`);
    assert.throws(() => shim.createHmac(alg, 'k'), /is not available on mobile/, `hmac alg=${alg}`);
  }
  for (const badAlg of [null, undefined, 123, {}]) {
    assert.throws(() => shim.createHash(badAlg), TypeError);
    assert.throws(() => shim.createHmac(badAlg, 'k'), TypeError);
  }

  assert.throws(() => shim.createHash('sha256').update('abc', 'hex'), RangeError);
  assert.throws(() => shim.createHash('sha256').update('abc', 'base64'), RangeError);
  assert.throws(() => shim.createHash('sha256').update('abc', 'latin1'), RangeError);
  assert.throws(() => shim.createHash('sha256').update('abc').digest('utf8'), RangeError);
  assert.throws(() => shim.createHash('sha256').update('abc').digest('ascii'), RangeError);
  assert.throws(() => shim.createHash('sha256').update(null), TypeError);
  assert.throws(() => shim.createHash('sha256').update(undefined), TypeError);
  assert.throws(() => shim.createHash('sha256').update(42), TypeError);
  assert.throws(() => shim.createHmac('sha256', null), TypeError);
  assert.throws(() => shim.createHmac('sha256', undefined), TypeError);
  assert.throws(() => shim.createHmac('sha256', 'k').update('abc', 'hex'), RangeError);
  assert.throws(() => shim.createHmac('sha256', 'k').update('abc').digest('latin1'), RangeError);

  const h = shim.createHash('sha256').update('once');
  assert.equal(h.digest('hex'), nodeCrypto.createHash('sha256').update('once').digest('hex'));
  assert.throws(() => h.update('twice'), /Digest already called/);
  assert.throws(() => h.digest('hex'), /Digest already called/);

  const m = shim.createHmac('sha256', 'k').update('once');
  assert.equal(m.digest('hex'), nodeCrypto.createHmac('sha256', 'k').update('once').digest('hex'));
  assert.throws(() => m.update('twice'), /Digest already called/);
  assert.throws(() => m.digest('hex'), /Digest already called/);
});

test('mobile/shims/crypto.js contains no Math.random usage or hardcoded credentials', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'shims', 'crypto.js'), 'utf8');
  assert.doesNotMatch(src, /Math\.random/);
  assert.doesNotMatch(src, /(?:SECRET_KEY|API_KEY|CLIENT_SECRET|PASSWORD|PRIVATE_KEY|TOKEN)\s*[:=]/i);
  assert.doesNotMatch(src, /createHmac\(\s*['"][^'"]+['"]\s*,\s*['"]/);
  assert.match(src, /globalThis\.crypto/);
  assert.match(src, /getRandomValues/);
  assert.match(src, /Object\.create\(null\)/);
  assert.match(src, /ArrayBuffer\.isView/);
});
