'use strict';
// S1: lyrics follow the recording that really plays (the official audio), not the music video's length.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseForLyrics, norm } = require('../src/shared/lyrics-match');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const serverSrc = read('src/server/server.js');
const appSrc = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');

// a function's source: from its header to the closing brace at the same indentation
function extractFn(name, src) {
  const m = new RegExp(`^([ ]*)(?:async )?function ${name}\\(`, 'm').exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  const end = src.indexOf(`\n${m[1]}}\n`, m.index);
  return src.slice(m.index, end + m[1].length + 2);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, what) => { for (let i = 0; i < 300; i++) { if (cond()) return; await wait(5); } throw new Error(`timed out: ${what}`); };
const SYNCED = '[00:10.00] First\n[04:08.00] Last';

// ---------- server.js ----------
function server({ lrclib, others = {}, files = {} } = {}) {
  let calls = 0;
  const none = (k) => async (...a) => (others[k] ? others[k](...a) : null);
  const ctx = {
    require: () => ({ parseForLyrics, norm }),
    sanitizeForLyrics: (t, a) => ({ cleanTitle: t, cleanArtist: a }),
    lyricsCache: new Map(),
    getCustomLyricsPath: () => '/custom.lrc', legacyCustomLyricsPath: () => '/none',
    getFetchedLyricsPath: () => '/fetched.lrc', legacyFetchedLyricsPath: () => '/none',
    trimCache: () => {},
    fs: {
      existsSync: (p) => p in files,
      promises: {
        readFile: async (p) => files[p],
        writeFile: async (p, d) => { files[p] = d; },
        unlink: async (p) => { delete files[p]; },
      },
    },
    fetchLyricsDirect: async (...a) => { calls++; return lrclib ? lrclib(...a) : null; },
    fetchSyncLrc: none('synclrc'), fetchMusixmatchLyrics: none('musixmatch'), fetchNeteaseLyrics: none('netease'),
    fetchKugouLyrics: none('kugou'), fetchZingMp3Lyrics: none('zingmp3'), fetchNhaccuatuiLyrics: none('nhaccuatui'),
    fetchGeniusLyrics: none('genius'),
    console: { log() {} }, setTimeout, clearTimeout, path: require('path').posix, CUSTOM_LYRICS_DIR: '/c', LYRICS_DIR: '/l',
  };
  vm.createContext(ctx);
  vm.runInContext(['safeVideoId', 'customLyricsPathById', 'fetchedLyricsPathById', 'lyricsQueryPairs', 'lyricsFitTrack', 'tryPairs', 'handleLyrics'].map((n) => extractFn(n, serverSrc)).join('\n'), ctx);
  const ask = async (duration, source = 'lrclib') => {
    let body;
    await ctx.handleLyrics({}, { writeHead() {}, end(b) { body = JSON.parse(b); } }, 'Song', 'Artist', true, duration, source);
    return body;
  };
  return { ask, files, calls: () => calls };
}
const timed = (b) => /\[\d{2}:\d{2}/.test(b.lyrics || '');

test('server: a lookup for another length does not share the one still running', async () => {
  const s = server({ lrclib: async () => { await wait(30); return { syncedLyrics: SYNCED, duration: 252 }; } });
  const video = s.ask(350);
  await wait(5);
  const audio = await s.ask(252);
  assert.equal(timed(await video), false);
  assert.equal(audio.fit, 'ok');
  assert.equal(timed(audio), true);
});

test('server: lookups for the same length still share one request', async () => {
  const s = server({ lrclib: async () => { await wait(20); return { syncedLyrics: SYNCED, duration: 252 }; } });
  const [a, b] = await Promise.all([s.ask(252), s.ask(252)]);
  assert.equal(timed(a) && timed(b), true);
  assert.equal(s.calls(), 1);
});

test('server: plain text kept for the video length is looked up again for the audio length', async () => {
  const s = server({ lrclib: async () => ({ syncedLyrics: SYNCED, duration: 252 }) });
  assert.equal((await s.ask(350)).fit, 'downgraded');
  const audio = await s.ask(252);
  assert.equal(audio.fit, 'ok');
  assert.equal(timed(audio), true);
});

test('server: the same when the plain text came from another source than the refused synced lyrics', async () => {
  const s = server({
    lrclib: async () => ({ syncedLyrics: SYNCED, duration: 252 }),
    others: { netease: async () => ({ syncedLyrics: '', plainLyrics: 'just text' }) },
  });
  const video = await s.ask(350);
  assert.equal(video.lyrics, 'just text');
  assert.equal(video.fit, 'downgraded');
  assert.equal(timed(await s.ask(252)), true);
});

test('server: plain text is reused for the same length, without asking the network again', async () => {
  const s = server({ lrclib: async () => ({ syncedLyrics: SYNCED, duration: 252 }) });
  await s.ask(350);
  const n = s.calls();
  await s.ask(350);
  assert.equal(s.calls(), n);
});

test('server: an outdated lookup that ends last does not overwrite the saved lyrics', async () => {
  const s = server({
    lrclib: async (t, a, d) => (d === 350
      ? (await wait(40), { syncedLyrics: '[00:20.00] Video\n[05:40.00] Video end', duration: 350 })
      : { syncedLyrics: SYNCED, duration: 252 }),
  });
  const video = s.ask(350);
  await wait(5);
  await s.ask(252);
  await video;
  assert.equal(s.files['/fetched.lrc'], SYNCED);
});

// ---------- app.js ----------
function app({ track, match, lyrics, store = {} }) {
  const asked = [];
  let matchCalls = 0;
  const el = { nativeAudio: { duration: NaN, currentTime: 0, currentSrc: '' }, lyricsContainer: null, lyricsStatus: { textContent: '' } };
  const ctx = {
    window: { dispatchEvent() {}, addEventListener() {} }, Event, AbortController, setTimeout, clearTimeout, Number, encodeURIComponent,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); } },
    state: { serverPort: 1, platform: 'youtube', loadToken: 1, currentTrack: track, currentAbortController: new AbortController() },
    el,
    fetch: async (url) => {
      const u = new URL(url);
      if (u.pathname === '/api/audio-match') { matchCalls++; return { json: async () => match() }; }
      const d = Number(u.searchParams.get('duration') || 0);
      asked.push(d);
      const r = await lyrics(d, asked.length);
      return { json: async () => ({ success: true, lyrics: r }) };
    },
    getAdv: (k, d) => d, lyricsSourcePref: () => 'lrclib', showToast() {}, setLyricsEmpty() {}, renderMiniLyrics() {},
    updateLyricsOffsetUI() {}, updateLyricsTranslationUI() {}, renderLyricsView() {}, updateSyncedLyricsHighlight() {}, fetchAndUpgradeWords() {},
    requestAnimationFrame: (f) => f(),
  };
  vm.createContext(ctx);
  vm.runInContext(`let lyricsLoadSeq = 0; const audioMatchPending = new WeakMap();
    function cloneSyncedLyrics(l) { return l; }
    function applyLyricsOffset() { state.syncedLyrics = state.syncedLyricsBase; }
    ${['parseLrcText', 'audioMatchForStream', 'resolveAudioMatch', 'lyricsTrackDuration', 'refreshLyricsForAudio', 'loadSyncedLyrics'].map((n) => extractFn(n, appSrc)).join('\n')}
    var reloadLyrics = () => loadSyncedLyrics(state.currentTrack.title, state.currentTrack.artist, state.loadToken);`, ctx);
  return { ctx, el, asked, matchCalls: () => matchCalls, shown: () => (ctx.state.syncedLyrics || []).map((l) => l.text).join('|') };
}
const mv = () => ({ id: 'mv1', platform: 'youtube', title: 'Song', artist: 'Artist', duration: 350 });
const found = { match: { id: 'a1', url: 'u', duration: 252 } };

