// Lyrics fetched ahead for the next 10 songs of the queue, like the songs themselves are fetched ahead: when a song
// comes up its lyrics are already in the server's cache (memory and disk) and show at once.
// Each song is asked exactly as playback will ask: the official audio is looked up first (the same lookup and cache
// playTrack uses), then /api/lyrics with that recording's length, the video picked (id), what really plays (pid) and
// the lyrics source remembered for that song. Asked one after another, in the background, never for the song playing.
// Same file in eclipse-pc and eclipse-mobile (src/renderer/lyrics/lyrics-prefetch.js).
(function (root) {
  const COUNT = 10;
  const START_DELAY_MS = 4000; // let the song that just started load first
  const GAP_MS = 1200;         // lyric sites limit how fast they may be asked
  const DONE_MAX = 300;

  const skipPlatform = (t) => /^(local|facebook|tiktok)$/i.test(String((t && t.platform) || ''));

  // the songs after the playing one (no wrap-around), at most `count`, minus those already fetched
  function pickLyricsPrefetch(queue, index, count = COUNT, isDone = () => false, canLookUp = () => true) {
    const list = Array.isArray(queue) ? queue : [];
    const from = Number.isInteger(index) && index >= 0 ? index + 1 : 0;
    const out = [];
    const seen = new Set();
    for (let i = from; i < list.length && out.length < count; i++) {
      const t = list[i];
      if (!t || !t.title || skipPlatform(t) || !canLookUp(t)) continue;
      const key = `${t.platform || ''}:${t.id || t.url || t.title}`;
      if (seen.has(key) || isDone(t)) continue;
      seen.add(key);
      out.push(t);
    }
    return out;
  }

  // the /api/lyrics query playback sends for this track (modules/lyrics.js loadSyncedLyrics)
  function lyricsQuery(track, source, online = true) {
    const rec = track && ('_playingAudio' in track ? track._playingAudio : track._audio);
    const dur = Math.round(Number((rec && rec.duration) || track.duration) || 0);
    let q = `title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}&online=${online ? '1' : '0'}`;
    if (dur) q += `&duration=${dur}`;
    q += `&source=${encodeURIComponent(source || 'lrclib')}`;
    if (track.id) q += `&id=${encodeURIComponent(track.id)}&pid=${encodeURIComponent((rec && rec.id) || track.id)}`;
    return q;
  }

  // deps: serverPort(), queue(), queueIndex(), current(), allowed(), canLookUp(t), resolveChart(t), resolveAudio(t, signal),
  // source(t), online(), fetch, wait(ms)
  function createLyricsPrefetcher(deps) {
    const done = new Map(); // query -> time fetched
    let run = 0;
    let ctrl = null;
    const wait = deps.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const doneKey = (t) => lyricsQuery(t, deps.source(t), deps.online());
    const remember = (k) => {
      done.delete(k);
      done.set(k, Date.now());
      while (done.size > DONE_MAX) done.delete(done.keys().next().value);
    };

    async function start() {
      const my = ++run;
      if (ctrl) { try { ctrl.abort(); } catch (_) {} }
      ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const signal = ctrl ? ctrl.signal : undefined;
      await wait(START_DELAY_MS);
      let fetched = 0;
      const tried = new Set();
      while (my === run) {
        if (!deps.allowed()) return fetched;
        const cur = deps.current();
        const picks = pickLyricsPrefetch(deps.queue(), deps.queueIndex(), COUNT, (t) => done.has(doneKey(t)) || tried.has(t), deps.canLookUp)
          .filter((t) => t !== cur);
        const t = picks[0];
        if (!t) return fetched;
        tried.add(t);
        try {
          if (deps.resolveChart && !(await deps.resolveChart(t))) continue;
          if (my !== run) return fetched;
          // which recording will play decides the lyrics' length (the official audio is often shorter than the video)
          if (deps.resolveAudio) await deps.resolveAudio(t, signal);
          if (my !== run) return fetched;
          const q = lyricsQuery(t, deps.source(t), deps.online());
          const res = await deps.fetch(`http://127.0.0.1:${deps.serverPort()}/api/lyrics?${q}`, signal ? { signal } : undefined);
          if (res && res.ok) { remember(q); fetched++; }
        } catch (_) { /* this song is looked up when it plays */ }
        await wait(GAP_MS);
      }
      return fetched;
    }

    return { start, stop: () => { run++; if (ctrl) { try { ctrl.abort(); } catch (_) {} } }, isDone: (t) => done.has(doneKey(t)) };
  }

  const api = { pickLyricsPrefetch, lyricsQuery, createLyricsPrefetcher, COUNT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined') return;
  window.EclipseLyricsPrefetchLib = api;

  // wiring: the app's own functions are classic-script globals, looked up when a song starts
  const g = (name) => { try { return root.eval(name); } catch (_) { return undefined; } };
  const st = () => g('state');
  const prefetcher = createLyricsPrefetcher({
    serverPort: () => (st() || {}).serverPort,
    queue: () => (st() || {}).queue || [],
    queueIndex: () => (st() || {}).queueIndex,
    current: () => (st() || {}).currentTrack,
    allowed: () => {
      const s = st();
      if (!s || !s.serverPort) return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      // Data Saver on a phone: lyrics only when the song plays
      const c = typeof navigator !== 'undefined' && navigator.connection;
      if (c && c.saveData) return false;
      const adv = g('getAdv');
      return typeof adv === 'function' ? adv('online_lyrics', true) !== false : true;
    },
    canLookUp: (t) => { const f = g('canPrecacheTrack'); return typeof f === 'function' ? f(t) : true; },
    resolveChart: (t) => { const f = g('resolveChartTrack'); return typeof f === 'function' ? f(t) : true; },
    resolveAudio: (t, signal) => { const f = g('resolveAudioMatch'); return typeof f === 'function' ? f(t, signal) : null; },
    source: (t) => { const f = g('lyricsSourcePref'); return typeof f === 'function' ? f(t) : 'lrclib'; },
    online: () => { const adv = g('getAdv'); return typeof adv === 'function' ? adv('online_lyrics', true) !== false : true; },
    fetch: (u, o) => fetch(u, o),
  });
  root.EclipseLyricsPrefetch = prefetcher;
  let timer = 0;
  const kick = () => { clearTimeout(timer); timer = setTimeout(() => { prefetcher.start(); }, 300); };
  window.addEventListener('eclipse:track', kick);
  window.addEventListener('eclipse:queue', kick);
})(typeof window !== 'undefined' ? window : globalThis);
