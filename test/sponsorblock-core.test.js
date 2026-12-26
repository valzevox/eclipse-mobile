const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_CATEGORIES,
  segmentToSkip,
  parseSegments,
} = require('../mobile/sponsorblock-core');

test('exports DEFAULT_CATEGORIES', () => {
  assert.deepEqual(DEFAULT_CATEGORIES, ['sponsor', 'selfpromo', 'music_offtopic']);
});

test('segmentToSkip returns matching unskipped segment and ignores already skipped or ended', () => {
  const segments = [
    { UUID: 'u1', category: 'sponsor', segment: [10, 25] },
    { UUID: 'u2', category: 'selfpromo', segment: [40, 50] },
  ];
  const skipped = new Set();

  assert.equal(segmentToSkip(9.5, segments, skipped), null);

  const hit1 = segmentToSkip(12, segments, skipped);
  assert.deepEqual(hit1, { uuid: 'u1', category: 'sponsor', start: 10, end: 25 });

  skipped.add('u1');
  assert.equal(segmentToSkip(15, segments, skipped), null);

  // within 0.5s of end should not trigger
  assert.equal(segmentToSkip(49.6, segments, skipped), null);
  assert.deepEqual(segmentToSkip(45, segments, skipped), { uuid: 'u2', category: 'selfpromo', start: 40, end: 50 });
});

test('parseSegments filters invalid entries and unselected categories', () => {
  const raw = [
    { UUID: 'a', category: 'sponsor', segment: [5, 15] },
    { UUID: 'b', category: 'interaction', segment: [20, 30] },
    { UUID: 'c', category: 'music_offtopic', segment: [30, 25] }, // invalid: end <= start
  ];
  const parsed = parseSegments(raw, DEFAULT_CATEGORIES);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].UUID, 'a');
});
