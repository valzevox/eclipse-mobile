// Pure rule evaluator for Smart Playlists (no DOM/storage/Capacitor). A smart playlist is an ordinary playlist
// with `smart` (the choices of its editor, see DEFAULTS); rulesFor() turns them into rules, build() picks,
// orders and cuts the songs.
const DAY_MS = 86_400_000;

const DEFAULTS = { liked: false, artist: '', plays: '', played: '', added: '', order: 'plays', limit: 50 };
const ORDERS = ['plays', 'recent', 'oldest', 'added', 'title'];
const LIMITS = [25, 50, 100, 200];
const PRESETS = {
  top: { name: 'Most played', smart: { plays: '1', order: 'plays' } },
  rediscover: { name: 'Rediscover', smart: { liked: true, played: 'not:60', order: 'oldest' } },
  fresh: { name: 'Just added', smart: { added: '30', order: 'added' } },
  unheard: { name: 'Not heard yet', smart: { plays: '0', order: 'added' } },
};

function matchesRule(track, rule, nowMs) {
  if (!track || typeof track !== 'object' || !rule || typeof rule !== 'object') return false;
  const { field, op, value } = rule;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (field === 'playCount') {
    const c = Number(track.playCount) || 0;
    const v = Number(value) || 0;
    if (op === '>') return c > v;
    if (op === '>=') return c >= v;
    if (op === '<') return c < v;
    if (op === '==') return c === v;
    return false;
  }
  if (field === 'lastPlayedAt' || field === 'addedAt') {
    const ts = Number(track[field]) || 0;
    const span = (Number(value) || 0) * DAY_MS;
    if (op === 'withinDays') return ts > 0 && (now - ts) <= span;
    if (op === 'notWithinDays') return !(ts > 0 && (now - ts) <= span); // never counts too
    return false;
  }
  if (field === 'artist') {
    const a = String(track.artist || '').toLowerCase();
    const v = String(value || '').toLowerCase();
    if (op === 'includes') return Boolean(v && a.includes(v));
    if (op === 'includesAny') return v.split(',').map((x) => x.trim()).some((x) => x && a.includes(x));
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

// what was saved (or came from another device) -> only values build() knows
function cleanSmart(smart) {
  const s = { ...DEFAULTS, ...(smart && typeof smart === 'object' ? smart : {}) };
  const digits = (v) => (/^\d{1,4}$/.test(String(v)) ? String(v) : '');
  return {
    liked: s.liked === true,
    artist: String(s.artist || '').trim().slice(0, 120),
    plays: digits(s.plays),
    played: /^not:\d{1,4}$/.test(String(s.played)) ? s.played : digits(s.played),
    added: digits(s.added),
    order: ORDERS.includes(s.order) ? s.order : DEFAULTS.order,
    limit: LIMITS.includes(Number(s.limit)) ? Number(s.limit) : DEFAULTS.limit,
  };
}

function rulesFor(smart) {
  const s = cleanSmart(smart);
  const rules = [];
  if (s.liked) rules.push({ field: 'liked', op: 'equals', value: true });
  if (s.artist) rules.push({ field: 'artist', op: 'includesAny', value: s.artist });
  if (s.plays === '0') rules.push({ field: 'playCount', op: '==', value: 0 });
  else if (s.plays) rules.push({ field: 'playCount', op: '>=', value: Number(s.plays) });
  if (s.played.startsWith('not:')) rules.push({ field: 'lastPlayedAt', op: 'notWithinDays', value: Number(s.played.slice(4)) });
  else if (s.played) rules.push({ field: 'lastPlayedAt', op: 'withinDays', value: Number(s.played) });
  if (s.added) rules.push({ field: 'addedAt', op: 'withinDays', value: Number(s.added) });
  return rules;
}

const text = (v) => String(v || '');
const COMPARE = {
  plays: (a, b) => (b.playCount || 0) - (a.playCount || 0) || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0),
  recent: (a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0),
  oldest: (a, b) => (a.lastPlayedAt || 0) - (b.lastPlayedAt || 0),
  added: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
  title: (a, b) => text(a.title).localeCompare(text(b.title)),
};

// { songs: what the playlist holds, total: how many matched before the limit }; no rule at all: every song
function build(tracks, smart, nowMs) {
  const s = cleanSmart(smart);
  const rules = rulesFor(s);
  const all = Array.isArray(tracks) ? tracks : [];
  const found = (rules.length ? evaluateSmartPlaylist(all, rules, nowMs) : all.slice()).sort(COMPARE[s.order]);
  return { songs: found.slice(0, s.limit), total: found.length };
}

module.exports = {
  DEFAULTS,
  PRESETS,
  matchesRule,
  evaluateSmartPlaylist,
  cleanSmart,
  rulesFor,
  build,
};
