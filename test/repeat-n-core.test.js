const test = require('node:test');
const assert = require('node:assert/strict');
const { createRepeatNCounter } = require('../mobile/repeat-n-core');

test('createRepeatNCounter repeats N-1 times after first play then advances', () => {
  const c = createRepeatNCounter(3);
  assert.equal(c.remaining(), 3);
  assert.equal(c.onTrackEnd(), true);
  assert.equal(c.remaining(), 2);
  assert.equal(c.onTrackEnd(), true);
  assert.equal(c.remaining(), 1);
  assert.equal(c.onTrackEnd(), false);
  assert.equal(c.remaining(), 0);
});
