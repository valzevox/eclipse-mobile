// Canvas: a short moving video behind Now Playing (the desktop's canvas-video-bg, ported to phones).
// Order (chosen by the user, 2026-12-23): the iTunes preview (/api/canvas), then Spotify's Canvas (/api/canvas-sp,
// sp-canvas.js, needs a Spotify sign-in), then the YouTube music video. The server's /api/canvas (src/server/canvas-lookup.js) finds a music-video preview on iTunes; without one the
// cover itself drifts slowly. Phones pay for every moving pixel, so:
//  - ONE <video> for the whole app, muted, looping only its first 8 s (previews are 30 s at 1080p, ~20 MB);
//  - it moves only while the full player (body.np-open) or the fullscreen page (body.tvk-open) is open, the app is visible, not in Performance mode,
//    without Reduce motion and with the battery above 15% (or charging);
//  - a paused video still holds its decoder (~30-40 MB): after 5 s unseen its src is dropped (the url is kept and
//    loaded again when the sheet opens);
//  - videos on Wi-Fi only by default (eclipse_canvas_wifi_only), off switch riff_canvas_enabled (as on desktop).
// The top part has no DOM: test/canvas-bg.test.js runs it.
(function (root) {
  'use strict';
  const KEY_ON = 'riff_canvas_enabled';    // '0' = off, anything else = on
  const KEY_WIFI = 'eclipse_canvas_wifi_only'; // '0' = also on mobile data
  const LOOP_S = 8;
  const RELEASE_MS = 2000;  // a paused video still holds its decoder and buffer: let it go soon after the sheet closes

  const isOn = (v) => v !== '0' && v !== 'false';
  const wifiOnly = (v) => v !== '0' && v !== 'false';

  // may a video be loaded on this connection? (unknown type = allowed: emulators and iPhone tell nothing)
  function networkAllows(conn, onlyWifi) {
    if (!onlyWifi || !conn) return true;
    if (conn.saveData) return false;
    const t = conn.type;
    if (!t || t === 'unknown' || t === 'none') return true;
    return t === 'wifi' || t === 'ethernet';
  }

  // a 1080p preview costs ~40 MB while it plays (measured on MuMu, 2026-12-18); iTunes has no smaller copy.
  // Phones with 3 GB or less (navigator.deviceMemory, rounded down by the WebView) keep the drifting cover only.
  const videoFits = (env) => !(env && Number.isFinite(env.memory) && env.memory > 0 && env.memory <= 3);

  const shouldMove = (s) => !!s.on && !!s.open && !s.hidden && !s.perf && !s.reduced && !s.lowBattery;

  // back to the start once the first LOOP_S seconds (or a shorter video) have played
  const loopBack = (t, dur) => t >= Math.min(LOOP_S, Number.isFinite(dur) && dur > 0 ? dur - 0.25 : LOOP_S);

  // an upright clip (or a square one): filling a wide screen with it showed only a strip of its middle
  const isTallClip = (w, h) => w > 0 && h > 0 && w < h * 1.2;

  function trackKey(t) {
    if (!t) return '';
    return `${t.id || ''}|${(t.title || '').toLowerCase()}|${(t.artist || '').toLowerCase()}`;
  }

  // only real songs: local files, imports and pages without a title get nothing
  function canLookUp(t) {
    if (!t || !t.title) return false;
    return !['local', 'facebook', 'tiktok'].includes(t.platform);
  }

  function canvasQuery(t) {
    const vid = typeof t.id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(t.id) ? t.id : '';
    return `title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&videoId=${encodeURIComponent(vid)}`;
  }

  // the YouTube music-video fallback (src/server/canvas-mv.js) is asked for only when iTunes had no video, once per
  // song, and only at the moment it would play: sheet open, video allowed on this phone and connection, hls.js there
  const askMv = (s) => !!s.move && !!s.fits && !!s.network && !!s.hls && !s.hasVideo && s.mv === 'wanted';

  // the fullscreen page covers the sheet, so the one layer moves there. A picture of the user's own (the song's
  // banner, a custom background: no .tvk-ambient-on) keeps its place, and the clip rests behind it
  const canvasHost = (s) => (s.tv ? (s.ownArt ? '' : 'tv-karaoke') : 'right-panel');

  const core = { canvasHost, isTallClip, askMv, videoFits, isOn, wifiOnly, networkAllows, shouldMove, loopBack, trackKey, canLookUp, canvasQuery, LOOP_S, RELEASE_MS, KEY_ON, KEY_WIFI };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document === 'undefined') return;

  // ---------- in the app ----------
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const reducedQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const conn = navigator.connection || null;
  let layer = null;
  let video = null;
  let cover = null;
  let key = '';
  let videoUrl = '';
  let loaded = false;
  let releaseTimer = 0;
  let lowBattery = false;
  let asked = 0;       // one number per song: answers for an earlier song are dropped
  let videoFrom = '';  // 'itunes' | 'spotify' | 'youtube': a video that fails hands over to the next one
  let videoKind = '';  // 'file' (iTunes preview, Spotify clip) | 'hls' (music-video clip from the in-app server)
  let mv = 'no';       // 'wanted' | 'asking' | 'no'
  let fails = 0;       // videos that failed / lookups without an answer, for this song
  let retryTimer = 0;
  const MAX_FAILS = 2;
  const RETRY_MS = 15000;
  const IT_TRIES = 2;
  const SP_TRIES = 3;
  const SP_WAIT_MS = 2000;
  let toldExpired = false;
  let hls = null;
  const hlsOk = () => !!(root.Hls && typeof root.Hls.isSupported === 'function' && root.Hls.isSupported());

  function build() {
    const panel = document.getElementById('right-panel');
    if (!panel || layer) return;
    layer = document.createElement('div');
    layer.className = 'np-canvas';
    layer.setAttribute('aria-hidden', 'true');
    cover = document.createElement('div');
    cover.className = 'np-canvas-cover';
    video = document.createElement('video');
    video.className = 'canvas-video-bg';
    video.muted = true;
    video.defaultMuted = true;
    video.loop = false;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.preload = 'none';
    video.addEventListener('timeupdate', () => { if (loopBack(video.currentTime, video.duration)) video.currentTime = 0; });
    video.addEventListener('ended', () => { video.currentTime = 0; video.play().catch(() => {}); });
    // mobile.css makes such a clip smaller when the screen is wide
    const shape = () => layer && layer.classList.toggle('tall-clip', isTallClip(video.videoWidth, video.videoHeight));
    video.addEventListener('loadedmetadata', shape);
    video.addEventListener('resize', shape);
    video.addEventListener('playing', () => showClip(true));
    video.addEventListener('error', () => { if (video.getAttribute('src') || hls) videoFailed(); });
    layer.appendChild(cover);
    layer.appendChild(video);
    panel.insertBefore(layer, panel.firstChild);
  }

  // body.canvas-video: the fullscreen page makes room for the clip (styles.css)
  function showClip(on) {
    if (!layer) return;
    layer.classList.toggle('has-video', on);
    document.body.classList.toggle('canvas-video', on);
  }

  function releaseDecoder() {
    releaseTimer = 0;
    if (!video || !loaded) return;
    video.pause();
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    video.removeAttribute('src');
    video.load();
    loaded = false;
    showClip(false);
  }

  // a video that cannot play: forget it for this song, the cover stays
  function dropVideo() {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    showClip(false);
    videoUrl = '';
    videoKind = '';
    videoFrom = '';
    loaded = false;
  }

  // hls.js loads with XMLHttpRequest, which the app's CapacitorHttp patch answers with status 0 for 127.0.0.1;
  // its fetch (native networking) works, binary included. A minimal hls.js loader on fetch:
  // A video that fails to play is not the end for this song (that made the background come and go): Spotify's
  // clip, then the music video, replaces a broken iTunes file, and a clip whose links failed (flaky Wi-Fi, a playlist the server let go
  // after an hour) is asked for again, which builds fresh links. At most MAX_FAILS times per song.
  function videoFailed() {
    const kind = videoKind;
    const from = videoFrom;
    dropVideo();
    if (++fails > MAX_FAILS) { sync(); return; }
    const c = root.EclipseCore;
    const t = c && c.state && c.state.currentTrack;
    if (from === 'itunes' && t && trackKey(t) === key) { askSpotify(t, asked); return; }
    mv = kind === 'file' || kind === 'hls' ? 'wanted' : mv;
    sync();
  }

  // a lookup that got no answer (network, server busy) is tried again a little later; "no video" answers are final
  function retryLater(forKey, fn) {
    if (fails >= MAX_FAILS) return;
    fails++;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (forKey === key) fn(); }, RETRY_MS);
  }

  function makeFetchLoader() {
    return class FetchLoader {
      constructor() {
        this.context = null;
        this.stats = { aborted: false, loaded: 0, total: 0, retry: 0, chunkCount: 0, bwEstimate: 0, loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
      }
      load(context, config, callbacks) {
        this.context = context;
        const st = this.stats;
        st.loading.start = performance.now();
        fetch(context.url)
          .then((r) => {
            if (!r.ok) throw Object.assign(new Error(r.statusText || 'HTTP error'), { code: r.status });
            st.loading.first = performance.now();
            return context.responseType === 'arraybuffer' ? r.arrayBuffer() : r.text();
          })
          .then((data) => {
            if (st.aborted) return;
            st.loaded = st.total = typeof data === 'string' ? data.length : data.byteLength;
            st.loading.end = performance.now();
            callbacks.onSuccess({ url: context.url, data, code: 200 }, st, context, null);
          })
          .catch((e) => { if (!st.aborted) callbacks.onError({ code: e.code || 0, text: e.message || 'fetch failed' }, context, null, st); });
      }
      abort() { this.stats.aborted = true; }
      destroy() { this.stats.aborted = true; this.context = null; }
    };
  }

  function loadVideo() {
    if (videoKind === 'hls') {
      hls = new root.Hls({ loader: makeFetchLoader(), enableWorker: false, maxBufferLength: 20, maxMaxBufferLength: 20, maxBufferSize: 4 * 1000 * 1000, backBufferLength: 0, startPosition: 0 });
      hls.on(root.Hls.Events.ERROR, (evt, info) => { if (info && info.fatal) videoFailed(); });
      hls.loadSource(videoUrl);
      hls.attachMedia(video);
    } else {
      video.src = videoUrl;
    }
    loaded = true;
  }

  async function askForMv(forKey, t) {
    mv = 'asking';
    const c = root.EclipseCore;
    try {
      const r = await fetch(`${c.base()}/api/canvas-mv?title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}`);
      const j = r.ok ? await r.json() : null;
      if (forKey !== key) return;
      if (j && j.playlistUrl) { videoUrl = `${c.base()}${j.playlistUrl}`; videoKind = 'hls'; videoFrom = 'youtube'; }
      // the server answers success:false when its search failed (not cached there either): ask again later
      else if (!j || j.success === false) retryLater(forKey, () => { mv = 'wanted'; sync(); });
    } catch (e) {
      if (forKey === key) retryLater(forKey, () => { mv = 'wanted'; sync(); });
    }
    if (forKey === key) { mv = 'no'; sync(); }
  }

  function state() {
    const body = document.body.classList;
    const tv = body.contains('tvk-open');
    const page = tv && document.getElementById('tv-karaoke');
    const ownArt = !!page && !page.classList.contains('tvk-ambient-on');
    return {
      on: isOn(read(KEY_ON)),
      open: tv ? !ownArt : body.contains('np-open'),
      tv,
      ownArt,
      hidden: document.hidden,
      perf: body.contains('perf'),
      reduced: document.documentElement.classList.contains('force-reduced-motion') || !!(reducedQuery && reducedQuery.matches),
      lowBattery,
    };
  }

  function sync() {
    const s = state();
    const on = s.on;
    document.body.classList.toggle('canvas-on', on && !!(videoUrl || (cover && cover.style.backgroundImage)));
    const b1 = document.getElementById('btn-canvas-bg');
    if (b1) { b1.classList.toggle('active', on); b1.setAttribute('aria-pressed', String(on)); }
    const b2 = document.getElementById('btn-canvas-wifi');
    const w = wifiOnly(read(KEY_WIFI));
    if (b2) { b2.classList.toggle('active', w); b2.setAttribute('aria-pressed', String(w)); }
    const row = document.getElementById('setting-canvas-wifi');
    if (row) row.classList.toggle('is-disabled', !on);
    const b3 = document.getElementById('btn-tvk-canvas');
    if (b3) { b3.classList.toggle('active', on); b3.setAttribute('aria-pressed', String(on)); }
    if (!layer) return;
    const host = document.getElementById(canvasHost(s));
    if (host && layer.parentNode !== host) host.insertBefore(layer, host.firstChild);
    layer.classList.toggle('off', !on);
    const move = shouldMove(s);
    layer.classList.toggle('moving', move);
    const fits = videoFits({ memory: navigator.deviceMemory });
    const network = networkAllows(conn, w);
    const c = root.EclipseCore;
    const t = c && c.state && c.state.currentTrack;
    if (askMv({ move, fits, network, hls: hlsOk(), hasVideo: !!videoUrl, mv }) && t && trackKey(t) === key) askForMv(key, t);
    if (move && videoUrl && fits && network) {
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = 0; }
      if (!loaded) loadVideo();
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
    } else if (video && loaded) {
      if (!on) { releaseDecoder(); return; } // switched off: the cover comes back at once
      video.pause();
      if (!releaseTimer) releaseTimer = setTimeout(releaseDecoder, RELEASE_MS);
    }
  }

  // second choice: Spotify's Canvas (a 720p clip of a few seconds). The music video is wanted only once Spotify said it
  // has no clip (or there is no sign-in): a request that got no answer is asked again first, SP_TRIES times in all
  async function askSpotify(t, mine) {
    const c = root.EclipseCore;
    let url = '';
    for (let i = 0; i < SP_TRIES; i++) {
      if (i) await new Promise((r) => setTimeout(r, SP_WAIT_MS));
      if (mine !== asked) return;
      let j = null;
      try {
        const r = await fetch(`${c.base()}/api/canvas-sp?id=${encodeURIComponent(t.id || '')}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}`);
        j = r.ok ? await r.json() : null;
      } catch (e) {}
      if (mine !== asked) return;
      if (j && j.success !== false) { url = j.url || ''; if (j.reason === 'expired') tellExpired(); break; }
    }
    if (url) { videoUrl = url; videoKind = 'file'; videoFrom = 'spotify'; } else mv = 'wanted';
    sync();
  }

  // once per app start: without this the background just came from YouTube and nobody knew why
  function tellExpired() {
    if (toldExpired || typeof root.eclipseShowToast !== 'function') return;
    toldExpired = true;
    const i18n = root.EclipseI18n;
    const text = 'Spotify sign-in expired. Sign in again to get its moving backgrounds.';
    root.eclipseShowToast(i18n && i18n.T ? i18n.T(text) : text, 'info');
  }

  async function onTrack(t) {
    const k = trackKey(t);
    if (k === key) return;
    key = k;
    const mine = ++asked;
    if (loaded) releaseDecoder();
    dropVideo();
    mv = 'no';
    fails = 0;
    clearTimeout(retryTimer);
    if (cover) cover.style.backgroundImage = t && t.thumbnail ? `url("${String(t.thumbnail).replace(/"/g, '%22')}")` : '';
    if (!isOn(read(KEY_ON)) || !canLookUp(t)) { sync(); return; }
    const c = root.EclipseCore;
    if (!c || typeof c.base !== 'function') { sync(); return; }
    // iTunes first; no video there, or still no answer: Spotify, then YouTube
    for (let i = 0; i < IT_TRIES; i++) {
      if (i) await new Promise((r) => setTimeout(r, SP_WAIT_MS));
      if (mine !== asked) return;
      let j = null;
      try {
        const r = await fetch(`${c.base()}/api/canvas?${canvasQuery(t)}`);
        j = r.ok ? await r.json() : null;
      } catch (e) {}
      if (mine !== asked) return;
      if (j && j.isVideo && j.canvasUrl) { videoUrl = j.canvasUrl; videoKind = 'file'; videoFrom = 'itunes'; sync(); return; }
      if (j && j.canvasUrl && cover && !t.thumbnail) cover.style.backgroundImage = `url("${String(j.canvasUrl).replace(/"/g, '%22')}")`;
      // no answer is not "no video": asked again, unless iTunes refuses for now (too many questions a minute)
      if (j && (!j.failed || j.busy)) break;
    }
    await askSpotify(t, mine);
  }

  function start() {
    build();
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    const flip = () => {
      const next = !isOn(read(KEY_ON));
      write(KEY_ON, next ? '1' : '0');
      if (next) { const k = key; key = ''; const c = root.EclipseCore; onTrack(c && c.state && c.state.currentTrack); if (!key) key = k; }
      sync();
    };
    on('btn-canvas-bg', flip);
    on('btn-tvk-canvas', flip);
    on('btn-canvas-wifi', () => { write(KEY_WIFI, wifiOnly(read(KEY_WIFI)) ? '0' : '1'); sync(); });
    root.addEventListener('eclipse:track', (e) => onTrack(e.detail));
    const watch = new MutationObserver(sync);
    watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', sync);
    if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener('change', sync);
    if (conn && conn.addEventListener) conn.addEventListener('change', sync);
    if (typeof navigator.getBattery === 'function') {
      navigator.getBattery().then((b) => {
        const look = () => { lowBattery = !b.charging && b.level <= 0.15; sync(); };
        look();
        b.addEventListener('levelchange', look);
        b.addEventListener('chargingchange', look);
      }).catch(() => {});
    }
    const c = root.EclipseCore;
    if (c && c.state && c.state.currentTrack) onTrack(c.state.currentTrack);
    sync();
    root.EclipseCanvas = { sync, state: () => ({ key, videoUrl, videoKind, videoFrom, mv, loaded, moving: !!(layer && layer.classList.contains('moving')) }) };
  }

  if (root.EclipseCore) start(); else root.addEventListener('eclipse:ready', start, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
