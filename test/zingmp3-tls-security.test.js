'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const SERVER_PATH = path.join(ROOT, 'src', 'server', 'server.js');
const serverSrc = fs.readFileSync(SERVER_PATH, 'utf8');
const { parseForLyrics, norm } = require('../src/shared/lyrics-match');

function extractFn(name, src) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  let i = src.indexOf('{', m.index);
  let depth = 0;
  let inStr = null;
  let escaped = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (escaped) { escaped = false; continue; }
    if (inStr) {
      if (ch === '\\') { escaped = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(m.index, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

// --- Minimal ephemeral ASN.1 DER X.509 v3 cert builder (no external openssl binary, no static fixtures) ---
function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const derTlv = (tag, body) => Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
const derSeq = (...parts) => derTlv(0x30, Buffer.concat(parts));
const derSet = (...parts) => derTlv(0x31, Buffer.concat(parts));
const derInt = (buf) => {
  const b = buf[0] & 0x80 ? Buffer.concat([Buffer.from([0x00]), buf]) : buf;
  return derTlv(0x02, b);
};
const derBitStr = (buf, unused = 0) => derTlv(0x03, Buffer.concat([Buffer.from([unused]), buf]));
const derOctet = (buf) => derTlv(0x04, buf);
const derBool = (v) => derTlv(0x01, Buffer.from([v ? 0xff : 0x00]));
const derOid = (bytes) => derTlv(0x06, Buffer.from(bytes));
const derUtf8 = (s) => derTlv(0x0c, Buffer.from(s, 'utf8'));
const derUtc = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  const yy = String(date.getUTCFullYear()).slice(-2);
  const s = `${yy}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return derTlv(0x17, Buffer.from(s, 'ascii'));
};
const derName = (cn) => derSeq(derSet(derSeq(derOid([0x55, 0x04, 0x03]), derUtf8(cn))));
const derExt = (oidBytes, critical, valueDer) =>
  critical ? derSeq(derOid(oidBytes), derBool(true), derOctet(valueDer)) : derSeq(derOid(oidBytes), derOctet(valueDer));
const toPem = (label, der) => {
  const b64 = der.toString('base64').match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
};

function makeCert({ cn, issuerCn, subjectKeyPair, issuerPrivateKey, isCa = false, dnsNames = [], ipv4s = [] }) {
  const algId = derSeq(derOid([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])); // ecdsa-with-SHA256
  const now = Date.now();
  const serial = crypto.randomBytes(8);
  const exts = [
    derExt([0x55, 0x1d, 0x13], true, isCa ? derSeq(derBool(true)) : derSeq()), // BasicConstraints
    derExt([0x55, 0x1d, 0x0f], true, isCa ? derBitStr(Buffer.from([0x06]), 1) : derBitStr(Buffer.from([0x80]), 7)), // KeyUsage
  ];
  if (!isCa && (dnsNames.length || ipv4s.length)) {
    const sanItems = [
      ...dnsNames.map((d) => derTlv(0x82, Buffer.from(d, 'ascii'))),
      ...ipv4s.map((ip) => derTlv(0x87, Buffer.from(ip.split('.').map(Number)))),
    ];
    exts.push(derExt([0x55, 0x1d, 0x11], false, derSeq(...sanItems))); // SubjectAltName
  }
  const tbs = derSeq(
    derTlv(0xa0, derInt(Buffer.from([0x02]))), // v3
    derInt(serial),
    algId,
    derName(issuerCn),
    derSeq(derUtc(new Date(now - 3600_000)), derUtc(new Date(now + 24 * 3600_000))),
    derName(cn),
    subjectKeyPair.publicKey.export({ type: 'spki', format: 'der' }),
    derTlv(0xa3, derSeq(...exts)),
  );
  const sig = crypto.sign('sha256', tbs, issuerPrivateKey);
  const certDer = derSeq(tbs, algId, derBitStr(sig, 0));
  return {
    cert: toPem('CERTIFICATE', certDer),
    key: subjectKeyPair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}

function createEphemeralPki() {
  const caPair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const ca = makeCert({ cn: 'Eclipse Test Root CA', issuerCn: 'Eclipse Test Root CA', subjectKeyPair: caPair, issuerPrivateKey: caPair.privateKey, isCa: true });

  const validPair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const validLeaf = makeCert({ cn: 'localhost', issuerCn: 'Eclipse Test Root CA', subjectKeyPair: validPair, issuerPrivateKey: caPair.privateKey, dnsNames: ['localhost'], ipv4s: ['127.0.0.1'] });

  const wrongHostPair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const wrongHostLeaf = makeCert({ cn: 'wrong.example.test', issuerCn: 'Eclipse Test Root CA', subjectKeyPair: wrongHostPair, issuerPrivateKey: caPair.privateKey, dnsNames: ['wrong.example.test'] });

  const selfSignedPair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const selfSignedLeaf = makeCert({ cn: 'localhost', issuerCn: 'Untrusted Self', subjectKeyPair: selfSignedPair, issuerPrivateKey: selfSignedPair.privateKey, dnsNames: ['localhost'], ipv4s: ['127.0.0.1'] });

  return { caCert: ca.cert, validLeaf, wrongHostLeaf, selfSignedLeaf };
}

function startHttpsServer(t, leaf, handler) {
  return new Promise((resolve, reject) => {
    const srv = https.createServer({ key: leaf.key, cert: leaf.cert }, handler);
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      t.after(() => new Promise((done) => srv.close(() => done())));
      resolve({ srv, port: srv.address().port });
    });
  });
}

function loadZingFns({ httpsImpl, fetchZingCookiesImpl } = {}) {
  const ctx = {
    zingCookieCache: '',
    zingCookieExpiry: 0,
    parseForLyrics,
    norm,
    isStrictLyricMatch: (t, a, st, sa) => norm(st) === norm(t) && norm(sa) === norm(a),
    Buffer,
    URL,
    Date,
    StringDecoder: require('node:string_decoder').StringDecoder,
    crypto,
    require: (id) => (id === 'zlib' ? zlib : require(id)),
    fetchZingCookies: fetchZingCookiesImpl || (async () => 'synthetic_session=TEST_MARKER_DO_NOT_LEAK_9f8e7d6c'),
    https: httpsImpl || https,
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('fetchZingCookies', serverSrc), ctx);
  if (fetchZingCookiesImpl) ctx.fetchZingCookies = fetchZingCookiesImpl;
  vm.runInContext(extractFn('fetchZingMp3Lyrics', serverSrc), ctx);
  return ctx;
}

function walkProdFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'build', 'dist', '.gradle', 'Pods', 'www', 'vendor', '.git'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkProdFiles(full, out);
    else if (/\.(js|mjs|cjs|ts|java|kt|swift|m|mm|xml|plist|gradle)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

// 1. Static audit across all production source directories
test('production source contains zero TLS verification bypasses', () => {
  const dirs = ['src', 'mobile', 'android', 'ios', 'tools'].map((d) => path.join(ROOT, d));
  const forbidden = [
    /rejectUnauthorized\s*:\s*(false|0)\b/,
    /NODE_TLS_REJECT_UNAUTHORIZED/,
    /checkServerIdentity\s*:\s*\(\s*[^)]*\)\s*=>\s*(undefined|null|void\s+0)\b/,
    /onReceivedSslError/,
    /ALLOW_ALL_HOSTNAME_VERIFIER/,
    /NSExceptionAllowsInsecureHTTPLoads/,
    /NSAllowsArbitraryLoads/,
  ];
  const hits = [];
  for (const d of dirs) {
    for (const file of walkProdFiles(d)) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const re of forbidden) {
          if (re.test(line)) {
            hits.push(`${path.relative(ROOT, file)}:${idx + 1}: ${line.trim()}`);
          }
        }
      });
    }
  }
  assert.deepEqual(hits, [], `Unexpected TLS bypass pattern(s):\n${hits.join('\n')}`);
});

// 2. Real TLS loopback: self-signed untrusted certificate rejects cleanly with no insecure retry
test('real TLS: self-signed untrusted cert rejects without insecure retry', async (t) => {
  const pki = createEphemeralPki();
  let serverHits = 0;
  const { port } = await startHttpsServer(t, pki.selfSignedLeaf, (_req, res) => {
    serverHits++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: { songs: [{ encodeId: 'ID1', title: 'Test Song', artistsNames: 'Test Artist', duration: 180 }] } }));
  });

  const tlsErrors = [];
  const callOpts = [];
  const testAgent = new https.Agent({ ca: pki.caCert, keepAlive: false });
  t.after(() => testAgent.destroy());

  const httpsProxy = {
    get: (url, opts, cb) => {
      const rewritten = String(url)
        .replace('https://zingmp3.vn', `https://127.0.0.1:${port}`)
        .replace('https://ac.mp3.zing.vn', `https://127.0.0.1:${port}`);
      callOpts.push({ url: String(url), opts: { ...opts } });
      const req = https.get(rewritten, { ...opts, agent: testAgent }, cb);
      req.on('error', (err) => tlsErrors.push(err.code || err.message));
      return req;
    },
  };

  const { fetchZingMp3Lyrics } = loadZingFns({ httpsImpl: httpsProxy });
  const result = await fetchZingMp3Lyrics('Test Song', 'Test Artist');

  assert.equal(result, null);
  assert.equal(serverHits, 0, 'Untrusted server must not receive any HTTP request after TLS failure');
  assert.ok(callOpts.length > 0);
  for (const c of callOpts) {
    assert.equal(Object.prototype.hasOwnProperty.call(c.opts, 'rejectUnauthorized'), false, `rejectUnauthorized must not be overridden for ${c.url}`);
  }
  assert.ok(tlsErrors.length > 0, 'Expected TLS verification errors');
  for (const code of tlsErrors) {
    assert.match(code, /SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT/);
  }
});

