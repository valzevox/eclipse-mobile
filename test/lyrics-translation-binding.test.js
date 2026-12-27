'use strict';
// S10: translations and romanizations belong to the exact lines they were made for
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');
function extractFn(name) {
  const m = new RegExp(`^[ ]*(?:async )?function ${name}\\(`, 'm').exec(appSrc);
  if (!m) throw new Error(`Function ${name} not found`);
  let depth = 0;
  for (let i = appSrc.indexOf('{', m.index); i < appSrc.length; i++) {
    if (appSrc[i] === '{') depth++;
    else if (appSrc[i] === '}' && --depth === 0) return appSrc.slice(m.index, i + 1);
  }
  throw new Error(`Unclosed ${name}`);
}

function load({ answer, delay = 0 } = {}) {
  const asked = [];
  const ctx = {
    state: { serverPort: 1, currentTrack: { title: 'Song', artist: 'Artist' }, syncedLyrics: [], trActive: true, romActive: true },
    el: {}, I18N: { lang: 'vi' }, toasts: [], Tm: (s) => s, updateLyricsTranslationUI() {},
    eclipseShowToast(m) { ctx.toasts.push(m); },
    asked,
    renderLyricsView() {}, updateSyncedLyricsHighlight() {}, console: { error() {} },
    capMap(m, n) { while (m.size > n) m.delete(m.keys().next().value); },
    lyricsTranslationCache: new Map(), lyricsRomanizeCache: new Map(),
    setTimeout,
    fetch: async (url, opt) => {
      const body = JSON.parse(opt.body);
      asked.push({ url, texts: body.texts, to: body.targetLang });
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const out = answer ? answer(body.texts) : body.texts.map((t) => `<tr ${t}>`);
      return { json: async () => (url.endsWith('/api/translate') ? { success: true, translations: out } : { success: true, romanized: out }) };
    },
  };
  vm.createContext(ctx);
  vm.runInContext([extractFn('lyricsLinesKey'), extractFn('usefulTranslations'), extractFn('fetchAndApplyTranslation'), extractFn('fetchAndApplyRomanize')].join('\n'), ctx);
  return ctx;
}
const lines = (...t) => t.map((text, i) => ({ time: i * 5, text }));

test('the same song with other lines is translated again, not given the old translation', async () => {
  const c = load();
  c.state.syncedLyrics = lines('a', 'b');
  await c.fetchAndApplyTranslation();
  assert.deepEqual([...c.state.currentTranslations], ['<tr a>', '<tr b>']);
  c.state.syncedLyrics = lines('x', 'y', 'z');
  await c.fetchAndApplyTranslation();
  assert.deepEqual([...c.state.currentTranslations], ['<tr x>', '<tr y>', '<tr z>']);
  assert.equal(c.asked.length, 2);
});

test('the same lines again come from the cache', async () => {
  const c = load();
  c.state.syncedLyrics = lines('a', 'b');
  await c.fetchAndApplyTranslation();
  c.state.syncedLyrics = lines('a', 'b');
  await c.fetchAndApplyTranslation();
  assert.equal(c.asked.length, 1);
});

test('an answer that arrives after the lines changed is not shown', async () => {
  const c = load({ delay: 30 });
  c.state.syncedLyrics = lines('a', 'b');
  c.state.currentTranslations = null;
  const p = c.fetchAndApplyTranslation();
  c.state.syncedLyrics = lines('x', 'y');
  await p;
  assert.equal(c.state.currentTranslations, null);
  c.state.currentRomanized = null;
  c.state.syncedLyrics = lines('a', 'b');
  const q = c.fetchAndApplyRomanize();
  c.state.syncedLyrics = lines('x', 'y');
  await q;
  assert.equal(c.state.currentRomanized, null);
});

test('an answer with a different number of lines is not used', async () => {
  const c = load({ answer: (t) => t.slice(1) });
  c.state.syncedLyrics = lines('a', 'b', 'c');
  c.state.currentTranslations = null;
  await c.fetchAndApplyTranslation();
  assert.equal(c.state.currentTranslations, null);
  c.state.currentRomanized = null;
  await c.fetchAndApplyRomanize();
  assert.equal(c.state.currentRomanized, null);
});

test('romanization is cleared with each new lyrics load and asked again for the new lines', () => {
  // indentation-agnostic: the code lives in modules/lyrics.js one level shallower than it did inside app.js
  assert.match(appSrc, /state\.currentTranslations = null;\n[ ]*\/\/ and the previous song's romanization too/);
  assert.match(appSrc, /state\.currentRomanized = null;\n[ ]*\/\/ the iPhone lock screen/);
  assert.match(appSrc, /if \(state\.romActive\) fetchAndApplyRomanize\(\);\n[ ]*updateLyricsTranslationUI\(\);/);
});

test('lyrics are translated into the language of the app, again after it changed', async () => {
  const c = load();
  c.state.syncedLyrics = lines('a', 'b');
  await c.fetchAndApplyTranslation(true);
  c.I18N.lang = 'ja';
  await c.fetchAndApplyTranslation();
  assert.deepEqual(c.asked.map((a) => a.to), ['vi', 'ja']);
});

test('lyrics already in that language are not written twice', async () => {
  const c = load({ answer: (t) => t.map((x) => x.toUpperCase() + '.') });
  c.state.syncedLyrics = lines('nghĩ cho mình anh thôi', '', 'mới');
  await c.fetchAndApplyTranslation(true);
  assert.equal(c.state.trActive, false);
  assert.equal(c.state.currentTranslations, null);
  assert.equal(c.toasts.length, 1);
  const d = load({ answer: () => ['Em ơi', 'anh yêu em'] });
  d.state.syncedLyrics = lines('Em ơi', 'I love you');
  await d.fetchAndApplyTranslation(true);
  assert.deepEqual([...d.state.currentTranslations], ['', 'anh yêu em']);
});

test('no Word / Line button and no language of its own for lyrics', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /btn-lyrics-mode|tr-lang/);
  assert.doesNotMatch(appSrc, /btnLyricsMode|updateLyricsModeButton|state\.trLang|eclipse_tr_lang/);
  assert.match(appSrc, /lyricsMode: 'word'/);
});
