const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { FX_PRESETS, fxPresetMatches } = new Function(`${read('src/renderer/modules/fx-ui.js')}; return { FX_PRESETS, fxPresetMatches };`)();

test('each Audio FX preset fits only its own slider values, and the first one switches everything off', () => {
  assert.ok(fxPresetMatches(FX_PRESETS[0], { reverb: 0, distortion: 0, echo: 0 }));
  FX_PRESETS.forEach((p) => {
    assert.equal(FX_PRESETS.filter((q) => fxPresetMatches(q, p)).length, 1, p.name);
    for (const k of ['reverb', 'distortion', 'echo']) assert.ok(p[k] >= 0 && p[k] <= 100);
  });
  assert.ok(!FX_PRESETS.some((p) => fxPresetMatches(p, { reverb: 60, distortion: 0, echo: 8 })));
});

test('the chips on the page stand in the order of the presets', () => {
  const names = [...read('src/renderer/index.html').matchAll(/fx-preset-chip">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(names, FX_PRESETS.map((p) => p.name));
});

test('the like and dislike counts use drawn icons, not emoji', () => {
  const src = read('mobile/ryd.js');
  assert.ok(!/\\uD83D|\u{1F44D}|\u{1F44E}/u.test(src));
  assert.match(src, /<svg/);
});
