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
const lyricsFitTrackSrc = extractFn('lyricsFitTrack', serverSrc);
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
    getCustomLyricsPath: () => (mocks.customPath || null),
    legacyCustomLyricsPath: () => null,
    getFetchedLyricsPath: () => (mocks.fetchedPath || null),
    legacyFetchedLyricsPath: () => null,
    saveFetchedLyrics: () => {},
    fs: mocks.fs || { existsSync: () => false },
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
  vm.runInContext(`${lyricsQueryPairsSrc}\n${lyricsFitTrackSrc}\n${tryPairsSrc}\n${handleLyricsSrc}`, ctx);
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

test('LY-2a: trackDur 350, lrclib synced last 248.8 dur 252 -> downgraded to plain, fit=downgraded', async () => {
  const { handleLyrics } = loadLyricsFns({
    lrclib: () => ({ syncedLyrics: '[00:10.00] Line 1\n[04:08.80] Last line', plainLyrics: '', duration: 252 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Sóng Gió', 'ICM x JACK', true, 350, 'lrclib');
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.fit, 'downgraded');
  assert.ok(!res.body.lyrics.includes('[0'));
});

test('LY-2b: trackDur 164, synced last 261.5, srcDur 0 -> rejected', () => {
  const { lyricsFitTrack } = loadLyricsFns();
  assert.strictEqual(lyricsFitTrack('[04:21.50] End', 164, 0), false);
});

test('LY-2c: trackDur 240, lrclib mismatched (srcDur 262), Zing fits (srcDur 241, last 228) -> picks Zing, fit=ok', async () => {
  const { handleLyrics } = loadLyricsFns({
    lrclib: () => ({ syncedLyrics: '[04:22.00] Too long', plainLyrics: '', duration: 262 }),
    zingmp3: () => ({ syncedLyrics: '[03:48.00] Fits', plainLyrics: '', duration: 241 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'LAVIEM', 'Quang Hùng MasterD', true, 240, 'lrclib');
  assert.strictEqual(res.body.source, 'zingmp3');
  assert.strictEqual(res.body.fit, 'ok');
});

test('LY-2d: trackDur 207, last 196.8, srcDur 208 -> fits', () => {
  const { lyricsFitTrack } = loadLyricsFns();
  assert.strictEqual(lyricsFitTrack('[03:16.80] End', 207, 208), true);
});

test('LY-2e: trackDur 0 -> keeps synced, fit=no-duration', async () => {
  const { handleLyrics } = loadLyricsFns({
    lrclib: () => ({ syncedLyrics: '[04:08.80] Line', plainLyrics: '', duration: 252 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Sóng Gió', 'ICM x JACK', true, 0, 'lrclib');
  assert.strictEqual(res.body.fit, 'no-duration');
  assert.ok(res.body.lyrics.includes('[04:08.80]'));
});

test('LY-2f: lyricsFitTrack rules', () => {
  const { lyricsFitTrack } = loadLyricsFns();
  assert.strictEqual(lyricsFitTrack('[05:00.00] X', 0, 200), true);
  assert.strictEqual(lyricsFitTrack('[03:00.00] X', 200, 209), false); // |209-200| > 8
  assert.strictEqual(lyricsFitTrack('[03:26.00] X', 200, 200), false); // 206 > 200+5
  assert.strictEqual(lyricsFitTrack('[02:00.00] X', 200, 0), false);   // srcDur=0 & 120 < 200-45
  assert.strictEqual(lyricsFitTrack('[03:00.00] X', 200, 0), true);    // srcDur=0 & 180 >= 155
});

function makeMockFs(initial = {}) {
  const files = { ...initial };
  return {
    files,
    existsSync: (p) => Object.prototype.hasOwnProperty.call(files, p),
    promises: {
      readFile: async (p) => {
        if (!Object.prototype.hasOwnProperty.call(files, p)) throw new Error('ENOENT');
        return files[p];
      },
      writeFile: async (p, data) => { files[p] = data; },
      unlink: async (p) => { delete files[p]; },
    },
  };
}

test('LY-3a: old cache without meta (262.6s) for trackDur=240 is deleted and refetched online', async () => {
  const mfs = makeMockFs({ '/cache/a.lrc': '[04:22.60] Old bad line' });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/a.lrc',
    lrclib: () => ({ syncedLyrics: '[03:50.00] Good online', plainLyrics: '', duration: 240 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'LAVIEM', 'Quang Hùng MasterD', true, 240, 'lrclib');
  assert.strictEqual(res.body.source, 'lrclib');
  assert.strictEqual(res.body.fit, 'ok');
  assert.ok(mfs.files['/cache/a.lrc'].includes('Good online'));
  assert.ok(mfs.files['/cache/a.lrc.meta.json']);
});

test('LY-3b: old cache (196.8s) for trackDur=207 is kept, source=cache, fit=ok', async () => {
  const mfs = makeMockFs({ '/cache/b.lrc': '[03:16.80] Good cached' });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/b.lrc',
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Mất Kết Nối', 'Dương Domic', true, 207, 'lrclib');
  assert.strictEqual(res.body.source, 'cache');
  assert.strictEqual(res.body.fit, 'ok');
});

test('LY-3c: custom lyrics with mismatched length are NOT deleted and still returned with isCustom=true', async () => {
  const mfs = makeMockFs({ '/custom/c.lrc': '[06:00.00] Custom' });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    customPath: '/custom/c.lrc',
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 120, 'lrclib');
  assert.strictEqual(res.body.isCustom, true);
  assert.strictEqual(res.body.source, 'custom');
  assert.ok(mfs.files['/custom/c.lrc']);
});

test('LY-3d: saving new synced lyrics writes .meta.json with v=2, source, trackDur', async () => {
  const mfs = makeMockFs();
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/d.lrc',
    lrclib: () => ({ syncedLyrics: '[03:00.00] New', plainLyrics: '', duration: 185 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 185, 'lrclib');
  const meta = JSON.parse(mfs.files['/cache/d.lrc.meta.json']);
  assert.strictEqual(meta.v, 2);
  assert.strictEqual(meta.source, 'lrclib');
  assert.strictEqual(meta.trackDur, 185);
});

test('LY-3e: duration=0 keeps cache and returns fit=no-duration', async () => {
  const mfs = makeMockFs({ '/cache/e.lrc': '[04:22.60] Cached' });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/e.lrc',
  });
  const res = makeRes();
  await handleLyrics({}, res, 'LAVIEM', 'Quang Hùng MasterD', true, 0, 'lrclib');
  assert.strictEqual(res.body.source, 'cache');
  assert.strictEqual(res.body.fit, 'no-duration');
});

test('LY-3b: saves srcDur=252 to .meta.json and lyricsCache, second read uses cache without refetching', async () => {
  const mfs = makeMockFs();
  const fn = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/f.lrc',
    lrclib: () => ({ syncedLyrics: '[03:20.00] Long outro', plainLyrics: '', duration: 252 }),
  });
  const res1 = makeRes();
  await fn.handleLyrics({}, res1, 'Outro Song', 'Artist', true, 250, 'lrclib');
  assert.strictEqual(res1.body.source, 'lrclib');
  assert.strictEqual(res1.body.fit, 'ok');
  const meta = JSON.parse(mfs.files['/cache/f.lrc.meta.json']);
  assert.strictEqual(meta.srcDur, 252);
  const memEntry = [...fn.lyricsCache.values()][0];
  assert.strictEqual(memEntry.srcDur, 252);

  // Simulate restart (clear in-memory lyricsCache, keep disk cache + meta)
  fn.lyricsCache.clear();
  fn.calls.length = 0;
  const res2 = makeRes();
  await fn.handleLyrics({}, res2, 'Outro Song', 'Artist', true, 250, 'lrclib');
  assert.strictEqual(res2.body.source, 'cache');
  assert.strictEqual(res2.body.fit, 'ok');
  assert.strictEqual(fn.calls.length, 0);
  assert.ok(mfs.files['/cache/f.lrc']);
});
