// Pure JSON rule evaluator for Smart Playlists (no DOM/storage/Capacitor).
const DAY_MS = 86_400_000;

function matchesRule(track, rule, nowMs) {
  if (!track || typeof track !== 'object' || !rule || typeof rule !== 'object') return false;
  const { field, op, value } = rule;
  if (field === 'playCount') {
    const c = Number(track.playCount) || 0;
    const v = Number(value) || 0;
    if (op === '>') return c > v;
    if (op === '>=') return c >= v;
    if (op === '<') return c < v;
    if (op === '==') return c === v;
    return false;
  }
  if (field === 'lastPlayedAt' && op === 'withinDays') {
    const ts = Number(track.lastPlayedAt) || 0;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    return ts > 0 && (now - ts) <= (Number(value) || 0) * DAY_MS;
  }
  if (field === 'artist') {
    const a = String(track.artist || '').toLowerCase();
    const v = String(value || '').toLowerCase();
    if (op === 'includes') return Boolean(v && a.includes(v));
    if (op === 'equals') return a === v;
    return false;
  }
  if (field === 'liked' && op === 'equals') {
    return Boolean(track.liked) === Boolean(value);
  }
  return false;
}

function evaluateSmartPlaylist(tracks, rules, nowMs) {
  if (!Array.isArray(tracks) || !Array.isArray(rules) || !rules.length) return [];
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  return tracks.filter((t) => rules.every((r) => matchesRule(t, r, now)));
}

module.exports = {
  matchesRule,
  evaluateSmartPlaylist,
};