test('app: lyrics wait for a slow audio match and ask once, with the audio length', async () => {
  const track = mv();
  const a = app({ track, match: async () => { await wait(600); return found; }, lyrics: async () => SYNCED });
  const load = a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  const am = await a.ctx.audioMatchForStream(track); // what attachStream does at the same time
  a.ctx.refreshLyricsForAudio(track);
  await load;
  assert.equal(am.duration, 252);
  assert.deepEqual(a.asked, [252]);
  assert.equal(a.matchCalls(), 1);
  assert.equal(a.shown(), 'First|Last');
});

test('app: the video playing after all (the official audio failed) asks again with the video length', async () => {
  const track = mv();
  const a = app({ track, match: async () => found, lyrics: async (d) => `[00:01.00] for ${d}` });
  await a.ctx.audioMatchForStream(track);
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  track._audio = null; // what attachStream does when the official audio fails to stream
  track._playingAudio = null;
  a.ctx.refreshLyricsForAudio(track);
  await until(() => a.shown() === 'for 350', 'lyrics for the video');
  assert.deepEqual(a.asked, [252, 350]);
});

test('app: an older answer arriving late never replaces the newer one', async () => {
  const track = { ...mv(), _audio: null };
  const a = app({ track, match: async () => ({}), lyrics: async (d, n) => { if (n === 1) await wait(700); return `[00:01.00] answer ${n}`; } });
  const first = a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  await until(() => a.asked.length === 1, 'first request');
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  assert.equal(a.shown(), 'answer 2');
  await first;
  assert.equal(a.shown(), 'answer 2');
});

test('app: a song without a known length uses the loaded file, and asks again once it is known', async () => {
  const track = { ...mv(), duration: 0, _audio: null };
  const a = app({ track, match: async () => ({}), lyrics: async (d) => `[00:01.00] for ${d}` });
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  assert.deepEqual(a.asked, [0]);
  Object.assign(a.el.nativeAudio, { duration: 200.6, currentSrc: 'x' });
  a.ctx.refreshLyricsForAudio(track);
  await until(() => a.shown() === 'for 201', 'lyrics for the file');
  a.ctx.refreshLyricsForAudio(track);
  await wait(450);
  assert.deepEqual(a.asked, [0, 201]);
});

