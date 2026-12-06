const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeHistory } = require('../mobile/stats-core');

test('summarizeHistory aggregates plays, duration, top tracks/artists, and monthly counts', () => {
  const y26 = Date.UTC(2026, 2, 10);
  const y25 = Date.UTC(2025, 11, 1);
  const history = [
    { id: '1', title: 'S1', artist: 'A1', durationSec: 200, playedAt: y26 },
    { id: '1', title: 'S1', artist: 'A1', durationSec: 200, playedAt: y26 + 1000 },
    { id: '2', title: 'S2', artist: 'A2', durationSec: 150, playedAt: y26 + 2000 },
    { id: '3', title: 'S3', artist: 'A3', durationSec: 300, playedAt: y25 },
  ];
  const res = summarizeHistory(history, 2026);
  assert.equal(res.totalPlays, 3);
  assert.equal(res.totalSec, 550);
  assert.equal(res.topTracks[0].id, '1');
  assert.equal(res.topTracks[0].count, 2);
  assert.equal(res.topArtists[0].artist, 'A1');
  assert.equal(res.byMonth[2], 3);
});
