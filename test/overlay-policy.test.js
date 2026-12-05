const test = require('node:test');
const assert = require('node:assert/strict');
const { VENDORS_WITH_OWN_ISLAND, decideOverlay } = require('../mobile/overlay-policy.js');

const base = {
  sdk: 34,
  vendor: 'google',
  hasCutout: true,
  landscape: false,
  hasPermission: true,
  setting: 'on',
  playing: true,
  appForeground: false,
  pausedForMs: 0,
};

test('exports VENDORS_WITH_OWN_ISLAND', () => {
  assert.deepEqual(VENDORS_WITH_OWN_ISLAND, ['vivo', 'oplus', 'xiaomi']);
});

test('all 11 decision branches and priority order', () => {
  assert.deepEqual(decideOverlay({ ...base, sdk: 27 }), { show: false, reason: 'unsupported-sdk', locked: true });
  assert.deepEqual(decideOverlay({ ...base, sdk: 36, vendor: 'vivo' }), { show: false, reason: 'android16', locked: true });
  assert.deepEqual(decideOverlay({ ...base, vendor: 'vivo', setting: 'off' }), { show: false, reason: 'vendor-island', locked: true });
  assert.deepEqual(decideOverlay({ ...base, vendor: 'VIVO' }), { show: false, reason: 'vendor-island', locked: true });
  assert.deepEqual(decideOverlay({ ...base, vendor: 'other', setting: 'off' }), { show: false, reason: 'off', locked: false });
  assert.deepEqual(decideOverlay({ ...base, setting: 'bogus' }), { show: false, reason: 'off', locked: false });
  assert.deepEqual(decideOverlay({ ...base, hasPermission: false }), { show: false, reason: 'no-permission', locked: false });
  assert.deepEqual(decideOverlay({ ...base, hasCutout: false }), { show: false, reason: 'no-cutout', locked: false });
  assert.deepEqual(decideOverlay({ ...base, landscape: true }), { show: false, reason: 'landscape', locked: false });
  assert.deepEqual(decideOverlay({ ...base, appForeground: true }), { show: false, reason: 'app-foreground', locked: false });
  assert.deepEqual(decideOverlay({ ...base, playing: false, pausedForMs: 60001 }), { show: false, reason: 'paused-too-long', locked: false });
  assert.deepEqual(decideOverlay({ ...base, playing: false, pausedForMs: 60000 }), { show: true, reason: 'ok-paused', locked: false });
  assert.deepEqual(decideOverlay({ ...base }), { show: true, reason: 'ok', locked: false });
});

test('missing or null input does not throw and defaults safely', () => {
  assert.deepEqual(decideOverlay(), { show: false, reason: 'unsupported-sdk', locked: true });
  assert.deepEqual(decideOverlay({}), { show: false, reason: 'unsupported-sdk', locked: true });
});
