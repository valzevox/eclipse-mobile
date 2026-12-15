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

const core = require('../mobile/smart-playlist-core');
const DAY = 86400000;
const NOW = 1_800_000_000_000;
const LIB = [
  { title: 'A', artist: 'One', playCount: 12, lastPlayedAt: NOW - DAY, addedAt: NOW - 200 * DAY, liked: true },
  { title: 'B', artist: 'Two', playCount: 3, lastPlayedAt: NOW - 90 * DAY, addedAt: NOW - 100 * DAY, liked: true },
  { title: 'C', artist: 'One, Three', playCount: 0, lastPlayedAt: 0, addedAt: NOW - 2 * DAY, liked: false },
  { title: 'D', artist: 'Four', playCount: 1, lastPlayedAt: NOW - 10 * DAY, addedAt: 0, liked: false },
];
const titles = (smart) => core.build(LIB, smart, NOW).songs.map((t) => t.title).join('');

test('the presets pick what their names say', () => {
  assert.equal(titles(core.PRESETS.top.smart), 'ABD');
  assert.equal(titles(core.PRESETS.rediscover.smart), 'B');
  assert.equal(titles(core.PRESETS.fresh.smart), 'C');
  assert.equal(titles(core.PRESETS.unheard.smart), 'C');
});

test('artists, orders and the limit', () => {
  assert.equal(titles({ artist: 'one' }), 'AC');
  assert.equal(titles({ artist: 'two, FOUR,' }), 'BD');
  assert.equal(titles({ order: 'title' }), 'ABCD');
  assert.equal(titles({ order: 'oldest' }), 'CBDA');
  const many = Array.from({ length: 60 }, (_, i) => ({ title: String(i), playCount: i }));
  const r = core.build(many, { limit: 25 }, NOW);
  assert.equal(r.songs.length, 25);
  assert.equal(r.total, 60);
  assert.equal(r.songs[0].title, '59');
});

test('rules from another device or a damaged save fall back to safe values', () => {
  assert.deepEqual(core.cleanSmart(null), core.DEFAULTS);
  assert.deepEqual(core.cleanSmart({ plays: '<b>', played: 'not:x', limit: 9999, order: 'zzz', liked: 'yes' }), core.DEFAULTS);
});