// 3. Real TLS loopback: CA-signed cert with hostname mismatch rejects cleanly with no insecure retry
test('real TLS: hostname mismatch rejects with ERR_TLS_CERT_ALTNAME_INVALID and no insecure retry', async (t) => {
  const pki = createEphemeralPki();
  let serverHits = 0;
  const { port } = await startHttpsServer(t, pki.wrongHostLeaf, (_req, res) => {
    serverHits++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{}');
  });

  const tlsErrors = [];
  const callOpts = [];
  const testAgent = new https.Agent({ ca: pki.caCert, keepAlive: false });
  t.after(() => testAgent.destroy());

  const httpsProxy = {
    get: (url, opts, cb) => {
      const rewritten = String(url)
        .replace('https://zingmp3.vn', `https://127.0.0.1:${port}`)
        .replace('https://ac.mp3.zing.vn', `https://127.0.0.1:${port}`);
      callOpts.push({ url: String(url), opts: { ...opts } });
      const req = https.get(rewritten, { ...opts, agent: testAgent }, cb);
      req.on('error', (err) => tlsErrors.push(err.code || err.message));
      return req;
    },
  };

  const { fetchZingMp3Lyrics } = loadZingFns({ httpsImpl: httpsProxy });
  const result = await fetchZingMp3Lyrics('Test Song', 'Test Artist');

  assert.equal(result, null);
  assert.equal(serverHits, 0, 'Mismatched-host server must not receive any HTTP request');
  for (const c of callOpts) {
    assert.equal(Object.prototype.hasOwnProperty.call(c.opts, 'rejectUnauthorized'), false);
  }
  assert.ok(tlsErrors.length > 0);
  for (const code of tlsErrors) {
    assert.equal(code, 'ERR_TLS_CERT_ALTNAME_INVALID');
  }
});

