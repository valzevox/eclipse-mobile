// Pure ListenBrainz scrobble payload builder (no DOM/storage/Capacitor).
function buildListenPayload(type, track, listenedAtSec) {
  if (!track || typeof track !== 'object') return null;
  const title = String(track.title || '').trim();
  const artist = String(track.artist || '').trim();
  if (!title || !artist) return null;

  const entry = {
    track_metadata: {
      artist_name: artist,
      track_name: title,
    },
  };
  if (type === 'single') {
    entry.listened_at = Number.isFinite(listenedAtSec) ? Math.floor(listenedAtSec) : Math.floor(Date.now() / 1000);
  }
  return {
    listen_type: type === 'single' ? 'single' : 'playing_now',
    payload: [entry],
  };
}

module.exports = { buildListenPayload };
