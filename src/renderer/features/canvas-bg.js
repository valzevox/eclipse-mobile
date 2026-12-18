// Canvas: a short moving video behind Now Playing (the desktop's canvas-video-bg, ported to phones).
// The server's /api/canvas (src/server/canvas-lookup.js) finds a music-video preview on iTunes; without one the
// cover itself drifts slowly. Phones pay for every moving pixel, so:
//  - ONE <video> for the whole app, muted, looping only its first 8 s (previews are 30 s at 1080p, ~20 MB);
//  - it moves only while the full player is open (body.np-open), the app is visible, not in Performance mode,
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
  const RELEASE_MS = 5000;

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

  const core = { videoFits, isOn, wifiOnly, networkAllows, shouldMove, loopBack, trackKey, canLookUp, canvasQuery, LOOP_S, RELEASE_MS, KEY_ON, KEY_WIFI };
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
  let asked = 0;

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
    video.addEventListener('playing', () => layer && layer.classList.add('has-video'));
    video.addEventListener('error', () => { if (layer) layer.classList.remove('has-video'); videoUrl = ''; loaded = false; });
    layer.appendChild(cover);
    layer.appendChild(video);
    panel.insertBefore(layer, panel.firstChild);
  }

  function releaseDecoder() {
    releaseTimer = 0;
    if (!video || !loaded) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    loaded = false;
    if (layer) layer.classList.remove('has-video');
  }

  function state() {
    const body = document.body.classList;
    return {
      on: isOn(read(KEY_ON)),
      open: body.contains('np-open'),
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
    if (!layer) return;
    layer.classList.toggle('off', !on);
    const move = shouldMove(s);
    layer.classList.toggle('moving', move);
    if (move && videoUrl && videoFits({ memory: navigator.deviceMemory }) && networkAllows(conn, w)) {
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = 0; }
      if (!loaded) { video.src = videoUrl; loaded = true; }
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
    } else if (video && loaded) {
      video.pause();
      if (!releaseTimer) releaseTimer = setTimeout(releaseDecoder, RELEASE_MS);
    }
  }

  async function onTrack(t) {
    const k = trackKey(t);
    if (k === key) return;
    key = k;
    videoUrl = '';
    if (loaded) releaseDecoder();
    if (cover) cover.style.backgroundImage = t && t.thumbnail ? `url("${String(t.thumbnail).replace(/"/g, '%22')}")` : '';
    if (!isOn(read(KEY_ON)) || !canLookUp(t)) { sync(); return; }
    const c = root.EclipseCore;
    if (!c || typeof c.base !== 'function') { sync(); return; }
    const mine = ++asked;
    try {
      const r = await fetch(`${c.base()}/api/canvas?${canvasQuery(t)}`);
      const j = r.ok ? await r.json() : null;
      if (mine !== asked) return;
      if (j && j.isVideo && j.canvasUrl) videoUrl = j.canvasUrl;
      else if (j && j.canvasUrl && cover && !(t && t.thumbnail)) cover.style.backgroundImage = `url("${String(j.canvasUrl).replace(/"/g, '%22')}")`;
    } catch (e) { /* fail-soft: the cover stays */ }
    sync();
  }

  function start() {
    build();
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('btn-canvas-bg', () => {
      const next = !isOn(read(KEY_ON));
      write(KEY_ON, next ? '1' : '0');
      if (next) { const k = key; key = ''; const c = root.EclipseCore; onTrack(c && c.state && c.state.currentTrack); if (!key) key = k; }
      sync();
    });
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
    root.EclipseCanvas = { sync, state: () => ({ key, videoUrl, loaded, moving: !!(layer && layer.classList.contains('moving')) }) };
  }

  if (root.EclipseCore) start(); else root.addEventListener('eclipse:ready', start, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
