'use strict';
// What the page keeps in memory on a phone (measured on MuMu 2026-12-23).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test("the Home glow is a plain gradient: a blurred layer that wide, kept ready, also gave every row above it a layer", () => {
  const css = read('src/renderer/styles.css');
  const rule = css.match(/\n\.home-ambient-layer \{([^}]*)\}/)[1];
  assert.doesNotMatch(rule, /filter|will-change/);
  const src = read('src/renderer/modules/theme.js');
  const body = src.slice(src.indexOf('function ambientGlow'), src.indexOf('async function setHomeAmbient'));
  const glow = new Function(`${body}; return ambientGlow;`)();
  assert.match(glow('rgb(96, 32, 160)', '28% 35%'), /^radial-gradient\(circle 550px at 28% 35%, rgba\(\d+, \d+, \d+, 0\.73\) 0%.*rgba\(\d+, \d+, \d+, 0\) 84%\)$/);
  assert.match(glow('', '0% 0%'), /rgba\(/, 'no color: still a gradient');
});

test('the font is asked for once (two style sheets meant every weight in memory twice)', () => {
  const asked = (read('src/renderer/index.html') + read('src/renderer/styles.css')).match(/fonts\.googleapis\.com\/css2[^"')]*/g);
  assert.strictEqual(asked.length, 1);
  assert.match(asked[0], /wght@400;500;600;700/);
});

test('scripts in www/ are plain ASCII: one other letter doubles the memory of the whole text', () => {
  const www = path.join(__dirname, '../www');
  for (const f of fs.readdirSync(www, { recursive: true })) {
    if (!/\.js$/.test(f) || /^assets/.test(f)) continue;
    assert.ok(!/[^\x00-\x7f]/.test(fs.readFileSync(path.join(www, f), 'utf8')), f);
  }
});

test('the blurred cover behind the app is blurred once, small, not by the phone on every layer', () => {
  const css = read('src/renderer/styles.css');
  assert.doesNotMatch(css.match(/\n\.cover-bg-layer \{([^}]*)\}/)[1], /filter|will-change/);
  const src = read('src/renderer/modules/theme.js');
  const soft = new Function(`${src.slice(src.indexOf('function softPixels'), src.indexOf('// The cover, already blurred'))}; return softPixels;`)();
  const w = 48, h = 80;
  const flat = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < flat.length; i += 4) flat.set([100, 100, 100, 255], i);
  const out = soft(flat, w, h, 7, 1.3);
  const at = (x, y) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  assert.deepStrictEqual(at(24, 40), [100, 100, 100, 255], 'one color stays that color');
  assert.ok(Math.abs(at(0, 40)[3] - 135) < 8, 'fades out at the edge like the CSS blur');
  // half black, half white: a slow change, no edge left
  for (let i = 0; i < flat.length; i += 4) flat.set((i / 4) % w < 24 ? [0, 0, 0] : [255, 255, 255], i);
  const row = soft(flat, w, h, 7, 1.3);
  for (let x = 1; x < w; x++) assert.ok(Math.abs(row[(40 * w + x) * 4] - row[(40 * w + x - 1) * 4]) < 22);
});

test('buttons, cards and rows share the page\'s layer', () => {
  const css = (read('src/renderer/styles.css') + read('mobile/mobile.css')).replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!/(^|[\s,])(button|\.track-row|\.mix-card|\.pill-btn|\.btn-icon-pill|\.hero-slide-card)\s*(,|$)/.test(m[1].trim())) continue;
    assert.doesNotMatch(m[2], /translateZ|backface-visibility|will-change:[^;]*transform/, m[1].trim().slice(0, 80));
  }
});
