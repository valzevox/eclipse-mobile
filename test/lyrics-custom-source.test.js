'use strict';
// S4a: saving your own lyrics for one song must not switch every song to the "Custom" source
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');
function extractFn(name, src) {
  const m = new RegExp(`^([ ]*)(?:async )?function ${name}\\(`, 'm').exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  const end = src.indexOf(`\n${m[1]}}\n`, m.index);
  return src.slice(m.index, end + m[1].length + 2);
}
function load(store) {
  const ctx = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
  vm.createContext(ctx);
  vm.runInContext(extractFn('releaseStuckCustomSource', appSrc) + extractFn('lyricsSourcePref', appSrc), ctx);
  return ctx;
}

test('saving lyrics by hand or by tapping along leaves the lyrics source alone', () => {
  for (const fn of ['saveCustomLyrics', 'saveSyncAndExit']) {
    assert.doesNotMatch(extractFn(fn, appSrc), /eclipse_lyrics_source/, fn);
  }
});

test('a phone left on "Custom" goes back to LRCLIB, every time', () => {
  const store = { eclipse_lyrics_source: 'custom' };
  const c = load(store);
  assert.equal(c.lyricsSourcePref(), 'lrclib');
  assert.equal(store.eclipse_lyrics_source, 'lrclib');
  store.eclipse_lyrics_source = 'custom';
  assert.equal(c.lyricsSourcePref(), 'lrclib');
});

test('"Custom" is neither in the source cycle nor in the Settings list', () => {
  const m = /(?:const )?LYRICS_SOURCES = \[([^\]]*)\]/.exec(appSrc);
  assert.ok(m);
  assert.doesNotMatch(m[1], /custom/);
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  const menu = html.slice(html.indexOf('id="lyrics-source-menu"'), html.indexOf('</div>', html.indexOf('id="lyrics-source-menu"')));
  assert.doesNotMatch(menu, /data-value="custom"/);
});

test('cycling the source reads it through the fix, so it never starts from "Custom"', () => {
  // the cycle button's handler (modules/core/lyrics-core.js since the 2026-12-22 split)
  const i = appSrc.indexOf('btnCycleSource.addEventListener(');
  assert.ok(i > 0);
  assert.match(appSrc.slice(i, i + 400), /const cur = lyricsSourcePref\(\);\s*const idx = LYRICS_SOURCES\.indexOf\(cur\)/);
});

test('any other source is never touched', () => {
  const store = { eclipse_lyrics_source: 'netease' };
  assert.equal(load(store).lyricsSourcePref(), 'netease');
  assert.equal(load({}).lyricsSourcePref(), 'lrclib');
});

test('the source list in Settings is fixed before it is shown', () => {
  const i = appSrc.indexOf("wireSettingDropdown('lyrics-source'");
  assert.match(appSrc.slice(i - 200, i), /releaseStuckCustomSource\(\);/);
});
