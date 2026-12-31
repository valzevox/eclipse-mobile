// Android "now playing" controls: the notification, lock screen, quick-settings media player and headset
// buttons. Android's WebView doesn't turn navigator.mediaSession into system controls the way iOS does,
// so the song and play state go to a native media session (android/.../MediaControlsPlugin.java) and its
// buttons come back here.
const { Capacitor, registerPlugin } = require('@capacitor/core');
const { decideOverlay } = require('./overlay-policy');
const { offerOwnIsland, wantsOwnIsland } = require('./own-island');
const { wireNativeWords } = require('./native-words');

module.exports = function mediaControls() {
  // iOS: YouTube / Spotify / SoundCloud sign-in and cookie requests live natively (AppDelegate.swift, plugin "MediaControls").
  // Without this the YouTube button on iPhone did nothing: app.js found no native sign-in.
  if (Capacitor.getPlatform() === 'ios') {
    const ios = registerPlugin('MediaControls');
    window.EclipseNative = {
      openGoogleLogin: (opts) => ios.openGoogleLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
      openSpotifyLogin: (opts) => ios.openSpotifyLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
      openSoundcloudLogin: (opts) => ios.openSoundcloudLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
      fetchWithCookie: (opts) => ios.fetchWithCookie(opts),
    };
    return;
  }
  if (Capacitor.getPlatform() !== 'android') return;
  const plugin = registerPlugin('MurielMedia');
  const core = () => window.EclipseCore;
  let pending = 0;
  // The song in the island at the top of the screen (Android 16+, a "Live Update" beside the playback notification;
  // see MediaControlsPlugin). 'on' / 'off' once picked in Settings; until then the phone's default: on for vivo,
  // whose Origin Island won't take Eclipse's playback notification itself.
  const ISLAND = 'eclipse_android_island';
  const islandMode = () => { const v = localStorage.getItem(ISLAND); return v === 'on' || v === 'off' ? v : 'auto'; };
  // Eclipse's own island over other apps (IslandOverlay.java, overlay-policy.js), for any phone that allows it
  const OVERLAY = 'eclipse_di_overlay';
  const overlayOn = () => localStorage.getItem(OVERLAY) === 'on';
  let overlayAllowed = false;
  let pausedAt = 0;

  function send() {
    pending = 0;
    const c = core();
    const t = c && c.state.currentTrack;
    const a = c && c.audio;
    if (!t || !a) return;
    let art = '';
    try { art = (c.thumb && c.thumb(t)) || t.thumbnail || ''; } catch (e) { art = t.thumbnail || ''; }
    const duration = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : Number(t.duration) || 0;
    const ticker = currentTicker(c, a);
    lastTicker = ticker;
    if (c.state.isPlaying || c.state.trackLoading) pausedAt = 0; else if (!pausedAt) pausedAt = Date.now();
    plugin.update({
      title: t.title || '',
      artist: t.artist || '',
      album: t.album || '',
      artwork: /^https:\/\//.test(art) ? art : '',
      duration,
      position: Math.min(a.currentTime || 0, duration || Infinity),
      playing: !!c.state.isPlaying,
      // between two songs nothing plays, but Eclipse still has to stay in the foreground (see MediaControlsPlugin)
      loading: !c.state.isPlaying && !!c.state.trackLoading,
      rate: a.playbackRate || 1,
      shuffle: !!c.state.isShuffle,
      repeat: c.state.repeatMode || (c.state.isRepeat ? 'one' : 'off'), // 'off', 'all' or 'one'
      // never two islands on top of each other
      island: islandMode() === 'auto' && overlayOn() && overlayAllowed ? 'off' : islandMode(),
      ticker,
    }).catch(() => {});
    if (typeof plugin.getOverlayInfo === 'function' && typeof plugin.setOverlay === 'function') {
      plugin.getOverlayInfo().then((info) => {
        const allowed = !!(info && info.hasPermission);
        if (allowed !== overlayAllowed) { overlayAllowed = allowed; if (overlayOn()) update(); }
        const appForeground = typeof document !== 'undefined' && document.visibilityState === 'visible';
        const res = decideOverlay({
          sdk: info && info.sdk,
          hasPermission: allowed,
          setting: overlayOn() ? 'on' : 'off',
          playing: !!c.state.isPlaying,
          appForeground,
          pausedForMs: pausedAt ? Date.now() - pausedAt : 0,
        });
        plugin.setOverlay({ show: res.show, title: t.title || '', artist: t.artist || '', playing: !!c.state.isPlaying }).catch(() => {});
      }).catch(() => {});
    }
  }

  let lastTicker = '';
  function currentTicker(c, a) {
    if (localStorage.getItem('eclipse_status_lyrics') !== '1') return '';
    const lines = c.state.syncedLyrics || [];
    const pos = a.currentTime || 0;
    let line = '';
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= pos + 0.15) line = lines[i].text || ''; else break;
    }
    return line;
  }
  // several events arrive together on a song change; send once
  const update = () => { if (!pending) pending = setTimeout(send, 80); };

  // For the island row in Settings (mobile-ui.js). status(): { supported (Android 16+), vendor ('vivo', 'oplus',
  // 'xiaomi', 'samsung', 'honor' or 'other'), defaultOn, notifications (allowed), promoted (the phone's switch for
  // live updates) }. allow(): asks for notifications or opens that switch, whichever is missing; resolves with status.
  const ask = (method, ...args) => Promise.resolve().then(() => plugin[method](...args)).then((s) => s || {}).catch(() => ({}));
  const island = window.EclipseIsland = {
    status: () => ask('islandStatus'),
    enabled: (status) => (islandMode() === 'auto' ? !!(status && status.defaultOn) : islandMode() === 'on'),
    setEnabled: (on) => { localStorage.setItem(ISLAND, on ? 'on' : 'off'); update(); },
    allow: (opts) => ask('allowIsland', opts),
    // the phone's own island does not show Eclipse
    wantsOwn: () => island.status().then(wantsOwnIsland),
    // back from the phone's settings: a switch turned on there shows the island right away
    refresh: () => update(),
    overlay: {
      enabled: overlayOn,
      allowed: () => ask('getOverlayInfo').then((i) => !!i.hasPermission),
      setEnabled: (on) => { localStorage.setItem(OVERLAY, on ? 'on' : 'off'); update(); },
      allow: () => ask('requestOverlayPermission'),
    },
  };

  // Some phones stop apps in the background to save battery, music or not. For the "Play in the background"
  // row in Settings (mobile-ui.js), and asked once by itself when the first song starts.
  const background = window.EclipseBackground = {
    allowed: () => plugin.backgroundStatus().then((r) => !!(r && r.unrestricted)).catch(() => true),
    // resolves with the answer once the system dialog is closed
    allow: () => plugin.allowBackground().then((r) => !!(r && r.unrestricted)).catch(() => false),
    // the maker's own list of apps that may keep running (PhoneInfo.java)
    openAutostart: () => ask('openAutostart'),
  };

  window.EclipseNative = {
    trimMemory: () => plugin.trimMemory().catch(() => {}),
    videoPip: (on) => plugin.videoPip({ on: !!on }).catch(() => {}),
    openUrl: (url) => plugin.openUrl({ url }).catch(() => { location.href = url; }),
    getAppEnvironment: () => plugin.getAppEnvironment().catch(() => ({})),
    openGoogleLogin: (opts) => plugin.openGoogleLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
    openSoundcloudLogin: (opts) => plugin.openSoundcloudLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
    openSpotifyLogin: (opts) => plugin.openSpotifyLogin(opts || {}).catch((err) => ({ success: false, error: err?.message || String(err) })),
    fetchWithCookie: (opts) => plugin.fetchWithCookie(opts),
    savedSongs: (ask) => plugin.savedSongs({ ask: !!ask }).catch(() => null),
    isPlaybackRunning: () => plugin.isPlaybackRunning().catch(() => ({ running: false, playing: false })),
    persistPlaybackStateSync: (state) => plugin.persistPlaybackStateSync({ state: typeof state === 'string' ? state : JSON.stringify(state) }).catch(() => ({ ok: false })),
    // App update (AppUpdater.java): background download with a notification, installer opened only from a tap.
    updater: {
      status: () => plugin.updateStatus().catch(() => null),
      start: (opts) => {
        const o = opts || {};
        return plugin.startUpdate({
          url: o.url,
          sha512: o.sha512,
          version: o.version,
          size: o.size,
        });
      },
      install: () => plugin.installUpdate(),
      openPermission: () => plugin.openInstallPermission(),
      onState: (fn) => (plugin.addListener ? plugin.addListener('updateState', fn) : null),
    },
    // Moving to a version with another signing key (features/move-data.js); Android only, the rejection says so
    saveData: (name, content) => plugin.saveData({ name, content }),
    pickData: () => plugin.pickData(),
    askUninstall: () => plugin.askUninstall(),
    installApk: (filePath, opts) => {
      const o = opts || {};
      return plugin.installApk({ filePath, sha512: o.sha512 || '' }).catch((e) => {
        console.warn('installApk failed', e);
        throw e;
      });
    },
  };
  const ASKED = 'eclipse_bg_asked';
  // Android 13+ shows an app's notifications only once it asked for them; many phones hide the playback notification
  // too, and then there is no play button after a game or a call took the music (#25). The island needs them as
  // well. Asked once, after the battery question (the key is older than this: phones asked for the island aren't
  // asked again). Before Android 13 notifications are on unless turned off, and then this does nothing.
  const NOTIFY_ASKED = 'eclipse_island_asked';
  const askNotificationsOnce = () => island.status().then((s) => {
    // vivo and iQOO before OriginOS 5 have no island: no unneeded permission question there.
    if (s.vendor === 'vivo' && !s.supported) return;
    if (s.notifications !== false || localStorage.getItem(NOTIFY_ASKED) || document.hidden) return;
    localStorage.setItem(NOTIFY_ASKED, '1');
    return island.allow({ settings: false });
  });
  const askOnce = () => {
    const first = localStorage.getItem(ASKED) || document.hidden ? Promise.resolve()
      : (localStorage.setItem(ASKED, '1'), background.allowed().then((ok) => { if (!ok) return background.allow(); }));
    first.then(askNotificationsOnce).catch(() => {});
  };

  function hook() {
    const c = core();
    if (!c || !c.audio) return;
    window.addEventListener('eclipse:track', () => { lastTicker = ''; update(); });
    window.addEventListener('eclipse:lyrics', update);
    if (core() && core().audio) {
      core().audio.addEventListener('timeupdate', () => {
        if (localStorage.getItem('eclipse_status_lyrics') !== '1') return;
        const c = core();
        if (!c || !c.audio) return;
        const line = currentTicker(c, c.audio);
        if (line !== lastTicker) { lastTicker = line; update(); }
      });
    }
    window.addEventListener('eclipse:loading', update);
    // the island over other apps comes when the app is left and goes when it is back
    document.addEventListener('visibilitychange', update);
    plugin.addListener('overlayAllowed', update);
    // the phone's own island refused Eclipse (vivo): offer Eclipse's own (own-island.js)
    plugin.addListener('islandRefused', () => { if (!overlayOn()) offerOwnIsland(island).catch(() => {}); });
    // phones without an island for Eclipse, or one that refused it before
    c.audio.addEventListener('playing', () => { offerOwnIsland(island).catch(() => {}); }, { once: true });
    wireNativeWords(plugin, update);
    window.addEventListener('eclipse:modes', update);
    ['playing', 'pause', 'seeked', 'ratechange', 'durationchange', 'ended'].forEach((ev) => c.audio.addEventListener(ev, update));
    c.audio.addEventListener('playing', askOnce, { once: true });
    plugin.addListener('action', ({ action, position } = {}) => {
      const st = core().state;
      if (action === 'play') { if (!st.isPlaying) core().togglePlay(); }
      else if (action === 'pause') { if (st.isPlaying) core().togglePlay(); }
      else if (action === 'next') core().next();
      else if (action === 'prev') core().prev();
      else if (action === 'seek' && Number.isFinite(position)) core().seek(position);
      else if (action === 'shuffle') core().toggleShuffle();
      else if (action === 'repeat') core().toggleRepeat();
      else if (action === 'seekBack10' && core().audio) core().seek(Math.max(0, (core().audio.currentTime || 0) - 10));
      else if (action === 'seekFwd10' && core().audio) {
        const dur = Number.isFinite(core().audio.duration) && core().audio.duration > 0 ? core().audio.duration : Infinity;
        core().seek(Math.min(dur, (core().audio.currentTime || 0) + 10));
      }
      // the native side already counts play / next / previous as playing; if nothing started, it hears so
      update();
    });
  }
  if (window.EclipseCore) hook(); else window.addEventListener('eclipse:ready', hook, { once: true });
};
