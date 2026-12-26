// Eclipse's own island is offered where the phone's island does not take Eclipse (mobile/own-island.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { wantsOwnIsland, phoneName } = require('../mobile/own-island.js');
const { WORDS, nativeWords } = require('../mobile/native-words.js');

const javaDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel');
const java = (f) => fs.readFileSync(path.join(javaDir, f), 'utf8').replace(/\r\n/g, '\n');

test('vivo: refused, or no island yet', () => {
  assert.equal(wantsOwnIsland({ vendor: 'vivo', sdk: 36, supported: true, refused: true }), true);
  assert.equal(wantsOwnIsland({ vendor: 'vivo', sdk: 34, supported: false }), true);
  assert.equal(wantsOwnIsland({ vendor: 'vivo', sdk: 36, supported: true, refused: false }), false);
});

test('other makers: where nothing shows the song by itself', () => {
  for (const vendor of ['oplus', 'huawei', 'honor', 'transsion', 'motorola', 'google', 'other']) {
    assert.equal(wantsOwnIsland({ vendor, sdk: 33, supported: false }), true, vendor);
    assert.equal(wantsOwnIsland({ vendor, sdk: 36, supported: true }), false, vendor);
  }
  for (const vendor of ['samsung', 'xiaomi']) assert.equal(wantsOwnIsland({ vendor, sdk: 34, supported: false }), false, vendor);
  assert.equal(wantsOwnIsland({ vendor: 'other', sdk: 25, supported: false }), false, 'Android 7 cannot draw it');
  assert.equal(wantsOwnIsland(), false);
});

test('the phone is called what its owner calls it', () => {
  assert.equal(phoneName({ vendor: 'vivo', brand: 'iQOO' }), 'iQOO');
  assert.equal(phoneName({ vendor: 'vivo', brand: 'iqoo' }), 'iQOO');
  assert.equal(phoneName({ vendor: 'vivo', brand: 'VIVO' }), 'vivo');
  assert.equal(phoneName({ vendor: 'oplus', brand: 'realme' }), 'realme');
  assert.equal(phoneName({ vendor: 'transsion', brand: 'infinix' }), 'Infinix');
  assert.equal(phoneName({ vendor: 'google', brand: 'google' }), 'Google');
  assert.equal(phoneName({}), '');
});

test('a refusal is remembered for this version of Eclipse and of the phone, not forever', () => {
  const p = java('MediaControlsPlugin.java');
  assert.match(p, /refusedBefore\(ctx\)\) vivoWay = VIVO_LIVE/);
  assert.match(p, /Build\.DISPLAY \+ "\|" \+ app/);
  assert.match(p, /rememberRefusal\(getContext\(\)\);\n\s*notifyListeners\("islandRefused"/);
});

test('allowed in the settings of the phone and straight home: the page hears about it', () => {
  assert.match(java('MediaControlsPlugin.java'), /notifyListeners\("overlayAllowed"/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'mobile', 'media-controls.js'), 'utf8'), /addListener\('overlayAllowed', update\)/);
});

test('every word Java asks for is one the page translates', () => {
  const asked = fs.readdirSync(javaDir).flatMap((f) => [...java(f).matchAll(/Words\.get\([\w()]+, ((?:[^()"]|"(?:[^"\\]|\\.)*")+)\)/g)])
    .flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
  assert.ok(asked.length > 12);
  for (const w of asked) assert.ok(WORDS.includes(w), w);
});

test('only finished translations are handed over, and English takes them all back', () => {
  const vi = nativeWords({ lang: 'vi', T: (s) => (s === 'Next' ? 'Bài sau' : s) });
  assert.deepEqual(vi, { Next: 'Bài sau' });
  assert.equal(Object.keys(nativeWords({ lang: 'en', T: (s) => s })).length, WORDS.length);
});
