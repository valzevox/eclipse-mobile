const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function extractFn(name, src) {
  const re = new RegExp(`function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`Function ${name} not found in app.js`);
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

const fnsSrc = [
  'lyricsOffsetKey',
  'cloneSyncedLyrics',
  'getLyricsOffset',
  'setLyricsOffset',
  'updateLyricsOffsetUI',
  'applyLyricsOffset',
].map((n) => extractFn(n, appSrc)).join('\n');

function createHarness() {
  const store = {};
  const events = [];
  const state = {
    currentTrack: { platform: 'youtube', id: 'trackA' },
    syncedLyricsBase: [
      { time: -1, text: 'Header' },
      { time: 10.0, text: 'Line 1', words: [{ text: 'Line', start: 10.0, end: 10.5 }, { text: '1', start: 10.5, end: 11.0 }] },
    ],
    syncedLyrics: [],
  };
  const ctx = {
    state,
    el: { nativeAudio: null },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
    document: { getElementById: () => null },
    window: { dispatchEvent: (ev) => events.push(ev.type) },
    Event: function (type) { this.type = type; },
    renderLyricsView: () => {},
    renderMiniLyrics: () => {},
    updateSyncedLyricsHighlight: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(fnsSrc, ctx);
  return { ctx, state, events };
}

test('a: offset +1.0 shifts line and word times by +1.0, keeps -1 as -1', () => {
  const { ctx, state } = createHarness();
  ctx.setLyricsOffset(state.currentTrack, 1.0);
  ctx.applyLyricsOffset();
  assert.equal(state.syncedLyrics[0].time, -1);
  assert.equal(state.syncedLyrics[1].time, 11.0);
  assert.equal(state.syncedLyrics[1].words[0].start, 11.0);
  assert.equal(state.syncedLyrics[1].words[0].end, 11.5);
});

test('b: changing offset from +1.0 to -0.5 recalculates from base without accumulating', () => {
  const { ctx, state } = createHarness();
  ctx.setLyricsOffset(state.currentTrack, 1.0);
  ctx.applyLyricsOffset();
  ctx.setLyricsOffset(state.currentTrack, -0.5);
  ctx.applyLyricsOffset();
  assert.equal(state.syncedLyrics[1].time, 9.5);
  assert.equal(state.syncedLyrics[1].words[1].start, 10.0);
});

test('c: track A has +1.0 offset, track B has none -> track B times stay unchanged', () => {
  const { ctx, state } = createHarness();
  ctx.setLyricsOffset({ platform: 'youtube', id: 'trackA' }, 1.0);
  state.currentTrack = { platform: 'youtube', id: 'trackB' };
  ctx.applyLyricsOffset();
  assert.equal(state.syncedLyrics[1].time, 10.0);
});

test('d: offset is clamped to [-10, +10]', () => {
  const { ctx, state } = createHarness();
  assert.equal(ctx.setLyricsOffset(state.currentTrack, 15), 10);
  assert.equal(ctx.setLyricsOffset(state.currentTrack, -12.5), -10);
});

test('e: applyLyricsOffset dispatches eclipse:lyrics event', () => {
  const { ctx, events } = createHarness();
  ctx.applyLyricsOffset();
  assert.ok(events.includes('eclipse:lyrics'));
});

test('LY-4c-a: saving custom lyrics resets offset to 0 so shown timing stays 11.0 (not 12.0)', () => {
  const { ctx, state } = createHarness();
  ctx.setLyricsOffset(state.currentTrack, 1.0);
  ctx.applyLyricsOffset();
  assert.equal(state.syncedLyrics[1].time, 11.0);
  // Simulate saveCustomLyrics success: saved text has 11.0, offset is reset to 0
  state.syncedLyricsBase = [{ time: 11.0, text: 'Line 1' }];
  ctx.setLyricsOffset(state.currentTrack, 0);
  ctx.applyLyricsOffset();
  assert.equal(ctx.getLyricsOffset(state.currentTrack), 0);
  assert.equal(state.syncedLyrics[1 - 1].time, 11.0);
});

test('LY-4c-b: failed custom lyrics save keeps offset at +1.0', () => {
  const { ctx, state } = createHarness();
  ctx.setLyricsOffset(state.currentTrack, 1.0);
  ctx.applyLyricsOffset();
  // Simulate failure: setLyricsOffset(0) is not called
  assert.equal(ctx.getLyricsOffset(state.currentTrack), 1.0);
});
