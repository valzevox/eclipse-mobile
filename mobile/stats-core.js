// Pure listening-history aggregator for Stats & Year-in-Review (no DOM/storage/Capacitor).
function summarizeHistory(history, year) {
  const byMonth = new Array(12).fill(0);
  const trackMap = new Map();
  const artistMap = new Map();
  let totalPlays = 0;
  let totalSec = 0;

  if (!Array.isArray(history)) {
    return { totalPlays: 0, totalSec: 0, topTracks: [], topArtists: [], byMonth };
  }

  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (!item || typeof item !== 'object') continue;
    const ts = Number(item.playedAt) || 0;
    if (year) {
      if (!ts) continue;
      const d = new Date(ts);
      if (d.getUTCFullYear() !== year) continue;
      byMonth[d.getUTCMonth()] += 1;
    } else if (ts) {
      byMonth[new Date(ts).getUTCMonth()] += 1;
    }

    totalPlays += 1;
    totalSec += Math.max(0, Number(item.durationSec) || 0);

    const id = String(item.id || item.title || '');
    if (id) {
      const prev = trackMap.get(id) || { id, title: item.title || '', artist: item.artist || '', count: 0 };
      prev.count += 1;
      trackMap.set(id, prev);
    }
    const artist = String(item.artist || '').trim();
    if (artist) {
      artistMap.set(artist, (artistMap.get(artist) || 0) + 1);
    }
  }

  const topTracks = Array.from(trackMap.values()).sort((a, b) => b.count - a.count).slice(0, 10);
  const topArtists = Array.from(artistMap.entries())
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return { totalPlays, totalSec, topTracks, topArtists, byMonth };
}

module.exports = { summarizeHistory };
