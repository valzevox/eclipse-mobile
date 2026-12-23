(() => {
  try {
    if (typeof window === 'undefined' || window.__eclipseFetchPatched) return;
    const api = window.electronAPI;
    const token = api && api.serverToken;
    if (!token) return;
    const origFetch = window.fetch ? window.fetch.bind(window) : null;
    if (!origFetch) return;
    window.__eclipseFetchPatched = true;
    window.fetch = function (input, init) {
      try {
        const raw = typeof input === 'string' ? input : (input && input.url) || '';
        if (raw.startsWith('http://127.0.0.1:') && new URL(raw).pathname.startsWith('/api/')) {
          const opts = Object.assign({}, init || {});
          const headers = new Headers(opts.headers || (input && input.headers) || undefined);
          headers.set('X-Eclipse-Token', token);
          opts.headers = headers;
          return origFetch(input, opts);
        }
      } catch (e) {}
      return origFetch(input, init);
    };
  } catch (e) {}
})();

// localStorage (~5 MB) holds favorites, playlists, history, the queue and Encore. When it was full, every
// setItem threw: a song tap failed before the stream was even requested and new favorites vanished on restart.
// Free what can be rebuilt (the phone debug log, old Encore days) and retry; if it still doesn't fit, report
// it once a minute instead of throwing into whatever the app was doing.
(() => {
  try {
    const orig = Storage.prototype.setItem;
    let reportedAt = 0;
    Storage.prototype.setItem = function setItem(key, value) {
      try { return orig.call(this, key, value); } catch (e) {
        if (!e || (e.name !== 'QuotaExceededError' && e.code !== 22 && e.code !== 1014)) throw e;
        try { if (key !== 'eclipse_debug_log') this.removeItem('eclipse_debug_log'); } catch (_) {}
        try { if (key !== 'eclipse_i18n_snap') this.removeItem('eclipse_i18n_snap'); } catch (_) {}
        try { if (window.EclipseEncore && window.EclipseEncore.compact) window.EclipseEncore.compact(90); } catch (_) {}
        try { return orig.call(this, key, value); } catch (e2) {
          if (Date.now() - reportedAt > 60000) { reportedAt = Date.now(); window.dispatchEvent(new CustomEvent('eclipse:storage-full', { detail: key })); }
        }
      }
    };
  } catch (e) {}
})();

(() => {
  let lastErrLogReset = Date.now();
  let errLogCount = 0;
  function reportError(level, message, stack) {
    if (!window.electronAPI || typeof window.electronAPI.logError !== 'function') return;
    const now = Date.now();
    if (now - lastErrLogReset > 60000) {
      lastErrLogReset = now;
      errLogCount = 0;
    }
    if (errLogCount < 20) {
      errLogCount++;
      window.electronAPI.logError(level, message, stack);
    }
  }
  window.__eclipseLogError = reportError;
  window.addEventListener('error', (e) => {
    reportError('ERROR', e.message || String(e), e.error ? e.error.stack : null);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    const msg = (reason && reason.message) ? reason.message : String(reason);
    const stack = (reason && reason.stack) ? reason.stack : null;
    reportError('ERROR', msg, stack);
  });
})();

(function runEclipseSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const perf = /^(1|true)$/.test(localStorage.getItem('eclipse_perf_mode') || '');
  const reduced = localStorage.getItem('eclipse_adv_reduce_motion') === 'true' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (perf || reduced) { splash.remove(); return; }
  const finish = () => {
    if (!splash.isConnected || splash.classList.contains('hide')) return;
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 480);
  };
  setTimeout(finish, 1150);
})();

