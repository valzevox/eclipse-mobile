const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldLoopBack, addBookmark } = require('../mobile/ab-loop-core');

test('shouldLoopBack returns A only when enabled, B > A, and currentTime >= B', () => {
  assert.equal(shouldLoopBack({ currentTime: 25, a: 10, b: 20, enabled: false }), null);
  assert.equal(shouldLoopBack({ currentTime: 15, a: 10, b: 20, enabled: true }), null);
  assert.equal(shouldLoopBack({ currentTime: 25, a: 20, b: 10, enabled: true }), null);
  assert.equal(shouldLoopBack({ currentTime: 20.1, a: 10, b: 20, enabled: true }), 10);
});

test('addBookmark inserts sorted and deduplicates within 0.5s', () => {
  let list = addBookmark([], 30, 'Chorus');
  list = addBookmark(list, 10, 'Intro');
  list = addBookmark(list, 10.2, 'Dup');
  assert.deepEqual(list, [
    { time: 10, label: 'Intro' },
    { time: 30, label: 'Chorus' },
  ]);
});
