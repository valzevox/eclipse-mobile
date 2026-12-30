// The Lunar New Year theme's rules (features/holiday.js): when it is on, when the popup shows, when blossoms fall.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../src/renderer/features/holiday');

const day = (y, m, d) => new Date(y, m - 1, d, 12);
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('the season runs from 40 days before Tet to the 15th day and keeps one name across New Year', () => {
  assert.deepEqual([day(2026, 12, 27), day(2026, 12, 28), day(2027, 1, 1), day(2027, 2, 6), day(2027, 2, 20), day(2027, 2, 21), day(2027, 7, 1), day(2027, 12, 17)].map(H.season), [0, 2027, 2027, 2027, 2027, 0, 0, 2028]);
});

test('every date in the table is the day of the new moon in Vietnam', () => {
  // mean new moon and its largest terms (Meeus, Astronomical Algorithms, chapter 49)
  const rad = Math.PI / 180;
  const newMoon = (k) => {
    const t = k / 1236.85;
    const e = 1 - 0.002516 * t;
    const m = (2.5534 + 29.1053567 * k) * rad;
    const mm = (201.5643 + 385.81693528 * k) * rad;
    const f = (160.7108 + 390.67050284 * k) * rad;
    const om = (124.7746 - 1.56375588 * k) * rad;
    return 2451550.09766 + 29.530588861 * k + 0.00015437 * t * t - 0.4072 * Math.sin(mm) + 0.17241 * e * Math.sin(m) + 0.01608 * Math.sin(2 * mm)
      + 0.01039 * Math.sin(2 * f) + 0.00739 * e * Math.sin(mm - m) - 0.00514 * e * Math.sin(mm + m) + 0.00208 * e * e * Math.sin(2 * m) - 0.00111 * Math.sin(mm - 2 * f) - 0.00017 * Math.sin(om);
  };
  for (const [year, [month, date]] of Object.entries(H.TET)) {
    const want = Date.UTC(+year, month - 1, date);
    const k = Math.round((want / 864e5 + 2440587.5 - 2451550.09766) / 29.530588861);
    // terrestrial time runs about 75 s ahead of the clock; Vietnam is UTC+7
    const there = new Date((newMoon(k) - 2440587.5) * 864e5 - 75e3 + 7 * 36e5);
    assert.equal(there.toISOString().slice(0, 10), new Date(want).toISOString().slice(0, 10));
  }
});

test('on by itself in the season, off for good once switched off', () => {
  assert.equal(H.isOn(null, day(2027, 1, 15)), true);
  assert.equal(H.isOn(null, day(2027, 3, 1)), false);
  assert.equal(H.isOn('off', day(2028, 1, 20)), false);
  assert.equal(H.isOn('on', day(2027, 7, 1)), true);
  // on again in the season ends with the season; in July it stays until switched off
  assert.equal(H.savedFor(true, day(2027, 1, 15)), null);
  assert.equal(H.savedFor(true, day(2027, 7, 1)), 'on');
  assert.equal(H.savedFor(false, day(2027, 1, 15)), 'off');
});

test('the popup shows on every app start in the season, never when the theme is off', () => {
  const d = day(2027, 1, 15);
  assert.equal(H.shouldAnnounce(null, false, d), true);
  assert.equal(H.shouldAnnounce(null, true, d), false);
  assert.equal(H.shouldAnnounce(null, false, day(2027, 7, 1)), false);
  assert.equal(H.shouldAnnounce('off', false, d), false);
  assert.equal(H.shouldAnnounce('on', false, day(2027, 7, 1)), false);
});

test('blossoms fall only where someone sees it and the phone can afford it', () => {
  const ok = { on: true, hidden: false, covered: false, perf: false, reduced: false, lowBattery: false };
  assert.equal(H.falling(ok), true);
  assert.equal(H.falling({ ...ok, on: false }), false);
  for (const k of ['hidden', 'covered', 'perf', 'reduced', 'lowBattery']) assert.equal(H.falling({ ...ok, [k]: true }), false, k);
});

test('weak phones start with fewer blossoms, and late frames end them', () => {
  assert.ok(H.petalCount({ cores: 4, memory: 2 }) < H.petalCount({ cores: 8, memory: 8 }));
  assert.equal(H.adapt(45, 34), 45);
  const steps = [];
  for (let n = 45; n > 0;) { n = H.adapt(n, 90); steps.push(n); }
  assert.deepEqual(steps, [22, 11, 0]);
});

test('blossoms fall, sway inside the screen and come back at the top', () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let f = H.makePetal(400, 800, rnd, true);
  let tops = 0;
  for (let i = 0; i < 6000; i++) {
    const n = H.movePetal(f, 0.033, 400, 800, rnd);
    if (n !== f) { tops++; assert.ok(n.y < 0); }
    f = n;
    assert.ok(f.y <= 815 && f.x >= 0 && f.x <= 400);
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
