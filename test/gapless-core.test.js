const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PRELOAD_WINDOW_SEC,
  shouldPreloadNext,
  canHandover,
} = require('../mobile/gapless-core');

test('exports PRELOAD_WINDOW_SEC = 20', () => {
  assert.equal(PRELOAD_WINDOW_SEC, 20);
});

test('shouldPreloadNext triggers only inside 20s window when enabled and not yet preloaded', () => {
  assert.equal(shouldPreloadNext({ currentTime: 10, duration: 100, enabled: true, preloadedId: '', nextTrackId: 't2' }), false);
  assert.equal(shouldPreloadNext({ currentTime: 85, duration: 100, enabled: false, preloadedId: '', nextTrackId: 't2' }), false);
  assert.equal(shouldPreloadNext({ currentTime: 85, duration: 100, enabled: true, preloadedId: 't2', nextTrackId: 't2' }), false);
  assert.equal(shouldPreloadNext({ currentTime: 85, duration: 100, enabled: true, preloadedId: '', nextTrackId: 't2' }), true);
});

test('canHandover requires matching preloadedId and readyState >= 2', () => {
  assert.equal(canHandover({ preloadedId: 't2', nextTrackId: 't2', readyState: 1 }), false);
  assert.equal(canHandover({ preloadedId: 't1', nextTrackId: 't2', readyState: 4 }), false);
  assert.equal(canHandover({ preloadedId: 't2', nextTrackId: 't2', readyState: 2 }), true);
});
