const test = require('node:test');
const assert = require('node:assert/strict');
const { decideOverlay } = require('../mobile/overlay-policy.js');

const base = { sdk: 34, hasPermission: true, setting: 'on', playing: true, appForeground: false, pausedForMs: 0 };
const reason = (over) => { const r = decideOverlay({ ...base, ...over }); return `${r.show} ${r.reason}`; };

test('every reason, in order', () => {
  assert.equal(reason({ sdk: 25, setting: 'off' }), 'false unsupported-sdk');
  assert.equal(reason({ setting: 'off', hasPermission: false }), 'false off');
  assert.equal(reason({ setting: 'bogus' }), 'false off');
  assert.equal(reason({ hasPermission: false }), 'false no-permission');
  assert.equal(reason({ appForeground: true }), 'false app-foreground');
  assert.equal(reason({ playing: false, pausedForMs: 60001 }), 'false paused-too-long');
  assert.equal(reason({ playing: false, pausedForMs: 60000 }), 'true ok-paused');
  assert.equal(reason({}), 'true ok');
});

test('no maker, Android version or missing camera hole locks it out', () => {
  for (const vendor of ['vivo', 'oplus', 'xiaomi', 'samsung', 'honor', 'other']) {
    for (const sdk of [26, 33, 35, 36, 37]) assert.equal(reason({ vendor, sdk, hasCutout: false }), 'true ok');
  }
});

test('nothing to go on: not shown, no error', () => {
  assert.equal(decideOverlay().show, false);
  assert.equal(decideOverlay({}).show, false);
});
