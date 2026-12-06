const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesRule, evaluateSmartPlaylist } = require('../mobile/smart-playlist-core');

test('matchesRule evaluates playCount, withinDays, artist, and liked', () => {
  const now = 1_700_000_000_000;
  const track = {
    id: '1',
    artist: 'Aimer',
    playCount: 15,
    lastPlayedAt: now - 5 * 86400_000,
    liked: true,
  };
  assert.equal(matchesRule(track, { field: 'playCount', op: '>', value: 10 }, now), true);
  assert.equal(matchesRule(track, { field: 'playCount', op: '>', value: 20 }, now), false);
  assert.equal(matchesRule(track, { field: 'lastPlayedAt', op: 'withinDays', value: 30 }, now), true);
  assert.equal(matchesRule(track, { field: 'lastPlayedAt', op: 'withinDays', value: 2 }, now), false);
  assert.equal(matchesRule(track, { field: 'artist', op: 'includes', value: 'aim' }, now), true);
  assert.equal(matchesRule(track, { field: 'liked', op: 'equals', value: true }, now), true);
});

test('evaluateSmartPlaylist filters tracks matching all rules', () => {
  const now = 1_700_000_000_000;
  const tracks = [
    { id: '1', artist: 'Aimer', playCount: 12, liked: true },
    { id: '2', artist: 'Aimer', playCount: 3, liked: true },
    { id: '3', artist: 'Yoasobi', playCount: 20, liked: false },
  ];
  const res = evaluateSmartPlaylist(tracks, [
    { field: 'playCount', op: '>', value: 10 },
    { field: 'liked', op: 'equals', value: true },
  ], now);
  assert.deepEqual(res.map((t) => t.id), ['1']);
});