test('app: a known length is not replaced by the player\'s estimate', async () => {
  const track = { ...mv(), _audio: { id: 'a1', url: 'u', duration: 252 } };
  const a = app({ track, match: async () => found, lyrics: async () => SYNCED });
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  Object.assign(a.el.nativeAudio, { duration: 270, currentSrc: 'x' });
  a.ctx.refreshLyricsForAudio(track);
  await wait(450);
  assert.deepEqual(a.asked, [252]);
});

test('app: the lyrics never start a match lookup of their own (it could pick another recording than the one playing)', async () => {
  const track = mv();
  const a = app({ track, match: async () => found, lyrics: async () => SYNCED });
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  assert.equal(a.matchCalls(), 0);
  assert.deepEqual(a.asked, [350]);
});

test('app: attachStream and the length correction both refresh the lyrics', () => {
  const stream = extractFn('attachStream', appSrc);
  assert.match(stream, /await audioMatchForStream\(track, signal\)/);
  assert.equal(stream.split('refreshLyricsForAudio(track)').length - 1, 2);
  assert.match(appSrc, /setTimeout\(refreshLyricsForAudio, 0, state\.currentTrack\)/);
});

// ---------- S2: a source the user picked is checked against the length too ----------
const PICKED = ['synclrc', 'netease', 'kugou', 'zingmp3', 'nhaccuatui'];

for (const src of PICKED) {
  test(`S2 ${src}: synced lyrics 98s off are shown as plain text, not running out of time`, async () => {
    const s = server({ others: { [src]: async () => ({ syncedLyrics: SYNCED, plainLyrics: '', duration: 252 }) } });
    const b = await s.ask(350, src);
    assert.equal(b.fit, 'downgraded');
    assert.equal(timed(b), false);
    assert.match(b.lyrics, /First/);
    assert.equal(s.files['/fetched.lrc'], undefined);
  });

  test(`S2 ${src}: synced lyrics that fit are kept`, async () => {
    const s = server({ others: { [src]: async () => ({ syncedLyrics: SYNCED, duration: 252 }) } });
    const b = await s.ask(252, src);
    assert.equal(b.fit, 'ok');
    assert.equal(timed(b), true);
  });
}

test('S2: the plain text the source gives is preferred over stripping the refused timestamps', async () => {
  const s = server({ others: { netease: async () => ({ syncedLyrics: SYNCED, plainLyrics: 'the plain text', duration: 252 }) } });
  const b = await s.ask(350, 'netease');
  assert.equal(b.lyrics, 'the plain text');
  assert.equal(b.fit, 'downgraded');
});

test('S2: a source that answers with an LRC string (Zing MP3) is checked as well', async () => {
  const s = server({ others: { zingmp3: async () => SYNCED } });
  const b = await s.ask(120, 'zingmp3');
  assert.equal(b.fit, 'downgraded');
  assert.equal(timed(b), false);
});

test('S2: a picked source without a known length keeps its synced lyrics', async () => {
  const s = server({ others: { kugou: async () => ({ syncedLyrics: SYNCED, duration: 252 }) } });
  const b = await s.ask(0, 'kugou');
  assert.equal(b.fit, 'no-duration');
  assert.equal(timed(b), true);
});

test('S2: the plain text kept for the video length is looked up again for the audio length', async () => {
  const s = server({ others: { netease: async () => ({ syncedLyrics: SYNCED, duration: 252 }) } });
  assert.equal((await s.ask(350, 'netease')).fit, 'downgraded');
  const b = await s.ask(252, 'netease');
  assert.equal(b.fit, 'ok');
  assert.equal(timed(b), true);
});

// ---------- S2b: the lyrics follow what really plays, not an official audio remembered from earlier ----------
test('S2b: official audio turned off -> the video plays, lyrics use the video length even with a remembered audio', async () => {
  const track = { ...mv(), _audio: { id: 'a1', url: 'u', duration: 252 } };
  const a = app({ track, store: { eclipse_prefer_official_audio: '0' }, match: async () => found, lyrics: async (d) => `[00:01.00] for ${d}` });
  const am = await a.ctx.audioMatchForStream(track);
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  assert.equal(am, null);
  assert.deepEqual(a.asked, [350]);
  assert.equal(a.matchCalls(), 0);
});

test('S2b: turning it back on plays the audio again and the lyrics follow it', async () => {
  const track = { ...mv(), _audio: { id: 'a1', url: 'u', duration: 252 } };
  const store = { eclipse_prefer_official_audio: '0' };
  const a = app({ track, store, match: async () => found, lyrics: async (d) => `[00:01.00] for ${d}` });
  await a.ctx.audioMatchForStream(track);
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  store.eclipse_prefer_official_audio = '1';
  await a.ctx.audioMatchForStream(track);
  await a.ctx.loadSyncedLyrics('Song', 'Artist', 1);
  assert.deepEqual(a.asked, [350, 252]);
});

test('S2b: the official audio failing to stream counts as the video playing', () => {
  const stream = extractFn('attachStream', appSrc);
  assert.match(stream, /track\._playingAudio = null;\s*refreshLyricsForAudio\(track\)/);
});
