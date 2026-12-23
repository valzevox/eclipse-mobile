// The official audio of some songs starts with seconds of silence the release the lyrics were timed to lacks
// ("Bạc Phận": 4.8 s), so the lyrics ran ahead. The page measures that silence and moves the lyrics by it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'modules', 'lyrics.js'), 'utf8');
const fnSrc = (name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, name); let d = 0; for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) return src.slice(i, j + 1); } };

function load(extra) {
  const ctx = { state: {}, el: {}, ...extra };
  vm.createContext(ctx);
  vm.runInContext([fnSrc('leadInSilence'), fnSrc('lyricsLeadInShift')].join('\n'), ctx);
  return ctx;
}

test('finds where the sound starts after digital silence', () => {
  const { leadInSilence } = load();
  const sr = 8000;
  const s = new Float32Array(sr * 8);
  for (let i = Math.round(4.8 * sr); i < s.length; i++) s[i] = 0.1 * Math.sin(i / 5);
  assert.ok(Math.abs(leadInSilence(s, sr) - 4.8) < 0.06);
  assert.strictEqual(leadInSilence(new Float32Array(sr), sr), null);
});

test('moves the lyrics by the silence, unless they are custom or timed to an equally long release', () => {
  const track = {};
  const ctx = load({ lyricsTrackDuration: () => 256 });
  ctx.state.currentTrack = track;
  ctx.state._leadInFor = track;
  ctx.state._leadIn = 4.83;
  ctx.state._lyricsFor = { track, custom: false, srcDur: 0 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 4.8);
  ctx.state._lyricsFor = { track, custom: false, srcDur: 250 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 4.8);
  ctx.state._lyricsFor = { track, custom: false, srcDur: 256 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
  // the release is longer than the upload: its own silence, already counted ("See Tình", "Thằng Điên")
  ctx.state._lyricsFor = { track, custom: false, srcDur: 260 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
  // length not known: a short silence is the song's own
  ctx.state._lyricsFor = { track, custom: false, srcDur: 0 };
  ctx.state._leadIn = 1.9;
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
  ctx.state._lyricsFor = { track, custom: false, srcDur: 253 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
  ctx.state._leadIn = 4.83;
  ctx.state._lyricsFor = { track, custom: true, srcDur: 0 };
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
  ctx.state._lyricsFor = { track, custom: false, srcDur: 0 };
  ctx.state._leadIn = 0.3;
  assert.strictEqual(ctx.lyricsLeadInShift(track), 0);
});

test('applied with the user offset, and measured whenever new lyrics or a new source arrive', () => {
  assert.ok(fnSrc('applyLyricsOffset').includes('getLyricsOffset(state.currentTrack) + (typeof lyricsLeadInShift === \'function\' ? lyricsLeadInShift(state.currentTrack) : 0)'));
  assert.match(src, /state\._lyricsFor = \{[^}]*srcDur[^}]*\};\s*applyLyricsOffset\(\);\s*measureLyricsLeadIn\(state\.currentTrack\);/);
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8');
  assert.match(app, /addEventListener\('durationchange'[\s\S]{0,1200}measureLyricsLeadIn\(state\.currentTrack\)/);
});
