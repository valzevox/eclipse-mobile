'use strict';
// Checks the fixes for the "GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023" findings (probe-song.js):
// NhacCuaTui artist objects, Genius with no artist, label channels in the plain clean-up, remix/lofi versions,
// and the official-audio lookup trying both orders of title and artist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lm = require('../src/shared/lyrics-match');
const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');
// the server's own exclusion rule and release check (sameAudioVersion)
const matchRules = new Function(`${serverSrc.slice(serverSrc.indexOf('const AUDIO_MATCH_EXCLUDE_RE'), serverSrc.indexOf('const audioMatchCache'))}; return { AUDIO_MATCH_EXCLUDE_RE, sameAudioVersion };`)();
function extractFn(name, src = serverSrc) {
  const m = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`).exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  let depth = 0, inStr = null, esc = false;
  for (let i = src.indexOf('{', m.index); i < src.length; i++) {
    const ch = src[i];
    if (esc) { esc = false; continue; }
    if (inStr) { if (ch === '\\') esc = true; else if (ch === inStr) inStr = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return src.slice(m.index, i + 1);
  }
  throw new Error(`Unclosed ${name}`);
}
const strictSrc = ['normalizeLyricMeta', 'cleanLeadArtistForMatch', 'isStrictLyricMatch'].map((n) => extractFn(n)).join('\n');
const TITLE = 'GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023';
const CHANNEL = 'WDM Entertainment';

test('NhacCuaTui: artists given as objects are read by name, so the right song passes the name check', async () => {
  const asked = [];
  const ctx = {
    require, console: { log() {} },
    decryptNctRc4: () => '[00:10.00]Gió nhẹ sang, tôi ngỡ trời xuân',
    fetch: async (url) => {
      asked.push(url);
      const json = (o) => ({ ok: true, json: async () => o, text: async () => 'hex' });
      if (url.includes('graph.nct.vn/api/v1/search/song')) {
        return json({ code: 0, data: { songs: [
          { key: 'k1', name: 'Gió (Lofi)', artists: [{ name: 'JanK' }] },
          { key: 'k2', name: 'Gió', artists: [{ name: 'JanK' }, { name: 'N2L' }] },
        ] } });
      }
      if (url.includes('lyric/detail')) return json({ code: 0, data: { timedLyric: 'https://x/lrc', keyDecryptLyric: 'k', content: '' } });
      return { ok: true, text: async () => 'hex', json: async () => ({}) };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(strictSrc + '\n' + extractFn('fetchNhaccuatuiLyrics'), ctx);
  const r = await ctx.fetchNhaccuatuiLyrics('Gió', 'JanK');
  assert.ok(r && /Gió nhẹ sang/.test(r.syncedLyrics), JSON.stringify(r));
  assert.ok(asked.some((u) => u.includes('songKey=k2')), 'the plain "Gió" is chosen, not the lofi one');
  assert.ok(!asked.some((u) => u.includes('songKey=k1')));
});

test('Genius: a title with no artist is not looked up (it brought another song of the same name)', async () => {
  let called = false;
  const ctx = { parseForLyrics: () => { called = true; return { titles: ['x'], artists: [] }; } };
  vm.createContext(ctx);
  const gs = serverSrc.indexOf('async function fetchGeniusLyrics(');
  const gHead = serverSrc.slice(gs, serverSrc.indexOf('\n', serverSrc.indexOf('return null;', gs)) + 1);
  vm.runInContext(gHead + '}', ctx);
  assert.equal(await ctx.fetchGeniusLyrics('GIÓ', ''), null);
  assert.equal(await ctx.fetchGeniusLyrics('GIÓ', '   '), null);
  assert.equal(called, false);
});

test('plain clean-up: a label channel is not used as the artist', () => {
  const ctx = { require };
  vm.createContext(ctx);
  vm.runInContext(extractFn('sanitizeForLyrics'), ctx);
  const m = ctx.sanitizeForLyrics(TITLE, CHANNEL);
  assert.ok(!/WDM|Entertainment/i.test(m.cleanArtist), JSON.stringify(m));
});

test('plain clean-up: an artist whose real name has "Studio" or "Media" in the middle is kept', () => {
  const ctx = { require };
  vm.createContext(ctx);
  vm.runInContext(extractFn('sanitizeForLyrics'), ctx);
  assert.equal(ctx.sanitizeForLyrics('Song', 'Studio Killers').cleanArtist, 'Studio Killers');
  assert.equal(ctx.sanitizeForLyrics('Song', 'Social Media Boys').cleanArtist, 'Social Media Boys');
});

test('pickBest: a remix, lofi, sped-up or slowed version is not taken for the original', () => {
  const want = lm.parseForLyrics('Gió', 'JanK');
  const list = [
    { trackName: 'Gió (Tú Remix)', artistName: 'Jank', duration: 288, syncedLyrics: '[00:01.00] r' },
    { trackName: 'Gió (Lofi)', artistName: 'Jank', duration: 300, syncedLyrics: '[00:01.00] l' },
    { trackName: 'Gió', artistName: 'Jank', duration: 278, syncedLyrics: '[00:01.00] o' },
  ];
  // nearest in length is the lofi (300s) or the remix (288s) for a 305s video: the original still wins
  const best = lm.pickBest(list, want, 0);
  assert.equal(best && best.trackName, 'Gió');
  assert.equal(lm.pickBest(list.slice(0, 2), want, 0), null);
  assert.equal(lm.pickBest(list.slice(0, 2), want, 290), null);
});

test('pickBest: a remix is taken when the remix is what plays', () => {
  const want = lm.parseForLyrics('Gió (Tú Remix)', 'JanK');
  const best = lm.pickBest([{ trackName: 'Gió (Tú Remix)', artistName: 'Jank', duration: 288, syncedLyrics: '[00:01.00] r' }], want, 288);
  assert.ok(best);
});

test('official audio: "GIÓ - JANK" from a label channel finds "Gió" by JanK, asking both orders', async () => {
  const queries = [];
  const ctx = {
    parseForLyrics: lm.parseForLyrics, norm: lm.norm,
    ...matchRules,
    pickOfficialAudio: require('../src/server/audio-match-pick').pickOfficialAudio, audioMatchCache: new Map(),
    searchYtmSongs: async (q) => {
      queries.push(q);
      return [
        { id: 'remix1', title: 'Gió (Remix)', artist: 'JanK', duration: 290 },
        { id: 'aud1', title: 'Gió', artist: 'JanK, N2L', duration: 278 },
      ];
    },
  };
  vm.createContext(ctx);
  vm.runInContext(strictSrc + '\n' + extractFn('handleAudioMatch'), ctx);
  const res = { writeHead() {}, end(s) { this.body = JSON.parse(s); } };
  await ctx.handleAudioMatch({}, res, { query: { id: 'mv1', title: TITLE, artist: CHANNEL, duration: '305' } });
  assert.ok(queries.some((q) => /^GIÓ JANK$/i.test(q)), queries.join(' | '));
  const body = res.body || {};
  const hit = body.match || body;
  assert.equal(hit && (hit.id || hit.videoId), 'aud1', JSON.stringify(body));
});

test('official audio: with no song row, an "official audio" / lyrics upload of the same song is taken', async () => {
  const ctx = {
    parseForLyrics: lm.parseForLyrics, norm: lm.norm, require,
    ...matchRules,
    pickOfficialAudio: require('../src/server/audio-match-pick').pickOfficialAudio, audioMatchCache: new Map(),
    YTM_VIDEOS_PARAMS: 'V',
    searchYtmSongs: async () => [{ id: 'lofi', title: 'Gió (Lofi)', artist: 'Jank', duration: 234 }],
    ytmSearchRequest: async (q, params) => (params ? 'videos' : 'songs'),
    parseYtmSongs: (r) => (r === 'videos' ? [
      { id: 'mv2', title: 'GIÓ - JANK | OFFICIAL MUSIC VIDEO', artist: 'WDM Entertainment', duration: 305 },
      { id: 'aud9', title: 'GIÓ - JANK | Official Audio', artist: 'WDM Entertainment', duration: 278 },
    ] : []),
  };
  vm.createContext(ctx);
  vm.runInContext(strictSrc + '\n' + extractFn('handleAudioMatch'), ctx);
  const res = { writeHead() {}, end(s) { this.body = JSON.parse(s); } };
  await ctx.handleAudioMatch({}, res, { query: { id: 'mv1', title: TITLE, artist: CHANNEL, duration: '305' } });
  assert.equal(res.body.match && res.body.match.id, 'aud9', JSON.stringify(res.body));
});

test('official audio: a fan channel "Audio Lyric Video" (a lofi version in fact) is not taken', async () => {
  const ctx = {
    parseForLyrics: lm.parseForLyrics, norm: lm.norm, require,
    ...matchRules,
    pickOfficialAudio: require('../src/server/audio-match-pick').pickOfficialAudio, audioMatchCache: new Map(), YTM_VIDEOS_PARAMS: 'V',
    searchYtmSongs: async () => [],
    ytmSearchRequest: async (q, params) => (params ? 'videos' : 'songs'),
    parseYtmSongs: (r) => (r === 'videos' ? [
      { id: 'fan1', title: '♬ Gió - JanK x KProx「 KHU PHỐ ÂM NHẠC 」/ Audio Lyric Video', artist: 'Khu Phố Âm Nhạc', duration: 217 },
    ] : []),
  };
  vm.createContext(ctx);
  vm.runInContext(strictSrc + '\n' + extractFn('handleAudioMatch'), ctx);
  const res = { writeHead() {}, end(s) { this.body = JSON.parse(s); } };
  await ctx.handleAudioMatch({}, res, { query: { id: 'mv1', title: TITLE, artist: CHANNEL, duration: '305' } });
  assert.equal(res.body.match, null, JSON.stringify(res.body));
});

test('Genius: after a 403 from its API the refused requests are skipped and the fallback answers', async () => {
  const s = serverSrc.replace(/\r\n/g, '\n');
  const block = s.slice(s.indexOf('let geniusRefusedUntil = 0;'), s.indexOf('\n}\n', s.indexOf('async function fetchGeniusLyrics(')) + 3);
  const asked = [];
  const ctx = {
    parseForLyrics: lm.parseForLyrics, require: (id) => (id === '../shared/lyrics-match' ? lm : require(id)), Date, GENIUS_CLIENT_TOKEN: 't', isStrictLyricMatch: () => true,
    lyricsSources: { pickGeniusHit: () => null, extractGeniusLyrics: () => '' },
    lyricsPageJson: async (u) => { asked.push(u); return null; },
    lyricsPageText: async (u) => { asked.push(u); return null; },
    fetch: async (u) => { asked.push(u); return { ok: false, status: 403 }; },
    lrclibJson: async () => [{ trackName: 'Shape of You', artistName: 'Ed Sheeran', plainLyrics: 'The club isn\'t the best place' }],
    fetchSyncLrc: async () => null,
    fetchZingMp3Lyrics: async () => null, fetchNhaccuatuiLyrics: async () => null, fetchNeteaseLyrics: async () => null, fetchKugouLyrics: async () => null,
    path: require('path'), fs: { existsSync: () => false }, LYRICS_DIR: '/x', https: { get() { throw new Error('no page'); } }, StringDecoder: require('string_decoder').StringDecoder, URL,
  };
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  await ctx.fetchGeniusLyrics('Shape of You', 'Ed Sheeran');
  const first = asked.length;
  assert.ok(asked.some((u) => /api\.genius\.com/.test(u)));
  asked.length = 0;
  await ctx.fetchGeniusLyrics('Perfect', 'Ed Sheeran');
  assert.ok(!asked.some((u) => /genius\.com/.test(u)), asked.join('\n'));
  assert.ok(first > 0);
});

function geniusCtx(over = {}) {
  const s = serverSrc.replace(/\r\n/g, '\n');
  const block = s.slice(s.indexOf('let geniusRefusedUntil = 0;'), s.indexOf('\n}\n', s.indexOf('async function fetchGeniusLyrics(')) + 3);
  const ctx = {
    parseForLyrics: lm.parseForLyrics, Date, GENIUS_CLIENT_TOKEN: 't', isStrictLyricMatch: () => false, BROWSER_UA: 'ua',
    lyricsSources: { extractGeniusLyrics: () => 'Line one of the song\nLine two of the song' },
    lyricsPageJson: async () => null, lrclibJson: async () => [], fetchSyncLrc: async () => null,
    fetchZingMp3Lyrics: async () => null, fetchNhaccuatuiLyrics: async () => null, fetchNeteaseLyrics: async () => null, fetchKugouLyrics: async () => null,
    path: require('path'), fs: { existsSync: () => false }, LYRICS_DIR: '/x', StringDecoder: require('string_decoder').StringDecoder, URL,
    https: { get() { throw new Error('no page'); } },
    fetch: async () => ({ ok: true, json: async () => ({ response: { hits: [] } }) }),
    ...over,
  };
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  return ctx;
}
const hit = (title, artist, url) => ({ result: { title, primary_artist: { name: artist }, primary_artist_names: artist, url } });

test('Genius (PC port): a hit by the same artist but another title is refused, the right title is taken', () => {
  const ctx = geniusCtx();
  const f = (s) => vm.runInContext('geniusFold', ctx)(s);
  const score = vm.runInContext('scoreGeniusHits', ctx);
  assert.equal(score([hit('Perfect', 'Ed Sheeran', 'u1')], f('Shape of You'), f('Ed Sheeran')), null);
  assert.equal(score([hit('Perfect', 'Ed Sheeran', 'u1'), hit('Shape of You', 'Ed Sheeran', 'u2')], f('Shape of You'), f('Ed Sheeran')).url, 'u2');
  assert.equal(score([hit('Gió', 'JanK', 'u3')], f('GIÓ'), f('Jank')).url, 'u3');
});

test('Genius (PC port): the page html is read after following a redirect', async () => {
  const { EventEmitter } = require('events');
  const pages = { 'https://genius.com/old': { status: 301, location: '/new' }, 'https://genius.com/new': { status: 200, body: '<div data-lyrics-container="true">x</div>' } };
  const https = { get(url, opts, cb) {
    const req = new EventEmitter(); req.destroy = () => {};
    const pg = pages[url]; const res = new EventEmitter();
    res.statusCode = pg.status; res.headers = pg.location ? { location: pg.location } : {}; res.resume = () => {};
    setImmediate(() => { cb(res); if (pg.body) res.emit('data', pg.body); res.emit('end'); });
    return req;
  } };
  const ctx = geniusCtx({ https, fetch: async () => ({ ok: true, json: async () => ({ response: { hits: [hit('Shape of You', 'Ed Sheeran', 'https://genius.com/old')] } }) }) });
  assert.equal(await ctx.fetchGeniusLyrics('Shape of You', 'Ed Sheeran'), 'Line one of the song\nLine two of the song');
});

test('Genius (PC port): with the page blocked the other sources are asked under the Genius names, timings stripped', async () => {
  const asked = [];
  const ctx = geniusCtx({
    fetch: async () => ({ ok: true, json: async () => ({ response: { hits: [hit('Shape of You', 'Ed Sheeran', 'https://genius.com/p')] } }) }),
    fetchNeteaseLyrics: async (t, a) => { asked.push([t, a]); return { syncedLyrics: '[00:01.00]The club is not the best place\n[00:05.00]To find a lover so the bar is where I go' }; },
  });
  const out = await ctx.fetchGeniusLyrics('ED SHEERAN - SHAPE OF YOU (Official Video)', 'Ed Sheeran');
  assert.equal(out, 'The club is not the best place\nTo find a lover so the bar is where I go');
  assert.deepEqual(asked[0], ['Shape of You', 'Ed Sheeran']);
});
