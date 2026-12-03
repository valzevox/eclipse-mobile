const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { parseForLyrics, norm } = require('../lyrics-match');

const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

function extractFn(name, src) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`Function ${name} not found in server.js`);
  const start = m.index;
  let i = src.indexOf('{', start);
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
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

const lyricsQueryPairsSrc = extractFn('lyricsQueryPairs', serverSrc);
const tryPairsSrc = extractFn('tryPairs', serverSrc);
const handleLyricsSrc = extractFn('handleLyrics', serverSrc);

function loadLyricsFns(mocks = {}) {
  const calls = [];
  const ctx = {
    require: (id) => (id === './lyrics-match' ? require('../lyrics-match') : require(id)),
    parseForLyrics,
    sanitizeForLyrics: (t, a) => ({ cleanTitle: String(t || '').trim(), cleanArtist: String(a || '').trim() }),
    norm,
    lyricsCache: new Map(),
    LYRICS_CACHE_TTL: 60000,
    getCachedLyrics: () => null,
    getCustomLyricsPath: () => null,
    legacyCustomLyricsPath: () => null,
    getFetchedLyricsPath: () => null,
    saveFetchedLyrics: () => {},
    fs: { existsSync: () => false },
    saveLyricsToCache: () => {},
    trimCache: () => {},
    sendJson: (res, code, data) => {
      res.statusCode = code;
      res.body = data;
    },
    fetchLyricsDirect: async (t, a, d) => {
      calls.push(['lrclib', t, a, d]);
      return mocks.lrclib ? mocks.lrclib(t, a, d) : null;
    },
    fetchSyncLrcLyrics: async (t, a, d) => {
      calls.push(['synclrc', t, a, d]);
      return mocks.synclrc ? mocks.synclrc(t, a, d) : null;
    },
    fetchMusixmatchLyrics: async (t, a, d) => {
      calls.push(['musixmatch', t, a, d]);
      return mocks.musixmatch ? mocks.musixmatch(t, a, d) : null;
    },
    fetchNeteaseLyrics: async (t, a, d) => {
      calls.push(['netease', t, a, d]);
      return mocks.netease ? mocks.netease(t, a, d) : null;
    },
    fetchKugouLyrics: async (t, a, d) => {
      calls.push(['kugou', t, a, d]);
      return mocks.kugou ? mocks.kugou(t, a, d) : null;
    },
    fetchZingMp3Lyrics: async (t, a) => {
      calls.push(['zingmp3', t, a]);
      return mocks.zingmp3 ? mocks.zingmp3(t, a) : null;
    },
    fetchNhacCuaTuiLyrics: async (t, a) => {
      calls.push(['nhaccuatui', t, a]);
      return mocks.nhaccuatui ? mocks.nhaccuatui(t, a) : null;
    },
    fetchGeniusLyrics: async (t, a) => {
      calls.push(['genius', t, a]);
      return mocks.genius ? mocks.genius(t, a) : null;
    },
    console: { log: () => {}, warn: () => {}, error: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(`${lyricsQueryPairsSrc}\n${tryPairsSrc}\n${handleLyricsSrc}`, ctx);
  return { ...ctx, calls };
}

test('a: lyricsQueryPairs puts parsed Vietnamese song title & artists first', () => {
  const { lyricsQueryPairs } = loadLyricsFns();
  const pairs = lyricsQueryPairs(
    'LAVIEM - Quang Hùng MasterD, Pháp Kiều, HURRYKNG, WEAN | Anh Trai "Say Hi" Performance',
    'Vie Channel - MUSIC'
  );
  assert.ok(pairs.length >= 1 && pairs.length <= 4);
  assert.strictEqual(pairs[0][0], 'LAVIEM');
  assert.strictEqual(pairs[0][1], 'Quang Hùng MasterD, Pháp Kiều, HURRYKNG, WEAN');
});

test('b: tryPairs stops at first synced [mm:ss] result, otherwise returns first plain text', async () => {
  const { tryPairs } = loadLyricsFns();
  const seen1 = [];
  const res1 = await tryPairs(async (t, a) => {
    seen1.push([t, a]);
    if (t === 'A') return 'plain text only';
    if (t === 'B') return '[00:12.34] synced line';
    return '[00:99.00] should not reach';
  }, [
    ['A', 'X'],
    ['B', 'Y'],
    ['C', 'Z'],
  ]);
  assert.strictEqual(res1, '[00:12.34] synced line');
  assert.deepStrictEqual(seen1, [['A', 'X'], ['B', 'Y']]);

  const seen2 = [];
  const res2 = await tryPairs(async (t, a) => {
    seen2.push([t, a]);
    if (t === 'A') return 'first plain';
    if (t === 'B') return 'second plain';
    return null;
  }, [
    ['A', 'X'],
    ['B', 'Y'],
  ]);
  assert.strictEqual(res2, 'first plain');
  assert.deepStrictEqual(seen2, [['A', 'X'], ['B', 'Y']]);
});

function makeRes() {
  const res = {
    statusCode: 0,
    body: null,
    writeHead(code) { this.statusCode = code; },
    end(str) { try { this.body = JSON.parse(str); } catch (_) { this.body = str; } },
  };
  return res;
}

test('c: handleLyrics with source=lrclib calls fetchLyricsDirect with original title/artist first and falls back to full chain', async () => {
  const { handleLyrics, calls } = loadLyricsFns({
    lrclib: () => null,
    synclrc: () => null,
    musixmatch: () => ({ syncedLyrics: '[00:10.00] Found on Musixmatch' }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'JACK - J97 | LIỄU THANH YÊN | Live performance show', 'J97', true, 0, 'lrclib');
  assert.strictEqual(calls[0][0], 'lrclib');
  assert.strictEqual(calls[0][1], 'JACK - J97 | LIỄU THANH YÊN | Live performance show');
  assert.strictEqual(calls[0][2], 'J97');
  assert.ok(calls.some(c => c[0] === 'musixmatch'), 'should reach Musixmatch when source=lrclib; calls=' + JSON.stringify(calls));
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.lyrics, '[00:10.00] Found on Musixmatch');
  assert.strictEqual(res.body.source, 'musixmatch');
});

test('d: handleLyrics tries parsed pairs on fallback sources when lrclib returns null', async () => {
  const { handleLyrics, calls } = loadLyricsFns({
    lrclib: () => null,
    synclrc: () => null,
    musixmatch: () => null,
    netease: () => null,
    kugou: () => null,
    zingmp3: (t) => (t === 'LAVIEM' ? { syncedLyrics: '[00:05.00] LAVIEM synced' } : null),
  });
  const res = makeRes();
  await handleLyrics(
    {},
    res,
    'LAVIEM - Quang Hùng MasterD, Pháp Kiều, HURRYKNG, WEAN | Anh Trai "Say Hi" Performance',
    'Vie Channel - MUSIC',
    true,
    0,
    'lrclib'
  );
  assert.ok(calls.some(c => c[0] === 'zingmp3' && c[1] === 'LAVIEM'));
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.lyrics, '[00:05.00] LAVIEM synced');
  assert.strictEqual(res.body.source, 'zingmp3');
});

test('e: fetchZingMp3Lyrics rejects wrong artist and picks strict match', async () => {
  const isStrictLyricMatchSrc = extractFn('isStrictLyricMatch', serverSrc);
  const fetchZingMp3LyricsSrc = extractFn('fetchZingMp3Lyrics', serverSrc);
  const songs1 = [
    { id: 'WRONG', name: 'Sóng Gió', artist: 'Other Artist' },
    { id: 'RIGHT', name: 'Sóng Gió', artist: 'JACK' },
  ];
  const songs2 = [
    { id: 'WRONG', name: 'Sóng Gió', artist: 'Other Artist' },
  ];
  let currentSongs = songs1;
  const requestedIds = [];
  const ctx = {
    parseForLyrics,
    norm,
    isStrictLyricMatch: (t, a, st, sa) => norm(st) === norm(t) && norm(sa) === norm(a),
    Buffer,
    StringDecoder: require('node:string_decoder').StringDecoder,
    crypto: require('node:crypto'),
    fetchZingCookies: async () => 'cookie=1',
    https: {
      get: (url, opts, cb) => {
        const { EventEmitter } = require('node:events');
        const req = new EventEmitter();
        req.destroy = () => {};
        const res = new EventEmitter();
        process.nextTick(() => {
          cb(res);
          if (url.includes('ac.mp3.zing.vn')) {
            res.emit('data', JSON.stringify({ data: [{ song: currentSongs }] }));
          } else {
            const m = /id=([^&]+)/.exec(url);
            if (m) requestedIds.push(m[1]);
            res.emit('data', Buffer.from(JSON.stringify({ err: 0, data: { sentences: [{ words: [{ startTime: 1000, data: 'Hello' }] }] } })));
          }
          res.emit('end');
        });
        return req;
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fetchZingMp3LyricsSrc, ctx);

  await ctx.fetchZingMp3Lyrics('Sóng Gió', 'JACK');
  assert.strictEqual(requestedIds[0], 'RIGHT');

  currentSongs = songs2;
  const r2 = await ctx.fetchZingMp3Lyrics('Sóng Gió', 'JACK');
  assert.strictEqual(r2, null);
});
