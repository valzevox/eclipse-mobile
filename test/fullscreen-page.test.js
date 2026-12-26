'use strict';
// Fullscreen page: moving background, names, covers and layout (2026-12-23).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { readAppSource } = require('./helpers/app-source.js');
const canvas = require('../src/renderer/features/canvas-bg.js');
const lyricsMatch = require('../src/shared/lyrics-match.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '');
const app = readAppSource().replace(/\r/g, '');
const css = read('src/renderer/styles.css');
const html = read('src/renderer/index.html');

function load(name) {
  const m = app.match(new RegExp(`^( *)function ${name}\\([\\s\\S]*?^\\1\\}`, 'm'));
  assert.ok(m, name);
  return vm.runInNewContext(`(${m[0].trim()})`, { window: { EclipseLyricsMatch: lyricsMatch } });
}

test('the one background layer goes to the page on screen, the own picture of a song keeps its place', () => {
  assert.equal(canvas.canvasHost({ tv: false }), 'right-panel');
  assert.equal(canvas.canvasHost({ tv: true, ownArt: false }), 'tv-karaoke');
  assert.equal(canvas.canvasHost({ tv: true, ownArt: true }), '');
  assert.match(app, /classList\.add\('tvk-open'\)/);
  assert.match(app, /classList\.remove\('tvk-open'\)/);
  assert.match(read('mobile/mobile.css'), /:is\(#right-panel, #tv-karaoke\) > \.np-canvas \{/);
});

test('the song name is not cut off behind the artist and "official" words', () => {
  const names = (title, artist) => { const n = load('fullscreenNames')({ title, artist }); return [n.title, n.artist]; };
  assert.deepEqual(names('SƠN TÙNG M-TP | CHÚNG TA CỦA TƯƠNG LAI | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official'), ['CHÚNG TA CỦA TƯƠNG LAI', 'SƠN TÙNG M-TP']);
  assert.deepEqual(names('Bạc Phận (Remix)', 'Jack'), ['Bạc Phận (Remix)', 'Jack']);
  assert.deepEqual(names('Come My Way | Lofi Version', 'X'), ['Come My Way | Lofi Version', 'X']);
  assert.deepEqual(names('Espresso', 'Sabrina Carpenter'), ['Espresso', 'Sabrina Carpenter']);
  assert.deepEqual(names('', ''), ['', '']);
});

test('small covers are asked for in a size that fills the screen', () => {
  const big = load('bigCoverUrl');
  assert.equal(big('https://i.ytimg.com/vi/abc/mqdefault.jpg'), 'https://i.ytimg.com/vi/abc/hq720.jpg');
  assert.equal(big('https://yt3.googleusercontent.com/xyz=w60-h60-l90-rj'), 'https://yt3.googleusercontent.com/xyz=w720-h720-l90-rj');
  assert.equal(big('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(big(''), '');
});

test('every button of the page is there once, below the phone\'s status bar', () => {
  for (const id of ['btn-close-tv-karaoke', 'btn-tvk-settings', 'btn-tvk-canvas', 'btn-tvk-fav', 'btn-tvk-shuffle', 'btn-tvk-prev', 'btn-tvk-play', 'btn-tvk-next', 'btn-tvk-repeat', 'tvk-seek-slider', 'tv-cover', 'tvk-output']) {
    assert.equal(html.split(`id="${id}"`).length, 2, id);
  }
  assert.match(css, /--tv-top: calc\(var\(--safe-top, 0px\) \+ 8px\)/);
  assert.match(css, /\.tv-karaoke-close \{[^}]*width: 44px;\s*height: 44px;/);
  assert.match(css, /@media \(min-aspect-ratio: 1\/1\) \{\s*\.tv-karaoke-layout/);
});

test('a playing clip is opaque: the cover behind it must not show through as a haze', () => {
  const m = read('mobile/mobile.css').match(/\.np-canvas\.has-video \.canvas-video-bg \{ opacity: ([\d.]+); \}/g);
  assert.deepEqual(m, ['.np-canvas.has-video .canvas-video-bg { opacity: 1; }']);
  assert.match(read('mobile/mobile.css'), /#tv-karaoke > \.np-canvas\.has-video::after \{ content: none; \}/, 'no shade over a playing clip');
  assert.match(read('mobile/mobile.css'), /body:not\(\.np-queue\) #right-panel > \.np-canvas\.has-video::after \{ content: none; \}/, 'nor on Now Playing');
});

test('a cover that does not load is replaced, then hidden, never shown broken', () => {
  const src = read('src/renderer/modules/lyrics.js').replace(/\r\n/g, '\n');
  const fn = /function fullscreenCoverFailed[\s\S]*?\n}\n/.exec(src)[0];
  const failed = new Function('state', fn + 'return fullscreenCoverFailed;')({ currentTrack: { id: 'abcdefghijk', thumbnail: 'https://a/dead.jpg' } });
  const img = { src: 'https://a/dead.jpg', style: {} };
  failed(img);
  assert.equal(img.src, 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  failed(img);
  assert.equal(img.style.display, 'none');
});

test('lines not sung yet fade with their distance, with a clip behind them too', () => {
  assert.match(read('src/renderer/styles.css'), /\.tv-karaoke-content \.lyric-line:not\(\.active\) \{ opacity: max\(\.2, calc\(\.5 - var\(--dist/);
  assert.doesNotMatch(read('mobile/mobile.css'), /#tv-karaoke \.lyric-line:not\(\.active\) \{ opacity/, 'one flat brightness made them as bold as the line being sung');
});

test('no settings button on the fullscreen page', () => {
  const video = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/renderer/mv/video.css'), 'utf8');
  assert.match(video, /#btn-tvk-settings \{ visibility: hidden; \}/);
  assert.match(video, /body\.mv-on #btn-tvk-settings \{ display: none; \}/);
});

test('the size of the video can be chosen on the fullscreen page', () => {
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/renderer', f), 'utf8');
  const page = read('features/video-page.js');
  assert.match(page, /id="btn-mv-size-tv"/);
  assert.match(page, /'btn-mv-size', 'btn-mv-size-tv'\]\) if/);
  assert.match(read('mv/video.css'), /body\.mv-on \.tv-top \.mv-size:not\(:empty\) \{ display: block; \}/);
});

test('no lyrics while an MV plays: the big cover does not lie over the picture', () => {
  const rules = css.match(/^ *body[^{]*\.tv-karaoke\.tv-nolyrics \.(?:tv-cover|tv-info|tv-karaoke-layout) \{/gm);
  assert.equal(rules.length, 5);
  for (const r of rules) assert.match(r, /:(?:not|is)\(\.canvas-video, \.mv-on\)/, r);
});

test('a lyrics tool switched off does not go on looking switched on after the tap (phones keep :hover)', () => {
  const rules = css.match(/^.*\.lyrics-action-btn:hover[^{\n]*[{,]$/gm).filter((r) => !/\.preset-chip/.test(r));
  assert.ok(rules.length >= 3);
  for (const r of rules) assert.match(r, /^:where\(html:not\(\.is-mobile\)\) /, r);
});
