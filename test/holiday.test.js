// The Christmas theme's rules (features/holiday.js): when it is on, when the popup shows, when it snows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../src/renderer/features/holiday');

const day = (y, m, d) => new Date(y, m - 1, d, 12);
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('the season runs from December 1 to January 6 and keeps one name across New Year', () => {
  assert.deepEqual([day(2026, 11, 30), day(2026, 12, 1), day(2026, 12, 31), day(2027, 1, 6), day(2027, 1, 7), day(2026, 7, 1)].map(H.season), [0, 2026, 2026, 2026, 0, 0]);
});

test('on by itself in the season, off for good once switched off', () => {
  assert.equal(H.isOn(null, day(2026, 12, 15)), true);
  assert.equal(H.isOn(null, day(2027, 2, 1)), false);
  assert.equal(H.isOn('off', day(2027, 12, 24)), false);
  assert.equal(H.isOn('on', day(2026, 7, 1)), true);
  // on again in the season ends with the season; in July it stays until switched off
  assert.equal(H.savedFor(true, day(2026, 12, 15)), null);
  assert.equal(H.savedFor(true, day(2026, 7, 1)), 'on');
  assert.equal(H.savedFor(false, day(2026, 12, 15)), 'off');
});

test('the popup shows on every app start in the season, never when the theme is off', () => {
  const d = day(2026, 12, 15);
  assert.equal(H.shouldAnnounce(null, false, d), true);
  assert.equal(H.shouldAnnounce(null, true, d), false);
  assert.equal(H.shouldAnnounce(null, false, day(2027, 1, 3)), true);
  assert.equal(H.shouldAnnounce(null, false, day(2026, 7, 1)), false);
  assert.equal(H.shouldAnnounce('off', false, d), false);
  assert.equal(H.shouldAnnounce('on', false, day(2026, 7, 1)), false);
});

test('it snows only where someone sees it and the phone can afford it', () => {
  const ok = { on: true, hidden: false, covered: false, perf: false, reduced: false, lowBattery: false };
  assert.equal(H.snowing(ok), true);
  assert.equal(H.snowing({ ...ok, on: false }), false);
  for (const k of ['hidden', 'covered', 'perf', 'reduced', 'lowBattery']) assert.equal(H.snowing({ ...ok, [k]: true }), false, k);
});

test('weak phones start with fewer flakes, and late frames end the snow', () => {
  assert.ok(H.flakeCount({ cores: 4, memory: 2 }) < H.flakeCount({ cores: 8, memory: 8 }));
  assert.equal(H.adapt(45, 34), 45);
  const steps = [];
  for (let n = 45; n > 0;) { n = H.adapt(n, 90); steps.push(n); }
  assert.deepEqual(steps, [22, 11, 0]);
});

test('flakes fall, sway inside the screen and come back at the top', () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let f = H.makeFlake(400, 800, rnd, true);
  let tops = 0;
  for (let i = 0; i < 6000; i++) {
    const n = H.moveFlake(f, 0.033, 400, 800, rnd);
    if (n !== f) { tops++; assert.ok(n.y < 0); }
    f = n;
    assert.ok(f.y <= 809 && f.x >= 0 && f.x <= 400);
  }
  assert.ok(tops >= 2);
});

test('the switch is in Settings > Theme and the script is loaded', () => {
  const html = read('src', 'renderer', 'index.html');
  const theme = html.slice(html.indexOf('class="settings-section" data-cat="theme"'), html.indexOf('class="settings-section" data-cat="interface"'));
  assert.match(theme, /id="btn-holiday-theme"/);
  assert.match(html, /<script src="features\/holiday\.js">/);
  assert.match(read('src', 'renderer', 'ui', 'update-notifier.js'), /modalEl\.id = 'eclipse-update-modal'/);
});

test('the popup waits for what covers it and has a button to switch the theme off', () => {
  const js = read('src', 'renderer', 'features', 'holiday.js');
  assert.match(js, /if \(covered\(\)\) \{ setTimeout\(announce, 1000\); return; \}/);
  assert.match(js, /if \(!wait\) left -= /);
  assert.match(js, /holiday-toast-off" data-i18n>Turn off</);
});
