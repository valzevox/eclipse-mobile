const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function extractFn(name, src) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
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
  throw new Error(`Unclosed ${name}`);
}

const resolveAudioMatchSrc = extractFn('resolveAudioMatch', appSrc);

function createHarness({ storeInitial = {}, fetchImpl }) {
  const store = { ...storeInitial };
  const ctx = {
    state: { serverPort: 3000, platform: 'youtube', loadToken: 1, currentTrack: null },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: fetchImpl,
  };
  vm.createContext(ctx);
  vm.runInContext(resolveAudioMatchSrc, ctx);
  return { ctx, store };
}

test('a: enabled, server returns match -> resolves audio id/url/duration, keeps track.id unchanged', async () => {
  const track = { id: 'mv1', platform: 'youtube', title: 'Sóng Gió MV', artist: 'ICM', duration: 350 };
  const { ctx } = createHarness({
    fetchImpl: async () => ({
      json: async () => ({ match: { id: 'aud1', url: 'https://www.youtube.com/watch?v=aud1', duration: 252 } }),
    }),
  });
  const am = await ctx.resolveAudioMatch(track);
  assert.equal(am.id, 'aud1');
  assert.equal(am.duration, 252);
  assert.equal(track.id, 'mv1');
});

test('b: toggle off -> does not call /api/audio-match', async () => {
  let called = 0;
  const track = { id: 'mv2', platform: 'youtube', title: 'Song', artist: 'Artist', duration: 300 };
  const { ctx } = createHarness({
    storeInitial: { eclipse_prefer_official_audio: '0' },
    fetchImpl: async () => { called++; return { json: async () => ({}) }; },
  });
  const am = await ctx.resolveAudioMatch(track);
  assert.equal(am, null);
  assert.equal(called, 0);
});

test('c: /api/audio-match aborts/errors -> returns null without locking track._audio', async () => {
  const track = { id: 'mv3', platform: 'youtube', title: 'Song', artist: 'Artist', duration: 300 };
  const { ctx } = createHarness({
    fetchImpl: async () => { throw new Error('AbortError'); },
  });
  const am = await ctx.resolveAudioMatch(track);
  assert.equal(am, null);
  assert.equal(track._audio, undefined);
});

test('d: cached in localStorage -> returns cached match without calling /api/audio-match', async () => {
  let called = 0;
  const track = { id: 'mv4', platform: 'youtube', title: 'Song', artist: 'Artist', duration: 300 };
  const { ctx } = createHarness({
    storeInitial: {
      eclipse_audio_match: JSON.stringify({
        mv4: { id: 'aud4', url: 'https://www.youtube.com/watch?v=aud4', duration: 240, at: Date.now() },
      }),
    },
    fetchImpl: async () => { called++; return { json: async () => ({}) }; },
  });
  const am = await ctx.resolveAudioMatch(track);
  assert.equal(am.id, 'aud4');
  assert.equal(called, 0);
});

test('e & f: app.js attachStream falls back to original id on error and loadSyncedLyrics uses track._audio.duration', () => {
  assert.ok(appSrc.includes('track._audio = null;') && appSrc.includes('buildStreamUrl(resolvedUrl, resolvedId'));
  assert.ok(appSrc.includes("const rec = '_playingAudio' in t ? t._playingAudio : t._audio;") && appSrc.includes('(rec && rec.duration) || t.duration'));
});
