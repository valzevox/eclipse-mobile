// Which song shuffle plays next. Every song of the queue plays once before any comes back (modules/player.js keeps
// that list); the style decides the order:
//   smart      not the same artist twice in a row, songs heard lately or often skipped come later
//   fresh      like smart, and songs you have played least come first
//   favorites  like smart, and songs you liked come sooner
//   random     any song, by chance alone
// No DOM and no storage: what is known about a song comes in with it. test/smart-shuffle.test.js runs this.
(function () {
  const STYLES = ['smart', 'fresh', 'favorites', 'random'];
  const HOUR = 3600000;
  const SKIP_DAYS = 45; // a skip counts half after this long
  const MAX_SKIPS = 400;

  const style = (v) => (STYLES.includes(v) ? v : 'smart');

  // song: { artists: ['a'], plays, lastAt, skips, liked }; recent: artists of the songs before, newest first
  function weight(song, mode, recent, now) {
    if (mode === 'random') return 1;
    const plays = Math.max(0, song.plays || 0);
    let w = mode === 'fresh' ? 3 / ((1 + plays) * (1 + plays)) : 1 / (1 + 0.12 * Math.min(plays, 12));
    const ago = song.lastAt ? now - song.lastAt : Infinity;
    if (ago < 3 * HOUR) w *= 0.12;
    else if (ago < 24 * HOUR) w *= 0.4;
    else if (ago < 72 * HOUR) w *= 0.7;
    w /= 1 + Math.max(0, song.skips || 0);
    if (mode === 'favorites' && song.liked) w *= 5;
    // two songs back the same artist is still close
    if (recent.slice(1, 3).some((list) => shares(list, song.artists))) w *= 0.3;
    return Math.max(w, 1e-6);
  }

  const shares = (a, b) => !!a && !!b && a.some((x) => b.includes(x));

  // an index into `songs`, -1 when there are none
  function pick(songs, { mode = 'smart', recent = [], now = Date.now(), rnd = Math.random } = {}) {
    if (!songs.length) return -1;
    let idx = songs.map((_, i) => i);
    if (mode !== 'random') {
      const apart = idx.filter((i) => !shares(recent[0], songs[i].artists));
      if (apart.length) idx = apart;
      // an artist with more than half of what is left has to play now, or the end would be that artist alone
      const left = new Map();
      for (const s of songs) for (const a of new Set(s.artists || [])) left.set(a, (left.get(a) || 0) + 1);
      const [top, n] = [...left].reduce((m, e) => (e[1] > m[1] ? e : m), ['', 0]);
      if (n * 2 > songs.length) {
        const due = idx.filter((i) => shares(songs[i].artists, [top]));
        if (due.length) idx = due;
      }
    }
    const weights = idx.map((i) => weight(songs[i], mode, recent, now));
    let at = rnd() * weights.reduce((a, b) => a + b, 0);
    for (let k = 0; k < idx.length; k++) { at -= weights[k]; if (at < 0) return idx[k]; }
    return idx[idx.length - 1];
  }

  // ---------- skips: { key: [count, when] } ----------
  function skipsOf(store, key, now = Date.now()) {
    const e = store && store[key];
    if (!Array.isArray(e)) return 0;
    return (Number(e[0]) || 0) * Math.pow(0.5, Math.max(0, now - (Number(e[1]) || 0)) / (SKIP_DAYS * 24 * HOUR));
  }

  function addSkip(store, key, now = Date.now()) {
    const next = { ...(store || {}) };
    if (!key) return next;
    next[key] = [Math.round((Math.min(5, skipsOf(next, key, now) + 1)) * 100) / 100, now];
    const keys = Object.keys(next);
    if (keys.length > MAX_SKIPS) keys.sort((a, b) => next[a][1] - next[b][1]).slice(0, keys.length - MAX_SKIPS).forEach((k) => { delete next[k]; });
    return next;
  }

  // heard to the end: one skip forgiven
  function forgive(store, key, now = Date.now()) {
    if (!store || !store[key]) return store;
    const next = { ...store };
    const left = skipsOf(store, key, now) - 1;
    if (left > 0.1) next[key] = [Math.round(left * 100) / 100, now]; else delete next[key];
    return next;
  }

  // Next pressed soon after the song began; a song that never started, or failed, wasn't skipped
  const isSkip = (position, duration) => position >= 1 && position < Math.min(30, (duration > 0 ? duration : 120) * 0.35);

  const api = { STYLES, style, weight, pick, shares, skipsOf, addSkip, forgive, isSkip };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipseShuffle = api;
})();
