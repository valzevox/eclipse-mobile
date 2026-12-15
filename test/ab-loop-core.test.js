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

const { setPoint, msUntilB, removeBookmark } = require('../mobile/ab-loop-core');

test('setPoint keeps a valid loop and drops the other end when they cross', () => {
  let r = setPoint(null, 'a', 10);
  assert.deepEqual(r, { a: 10, b: null });
  r = setPoint(r, 'b', 20, 200);
  assert.deepEqual(r, { a: 10, b: 20 });
  assert.deepEqual(setPoint(r, 'a', 30), { a: 30, b: null });
  assert.deepEqual(setPoint(r, 'b', 5, 200), { a: null, b: 5 });
  assert.deepEqual(setPoint(r, 'b', 200, 200), { a: 10, b: 199.7 }, 'the song must not end before B');
  assert.deepEqual(setPoint(r, 'a', -3), { a: 0, b: 20 });
});

test('the timer to B only starts close to it and follows the speed', () => {
  assert.equal(msUntilB(10, 20, 1), null);
  assert.equal(msUntilB(19.8, 20, 1), 200);
  assert.equal(msUntilB(19, 20, 2), 500);
  assert.equal(msUntilB(20.1, 20, 1), null);
});

test('removeBookmark takes out one spot', () => {
  assert.deepEqual(removeBookmark([{ time: 1, label: '' }, { time: 5, label: 'x' }], 1), [{ time: 5, label: 'x' }]);
  assert.deepEqual(removeBookmark(undefined, 1), []);
});