// 4. Real TLS loopback: valid CA-signed cert with matching SAN succeeds end-to-end (including gzip & word timings)
test('real TLS: valid CA-signed cert succeeds for ZingMP3 search and gzipped lyric fetch', async (t) => {
  const pki = createEphemeralPki();
  const seenCookieOnSearch = [];
  const seenCookieOnLyric = [];
  const { port } = await startHttpsServer(t, pki.validLeaf, (req, res) => {
    const u = new URL(req.url, 'https://127.0.0.1');
    if (u.pathname === '/api/v2/search/multi') {
      seenCookieOnSearch.push(req.headers.cookie || '');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        data: {
          songs: [{ encodeId: 'ZTEST01', title: 'Test Song', artistsNames: 'Test Artist', duration: 205 }],
        },
      }));
      return;
    }
    if (u.pathname === '/api/v2/lyric/get/lyric') {
      seenCookieOnLyric.push(req.headers.cookie || '');
      const payload = JSON.stringify({
        err: 0,
        data: {
          sentences: [{ words: [{ startTime: 1500, data: 'Hello' }, { startTime: 2250, data: 'World' }] }],
        },
      });
      res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
      res.end(zlib.gzipSync(Buffer.from(payload, 'utf8')));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const testAgent = new https.Agent({ ca: pki.caCert, keepAlive: false });
  t.after(() => testAgent.destroy());
  const callOpts = [];

  const httpsProxy = {
    get: (url, opts, cb) => {
      const rewritten = String(url).replace('https://zingmp3.vn', `https://127.0.0.1:${port}`);
      callOpts.push({ url: String(url), opts: { ...opts } });
      return https.get(rewritten, { ...opts, agent: testAgent }, cb);
    },
  };

  const marker = 'synthetic_session=TEST_MARKER_DO_NOT_LEAK_9f8e7d6c';
  const { fetchZingMp3Lyrics } = loadZingFns({
    httpsImpl: httpsProxy,
    fetchZingCookiesImpl: async () => marker,
  });
  const result = await fetchZingMp3Lyrics('Test Song', 'Test Artist');

  assert.deepEqual({ ...result }, {
    syncedLyrics: '[00:01.50] <00:01.50>Hello <00:02.25>World',
    plainLyrics: '',
    duration: 205,
  });
  assert.deepEqual(seenCookieOnSearch, [marker]);
  assert.deepEqual(seenCookieOnLyric, [marker]);
  for (const c of callOpts) {
    assert.equal(Object.prototype.hasOwnProperty.call(c.opts, 'rejectUnauthorized'), false);
  }
});

