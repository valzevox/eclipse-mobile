const test = require('node:test');
const assert = require('node:assert/strict');
const { buildListenPayload } = require('../mobile/listenbrainz-core');

test('buildListenPayload builds playing_now and single payloads and rejects missing metadata', () => {
  assert.equal(buildListenPayload('playing_now', { title: '', artist: 'A' }), null);
  assert.deepEqual(buildListenPayload('playing_now', { title: 'Song', artist: 'Artist' }), {
    listen_type: 'playing_now',
    payload: [{ track_metadata: { artist_name: 'Artist', track_name: 'Song' } }],
  });
  assert.deepEqual(buildListenPayload('single', { title: 'Song', artist: 'Artist' }, 1700000000), {
    listen_type: 'single',
    payload: [{ listened_at: 1700000000, track_metadata: { artist_name: 'Artist', track_name: 'Song' } }],
  });
});
