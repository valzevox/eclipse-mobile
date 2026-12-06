const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SEC,
  clampCrossfadeSec,
  crossfadeGains,
} = require('../mobile/crossfade-core');

test('clampCrossfadeSec clamps between 3 and 8, or 0 when off', () => {
  assert.equal(DEFAULT_SEC, 4);
  assert.equal(clampCrossfadeSec(0), 0);
  assert.equal(clampCrossfadeSec(1), 3);
  assert.equal(clampCrossfadeSec(5), 5);
  assert.equal(clampCrossfadeSec(20), 8);
});

test('crossfadeGains returns equal-power gains across 0..1', () => {
  const start = crossfadeGains(0);
  assert.equal(start.outGain, 1);
  assert.equal(start.inGain, 0);

  const mid = crossfadeGains(0.5);
  assert.ok(Math.abs(mid.outGain * mid.outGain + mid.inGain * mid.inGain - 1) < 1e-9);

  const end = crossfadeGains(1);
  assert.ok(end.outGain < 1e-9);
  assert.equal(end.inGain, 1);
});