document.addEventListener('DOMContentLoaded', async () => {
  // functions living in modules/*.js under an eclipse* name (bare names stay local to this closure)
  /* showToast: eclipseShowToast (modules) */
  /* openModal: eclipseOpenModal (modules) */
  /* closeModal: eclipseCloseModal (modules) */
  /* renderFavoritesView: eclipseRenderFavoritesView (modules) */
  /* splitArtists: eclipseSplitArtists (modules) */
  wireTry();
  window.LiquidMotion = LiquidMotion;
  injectM3Shapes();

  // UI language (i18n.js): T('English') now, Tf('{0} songs', n) with values that are never translated,
  // Tm(...) for a toast or I18N.text(el, ...) that keep up when the translation comes in or the language changes.
  // Only literal strings go in: anything from the library or typed by someone goes into the {0} slots.
  I18N = window.EclipseI18n || { T: (s) => s, Tf: (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : '')), lang: 'en', text: (el, s, ...a) => { if (el) el.textContent = String(s).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : '')); }, ready: () => Promise.resolve(), connect() {}, setLang: async () => true, refresh() {} };
  wireI18N();
  T = (s) => I18N.T(s);
  Tf = (s, ...args) => I18N.Tf(s, ...args);
  Tm = (s, ...args) => I18N.Tm(s, ...args);
  // what upstream Eclipse (and plugins written for it) call
  window.t = T;
  window.applyI18n = (lang) => I18N.setLang(lang);
  wireI18N2();

  wireLocalStorage();

  savedScale = parseFloat(localStorage.getItem('devsize_ui_scale') || '100'); // shared with modules (modules/core/app-state.js)
  applyScale(savedScale);

  wireAddEventListener();

  defaultVfx = {
    ambientGlow: true,
    bassPulse: false,
    vinylSpin: false,
    soundwaveRings: false,
    borderGlow: false,
    particles: false,
    backdropBlur: false,
    crt: false,
    grain: false,
    lyricsSpotlight: false
  }; // shared with modules (modules/core/app-state.js)

  const rawCustomPresets = safeArray('devsize_custom_presets');
  normalizedCustomPresets = rawCustomPresets.map(normalizePreset).filter(Boolean); // shared with modules (modules/core/app-state.js)

  const savedVolumeRaw = parseFloat(localStorage.getItem('eclipse_volume'));
  savedVolume = Number.isFinite(savedVolumeRaw) ? Math.max(0, Math.min(1, savedVolumeRaw)) : 0.85; // shared with modules (modules/core/app-state.js)
  // on unless switched off: speed, pitch and effects reset every launch was mistaken for a bug (issue #5)
  soundPersistenceEnabled = localStorage.getItem('eclipse_persist_sound_settings') !== '0';

  savedSound = loadSoundSettings(); // shared with modules (modules/core/app-state.js)

  wireState();

  migrateAddedAt();

  applyFont(state.eclipseFont);

  if (window.electronAPI && window.electronAPI.getServerPort) {
    try {
      state.serverPort = await window.electronAPI.getServerPort();
    } catch (e) {
      console.warn('Failed to get server port:', e);
    }
  }

  // other languages: what this device translated before, then whatever is still missing (English: nothing)
  I18N.connect(`http://127.0.0.1:${state.serverPort}`);

  checkToolsStatus(true);
  let hasNotifiedMediaKeysActive = false;

  wireMediaActions();
  registerMediaActions();

  // Old Android WebViews (before Chrome 111) have no color-mix(): a color built with it was thrown away and all
  // text came out black. They get the plain color instead (the transparency sliders do nothing there).
  const hasColorMix = !!(window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, red 50%, transparent)'));
  tint = (hex, v) => (hasColorMix ? `color-mix(in srgb, ${hex} var(${v}), transparent)` : hex);

  currentEffectiveMode = state.themeMode === 'auto' ? 'dark' : state.themeMode;

  wireGetElementById();

  wireBlock();

  wireSliderScale();

  const savedFontScale = localStorage.getItem('eclipse_font_scale') || '100';
  fontVal = parseInt(savedFontScale, 10) || 100; // shared with modules (modules/core/app-state.js)
  wireSliderFontScale();
  document.documentElement.style.setProperty('--font-scale', ((fontVal / 100) * 0.95 * 1.25).toString());

  savedRadius = localStorage.getItem('eclipse_corner_radius') || '16'; // shared with modules (modules/core/app-state.js)
  wireSliderCornerRadius();
  document.documentElement.style.setProperty('--md-shape-corner-l', `${savedRadius}px`);
  document.documentElement.style.setProperty('--md-shape-corner-m', `${Math.max(0, parseInt(savedRadius) - 4)}px`);

  applyReducedMotionSetting();

  savedBannerBlur = parseInt(localStorage.getItem('eclipse_banner_blur') || '3', 10); // shared with modules (modules/core/app-state.js)
  savedBannerOpacity = parseInt(localStorage.getItem('eclipse_banner_opacity') || '100', 10); // shared with modules (modules/core/app-state.js)
  savedBannerFade = parseInt(localStorage.getItem('eclipse_banner_fade') || '38', 10); // shared with modules (modules/core/app-state.js)
  savedBannerFit = localStorage.getItem('eclipse_banner_fit') || 'zoom'; // shared with modules (modules/core/app-state.js)

  document.documentElement.style.setProperty('--banner-blur', `${savedBannerBlur}px`);
  document.documentElement.style.setProperty('--banner-opacity', `${savedBannerOpacity / 100}`);
  document.documentElement.style.setProperty('--banner-fade-base', `${savedBannerFade}%`);
  document.documentElement.style.setProperty('--banner-fade-end', `${savedBannerFade}%`);
  applyBannerFit(savedBannerFit);

  applyUiOpacity();

  updateThemeFromState();

  wireSliderIntensity();

  railDrawer = document.getElementById('rail-drawer');
  sidebarEl = document.querySelector('.sidebar');
  btnTogglePresets = document.getElementById('btn-toggle-presets-drawer');
  btnTogglePlaylists = document.getElementById('btn-toggle-playlists-drawer');
  btnCloseDrawer = document.getElementById('btn-close-rail-drawer'); // shared with modules (modules/core/app-state.js)
  sectionPresets = document.getElementById('drawer-section-presets');
  sectionPlaylists = document.getElementById('drawer-section-playlists');
  drawerTitle = document.getElementById('rail-drawer-title');

  wireBtnTogglePresets();

  wireBtnCloseDrawer();

  document.addEventListener('click', resumeAudioOnce);
  document.addEventListener('keydown', resumeAudioOnce);

  wireAddEventListener2();

  PRESS_MIN = 180; // shared with modules (modules/core/app-state.js)
  wireAddEventListener3();

  RIPPLE_SEL = '.btn-pill-primary, .btn-outline-pill, .btn-icon-pill, .chip-btn, .control-btn, .rail-icon-btn, .preset-chip, .theme-mode-btn, .nav-item, .settings-nav-btn, .audio-tab, .titlebar-btn, .mix-card, .track-row'; // shared with modules (modules/core/app-state.js)
  wireAddEventListener4();
  wireRemoveEventListener();

  wireBtnEditCurrentTrack();
  wireBtnCancelRenameTrack();

  audioEngine = new window.EclipseAudioEngine();
  window.audioEngine = audioEngine;
  animationFrameId = null;
  isPhoneApp = document.documentElement.classList.contains('is-mobile');
  window.addEventListener('eclipse:storage-full', () => eclipseShowToast(Tm('Storage is full: some changes could not be saved'), 'error'));
  // phones look less often, and take a bigger step each time (audio/phone-audio.js)
  levelStep = isPhoneApp ? 0.18 : 0.05; // shared with modules (modules/core/app-state.js)
  wireNativeAudio();

  syncSettingsSlidersToState();
  updateHqRouting();
  renderPresets();
  wireTrackAudio();

  // ---- Eclipse 43: visualizer drawn wide behind the player bar, and the "connected" (one liquid wave) style ----
  // Same analyser and frame cap as the other visualizers; off in performance mode, and phones have no analyser.
  vizConnected = localStorage.getItem('eclipse_viz_connected') === '1';
  window.addEventListener('resize', resizeCanvases);
  setTimeout(resizeCanvases, 100);

  let smoothAmplitude = 0;
  let smoothPhase = 0;

  wireAddEventListener5();

  FADE_IMG_SEL = '.track-row-thumb, .my-wave-track-cover, .quick-play-pill-img'; // shared with modules (modules/core/app-state.js)
  document.addEventListener('load', markImgLoaded, true);
  document.addEventListener('error', markImgLoaded, true);
  wireAddEventListener6();
  applyLyricsEase();
  applyLyricsGradientTightness();

  wireBtnLyricsMode();

  window.openTvKaraoke = openTvKaraoke;
  window.closeTvKaraoke = closeTvKaraoke;

  wireBtnTvKaraoke();

  btnTvkPrev = document.getElementById('btn-tvk-prev'); // shared with modules (modules/core/app-state.js)
  btnTvkPlay = document.getElementById('btn-tvk-play'); // shared with modules (modules/core/app-state.js)
  btnTvkNext = document.getElementById('btn-tvk-next'); // shared with modules (modules/core/app-state.js)
  wireBtnTvkPrev();
  wireBtnTvkNext();
  wireBtnTvkPlay();
  canPickOutput = !isPhoneApp && !!(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) && !!el.nativeAudio && typeof el.nativeAudio.setSinkId === 'function';
  outputDeviceId = (() => { try { return localStorage.getItem(OUTPUT_DEVICE_KEY) || ''; } catch (e) { return ''; } })();
  wireGetElementById2();

  wireTVK_FONTS();
  isCurrentSong = (s) => !!(s && state.currentTrack && (state.currentTrack.title || '') === s.title && (state.currentTrack.artist || '') === s.artist);

  wireBtnAddCustomLyrics();
  wireBtnRestartSync();
  wireBtnCancelSync();
  window.addEventListener('beforeunload', () => { isAppClosing = true; });

  window.pauseSmooth = pauseSmooth;
  window.playSmooth = playSmooth;
 // the song the queue ended on with repeat off, see the 'ended' handler

  if (el.nativeAudio) {
    el.nativeAudio.addEventListener('error', () => {
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      // only an error on the song that is actually loaded counts (unloading one between songs is not a failure)
      if (!state.currentTrack || (!el.nativeAudio.src && !hlsInstance)) return;
      if (preparedSongFailed()) return; // the last song, loaded ahead at start-up (modules/last-session.js)
      logPlaybackIssue('Audio element error', null);
      state.isPlaying = false;
      document.body.classList.remove('is-playing');
      if (tryProxyFallback(state.loadToken, state.currentTrack)) return;
      if (retryFresh(state.loadToken, state.currentTrack)) return;
      updatePlayPauseButton(false, false);
      if (skipUnplayable(state.loadToken, state.currentTrack)) return;
      if (state.currentTrack.platform === 'local') eclipseShowToast(Tm('File missing from library'));
      else eclipseShowToast(Tm('Could not play this song. Try again or skip.'), 'error');
    });

    el.nativeAudio.addEventListener('waiting', () => {
      updatePlayPauseButton(state.isPlaying, true);
      if (!el.nativeAudio.paused) watchStall();
    });
    el.nativeAudio.addEventListener('stalled', () => { if (!el.nativeAudio.paused) watchStall(); });
    ['playing', 'pause', 'emptied'].forEach((ev) => el.nativeAudio.addEventListener(ev, clearStall));

    // A stream that stops delivering mid-song (an expired or throttled link) is looked up afresh after 12 s
    // and continues where it stopped, instead of spinning forever (Eclipse 44)
    let stallTimer = null;
    function clearStall() { if (stallTimer) clearTimeout(stallTimer); stallTimer = null; }
    function watchStall() {
      clearStall();
      const token = state.loadToken;
      const track = state.currentTrack;
      stallTimer = setTimeout(() => {
        stallTimer = null;
        const a = el.nativeAudio;
        if (token !== state.loadToken || track !== state.currentTrack || a.paused || a.readyState >= 3) return;
        if (!track || track.platform === 'local' || state.trackLoading || !navigator.onLine) return;
        const pos = a.currentTime || 0;
        console.warn('Track playback: stalled, looking the stream up again');
        const resume = () => { a.removeEventListener('loadedmetadata', resume); if (token === state.loadToken && pos > 1 && (!a.duration || pos < a.duration - 2)) a.currentTime = pos; };
        a.addEventListener('loadedmetadata', resume);
        const signal = state.currentAbortController ? state.currentAbortController.signal : undefined;
        attachStream(track, track.url, track.id, token, signal, true).then((ok) => { if (ok) applyAudioSettings(); else a.removeEventListener('loadedmetadata', resume); }, () => a.removeEventListener('loadedmetadata', resume));
      }, 12000);
    }

    // Each look-up starts yt-dlp, which can run a JavaScript runtime at full CPU (#16), so the computer
    // only looks up the one song that plays next, and only near the end of this one. Phones download
    // whole songs to play them, so they start on that halfway through.
    prefetchNextQueueTrackFn = prefetchNextQueueTrack;
    async function prefetchNextQueueTrack() {
      const nextTrack = state.isShuffle ? planShuffleNext() : (state.queue && state.queue.slice(state.queueIndex + 1).find((t) => !isBlocked(t)));
      // fetched ahead at ~128 kbps (quality=128), like the Trending songs (modules/home.js): chart songs are looked up
      // first, and the official audio the tap will play is the one fetched. Local, Facebook and TikTok songs are skipped.
      if (!canPrecacheTrack(nextTrack)) return;
      try {
        if (!await resolveChartTrack(nextTrack)) return;
        const t = await precacheTarget(nextTrack);
        fetch(`http://127.0.0.1:${state.serverPort}/api/${isPhoneApp ? 'stream-info' : 'prefetch'}?${precacheQuery(t)}&next=1`).catch(() => {});
      } catch (e) {}
    }

    el.nativeAudio.addEventListener('playing', () => {
      failStreak = 0;
      state.isPlaying = true;
      setTrackLoading(false);
      registerMediaActions();
      document.body.classList.add('is-playing');
      updatePlayPauseButton(true, false);
      // phones warm up the next two songs (staggered) so skipping or a slow network never leaves a gap;
      // the computer looks up only the next one, near the end of this one (prefetchNextQueueTrack, #16)
      const upcoming = !isPhoneApp ? [] : state.isShuffle ? [planShuffleNext()] : [1, 2].map(ahead => state.queue && state.queue[state.queueIndex + ahead]);
      upcoming.forEach((nextTrack, k) => {
        if (nextTrack && nextTrack.url && nextTrack.platform !== 'local' && nextTrack.platform !== 'facebook') {
          setTimeout(() => {
            fetch(`http://127.0.0.1:${state.serverPort}/api/prefetch?url=${encodeURIComponent(nextTrack.url)}&id=${encodeURIComponent(nextTrack.id || '')}&platform=${nextTrack.platform || state.platform}&title=${encodeURIComponent(nextTrack.title || '')}&artist=${encodeURIComponent(nextTrack.artist || '')}&duration=${encodeURIComponent(nextTrack.duration || 0)}&thumbnail=${encodeURIComponent(nextTrack.thumbnail || '')}`).catch(() => {});
          }, 2000 + k * 6000);
        }
      });
    });

    el.nativeAudio.addEventListener('canplay', () => {
      updatePlayPauseButton(state.isPlaying, false);
    });

    el.nativeAudio.addEventListener('play', () => {
      emitPluginEvent('play');
      if (!hasNotifiedMediaKeysActive) {
        hasNotifiedMediaKeysActive = true;
        if (window.electronAPI && window.electronAPI.mediaKeysActive) {
          window.electronAPI.mediaKeysActive();
        }
      }
      updatePlayPauseButton(true, false);
      if (!state.isPlaying) {
        state.isPlaying = true;
        document.body.classList.add('is-playing');
        if (el.coverContainer && state.vfx.vinylSpin) el.coverContainer.classList.add('spinning');
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }
        sendStateToServer();
        updateMediaSession();
      }
      updateMediaPositionState();
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      hasDrawnPausedFrame = false;
      if (!animationFrameId) startVisualizers();
      if (audioEngine) {
        if (audioEngine.resumeAudioContext) audioEngine.resumeAudioContext();
        audioEngine._applyMasterVolume();
      }
      if (crossfadeFadeInPending) {
        crossfadeFadeInPending = false;
        crossfadeFadeIn();
      }
      sendStateToServer();
      updateMediaSession();
      if (typeof m3cStart === 'function') m3cStart();
    });

    el.nativeAudio.addEventListener('pause', () => {
      if (!el.nativeAudio.ended) cancelEndFade();
      emitPluginEvent('pause');
      updatePlayPauseButton(false, false);
      if (state.isPlaying) {
        state.isPlaying = false;
        document.body.classList.remove('is-playing');
        if (el.coverContainer) el.coverContainer.classList.remove('spinning');
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
        sendStateToServer();
        updateMediaSession();
      }
      updateMediaPositionState();
      if (audioEngine) {
        if (audioEngine.suspendAudioContextDebounced) audioEngine.suspendAudioContextDebounced(5000);
        if (audioEngine.setAnalyserEnabled) audioEngine.setAnalyserEnabled(false);
      }
      if (typeof applyM3Cover === 'function') applyM3Cover();
    });

    el.nativeAudio.addEventListener('ended', () => {
      updatePlayPauseButton(false, false);
      if (sleepStopsHere()) {
        applySleepTimer(null);
        cancelEndFade();
        queueEndedToken = state.loadToken; // Play goes on with the next song
        saveQueueState();
        return;
      }
      if (loopActive()) { // B right at the end, with the timers asleep in the background
        cancelEndFade();
        el.nativeAudio.currentTime = window.EclipseABLoop.state().a;
        playSmooth();
        return;
      }
      countSleepSong();
      const again = takeSongRepeat();
      if (audioEngine) {
        if (audioEngine.suspendAudioContextDebounced) audioEngine.suspendAudioContextDebounced(5000);
        if (audioEngine.setAnalyserEnabled) audioEngine.setAnalyserEnabled(false);
      }
      // a song that faded out (Crossfade) hands over to one that fades in
      const fadedOut = crossfadeTriggered && !again && !queueFinished();
      if (!fadedOut) cancelEndFade();
      if (again) {
        el.nativeAudio.currentTime = 0;
        playSmooth();
      } else if (queueFinished()) {
        // repeat is off and that was the last song: stop here; play starts the queue over
        queueEndedToken = state.loadToken;
        saveQueueState();
      } else {
        if (fadedOut) crossfadeFadeInPending = true;
        state._isNaturalEnding = true;
        try {
          playNext();
        } finally {
          state._isNaturalEnding = false;
        }
      }
    });

    // speed / pitch (Sound settings) for every song: iPhones put playbackRate back to 1 once a new song
    // has loaded, which undid the settings applied when it started loading (issue #5)
    const keepPlaybackRate = () => {
      if (!audioEngine || !audioEngine.playbackFor) return;
      const { rate, preservePitch } = audioEngine.playbackFor();
      const a = el.nativeAudio;
      if (Math.abs(a.playbackRate - rate) > 0.001 || a.preservesPitch !== preservePitch) audioEngine.applySettings(a);
    };
    ['loadedmetadata', 'canplay', 'playing'].forEach(ev => el.nativeAudio.addEventListener(ev, keepPlaybackRate));

    // The iPhone's Now Playing widget moves its progress bar on its own from the last position and rate it was
    // given. Told only at play / pause, it kept the rate WebKit had reset to 1 before the song's speed was put
    // back (a sped-up song's bar lagged), and a length that wasn't known yet (#26). Tell it again whenever any
    // of them changes, and now and then while playing.
    let positionSentAt = 0;
    const sendPosition = () => { positionSentAt = Date.now(); updateMediaPositionState(); };
    ['ratechange', 'durationchange', 'loadedmetadata', 'seeked', 'playing'].forEach(ev => el.nativeAudio.addEventListener(ev, sendPosition));
    el.nativeAudio.addEventListener('timeupdate', () => {
      if (!el.nativeAudio.paused && Date.now() - positionSentAt > 10000) sendPosition();
    });

    el.nativeAudio.addEventListener('durationchange', () => {
      const audio = el.nativeAudio;
      if (state.currentTrack && Number.isFinite(audio.duration) && audio.duration > 1) {
        const newDur = Math.round(audio.duration);
        // the length of what really plays: the lyrics go by it, not by what the official-audio lookup expected
        state._mediaDur = audio.duration;
        state._mediaDurFor = state.currentTrack;
        // after this handler: the length it corrects below is the one the lyrics have to fit
        setTimeout(refreshLyricsForAudio, 0, state.currentTrack);
        // the silence at the start of what now plays moves the lyrics (measured once per source)
        if (typeof measureLyricsLeadIn === 'function') measureLyricsLeadIn(state.currentTrack);
        if (Math.abs(audio.duration - (state.currentTrack.duration || 0)) > 1.5) {
          state.currentTrack.duration = newDur;
          const tid = state.currentTrack.id;
          if (Array.isArray(state.queue)) {
            state.queue.forEach((t) => { if (t && t.id === tid) t.duration = newDur; });
          }
          if (Array.isArray(state.playlists)) {
            state.playlists.forEach((p) => {
              if (p && Array.isArray(p.tracks)) {
                p.tracks.forEach((t) => { if (t && t.id === tid) t.duration = newDur; });
              }
            });
          }
        }
        if (el.timeDuration) el.timeDuration.textContent = formatDuration(newDur);
      }
      updateMediaPositionState();
    });

    el.nativeAudio.addEventListener('seeked', () => {
      if (xfade.prep && !xfade.prep.started && xfade.prep.arm) xfade.prep.arm();
      cancelEndFade(); // timeupdate fades again from here if the seek stayed inside the last seconds
      updateMediaPositionState();
      updateDiscordPresence();
      state.forceLyricsScroll = true;
      state.forceSnapLyrics = true;
      state.lastActiveLyricIdx = -1;
      if (state.isRightPanelOpen || state.isTvKaraokeOpen) {
        updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      }
    });

    let lastTimeupdateSec = -1;
    el.nativeAudio.addEventListener('timeupdate', () => {
      sleepTimerTick();
      if (enforceTrackTrim()) return;
      const cur = (el.nativeAudio && Number.isFinite(el.nativeAudio.currentTime)) ? el.nativeAudio.currentTime : 0;
      const dur = (el.nativeAudio && Number.isFinite(el.nativeAudio.duration) && el.nativeAudio.duration > 0)
        ? el.nativeAudio.duration
        : (state.currentTrack && Number.isFinite(state.currentTrack.duration) ? state.currentTrack.duration : 0);
      if (state.isTvKaraokeOpen) syncTvkProgress(cur, dur);
      if (miniLyricsShown()) updateMiniLyricsHighlight(cur);

      // Crossfade (off by default): fade the song out over its last X seconds while it keeps playing; the
      // 'ended' handler starts the next one, which fades in. This used to skip to the next song X seconds before
      // the end, which cut every song short by the crossfade length (#22).
      // With overlap (#29) the last X seconds move to a second player that plays them to the end while the next
      // song starts (prepareCrossfade); the song itself is never cut short.
      // With AutoMix on, mixWindow() picks the moment and the length (modules/automix-ui.js).
      mixPrepare(cur, dur);
      const trim = state.currentTrack && window.EclipseTrim ? getTrackTrim(state.currentTrack) : null;
      const trimmed = !!trim && window.EclipseTrim.isActive(trim) && trim.end < dur;
      const hardEnd = trimmed ? trim.end : mixSongEnd(dur);
      const win = !xfade.prep && !crossfadeTriggered ? mixWindow(hardEnd, trimmed) : null;
      // the second player can't be moved past the length it knows, which is short for AAC files: start before it
      const X = win && win.length > 0 ? Math.max(win.length, win.end - dur + 0.5) : 0;
      if (X > 0 && !crossfadeTriggered && !songRepeats() && !loopActive() && !el.nativeAudio.paused && audioEngine && !audioEngine.isLiveStream(el.nativeAudio) && window.EclipseTrim) {
        const step = !sleepStopsHere() && canOverlap(el.nativeAudio) && !queueFinished() ? window.EclipseTrim.crossfadeStep(cur, win.end, X, el.nativeAudio.playbackRate) : null;
        if (step && !xfade.prep) {
          prepareCrossfade(window.EclipseTrim.crossfadePoint(win.end, X), win.end, { ...win, hardEnd });
        } else if (!step && !xfade.prep) {
          const fade = window.EclipseTrim.endFadeSeconds(cur, hardEnd, X, el.nativeAudio.playbackRate);
          if (fade > 0 && !sleepFade) fadeOutSongEnd(hardEnd, fade);
        }
      }

      if (state.isPlaying && nextPrefetchDue(cur, dur) && !state.nextTrackPrefetched) {
        state.nextTrackPrefetched = true;
        prefetchNextQueueTrack();
      }

      if (!state.isPlaying && typeof m3cDraw === 'function' && typeof m3cEnabled === 'function' && m3cEnabled()) {
        m3cDraw(performance.now());
      }

      if (isDraggingScrubber || state.isPlaying) return;
      const roundedSec = Math.floor(cur);
      if (lastTimeupdateSec === roundedSec) return;
      lastTimeupdateSec = roundedSec;
      if (state.isRightPanelOpen || state.isTvKaraokeOpen) {
        updateSyncedLyricsHighlight(cur);
      }
      if (el.timeCurrent) el.timeCurrent.textContent = formatDuration(cur);
      if (el.timeDuration) el.timeDuration.textContent = formatDuration(dur);
    });
  }

  // Pointer events (not mouse events) so a finger drag scrubs too: on Android a touch drag never fires
  // mousemove, only the tap's synthesized mousedown/mouseup, so only tapping used to seek (#21).
  scrubberPointerId = null; // shared with modules (modules/core/app-state.js)
  wireScrubberTrack();

  wireAddEventListener7();

  window.addEventListener('pointerup', (e) => endScrub(e, true));
  window.addEventListener('pointercancel', (e) => endScrub(e, false));
  window.updateFade = updateFade;

  wirePresetsContainer();

  // ---- saved albums: the heart on an album page and the Albums tab (Settings > Tracks > Show Albums tab) ----
  // Kept in eclipse_saved_albums, the same on every linked device (sync.js). library-pages.js decides what is
  // "the same album" and what a saved album keeps.
  Lib = window.EclipseLibrary;
  getSavedAlbums = () => safeArray(SAVED_ALBUMS_KEY);
  // the Albums tab and the heart only show when Settings > Tracks > Show Albums tab is on
  btnShowAlbums = document.getElementById('btn-show-albums');
  wireBtnShowAlbums();
  btnSaveAlbum = document.getElementById('btn-save-album');
  wireBtnSaveAlbum();
  getMixFeedback = () => Lib.cleanFeedback(safeJson(MIX_FEEDBACK_KEY, null));
  btnDmLike = document.getElementById('btn-dm-like'); // shared with modules (modules/core/app-state.js)
  btnDmDislike = document.getElementById('btn-dm-dislike'); // shared with modules (modules/core/app-state.js)
  wireBtnDmLike();
  btnDownloadAlbum = document.getElementById('btn-download-album'); // shared with modules (modules/core/app-state.js)
  wireBtnDownloadAlbum();
  window.openAlbum = openAlbum;
  window.updateRowFade = updateRowFade;
  wireAddEventListener8();
  // rows drawn without bindHorizontalWheel (For you: artists and songs, Your playlists, an artist's namesakes)
  // scrolled the whole page under the wheel (#10): one listener for all of them
  SIDEWAYS_ROWS = '.fy-row, .home-pl-row, .sp-row, .search-albums-row'; // shared with modules (modules/core/app-state.js)
  wireAddEventListener9();
  window.bindHorizontalWheel = bindHorizontalWheel;
  renderBlockedSettings();

  document.addEventListener('click', closeTrackContextMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTrackContextMenu(); });
  window.addEventListener('blur', closeTrackContextMenu);
  window.addEventListener('resize', closeTrackContextMenu);
  document.addEventListener('scroll', closeTrackContextMenu, true);
  wireGetElementById3();
  artistBioModal = document.getElementById('artist-bio-modal'); // shared with modules (modules/core/app-state.js)
  btnArtistBioMore = document.getElementById('btn-artist-bio-more'); // shared with modules (modules/core/app-state.js)
  wireGetElementById4();
  btnArtistTracksToggle = document.getElementById('btn-artist-tracks-toggle'); // shared with modules (modules/core/app-state.js)
  wireBtnArtistTracksToggle();
  getFollowedArtists = () => safeArray(FOLLOWED_ARTISTS_KEY);
  btnArtistFollow = document.getElementById('btn-artist-follow'); // shared with modules (modules/core/app-state.js)
  wireBtnArtistFollow();
  btnArtistBlock = document.getElementById('btn-artist-block'); // shared with modules (modules/core/app-state.js)
  wireBtnArtistBlock();

  wirePlaybarArtist();

  wireRightPanelArtist();

  wireFavoritesSort();

  wireLocalSearchInput();
  window.eclipseArtNext = nextTrackArt;
  (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(backfillTrackArt);

  wirePlaylistsList();

  wireFavoritesTracksList();

  wirePlaylistSort();

  // A playlist's description, written right on the page ("Add a description..."); it goes wherever the
  // playlist goes (sync, share links keep to name and songs)
  playlistDescEl = document.getElementById('playlist-detail-desc'); // shared with modules (modules/core/app-state.js)
  wirePlaylistDescEl();
  btnSharePlaylist = document.getElementById('btn-share-playlist'); // shared with modules (modules/core/app-state.js)
  wireBtnSharePlaylist();
  window.addEventListener('eclipse:deeplink', onPlaylistDeeplink);
  window.addEventListener('eclipse:deeplink', onPlaylistDeeplink);

  wireBtnPlayPlaylist();
  btnShufflePlaylist = document.getElementById('btn-shuffle-playlist'); // shared with modules (modules/core/app-state.js)
  wireBtnShufflePlaylist();

  wireFavAllPlaylist();
  // tracks waiting for the playlist that "New playlist" in the add dialog is about to create
  tracksForNewPlaylist = null; // shared with modules (modules/core/app-state.js)

  let stackRaf = 0;
  const stackObserver = new MutationObserver(() => { if (stackRaf) return; stackRaf = requestAnimationFrame(() => { stackRaf = 0; refreshStacks(); }); });
  ['.sidebar-nav', '.settings-nav', '#audio-tabs'].forEach((s) => { const n = document.querySelector(s); if (n) stackObserver.observe(n, { attributes: true, attributeFilter: ['class', 'style'], childList: true, subtree: true }); });

  window.addEventListener('resize', () => updateNavIndicator(false));
  wireFonts();
  sidebarNavElem = document.querySelector('.sidebar-nav'); // shared with modules (modules/core/app-state.js)
  wireSidebarNavElem();

  setPlayPauseState(false, false);

  wireBtnResetVfx();

  wireElectronAPI();

  wireNavDiscover();
  navArtistsBtn = document.getElementById('nav-artists'); // shared with modules (modules/core/app-state.js)
  wireNavArtistsBtn();
  wireNavQueue();
  // a whole folder (and its subfolders) at once: computers only, phones pick files
  btnAddLocalFolder = document.getElementById('btn-add-local-folder'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI2();

  wireBtnAutoRemix();

  wireBtnSavePresetDialog();

  wireBtnConfirmSavePreset();

  wireNewPresetName();

  wireBtnCancelRenamePreset();

  wireBtnConfirmRenamePreset();

  wireRenamePresetName();

  deletePresetModal = document.getElementById('delete-preset-modal'); // shared with modules (modules/core/app-state.js)
  btnCancelDeletePreset = document.getElementById('btn-cancel-delete-preset'); // shared with modules (modules/core/app-state.js)
  btnConfirmDeletePreset = document.getElementById('btn-confirm-delete-preset'); // shared with modules (modules/core/app-state.js)

  wireBtnCancelDeletePreset();

  // Slide-over drawer: "Now playing" (cover + lyrics) and "Queue" tabs, closed by default.
  btnToggleQueue = document.getElementById('btn-toggle-queue');
  drawerTabs = document.querySelectorAll('.drawer-tab');
  wireBtnToggleLyricsPanel();
  wireBtnToggleQueue();
  wireBtnCloseRightPanel();
  drawerTabs.forEach(t => t.addEventListener('click', () => openPanelDrawer(t.dataset.drawerTab)));
  wireAddEventListener10();
  syncDrawerUI();

  wirePanelResize();

  wireSearchInput();

  wireSearchIconBtn();

  wireSearchClearBtn();
  wireSearchSuggest();
  const savedPlatform = localStorage.getItem('eclipse_platform') || 'all';
  setPlatform(savedPlatform, false);

  wirePlatformAll();
  wirePlatformSc();

  engineApiDropdown = document.getElementById('engine-api-dropdown'); // shared with modules (modules/core/app-state.js)
  engineApiTrigger = document.getElementById('engine-api-trigger'); // shared with modules (modules/core/app-state.js)
  engineApiMenu = document.getElementById('engine-api-menu'); // shared with modules (modules/core/app-state.js)
  wireEngineApiDropdown();

  btnCompactEngineBtns = document.getElementById('btn-compact-engine-btns'); // shared with modules (modules/core/app-state.js)
  isCompactEngine = localStorage.getItem('eclipse_compact_engine_btns') === '1'; // shared with modules (modules/core/app-state.js)
  document.body.classList.toggle('compact-engine-btns', isCompactEngine);
  wireBtnCompactEngineBtns();

  btnHideEngineBtns = document.getElementById('btn-hide-engine-btns'); // shared with modules (modules/core/app-state.js)
  isHideEngine = localStorage.getItem('eclipse_hide_engine_btns') === '1'; // shared with modules (modules/core/app-state.js)
  document.body.classList.toggle('hide-engine-btns', isHideEngine);
  wireBody();

  btnPersistSound = document.getElementById('btn-persist-sound-settings'); // shared with modules (modules/core/app-state.js)
  wireBtnPersistSound();

  wireBtnPlayPause();
  setRepeatMode(state.repeatMode);
  wireBtnRepeat();

  window.toggleShuffle = () => el.btnShuffle && el.btnShuffle.click();
  window.toggleRepeat = () => el.btnRepeat && el.btnRepeat.click();

  syncVolumeControls();
  wireVolumeSlider();
  wireTvkVolumeSlider();

  wireBtnVolumeMute();

  wireBtnToggleFav();

  wirePlaylistSearchInput();
  wireBtnBackPlaylists();

  deletePlaylistModal = document.getElementById('delete-playlist-modal'); // shared with modules (modules/core/app-state.js)
  deletePlaylistMsg = document.getElementById('delete-playlist-msg'); // shared with modules (modules/core/app-state.js)
  btnCancelDeletePlaylist = document.getElementById('btn-cancel-delete-playlist'); // shared with modules (modules/core/app-state.js)
  btnConfirmDeletePlaylist = document.getElementById('btn-confirm-delete-playlist'); // shared with modules (modules/core/app-state.js)

  wireBtnDeletePlaylist();

  wireBtnConfirmDeletePlaylist();

  wireBtnNewPlaylist();

  wireBtnCancelNewPlaylist();

  wireBtnConfirmNewPlaylist();

  wireNewPlaylistInput();

  btnCloseAddPlaylist = document.getElementById('btn-close-add-playlist-modal'); // shared with modules (modules/core/app-state.js)
  wireAddToPlaylistModal();

  btnCreatePlFromAdd = document.getElementById('btn-create-pl-from-add-modal'); // shared with modules (modules/core/app-state.js)
  wireAddToPlaylistModal2();

  wireQuerySelectorAll();

  wireVisualSettingsModal();

  wireBlock2();

  wireHqEngineSelect();

  hqDropdown = document.getElementById('hq-engine-dropdown'); // shared with modules (modules/core/app-state.js)
  hqTrigger = document.getElementById('hq-engine-trigger'); // shared with modules (modules/core/app-state.js)
  hqLabel = document.getElementById('hq-engine-label'); // shared with modules (modules/core/app-state.js)
  hqMenu = document.getElementById('hq-engine-menu'); // shared with modules (modules/core/app-state.js)

  wireHqTrigger();

  wireSliderSpeed();

  wireSliderPitch();

  wireSliderReverb();

  wireSliderGain();

  wireSliderEcho();

  wireBlock3();

  init10BandEqUI();

  wireThemeModeBtns();

  wireCustomColorInput();

  wireSliderScale2();

  wireSliderFontScale2();

  fontOptGoogle = document.getElementById('font-opt-google'); // shared with modules (modules/core/app-state.js)
  fontOptSf = document.getElementById('font-opt-sf'); // shared with modules (modules/core/app-state.js)
  fontOptSystem = document.getElementById('font-opt-system'); // shared with modules (modules/core/app-state.js)

  wireBlock4();
  applyFont(state.eclipseFont);

  const savedSearchPos = localStorage.getItem('eclipse_search_pos') || 'middle';
  applySearchPos(savedSearchPos);

  searchPosDropdown = document.getElementById('search-pos-dropdown'); // shared with modules (modules/core/app-state.js)
  searchPosTrigger = document.getElementById('search-pos-trigger'); // shared with modules (modules/core/app-state.js)
  searchPosMenu = document.getElementById('search-pos-menu'); // shared with modules (modules/core/app-state.js)
  wireSearchPosDropdown();

  navResizeTimer = null; // shared with modules (modules/core/app-state.js)
  wireAddEventListener11();

  wireSliderCornerRadius2();

  btnChooseBannerMedia = document.getElementById('btn-choose-banner-media'); // shared with modules (modules/core/app-state.js)
  btnResetBannerMedia = document.getElementById('btn-reset-banner-media'); // shared with modules (modules/core/app-state.js)

  wireElectronAPI3();

  sliderBannerBlur = document.getElementById('slider-banner-blur'); // shared with modules (modules/core/app-state.js)
  valBannerBlur = document.getElementById('val-banner-blur'); // shared with modules (modules/core/app-state.js)
  wireDocumentElement();

  sliderBannerOpacity = document.getElementById('slider-banner-opacity'); // shared with modules (modules/core/app-state.js)
  valBannerOpacity = document.getElementById('val-banner-opacity'); // shared with modules (modules/core/app-state.js)
  wireDocumentElement2();

  sliderBannerFade = document.getElementById('slider-banner-fade'); // shared with modules (modules/core/app-state.js)
  valBannerFade = document.getElementById('val-banner-fade'); // shared with modules (modules/core/app-state.js)
  wireDocumentElement3();

  selectBannerFit = document.getElementById('select-banner-fit'); // shared with modules (modules/core/app-state.js)
  bannerFitDropdown = document.getElementById('banner-fit-dropdown'); // shared with modules (modules/core/app-state.js)
  bannerFitTrigger = document.getElementById('banner-fit-trigger'); // shared with modules (modules/core/app-state.js)
  bannerFitLabel = document.getElementById('banner-fit-label'); // shared with modules (modules/core/app-state.js)
  bannerFitMenu = document.getElementById('banner-fit-menu'); // shared with modules (modules/core/app-state.js)

  wireSelectBannerFit();

  wireTextContent();

  btnChooseCustomBg = document.getElementById('btn-choose-custom-bg'); // shared with modules (modules/core/app-state.js)
  btnRemoveCustomBg = document.getElementById('btn-remove-custom-bg');
  sliderBgOpacity = document.getElementById('slider-bg-opacity');
  valBgOpacity = document.getElementById('val-bg-opacity');
  sliderBgBlur = document.getElementById('slider-bg-blur');
  valBgBlur = document.getElementById('val-bg-blur');
  document.addEventListener('visibilitychange', syncBgVideoPlayback);
  wireElectronAPI4();

  wireElectronAPI5();

  updateCustomBg();

  sliderCoverBgBrightness = document.getElementById('slider-cover-bg-brightness'); // shared with modules (modules/core/app-state.js)
  valCoverBgBrightness = document.getElementById('val-cover-bg-brightness'); // shared with modules (modules/core/app-state.js)
  wireDocumentElem();

  setCoverBg(state.currentTrack ? getTrackThumbUrl(state.currentTrack) : '');

  registerFx(document.getElementById('home-ambient'), 'ambient', document.getElementById('view-discover'));
  registerFx(document.getElementById('playlist-hero-fx'), 'hero', document.getElementById('view-playlist-detail'));
  registerFx(document.getElementById('album-hero-fx'), 'hero', document.getElementById('view-album'));
  registerFx(document.getElementById('artist-hero-backdrop'), 'hero', document.getElementById('view-artist'));
  document.body.classList.toggle('no-clip-fx', !getAdv('clip_fx', false));
  applyFxClip();

  sliderMeshBrightness = document.getElementById('slider-mesh-brightness'); // shared with modules (modules/core/app-state.js)
  valMeshBrightness = document.getElementById('val-mesh-brightness'); // shared with modules (modules/core/app-state.js)
  wireSliderMeshBrightness();

  const DEFAULT_MESH_CFG = {
    p1: { x: 20, y: 0 },
    p2: { x: 85, y: 5 },
    speed: 0,
    blur: 0
  };

  meshCfg = { ...DEFAULT_MESH_CFG };
  wireTry2();

  applyMeshCfg(meshCfg, false);

  btnConfigureMesh = document.getElementById('btn-configure-mesh');
  meshModal = document.getElementById('mesh-customizer-modal');
  btnCloseMeshModal = document.getElementById('btn-close-mesh-modal'); // shared with modules (modules/core/app-state.js)
  btnResetMesh = document.getElementById('btn-reset-mesh'); // shared with modules (modules/core/app-state.js)
  sliderMeshSpeed = document.getElementById('slider-mesh-speed'); // shared with modules (modules/core/app-state.js)
  sliderMeshBlur = document.getElementById('slider-mesh-blur'); // shared with modules (modules/core/app-state.js)

  wireBtnConfigureMesh();
  wireBtnCloseMeshModal();

  wireSliderMeshBlur();

  wireBtnResetMesh();

  previewBox = document.getElementById('mesh-preview-box');
  const dot1 = document.getElementById('mesh-dot-1');
  const dot2 = document.getElementById('mesh-dot-2');

  attachDotDrag(dot1, 'p1');
  attachDotDrag(dot2, 'p2');

  paletteDropdown = document.getElementById('palette-style-dropdown'); // shared with modules (modules/core/app-state.js)
  paletteTrigger = document.getElementById('palette-style-trigger'); // shared with modules (modules/core/app-state.js)
  paletteLabel = document.getElementById('palette-style-trigger-label'); // shared with modules (modules/core/app-state.js)
  paletteMenu = document.getElementById('palette-style-menu'); // shared with modules (modules/core/app-state.js)
  wireTextContent2();

  wireECLIPSE_COLOR_PRESETS();

  document.body.classList.toggle('no-blur', !getAdv('blur_fx', true));

  sliderGlassBlur = document.getElementById('slider-glass-blur');
  valGlassBlur = document.getElementById('val-glass-blur');
  wireSliderGlassBlur();
  applyGlass();

  fpsBtns = document.querySelectorAll('[data-fps-cap]'); // shared with modules (modules/core/app-state.js)
  fpsBtns.forEach(b => b.addEventListener('click', () => { localStorage.setItem('eclipse_fps_cap', b.dataset.fpsCap); syncFpsBtns(); }));
  syncFpsBtns();

  btnHwAccel = document.getElementById('btn-hw-accel'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI6();

  advButtons = document.querySelectorAll('.effect-switch-btn[data-adv]'); // shared with modules (modules/core/app-state.js)
  wireAdvButtons();

  btnSearchArtists = document.getElementById('btn-search-artists'); // shared with modules (modules/core/app-state.js)
  wireBtnSearchArtists();

  btnSmooth = document.getElementById('btn-smooth-presets'); // shared with modules (modules/core/app-state.js)
  wireBtnSmooth();

  btnShowLocal = document.getElementById('btn-show-local');
  wireBtnShowLocal();
  updateShowLocalUI(false);
  applyShowAlbums();
  updateAlbumsCount();

  // Settings > Tracks > Show explicit tag [E] on songs (on unless turned off)
  toggleExplicitTag = document.getElementById('toggle-explicit-tag');
  wireToggleExplicitTag();
  applyExplicitTag();
  btnNoHandCursor = document.getElementById('btn-no-hand-cursor'); // shared with modules (modules/core/app-state.js)
  noHand = localStorage.getItem('eclipse_no_hand_cursor') !== '0'; // shared with modules (modules/core/app-state.js)
  applyNoHandCursor(noHand);
  wireBtnNoHandCursor();
  btnHighlightButtons = document.getElementById('btn-highlight-buttons'); // shared with modules (modules/core/app-state.js)
  initialHighlightButtons = localStorage.getItem('eclipse_highlight_buttons') !== '0'; // shared with modules (modules/core/app-state.js)
  applyHighlightButtons(initialHighlightButtons);
  wireBtnHighlightButtons();
  enhanceSliders();
  let sliderRaf = 0;
  new MutationObserver((muts) => { if (sliderRaf || !addsElements(muts)) return; sliderRaf = requestAnimationFrame(() => { sliderRaf = 0; enhanceSliders(); }); }).observe(document.body, { childList: true, subtree: true });

  wireHueSegments();

  // Settings: Show on Discord (desktop only, where the presence bridge exists)
  btnDiscordPresence = document.getElementById('btn-discord-presence'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI7();

  btnWavyProgress = document.getElementById('btn-wavy-progress');

  btnProgressKnob = document.getElementById('btn-progress-knob');

  btnProgressBg = document.getElementById('btn-progress-bg');

  m3c = { canvas: null, ctx: null, img: new Image(), imgReady: false, from: 0, to: 0, start: 0, raf: 0, last: 0, phase: 0, hoverProgress: 0, isHovered: false };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyM3Cover(); });
  btnBarWave = document.getElementById('btn-bar-wave'); // shared with modules (modules/core/app-state.js)
  barWaveOn = localStorage.getItem('eclipse_bar_wave') !== '0'; // shared with modules (modules/core/app-state.js)
  applyBarWave(barWaveOn);
  wireBtnBarWave();

  toggleM3Cover = document.getElementById('toggle-m3-cover'); // shared with modules (modules/core/app-state.js)
  wireToggleM3Cover();

  updateTvkVisualizerSetting(localStorage.getItem('eclipse_tvk_visualizer') !== 'false');
  updateTvkVisualizerLyricsSetting(localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true');
  updateTvkVisualizerOpacity(parseInt(localStorage.getItem('eclipse_tvk_visualizer_opacity') || '85', 10));

  btnPerfMode = document.getElementById('btn-perf-mode'); // shared with modules (modules/core/app-state.js)
  initialPerfMode = localStorage.getItem('eclipse_perf_mode') === '1' || localStorage.getItem('eclipse_perf_mode') === 'true'; // shared with modules (modules/core/app-state.js)
  applyPerfMode(initialPerfMode);
  // the battery saver had no switch: on battery it forced performance mode with no way back
  btnBatterySaver = document.getElementById('btn-battery-saver'); // shared with modules (modules/core/app-state.js)
  batteryRef = null; // shared with modules (modules/core/app-state.js)
  wireBtnBatterySaver();
  wireGetElementById5();
  wireBtnPerfMode();

  updateWavyProgressUI();
  updateProgressKnobUI();
  updateProgressBgUI();

  btnTrayOnClose = document.getElementById('btn-tray-on-close'); // shared with modules (modules/core/app-state.js)
  const storedTrayOnClose = localStorage.getItem('eclipse_tray_on_close');
  savedTrayOnClose = storedTrayOnClose !== null
    ? storedTrayOnClose === 'true'
    : /Windows|Mac/.test(navigator.userAgent); // shared with modules (modules/core/app-state.js)
  wireBtnTrayOnClose();
  wireElectronAPI8();

  // Settings navigation. Wide windows: the category list on the left, one category on the right. Phones (and
  // narrow windows): the list of categories with their names, tap one to open it, back (the arrow, or Android's
  // back button) returns to the list. The search field filters every row of every category by the text shown on
  // screen, so it works in any UI language.
  settingsView = document.getElementById('view-settings');
  settingsNarrow = window.matchMedia('(max-width: 760px)');
  settingsSearchInput = document.getElementById('settings-search');
  settingsSearchClear = document.getElementById('settings-search-clear');
  settingsSearchEmpty = document.getElementById('settings-search-empty');
  window.showSettingsCategory = showSettingsCategory;
  wireEclipseSettingsBack();
  settingsNarrow.addEventListener('change', () => { if (!settingsNarrow.matches && settingsView) settingsView.classList.remove('settings-at-list'); });

  settingsNav = document.getElementById('settings-nav'); // shared with modules (modules/core/app-state.js)
  wireSettingsNav();
  btnSettingsBack = document.getElementById('btn-settings-back'); // shared with modules (modules/core/app-state.js)
  wireBtnSettingsBack();

  wireAddEventListener12();

  btnAddTheme = document.getElementById('btn-add-theme'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI9();
  pluginsApi = window.electronAPI;
  wireGetElementById6();

  btnOpenCssEditor = document.getElementById('btn-open-css-editor'); // shared with modules (modules/core/app-state.js)
  wireBtnOpenCssEditor();
  btnCssClose = document.getElementById('btn-css-close'); // shared with modules (modules/core/app-state.js)
  wireGetElementById7();
  btnCssClear = document.getElementById('btn-css-clear'); // shared with modules (modules/core/app-state.js)
  wireBtnCssClear();
  btnCssRestore = document.getElementById('btn-css-restore'); // shared with modules (modules/core/app-state.js)
  wireBtnCssRestore();

  scaleInput = document.getElementById('settings-slider-scale'); // shared with modules (modules/core/app-state.js)
  wireScaleInput();
  let swRaf = 0;
  new MutationObserver((muts) => { if (swRaf || !addsElements(muts)) return; swRaf = requestAnimationFrame(() => { swRaf = 0; decorateSwitches(); }); }).observe(document.body, { childList: true, subtree: true });
  decorateSwitches();

  settingWinMediaKeys = document.getElementById('setting-win-media-keys'); // shared with modules (modules/core/app-state.js)
  btnWinMediaKeys = document.getElementById('btn-win-media-keys'); // shared with modules (modules/core/app-state.js)
  isWindows = (window.electronAPI && typeof window.electronAPI.isWindows === 'boolean')
    ? window.electronAPI.isWindows
    : (navigator.userAgent.includes('Windows') || (navigator.platform && navigator.platform.includes('Win'))); // shared with modules (modules/core/app-state.js)

  wireSettingWinMediaKeys();

  // a new key, off by default: the old one was on for everyone, which hid Eclipse from the Windows media overlay
  savedWinMediaKeys = localStorage.getItem('eclipse_win_global_media_keys') === 'true'; // shared with modules (modules/core/app-state.js)
  wireBtnWinMediaKeys();
  wireElectronAPI10();
  wireElectronAPI11();
  window.addEventListener('resize', checkCompactLayout);
  checkCompactLayout();
  window.toggleMiniWindow = toggleMiniWindow;

  btnMiniPlayer = document.getElementById('btn-mini-player'); // shared with modules (modules/core/app-state.js)
  wireBtnMiniPlayer();

  sliderCrossfade = document.getElementById('slider-crossfade'); // shared with modules (modules/core/app-state.js)
  valCrossfade = document.getElementById('val-crossfade'); // shared with modules (modules/core/app-state.js)
  wireSliderCrossfade();

  wireBtnTrEnabled();

  trLangDropdown = document.getElementById('tr-lang-dropdown'); // shared with modules (modules/core/app-state.js)
  trLangTrigger = document.getElementById('tr-lang-trigger'); // shared with modules (modules/core/app-state.js)
  trLangLabel = document.getElementById('tr-lang-label'); // shared with modules (modules/core/app-state.js)
  trLangMenu = document.getElementById('tr-lang-menu'); // shared with modules (modules/core/app-state.js)
  trLangList = document.getElementById('tr-lang-list'); // shared with modules (modules/core/app-state.js)
  trLangSearch = document.getElementById('tr-lang-search'); // shared with modules (modules/core/app-state.js)

  wireCreateDocumentFragment();

  // ---- Settings → Interface → Language (i18n.js translates; this is only the picker) ----
  // The list stays in English names with flags and is never translated, so the way back is always readable.
  uiLangDropdown = document.getElementById('ui-lang-dropdown'); // shared with modules (modules/core/app-state.js)
  uiLangTrigger = document.getElementById('ui-lang-trigger'); // shared with modules (modules/core/app-state.js)
  uiLangLabel = document.getElementById('ui-lang-label'); // shared with modules (modules/core/app-state.js)
  uiLangMenu = document.getElementById('ui-lang-menu'); // shared with modules (modules/core/app-state.js)
  uiLangList = document.getElementById('ui-lang-list'); // shared with modules (modules/core/app-state.js)
  uiLangSearch = document.getElementById('ui-lang-search'); // shared with modules (modules/core/app-state.js)

  wireTextContent3();

  wireBtnTrAuto();

  lyricsEaseDropdown = document.getElementById('lyrics-ease-dropdown'); // shared with modules (modules/core/app-state.js)
  lyricsEaseTrigger = document.getElementById('lyrics-ease-trigger'); // shared with modules (modules/core/app-state.js)
  lyricsEaseLabel = document.getElementById('lyrics-ease-label'); // shared with modules (modules/core/app-state.js)
  lyricsEaseMenu = document.getElementById('lyrics-ease-menu'); // shared with modules (modules/core/app-state.js)

  wireLyricsEaseDropdown();

  sliderLyricsSpeed = document.getElementById('slider-lyrics-speed'); // shared with modules (modules/core/app-state.js)
  valLyricsSpeed = document.getElementById('val-lyrics-speed'); // shared with modules (modules/core/app-state.js)
  wireSliderLyricsSpeed();

  lyricsWordStyleDropdown = document.getElementById('lyrics-wordstyle-dropdown'); // shared with modules (modules/core/app-state.js)
  lyricsWordStyleTrigger = document.getElementById('lyrics-wordstyle-trigger'); // shared with modules (modules/core/app-state.js)
  lyricsWordStyleLabel = document.getElementById('lyrics-wordstyle-label'); // shared with modules (modules/core/app-state.js)
  lyricsWordStyleMenu = document.getElementById('lyrics-wordstyle-menu'); // shared with modules (modules/core/app-state.js)

  wireLyricsWordStyleDropdown();

  sliderLyricsTightness = document.getElementById('slider-lyrics-tightness'); // shared with modules (modules/core/app-state.js)
  valLyricsTightness = document.getElementById('val-lyrics-tightness'); // shared with modules (modules/core/app-state.js)
  wireSliderLyricsTightness();

  wireBtnResetAudio();

  toggleNormalize = document.getElementById('toggle-normalize'); // shared with modules (modules/core/app-state.js)
  wireToggleNormalize();

  wireElectronAPI12();

  wireAddEventListener13();

  wireAddEventListener14();
  window.createWavyProgress = createWavyProgress;

  appCYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' }; // shared with modules (modules/core/app-state.js)

  spotifyModal = document.getElementById('spotify-import-modal');
  btnOpenSpotifyImport = document.getElementById('btn-open-spotify-import'); // shared with modules (modules/core/app-state.js)
  btnCancelSpotifyImport = document.getElementById('btn-cancel-spotify-import');
  btnConfirmSpotifyImport = document.getElementById('btn-confirm-spotify-import');
  spotifyImportUrl = document.getElementById('spotify-import-url');
  spotifyImportTarget = document.getElementById('spotify-import-target');
  spotifyTargetDropdown = document.getElementById('spotify-target-dropdown');
  spotifyTargetTrigger = document.getElementById('spotify-target-trigger');
  spotifyTargetLabel = document.getElementById('spotify-target-label');
  spotifyTargetMenu = document.getElementById('spotify-target-menu');
  spotifyProgressWrap = document.getElementById('spotify-import-progress-wrap');
  spotifyWavyContainer = document.getElementById('spotify-import-wavy-container');
  spotifyProgressLabel = document.getElementById('spotify-import-progress-label'); // shared with modules (modules/core/app-state.js)
  spotifyStatus = document.getElementById('spotify-import-status');
  spotifyLinkError = document.getElementById('spotify-link-error');
  spotifyBtnIcon = document.getElementById('spotify-import-btn-icon');
  spotifyBtnText = document.getElementById('spotify-import-btn-text');

  spModesContainer = document.getElementById('sp-modes');
  btnSpPickFiles = document.getElementById('btn-sp-pick-files');
  spFileInput = document.getElementById('sp-file-input');
  spFileInfo = document.getElementById('sp-file-info');
  spChkLikes = document.getElementById('sp-chk-likes');
  spChkPlaylists = document.getElementById('sp-chk-playlists');
  spClientIdInput = document.getElementById('sp-client-id');
  btnSpLogin = document.getElementById('btn-sp-login');
  spRedirectUri = document.getElementById('sp-redirect-uri');
  spLoginStatus = document.getElementById('sp-login-status');
  spChkLikes2 = document.getElementById('sp-chk-likes-2');
  spChkPlaylists2 = document.getElementById('sp-chk-playlists-2');
  spotifyHeaders = { 'X-Eclipse-Token': window.electronAPI?.serverToken || '' };

  wireSpModesContainer();

  wireBtnOpenSpotifyImport();

  appleModal = document.getElementById('apple-import-modal');
  btnOpenAppleImport = document.getElementById('btn-open-apple-import'); // shared with modules (modules/core/app-state.js)
  btnCancelAppleImport = document.getElementById('btn-cancel-apple-import');
  btnConfirmAppleImport = document.getElementById('btn-confirm-apple-import');
  appleImportUrl = document.getElementById('apple-import-url');
  appleLinkError = document.getElementById('apple-link-error');
  appleImportTarget = document.getElementById('apple-import-target');
  appleTargetDropdown = document.getElementById('apple-target-dropdown');
  appleTargetTrigger = document.getElementById('apple-target-trigger');
  appleTargetLabel = document.getElementById('apple-target-label');
  appleTargetMenu = document.getElementById('apple-target-menu');
  appleModesContainer = document.getElementById('apple-modes');
  btnApplePickFiles = document.getElementById('btn-apple-pick-files');
  appleFileInput = document.getElementById('apple-file-input');
  appleFileInfo = document.getElementById('apple-file-info');
  appleChkContainer = document.getElementById('apple-chk-container');
  appleChkLikes = document.getElementById('apple-chk-likes');
  appleChkPlaylists = document.getElementById('apple-chk-playlists');
  appleFileSummary = document.getElementById('apple-file-summary');
  appleProgressWrap = document.getElementById('apple-import-progress-wrap');
  appleWavyContainer = document.getElementById('apple-import-wavy-container');
  appleProgressLabel = document.getElementById('apple-import-progress-label'); // shared with modules (modules/core/app-state.js)
  appleStatus = document.getElementById('apple-import-status');
  appleBtnIcon = document.getElementById('apple-import-btn-icon');
  appleBtnText = document.getElementById('apple-import-btn-text');

  wireAppleModesContainer();

  wireBtnOpenAppleImport();

  linkImportModal = document.getElementById('link-import-modal');
  const btnOpenLinkImport = document.getElementById('btn-open-link-import');
  btnCancelLinkImport = document.getElementById('btn-cancel-link-import');
  btnConfirmLinkImport = document.getElementById('btn-confirm-link-import');
  linkImportUrl = document.getElementById('link-import-url');
  linkImportStatus = document.getElementById('link-import-status');
  linkImportError = document.getElementById('link-import-error');
  linkImportTitle = document.getElementById('link-import-title');
  linkModesContainer = document.getElementById('link-modes');
  linkImportProgressWrap = document.getElementById('link-import-progress-wrap');
  linkImportProgressLabel = document.getElementById('link-import-progress-label');
  linkImportWavyContainer = document.getElementById('link-import-wavy-container');
  btnGoogleLogin = document.getElementById('btn-google-login');
  btnGoogleLogout = document.getElementById('btn-google-logout');
  googleLoginStatus = document.getElementById('google-login-status');
  googleChkLikes = document.getElementById('google-chk-likes');
  googleChkPlaylists = document.getElementById('google-chk-playlists');
  wireElectronAPI13();
 // sessionStorage: survives the reload of a profile switch
  ytApiBase = () => `http://127.0.0.1:${state.serverPort}`;
  currentProfile = () => { const P = profilesApi(); try { return P ? P.current() : null; } catch (_) { return null; } };
  window.eclipseSyncYoutubePlaylists = syncYoutubePlaylists;

  // Settings / top bar "Add profile" on the phone: sign in to another YouTube account, then open a new profile
  // for it (or the profile that already has that account) and pull its playlists in there.
  _addAccountBusy = false; // shared with modules (modules/core/app-state.js)
  wireEclipseYoutubeProfiles();
  setTimeout(() => { youtubeProfileBoot().catch((e) => console.warn(`YouTube profile boot: ${e && e.message}`)); }, 800);

  _quickYtAuthBusy = false; // shared with modules (modules/core/app-state.js)
  wireEclipseQuickYoutubeLoginAndImport();

  linkImportBtns = document.querySelectorAll('.btn-open-link-import, #btn-open-link-import'); // shared with modules (modules/core/app-state.js)
  wireCreatePlaylistModal();
  selectedFormat = localStorage.getItem('eclipse_download_format') || 'mp3';
  selectedQuality = '0'; // shared with modules (modules/core/app-state.js)

  wireQuerySelectorAll2();

  setDownloadFormat(selectedFormat);

  wireQuerySelectorAll3();

  wireBtnCloseDownloadModal();

  btnDownloadPlaylist = document.getElementById('btn-download-playlist'); // shared with modules (modules/core/app-state.js)
  wireBtnDownloadPlaylist();
  // downloaded songs play straight from the device: no waiting for them to load
  btnDownloadFavorites = document.getElementById('btn-download-favorites'); // shared with modules (modules/core/app-state.js)
  wireBtnDownloadFavorites();
  btnMultiDownload = document.getElementById('multi-select-download'); // shared with modules (modules/core/app-state.js)
  wireTracks();

  updateFavoritesBadge();
  wireFetch();
  renderPlaylistsList();
  renderPresets();
  syncSettingsSlidersToState();
  applyVisualEffects();
  homeMode = localStorage.getItem('eclipse_home_pane') === 'recent' ? 'recent' : 'wave';

  wireAddEventListener15();

  btnPlayMyWave = document.getElementById('btn-play-my-wave'); // shared with modules (modules/core/app-state.js)
  wireBtnPlayMyWave();

  wireBtnRefreshVibe();

  let isWheelModeLocked = false;
  isCarouselWheelLocked = false; // shared with modules (modules/core/app-state.js)

  viewDiscoverEl = document.getElementById('view-discover'); // shared with modules (modules/core/app-state.js)
  wireSearchResultsContainer();
  spThumb = (t) => (t && (getTrackThumbUrl(t) || t.thumbnail || t.cover)) || '';

  wireReadDailyMixes();
  btnRegenMixes = document.getElementById('btn-regen-mixes'); // shared with modules (modules/core/app-state.js)
  wireBtnRegenMixes();
  btnShowArtists = document.getElementById('btn-show-artists');
  wireBtnShowArtists();
  applyShowArtists();
  wireQuerySelectorAll4();
  spHomeReady = true;
  applyHomeLayout();
  wireAccountsEntry();
  window.addEventListener('eclipse:track', () => { if (state.currentView === 'discover' || !state.currentView) setTimeout(renderQuickResume, 1500); });

  vibeGridEl = document.getElementById('home-vibe-grid'); // shared with modules (modules/core/app-state.js)
  wireGetElementById8();

  quickRowEl = document.getElementById('home-quick-play-row'); // shared with modules (modules/core/app-state.js)
  wireGetElementById9();

  cacheModal = document.getElementById('cache-modal');
  cacheModalCard = document.querySelector('.cache-modal-card');
  btnCancelCache = document.getElementById('btn-cancel-cache');
  btnConfirmClearCache = document.getElementById('btn-confirm-clear-cache');
  cacheAudioSize = document.getElementById('cache-audio-size'); // shared with modules (modules/core/app-state.js)
  cacheWebSize = document.getElementById('cache-web-size'); // shared with modules (modules/core/app-state.js)

  wireGetElementById10();
  cacheBusy = false; // shared with modules (modules/core/app-state.js)

  wireAddEventListener16();

  wireBtnCancelCache();

  btnChangeMusicFolder = document.getElementById('btn-change-music-folder'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI14();

  btnChangeDownloadFolder = document.getElementById('btn-change-download-folder'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI15();

  btnResetDownloadFolder = document.getElementById('btn-reset-download-folder'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI16();

  btnDeleteOfflineTrack = document.getElementById('btn-delete-offline-track'); // shared with modules (modules/core/app-state.js)
  wireBtnDeleteOfflineTrack();

  btnClearOffline = document.getElementById('btn-clear-offline'); // shared with modules (modules/core/app-state.js)
  clearOfflineModal = document.getElementById('clear-offline-modal'); // shared with modules (modules/core/app-state.js)
  btnCancelClearOffline = document.getElementById('btn-cancel-clear-offline'); // shared with modules (modules/core/app-state.js)
  btnConfirmClearOffline = document.getElementById('btn-confirm-clear-offline'); // shared with modules (modules/core/app-state.js)

  wireBtnClearOffline();

  btnInstallTools = document.getElementById('btn-install-tools'); // shared with modules (modules/core/app-state.js)
  wireBtnInstallTools();

  toolsModal = document.getElementById('tools-install-modal'); // shared with modules (modules/core/app-state.js)
  btnConfirmInstallTools = document.getElementById('btn-confirm-install-tools'); // shared with modules (modules/core/app-state.js)
  btnDismissToolsModal = document.getElementById('btn-dismiss-tools-modal'); // shared with modules (modules/core/app-state.js)
  btnCloseToolsModal = document.getElementById('btn-close-tools-modal'); // shared with modules (modules/core/app-state.js)
  btnRetryTools = document.getElementById('btn-retry-tools'); // shared with modules (modules/core/app-state.js)

  wireBtnConfirmInstallTools();

  wireBtnCloseToolsModal();

  btnOpenShortcuts = document.getElementById('btn-open-shortcuts'); // shared with modules (modules/core/app-state.js)
  shortcutsModal = document.getElementById('shortcuts-modal'); // shared with modules (modules/core/app-state.js)
  btnCloseShortcutsModal = document.getElementById('btn-close-shortcuts-modal'); // shared with modules (modules/core/app-state.js)
  wireBtnOpenShortcuts();

  btnCopyDiagnostics = document.getElementById('btn-copy-diagnostics'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI17();

  btnOpenLogs = document.getElementById('btn-open-logs'); // shared with modules (modules/core/app-state.js)
  wireElectronAPI18();
  window.openTrackArtModal = openTrackArtModal;

  trackArtModal = document.getElementById('track-art-modal'); // shared with modules (modules/core/app-state.js)
  btnCloseTrackArtModal = document.getElementById('btn-close-track-art-modal'); // shared with modules (modules/core/app-state.js)
  btnChooseTrackCover = document.getElementById('btn-choose-track-cover'); // shared with modules (modules/core/app-state.js)
  btnResetTrackCover = document.getElementById('btn-reset-track-cover'); // shared with modules (modules/core/app-state.js)
  btnChooseTrackBanner = document.getElementById('btn-choose-track-banner'); // shared with modules (modules/core/app-state.js)
  btnResetTrackBanner = document.getElementById('btn-reset-track-banner'); // shared with modules (modules/core/app-state.js)
  btnRightPanelArt = document.getElementById('btn-right-panel-art'); // shared with modules (modules/core/app-state.js)

  wireBtnRightPanelArt();

  wireElectronAPI19();

  wireBtnResetTrackCover();

  // Cover picker (#18): the song's own covers in several sizes, the first YouTube results for artist + title,
  // and Apple Music (iTunes) album covers through the app's existing album search. Picking one saves it as the
  // song's custom cover; Reset goes back to the default.
  coverPickerGrid = document.getElementById('track-art-picker-grid');
  coverPickerStatus = document.getElementById('track-art-picker-status');
  btnFindTrackCover = document.getElementById('btn-find-track-cover');

  wireBtnFindTrackCover();

  wireElectronAPI20();

  wireBtnResetTrackBanner();

  wireMouseBack();

  loadPlugins();
  loadHomePage();
  initHomeHero();
  resizeCanvases();
  updateOfflineStorageUI();
  updateMusicFolderUI();
  updateDownloadFolderUI();
  checkToolsStatus(false);
  setLyricsEmpty(true);
  updateLyricsTranslationUI();
  loadCustomThemes();
  applyCustomStyles();
  enterSettings();
  refreshStacks();
  requestAnimationFrame(() => requestAnimationFrame(refreshStacks));
  initTvk();
  wireTypeof();
  requestAnimationFrame(() => requestAnimationFrame(() => updateNavIndicator(false)));

  wireElectronAPI21();

  wireSleepTimer();
  wireLoopPanel();
  dropSmartPlaylistRules();
  wireLibraryHub();
  wireAutoMix();

  window.addEventListener('beforeunload', saveQueueState);
  wireAddEventListener17();

  wireCommandPaletteInput();

  wireBtnDedupePlaylist();

  // ======================= Eclipse 43: player & look =======================
  // Everything below is from Eclipse 43, fitted to Eclipse. Variables are `var` because code above (lyrics, the
  // player events) can call these functions before this part of the file has run.

  wireHideTitlebar();

  wireIntensityBg();

  // ---- icon packs: other shapes for the rail and the player controls ----
  REPEAT_ONE_MARK = '<polyline class="repeat-one-mark" points="10.5 10.5 12.5 9 12.5 15" stroke-linecap="round" stroke-linejoin="round"></polyline>'; // shared with modules (modules/core/app-state.js)
  wireICON_PACKS();
  applyIconPack(localStorage.getItem('eclipse_icon_pack') || 'material');
  wireSettingDropdown('icon-pack', 'eclipse_icon_pack', 'material', applyIconPack);

  // ---- the icon on the Home button: the classic glyph, Eclipse's app icon or one of its styles, or your own ----
  HOME_ICONS = [
    { id: 'classic', label: 'Classic' },
    { id: 'eclipse', label: 'Eclipse', src: '../../assets/icon.png' },
    { id: '01-default', label: 'Default' },
    { id: '02-editor', label: 'Editor' },
    { id: '03-orbit', label: 'Orbit' },
    { id: '04-vinyl', label: 'Vinyl' },
    { id: '05-hyperspace', label: 'Hyperspace' },
    { id: '06-cosmos', label: 'Cosmos' },
    { id: '07-aurora', label: 'Aurora' },
    { id: '08-sunset', label: 'Sunset' },
    { id: '09-amethyst', label: 'Amethyst' },
    { id: '10-y2k-disc', label: 'Y2K Disc' },
    { id: '11-cassette', label: 'Cassette' },
    { id: '12-invincible', label: 'Invincible' },
    { id: '13-blueprint', label: 'Blueprint' },
    { id: '14-galaxy', label: 'Galaxy' },
    { id: '15-opal', label: 'Opal' },
    { id: '16-chrome', label: 'Chrome' },
    { id: '17-eclipse', label: 'Eclipse Glow' },
    { id: '18-nebula', label: 'Nebula' },
    { id: '19-horizon', label: 'Horizon' },
    { id: '20-vice', label: 'Vice Sunset' }
  ]; // shared with modules (modules/core/app-state.js)
  wireHomeIconSrc();
  wireHomeIconPicker();

  wireBarVisualizer();
  wireTvkSeek();
  document.addEventListener('visibilitychange', syncTvkAmbientPlayback);

  wireTvkTopHover();
  wireMiniLyrics();
  wireAddEventListener18();

  wirePlaybarShare();
  syncColorMixFallback();

  wireLyricsOffsetControls();
  reloadLyrics = () => { if (state.currentTrack) loadSyncedLyrics(state.currentTrack.title, state.currentTrack.artist, state.loadToken); };
  releaseStuckCustomSource();
  // a new style counts from the next song on
  wireSettingDropdown('shuffle-style', 'eclipse_shuffle_style', 'smart', () => { shuffleBag.planned = null; });
  wireSettingDropdown('lyrics-source', 'eclipse_lyrics_source', 'lrclib', reloadLyrics);
  wireSettingDropdown('word-source', 'eclipse_word_source', 'auto', reloadLyrics);

  LYRICS_SOURCES = ['lrclib', 'synclrc', 'zingmp3', 'nhaccuatui', 'genius', 'netease', 'kugou']; // shared with modules (modules/core/app-state.js)
  LYRICS_SOURCE_NAMES = { custom: 'Custom', lrclib: 'LRCLIB', synclrc: 'SyncLRC', zingmp3: 'Zing MP3', nhaccuatui: 'NhacCuaTui', genius: 'Genius', musixmatch: 'Musixmatch', netease: 'NetEase', kugou: 'KuGou' }; // shared with modules (modules/core/app-state.js)

  btnCycleSource = el.btnCycleLyricsSource || document.getElementById('btn-cycle-lyrics-source'); // shared with modules (modules/core/app-state.js)
  wireBtnCycleSource();

  wireStreamTimeout();
  window.addEventListener('storage', (e) => { if (!e.key || /eclipse_track_trims$/.test(e.key)) trackTrims = null; });
  wireNativeAudio2();
  // ======================= end of Eclipse 43: player & look =======================

  restoreQueueState();
  wireLastSession();

  emitPluginEvent('ready');

  // ---- Core API for the iPhone interface (mobile/ui), which draws its own screens on this engine ----
  savePlaylists = () => { localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists)); renderPlaylistsList(); window.dispatchEvent(new Event('eclipse:library')); };
  wireEclipseCore();
  window.dispatchEvent(new Event('eclipse:ready'));
  window.dispatchEvent(new Event('eclipse:ready'));
});

document.addEventListener('DOMContentLoaded', () => {
  const btnCollapseRightPanel = document.getElementById('btn-collapse-right-panel');
  const rightPanel = document.getElementById('right-panel');
  if (btnCollapseRightPanel && rightPanel) {
    btnCollapseRightPanel.addEventListener('click', () => {
      rightPanel.classList.toggle('is-collapsed');
    });
  }
});

  
  
  // --- ECLIPSE DONATE FEATURE ---
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const CURRENT_MOB_VERSION = String((window.ECLIPSE_BUILD && window.ECLIPSE_BUILD.version) || '1.0.50').replace(/^v/i, '');

  function recordDonateUserAction(actionName) {
    try {
      localStorage.setItem('eclipse_donate_last_action', actionName);
      localStorage.setItem('eclipse_donate_last_action_time', Date.now().toString());
    } catch (_) {}
  }

  function openExternalLink(url) {
    if (!url) return;
    try {
      if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') {
        window.electronAPI.openExternal(url);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (_) {
      try { window.open(url, '_blank'); } catch (__) {}
    }
  }

  function openDonateModal(isMilestone = false) {
    return;
    const modal = document.getElementById('donate-modal');
    if (!modal) return;
    if (typeof openModal === 'function') {
      openModal(modal);
    } else {
      modal.classList.remove('hidden');
      modal.classList.add('visible');
    }
  }

  function closeDonateModal() {
    const modal = document.getElementById('donate-modal');
    if (!modal) return;
    if (typeof closeModal === 'function') {
      closeModal(modal);
    } else {
      modal.classList.remove('visible');
      modal.classList.add('hidden');
    }
  }

  function handleLaterAction() {
    recordDonateUserAction('clicked_later');
    try {
      localStorage.setItem('eclipse_donate_last_prompt', Date.now().toString());
    } catch (_) {}
    closeDonateModal();
    if (typeof showToast === 'function') {
      showToast('Cảm ơn bạn! Eclipse sẽ nhắc lại sau 1 tuần.', 'info');
    }
  }

  function initDonateFeature() {
    const btnSidebar = document.getElementById('btn-sidebar-donate');
    if (btnSidebar) {
      btnSidebar.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('opened_from_sidebar');
        openDonateModal(false);
      };
    }

    const btnSettings = document.getElementById('btn-settings-open-donate');
    if (btnSettings) {
      btnSettings.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('opened_from_settings');
        openDonateModal(false);
      };
    }

    const btnClose = document.getElementById('btn-close-donate-modal');
    if (btnClose) {
      btnClose.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleLaterAction();
      };
    }

    const btnCloseOk = document.getElementById('btn-close-donate-ok');
    if (btnCloseOk) {
      btnCloseOk.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleLaterAction();
      };
    }

    const btnLater = document.getElementById('btn-donate-later');
    if (btnLater) {
      btnLater.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleLaterAction();
      };
    }

    const btnDismissForever = document.getElementById('btn-donate-dismiss-forever');
    if (btnDismissForever) {
      btnDismissForever.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('clicked_dismiss_forever');
        try {
          localStorage.setItem('eclipse_donate_dismissed', 'forever');
        } catch (_) {}
        closeDonateModal();
        if (typeof showToast === 'function') {
          showToast('Cảm ơn bạn rất nhiều! Eclipse sẽ không nhắc lại nữa.', 'info');
        }
      };
    }

    const modal = document.getElementById('donate-modal');
    if (modal) {
      modal.onclick = (e) => {
        if (e.target === modal) handleLaterAction();
      };
    }

    // Tabs
    const tabs = document.querySelectorAll('#donate-tabs .sp-mode-btn');
    tabs.forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        tabs.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tabKey = btn.dataset.tab;
        recordDonateUserAction('tab_' + tabKey);
        document.querySelectorAll('.donate-tab-content').forEach(c => c.classList.add('hidden'));
        const target = document.getElementById('donate-tab-' + tabKey);
        if (target) target.classList.remove('hidden');
      };
    });

    // External buttons
    document.querySelectorAll('.donate-ext-btn').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const url = btn.dataset.url;
        recordDonateUserAction('opened_link_' + url);
        if (url) openExternalLink(url);
      };
    });

    // Copy helper
    async function copyText(text, successMsg) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        if (typeof showToast === 'function') showToast(successMsg, 'success');
      } catch (_) {
        if (typeof showToast === 'function') showToast(text, 'info');
      }
    }

    const btnCopyStk = document.getElementById('btn-copy-stk');
    if (btnCopyStk) {
      btnCopyStk.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('copied_stk');
        copyText('57995999', 'Đã copy số tài khoản MBBank: 57995999!');
      };
    }

    async function saveQrImage() {
      try {
        const qrImg = document.getElementById('donate-qr-img');
        if (!qrImg) return;

        // Try Canvas DataURL conversion first (highest fidelity & direct download)
        const canvas = document.createElement('canvas');
        canvas.width = qrImg.naturalWidth || 600;
        canvas.height = qrImg.naturalHeight || 800;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(qrImg, 0, 0, canvas.width, canvas.height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        const filename = 'VietQR-MBBank-57995999-VOVANGIAMINH.jpg';

        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        if (typeof showToast === 'function') {
          showToast('Đã lưu mã QR về máy thành công!', 'success');
        }
      } catch (err) {
        // Fallback: direct download link
        try {
          const qrImg = document.getElementById('donate-qr-img');
          const src = (qrImg && qrImg.src) || '../../assets/donate-vietqr.jpg';
          const a = document.createElement('a');
          a.href = src;
          a.download = 'VietQR-MBBank-57995999-VOVANGIAMINH.jpg';
          a.target = '_blank';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (typeof showToast === 'function') {
            showToast('Đang tải ảnh mã QR về máy...', 'info');
          }
        } catch (_) {
          if (typeof showToast === 'function') {
            showToast('Vui lòng chạm giữ vào ảnh để lưu ảnh về máy', 'info');
          }
        }
      }
    }

    const btnSaveQr = document.getElementById('btn-save-qr-img');
    if (btnSaveQr) {
      btnSaveQr.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof recordDonateUserAction === 'function') recordDonateUserAction('saved_qr_image');
        saveQrImage();
      };
    }

    const btnCopyBep20 = document.getElementById('btn-copy-bep20');
    if (btnCopyBep20) {
      btnCopyBep20.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('copied_bep20');
        copyText('0x37d1e10a2ba7f99ba758b644510c73ef16d5dd77', 'Đã copy địa chỉ ví BNB Smart Chain (BEP20)!');
      };
    }

    const btnCopyTrc20 = document.getElementById('btn-copy-trc20');
    if (btnCopyTrc20) {
      btnCopyTrc20.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recordDonateUserAction('copied_trc20');
        copyText('TL4eNxibcgmSx3RsnMN3QLZcLnKcXFAS27', 'Đã copy địa chỉ ví Tron (TRC20)!');
      };
    }
  }

  function checkMobileStartupDonatePrompt() {
    try {
      const isFirstRun = !localStorage.getItem('eclipse_first_launch_done');
      if (isFirstRun) {
        // Never show on first run after install!
        localStorage.setItem('eclipse_first_launch_done', 'true');
        localStorage.setItem('eclipse_first_launch_time', Date.now().toString());
        localStorage.setItem('eclipse_last_seen_version', CURRENT_MOB_VERSION);
        localStorage.setItem('eclipse_donate_last_prompt', Date.now().toString());
        return;
      }

      const lastSeenVersion = localStorage.getItem('eclipse_last_seen_version') || '';
      const isAppUpdated = lastSeenVersion && lastSeenVersion !== CURRENT_MOB_VERSION;
      const dismissed = localStorage.getItem('eclipse_donate_dismissed');

      if (dismissed === 'forever' && !isAppUpdated) {
        return;
      }

      const lastPrompt = parseInt(localStorage.getItem('eclipse_donate_last_prompt') || '0', 10);
      const now = Date.now();
      const elapsed = now - lastPrompt;

      // Only show donate popup after an app update (not on normal startup or weekly timer)
      if (isAppUpdated) {
        localStorage.setItem('eclipse_last_seen_version', CURRENT_MOB_VERSION);
        localStorage.setItem('eclipse_donate_last_prompt', now.toString());
        if (dismissed === 'forever') {
          localStorage.removeItem('eclipse_donate_dismissed');
        }

        setTimeout(() => {
          const subtitle = document.getElementById('donate-modal-subtitle');
          if (subtitle) {
            subtitle.textContent = isAppUpdated
              ? 'Eclipse Mobile vừa cập nhật bản mới! Mời dev một ly cà phê nếu bạn thấy app hữu ích nhé ☕'
              : 'Bạn đang nghe nhạc cùng Eclipse Mobile! Hãy mời dev một ly cà phê nhé ☕';
          }
          openDonateModal(false);
        }, 2500);
      }
    } catch (_) {}
  }

  async function checkMobileAppUpdate(manual = false) {
    // Unified Enterprise Auto-Update Engine (update-notifier.js) handles flavor detection,
    // native APK download, SHA-512 & certificate verification, and FileProvider installation.
    if (window.EclipseUpdates && typeof window.EclipseUpdates.check === 'function') {
      if (manual) window.EclipseUpdates.check(true);
    }
  }

  window.checkMobileAppUpdate = checkMobileAppUpdate;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initDonateFeature();
      checkMobileStartupDonatePrompt();
      checkMobileAppUpdate();
    });
  } else {
    setTimeout(() => {
      initDonateFeature();
      checkMobileStartupDonatePrompt();
      checkMobileAppUpdate();
    }, 100);
  }

  // ---- MV Player mobile wiring ----
  const MV_ENABLED_ON_MOBILE = false; // disabled because apiBase is empty (see backlog.md); re-enable when MV port is finished
  (function setupMobileMvPlayer() {
    if (!MV_ENABLED_ON_MOBILE) return;
    if (typeof window.EclipseMvPlayer !== 'function') return;
    const audioEl = document.getElementById('audio-player') || document.querySelector('audio');
    const mv = new window.EclipseMvPlayer({
      btnToggleMvId: 'btn-mv-toggle',
      audioElement: audioEl,
      apiBase: typeof API_BASE === 'string' ? API_BASE : ''
    });
    window.eclipseMvPlayer = mv;
    const popout = document.getElementById('btn-mv-popout');
    if (popout && mv.wrapper) {
      popout.addEventListener('click', () => mv.wrapper.classList.toggle('expanded'));
    }
    const btnMv = document.getElementById('btn-mv-toggle');
    if (btnMv) {
      btnMv.addEventListener('click', () => {
        if (typeof state !== 'undefined' && state && state.currentTrack && typeof mv.setTrack === 'function') {
          mv.setTrack(state.currentTrack);
        }
      }, true);
    }
  })();
