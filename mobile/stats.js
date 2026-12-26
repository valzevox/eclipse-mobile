// Listening history & Year-in-Review runtime API using stats-core.
const { summarizeHistory } = require('./stats-core');

const KEY_HIST = 'eclipse_history';

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_HIST) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

module.exports = function stats() {
  if (typeof window === 'undefined') return;
  window.EclipseStats = {
    summarize: (year) => summarizeHistory(loadHistory(), year),
    recordPlay: (track) => {
      if (!track || !track.id) return;
      const list = loadHistory();
      list.unshift({
        id: track.id,
        title: track.title || '',
        artist: track.artist || '',
        durationSec: Number(track.duration) || 0,
        playedAt: Date.now(),
      });
      if (list.length > 5000) list.length = 5000;
      try { localStorage.setItem(KEY_HIST, JSON.stringify(list)); } catch {}
    },
  };
};
