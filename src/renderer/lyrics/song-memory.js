// Per-song lyrics memory: the lyrics source picked for a song (LRCLIB had none, NhacCuaTui did), the offset set
// for it, and the lead-in shift that was applied when that offset was set (so a new measure of the silence at the
// start does not move lyrics the user already lined up).
// A song is known by the upload that plays, the official audio played in its place, and "song|artist" as read from
// its title, so it is the same song whether it was opened from search, a playlist, a chart or the queue.
// Same file in eclipse-pc and eclipse-mobile (src/renderer/lyrics/song-memory.js).
(function (root) {
  const KEYS = { source: 'eclipse_lyrics_source_song', offset: 'eclipse_lyrics_offset_song', lead: 'eclipse_lyrics_lead_pin' };
  const MAX = 1000;

  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function songKeys(track, match) {
    if (!track) return [];
    const out = [];
    if (track.id) out.push(`${track.platform || ''}:${track.id}`);
    const audio = track._audio || track._playingAudio;
    if (audio && audio.id && audio.id !== track.id) out.push(`yt:${audio.id}`);
    let title = track.title || '';
    let artist = track.artist || '';
    const M = match || (typeof root !== 'undefined' && root.EclipseLyricsMatch);
    if (M && typeof M.parseForLyrics === 'function') {
      try {
        const p = M.parseForLyrics(title, artist);
        title = (p.titles && p.titles[0]) || title;
        artist = (p.artists && p.artists[0]) || artist;
      } catch (_) { /* raw names */ }
    }
    const t = fold(title);
    if (t) out.push(`song:${t}|${fold(artist)}`);
    return out;
  }

  function createSongMemory(storage, match) {
    const read = (kind) => {
      try { const m = JSON.parse(storage.getItem(KEYS[kind]) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (_) { return {}; }
    };
    const write = (kind, map) => {
      const ks = Object.keys(map);
      // oldest written first (insertion order): drop them past the cap
      for (let i = 0; i < ks.length - MAX; i++) delete map[ks[i]];
      try { storage.setItem(KEYS[kind], JSON.stringify(map)); } catch (_) { /* storage full: not remembered */ }
    };
    const get = (kind, track) => {
      const map = read(kind);
      for (const k of songKeys(track, match)) if (Object.prototype.hasOwnProperty.call(map, k)) return map[k];
      return undefined;
    };
    const set = (kind, track, value) => {
      const ks = songKeys(track, match);
      if (!ks.length) return;
      const map = read(kind);
      for (const k of ks) {
        delete map[k];
        if (value !== undefined && value !== null) map[k] = value;
      }
      write(kind, map);
    };
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    return {
      songKeys: (track) => songKeys(track, match),
      sourceFor: (track) => { const v = get('source', track); return typeof v === 'string' && v ? v : undefined; },
      rememberSource: (track, src) => set('source', track, src || null),
      offsetFor: (track) => num(get('offset', track)),
      rememberOffset: (track, sec) => set('offset', track, sec ? sec : null),
      leadPinFor: (track) => num(get('lead', track)),
      pinLead: (track, sec) => set('lead', track, typeof sec === 'number' ? sec : null),
    };
  }

  const api = { createSongMemory, songKeys, fold };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.EclipseSongMemoryLib = api;
    try { window.EclipseSongMemory = createSongMemory(window.localStorage); } catch (_) { /* no storage */ }
  }
})(typeof window !== 'undefined' ? window : globalThis);