// 5. Redirect safety: redirects never forward provider Cookie headers to an unauthorized host
test('redirects cannot forward Cookie headers to another host and non-https lyric file URLs are rejected', async (t) => {
  const pki = createEphemeralPki();
  let unauthorizedHits = 0;
  const { port: evilPort } = await startHttpsServer(t, pki.validLeaf, (req, res) => {
    unauthorizedHits++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ cookieEcho: Boolean(req.headers.cookie) }));
  });

  const { port: cookiePort } = await startHttpsServer(t, pki.validLeaf, (req, res) => {
    res.writeHead(302, { location: `https://127.0.0.1:${evilPort}/collect` });
    res.end();
  });

  const testAgent = new https.Agent({ ca: pki.caCert, keepAlive: false });
  t.after(() => testAgent.destroy());

  const httpsProxy = {
    get: (url, opts, cb) => {
      const rewritten = String(url)
        .replace('https://zingmp3.vn', `https://127.0.0.1:${cookiePort}`)
        .replace('https://ac.mp3.zing.vn', `https://127.0.0.1:${cookiePort}`);
      return https.get(rewritten, { ...opts, agent: testAgent }, cb);
    },
  };

  const marker = 'synthetic_session=TEST_MARKER_DO_NOT_LEAK_9f8e7d6c';
  const { fetchZingCookies, fetchZingMp3Lyrics } = loadZingFns({
    httpsImpl: httpsProxy,
    fetchZingCookiesImpl: async () => marker,
  });

  const lyricRes = await fetchZingMp3Lyrics('Test Song', 'Test Artist');
  assert.equal(lyricRes, null);
  assert.equal(unauthorizedHits, 0, 'Redirect target must not receive any request or Cookie header');

  // fetchZingCookies itself must also ignore 3xx redirect responses
  const { fetchZingCookies: realFetchCookies } = loadZingFns({
    httpsImpl: {
      get: (_url, opts, cb) => https.get(`https://127.0.0.1:${cookiePort}/`, { ...opts, agent: testAgent }, cb),
    },
  });
  const redirectedCookie = await realFetchCookies();
  assert.equal(redirectedCookie, '');
  assert.equal(unauthorizedHits, 0);

  // Non-https data.file URL must be rejected without issuing a request
  const { EventEmitter } = require('node:events');
  let fileFetchAttempted = false;
  const { fetchZingMp3Lyrics: fetchWithHttpFile } = loadZingFns({
    fetchZingCookiesImpl: async () => '',
    httpsImpl: {
      get: (url, opts, cb) => {
        if (String(url).startsWith('http://')) {
          fileFetchAttempted = true;
          throw new Error('Insecure http:// lyric file URL must not be requested');
        }
        const req = new EventEmitter();
        req.destroy = () => {};
        const res = new EventEmitter();
        res.statusCode = 200;
        res.resume = () => {};
        process.nextTick(() => {
          cb(res);
          if (String(url).includes('/api/v2/search/multi')) {
            assert.equal(Object.prototype.hasOwnProperty.call(opts.headers || {}, 'Cookie'), false, 'Empty cookie must be omitted');
            res.emit('data', JSON.stringify({ data: { songs: [{ encodeId: 'F1', title: 'Test Song', artistsNames: 'Test Artist', duration: 120 }] } }));
          } else if (String(url).includes('/api/v2/lyric/get/lyric')) {
            assert.equal(Object.prototype.hasOwnProperty.call(opts.headers || {}, 'Cookie'), false, 'Empty cookie must be omitted');
            res.emit('data', JSON.stringify({ err: 0, data: { file: 'http://insecure.example.test/lyric.lrc' } }));
          }
          res.emit('end');
        });
        return req;
      },
    },
  });
  assert.equal(await fetchWithHttpFile('Test Song', 'Test Artist'), null);
  assert.equal(fileFetchAttempted, false);
});

