// Pure Return YouTube Dislike vote parser and counter formatter (no DOM/storage/Capacitor).
function formatCount(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '0';
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.floor(v));
}

function parseVotes(json) {
  if (!json || typeof json !== 'object') return null;
  const likes = Number(json.likes);
  const dislikes = Number(json.dislikes);
  if (!Number.isFinite(likes) || !Number.isFinite(dislikes)) return null;
  return { likes: Math.max(0, Math.floor(likes)), dislikes: Math.max(0, Math.floor(dislikes)) };
}

module.exports = {
  formatCount,
  parseVotes,
};
