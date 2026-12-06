const test = require('node:test');
const assert = require('node:assert/strict');
const { loudnessDbToGainMb } = require('../mobile/replaygain-core');

test('loudnessDbToGainMb converts loudnessDb to clamped millibels', () => {
  assert.equal(loudnessDbToGainMb(null), 0);
  assert.equal(loudnessDbToGainMb(-5), 500);
  assert.equal(loudnessDbToGainMb(3), -300);
  assert.equal(loudnessDbToGainMb(-20), 1200);
  assert.equal(loudnessDbToGainMb(20), -1500);
});
