const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { parseForLyrics, norm } = require('../src/shared/lyrics-match');

const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');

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
const idPathsSrc = ['safeVideoId', 'customLyricsPathById', 'fetchedLyricsPathById'].map((n) => extractFn(n, serverSrc)).join('\n');

function loadLyricsFns(mocks = {}) {
  const calls = [];
  const ctx = {
    require: (id) => (id === '../shared/lyrics-match' ? require('../src/shared/lyrics-match') : require(id)),
    parseForLyrics,
    sanitizeForLyrics: (t, a) => ({ cleanTitle: String(t || '').trim(), cleanArtist: String(a || '').trim() }),
    norm,
    lyricsCache: new Map(),
    LYRICS_CACHE_TTL: 60000,
    setTimeout, clearTimeout, path: require('path').posix, CUSTOM_LYRICS_DIR: '/custom', LYRICS_DIR: '/cache',
    LYRICS_CACHE_VERSION: 3,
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
  vm.runInContext(`${idPathsSrc}\n${lyricsQueryPairsSrc}\n${lyricsFitTrackSrc}\n${tryPairsSrc}\n${handleLyricsSrc}`, ctx);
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
    netease: () => ({ syncedLyrics: '[00:10.00] Found on NetEase' }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'JACK - J97 | LIỄU THANH YÊN | Live performance show', 'J97', true, 0, 'lrclib');
  assert.strictEqual(calls[0][0], 'lrclib');
  assert.strictEqual(calls[0][1], 'JACK - J97 | LIỄU THANH YÊN | Live performance show');
  assert.strictEqual(calls[0][2], 'J97');
  assert.ok(calls.some(c => c[0] === 'netease'), 'should reach NetEase when source=lrclib; calls=' + JSON.stringify(calls));
  assert.ok(!calls.some(c => c[0] === 'musixmatch'), 'Musixmatch is no longer asked');
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.lyrics, '[00:10.00] Found on NetEase');
  assert.strictEqual(res.body.source, 'netease');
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
  const mfs = makeMockFs({ '/cache/b.lrc': '[03:16.80] Good cached', '/cache/b.lrc.meta.json': JSON.stringify({ v: 3, source: 'lrclib' }) });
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

test('LY-3d: saving new synced lyrics writes .meta.json with v=3, source, trackDur', async () => {
  const mfs = makeMockFs();
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/d.lrc',
    lrclib: () => ({ syncedLyrics: '[03:00.00] New', plainLyrics: '', duration: 185 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 185, 'lrclib');
  const meta = JSON.parse(mfs.files['/cache/d.lrc.meta.json']);
  assert.strictEqual(meta.v, 3);
  assert.strictEqual(meta.source, 'lrclib');
  assert.strictEqual(meta.trackDur, 185);
});

test('LY-3e: duration=0 keeps cache and returns fit=no-duration', async () => {
  const mfs = makeMockFs({ '/cache/e.lrc': '[04:22.60] Cached', '/cache/e.lrc.meta.json': JSON.stringify({ v: 3, source: 'lrclib' }) });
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

test('S4b: an empty custom lyrics file is skipped and lyrics come from the network', async () => {
  const mfs = makeMockFs({ '/custom/empty.lrc': '  \n' });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    customPath: '/custom/empty.lrc',
    lrclib: () => ({ syncedLyrics: '[00:10.00] From the network', plainLyrics: '', duration: 120 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 120, 'lrclib');
  assert.strictEqual(res.body.isCustom, false);
  assert.match(res.body.lyrics, /From the network/);
});

test('S4b: saving empty lyrics deletes the custom file instead of writing an empty one', async () => {
  const { EventEmitter } = require('node:events');
  const src = extractFn('handleSaveCustomLyrics', serverSrc);
  const files = { '/custom/s.lrc': '[00:10.00] Old' };
  const ctx = {
    fs: { promises: {
      writeFile: async (p, t) => { files[p] = t; },
      unlink: async (p) => { if (!(p in files)) throw new Error('ENOENT'); delete files[p]; },
    } },
    getCustomLyricsPath: () => '/custom/s.lrc',
    legacyCustomLyricsPath: () => '/custom/legacy.lrc',
    lyricsCache: new Map([['Artist:Song:lrclib', { text: 'x' }]]),
    MAX_BODY_BYTES: 1e6, path: require('path').posix, CUSTOM_LYRICS_DIR: '/custom', LYRICS_DIR: '/cache',
  };
  vm.createContext(ctx);
  vm.runInContext(idPathsSrc + '\n' + src, ctx);
  const save = (lyrics) => new Promise((resolve) => {
    const req = new EventEmitter();
    const res = makeRes();
    res.end = function (str) { this.body = JSON.parse(str); resolve(res); };
    ctx.handleSaveCustomLyrics(req, res, 'Song', 'Artist');
    req.emit('data', JSON.stringify({ lyrics }));
    req.emit('end');
  });
  const r = await save('   ');
  assert.strictEqual(r.body.success, true);
  assert.ok(!('/custom/s.lrc' in files));
  assert.strictEqual(ctx.lyricsCache.size, 0);
  await save('[00:05.00] New');
  assert.strictEqual(files['/custom/s.lrc'], '[00:05.00] New');
});

test('S6: lyrics saved by an older version are looked up again, even for the same length', async () => {
  const mfs = makeMockFs({ '/cache/g.lrc': '[00:10.00] He perdido tanto tiempo', '/cache/g.lrc.meta.json': JSON.stringify({ v: 2, source: 'lrclib', srcDur: 241 }) });
  const { handleLyrics } = loadLyricsFns({
    fs: mfs,
    fetchedPath: '/cache/g.lrc',
    lrclib: () => ({ syncedLyrics: '[00:10.00] Right song', plainLyrics: '', duration: 241 }),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Goodbye', 'Park Hyo Shin', true, 241, 'lrclib');
  assert.strictEqual(res.body.source, 'lrclib');
  assert.match(mfs.files['/cache/g.lrc'], /Right song/);
  assert.strictEqual(JSON.parse(mfs.files['/cache/g.lrc.meta.json']).v, 3);
});

const LRC = (n, words) => Array.from({ length: n }, (_, i) => {
  const t = 10 + i * 20;
  const ts = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}.00`;
  return words ? `[${ts}]<${ts}>Line <${ts}>${i}` : `[${ts}]Line ${i}`;
}).join('\n');

test('S9: a slow source does not hold up a quick one', async () => {
  const { handleLyrics } = loadLyricsFns({
    lrclib: () => new Promise(() => {}), // never answers
    kugou: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 }),
  });
  const res = makeRes();
  const started = Date.now();
  await handleLyrics({}, res, 'Song', 'Artist', true, 240, 'lrclib');
  assert.strictEqual(res.body.source, 'kugou');
  assert.ok(Date.now() - started < 4000, `took ${Date.now() - started}ms`);
});

test('S9: word timings and a nearer length win over the first source to answer', async () => {
  const { handleLyrics } = loadLyricsFns({
    lrclib: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 236 }),
    zingmp3: () => new Promise((r) => setTimeout(() => r({ syncedLyrics: LRC(11, true), plainLyrics: '', duration: 240 }), 200)),
  });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 240, 'lrclib');
  assert.strictEqual(res.body.source, 'zingmp3');
});

test('S9: with equal answers the old order of the sources decides', async () => {
  const same = () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 });
  const { handleLyrics } = loadLyricsFns({ lrclib: same, netease: same, kugou: same });
  const res = makeRes();
  await handleLyrics({}, res, 'Song', 'Artist', true, 240, 'lrclib');
  assert.strictEqual(res.body.source, 'lrclib');
});

test('S9: all sources are asked at once', async () => {
  const { handleLyrics, calls } = loadLyricsFns({
    lrclib: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 }),
  });
  await handleLyrics({}, makeRes(), 'Song', 'Artist', true, 240, 'lrclib');
  for (const src of ['lrclib', 'netease', 'kugou', 'zingmp3']) assert.ok(calls.some((c) => c[0] === src), src);
  assert.ok(!calls.some((c) => c[0] === 'musixmatch'), 'Musixmatch is no longer asked');
});

test('N1: own lyrics kept by video id are used for that video only, not another of the same name', async () => {
  const mfs = makeMockFs({ '/custom/yt_AAAAAAAAAAA.lrc': '[00:10.00] Mine' });
  const { handleLyrics } = loadLyricsFns({ fs: mfs, customPath: '/custom/byname.lrc', lrclib: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 }) });
  const a = makeRes();
  await handleLyrics({}, a, 'Song', 'Artist', true, 240, 'lrclib', 'AAAAAAAAAAA', 'AAAAAAAAAAA');
  assert.strictEqual(a.body.isCustom, true);
  assert.match(a.body.lyrics, /Mine/);
  const b = makeRes();
  await handleLyrics({}, b, 'Song', 'Artist', true, 240, 'lrclib', 'BBBBBBBBBBB', 'BBBBBBBBBBB');
  assert.strictEqual(b.body.isCustom, false);
});

test('N1: fetched lyrics are saved by the id of what plays', async () => {
  const mfs = makeMockFs({});
  const { handleLyrics } = loadLyricsFns({ fs: mfs, lrclib: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 }) });
  await handleLyrics({}, makeRes(), 'Song', 'Artist', true, 240, 'lrclib', 'MVMVMVMVMVM', 'AUDIOAUDIOA');
  assert.ok(Object.keys(mfs.files).some((p) => p.includes('yt_AUDIOAUDIOA_lrclib.lrc')), Object.keys(mfs.files).join(', '));
});

test('N1: an id that is not a plain video id is ignored and the name is used', async () => {
  const mfs = makeMockFs({});
  const { handleLyrics } = loadLyricsFns({ fs: mfs, fetchedPath: '/cache/name.lrc', lrclib: () => ({ syncedLyrics: LRC(11), plainLyrics: '', duration: 240 }) });
  await handleLyrics({}, makeRes(), 'Song', 'Artist', true, 240, 'lrclib', '../../etc/x', '');
  assert.ok(!Object.keys(mfs.files).some((p) => p.includes('yt_')), Object.keys(mfs.files).join(', '));
});

test('N1: saving own lyrics with a video id writes them by id and drops the copy kept by name', async () => {
  const { EventEmitter } = require('node:events');
  const files = { '/custom/byname.lrc': '[00:10.00] Old by name' };
  const ctx = {
    fs: { promises: {
      writeFile: async (p, t) => { files[p] = t; },
      unlink: async (p) => { if (!(p in files)) throw new Error('ENOENT'); delete files[p]; },
    } },
    getCustomLyricsPath: () => '/custom/byname.lrc',
    legacyCustomLyricsPath: () => '/custom/legacy.lrc',
    lyricsCache: new Map([['yt:AAAAAAAAAAA:AAAAAAAAAAA:lrclib', { text: 'x' }]]),
    MAX_BODY_BYTES: 1e6, path: require('path').posix, CUSTOM_LYRICS_DIR: '/custom', LYRICS_DIR: '/cache',
  };
  vm.createContext(ctx);
  vm.runInContext(idPathsSrc + '\n' + extractFn('handleSaveCustomLyrics', serverSrc), ctx);
  await new Promise((resolve) => {
    const req = new EventEmitter();
    const res = makeRes();
    res.end = function () { resolve(); };
    ctx.handleSaveCustomLyrics(req, res, 'Song', 'Artist', 'AAAAAAAAAAA');
    req.emit('data', JSON.stringify({ lyrics: '[00:05.00] New' }));
    req.emit('end');
  });
  assert.strictEqual(files['/custom/yt_AAAAAAAAAAA.lrc'], '[00:05.00] New');
  assert.ok(!('/custom/byname.lrc' in files));
  assert.strictEqual(ctx.lyricsCache.size, 0);
});

test('pairs: a title with its Chinese names also asks the Chinese title with the Chinese artist, second', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
  const i = src.indexOf('\nfunction lyricsQueryPairs(');
  const fn = src.slice(i, src.indexOf('\n}\n', i) + 3);
  const ctx = { require: (id) => require(id === '../shared/lyrics-match' ? '../src/shared/lyrics-match' : id), sanitizeForLyrics: (t, a) => ({ cleanTitle: t, cleanArtist: a }) };
  require('vm').createContext(ctx);
  require('vm').runInContext(fn, ctx);
  const pairs = ctx.lyricsQueryPairs('[Vietsub] Thời Không Sai Lệch - Ngải Thần | 错位时空 - 艾辰', 'Moah - Nhạc Trung Channel');
  assert.deepEqual(JSON.parse(JSON.stringify(pairs.slice(0, 2))), [['Thời Không Sai Lệch', 'Ngải Thần'], ['错位时空', '艾辰']]);
  assert.ok(pairs.length <= 5);
});