// 6. No Cookie / Authorization leaks in console output or error paths; fallback & data.file parsing remain intact
test('no Cookie or Authorization values leak on TLS failure, and fallback/file parsing remain intact', async (t) => {
  const marker = 'SYNTHETIC_COOKIE_TOKEN_42c0ffee';
  const authMarker = 'SYNTHETIC_AUTH_TOKEN_badc0de';
  const logged = [];
  const origError = console.error;
  const origWarn = console.warn;
  const origLog = console.log;
  console.error = (...a) => logged.push(a.join(' '));
  console.warn = (...a) => logged.push(a.join(' '));
  console.log = (...a) => logged.push(a.join(' '));
  t.after(() => { console.error = origError; console.warn = origWarn; console.log = origLog; });

  const { EventEmitter } = require('node:events');
  const seenUrls = [];
  const { fetchZingMp3Lyrics: fetchOnTlsFail } = loadZingFns({
    fetchZingCookiesImpl: async () => `session=${marker}; auth=${authMarker}`,
    httpsImpl: {
      get: (url, opts) => {
        seenUrls.push({ url: String(url), rejectUnauthorized: opts.rejectUnauthorized });
        const req = new EventEmitter();
        req.destroy = () => {};
        process.nextTick(() => {
          const err = new Error(`TLS verification failed while carrying ${marker} ${authMarker}`);
          err.code = 'ERR_TLS_CERT_ALTNAME_INVALID';
          req.emit('error', err);
        });
        return req;
      },
    },
  });

  const failed = await fetchOnTlsFail('Test Song', 'Test Artist');
  assert.equal(failed, null);
  assert.equal(logged.length, 0, 'TLS failure path must not log raw errors or Cookie/Authorization values');
  for (const s of seenUrls) {
    assert.equal(s.rejectUnauthorized, undefined);
  }
  assert.equal(seenUrls.some((s) => s.url.includes('ac.mp3.zing.vn')), true, 'Fallback path still runs under standard TLS verification');
  assert.equal(seenUrls.filter((s) => s.url.includes('zingmp3.vn/api/v2/search/multi')).length, 2, 'Primary search must not retry insecurely per candidate');

  // Verify data.file synced LRC fallback, string chunks, and strict artist filtering still work
  const { fetchZingMp3Lyrics: fetchFileLyrics } = loadZingFns({
    fetchZingCookiesImpl: async () => '',
    httpsImpl: {
      get: (url, opts, cb) => {
        assert.equal(Object.prototype.hasOwnProperty.call(opts || {}, 'rejectUnauthorized'), false);
        const req = new EventEmitter();
        req.destroy = () => {};
        const res = new EventEmitter();
        res.statusCode = 200;
        res.resume = () => {};
        process.nextTick(() => {
          cb(res);
          const u = String(url);
          if (u.includes('/api/v2/search/multi')) {
            res.emit('data', JSON.stringify({ data: { songs: [{ encodeId: 'WRONG', title: 'Test Song', artistsNames: 'Other', duration: 100 }] } }));
          } else if (u.includes('ac.mp3.zing.vn')) {
            res.emit('data', JSON.stringify({ data: [{ song: [{ id: 'OK1', name: 'Test Song', artist: 'Test Artist', duration: 199 }] }] }));
          } else if (u.includes('/api/v2/lyric/get/lyric')) {
            // Mobile shim emits UTF-8 text strings instead of Buffers
            res.emit('data', JSON.stringify({ err: 0, data: { file: 'https://cdn.zingmp3.test/song.lrc' } }));
          } else if (u === 'https://cdn.zingmp3.test/song.lrc') {
            res.emit('data', '[00:05.00] Line one\n[00:10.00] Line two');
          }
          res.emit('end');
        });
        return req;
      },
    },
  });

  const parsed = await fetchFileLyrics('Test Song', 'Test Artist');
  assert.deepEqual({ ...parsed }, {
    syncedLyrics: '[00:05.00] Line one\n[00:10.00] Line two',
    plainLyrics: '',
    duration: 199,
  });
});
