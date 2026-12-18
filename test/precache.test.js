'use strict';

// Songs fetched ahead (next in the queue, the first Trending songs) come at ~128 kbps, and the Trending row
// fetches its first 3 songs ahead, one after another, only on Wi-Fi and never in Performance mode.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function loadHome(env = {}) {
  const calls = [];
  const timers = [];
  const ctx = {
    console, Date, JSON, Math, String, Number, Array, Object, RegExp, encodeURIComponent,
    state: { serverPort: 1234, platform: 'youtube', queue: env.queue || [], queueIndex: 0 },
    navigator: { onLine: env.onLine !== false, connection: env.connection || { type: 'wifi' } },
    document: { body: { classList: { contains: (c) => c === 'perf' && !!env.perf } }, getElementById: () => null },
    fetch: (u) => {
      calls.push(u);
      if (u.includes('/api/search')) return Promise.resolve({ json: async () => ({ success: true, tracks: [{ id: 'zzzzzzzzzzz', url: 'https://www.youtube.com/watch?v=zzzzzzzzzzz', thumbnail: 'th' }] }) });
      return Promise.resolve({});
    },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    window: {}, localStorage: { getItem: () => null, setItem: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(read('src/renderer/modules/home.js'), ctx);
  const flush = async () => { for (let n = 0; n < 50; n++) { await new Promise((r) => setImmediate(r)); if (timers.length) await timers.shift()(); } };
  return { ctx, calls, flush };
}

const yt = (id, extra = {}) => ({ id, title: 'Song ' + id, artist: 'A', platform: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, ...extra });

test('Trending fetches its first 3 songs ahead at 128 kbps, one after another', async () => {
  const { ctx, calls, flush } = loadHome();
  ctx.precacheTrending([yt('aaaaaaaaaaa'), yt('bbbbbbbbbbb'), yt('ccccccccccc'), yt('ddddddddddd')]);
  assert.equal(calls.length, 0, 'waits for the page to draw first');
  await flush();
  assert.equal(calls.length, 3);
  for (const u of calls) { assert.match(u, /\/api\/prefetch\?/); assert.match(u, /quality=128/); }
  assert.match(calls[0], /aaaaaaaaaaa/);
  assert.match(calls[2], /ccccccccccc/);
});

test('skips songs the server cannot fetch by id and the song that plays', () => {
  const playing = yt('ppppppppppp');
  const { ctx } = loadHome({ queue: [playing] });
  const picks = ctx.trendingPrecachePicks([
    yt('am_18801371', { url: 'https://www.youtube.com/results?search_query=x' }),
    { id: 'am_2', title: 'Chart', platform: 'youtube', url: 'https://www.youtube.com/results?search_query=y', searchQuery: 'A - Chart official audio' },
    { id: 'tt_1', title: 'T', platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/1' },
    { id: 'loc', title: 'L', platform: 'local' },
    playing,
    yt('aaaaaaaaaaa'),
    { id: 'bbbbbbbbbbb', title: 'no url', platform: 'ytmusic' },
  ], 'ppppppppppp');
  assert.deepEqual(Array.from(picks, (t) => t.id), ['am_2', 'aaaaaaaaaaa', 'bbbbbbbbbbb'].slice(0, 3));
});

test('nothing is fetched on mobile data, with Data Saver, offline or in Performance mode', async () => {
  for (const env of [{ connection: { type: 'cellular' } }, { connection: { type: 'wifi', saveData: true } }, { onLine: false }, { perf: true }]) {
    const { ctx, calls, flush } = loadHome(env);
    ctx.precacheTrending([yt('aaaaaaaaaaa')]);
    await flush();
    assert.equal(calls.length, 0, JSON.stringify(env));
  }
});

test('the Trending row starts the fetch-ahead, cached or fresh', () => {
  const src = read('src/renderer/modules/home.js');
  assert.match(src, /renderTrendingCards\(row, cached\.tracks\);\s*\n\s*precacheTrending\(cached\.tracks\)/);
  assert.match(src, /renderTrendingCards\(row, data\.tracks\);\s*\n\s*precacheTrending\(data\.tracks\)/);
});

test('the next song in the queue and gapless also ask for 128 kbps', () => {
  const app = read('src/renderer/app.js');
  assert.match(app, /if \(!canPrecacheTrack\(nextTrack\)\) return;/);
  assert.match(app, /await precacheTarget\(nextTrack\)[\s\S]{0,200}\$\{precacheQuery\(t\)\}&next=1/);
  assert.match(read('mobile/gapless.js'), /stream-info\?id=[^`]*&quality=128`/);
});

test('the server turns quality=128 into a 128 kbps download', () => {
  const s = read('src/server/server.js');
  assert.match(s, /PRECACHE_FORMAT = 'bestaudio\[abr<=130\]\/bestaudio'/);
  assert.match(s, /if \(meta\.low128\) args\.push\('-f', PRECACHE_FORMAT\)/);
  assert.match(s, /low128: q\.quality === '128'/);
  assert.match(s, /req\.eclipseLow128 = parsedUrl\.query\.quality === '128'/);
});

test('chart songs (am_ ids, a search page) are looked up first and keep the video id for the tap', async () => {
  const { ctx, calls, flush } = loadHome();
  const chart = { id: 'am_585972803', title: 'All I Want', artist: 'Mariah Carey', platform: 'youtube', url: 'https://www.youtube.com/results?search_query=x', searchQuery: 'Mariah Carey - All I Want for Christmas Is You official audio' };
  ctx.precacheTrending([chart]);
  await flush();
  assert.match(calls[0], /\/api\/search\?q=Mariah[^&]*&platform=youtube&limit=1/);
  assert.match(calls[1], /\/api\/prefetch\?url=https%3A%2F%2Fwww\.youtube\.com%2Fwatch%3Fv%3Dzzzzzzzzzzz&id=zzzzzzzzzzz.*quality=128/);
  assert.equal(chart.id, 'zzzzzzzzzzz');
  assert.equal(chart.url, 'https://www.youtube.com/watch?v=zzzzzzzzzzz');
});

test('the official audio the tap will play is the file fetched ahead', async () => {
  const { ctx, calls, flush } = loadHome();
  ctx.resolveAudioMatch = async (t) => (t._audio = { id: 'oooooooooo1', url: 'https://www.youtube.com/watch?v=oooooooooo1', duration: 200 });
  const t = yt('aaaaaaaaaaa');
  ctx.precacheTrending([t]);
  await flush();
  assert.match(calls[0], /\/api\/prefetch\?url=[^&]*oooooooooo1&id=oooooooooo1&.*duration=200.*quality=128/);
  assert.equal(t.id, 'aaaaaaaaaaa', 'the song itself is unchanged');
  assert.equal(t._audio.id, 'oooooooooo1', 'kept on the track for playTrack');
});
