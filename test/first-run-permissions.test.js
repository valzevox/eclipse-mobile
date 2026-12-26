// First-run permission step on Android (2026-12-22): overlay in index.html (welcome.html is desktop only).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { shouldShowPermIntro, permRows } = require('../src/renderer/features/first-run-permissions.js');

test('only on a fresh Android install', () => {
  assert.equal(shouldShowPermIntro({ platform: 'android' }), true);
  assert.equal(shouldShowPermIntro({ platform: 'ios' }), false);
  assert.equal(shouldShowPermIntro({ platform: 'web' }), false);
  assert.equal(shouldShowPermIntro({ platform: 'android', done: true }), false);
  assert.equal(shouldShowPermIntro({ platform: 'android', ranBefore: true }), false);
});

test('rows: notifications, install unknown apps, background, each with a reason', () => {
  const rows = permRows({ notify: true, install: false, background: null });
  assert.deepEqual(rows.map((r) => r.key), ['notify', 'install', 'background']);
  assert.equal(rows[0].allowed, true);
  assert.equal(rows[1].allowed, false);
  for (const r of rows) assert.ok(r.reason.length > 10);
});

test('wired: loaded by index.html, reuses the updater permission, refreshes on return, skip saves', () => {
  const dir = path.join(__dirname, '..', 'src', 'renderer');
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /features\/first-run-permissions\.js/);
  const src = fs.readFileSync(path.join(dir, 'features', 'first-run-permissions.js'), 'utf8');
  assert.match(src, /updater\.openPermission\(\)/);
  assert.match(src, /visibilitychange', onBack/);
  assert.match(src, /localStorage\.setItem\(DONE, '1'\)/);
  assert.match(src, /min-height:44px/);
});
