const test = require('node:test');
const assert = require('node:assert/strict');
const { formatCount, parseVotes } = require('../mobile/ryd-core');

test('formatCount formats small, K, and M numbers safely', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(-5), '0');
  assert.equal(formatCount(500), '500');
  assert.equal(formatCount(1250), '1.3K');
  assert.equal(formatCount(1200000), '1.2M');
});

test('parseVotes extracts likes and dislikes or returns null on invalid input', () => {
  assert.equal(parseVotes(null), null);
  assert.equal(parseVotes({}), null);
  assert.deepEqual(parseVotes({ likes: 120, dislikes: 5 }), { likes: 120, dislikes: 5 });
});
