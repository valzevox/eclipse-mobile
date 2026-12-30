const { gcm } = require('@noble/ciphers/aes');

// Sync `crypto.createHash('sha1')` (server.js keys lyrics files with it; WebCrypto is async-only).
function sha1Bytes(bytes) {
  const ml = bytes.length * 8;
  const withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  withPad.set(bytes);
  withPad[bytes.length] = 0x80;
  const dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 4, ml >>> 0);
  dv.setUint32(withPad.length - 8, Math.floor(ml / 2 ** 32));
  let [h0, h1, h2, h3, h4] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
  const w = new Uint32Array(80);
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  for (let off = 0; off < withPad.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = [h0, h1, h2, h3, h4];
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5A827999] : i < 40 ? [b ^ c ^ d, 0x6ED9EBA1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8F1BBCDC] : [b ^ c ^ d, 0xCA62C1D6];
      const t = (rol(a, 5) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = rol(b, 30) >>> 0; b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((h) => h.toString(16).padStart(8, '0')).join('');
}

// SHA-256 (Spotify login's PKCE challenge)
function sha256Bytes(bytes) {
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const ml = bytes.length * 8;
  const m = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  m.set(bytes); m[bytes.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(m.length - 4, ml >>> 0); dv.setUint32(m.length - 8, Math.floor(ml / 2 ** 32));
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < m.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  H.forEach((x, i) => ov.setUint32(i * 4, x));
  return out;
}

// MD5 (Last.fm signs its API calls with it; server.js's Last.fm block)
function md5Bytes(bytes) {
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const ml = bytes.length * 8;
  const m = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  m.set(bytes); m[bytes.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(m.length - 8, ml >>> 0, true); dv.setUint32(m.length - 4, Math.floor(ml / 2 ** 32), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  for (let off = 0; off < m.length; off += 64) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = d; d = c; c = b;
      b = (b + rol((a + f + K[i] + dv.getUint32(off + g * 4, true)) >>> 0, S[i])) >>> 0;
      a = t;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((x, i) => ov.setUint32(i * 4, x, true));
  return out;
}

// SHA-512 (Zing MP3 signs its lyrics request with HMAC-SHA512); 64-bit words as BigInt
function sha512Bytes(bytes) {
  const M = (1n << 64n) - 1n;
  const K = ['428a2f98d728ae22','7137449123ef65cd','b5c0fbcfec4d3b2f','e9b5dba58189dbbc','3956c25bf348b538','59f111f1b605d019','923f82a4af194f9b','ab1c5ed5da6d8118','d807aa98a3030242','12835b0145706fbe','243185be4ee4b28c','550c7dc3d5ffb4e2','72be5d74f27b896f','80deb1fe3b1696b1','9bdc06a725c71235','c19bf174cf692694','e49b69c19ef14ad2','efbe4786384f25e3','0fc19dc68b8cd5b5','240ca1cc77ac9c65','2de92c6f592b0275','4a7484aa6ea6e483','5cb0a9dcbd41fbd4','76f988da831153b5','983e5152ee66dfab','a831c66d2db43210','b00327c898fb213f','bf597fc7beef0ee4','c6e00bf33da88fc2','d5a79147930aa725','06ca6351e003826f','142929670a0e6e70','27b70a8546d22ffc','2e1b21385c26c926','4d2c6dfc5ac42aed','53380d139d95b3df','650a73548baf63de','766a0abb3c77b2a8','81c2c92e47edaee6','92722c851482353b','a2bfe8a14cf10364','a81a664bbc423001','c24b8b70d0f89791','c76c51a30654be30','d192e819d6ef5218','d69906245565a910','f40e35855771202a','106aa07032bbd1b8','19a4c116b8d2d0c8','1e376c085141ab53','2748774cdf8eeb99','34b0bcb5e19b48a8','391c0cb3c5c95a63','4ed8aa4ae3418acb','5b9cca4f7763e373','682e6ff3d6b2b8a3','748f82ee5defb2fc','78a5636f43172f60','84c87814a1f0ab72','8cc702081a6439ec','90befffa23631e28','a4506cebde82bde9','bef9a3f7b2c67915','c67178f2e372532b','ca273eceea26619c','d186b8c721c0c207','eada7dd6cde0eb1e','f57d4f7fee6ed178','06f067aa72176fba','0a637dc5a2c898a6','113f9804bef90dae','1b710b35131c471b','28db77f523047d84','32caab7b40c72493','3c9ebe0a15c9bebc','431d67c49c100d4c','4cc5d4becb3e42b6','597f299cfc657e2a','5fcb6fab3ad6faec','6c44198c4a475817'].map((h) => BigInt('0x' + h));
  const H = ['6a09e667f3bcc908','bb67ae8584caa73b','3c6ef372fe94f82b','a54ff53a5f1d36f1','510e527fade682d1','9b05688c2b3e6c1f','1f83d9abfb41bd6b','5be0cd19137e2179'].map((h) => BigInt('0x' + h));
  const ml = BigInt(bytes.length) * 8n;
  const m = new Uint8Array(((bytes.length + 17 + 127) >> 7) << 7);
  m.set(bytes); m[bytes.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setBigUint64(m.length - 8, ml & M);
  const ror = (x, n) => ((x >> BigInt(n)) | (x << BigInt(64 - n))) & M;
  const w = new Array(80);
  for (let off = 0; off < m.length; off += 128) {
    for (let i = 0; i < 16; i++) w[i] = dv.getBigUint64(off + i * 8);
    for (let i = 16; i < 80; i++) {
      const s0 = ror(w[i - 15], 1) ^ ror(w[i - 15], 8) ^ (w[i - 15] >> 7n);
      const s1 = ror(w[i - 2], 19) ^ ror(w[i - 2], 61) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & M;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 80; i++) {
      const t1 = (h + (ror(e, 14) ^ ror(e, 18) ^ ror(e, 41)) + ((e & f) ^ (~e & M & g)) + K[i] + w[i]) & M;
      const t2 = ((ror(a, 28) ^ ror(a, 34) ^ ror(a, 39)) + ((a & b) ^ (a & c) ^ (b & c))) & M;
      h = g; g = f; f = e; e = (d + t1) & M; d = c; c = b; b = a; a = (t1 + t2) & M;
    }
    [a, b, c, d, e, f, g, h].forEach((x, i) => { H[i] = (H[i] + x) & M; });
  }
  const out = new Uint8Array(64);
  const ov = new DataView(out.buffer);
  H.forEach((x, i) => ov.setBigUint64(i * 8, x));
  return out;
}

// Byte array with Node's toString encodings (hex / base64 / base64url).
const SUPPORTED_ENCODINGS = new Set(['hex', 'base64', 'base64url']);
function bytesOut(u8) {
  u8.toString = (enc) => {
    if (enc !== undefined && !SUPPORTED_ENCODINGS.has(enc)) {
      throw new RangeError(`Unsupported output encoding: ${String(enc)}`);
    }
    if (enc === 'hex') return [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
    let bin = ''; for (const b of u8) bin += String.fromCharCode(b);
    const b64 = btoa(bin);
    return enc === 'base64url' ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
  };
  return u8;
}

const toBytes = (d, enc) => {
  if (typeof d === 'string') {
    if (enc !== undefined && !/^utf-?8$/i.test(String(enc))) {
      throw new RangeError(`Unsupported input encoding: ${String(enc)}`);
    }
    return new TextEncoder().encode(d);
  }
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice();
  if (d instanceof ArrayBuffer) return new Uint8Array(d).slice();
  throw new TypeError('Data must be a string, ArrayBuffer, or ArrayBufferView');
};
const toByteView = (v, label) => {
  if (!ArrayBuffer.isView(v)) {
    throw new TypeError(`The "${label}" argument must be an instance of ArrayBufferView`);
  }
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
};
// NOTE: sha1 (cache keys / YouTube SAPISIDHASH) and md5 (Last.fm api_sig) are retained solely for
// legacy external protocol compatibility and non-security identifiers; do not use them for secrets.
const HASHES = Object.assign(Object.create(null), {
  sha1: { block: 64, fn: (b) => Uint8Array.from(sha1Bytes(b).match(/../g).map((x) => parseInt(x, 16))) },
  sha256: { block: 64, fn: sha256Bytes },
  sha512: { block: 128, fn: sha512Bytes },
  md5: { block: 64, fn: md5Bytes },
});
const hashOf = (alg) => {
  if (typeof alg !== 'string') throw new TypeError('Hash algorithm must be a string');
  const key = alg.toLowerCase();
  const h = Object.prototype.hasOwnProperty.call(HASHES, key) ? HASHES[key] : null;
  if (!h) throw new Error(`hash ${alg} is not available on mobile`);
  return h;
};
const joinParts = (parts) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
};

function createHash(alg) {
  const h = hashOf(alg);
  let parts = [];
  let finalized = false;
  return {
    update(d, enc) {
      if (finalized) throw new Error('Digest already called');
      parts.push(toBytes(d, enc));
      return this;
    },
    digest(enc) {
      if (finalized) throw new Error('Digest already called');
      if (enc !== undefined && !SUPPORTED_ENCODINGS.has(enc)) {
        throw new RangeError(`Unsupported output encoding: ${String(enc)}`);
      }
      finalized = true;
      const input = joinParts(parts);
      parts = [];
      try {
        const out = bytesOut(h.fn(input));
        return enc ? out.toString(enc) : out;
      } finally {
        input.fill(0);
      }
    },
  };
}

// HMAC over any of the hashes above (RFC 2104)
function createHmac(alg, key) {
  const h = hashOf(alg);
  let k = toBytes(key);
  if (k.length > h.block) {
    const hashed = h.fn(k);
    k.fill(0);
    k = hashed;
  }
  const ipad = new Uint8Array(h.block), opad = new Uint8Array(h.block);
  for (let i = 0; i < h.block; i++) { const b = k[i] || 0; ipad[i] = b ^ 0x36; opad[i] = b ^ 0x5c; }
  k.fill(0);
  let parts = [ipad];
  let finalized = false;
  return {
    update(d, enc) {
      if (finalized) throw new Error('Digest already called');
      parts.push(toBytes(d, enc));
      return this;
    },
    digest(enc) {
      if (finalized) throw new Error('Digest already called');
      if (enc !== undefined && !SUPPORTED_ENCODINGS.has(enc)) {
        throw new RangeError(`Unsupported output encoding: ${String(enc)}`);
      }
      finalized = true;
      const innerInput = joinParts(parts);
      parts = [];
      let inner;
      let outerInput;
      try {
        inner = h.fn(innerInput);
        outerInput = joinParts([opad, inner]);
        const out = bytesOut(h.fn(outerInput));
        return enc ? out.toString(enc) : out;
      } finally {
        innerInput.fill(0);
        if (inner) inner.fill(0);
        if (outerInput) outerInput.fill(0);
        ipad.fill(0);
        opad.fill(0);
      }
    },
  };
}

const MAX_RANDOM_BYTES_CHUNK = 65536;
function randomBytes(n) {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError('The "size" argument must be a non-negative integer');
  }
  const webCrypto = (typeof globalThis !== 'undefined' && globalThis.crypto)
    ? globalThis.crypto
    : (typeof crypto !== 'undefined' ? crypto : undefined);
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
    throw new Error('CSPRNG unavailable: crypto.getRandomValues is required');
  }
  const out = new Uint8Array(n);
  for (let off = 0; off < n; off += MAX_RANDOM_BYTES_CHUNK) {
    const end = Math.min(off + MAX_RANDOM_BYTES_CHUNK, n);
    webCrypto.getRandomValues(out.subarray(off, end));
  }
  return bytesOut(out);
}

function timingSafeEqual(a, b) {
  const av = toByteView(a, 'a');
  const bv = toByteView(b, 'b');
  if (av.byteLength !== bv.byteLength) throw new RangeError('Input buffers must have the same byte length');
  let diff = 0;
  for (let i = 0; i < av.byteLength; i++) diff |= av[i] ^ bv[i];
  return diff === 0;
}

// AES-256-GCM (the signed-in accounts, src/server/ytm-auth.js). The whole text comes out of final(): when reading,
// nothing is handed out before the tag was checked.
function gcmParts(alg, key, iv) {
  if (String(alg).toLowerCase() !== 'aes-256-gcm') throw new Error(`cipher ${alg} is not available on mobile`);
  const k = toBytes(key), n = toBytes(iv);
  if (k.length !== 32) throw new RangeError('Invalid key length');
  if (n.length !== 12) throw new RangeError('Invalid initialization vector');
  return gcm(k, n);
}
const cipherIn = (d, enc) => {
  if (enc !== 'hex' || typeof d !== 'string') return toBytes(d, enc);
  if (!/^(?:[0-9a-f]{2})*$/i.test(d)) throw new TypeError('Invalid hex string');
  return Uint8Array.from(d.match(/../g) || [], (x) => parseInt(x, 16));
};
const cipherOut = (u8, enc) => (!enc ? bytesOut(u8) : /^utf-?8$/i.test(enc) ? new TextDecoder().decode(u8) : bytesOut(u8).toString(enc));

function createCipheriv(alg, key, iv) {
  const aes = gcmParts(alg, key, iv);
  const parts = [];
  let tag = null;
  return {
    update(d, inEnc, outEnc) {
      if (tag) throw new Error('Unsupported state');
      parts.push(cipherIn(d, inEnc));
      return cipherOut(new Uint8Array(0), outEnc);
    },
    final(outEnc) {
      if (tag) throw new Error('Unsupported state');
      const all = aes.encrypt(joinParts(parts));
      tag = all.slice(-16);
      return cipherOut(all.slice(0, -16), outEnc);
    },
    getAuthTag() {
      if (!tag) throw new Error('Unsupported state');
      return bytesOut(tag.slice());
    },
  };
}

function createDecipheriv(alg, key, iv) {
  const aes = gcmParts(alg, key, iv);
  const parts = [];
  let tag = null;
  let done = false;
  return {
    setAuthTag(t) {
      tag = toBytes(t);
      if (tag.length !== 16) throw new TypeError('Invalid authentication tag length');
      return this;
    },
    update(d, inEnc, outEnc) {
      if (done) throw new Error('Unsupported state');
      parts.push(cipherIn(d, inEnc));
      return cipherOut(new Uint8Array(0), outEnc);
    },
    final(outEnc) {
      if (done || !tag) throw new Error('Unsupported state or unable to authenticate data');
      done = true;
      return cipherOut(aes.decrypt(joinParts([...parts, tag])), outEnc);
    },
  };
}

module.exports = { createHash, createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual, _sha1: (s) => createHash('sha1').update(s).digest('hex') };
