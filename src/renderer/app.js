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
  const showToast = eclipseShowToast;
  const openModal = eclipseOpenModal;
  const closeModal = eclipseCloseModal;
  const renderFavoritesView = eclipseRenderFavoritesView;
  const splitArtists = eclipseSplitArtists;
  try { localStorage.removeItem('eclipse_stats'); } catch (e) {}
  window.LiquidMotion = LiquidMotion;
  injectM3Shapes();

  // UI language (i18n.js): T('English') now, Tf('{0} songs', n) with values that are never translated,
  // Tm(...) for a toast or I18N.text(el, ...) that keep up when the translation comes in or the language changes.
  // Only literal strings go in: anything from the library or typed by someone goes into the {0} slots.
  I18N = window.EclipseI18n || { T: (s) => s, Tf: (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : '')), lang: 'en', text: (el, s, ...a) => { if (el) el.textContent = String(s).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : '')); }, ready: () => Promise.resolve(), connect() {}, setLang: async () => true, refresh() {} };
  if (!I18N.Tm) I18N.Tm = (s, ...a) => ({ i18n: String(s), args: a, toString() { return I18N.Tf(this.i18n, ...this.args); } });
  T = (s) => I18N.T(s);
  Tf = (s, ...args) => I18N.Tf(s, ...args);
  Tm = (s, ...args) => I18N.Tm(s, ...args);
  // what upstream Eclipse (and plugins written for it) call
  window.t = T;
  window.applyI18n = (lang) => I18N.setLang(lang);
  // shown often but not on the page until then (a song's menu, everyday messages): asked for along with the page
  if (I18N.known) I18N.known(['Play next', 'Add to queue', 'Add to playlist…', 'Add to favorites', 'Remove from favorites', 'Go to artist',
    'Download…', 'Remove from playlist', 'Playing next', 'Added to queue', 'Already in the queue', 'Added to "{0}"', 'Already in "{0}"',
    'Added {0} tracks to "{1}"', 'Playlist deleted', 'Link copied{0}', 'Removed from library', 'Could not play this song. Try again or skip.',
    'Offline: connect to the internet to search new tracks', 'No matching tracks. Try a different search', 'Search for "{0}"', 'Actions',
    'Playlists', 'Favorites', 'In playlists', 'Queue', 'History', 'Library', 'Online', 'Discover', 'View', 'Audio', 'Your stats',
    'Repeat: playlist', 'Repeat: this song', 'Start radio', 'Radio · {0}', 'Radio · {0} and {1} more', 'Sleep timer: {0} min', 'Sleep timer: end of track', 'Sleep timer: end of queue', 'Sleep timer: after {0} songs', 'Sleep timer: at {0}',
    'End of track', 'End of queue', 'Songs left: {0}']);

  if (localStorage.getItem('eclipse_scale_rebased_v2') !== '1') {
    localStorage.setItem('eclipse_scale_rebased_v2', '1');
    if (localStorage.getItem('devsize_ui_scale') === '90') {
      localStorage.removeItem('devsize_ui_scale');
    }
    if (localStorage.getItem('eclipse_font_scale') === '95') {
      localStorage.removeItem('eclipse_font_scale');
    }
  }

  const savedScale = parseFloat(localStorage.getItem('devsize_ui_scale') || '100');
  applyScale(savedScale);

  window.addEventListener('scroll', () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
  }, { passive: true });

  const defaultVfx = {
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
  };

  const rawCustomPresets = safeArray('devsize_custom_presets');
  const normalizedCustomPresets = rawCustomPresets.map(normalizePreset).filter(Boolean);

  const savedVolumeRaw = parseFloat(localStorage.getItem('eclipse_volume'));
  const savedVolume = Number.isFinite(savedVolumeRaw) ? Math.max(0, Math.min(1, savedVolumeRaw)) : 0.85;
  // on unless switched off: speed, pitch and effects reset every launch was mistaken for a bug (issue #5)
  soundPersistenceEnabled = localStorage.getItem('eclipse_persist_sound_settings') !== '0';

  const savedSound = loadSoundSettings();

  state = {
    platform: localStorage.getItem('eclipse_platform') || 'youtube',
    currentView: 'discover',
    previousView: 'discover',
    currentPlaylistId: null,
    currentArtistData: null,
    searchQuery: '',
    searchResults: [],
    queue: [],
    queueIndex: -1,
    queueHistory: [],
    currentTrack: null,
    currentTrackContext: null,
    currentTrackIndexInContext: -1,
    isPlaying: false,
    isMuted: localStorage.getItem('eclipse_muted') === '1',
    volume: savedVolume,
    // repeat: 'off', 'all' (the queue starts over) or 'one' (the song plays again); isRepeat means 'one'
    repeatMode: ({ '1': 'one', all: 'all' })[localStorage.getItem('eclipse_repeat')] || 'off',
    isRepeat: localStorage.getItem('eclipse_repeat') === '1',
    isShuffle: localStorage.getItem('eclipse_shuffle') === '1',
    isAutoRemix: false,
    myWaveActive: false,
    _isNaturalEnding: false,
    _skipRecordedFor: null,
    isRightPanelOpen: false,
    drawerTab: 'now',
    lyricsMode: 'line',
    uiScale: savedScale,
    activePresetId: soundPersistenceEnabled ? (localStorage.getItem('eclipse_active_preset') || 'p_default') : 'p_default',
    themeMode: localStorage.getItem('eclipse_theme_mode') || 'dark',
    paletteStyle: localStorage.getItem('eclipse_palette_style') || 'classic',
    meshBrightness: parseInt(localStorage.getItem('eclipse_mesh_brightness') || '100', 10),
    themeAccent: localStorage.getItem('eclipse_theme_accent') || '#6750A4',
    themeIntensity: parseInt(localStorage.getItem('eclipse_theme_intensity') || '0'),
    themeBrightness: parseInt(localStorage.getItem('eclipse_theme_brightness') || '50'),
    trEnabled: localStorage.getItem('eclipse_tr_enabled') === 'true',
    trLang: localStorage.getItem('eclipse_tr_lang') || 'en',
    trAuto: localStorage.getItem('eclipse_tr_auto') === 'true',
    trActive: false,
    currentTranslations: null,
    romActive: false,
    currentRomanized: null,
    isTvKaraokeOpen: false,
                          audioSettings: savedSound.audioSettings,
                          hqEnabled: savedSound.hqEnabled,
                          hqSettings: savedSound.hqSettings,
                          vfx: { ...defaultVfx, ...safeJson('devsize_vfx', {}), bassPulse: false, particles: false, soundwaveRings: false, borderGlow: false, backdropBlur: false, crt: false, grain: false, lyricsSpotlight: false },
                          favorites: safeArray('devsize_favorites'),
                          history: safeArray('devsize_history'),
                          playlists: safeArray('devsize_playlists'),
                          customPresets: normalizedCustomPresets,
                          localTracks: [],
                          syncedLyrics: [],
                          glitchTimes: [],
                          lastGlitchedIndex: -1,
                          isGlitching: false,
                          isWindowVisible: true,
                          loadToken: 0,
                          currentAbortController: null,
                          presetToRenameId: null,
                          serverPort: 38472,
                          lastBroadcastStateKey: null,
                          syncTimeout: null,
                          scrubberDragTargetTime: undefined,
                          eclipseFont: localStorage.getItem('eclipse_font') || 'google'
  };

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

  // Lock screen / Control Center / headset buttons. iOS forgets these whenever one song is unloaded for the
  // next, and with none registered it shows its own ±15 s skip buttons instead of previous / next (the
  // "songs act like podcasts" report), so they are registered again every time a song starts.
  mediaActions = {
    play: () => handleMediaCommand('play', 'session'),
    pause: () => handleMediaCommand('pause', 'session'),
    previoustrack: () => handleMediaCommand('prev', 'session'),
    nexttrack: () => handleMediaCommand('next', 'session'),
    stop: () => handleMediaCommand('stop', 'session'),
    seekto: (details) => {
      if (details.seekTime !== undefined && details.seekTime !== null) {
        const audio = (state.secondaryAudio && !state.secondaryAudio.paused) ? state.secondaryAudio : el.nativeAudio;
        if (audio) audio.currentTime = details.seekTime;
        if (typeof updateSyncedLyricsHighlight === 'function') {
          updateSyncedLyricsHighlight(details.seekTime);
        }
        updateMediaPositionState();
        updateDiscordPresence();
      }
    },
    // skip buttons take the place of previous / next on the iPhone lock screen
    seekbackward: null,
    seekforward: null,
  };
  registerMediaActions();

  // Old Android WebViews (before Chrome 111) have no color-mix(): a color built with it was thrown away and all
  // text came out black. They get the plain color instead (the transparency sliders do nothing there).
  const hasColorMix = !!(window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, red 50%, transparent)'));
  tint = (hex, v) => (hasColorMix ? `color-mix(in srgb, ${hex} var(${v}), transparent)` : hex);

  currentEffectiveMode = state.themeMode === 'auto' ? 'dark' : state.themeMode;

  el = {
    btnMinimize: document.getElementById('btn-minimize'),
                          btnMaximize: document.getElementById('btn-maximize'),
                          btnClose: document.getElementById('btn-close'),

                          searchInput: document.getElementById('search-input'),
                          searchClearBtn: document.getElementById('search-clear-btn'),
                          searchIconBtn: document.getElementById('search-icon-btn'),
                          platformAll: document.getElementById('platform-all'),
                          platformYt: document.getElementById('platform-yt'),
                          platformYtm: document.getElementById('platform-ytm'),
                          platformSc: document.getElementById('platform-sc'),

                          navActiveIndicator: document.getElementById('nav-active-indicator'),
                          navDiscover: document.getElementById('nav-discover'),
                          navFavorites: document.getElementById('nav-favorites'),
                          navAlbums: document.getElementById('nav-albums'),
                          navLocal: document.getElementById('nav-local'),
                          navHistory: document.getElementById('nav-history'),
                          navQueue: document.getElementById('nav-queue'),
                          navSettings: document.getElementById('nav-settings'),
                          favoritesCount: document.getElementById('favorites-count'),
                          localCount: document.getElementById('local-count'),
                          queueCount: document.getElementById('queue-count'),

                          presetsContainer: document.getElementById('presets-container'),
                          btnSavePresetDialog: document.getElementById('btn-save-preset-dialog'),
                          savePresetModal: document.getElementById('save-preset-modal'),
                          newPresetName: document.getElementById('new-preset-name'),
                          btnCancelPreset: document.getElementById('btn-cancel-preset'),
                          btnConfirmSavePreset: document.getElementById('btn-confirm-save-preset'),

                          renamePresetModal: document.getElementById('rename-preset-modal'),
                          renamePresetName: document.getElementById('rename-preset-name'),
                          btnCancelRenamePreset: document.getElementById('btn-cancel-rename-preset'),
                          btnConfirmRenamePreset: document.getElementById('btn-confirm-rename-preset'),

                          playlistsList: document.getElementById('playlists-list'),
                          btnNewPlaylist: document.getElementById('btn-new-playlist'),

                          viewDiscover: document.getElementById('view-discover'),
                          viewFavorites: document.getElementById('view-favorites'),
                          viewAlbums: document.getElementById('view-albums'),
                          viewLocal: document.getElementById('view-local'),
                          viewHistory: document.getElementById('view-history'),
                          viewQueue: document.getElementById('view-queue'),
                          viewPlaylistDetail: document.getElementById('view-playlist-detail'),
                          viewAlbum: document.getElementById('view-album'),
                          viewArtist: document.getElementById('view-artist'),
                          viewSettings: document.getElementById('view-settings'),

                          btnBackAlbum: document.getElementById('btn-back-album'),
                          albumDetailCover: document.getElementById('album-detail-cover'),
                          albumDetailTitle: document.getElementById('album-detail-title'),
                          albumDetailArtist: document.getElementById('album-detail-artist'),
                          albumDetailCount: document.getElementById('album-detail-count'),
                          btnPlayAlbum: document.getElementById('btn-play-album'),
                          albumTracksList: document.getElementById('album-tracks-list'),

                          artistHero: document.getElementById('artist-hero'),
                          artistHeroImg: document.getElementById('artist-hero-img'),
                          artistFansLine: document.getElementById('artist-fans-line'),
                          btnBackArtist: document.getElementById('btn-back-artist'),
                          artistVerifiedBadge: document.getElementById('artist-verified-badge'),
                          artistProfileName: document.getElementById('artist-profile-name'),
                          artistProfileBio: document.getElementById('artist-profile-bio'),
                          btnPlayArtistTracks: document.getElementById('btn-play-artist-tracks'),
                          artistTracksCount: document.getElementById('artist-tracks-count'),
                          artistTracksList: document.getElementById('artist-tracks-list'),

                          discoverEmpty: document.getElementById('discover-empty'),
                          searchResultsContainer: document.getElementById('search-results-container'),
                          searchTracksList: document.getElementById('search-tracks-list'),
                          suggestionChips: document.getElementById('suggestion-chips'),

                          favoritesTracksList: document.getElementById('favorites-tracks-list'),
                          favoritesSearchInput: document.getElementById('favorites-search-input'),
                          favoritesSort: document.getElementById('favorites-sort'),
                          playlistSearchInput: document.getElementById('playlist-search-input'),
                          playlistSort: document.getElementById('playlist-sort'),
                          favoritesSubtitle: document.getElementById('favorites-subtitle'),
                          localTracksList: document.getElementById('local-tracks-list'),
                          localSearchInput: document.getElementById('local-search-input'),
                          localSubtitle: document.getElementById('local-subtitle'),
                          btnAddLocalFiles: document.getElementById('btn-add-local-files'),
                          btnAddLocalFilesEmpty: document.getElementById('btn-add-local-files-empty'),
                          historyTracksList: document.getElementById('history-tracks-list'),
                          btnClearHistory: document.getElementById('btn-clear-history'),
                          queueTracksList: document.getElementById('queue-tracks-list'),
                          btnClearQueue: document.getElementById('btn-clear-queue'),
                          playlistTracksList: document.getElementById('playlist-tracks-list'),
                          playlistDetailTitle: document.getElementById('playlist-detail-title'),
                          playlistDetailCount: document.getElementById('playlist-detail-count'),
                          btnBackPlaylists: document.getElementById('btn-back-playlists'),
                          btnPlayPlaylist: document.getElementById('btn-play-playlist'),
                          btnDeletePlaylist: document.getElementById('btn-delete-playlist'),

                          rightPanel: document.getElementById('right-panel'),
                          btnCloseRightPanel: document.getElementById('btn-close-right-panel'),
                          btnToggleLyricsPanel: document.getElementById('btn-toggle-lyrics-panel'),
                          btnLyricsMode: document.getElementById('btn-lyrics-mode'),
                          coverContainer: document.getElementById('cover-container'),
                          rightPanelArtworkBox: document.getElementById('right-panel-artwork-box'),
                          rightPanelCover: document.getElementById('right-panel-cover'),
                          rightPanelFallback: document.getElementById('right-panel-fallback'),
                          rightPanelTitle: document.getElementById('right-panel-title'),
                          rightPanelArtist: document.getElementById('right-panel-artist'),
                          lyricsStatus: document.getElementById('lyrics-status'),
                          lyricsContainer: document.getElementById('lyrics-container'),
                          lyricsHint: document.getElementById('lyrics-hint'),
                          btnCycleLyricsSource: document.getElementById('btn-cycle-lyrics-source'),
                          lyricsProviderPill: document.getElementById('lyrics-provider-pill'),
                          btnRomanizeLyrics: document.getElementById('btn-romanize-lyrics'),
                          btnTranslateLyrics: document.getElementById('btn-translate-lyrics'),
                          btnTrEnabled: document.getElementById('btn-tr-enabled'),
                          selectTrLang: document.getElementById('select-tr-lang'),
                          btnTrAuto: document.getElementById('btn-tr-auto'),
                          btnTvKaraoke: document.getElementById('btn-tv-karaoke'),
                          tvKaraoke: document.getElementById('tv-karaoke'),
                          tvBg: document.getElementById('tv-bg'),
                          tvCover: document.getElementById('tv-cover'),
                          tvKaraokeContent: document.getElementById('tv-karaoke-content'),
                          tvKaraokeClose: document.getElementById('btn-close-tv-karaoke'),
                          tvKaraokeTitle: document.getElementById('tv-karaoke-title'),
                          tvKaraokeArtist: document.getElementById('tv-karaoke-artist'),
                          btnTvkFav: document.getElementById('btn-tvk-fav'),
                          tvkFavIcon: document.getElementById('tvk-fav-icon'),
                          btnTvkShuffle: document.getElementById('btn-tvk-shuffle'),
                          btnTvkRepeat: document.getElementById('btn-tvk-repeat'),
                          tvkVolumeSlider: document.getElementById('tvk-volume-slider'),

                          playbar: document.getElementById('playbar'),
                          playbarArtwork: document.getElementById('playbar-artwork'),
                          artworkFallback: document.getElementById('artwork-fallback'),
                          playbarTitle: document.getElementById('playbar-title'),
                          playbarArtist: document.getElementById('playbar-artist'),
                          btnToggleFav: document.getElementById('btn-toggle-fav'),
                          favIcon: document.getElementById('fav-icon'),
                          btnShuffle: document.getElementById('btn-shuffle'),
                          btnPrev: document.getElementById('btn-prev'),
                          btnPlayPause: document.getElementById('btn-play-pause'),
                          playIcon: document.getElementById('play-icon'),
                          pauseIcon: document.getElementById('pause-icon'),
                          playbarSpinner: document.getElementById('playbar-spinner'),
                          btnNext: document.getElementById('btn-next'),
                          btnRepeat: document.getElementById('btn-repeat'),

                          timeCurrent: document.getElementById('time-current'),
                          timeDuration: document.getElementById('time-duration'),
                          scrubberTrack: document.getElementById('scrubber-track'),

                          visualizerCanvas: document.getElementById('visualizer-canvas'),
                          btnOpenSettings: document.getElementById('btn-open-settings'),
                          btnOpenVisualSettings: document.getElementById('btn-open-visual-settings'),
                          settingsModifiedDot: document.getElementById('settings-modified-dot'),
                          btnVolumeMute: document.getElementById('btn-volume-mute'),
                          volumeIcon: document.getElementById('volume-icon'),
                          volumeMutedIcon: document.getElementById('volume-muted-icon'),
                          volumeSlider: document.getElementById('volume-slider'),

                          downloadModal: document.getElementById('download-modal'),
                          btnCloseDownloadModal: document.getElementById('btn-close-download-modal'),
                          btnCancelDownload: document.getElementById('btn-cancel-download'),
                          btnConfirmDownload: document.getElementById('btn-confirm-download'),
                          downloadSpinner: document.getElementById('download-spinner'),
                          downloadBtnText: document.getElementById('download-btn-text'),
                          downloadPreviewThumb: document.getElementById('download-preview-thumb'),
                          downloadPreviewFallback: document.getElementById('download-preview-fallback'),
                          downloadPreviewTitle: document.getElementById('download-preview-title'),
                          downloadPreviewArtist: document.getElementById('download-preview-artist'),
                          btnPlaybarTrim: document.getElementById('btn-playbar-trim'),
                          btnPlaybarMore: document.getElementById('btn-playbar-more'),

                          audioSettingsModal: document.getElementById('audio-settings-modal'),
                          btnCloseSettings: document.getElementById('btn-close-settings'),
                          sleepTimerStatus: document.getElementById('sleep-timer-status'),
                          btnResetAudio: document.getElementById('btn-reset-audio'),
                          commandPalette: document.getElementById('command-palette'),
                          commandPaletteInput: document.getElementById('command-palette-input'),
                          commandPaletteResults: document.getElementById('command-palette-results'),
                          btnDedupePlaylist: document.getElementById('btn-dedupe-playlist'),
                          btnDedupePlaylistLabel: document.getElementById('btn-dedupe-playlist-label'),

                          btnToggleHqAudio: document.getElementById('toggle-hq-audio'),
                          hqEnhancerCard: document.querySelector('.hq-enhancer-card'),
                          hqPanelWrapper: document.getElementById('hq-panel-wrapper'),
                          hqEngineSelect: document.getElementById('hq-engine-select'),
                          sliderHqVocal: document.getElementById('slider-hq-vocal'),
                          valHqVocal: document.getElementById('val-hq-vocal'),
                          sliderHqAir: document.getElementById('slider-hq-air'),
                          valHqAir: document.getElementById('val-hq-air'),
                          sliderHqBass: document.getElementById('slider-hq-bass'),
                          valHqBass: document.getElementById('val-hq-bass'),
                          hqPresetChips: document.querySelectorAll('.hq-preset-chip'),

                          sliderSpeed: document.getElementById('slider-speed'),
                          valSpeed: document.getElementById('val-speed'),
                          sliderSpeedPitch: document.getElementById('slider-speed-pitch'),
                          valSpeedPitch: document.getElementById('val-speed-pitch'),
                          sliderPitch: document.getElementById('slider-pitch'),
                          valPitch: document.getElementById('val-pitch'),
                          sliderReverb: document.getElementById('slider-reverb'),
                          valReverb: document.getElementById('val-reverb'),
                          sliderDistortion: document.getElementById('slider-distortion'),
                          valDistortion: document.getElementById('val-distortion'),
                          sliderGain: document.getElementById('slider-gain'),
                          valGain: document.getElementById('val-gain'),
                          sliderEcho: document.getElementById('slider-echo'),
                          valEcho: document.getElementById('val-echo'),
                          sliderEqLow: document.getElementById('slider-eq-low'),
                          valEqLow: document.getElementById('val-eq-low'),
                          sliderEqMid: document.getElementById('slider-eq-mid'),
                          valEqMid: document.getElementById('val-eq-mid'),
                          sliderEqHigh: document.getElementById('slider-eq-high'),
                          valEqHigh: document.getElementById('val-eq-high'),
                          eqBands: document.getElementById('eq-bands'),
                          btnResetEqBands: document.getElementById('btn-reset-eq-bands'),

                          sliderScale: document.getElementById('settings-slider-scale') || document.getElementById('slider-scale'),
                          valScale: document.getElementById('settings-val-scale') || document.getElementById('val-scale'),
                          sliderFontScale: document.getElementById('slider-font-scale'),
                          valFontScale: document.getElementById('val-font-scale'),
                          sliderCornerRadius: document.getElementById('slider-corner-radius'),
                          valCornerRadius: document.getElementById('val-corner-radius'),
                          sliderUiAlpha: document.getElementById('slider-ui-alpha'),
                          valUiAlpha: document.getElementById('val-ui-alpha'),
                          btnResetUiAlpha: document.getElementById('btn-reset-ui-alpha'),
                          sliderTextAlpha: document.getElementById('slider-text-alpha'),
                          valTextAlpha: document.getElementById('val-text-alpha'),
                          btnResetTextAlpha: document.getElementById('btn-reset-text-alpha'),
                          themeModeBtns: document.querySelectorAll('.theme-mode-btn[data-theme-mode]'),
                          themeSwatches: document.querySelectorAll('.theme-swatch'),
                          customColorInput: document.getElementById('settings-custom-color-input'),
                          sliderHue: document.getElementById('slider-theme-hue'),
                          valHue: document.getElementById('val-theme-hue'),
                          sliderIntensity: document.getElementById('slider-theme-intensity'),
                          valIntensity: document.getElementById('val-theme-intensity'),
                          sliderBrightness: document.getElementById('slider-theme-brightness'),
                          valBrightness: document.getElementById('val-theme-brightness'),

                          visualSettingsModal: document.getElementById('visual-settings-modal'),
                          btnCloseVisualSettings: document.getElementById('btn-close-visual-settings'),
                          btnResetVfx: document.getElementById('btn-reset-vfx'),

                          createPlaylistModal: document.getElementById('create-playlist-modal'),
                          newPlaylistInput: document.getElementById('new-playlist-input'),
                          btnCancelNewPlaylist: document.getElementById('btn-cancel-new-playlist'),
                          btnConfirmNewPlaylist: document.getElementById('btn-confirm-new-playlist'),

                          addToPlaylistModal: document.getElementById('add-to-playlist-modal'),
                          playlistPickList: document.getElementById('playlist-pick-list'),
                          btnCancelAddPlaylist: document.getElementById('btn-cancel-add-playlist'),

                          nativeAudio: document.getElementById('native-audio'),
                          trackLoadingOverlay: document.getElementById('track-loading-overlay'),
                          trackLoadingTitle: document.getElementById('track-loading-title'),
                          trackLoadingSub: document.getElementById('track-loading-sub'),

                          btnAddCustomLyrics: document.getElementById('btn-add-custom-lyrics'),
                          btnSyncLyrics: document.getElementById('btn-sync-lyrics'),
                          customLyricsModal: document.getElementById('custom-lyrics-modal'),
                          customLyricsTextarea: document.getElementById('custom-lyrics-textarea'),
                          customLyricsTrackTitle: document.getElementById('custom-lyrics-track-title'),
                          customLyricsTrackArtist: document.getElementById('custom-lyrics-track-artist'),
                          btnCloseCustomLyrics: document.getElementById('btn-close-custom-lyrics'),
                          btnCancelCustomLyrics: document.getElementById('btn-cancel-custom-lyrics'),
                          btnSaveCustomLyrics: document.getElementById('btn-save-custom-lyrics'),
                          syncModeOverlay: document.getElementById('sync-mode-overlay'),
                          syncModeLyrics: document.getElementById('sync-mode-lyrics'),
                          syncProgressText: document.getElementById('sync-progress-text'),
                          btnRestartSync: document.getElementById('btn-restart-sync'),
                          btnSaveSync: document.getElementById('btn-save-sync'),
                          btnCancelSync: document.getElementById('btn-cancel-sync'),

                          btnEditCurrentTrack: document.getElementById('btn-edit-current-track'),
                          renameTrackModal: document.getElementById('rename-track-modal'),
                          inputRenameTitle: document.getElementById('rename-track-title'),
                          inputRenameArtist: document.getElementById('rename-track-artist'),
                          btnCancelRenameTrack: document.getElementById('btn-cancel-rename-track'),
                          btnConfirmRenameTrack: document.getElementById('btn-confirm-rename-track'),

                          btnRefreshVibe: document.getElementById('btn-refresh-vibe')
  };

  ['Vocal', 'Air', 'Bass'].forEach(type => {
    const slider = el[`sliderHq${type}`];
    if (slider) {
      slider.min = -50;
      slider.max = 50;
      slider.value = state.hqSettings[type.toLowerCase()];
    }
  });

  if (el.sliderScale) el.sliderScale.value = state.uiScale;
  if (el.valScale) el.valScale.textContent = `${state.uiScale}%`;

  const savedFontScale = localStorage.getItem('eclipse_font_scale') || '100';
  const fontVal = parseInt(savedFontScale, 10) || 100;
  if (el.sliderFontScale) el.sliderFontScale.value = fontVal.toString();
  if (el.valFontScale) el.valFontScale.textContent = `${fontVal}%`;
  document.documentElement.style.setProperty('--font-scale', ((fontVal / 100) * 0.95 * 1.25).toString());

  const savedRadius = localStorage.getItem('eclipse_corner_radius') || '16';
  if (el.sliderCornerRadius) el.sliderCornerRadius.value = savedRadius;
  if (el.valCornerRadius) el.valCornerRadius.textContent = savedRadius === '16' ? 'Default' : `${savedRadius}px`;
  document.documentElement.style.setProperty('--md-shape-corner-l', `${savedRadius}px`);
  document.documentElement.style.setProperty('--md-shape-corner-m', `${Math.max(0, parseInt(savedRadius) - 4)}px`);

  applyReducedMotionSetting();

  const savedBannerBlur = parseInt(localStorage.getItem('eclipse_banner_blur') || '3', 10);
  const savedBannerOpacity = parseInt(localStorage.getItem('eclipse_banner_opacity') || '100', 10);
  const savedBannerFade = parseInt(localStorage.getItem('eclipse_banner_fade') || '38', 10);
  const savedBannerFit = localStorage.getItem('eclipse_banner_fit') || 'zoom';

  document.documentElement.style.setProperty('--banner-blur', `${savedBannerBlur}px`);
  document.documentElement.style.setProperty('--banner-opacity', `${savedBannerOpacity / 100}`);
  document.documentElement.style.setProperty('--banner-fade-base', `${savedBannerFade}%`);
  document.documentElement.style.setProperty('--banner-fade-end', `${savedBannerFade}%`);
  applyBannerFit(savedBannerFit);

  applyUiOpacity();

  updateThemeFromState();

  if (state.themeMode !== 'auto') {
    if (el.sliderIntensity) el.sliderIntensity.value = state.themeIntensity;
    if (el.valIntensity) el.valIntensity.textContent = state.themeIntensity + '%';
    if (el.sliderBrightness) el.sliderBrightness.value = state.themeBrightness;
    if (el.valBrightness) el.valBrightness.textContent = state.themeBrightness + '%';
  }

  railDrawer = document.getElementById('rail-drawer');
  sidebarEl = document.querySelector('.sidebar');
  btnTogglePresets = document.getElementById('btn-toggle-presets-drawer');
  btnTogglePlaylists = document.getElementById('btn-toggle-playlists-drawer');
  const btnCloseDrawer = document.getElementById('btn-close-rail-drawer');
  sectionPresets = document.getElementById('drawer-section-presets');
  sectionPlaylists = document.getElementById('drawer-section-playlists');
  drawerTitle = document.getElementById('rail-drawer-title');

  if (btnTogglePresets) {
    btnTogglePresets.addEventListener('click', (e) => {
      e.stopPropagation();
      openDrawerState = openDrawerState === 'presets' ? null : 'presets';
      applyDrawerState(btnTogglePresets);
    });
  }

  if (btnTogglePlaylists) {
    btnTogglePlaylists.addEventListener('click', (e) => {
      e.stopPropagation();
      openDrawerState = openDrawerState === 'playlists' ? null : 'playlists';
      applyDrawerState(btnTogglePlaylists);
    });
  }

  if (btnCloseDrawer) {
    btnCloseDrawer.addEventListener('click', () => closeDrawer());
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openDrawerState) closeDrawer();
  });

  const resumeAudioOnce = () => {
    initAudioContext();
    document.removeEventListener('click', resumeAudioOnce);
    document.removeEventListener('keydown', resumeAudioOnce);
  };
  document.addEventListener('click', resumeAudioOnce);
  document.addEventListener('keydown', resumeAudioOnce);

  document.addEventListener('click', (e) => {
    if (openDrawerState && railDrawer) {
      if (!railDrawer.contains(e.target) &&
        (!btnTogglePresets || !btnTogglePresets.contains(e.target)) &&
        (!btnTogglePlaylists || !btnTogglePlaylists.contains(e.target))) {
        closeDrawer();
      }
    }
  });

  const PRESS_MIN = 180;
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('button, .chip-btn, .mix-card, .track-row, .nav-item, .rail-icon-btn, .preset-chip');
    if (!el) return;
    el.classList.add('pressed');
    const t0 = performance.now();
    const release = () => {
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
      setTimeout(() => el.classList.remove('pressed'), Math.max(0, PRESS_MIN - (performance.now() - t0)));
    };
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
  }, true);

  const RIPPLE_SEL = '.btn-pill-primary, .btn-outline-pill, .btn-icon-pill, .chip-btn, .control-btn, .rail-icon-btn, .preset-chip, .theme-mode-btn, .nav-item, .settings-nav-btn, .audio-tab, .titlebar-btn, .mix-card, .track-row';
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || document.body.classList.contains('perf')) return;
    const el = e.target.closest(RIPPLE_SEL);
    if (!el || el.disabled) return;
    let host = el.querySelector(':scope > .ripple-host');
    if (!host) {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      host = document.createElement('span'); host.className = 'ripple-host'; el.appendChild(host);
    }
    const r = el.getBoundingClientRect();
    const size = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
    const d = document.createElement('span'); d.className = 'ripple';
    d.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    host.appendChild(d);
    d.addEventListener('animationend', () => d.remove());
  }, true);
  (() => {
    let hold = null;
    const end = () => {
      if (!hold) return;
      clearTimeout(hold.timer);
      hold.row.classList.remove('is-held');
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', cancel, true);
      hold = null;
    };
    const openMenu = (h) => {
      // swallow the click this release turns into, it would start the song
      const swallow = (ev) => { ev.stopImmediatePropagation(); ev.preventDefault(); };
      document.addEventListener('click', swallow, true);
      setTimeout(() => document.removeEventListener('click', swallow, true), 400);
      const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: h.x, clientY: h.y });
      ev.eclipseHold = true;
      h.row.dispatchEvent(ev);
    };
    const move = (e) => {
      if (!hold || e.pointerId !== hold.id || Math.hypot(e.clientX - hold.x, e.clientY - hold.y) <= 8) return;
      hold.moved = true;
      if (!hold.fired) end();
    };
    const up = (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      const h = hold; end();
      if (h.fired && !h.moved) openMenu(h);
    };
    // Android can cancel the pointer right after its own long-press event; that still counts as a hold
    const cancel = (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      const h = hold; end();
      if (h.fired && h.native && !h.moved) openMenu(h);
    };
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      const row = e.target.closest('.track-row');
      if (!row || e.target.closest('button, input, select, a')) return;
      end();
      hold = { row, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, fired: false, native: false };
      hold.timer = setTimeout(() => {
        if (!hold) return;
        hold.fired = true;
        row.classList.add('is-held');
        try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) {}
      }, TOUCH_HOLD_MS);
      document.addEventListener('pointermove', move, true);
      document.addEventListener('pointerup', up, true);
      document.addEventListener('pointercancel', cancel, true);
    }, true);
    document.addEventListener('contextmenu', (e) => {
      if (!hold || e.eclipseHold || !e.target.closest || !e.target.closest('.track-row')) return;
      hold.native = true;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  })();

  if (el.btnEditCurrentTrack) el.btnEditCurrentTrack.addEventListener('click', openTrackRenameDialog);
  if (el.btnCancelRenameTrack) el.btnCancelRenameTrack.addEventListener('click', () => closeModal(el.renameTrackModal));

  if (el.btnConfirmRenameTrack) {
    el.btnConfirmRenameTrack.addEventListener('click', () => {
      const newTitle = el.inputRenameTitle ? el.inputRenameTitle.value.trim() || 'Untitled track' : 'Untitled track';
      const newArtist = el.inputRenameArtist ? el.inputRenameArtist.value.trim() || 'Unknown artist' : 'Unknown artist';

      // the artist's channel stays with the artist it came with, not with a name typed over it
      const artistChanged = !!state.currentTrack && state.currentTrack.artist !== newArtist;
      if (state.currentTrack) {
        state.currentTrack.title = newTitle;
        state.currentTrack.artist = newArtist;
        if (artistChanged) delete state.currentTrack.artistId;
      }

      updateNowPlayingUI(state.currentTrack);

      const updateArr = (arr) => {
        let updated = false;
        arr.forEach(t => {
          if (t.id === state.currentTrack?.id) {
            t.title = newTitle;
            t.artist = newArtist;
            if (artistChanged) delete t.artistId;
            updated = true;
          }
        });
        return updated;
      };

      if (updateArr(state.history)) localStorage.setItem('devsize_history', JSON.stringify(state.history));
      if (updateArr(state.favorites)) localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      if (updateArr(state.queue)) renderQueueView();

      sendStateToServer();
      updateMediaSession();

      if (el.renameTrackModal) closeModal(el.renameTrackModal);
      showToast(Tm('Track info updated'), 'info');
    });
  }

  audioEngine = new window.EclipseAudioEngine();
  window.audioEngine = audioEngine;
  animationFrameId = null;
  isPhoneApp = document.documentElement.classList.contains('is-mobile');
  window.addEventListener('eclipse:storage-full', () => showToast(Tm('Storage is full: some changes could not be saved'), 'error'));
  // phones look less often, and take a bigger step each time (audio/phone-audio.js)
  const levelStep = isPhoneApp ? 0.18 : 0.05;
  setInterval(() => {
    if (!normalizeEnabled()) {
      if (levelAvgDb > -120) resetLevelWatcher();
      return;
    }
    const audio = el.nativeAudio;
    if (!audioEngine || !audioEngine.getLevelDb || !audio || audio.paused || !state.isPlaying) return;
    const db = audioEngine.getLevelDb();
    if (db > -50) {
      levelAvgDb = levelAvgDb <= -120 ? db : levelAvgDb + (db - levelAvgDb) * levelStep;
      const gainDb = Math.max(-9, Math.min(9, -17 - levelAvgDb));
      audioEngine.setNormalizeGainDb(gainDb);
    }
  }, isPhoneApp ? 400 : 100);

  syncSettingsSlidersToState();
  updateHqRouting();
  renderPresets();
 // "For this track only" switched on, nothing changed yet
  (function setupTrackAudio() {
    const sw = document.getElementById('toggle-track-audio');
    const ign = document.getElementById('toggle-ignore-track-audio');
    if (sw) sw.addEventListener('click', () => {
      if (sw.disabled) return;
      const key = trackAudioKey(state.currentTrack);
      if (!key) return;
      if (currentTrackAudio() || trackAudioOnlyDraft) {
        // off: the song goes back to the global values
        trackAudioStore = trackAudioLib().setEntry(allTrackAudio(), key, null);
        trackAudioOnlyDraft = false;
        saveAllTrackAudio();
      } else {
        trackAudioOnlyDraft = true;
      }
      applyAudioSettings();
      syncSettingsSlidersToState();
      renderTrackAudioControls();
    });
    if (ign) ign.addEventListener('click', () => {
      try { localStorage.setItem('eclipse_ignore_track_audio', ignoreTrackAudio() ? '0' : '1'); } catch (e) {}
      trackAudioOnlyDraft = false;
      applyAudioSettings();
      syncSettingsSlidersToState();
      renderTrackAudioControls();
    });
    window.addEventListener('storage', (e) => { if (!e.key || /eclipse_track_audio$/.test(e.key)) trackAudioStore = null; });

    const saveBtn = document.getElementById('btn-save-tempo-preset');
    const nameInput = document.getElementById('tempo-preset-name');
    const save = () => {
      const TA = trackAudioLib();
      if (!TA || !nameInput) return;
      const p = TA.makePreset(nameInput.value, effectiveAudioSettings());
      if (!p) { nameInput.focus(); return; }
      const list = customTempoPresets();
      list.push(p);
      try { localStorage.setItem('eclipse_tempo_presets', JSON.stringify(list)); } catch (e) {}
      nameInput.value = '';
      showToast(Tm('Preset saved'), 'info');
      renderTempoPresets();
    };
    if (saveBtn) saveBtn.addEventListener('click', save);
    if (nameInput) nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    renderTrackAudioControls();
  })();

  // ---- Eclipse 43: visualizer drawn wide behind the player bar, and the "connected" (one liquid wave) style ----
  // Same analyser and frame cap as the other visualizers; off in performance mode, and phones have no analyser.
  vizConnected = localStorage.getItem('eclipse_viz_connected') === '1';
  window.addEventListener('resize', resizeCanvases);
  setTimeout(resizeCanvases, 100);

  let smoothAmplitude = 0;
  let smoothPhase = 0;

  document.addEventListener('visibilitychange', () => {
    handleVisibilityChange(!document.hidden);
  });

  if (window.electronAPI && window.electronAPI.onWindowVisibility) {
    window.electronAPI.onWindowVisibility(visible => handleVisibilityChange(visible));
  }
  // WKWebView doesn't always fire visibilitychange on lock/home; the native app-state event does
  try {
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && capApp.addListener) capApp.addListener('appStateChange', (s) => handleVisibilityChange(!!(s && s.isActive)));
  } catch (_) {}

  const FADE_IMG_SEL = '.track-row-thumb, .my-wave-track-cover, .quick-play-pill-img';
  const markImgLoaded = (e) => { const t = e.target; if (t.tagName === 'IMG' && t.matches(FADE_IMG_SEL)) t.classList.add('is-loaded'); };
  document.addEventListener('load', markImgLoaded, true);
  document.addEventListener('error', markImgLoaded, true);
 // see pickShuffleIndex
 // true while playNext starts the next song
 // loadToken of the song that gets skipped if it fails
  window.addEventListener('resize', () => {
    updateLyricsPadding();
    state.forceLyricsScroll = true;
    state.forceSnapLyrics = true;
    state.lastActiveLyricIdx = -1;
    if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
  });
  if (window.ResizeObserver && el.lyricsContainer) {
    let lastObservedH = 0;
    new ResizeObserver((entries) => {
      const h = Math.round(entries[0]?.contentRect?.height || el.lyricsContainer.clientHeight || 0);
      if (h <= 0) {
        lastObservedH = 0;
        return;
      }
      if (Math.abs(h - lastObservedH) > 4) {
        lastObservedH = h;
        updateLyricsPadding();
        state.forceLyricsScroll = true;
        state.forceSnapLyrics = true;
        state.lastActiveLyricIdx = -1;
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      }
    }).observe(el.lyricsContainer);
  }
  if (el.lyricsContainer) ['wheel', 'touchstart', 'pointerdown'].forEach((ev) => el.lyricsContainer.addEventListener(ev, () => cancelAnimationFrame(lyricsScrollRaf), { passive: true }));
  applyLyricsEase();
  applyLyricsGradientTightness();

  if (el.btnLyricsMode) {
    updateLyricsModeButton();
    el.btnLyricsMode.addEventListener('click', () => {
      if (!getAdv('karaoke_words', true)) {
        state.lyricsMode = 'line';
        updateLyricsModeButton();
        return;
      }
      state.lyricsMode = state.lyricsMode === 'line' ? 'word' : 'line';
      updateLyricsModeButton();
      renderLyricsView();
      // word timings are only looked up for word-by-word karaoke
      if (state.lyricsMode === 'word' && state.currentTrack && !state.isCustomLyrics) fetchAndUpgradeWords(state.currentTrack.title, state.currentTrack.artist, state.loadToken);
      if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
    });
  }

  if (el.btnRomanizeLyrics) {
    el.btnRomanizeLyrics.addEventListener('click', () => {
      if (!state.syncedLyrics || state.syncedLyrics.length === 0) {
        showToast('Chưa có lời bài hát để phiên âm', 'info');
        return;
      }
      const hasCjk = state.syncedLyrics.some(l => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(l.text));
      if (!hasCjk) {
        showToast('Bài hát không có chữ Hán/Nhật/Hàn để phiên âm', 'info');
        return;
      }
      state.romActive = !state.romActive;
      updateLyricsTranslationUI();
      if (state.romActive) {
        fetchAndApplyRomanize();
      } else {
        state.currentRomanized = null;
        renderLyricsView();
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      }
    });
  }

  if (el.btnTranslateLyrics) {
    el.btnTranslateLyrics.addEventListener('click', () => {
      state.trActive = !state.trActive;
      updateLyricsTranslationUI();
      if (state.trActive) {
        fetchAndApplyTranslation();
      } else {
        state.currentTranslations = null;
        renderLyricsView();
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      }
    });
  }

  window.openTvKaraoke = openTvKaraoke;
  window.closeTvKaraoke = closeTvKaraoke;

  if (el.btnTvKaraoke) {
    el.btnTvKaraoke.addEventListener('click', openTvKaraoke);
  }
  if (el.tvKaraokeClose) {
    el.tvKaraokeClose.addEventListener('click', closeTvKaraoke);
  }
  if (el.tvKaraoke) {
    el.tvKaraoke.addEventListener('mousemove', resetTvIdleTimer);
  }

  const btnTvkPrev = document.getElementById('btn-tvk-prev');
  const btnTvkPlay = document.getElementById('btn-tvk-play');
  const btnTvkNext = document.getElementById('btn-tvk-next');
  if (btnTvkPrev) btnTvkPrev.addEventListener('click', () => playPrev());
  if (btnTvkNext) btnTvkNext.addEventListener('click', () => playNext());
  if (btnTvkPlay) btnTvkPlay.addEventListener('click', () => togglePlayPause());
  if (el.btnTvkFav) el.btnTvkFav.addEventListener('click', () => {
    if (state.currentTrack) toggleFavoriteTrack(state.currentTrack);
  });
  canPickOutput = !isPhoneApp && !!(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) && !!el.nativeAudio && typeof el.nativeAudio.setSinkId === 'function';
  outputDeviceId = (() => { try { return localStorage.getItem(OUTPUT_DEVICE_KEY) || ''; } catch (e) { return ''; } })();
  if (canPickOutput) {
    const row = document.getElementById('setting-audio-output-row');
    if (row) row.hidden = false;
    const dd = document.getElementById('audio-output-dropdown');
    const trigger = document.getElementById('audio-output-trigger');
    if (dd && trigger) {
      trigger.addEventListener('click', (e) => { e.stopPropagation(); renderOutputDevices(); dd.classList.toggle('open'); });
      document.addEventListener('click', () => dd.classList.remove('open'));
    }
    renderOutputDevices();
    if (outputDeviceId) applyOutputDevice();
    // the Web Audio graph is made on the first play: it gets the device then
    el.nativeAudio.addEventListener('playing', () => { if (outputDeviceId) applyOutputDevice(); });
  }

  if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
    navigator.mediaDevices.addEventListener('devicechange', async () => {
      updateTvkOutput();
      if (!canPickOutput) return;
      const before = knownOutputIds;
      const now = new Set((await listOutputDevices()).map((d) => d.deviceId).filter((id) => id && id !== 'default' && id !== 'communications'));
      const lostChosen = !!outputDeviceId && !!before && before.has(outputDeviceId) && !now.has(outputDeviceId);
      if (state.isPlaying && lostChosen && el.nativeAudio && !el.nativeAudio.paused) {
        el.nativeAudio.pause();
        showToast(Tm('Paused: the output device was disconnected'), 'info');
      }
      renderOutputDevices();
      if (outputDeviceId && now.has(outputDeviceId)) applyOutputDevice();
    });
  }

  TVK_FONTS = {
    'default': 'inherit',
    'inherit': 'inherit',
    'sf': SF_FONT_STACK,
    'SF Pro': SF_FONT_STACK,
    [SF_FONT_STACK]: SF_FONT_STACK,
    'serif': "Georgia, 'Times New Roman', serif",
    "Georgia, 'Times New Roman', serif": "Georgia, 'Times New Roman', serif",
    'rounded': "ui-rounded, 'Nunito', system-ui, sans-serif",
    "ui-rounded, 'Nunito', system-ui, sans-serif": "ui-rounded, 'Nunito', system-ui, sans-serif",
    'mono': "ui-monospace, 'JetBrains Mono', monospace",
    "ui-monospace, 'JetBrains Mono', monospace": "ui-monospace, 'JetBrains Mono', monospace",
    'condensed': "'Arial Narrow', 'Roboto Condensed', sans-serif",
    "'Arial Narrow', 'Roboto Condensed', sans-serif": "'Arial Narrow', 'Roboto Condensed', sans-serif"
  };
  isCurrentSong = (s) => !!(s && state.currentTrack && (state.currentTrack.title || '') === s.title && (state.currentTrack.artist || '') === s.artist);

  if (el.btnAddCustomLyrics) el.btnAddCustomLyrics.addEventListener('click', openCustomLyricsEditor);
  if (el.btnCloseCustomLyrics) el.btnCloseCustomLyrics.addEventListener('click', closeCustomLyricsEditor);
  if (el.btnCancelCustomLyrics) el.btnCancelCustomLyrics.addEventListener('click', closeCustomLyricsEditor);
  if (el.btnSaveCustomLyrics) el.btnSaveCustomLyrics.addEventListener('click', saveCustomLyrics);

  if (el.customLyricsModal) {
    el.customLyricsModal.addEventListener('click', (e) => {
      if (e.target === el.customLyricsModal) closeCustomLyricsEditor();
    });
  }

  if (el.btnSyncLyrics) el.btnSyncLyrics.addEventListener('click', openSyncMode);
  if (el.btnRestartSync) el.btnRestartSync.addEventListener('click', restartSync);
  if (el.btnSaveSync) el.btnSaveSync.addEventListener('click', saveSyncAndExit);
  if (el.btnCancelSync) el.btnCancelSync.addEventListener('click', closeSyncMode);

  if (el.syncModeOverlay) {
    el.syncModeOverlay.addEventListener('click', (e) => {
      if (e.target === el.syncModeOverlay) closeSyncMode();
    });
  }
  window.addEventListener('beforeunload', () => { isAppClosing = true; });

  window.pauseSmooth = pauseSmooth;
  window.playSmooth = playSmooth;
 // the song the queue ended on with repeat off, see the 'ended' handler

  if (el.nativeAudio) {
    el.nativeAudio.addEventListener('error', () => {
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      // only an error on the song that is actually loaded counts (unloading one between songs is not a failure)
      if (!state.currentTrack || (!el.nativeAudio.src && !hlsInstance)) return;
      logPlaybackIssue('Audio element error', null);
      state.isPlaying = false;
      document.body.classList.remove('is-playing');
      if (tryProxyFallback(state.loadToken, state.currentTrack)) return;
      if (retryFresh(state.loadToken, state.currentTrack)) return;
      updatePlayPauseButton(false, false);
      if (skipUnplayable(state.loadToken, state.currentTrack)) return;
      if (state.currentTrack.platform === 'local') showToast(Tm('File missing from library'));
      else showToast(Tm('Could not play this song. Try again or skip.'), 'error');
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
  let scrubberPointerId = null;
  if (el.scrubberTrack) {
    el.scrubberTrack.style.touchAction = 'none';
    el.scrubberTrack.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      isDraggingScrubber = true;
      scrubberPointerId = e.pointerId;
      try { el.scrubberTrack.setPointerCapture(e.pointerId); } catch (_) {}
      hasDrawnPausedFrame = false;
      if (!animationFrameId) startVisualizers();
      el.scrubberTrack.classList.add('dragging');
      updateScrubberPositionFromEvent(e);
    });
  }

  window.addEventListener('pointermove', (e) => {
    if (!isDraggingScrubber || e.pointerId !== scrubberPointerId) return;
    updateScrubberPositionFromEvent(e);
  });

  const endScrub = (e, commit) => {
    if (!isDraggingScrubber || e.pointerId !== scrubberPointerId) return;
    isDraggingScrubber = false;
    scrubberPointerId = null;
    if (el.scrubberTrack) el.scrubberTrack.classList.remove('dragging');
    const targetTime = commit ? updateScrubberPositionFromEvent(e) : state.scrubberDragTargetTime;
    if (targetTime !== undefined && !isNaN(targetTime) && el.nativeAudio) {
      el.nativeAudio.currentTime = targetTime;
      updateMediaPositionState();
    }
    state.scrubberDragTargetTime = undefined;
  };
  window.addEventListener('pointerup', (e) => endScrub(e, true));
  window.addEventListener('pointercancel', (e) => endScrub(e, false));
  window.updateFade = updateFade;

  if (el.presetsContainer) {
    el.presetsContainer.addEventListener('scroll', updatePresetsFade, { passive: true });
  }
  window.addEventListener('resize', () => {
    updatePresetsFade();
    const c = document.querySelector('#view-album .album-tracks-col');
    if (c) updateFade(c);
  });

  // ---- saved albums: the heart on an album page and the Albums tab (Settings > Tracks > Show Albums tab) ----
  // Kept in eclipse_saved_albums, the same on every linked device (sync.js). library-pages.js decides what is
  // "the same album" and what a saved album keeps.
  Lib = window.EclipseLibrary;
  getSavedAlbums = () => safeArray(SAVED_ALBUMS_KEY);
  // the Albums tab and the heart only show when Settings > Tracks > Show Albums tab is on
  btnShowAlbums = document.getElementById('btn-show-albums');
  if (btnShowAlbums) {
    btnShowAlbums.addEventListener('click', () => {
      localStorage.setItem('eclipse_show_albums', localStorage.getItem('eclipse_show_albums') === '1' ? '0' : '1');
      applyShowAlbums();
    });
  }
  btnSaveAlbum = document.getElementById('btn-save-album');
  if (btnSaveAlbum) {
    btnSaveAlbum.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!albumOnPage || albumOnPage.type === 'Daily Mix') return;
      const r = Lib.toggleSavedAlbum(getSavedAlbums(), albumOnPage);
      setSavedAlbums(r.list);
      updateSaveAlbumButton();
      showToast(r.saved ? 'Saved to your albums' : 'Removed from your albums', 'info');
    });
  }
  getMixFeedback = () => Lib.cleanFeedback(safeJson(MIX_FEEDBACK_KEY, null));
  const btnDmLike = document.getElementById('btn-dm-like');
  const btnDmDislike = document.getElementById('btn-dm-dislike');
  if (btnDmLike) btnDmLike.addEventListener('click', () => rateDailyMix(true));
  if (btnDmDislike) btnDmDislike.addEventListener('click', () => rateDailyMix(false));
  const btnDownloadAlbum = document.getElementById('btn-download-album');
  if (btnDownloadAlbum) {
    btnDownloadAlbum.addEventListener('click', (e) => {
      e.stopPropagation();
      const d = albumDownload;
      if (!d || !d.items.length) return;
      if (d.busy) { showToast(Tm('This album is downloading: {0}', d.progress), 'info'); return; }
      const missing = d.items.filter((_, i) => !d.downloaded[i]);
      if (!missing.length) { showToast(Tm('This album is already downloaded'), 'info'); return; }
      const byId = new Map(d.items.map((t, i) => [t.id, d.sources[i]]));
      if (missing.length < d.items.length) showToast(Tm('{0} of {1} songs are already downloaded: getting the rest', d.items.length - missing.length, d.items.length), 'info');
      openDownloadAllModal({
        name: d.album.title || 'Album',
        tracks: missing,
        resolve: d.isMix ? null : (t) => resolveAlbumTrack(d.album, byId.get(t.id)),
        onProgress: (i, n) => {
          d.busy = true;
          d.progress = `${i + 1}/${n}`;
          if (albumDownload === d) renderAlbumDownloadButton();
        },
        onDone: () => {
          d.busy = false;
          d.progress = '';
          if (albumDownload === d) { renderAlbumDownloadButton(); refreshAlbumDownloadState(d); }
        },
      }, 'Download album');
    });
  }
  window.openAlbum = openAlbum;
  window.updateRowFade = updateRowFade;
  window.addEventListener('resize', () => {
    fadeRows.forEach(r => { if (r.isConnected) updateRowFade(r); else fadeRows.delete(r); });
  }, { passive: true });
  // rows drawn without bindHorizontalWheel (For you: artists and songs, Your playlists, an artist's namesakes)
  // scrolled the whole page under the wheel (#10): one listener for all of them
  const SIDEWAYS_ROWS = '.fy-row, .home-pl-row, .sp-row, .search-albums-row';
  document.addEventListener('wheel', (e) => {
    const row = e.target && e.target.closest ? e.target.closest(SIDEWAYS_ROWS) : null;
    if (row && !row._wheelBound) wheelRowSideways(row, e);
  }, { passive: false });
  window.bindHorizontalWheel = bindHorizontalWheel;
  renderBlockedSettings();

  document.addEventListener('click', closeTrackContextMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTrackContextMenu(); });
  window.addEventListener('blur', closeTrackContextMenu);
  window.addEventListener('resize', closeTrackContextMenu);
  document.addEventListener('scroll', closeTrackContextMenu, true);
  ['tracks', 'albums'].forEach((t) => {
    const btn = document.getElementById(`artist-tab-${t}`);
    if (btn) btn.addEventListener('click', () => setArtistTab(t));
  });
  const artistBioModal = document.getElementById('artist-bio-modal');
  const btnArtistBioMore = document.getElementById('btn-artist-bio-more');
  if (btnArtistBioMore && artistBioModal) {
    btnArtistBioMore.addEventListener('click', () => {
      const t = document.getElementById('artist-bio-modal-title');
      const b = document.getElementById('artist-bio-modal-body');
      if (t) t.textContent = (state.currentArtistData && state.currentArtistData.name) || (el.artistProfileName ? el.artistProfileName.textContent : '') || 'Artist';
      if (b) b.textContent = el.artistProfileBio ? el.artistProfileBio.textContent : '';
      openModal(artistBioModal);
    });
    // the cut-off bio itself opens it too
    if (el.artistProfileBio) el.artistProfileBio.addEventListener('click', () => { if (!btnArtistBioMore.classList.contains('hidden')) btnArtistBioMore.click(); });
    const btnCloseBio = document.getElementById('btn-close-artist-bio');
    if (btnCloseBio) btnCloseBio.addEventListener('click', () => closeModal(artistBioModal));
    artistBioModal.addEventListener('click', (e) => { if (e.target === artistBioModal) closeModal(artistBioModal); });
  }
  const btnArtistTracksToggle = document.getElementById('btn-artist-tracks-toggle');
  if (btnArtistTracksToggle) {
    btnArtistTracksToggle.addEventListener('click', () => {
      artistTracksExpanded = !artistTracksExpanded;
      renderArtistTracks();
    });
  }
  if (el.btnPlayArtistTracks) {
    el.btnPlayArtistTracks.addEventListener('click', () => {
      const all = (state.currentArtistData && state.currentArtistData.tracks) || [];
      if (all.length) playTrack(all[0], [...all], 0, 'artist');
    });
  }
  getFollowedArtists = () => safeArray(FOLLOWED_ARTISTS_KEY);
  const btnArtistFollow = document.getElementById('btn-artist-follow');
  if (btnArtistFollow) {
    btnArtistFollow.addEventListener('click', () => {
      if (!artistOnPage) return;
      const r = Lib.toggleFollowArtist(getFollowedArtists(), artistOnPage);
      setFollowedArtists(r.list);
      updateFollowButton();
      showToast(r.followed ? `Following ${artistOnPage.name}` : `Unfollowed ${artistOnPage.name}`, 'info');
    });
  }
  const btnArtistBlock = document.getElementById('btn-artist-block');
  if (btnArtistBlock) btnArtistBlock.addEventListener('click', () => { if (artistOnPage) toggleBlockArtist(artistOnPage.name); });



  if (el.btnBackArtist) {
    el.btnBackArtist.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = (state.previousView && state.previousView !== 'artist') ? state.previousView : 'discover';
      switchView(target);
    };
  }

  if (el.btnBackAlbum) {
    el.btnBackAlbum.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const target = (state.previousView && state.previousView !== 'album') ? state.previousView : 'discover';
      switchView(target);
    };
  }

  if (el.playbarArtist) {
    el.playbarArtist.addEventListener('click', (e) => {
      // On phones the mini player opens Now Playing wherever it's tapped (mobile-ui.js); the artist is a tap away
      // there. The line spans the whole bar, so only the name itself opens the artist: a tap just under a short
      // title used to.
      if (isPhoneApp && !document.body.classList.contains('np-open')) return;
      const name = document.createRange();
      name.selectNodeContents(el.playbarArtist);
      const box = name.getBoundingClientRect();
      if (box.width && (e.clientX < box.left - 4 || e.clientX > box.right + 4)) return;
      e.stopPropagation();
      if (state.currentTrack && state.currentTrack.artist) {
        openTrackArtist(state.currentTrack);
      }
    });
  }

  if (el.rightPanelArtist) {
    el.rightPanelArtist.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.currentTrack && state.currentTrack.artist) {
        openTrackArtist(state.currentTrack);
      }
    });
  }

  if (el.favoritesSearchInput) {
    el.favoritesSearchInput.addEventListener('input', () => renderFavoritesView());
  }

  if (el.favoritesSort) {
    el.favoritesSort.addEventListener('change', () => {
      setTrackSortMode('favorites', el.favoritesSort.value);
      renderFavoritesView();
    });
    el.favoritesSort.value = getTrackSortMode('favorites');
    setupSortDropdown('favorites', el.favoritesSort);
  }
  ['albums', 'playlists', 'artists'].forEach((kind) => {
    const sel = document.getElementById(`${kind}-sort`);
    if (!sel) return;
    sel.value = getLibrarySort(kind);
    sel.addEventListener('change', () => {
      try { localStorage.setItem(LIBRARY_SORT_KEYS[kind], librarySortMode(kind, sel.value)); } catch (e) {}
      syncSortDropdown(kind);
      if (kind === 'albums') renderSavedAlbums();
      else if (kind === 'artists') renderArtistsTab();
      else renderPlaylistsList();
    });
    setupSortDropdown(kind, sel);
  });

  if (el.localSearchInput) {
    el.localSearchInput.addEventListener('input', () => renderLocalView(false));
  }
  window.eclipseArtNext = nextTrackArt;
  (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(backfillTrackArt);

  initListReordering({
    container: el.playlistsList,
    itemSelector: '.playlist-item',
    setOrder: (fromIdx, toIdx) => {
      const [moved] = state.playlists.splice(fromIdx, 1);
      state.playlists.splice(toIdx, 0, moved);
      localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
    },
    // dragging moves playlists in the custom order: not while the list shows another order
    isFilterActive: () => getLibrarySort('playlists') !== 'custom'
  });

  initListReordering({
    container: el.presetsContainer,
    itemSelector: '.preset-chip',
    canDragItem: (chip) => chip.dataset.isCustom === 'true',
    setOrder: (fromIdx, toIdx) => {
      const [moved] = state.customPresets.splice(fromIdx, 1);
      state.customPresets.splice(toIdx, 0, moved);
      localStorage.setItem('devsize_custom_presets', JSON.stringify(state.customPresets));
    }
  });

  initListReordering({
    container: el.favoritesTracksList,
    itemSelector: '.track-row',
    isFilterActive: () => Boolean(el.favoritesSearchInput && el.favoritesSearchInput.value.trim()) || getTrackSortMode('favorites') !== 'manual',
    setOrder: (fromIdx, toIdx) => {
      const [moved] = state.favorites.splice(fromIdx, 1);
      state.favorites.splice(toIdx, 0, moved);
      localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      if (el.favoritesSubtitle) {
        el.favoritesSubtitle.textContent = `${state.favorites.length} tracks saved`;
      }
    }
  });

  initListReordering({
    container: el.playlistTracksList,
    itemSelector: '.track-row',
    isFilterActive: () => Boolean(el.playlistSearchInput && el.playlistSearchInput.value.trim()) || getTrackSortMode('playlist') !== 'manual',
    setOrder: (fromIdx, toIdx) => {
      const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
      if (!pl || !pl.tracks) return;
      const [moved] = pl.tracks.splice(fromIdx, 1);
      pl.tracks.splice(toIdx, 0, moved);
      localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
    }
  });

  if (el.playlistSort) {
    el.playlistSort.addEventListener('change', () => {
      setTrackSortMode('playlist', el.playlistSort.value);
      if (state.currentPlaylistId) openPlaylistDetail(state.currentPlaylistId);
    });
    el.playlistSort.value = getTrackSortMode('playlist');
    setupSortDropdown('playlist', el.playlistSort);
  }

  // A playlist's description, written right on the page ("Add a description..."); it goes wherever the
  // playlist goes (sync, share links keep to name and songs)
  const playlistDescEl = document.getElementById('playlist-detail-desc');
  if (playlistDescEl) {
    try { playlistDescEl.contentEditable = 'plaintext-only'; } catch (e) {}
    if (playlistDescEl.contentEditable !== 'plaintext-only') playlistDescEl.contentEditable = 'true';
    playlistDescEl.spellcheck = false;
    playlistDescEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); playlistDescEl.blur(); }
      if (e.key === 'Escape') {
        const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
        playlistDescEl.textContent = (pl && pl.description) || '';
        playlistDescEl.blur();
      }
      e.stopPropagation();
    });
    playlistDescEl.addEventListener('blur', () => {
      const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
      if (!pl) return;
      const next = playlistDescEl.textContent.replace(/\s+\n/g, '\n').trim().slice(0, 300);
      if ((pl.description || '') !== next) {
        if (next) pl.description = next;
        else delete pl.description;
        localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
      }
      playlistDescEl.textContent = pl.description || '';
    });
  }
  const btnSharePlaylist = document.getElementById('btn-share-playlist');
  if (btnSharePlaylist) btnSharePlaylist.addEventListener('click', () => sharePlaylist(state.playlists.find(p => p.id === state.currentPlaylistId)));
  const onPlaylistDeeplink = (e) => { if (/^(?:eclipse|eclipse):\/\/playlist/i.test(String(e.detail || ''))) importSharedPlaylist(e.detail); };
  window.addEventListener('eclipse:deeplink', onPlaylistDeeplink);
  window.addEventListener('eclipse:deeplink', onPlaylistDeeplink);

  if (el.btnPlayPlaylist) el.btnPlayPlaylist.addEventListener('click', () => playOpenPlaylist(false));
  const btnShufflePlaylist = document.getElementById('btn-shuffle-playlist');
  if (btnShufflePlaylist) btnShufflePlaylist.addEventListener('click', () => playOpenPlaylist(true));

  (function setupFavAllPlaylist() {
    const btn = document.getElementById('btn-fav-all-playlist');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
      if (!pl || !pl.tracks) return;
      let added = 0;
      for (let i = pl.tracks.length - 1; i >= 0; i--) {
        const track = pl.tracks[i];
        if (!state.favorites.some(f => isSameSong(f, track))) {
          state.favorites.unshift(stampAddedAt(track));
          added++;
        }
      }
      localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      updateFavoritesBadge();
      updateFavoriteIcon();
      btn.title = Tf('{0} added to favorites', added);
      const old = btn.style.color;
      btn.style.color = '#ff6b8a';
      setTimeout(() => { btn.style.color = old; btn.title = T('Add all to favorites'); }, 2500);
    });
  })();

  (function setupPlaylistRename() {
    const btn = document.getElementById('btn-rename-playlist');
    const titleEl = document.getElementById('playlist-detail-title');
    if (!btn || !titleEl) return;
    btn.addEventListener('click', () => {
      const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
      if (!pl || titleEl.querySelector('input')) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.value = pl.name || '';
      input.style.cssText = 'font:inherit;color:inherit;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.4);border-radius:12px;padding:2px 12px;width:100%;max-width:600px;outline:none;';
      titleEl.textContent = '';
      titleEl.appendChild(input);
      input.focus();
      input.select();
      let done = false;
      const finish = (save) => {
        if (done) return;
        done = true;
        const newName = input.value.trim();
        if (save && newName) {
          pl.name = newName;
          localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
        }
        titleEl.textContent = pl.name;
        renderPlaylistsList();
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
    });
  })();

  (function setupMultiSelectControls() {
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
    on('btn-select-playlist', () => startMultiSelect('playlist'));
    on('btn-select-favorites', () => startMultiSelect('favorites'));
    on('multi-select-done', () => exitMultiSelect());
    on('multi-select-all', () => {
      const all = multiSelectSourceTracks();
      const allSelected = all.length > 0 && all.every(t => multiSel.tracks.has(getTrackCanonicalId(t)));
      multiSel.tracks.clear();
      if (!allSelected) all.forEach(t => multiSel.tracks.set(getTrackCanonicalId(t), t));
      updateMultiSelectBar();
      rerenderMultiSelectView();
    });
    on('multi-select-fav', () => {
      let added = 0;
      multiSel.tracks.forEach(t => {
        if (!state.favorites.some(f => isSameSong(f, t))) { state.favorites.unshift(stampAddedAt(t)); added++; }
      });
      localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      updateFavoritesBadge();
      updateFavoriteIcon();
      showToast(!added ? Tm('Already in favorites') : added === 1 ? Tm('Added 1 track to favorites') : Tm('Added {0} tracks to favorites', added), added ? 'success' : 'info');
    });
    on('multi-select-radio', () => {
      const picked = Array.from(multiSel.tracks.values());
      if (!picked.length) return;
      if (picked.length > 5) showToast(Tm('Radio uses the first 5 selected songs'), 'info');
      exitMultiSelect();
      startSongRadio(picked);
    });
    on('multi-select-add', () => {
      const picked = Array.from(multiSel.tracks.values());
      if (picked.length) openAddToPlaylistModal(null, picked);
    });
    on('multi-select-remove', () => {
      const n = multiSel.tracks.size;
      if (!n || !window.confirm(n === 1 ? T('Remove 1 track?') : Tf('Remove {0} tracks?', n))) return;
      if (multiSel.context === 'favorites') {
        state.favorites = state.favorites.filter(f => !multiSel.tracks.has(getTrackCanonicalId(f)));
        localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
        updateFavoritesBadge();
        updateFavoriteIcon();
      } else {
        const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
        if (pl) {
          pl.tracks = pl.tracks.filter(t => !multiSel.tracks.has(getTrackCanonicalId(t)));
          localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
          renderPlaylistsList();
        }
      }
      multiSel.tracks.clear();
      updateMultiSelectBar();
      rerenderMultiSelectView();
    });
  })();
  // tracks waiting for the playlist that "New playlist" in the add dialog is about to create
  let tracksForNewPlaylist = null;

  let stackRaf = 0;
  const stackObserver = new MutationObserver(() => { if (stackRaf) return; stackRaf = requestAnimationFrame(() => { stackRaf = 0; refreshStacks(); }); });
  ['.sidebar-nav', '.settings-nav', '#audio-tabs'].forEach((s) => { const n = document.querySelector(s); if (n) stackObserver.observe(n, { attributes: true, attributeFilter: ['class', 'style'], childList: true, subtree: true }); });

  window.addEventListener('resize', () => updateNavIndicator(false));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => updateNavIndicator(false));
  const sidebarNavElem = document.querySelector('.sidebar-nav');
  if (sidebarNavElem) {
    refreshStacks();
    new ResizeObserver(() => updateNavIndicator(false)).observe(sidebarNavElem);
  }

  setPlayPauseState(false, false);

  if (el.btnResetVfx) {
    el.btnResetVfx.addEventListener('click', () => {
      state.vfx = { ...defaultVfx };
      localStorage.setItem('devsize_vfx', JSON.stringify(state.vfx));
      applyVisualEffects();
    });
  }

  if (window.electronAPI) {
    if (el.btnMinimize) el.btnMinimize.addEventListener('click', () => window.electronAPI.minimizeWindow());
    if (el.btnMaximize) el.btnMaximize.addEventListener('click', () => window.electronAPI.maximizeWindow());
    if (el.btnClose) el.btnClose.addEventListener('click', () => window.electronAPI.closeWindow());
  }

  if (el.navDiscover) el.navDiscover.addEventListener('click', () => switchView('discover'));
  if (el.navFavorites) el.navFavorites.addEventListener('click', () => switchView('favorites'));
  if (el.navAlbums) el.navAlbums.addEventListener('click', () => switchView('albums'));
  const navArtistsBtn = document.getElementById('nav-artists');
  if (navArtistsBtn) navArtistsBtn.addEventListener('click', () => switchView('artists'));
  if (el.navLocal) el.navLocal.addEventListener('click', () => switchView('local'));
  if (el.navHistory) el.navHistory.addEventListener('click', () => switchView('history'));
  if (el.navQueue) el.navQueue.addEventListener('click', () => switchView('queue'));
  if (el.navSettings) el.navSettings.addEventListener('click', () => switchView('settings'));

  if (el.btnAddLocalFiles) el.btnAddLocalFiles.addEventListener('click', () => importLocalFiles());
  // a whole folder (and its subfolders) at once: computers only, phones pick files
  const btnAddLocalFolder = document.getElementById('btn-add-local-folder');
  if (btnAddLocalFolder && !isPhoneApp && window.electronAPI && window.electronAPI.importAudioFiles) {
    btnAddLocalFolder.hidden = false;
    btnAddLocalFolder.addEventListener('click', () => importLocalFiles({ folder: true }));
  }
  if (el.btnAddLocalFilesEmpty) el.btnAddLocalFilesEmpty.addEventListener('click', () => importLocalFiles());

  if (el.btnAutoRemix) {
    el.btnAutoRemix.addEventListener('click', () => {
      state.isAutoRemix = !state.isAutoRemix;
      el.btnAutoRemix.classList.toggle('active', state.isAutoRemix);
    });
  }

  if (el.btnSavePresetDialog) {
    el.btnSavePresetDialog.addEventListener('click', () => {
      if (el.newPresetName) el.newPresetName.value = '';
      if (el.savePresetModal) openModal(el.savePresetModal);
      if (el.newPresetName) el.newPresetName.focus();
    });
  }

  if (el.btnCancelPreset) {
    el.btnCancelPreset.addEventListener('click', () => {
      if (el.savePresetModal) closeModal(el.savePresetModal);
    });
  }

  if (el.btnConfirmSavePreset) {
    el.btnConfirmSavePreset.addEventListener('click', () => {
      const name = el.newPresetName ? el.newPresetName.value : '';
      if (name.trim()) {
        saveCustomPreset(name);
        if (el.savePresetModal) closeModal(el.savePresetModal);
      }
    });
  }

  if (el.newPresetName) {
    el.newPresetName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && el.btnConfirmSavePreset) el.btnConfirmSavePreset.click();
      if (e.key === 'Escape' && el.btnCancelPreset) el.btnCancelPreset.click();
    });
  }

  if (el.btnCancelRenamePreset) {
    el.btnCancelRenamePreset.addEventListener('click', () => {
      if (el.renamePresetModal) closeModal(el.renamePresetModal);
    });
  }

  if (el.btnConfirmRenamePreset) {
    el.btnConfirmRenamePreset.addEventListener('click', () => {
      const name = el.renamePresetName ? el.renamePresetName.value : '';
      if (name.trim() && state.presetToRenameId) {
        renameCustomPreset(state.presetToRenameId, name);
        if (el.renamePresetModal) closeModal(el.renamePresetModal);
      }
    });
  }

  if (el.renamePresetName) {
    el.renamePresetName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && el.btnConfirmRenamePreset) el.btnConfirmRenamePreset.click();
      if (e.key === 'Escape' && el.btnCancelRenamePreset) el.btnCancelRenamePreset.click();
    });
  }

  const deletePresetModal = document.getElementById('delete-preset-modal');
  const btnCancelDeletePreset = document.getElementById('btn-cancel-delete-preset');
  const btnConfirmDeletePreset = document.getElementById('btn-confirm-delete-preset');

  if (btnCancelDeletePreset) {
    btnCancelDeletePreset.addEventListener('click', () => {
      if (deletePresetModal) closeModal(deletePresetModal);
    });
  }

  if (btnConfirmDeletePreset) {
    btnConfirmDeletePreset.addEventListener('click', () => {
      if (state.presetToDeleteId) {
        deleteCustomPreset(state.presetToDeleteId);
        state.presetToDeleteId = null;
      }
      if (deletePresetModal) closeModal(deletePresetModal);
    });
  }

  // Slide-over drawer: "Now playing" (cover + lyrics) and "Queue" tabs, closed by default.
  btnToggleQueue = document.getElementById('btn-toggle-queue');
  drawerTabs = document.querySelectorAll('.drawer-tab');
  if (el.btnToggleLyricsPanel) el.btnToggleLyricsPanel.addEventListener('click', () => togglePanelDrawer('now'));
  if (btnToggleQueue) btnToggleQueue.addEventListener('click', () => togglePanelDrawer('queue'));
  if (el.btnCloseRightPanel) el.btnCloseRightPanel.addEventListener('click', closePanelDrawer);
  drawerTabs.forEach(t => t.addEventListener('click', () => openPanelDrawer(t.dataset.drawerTab)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.isRightPanelOpen && !document.querySelector('.modal-backdrop:not(.hidden)')) closePanelDrawer();
  });
  syncDrawerUI();

  (function initPanelResize() {
    const edge = document.getElementById('panel-resize-edge');
    const panel = el.rightPanel || document.getElementById('right-panel');
    if (!edge || !panel) return;

    const savedWidth = localStorage.getItem('eclipse_right_panel_width');
    if (savedWidth) {
      const w = parseInt(savedWidth, 10);
      if (w >= 260 && w <= 720) {
        panel.style.width = `${w}px`;
        panel.style.setProperty('--right-panel-width', `${w}px`);
      }
    }

    let startX = 0;
    let startW = 0;
    let pendingW = 0;
    let raf = 0;

    const limits = () => ({ min: 260, max: Math.min(720, window.innerWidth - 300) });

    edge.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      edge.setPointerCapture(e.pointerId);
      startX = e.clientX;
      startW = panel.getBoundingClientRect().width;
      pendingW = Math.round(startW);
      edge.classList.add('dragging');
      document.body.classList.add('is-resizing-panel');
      e.preventDefault();
    });

    edge.addEventListener('pointermove', (e) => {
      if (!edge.hasPointerCapture(e.pointerId)) return;
      const { min, max } = limits();
      pendingW = Math.max(min, Math.min(max, Math.round(startW + (startX - e.clientX))));
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          panel.style.width = `${pendingW}px`;
          panel.style.setProperty('--right-panel-width', `${pendingW}px`);
        });
      }
    });

    const stopDrag = (e) => {
      if (!edge.hasPointerCapture(e.pointerId)) return;
      try { edge.releasePointerCapture(e.pointerId); } catch (_) {}
      edge.classList.remove('dragging');
      document.body.classList.remove('is-resizing-panel');
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      if (pendingW >= 260 && pendingW <= 720) {
        localStorage.setItem('eclipse_right_panel_width', pendingW.toString());
      }
      if (typeof resizeCanvases === 'function') resizeCanvases();
    };

    edge.addEventListener('pointerup', stopDrag);
    edge.addEventListener('pointercancel', stopDrag);

    edge.addEventListener('dblclick', () => {
      panel.style.width = '340px';
      panel.style.setProperty('--right-panel-width', '340px');
      localStorage.setItem('eclipse_right_panel_width', '340px');
      if (typeof resizeCanvases === 'function') resizeCanvases();
    });
  })();

  if (el.searchInput) {
    el.searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      if (window.EclipseShare && window.EclipseShare.payloadFrom(val)) { performSearch(val); return; }
      if (val && el.searchClearBtn) {
        el.searchClearBtn.classList.remove('hidden');
      } else if (el.searchClearBtn) {
        el.searchClearBtn.classList.add('hidden');
      }
      if (!val.trim()) {
        if (el.discoverEmpty) el.discoverEmpty.classList.remove('hidden');
        if (el.searchResultsContainer) el.searchResultsContainer.classList.add('hidden');
        const artistCardContainer = document.getElementById('search-artist-card-container');
        if (artistCardContainer) artistCardContainer.innerHTML = '';
        if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();
      }
    });

    el.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = el.searchInput.value.trim();
        if (val) performSearch(val);
      } else if (e.key === 'Escape') {
        el.searchInput.value = '';
        if (el.searchClearBtn) el.searchClearBtn.classList.add('hidden');
        if (el.discoverEmpty) el.discoverEmpty.classList.remove('hidden');
        if (el.searchResultsContainer) el.searchResultsContainer.classList.add('hidden');
        const artistCardContainer = document.getElementById('search-artist-card-container');
        if (artistCardContainer) artistCardContainer.innerHTML = '';
        if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();
      }
    });
  }

  if (el.searchIconBtn) {
    el.searchIconBtn.addEventListener('click', () => {
      const val = el.searchInput ? el.searchInput.value.trim() : '';
      if (val) performSearch(val);
    });
  }

  if (el.searchClearBtn) {
    el.searchClearBtn.addEventListener('click', () => {
      if (el.searchInput) el.searchInput.value = '';
      el.searchClearBtn.classList.add('hidden');
      if (el.discoverEmpty) el.discoverEmpty.classList.remove('hidden');
      if (el.searchResultsContainer) el.searchResultsContainer.classList.add('hidden');
      const artistCardContainer = document.getElementById('search-artist-card-container');
      if (artistCardContainer) artistCardContainer.innerHTML = '';
      if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();
    });
  }

  // searching every source at once is the default now; the saved choice was written at every start, chosen or not,
  // so everybody is moved over once
  if (!localStorage.getItem('eclipse_search_all_seen')) {
    localStorage.setItem('eclipse_search_all_seen', '1');
    localStorage.setItem('eclipse_platform', 'all');
  }
  const savedPlatform = localStorage.getItem('eclipse_platform') || 'all';
  setPlatform(savedPlatform, false);

  if (el.platformAll) el.platformAll.addEventListener('click', () => setPlatform('all'));
  if (el.platformYt) el.platformYt.addEventListener('click', () => {
    setPlatform('youtube');
    if (typeof window.eclipseQuickYoutubeLoginAndImport === 'function') {
      window.eclipseQuickYoutubeLoginAndImport();
    }
  });
  if (el.platformYtm) el.platformYtm.addEventListener('click', () => setPlatform('ytmusic'));
  if (el.platformSc) el.platformSc.addEventListener('click', () => setPlatform('soundcloud'));

  const engineApiDropdown = document.getElementById('engine-api-dropdown');
  const engineApiTrigger = document.getElementById('engine-api-trigger');
  const engineApiMenu = document.getElementById('engine-api-menu');
  if (engineApiDropdown && engineApiTrigger && engineApiMenu) {
    engineApiTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      engineApiDropdown.classList.toggle('open');
    });

    engineApiMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        setPlatform(val);
        engineApiDropdown.classList.remove('open');
      });
    });

    document.addEventListener('click', () => {
      engineApiDropdown.classList.remove('open');
    });
  }

  const btnCompactEngineBtns = document.getElementById('btn-compact-engine-btns');
  const isCompactEngine = localStorage.getItem('eclipse_compact_engine_btns') === '1';
  document.body.classList.toggle('compact-engine-btns', isCompactEngine);
  if (btnCompactEngineBtns) {
    btnCompactEngineBtns.classList.toggle('active', isCompactEngine);
    btnCompactEngineBtns.addEventListener('click', () => {
      const next = !btnCompactEngineBtns.classList.contains('active');
      btnCompactEngineBtns.classList.toggle('active', next);
      document.body.classList.toggle('compact-engine-btns', next);
      localStorage.setItem('eclipse_compact_engine_btns', next ? '1' : '0');
      updateEngineWidthVar();
      setTimeout(updateEngineWidthVar, 350);
    });
  }

  const btnHideEngineBtns = document.getElementById('btn-hide-engine-btns');
  const isHideEngine = localStorage.getItem('eclipse_hide_engine_btns') === '1';
  document.body.classList.toggle('hide-engine-btns', isHideEngine);
  if (btnHideEngineBtns) {
    btnHideEngineBtns.classList.toggle('active', isHideEngine);
    btnHideEngineBtns.addEventListener('click', () => {
      const next = !btnHideEngineBtns.classList.contains('active');
      btnHideEngineBtns.classList.toggle('active', next);
      document.body.classList.toggle('hide-engine-btns', next);
      localStorage.setItem('eclipse_hide_engine_btns', next ? '1' : '0');
      updateEngineWidthVar();
      setTimeout(updateEngineWidthVar, 350);
    });
  }

  const btnPersistSound = document.getElementById('btn-persist-sound-settings');
  if (btnPersistSound) {
    btnPersistSound.classList.toggle('active', soundPersistenceEnabled);
    btnPersistSound.addEventListener('click', () => {
      const next = !btnPersistSound.classList.contains('active');
      btnPersistSound.classList.toggle('active', next);
      soundPersistenceEnabled = next;
      localStorage.setItem('eclipse_persist_sound_settings', next ? '1' : '0');
      if (next) persistSoundSettings();
    });
  }

  if (el.btnPlayPause) el.btnPlayPause.addEventListener('click', togglePlayPause);
  if (el.btnNext) el.btnNext.addEventListener('click', playNext);
  if (el.btnPrev) el.btnPrev.addEventListener('click', playPrev);
  if (el.btnShuffle) {
    el.btnShuffle.classList.toggle('active', state.isShuffle);
    el.btnShuffle.addEventListener('click', () => setShuffle(!state.isShuffle));
  }
  if (el.btnTvkShuffle) {
    el.btnTvkShuffle.classList.toggle('active', state.isShuffle);
    el.btnTvkShuffle.setAttribute('aria-pressed', String(state.isShuffle));
    el.btnTvkShuffle.addEventListener('click', () => setShuffle(!state.isShuffle));
  }
  setRepeatMode(state.repeatMode);
  if (el.btnRepeat) {
    el.btnRepeat.addEventListener('click', () => setRepeatMode(({ off: 'all', all: 'one', one: 'off' })[state.repeatMode]));
  }
  if (el.btnTvkRepeat) {
    el.btnTvkRepeat.addEventListener('click', () => setRepeatMode(({ off: 'all', all: 'one', one: 'off' })[state.repeatMode]));
  }

  window.toggleShuffle = () => el.btnShuffle && el.btnShuffle.click();
  window.toggleRepeat = () => el.btnRepeat && el.btnRepeat.click();

  syncVolumeControls();
  if (el.volumeSlider) {
    el.volumeSlider.addEventListener('input', (e) => setVolumeFromSlider(e.currentTarget));
  }
  if (el.tvkVolumeSlider) {
    el.tvkVolumeSlider.addEventListener('input', (e) => setVolumeFromSlider(e.currentTarget));
  }

  if (el.btnVolumeMute) {
    el.btnVolumeMute.addEventListener('click', () => {
      state.isMuted = !state.isMuted;
      syncVolumeControls();
      persistVolumeState();
      applyAudioSettings();
    });
  }

  if (el.btnToggleFav) {
    el.btnToggleFav.addEventListener('click', () => {
      if (state.currentTrack) toggleFavoriteTrack(state.currentTrack);
    });
  }

  if (el.btnClearHistory) {
    el.btnClearHistory.addEventListener('click', () => {
      state.history = [];
      localStorage.setItem('devsize_history', '[]');
      renderHistoryView();
    });
  }

  if (el.btnClearQueue) {
    el.btnClearQueue.addEventListener('click', () => {
      state.queue = [];
      state.queueIndex = -1;
      state.queueHistory = [];
      updateQueueBadge();
      renderQueueView();
    });
  }

  if (el.playlistSearchInput) {
    el.playlistSearchInput.addEventListener('input', () => {
      if (state.currentPlaylistId) openPlaylistDetail(state.currentPlaylistId);
    });
  }
  if (el.btnBackPlaylists) el.btnBackPlaylists.addEventListener('click', () => switchView('discover'));

  const deletePlaylistModal = document.getElementById('delete-playlist-modal');
  const deletePlaylistMsg = document.getElementById('delete-playlist-msg');
  const btnCancelDeletePlaylist = document.getElementById('btn-cancel-delete-playlist');
  const btnConfirmDeletePlaylist = document.getElementById('btn-confirm-delete-playlist');

  if (el.btnDeletePlaylist) {
    el.btnDeletePlaylist.addEventListener('click', () => {
      const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
      if (!pl) return;
      if (deletePlaylistMsg) I18N.text(deletePlaylistMsg, 'Delete playlist "{0}"? This action cannot be undone.', pl.name);
      if (deletePlaylistModal) openModal(deletePlaylistModal);
    });
  }

  if (btnCancelDeletePlaylist && deletePlaylistModal) {
    btnCancelDeletePlaylist.addEventListener('click', () => {
      closeModal(deletePlaylistModal);
    });
  }

  if (btnConfirmDeletePlaylist && deletePlaylistModal) {
    btnConfirmDeletePlaylist.addEventListener('click', () => {
      deleteCurrentPlaylist();
      closeModal(deletePlaylistModal);
      showToast(Tm('Playlist deleted'));
    });
  }



  // "Or import one" (the service buttons under Create) only when making an empty playlist
  const showCreateImportBar = (on) => { const bar = el.createPlaylistModal && el.createPlaylistModal.querySelector('.cpm-import-bar'); if (bar) bar.classList.toggle('hidden', !on); };

  if (el.btnNewPlaylist) {
    el.btnNewPlaylist.addEventListener('click', () => {
      tracksForNewPlaylist = null;
      if (el.newPlaylistInput) el.newPlaylistInput.value = '';
      showCreateImportBar(true);
      if (el.createPlaylistModal) openModal(el.createPlaylistModal);
      if (el.newPlaylistInput) el.newPlaylistInput.focus();
    });
  }

  if (el.btnCancelNewPlaylist) {
    el.btnCancelNewPlaylist.addEventListener('click', () => {
      tracksForNewPlaylist = null;
      if (el.createPlaylistModal) closeModal(el.createPlaylistModal);
    });
  }

  if (el.btnConfirmNewPlaylist) {
    el.btnConfirmNewPlaylist.addEventListener('click', () => {
      const name = el.newPlaylistInput ? el.newPlaylistInput.value : '';
      if (!name.trim()) return;
      const pending = tracksForNewPlaylist;
      tracksForNewPlaylist = null;
      if (pending && pending.length) {
        // made from the add dialog: put the song(s) in and stay where the user was
        const seen = new Set();
        const pl = createPlaylist(name, pending.filter(t => t && t.id && !seen.has(t.id) && seen.add(t.id)), '', { open: false });
        if (pl) showToast(pl.tracks.length === 1 ? Tm('Added to "{0}"', pl.name) : Tm('Added {0} tracks to "{1}"', pl.tracks.length, pl.name), 'success');
      } else {
        createPlaylist(name);
      }
      if (el.createPlaylistModal) closeModal(el.createPlaylistModal);
    });
  }

  if (el.newPlaylistInput) {
    el.newPlaylistInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && el.btnConfirmNewPlaylist) el.btnConfirmNewPlaylist.click();
      if (e.key === 'Escape' && el.btnCancelNewPlaylist) el.btnCancelNewPlaylist.click();
    });
  }

  if (el.btnCancelAddPlaylist) {
    el.btnCancelAddPlaylist.addEventListener('click', () => {
      if (el.addToPlaylistModal) closeModal(el.addToPlaylistModal);
    });
  }

  const btnCloseAddPlaylist = document.getElementById('btn-close-add-playlist-modal');
  if (btnCloseAddPlaylist) {
    btnCloseAddPlaylist.addEventListener('click', () => {
      if (el.addToPlaylistModal) closeModal(el.addToPlaylistModal);
    });
  }

  const btnCreatePlFromAdd = document.getElementById('btn-create-pl-from-add-modal');
  if (btnCreatePlFromAdd) {
    btnCreatePlFromAdd.addEventListener('click', () => {
      tracksForNewPlaylist = manyToAddToPlaylist ? manyToAddToPlaylist.slice() : (trackToAddToPlaylist ? [trackToAddToPlaylist] : null);
      if (el.addToPlaylistModal) closeModal(el.addToPlaylistModal);
      if (el.createPlaylistModal) {
        if (el.newPlaylistInput) el.newPlaylistInput.value = '';
        showCreateImportBar(false);
        openModal(el.createPlaylistModal);
        if (el.newPlaylistInput) el.newPlaylistInput.focus();
      }
    });
  }

  document.querySelectorAll('.audio-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.audio-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.audio-panel').forEach((p) => p.classList.toggle('active', p.dataset.audioPanel === tab.dataset.audioTab));
    });
  });

  if (el.btnOpenSettings) {
    el.btnOpenSettings.addEventListener('click', () => {
      const tempoTab = document.querySelector('.audio-tab[data-audio-tab="tempo"]') || document.querySelector('.audio-tab');
      if (tempoTab) tempoTab.click();
      if (el.audioSettingsModal) openModal(el.audioSettingsModal);
      refreshStacks();
    });
  }

  if (el.btnCloseSettings) {
    el.btnCloseSettings.addEventListener('click', () => {
      if (el.audioSettingsModal) closeModal(el.audioSettingsModal);
    });
  }

  if (el.audioSettingsModal) {
    el.audioSettingsModal.addEventListener('click', (e) => {
      if (e.target === el.audioSettingsModal) closeModal(el.audioSettingsModal);
    });
  }

  if (el.btnOpenVisualSettings) {
    el.btnOpenVisualSettings.addEventListener('click', () => {
      if (el.visualSettingsModal) openModal(el.visualSettingsModal);
    });
  }

  if (el.btnCloseVisualSettings) {
    el.btnCloseVisualSettings.addEventListener('click', () => {
      if (el.visualSettingsModal) closeModal(el.visualSettingsModal);
    });
  }

  if (el.visualSettingsModal) {
    el.visualSettingsModal.addEventListener('click', (e) => {
      if (e.target === el.visualSettingsModal) closeModal(el.visualSettingsModal);
    });
  }

  if (el.btnToggleHqAudio) {
    el.btnToggleHqAudio.addEventListener('click', () => {
      state.hqEnabled = !state.hqEnabled;
      el.btnToggleHqAudio.classList.toggle('active', state.hqEnabled);
      
      if (el.hqPanelWrapper) {
        el.hqPanelWrapper.classList.toggle('expanded', state.hqEnabled);
        if (el.hqEnhancerCard) el.hqEnhancerCard.classList.toggle('is-expanded', state.hqEnabled);
      }
      initAudioContext();
      updateHqRouting();
      persistSoundSettings();
    });
  }

  if (el.hqPresetChips) {
    el.hqPresetChips.forEach(chip => {
      chip.addEventListener('click', () => {
        el.hqPresetChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.hqSettings.preset = chip.dataset.preset;

        let v = 0, a = 0, b = 0;
        if (state.hqSettings.preset === 'studio') { v = 0; a = 0; b = 0; }
        else if (state.hqSettings.preset === 'vinyl') { v = 15; a = -15; b = 25; }
        else if (state.hqSettings.preset === 'concert') { v = -10; a = 30; b = 15; }

        if (el.sliderHqVocal) { el.sliderHqVocal.value = v; el.valHqVocal.textContent = (v > 0 ? '+' : '') + v + '%'; state.hqSettings.vocal = v; }
        if (el.sliderHqAir) { el.sliderHqAir.value = a; el.valHqAir.textContent = (a > 0 ? '+' : '') + a + '%'; state.hqSettings.air = a; }
        if (el.sliderHqBass) { el.sliderHqBass.value = b; el.valHqBass.textContent = (b > 0 ? '+' : '') + b + '%'; state.hqSettings.bass = b; }

        applyHqSettings();
      });
    });
  }

  ['Vocal', 'Air', 'Bass'].forEach(type => {
    const slider = el[`sliderHq${type}`];
    const valDisplay = el[`valHq${type}`];
    if (slider) {
      slider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (valDisplay) valDisplay.textContent = (val > 0 ? '+' : '') + val + '%';
        state.hqSettings[type.toLowerCase()] = val;
        if (el.hqPresetChips) el.hqPresetChips.forEach(c => c.classList.remove('active'));
        applyHqSettings();
      });
    }
  });

  if (el.hqEngineSelect) {
    el.hqEngineSelect.addEventListener('change', (e) => {
      state.hqSettings.engine = e.target.value;
      applyHqSettings();
    });
  }

  const hqDropdown = document.getElementById('hq-engine-dropdown');
  const hqTrigger = document.getElementById('hq-engine-trigger');
  const hqLabel = document.getElementById('hq-engine-label');
  const hqMenu = document.getElementById('hq-engine-menu');

  if (hqTrigger && hqDropdown && hqMenu) {
    hqTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      hqDropdown.classList.toggle('open');
    });

    hqMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        if (hqLabel) hqLabel.textContent = opt.textContent;
        hqMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        if (el.hqEngineSelect) {
          el.hqEngineSelect.value = val;
          el.hqEngineSelect.dispatchEvent(new Event('change'));
        }
        hqDropdown.classList.remove('open');
      });
    });

    document.addEventListener('click', () => {
      hqDropdown.classList.remove('open');
    });
  }

  if (el.sliderSpeed) {
    el.sliderSpeed.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      setTempoValues({ speed: val, speedPitch: 1.0 });
      if (el.sliderSpeedPitch) el.sliderSpeedPitch.value = 1.0;
      if (el.valSpeedPitch) el.valSpeedPitch.textContent = '1.00x';
      if (el.valSpeed) el.valSpeed.textContent = `${val.toFixed(2)}x`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderSpeedPitch) {
    el.sliderSpeedPitch.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseFloat(e.target.value);
      setTempoValues({ speedPitch: val, speed: 1.0 });
      if (el.sliderSpeed) el.sliderSpeed.value = 1.0;
      if (el.valSpeed) el.valSpeed.textContent = '1.00x';
      if (el.valSpeedPitch) el.valSpeedPitch.textContent = `${val.toFixed(2)}x`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderPitch) {
    el.sliderPitch.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      setTempoValues({ pitch: val });
      if (el.valPitch) el.valPitch.textContent = `${val > 0 ? '+' : ''}${val} st`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderReverb) {
    el.sliderReverb.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      state.audioSettings.reverb = val;
      if (el.valReverb) el.valReverb.textContent = `${val}%`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderDistortion) {
    el.sliderDistortion.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      state.audioSettings.distortion = val;
      if (el.valDistortion) el.valDistortion.textContent = `${val}%`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderGain) {
    el.sliderGain.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      setTempoValues({ volume: val / 100 });
      if (el.valGain) el.valGain.textContent = `${val}%`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  if (el.sliderEcho) {
    el.sliderEcho.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      state.audioSettings.echo = val;
      if (el.valEcho) el.valEcho.textContent = `${val}%`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }

  ['low', 'mid', 'high'].forEach(band => {
    const cap = band.charAt(0).toUpperCase() + band.slice(1);
    const slider = el[`sliderEq${cap}`];
    const valEl = el[`valEq${cap}`];
    if (slider) {
      slider.addEventListener('input', (e) => {
        initAudioContext();
        const val = parseInt(e.target.value, 10);
        if (!state.audioSettings.eq) state.audioSettings.eq = { low: 0, mid: 0, high: 0 };
        state.audioSettings.eq[band] = val;
        if (valEl) valEl.textContent = `${val > 0 ? '+' : ''}${val} dB`;
        state.activePresetId = null;
        applyAudioSettings();
        renderPresets();
      });
      slider.addEventListener('dblclick', () => {
        initAudioContext();
        slider.value = 0;
        if (!state.audioSettings.eq) state.audioSettings.eq = { low: 0, mid: 0, high: 0 };
        state.audioSettings.eq[band] = 0;
        if (valEl) valEl.textContent = '0 dB';
        state.activePresetId = null;
        applyAudioSettings();
        renderPresets();
      });
    }
  });

  init10BandEqUI();

  if (el.themeModeBtns) {
    el.themeModeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        state.themeMode = btn.dataset.themeMode;
        localStorage.setItem('eclipse_theme_mode', state.themeMode);
        updateThemeFromState();
      });
    });
  }

  if (el.themeSwatches) {
    el.themeSwatches.forEach(sw => {
      sw.addEventListener('click', () => {
        state.themeAccent = sw.dataset.color;
        localStorage.setItem('eclipse_theme_accent', state.themeAccent);
        if (state.themeMode === 'auto') {
          const targetMode = currentEffectiveMode || 'dark';
          state.themeMode = targetMode;
          localStorage.setItem('eclipse_theme_mode', targetMode);
        }
        updateThemeFromState();
      });
    });
  }

  if (el.customColorInput) {
    // on change too, not only input: some color pickers send only change, so the color was never saved (Eclipse 43.1)
    const applyCustomAccent = (e) => {
      if (!/^#[0-9a-f]{6}$/i.test(e.target.value || '')) return;
      state.themeAccent = e.target.value.toLowerCase();
      localStorage.setItem('eclipse_theme_accent', state.themeAccent);
      if (state.themeMode === 'auto') {
        const targetMode = currentEffectiveMode || 'dark';
        state.themeMode = targetMode;
        localStorage.setItem('eclipse_theme_mode', targetMode);
      }
      updateThemeFromState();
      if (el.themeSwatches) el.themeSwatches.forEach(sw => sw.classList.remove('active'));
    };
    el.customColorInput.addEventListener('input', applyCustomAccent);
    el.customColorInput.addEventListener('change', applyCustomAccent);
  }

  if (el.sliderHue) {
    el.sliderHue.addEventListener('input', (e) => {
      const h = parseInt(e.target.value, 10);
      if (el.valHue) el.valHue.textContent = h + '°';
      if (el.themeSwatches) el.themeSwatches.forEach(sw => sw.classList.remove('active'));
    });
    el.sliderHue.addEventListener('change', (e) => {
      const h = parseInt(e.target.value, 10);
      if (el.valHue) el.valHue.textContent = h + '°';
      state.themeAccent = hslToHex(h, 55, 50);
      localStorage.setItem('eclipse_theme_accent', state.themeAccent);
      if (state.themeMode === 'auto') {
        const targetMode = currentEffectiveMode || 'dark';
        state.themeMode = targetMode;
        localStorage.setItem('eclipse_theme_mode', targetMode);
      }
      updateThemeFromState();
      if (el.themeSwatches) el.themeSwatches.forEach(sw => sw.classList.remove('active'));
    });
  }

  if (el.sliderIntensity) {
    el.sliderIntensity.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (el.valIntensity) el.valIntensity.textContent = val + '%';
    });
    el.sliderIntensity.addEventListener('change', (e) => {
      if (state.themeMode === 'auto') return;
      const val = parseInt(e.target.value, 10);
      state.themeIntensity = val;
      document.body.classList.toggle('intensity-zero', state.themeIntensity < 8);
      if (el.valIntensity) el.valIntensity.textContent = val + '%';
      localStorage.setItem('eclipse_theme_intensity', val.toString());
      updateThemeFromState();
    });
  }
  if (el.sliderBrightness) {
    el.sliderBrightness.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (el.valBrightness) el.valBrightness.textContent = val + '%';
    });
    el.sliderBrightness.addEventListener('change', (e) => {
      if (state.themeMode === 'auto') return;
      const val = parseInt(e.target.value, 10);
      state.themeBrightness = val;
      if (el.valBrightness) el.valBrightness.textContent = val + '%';
      localStorage.setItem('eclipse_theme_brightness', val.toString());
      updateThemeFromState();
    });
  }

  if (el.sliderScale) {
    el.sliderScale.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      state.uiScale = val;
      if (el.valScale) el.valScale.textContent = `${val}%`;
    });
    el.sliderScale.addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10);
      state.uiScale = val;
      if (el.valScale) el.valScale.textContent = `${val}%`;
      localStorage.setItem('devsize_ui_scale', val.toString());
      requestAnimationFrame(() => {
        applyScale(val);
        requestAnimationFrame(resizeCanvases);
      });
    });
  }

  if (el.sliderFontScale) {
    el.sliderFontScale.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (el.valFontScale) el.valFontScale.textContent = `${val}%`;
      document.documentElement.style.setProperty('--font-scale', ((val / 100) * 0.95 * 1.25).toString());
      localStorage.setItem('eclipse_font_scale', val.toString());
      requestAnimationFrame(updateEngineWidthVar);
    });
  }

  const fontOptGoogle = document.getElementById('font-opt-google');
  const fontOptSf = document.getElementById('font-opt-sf');
  const fontOptSystem = document.getElementById('font-opt-system');

  [
    { btn: fontOptGoogle, key: 'google' },
    { btn: fontOptSf, key: 'sf' },
    { btn: fontOptSystem, key: 'system' }
  ].forEach(({ btn, key }) => {
    if (btn) {
      btn.addEventListener('click', () => {
        localStorage.setItem('eclipse_font', key);
        applyFont(key);
      });
    }
  });
  applyFont(state.eclipseFont);

  const savedSearchPos = localStorage.getItem('eclipse_search_pos') || 'middle';
  applySearchPos(savedSearchPos);

  const searchPosDropdown = document.getElementById('search-pos-dropdown');
  const searchPosTrigger = document.getElementById('search-pos-trigger');
  const searchPosMenu = document.getElementById('search-pos-menu');
  if (searchPosDropdown && searchPosTrigger && searchPosMenu) {
    searchPosTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      searchPosDropdown.classList.toggle('open');
    });

    searchPosMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        localStorage.setItem('eclipse_search_pos', val);
        applySearchPos(val);
        searchPosDropdown.classList.remove('open');
      });
    });

    document.addEventListener('click', () => {
      searchPosDropdown.classList.remove('open');
    });
  }

  let navResizeTimer = null;
  window.addEventListener('resize', () => {
    document.body.classList.add('is-window-resizing');
    clearTimeout(navResizeTimer);
    navResizeTimer = setTimeout(() => {
      document.body.classList.remove('is-window-resizing');
      updateEngineWidthVar();
    }, 120);
  });

  setTimeout(() => {
    updateEngineWidthVar();
    document.body.classList.remove('no-nav-transition');
  }, 50);

  if (el.sliderCornerRadius) {
    el.sliderCornerRadius.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (el.valCornerRadius) el.valCornerRadius.textContent = val === 16 ? 'Default' : `${val}px`;
      document.documentElement.style.setProperty('--md-shape-corner-l', `${val}px`);
      document.documentElement.style.setProperty('--md-shape-corner-m', `${Math.max(0, val - 4)}px`);
      localStorage.setItem('eclipse_corner_radius', val.toString());
    });
  }

  if (el.sliderUiAlpha) {
    el.sliderUiAlpha.addEventListener('input', (e) => {
      const val = Math.max(20, Math.min(100, parseInt(e.target.value, 10) || 100));
      if (el.valUiAlpha) el.valUiAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--ui-alpha', `${val}%`);
      localStorage.setItem('eclipse_ui_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.btnResetUiAlpha) {
    el.btnResetUiAlpha.addEventListener('click', () => {
      const val = 100;
      if (el.sliderUiAlpha) el.sliderUiAlpha.value = val;
      if (el.valUiAlpha) el.valUiAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--ui-alpha', `${val}%`);
      localStorage.setItem('eclipse_ui_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.sliderTextAlpha) {
    el.sliderTextAlpha.addEventListener('input', (e) => {
      const val = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 100));
      if (el.valTextAlpha) el.valTextAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--text-alpha', `${val}%`);
      localStorage.setItem('eclipse_text_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.btnResetTextAlpha) {
    el.btnResetTextAlpha.addEventListener('click', () => {
      const val = 100;
      if (el.sliderTextAlpha) el.sliderTextAlpha.value = val;
      if (el.valTextAlpha) el.valTextAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--text-alpha', `${val}%`);
      localStorage.setItem('eclipse_text_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  const btnChooseBannerMedia = document.getElementById('btn-choose-banner-media');
  const btnResetBannerMedia = document.getElementById('btn-reset-banner-media');

  if (btnChooseBannerMedia) {
    btnChooseBannerMedia.addEventListener('click', async () => {
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          localStorage.setItem('eclipse_banner_media', url);
          const thumb = getTrackThumbUrl(state.currentTrack);
          updateRightPanelBanner(thumb);
          updatePlaylistDetailBanner(thumb);
        }
      }
    });
  }

  if (btnResetBannerMedia) {
    btnResetBannerMedia.addEventListener('click', () => {
      localStorage.removeItem('eclipse_banner_media');
      const thumb = getTrackThumbUrl(state.currentTrack);
      updateRightPanelBanner(thumb);
      updatePlaylistDetailBanner(thumb);
    });
  }

  const sliderBannerBlur = document.getElementById('slider-banner-blur');
  const valBannerBlur = document.getElementById('val-banner-blur');
  if (sliderBannerBlur) {
    sliderBannerBlur.value = savedBannerBlur;
    if (valBannerBlur) valBannerBlur.textContent = `${savedBannerBlur}px`;
    sliderBannerBlur.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      document.documentElement.style.setProperty('--banner-blur', `${v}px`);
      if (valBannerBlur) valBannerBlur.textContent = `${v}px`;
      localStorage.setItem('eclipse_banner_blur', v.toString());
    });
  }

  const sliderBannerOpacity = document.getElementById('slider-banner-opacity');
  const valBannerOpacity = document.getElementById('val-banner-opacity');
  if (sliderBannerOpacity) {
    sliderBannerOpacity.value = savedBannerOpacity;
    if (valBannerOpacity) valBannerOpacity.textContent = `${savedBannerOpacity}%`;
    sliderBannerOpacity.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      document.documentElement.style.setProperty('--banner-opacity', `${v / 100}`);
      if (valBannerOpacity) valBannerOpacity.textContent = `${v}%`;
      localStorage.setItem('eclipse_banner_opacity', v.toString());
    });
  }

  const sliderBannerFade = document.getElementById('slider-banner-fade');
  const valBannerFade = document.getElementById('val-banner-fade');
  if (sliderBannerFade) {
    sliderBannerFade.value = savedBannerFade;
    if (valBannerFade) valBannerFade.textContent = `${savedBannerFade}%`;
    sliderBannerFade.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      document.documentElement.style.setProperty('--banner-fade-base', `${v}%`);
      document.documentElement.style.setProperty('--banner-fade-end', `${v}%`);
      const rightBanner = document.getElementById('right-panel-banner');
      if (rightBanner) {
        rightBanner.style.setProperty('--banner-fade-base', `${v}%`);
        rightBanner.style.setProperty('--banner-fade-end', `${v}%`);
      }
      if (valBannerFade) valBannerFade.textContent = `${v}%`;
      localStorage.setItem('eclipse_banner_fade', v.toString());
    });
  }

  const selectBannerFit = document.getElementById('select-banner-fit');
  const bannerFitDropdown = document.getElementById('banner-fit-dropdown');
  const bannerFitTrigger = document.getElementById('banner-fit-trigger');
  const bannerFitLabel = document.getElementById('banner-fit-label');
  const bannerFitMenu = document.getElementById('banner-fit-menu');

  if (selectBannerFit) {
    selectBannerFit.value = savedBannerFit;
  }

  if (bannerFitDropdown && bannerFitTrigger && bannerFitMenu) {
    const curFit = savedBannerFit || 'zoom';
    if (bannerFitLabel) {
      bannerFitLabel.textContent = curFit.charAt(0).toUpperCase() + curFit.slice(1);
    }
    bannerFitMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.classList.toggle('selected', opt.dataset.value === curFit);
    });

    bannerFitTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      bannerFitDropdown.classList.toggle('open');
    });

    bannerFitMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        localStorage.setItem('eclipse_banner_fit', val);
        applyBannerFit(val);
        if (bannerFitLabel) bannerFitLabel.textContent = opt.textContent;
        bannerFitMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        if (selectBannerFit) selectBannerFit.value = val;
        bannerFitDropdown.classList.remove('open');
      });
    });

    document.addEventListener('click', () => {
      bannerFitDropdown.classList.remove('open');
    });
  }

  const btnChooseCustomBg = document.getElementById('btn-choose-custom-bg');
  btnRemoveCustomBg = document.getElementById('btn-remove-custom-bg');
  sliderBgOpacity = document.getElementById('slider-bg-opacity');
  valBgOpacity = document.getElementById('val-bg-opacity');
  sliderBgBlur = document.getElementById('slider-bg-blur');
  valBgBlur = document.getElementById('val-bg-blur');
  document.addEventListener('visibilitychange', syncBgVideoPlayback);
  if (window.electronAPI && window.electronAPI.onWindowVisibility) window.electronAPI.onWindowVisibility(() => syncBgVideoPlayback());

  if (btnChooseCustomBg) {
    btnChooseCustomBg.addEventListener('click', async () => {
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          localStorage.setItem('eclipse_bg_url', url);
          updateCustomBg();
          onBackgroundChanged('custom', true);
        }
      }
    });
  }

  if (btnRemoveCustomBg) {
    btnRemoveCustomBg.addEventListener('click', () => {
      localStorage.removeItem('eclipse_bg_url');
      updateCustomBg();
      onBackgroundChanged('custom', false);
    });
  }

  if (sliderBgOpacity) {
    sliderBgOpacity.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valBgOpacity) valBgOpacity.textContent = `${v}%`;
      localStorage.setItem('eclipse_bg_opacity', String(v));
      const customBg = document.getElementById('custom-bg');
      if (customBg) customBg.style.opacity = (v / 100).toString();
    });
  }

  if (sliderBgBlur) {
    sliderBgBlur.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valBgBlur) valBgBlur.textContent = `${v}px`;
      localStorage.setItem('eclipse_bg_blur', String(v));
      const customBg = document.getElementById('custom-bg');
      if (customBg) {
        customBg.style.filter = 'none';
        const media = customBg.firstElementChild;
        if (media) {
          const q = v > 0 ? 4 : 1;
          media.style.width = `${100 / q}%`;
          media.style.height = `${100 / q}%`;
          media.style.transformOrigin = '0 0';
          media.style.transform = q > 1 ? `scale(${q * 1.06}) translate(-3%, -3%)` : 'none';
          media.style.filter = v > 0 ? `blur(${v / q}px)` : 'none';
        }
      }
    });
  }

  updateCustomBg();

  const sliderCoverBgBrightness = document.getElementById('slider-cover-bg-brightness');
  const valCoverBgBrightness = document.getElementById('val-cover-bg-brightness');
  if (sliderCoverBgBrightness) {
    const savedBrightness = parseInt(localStorage.getItem('eclipse_cover_bg_brightness') ?? '45', 10);
    sliderCoverBgBrightness.value = savedBrightness;
    if (valCoverBgBrightness) valCoverBgBrightness.textContent = `${savedBrightness}%`;
    document.documentElement.style.setProperty('--cover-bg-brightness', (savedBrightness / 100).toString());

    sliderCoverBgBrightness.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valCoverBgBrightness) valCoverBgBrightness.textContent = `${v}%`;
      localStorage.setItem('eclipse_cover_bg_brightness', String(v));
      document.documentElement.style.setProperty('--cover-bg-brightness', (v / 100).toString());
    });
  }

  setCoverBg(state.currentTrack ? getTrackThumbUrl(state.currentTrack) : '');

  registerFx(document.getElementById('home-ambient'), 'ambient', document.getElementById('view-discover'));
  registerFx(document.getElementById('playlist-hero-fx'), 'hero', document.getElementById('view-playlist-detail'));
  registerFx(document.getElementById('album-hero-fx'), 'hero', document.getElementById('view-album'));
  registerFx(document.getElementById('artist-hero-backdrop'), 'hero', document.getElementById('view-artist'));
  document.body.classList.toggle('no-clip-fx', !getAdv('clip_fx', false));
  applyFxClip();

  const sliderMeshBrightness = document.getElementById('slider-mesh-brightness');
  const valMeshBrightness = document.getElementById('val-mesh-brightness');
  if (sliderMeshBrightness) {
    sliderMeshBrightness.value = state.meshBrightness;
    if (valMeshBrightness) valMeshBrightness.textContent = `${state.meshBrightness}%`;
    sliderMeshBrightness.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valMeshBrightness) valMeshBrightness.textContent = `${v}%`;
    });
    sliderMeshBrightness.addEventListener('change', (e) => {
      const v = parseInt(e.target.value, 10);
      state.meshBrightness = v;
      if (valMeshBrightness) valMeshBrightness.textContent = `${v}%`;
      localStorage.setItem('eclipse_mesh_brightness', v.toString());
      updateThemeFromState();
    });
  }

  const DEFAULT_MESH_CFG = {
    p1: { x: 20, y: 0 },
    p2: { x: 85, y: 5 },
    speed: 0,
    blur: 0
  };

  meshCfg = { ...DEFAULT_MESH_CFG };
  try {
    const raw = localStorage.getItem('eclipse_mesh_cfg');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.p1 && parsed.p2) {
        meshCfg = {
          p1: { x: Math.max(0, Math.min(100, Number(parsed.p1.x) ?? 20)), y: Math.max(0, Math.min(100, Number(parsed.p1.y) ?? 0)) },
          p2: { x: Math.max(0, Math.min(100, Number(parsed.p2.x) ?? 85)), y: Math.max(0, Math.min(100, Number(parsed.p2.y) ?? 5)) },
          speed: Math.max(0, Math.min(100, Number(parsed.speed) || 0)),
          blur: Math.max(0, Math.min(60, Number(parsed.blur) || 0))
        };
      }
    }
  } catch (_) {}

  applyMeshCfg(meshCfg, false);

  btnConfigureMesh = document.getElementById('btn-configure-mesh');
  meshModal = document.getElementById('mesh-customizer-modal');
  const btnCloseMeshModal = document.getElementById('btn-close-mesh-modal');
  const btnResetMesh = document.getElementById('btn-reset-mesh');
  const sliderMeshSpeed = document.getElementById('slider-mesh-speed');
  const sliderMeshBlur = document.getElementById('slider-mesh-blur');

  if (btnConfigureMesh) btnConfigureMesh.addEventListener('click', openMeshModal);
  if (btnCloseMeshModal) btnCloseMeshModal.addEventListener('click', closeMeshModal);
  if (meshModal) {
    meshModal.addEventListener('click', (e) => {
      if (e.target === meshModal) closeMeshModal();
    });
  }

  if (sliderMeshSpeed) {
    sliderMeshSpeed.addEventListener('input', (e) => {
      meshCfg.speed = parseInt(e.target.value, 10);
      applyMeshCfg(meshCfg, true);
    });
  }

  if (sliderMeshBlur) {
    sliderMeshBlur.addEventListener('input', (e) => {
      meshCfg.blur = parseInt(e.target.value, 10);
      applyMeshCfg(meshCfg, true);
    });
  }

  if (btnResetMesh) {
    btnResetMesh.addEventListener('click', () => {
      applyMeshCfg({
        p1: { x: 20, y: 0 },
        p2: { x: 85, y: 5 },
        speed: 0,
        blur: 0
      }, true);
    });
  }

  previewBox = document.getElementById('mesh-preview-box');
  const dot1 = document.getElementById('mesh-dot-1');
  const dot2 = document.getElementById('mesh-dot-2');

  attachDotDrag(dot1, 'p1');
  attachDotDrag(dot2, 'p2');

  const paletteDropdown = document.getElementById('palette-style-dropdown');
  const paletteTrigger = document.getElementById('palette-style-trigger');
  const paletteLabel = document.getElementById('palette-style-trigger-label');
  const paletteMenu = document.getElementById('palette-style-menu');
  if (paletteDropdown && paletteTrigger && paletteMenu) {
    const currentStyle = state.paletteStyle || 'classic';
    const styleObj = PALETTE_STYLES[currentStyle] || PALETTE_STYLES.classic;
    if (paletteLabel) paletteLabel.textContent = styleObj.label;
    paletteMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.classList.toggle('selected', opt.dataset.value === currentStyle);
    });

    paletteTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      paletteDropdown.classList.toggle('open');
    });

    paletteMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        state.paletteStyle = val;
        localStorage.setItem('eclipse_palette_style', state.paletteStyle);
        if (paletteLabel) paletteLabel.textContent = opt.textContent;
        paletteMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        paletteDropdown.classList.remove('open');
        updateThemeFromState();
      });
    });

    document.addEventListener('click', () => {
      paletteDropdown.classList.remove('open');
    });
  }

  // Dynamic Studio Palettes Swatches
  if (Array.isArray(window.ECLIPSE_COLOR_PRESETS) && typeof window.applyThemePreset === 'function') {
    const savedPreset = localStorage.getItem('eclipse_theme_preset');
    if (savedPreset) {
      try { window.applyThemePreset(savedPreset); } catch (_) {}
    }
    const themeGroup = document.querySelector('.settings-section[data-cat="theme"] .m3-group');
    if (themeGroup && !document.getElementById('setting-eclipse-studio-palettes')) {
      const item = document.createElement('div');
      item.className = 'setting-item';
      item.id = 'setting-eclipse-studio-palettes';
      const buttonsHtml = window.ECLIPSE_COLOR_PRESETS.map(p => `
        <button type="button" class="btn-outline-pill eclipse-studio-palette-btn" data-preset-id="${p.id}" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;font-size:12px;">
          <span style="width:12px;height:12px;border-radius:50%;background:${p.primary};box-shadow:0 0 8px ${p.glow};"></span>
          <span>${p.name}</span>
        </button>
      `).join('');
      item.innerHTML = `
        <div class="setting-item-top" style="margin-bottom:8px;">
          <span class="setting-name">Dynamic Studio Palettes <span class="badge-new">NEW</span></span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">${buttonsHtml}</div>
      `;
      themeGroup.insertBefore(item, themeGroup.firstChild);
      item.querySelectorAll('.eclipse-studio-palette-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const pid = btn.getAttribute('data-preset-id');
          window.applyThemePreset(pid);
        });
      });
    }
  }

  document.body.classList.toggle('no-blur', !getAdv('blur_fx', true));

  sliderGlassBlur = document.getElementById('slider-glass-blur');
  valGlassBlur = document.getElementById('val-glass-blur');
  if (sliderGlassBlur) sliderGlassBlur.addEventListener('input', () => {
    localStorage.setItem('eclipse_glass_blur', sliderGlassBlur.value);
    applyGlass();
  });
  applyGlass();

  const fpsBtns = document.querySelectorAll('[data-fps-cap]');
  const syncFpsBtns = () => {
    const cur = localStorage.getItem('eclipse_fps_cap') || '0';
    fpsBtns.forEach(b => b.classList.toggle('active', b.dataset.fpsCap === cur));
  };
  fpsBtns.forEach(b => b.addEventListener('click', () => { localStorage.setItem('eclipse_fps_cap', b.dataset.fpsCap); syncFpsBtns(); }));
  syncFpsBtns();

  const btnHwAccel = document.getElementById('btn-hw-accel');
  if (btnHwAccel && window.electronAPI && window.electronAPI.getHwAccel) {
    window.electronAPI.getHwAccel().then(on => btnHwAccel.classList.toggle('active', on !== false));
    btnHwAccel.addEventListener('click', () => {
      const next = !btnHwAccel.classList.contains('active');
      btnHwAccel.classList.toggle('active', next);
      window.electronAPI.setHwAccel(next);
      showToast(Tm('Restart Eclipse to apply'), 'info');
    });
  }

  const advButtons = document.querySelectorAll('.effect-switch-btn[data-adv]');
  advButtons.forEach(btn => {
    const key = btn.dataset.adv;
    const defaultVal = key === 'reduce_motion' ? systemPrefersReducedMotion() : (key === 'mesh_gradient' || key === 'glass_blur' || key === 'mesh_cover_color' || key === 'clip_fx') ? false : true;
    const currentVal = getAdv(key, defaultVal);
    btn.classList.toggle('active', currentVal);

    btn.addEventListener('click', () => {
      const newVal = !btn.classList.contains('active');
      document.querySelectorAll(`.effect-switch-btn[data-adv="${key}"]`).forEach(b => b.classList.toggle('active', newVal));
      setAdv(key, newVal);

      if (key === 'reduce_motion') {
        applyReducedMotionSetting();
      } else if (key === 'glass_blur') {
        applyGlass();
        // glass over a fully opaque UI does nothing, so make it see-through the first time
        if (newVal && parseInt(localStorage.getItem('eclipse_ui_alpha') || '20', 10) >= 100) {
          localStorage.setItem('eclipse_ui_alpha', '60');
          applyUiOpacity();
          showToast(Tm('Interface opacity set to 60% so the glass shows'), 'info');
        }
      } else if (key === 'blur_fx') {
        document.body.classList.toggle('no-blur', !newVal);
      } else if (key === 'light_thumbs') {
        document.querySelectorAll('.track-row-thumb[data-full], .quick-play-pill-img[data-full]').forEach(img => { img.src = listThumb(img.dataset.full) || img.dataset.full; });
      } else if (key === 'mesh_gradient') {
        updateThemeFromState();
      } else if (key === 'mesh_follow_intensity') {
        lastMeshKey = '';
        if (lastMeshArgs) updateMeshGradient(...lastMeshArgs);
      } else if (key === 'mesh_cover_color') {
        refreshMeshCover();
        lastMeshKey = '';
        if (lastMeshArgs) updateMeshGradient(...lastMeshArgs);
      } else if (key === 'cover_bg') {
        const thumb = state.currentTrack ? getTrackThumbUrl(state.currentTrack) : '';
        setCoverBg(thumb);
        if (typeof onBackgroundChanged === 'function') onBackgroundChanged('cover', newVal);
      } else if (key === 'clip_fx') {
        document.body.classList.toggle('no-clip-fx', !newVal);
        applyFxClip();
      } else if (key === 'albums') {
        if (!newVal && state.currentView === 'album') {
          const target = (state.previousView && state.previousView !== 'album') ? state.previousView : 'discover';
          switchView(target);
        }
      } else if (key === 'my_wave' || key === 'jump_back') {
        initHomeHero();
        if (newVal) loadHomePage();
      } else if (key === 'my_wave_ambient') {
        const homeAmb = document.getElementById('home-ambient');
        if (homeAmb) homeAmb.style.display = newVal ? '' : 'none';
        const ambientEl = document.getElementById('my-wave-ambient-light');
        if (ambientEl) ambientEl.style.display = newVal ? '' : 'none';
        const jumpAmbient = document.getElementById('jump-ambient-light');
        if (jumpAmbient) jumpAmbient.style.display = newVal ? '' : 'none';
      } else if (key === 'banners' || key === 'track_banners') {
        const bannerR = document.getElementById('right-panel-banner');
        const bannerP = document.getElementById('playlist-header-banner');
        const showR = getAdv('banners', true) && getAdv('track_banners', true);
        const showP = getAdv('banners', true);
        if (bannerR) {
          bannerR.style.display = showR ? '' : 'none';
          if (!showR) {
            bannerR.style.opacity = '0';
            const vid = bannerR.querySelector('video.banner-video');
            if (vid) vid.remove();
          }
        }
        if (bannerP) {
          bannerP.style.display = showP ? '' : 'none';
          if (!showP) {
            bannerP.style.opacity = '0';
          }
        }
        if (showR && state.currentTrack) {
          updateRightPanelBanner(getTrackThumbUrl(state.currentTrack));
        }
        if (state.isTvKaraokeOpen) syncTvBanner();
      } else if (key === 'karaoke_words') {
        renderLyricsView();
      }
    });
  });

  const btnSearchArtists = document.getElementById('btn-search-artists');
  if (btnSearchArtists) {
    btnSearchArtists.classList.toggle('active', localStorage.getItem('eclipse_search_artists') !== '0');
    btnSearchArtists.addEventListener('click', () => {
      const v = !btnSearchArtists.classList.contains('active');
      btnSearchArtists.classList.toggle('active', v);
      localStorage.setItem('eclipse_search_artists', v ? '1' : '0');
    });
  }

  const btnSmooth = document.getElementById('btn-smooth-presets');
  if (btnSmooth) {
    btnSmooth.classList.toggle('active', localStorage.getItem('eclipse_smooth_presets') !== 'false');
    btnSmooth.addEventListener('click', () => {
      const v = !btnSmooth.classList.contains('active');
      btnSmooth.classList.toggle('active', v);
      localStorage.setItem('eclipse_smooth_presets', String(v));
    });
  }
  if (sidebarEl) {
    sidebarEl.classList.add('no-nav-anim');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        sidebarEl.classList.remove('no-nav-anim');
      });
    });
  }

  btnShowLocal = document.getElementById('btn-show-local');
  if (btnShowLocal) {
    btnShowLocal.addEventListener('click', () => {
      const show = localStorage.getItem('eclipse_show_local') !== 'false';
      localStorage.setItem('eclipse_show_local', (!show) ? 'true' : 'false');
      updateShowLocalUI(true);
      refreshStacks();
    });
  }
  updateShowLocalUI(false);
  applyShowAlbums();
  updateAlbumsCount();

  // Settings > Tracks > Show explicit tag [E] on songs (on unless turned off)
  toggleExplicitTag = document.getElementById('toggle-explicit-tag');
  if (toggleExplicitTag) {
    toggleExplicitTag.addEventListener('click', () => {
      localStorage.setItem('eclipse_show_explicit', localStorage.getItem('eclipse_show_explicit') === '0' ? '1' : '0');
      applyExplicitTag();
    });
  }
  applyExplicitTag();
  const btnNoHandCursor = document.getElementById('btn-no-hand-cursor');
  const noHand = localStorage.getItem('eclipse_no_hand_cursor') !== '0';
  applyNoHandCursor(noHand);
  if (btnNoHandCursor) {
    btnNoHandCursor.classList.toggle('active', noHand);
    btnNoHandCursor.addEventListener('click', () => {
      const next = !btnNoHandCursor.classList.contains('active');
      btnNoHandCursor.classList.toggle('active', next);
      localStorage.setItem('eclipse_no_hand_cursor', next ? '1' : '0');
      applyNoHandCursor(next);
    });
  }
  const btnHighlightButtons = document.getElementById('btn-highlight-buttons');
  const initialHighlightButtons = localStorage.getItem('eclipse_highlight_buttons') !== '0';
  applyHighlightButtons(initialHighlightButtons);
  if (btnHighlightButtons) {
    btnHighlightButtons.classList.toggle('active', initialHighlightButtons);
    btnHighlightButtons.addEventListener('click', () => {
      const next = !btnHighlightButtons.classList.contains('active');
      btnHighlightButtons.classList.toggle('active', next);
      localStorage.setItem('eclipse_highlight_buttons', next ? '1' : '0');
      applyHighlightButtons(next);
    });
  }
  enhanceSliders();
  let sliderRaf = 0;
  // text-only changes (the playbar clock, counters) can't add a slider or a switch: skip the document scan for them
  const addsElements = (muts) => muts.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1));
  new MutationObserver((muts) => { if (sliderRaf || !addsElements(muts)) return; sliderRaf = requestAnimationFrame(() => { sliderRaf = 0; enhanceSliders(); }); }).observe(document.body, { childList: true, subtree: true });

  (function initHueSegments() {
    const input = document.getElementById('slider-theme-hue');
    const track = document.querySelector('.hue-seg-track');
    const host = document.getElementById('hue-seg');
    if (!input || !track || !host) return;
    for (let i = 0; i < 12; i++) {
      const seg = document.createElement('i');
      seg.style.background = `linear-gradient(90deg, hsl(${i * 30} 75% 55%), hsl(${(i + 1) * 30} 75% 55%))`;
      track.appendChild(seg);
    }
    const sync = () => {
      const min = input.min === '' ? 0 : parseFloat(input.min);
      const max = input.max === '' ? 360 : parseFloat(input.max);
      host.style.setProperty('--v', max > min ? (parseFloat(input.value) - min) / (max - min) : 0);
    };
    watchSliderValue(input, sync);
    sync();
  })();

  // Settings: Show on Discord (desktop only, where the presence bridge exists)
  const btnDiscordPresence = document.getElementById('btn-discord-presence');
  if (btnDiscordPresence && window.electronAPI && typeof window.electronAPI.discordPresenceUpdate === 'function') {
    document.getElementById('setting-discord-row').style.display = '';
    btnDiscordPresence.classList.toggle('active', discordPresenceOn());
    btnDiscordPresence.addEventListener('click', () => {
      const on = !discordPresenceOn();
      localStorage.setItem('eclipse_discord_presence', on ? 'true' : 'false');
      btnDiscordPresence.classList.toggle('active', on);
      if (on) updateDiscordPresence();
      else if (window.electronAPI.discordPresenceClear) window.electronAPI.discordPresenceClear();
    });
  }

  btnWavyProgress = document.getElementById('btn-wavy-progress');

  btnProgressKnob = document.getElementById('btn-progress-knob');

  btnProgressBg = document.getElementById('btn-progress-bg');

  m3c = { canvas: null, ctx: null, img: new Image(), imgReady: false, from: 0, to: 0, start: 0, raf: 0, last: 0, phase: 0, hoverProgress: 0, isHovered: false };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyM3Cover(); });
  const btnBarWave = document.getElementById('btn-bar-wave');
  const barWaveOn = localStorage.getItem('eclipse_bar_wave') !== '0';
  applyBarWave(barWaveOn);
  if (btnBarWave) {
    btnBarWave.classList.toggle('active', barWaveOn);
    btnBarWave.addEventListener('click', () => {
      const next = !btnBarWave.classList.contains('active');
      btnBarWave.classList.toggle('active', next);
      localStorage.setItem('eclipse_bar_wave', next ? '1' : '0');
      applyBarWave(next);
    });
  }

  const toggleM3Cover = document.getElementById('toggle-m3-cover');
  if (toggleM3Cover) {
    const saved = localStorage.getItem('eclipse_m3_cover');
    const isM3On = saved !== '0';
    toggleM3Cover.classList.toggle('active', isM3On);
    toggleM3Cover.addEventListener('click', () => {
      const next = !toggleM3Cover.classList.contains('active');
      toggleM3Cover.classList.toggle('active', next);
      localStorage.setItem('eclipse_m3_cover', next ? '1' : '0');
      applyM3Cover();
    });
  }

  updateTvkVisualizerSetting(localStorage.getItem('eclipse_tvk_visualizer') !== 'false');
  updateTvkVisualizerLyricsSetting(localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true');
  updateTvkVisualizerOpacity(parseInt(localStorage.getItem('eclipse_tvk_visualizer_opacity') || '85', 10));

  const btnPerfMode = document.getElementById('btn-perf-mode');
  const initialPerfMode = localStorage.getItem('eclipse_perf_mode') === '1' || localStorage.getItem('eclipse_perf_mode') === 'true';
  applyPerfMode(initialPerfMode);
  // the battery saver had no switch: on battery it forced performance mode with no way back
  const btnBatterySaver = document.getElementById('btn-battery-saver');
  const batterySaverWanted = () => localStorage.getItem('eclipse_battery_saver') !== '0';
  let batteryRef = null;
  const syncBatterySaver = () => {
    const next = !!(batteryRef && batteryRef.charging === false && batterySaverWanted());
    if (next === batterySaver) return;
    batterySaver = next;
    applyPerfMode(storedPerfMode());
  };
  if (btnBatterySaver) {
    btnBatterySaver.classList.toggle('active', batterySaverWanted());
    btnBatterySaver.addEventListener('click', () => {
      const next = !btnBatterySaver.classList.contains('active');
      btnBatterySaver.classList.toggle('active', next);
      localStorage.setItem('eclipse_battery_saver', next ? '1' : '0');
      syncBatterySaver();
    });
  }
  if (!isPhoneApp && typeof navigator.getBattery === 'function') {
    navigator.getBattery().then((b) => {
      batteryRef = b;
      syncBatterySaver();
      b.addEventListener('chargingchange', syncBatterySaver);
    }).catch(() => {});
  } else {
    const row = document.getElementById('setting-battery-saver');
    if (row) row.style.display = 'none';
  }
  if (btnPerfMode) {
    btnPerfMode.classList.toggle('active', initialPerfMode);
    btnPerfMode.addEventListener('click', () => {
      const next = !btnPerfMode.classList.contains('active');
      btnPerfMode.classList.toggle('active', next);
      localStorage.setItem('eclipse_perf_mode', next ? '1' : '0');
      applyPerfMode(next);
    });
  }

  if (btnWavyProgress) {
    btnWavyProgress.addEventListener('click', () => {
      const isWavy = localStorage.getItem('eclipse_wavy_progress') !== 'false';
      const next = !isWavy;
      localStorage.setItem('eclipse_wavy_progress', next ? 'true' : 'false');
      updateWavyProgressUI();
      hasDrawnPausedFrame = false;
    });
  }

  if (btnProgressKnob) {
    btnProgressKnob.addEventListener('click', () => {
      const isKnob = localStorage.getItem('eclipse_progress_knob') !== 'false';
      const next = !isKnob;
      localStorage.setItem('eclipse_progress_knob', next ? 'true' : 'false');
      updateProgressKnobUI();
      hasDrawnPausedFrame = false;
      if (!animationFrameId && typeof startVisualizers === 'function') startVisualizers();
    });
  }

  if (btnProgressBg) {
    btnProgressBg.addEventListener('click', () => {
      const isBg = localStorage.getItem('eclipse_progress_bg') !== 'false';
      const next = !isBg;
      localStorage.setItem('eclipse_progress_bg', next ? 'true' : 'false');
      updateProgressBgUI();
      hasDrawnPausedFrame = false;
      if (!animationFrameId && typeof startVisualizers === 'function') startVisualizers();
    });
  }

  updateWavyProgressUI();
  updateProgressKnobUI();
  updateProgressBgUI();

  const btnTrayOnClose = document.getElementById('btn-tray-on-close');
  const storedTrayOnClose = localStorage.getItem('eclipse_tray_on_close');
  const savedTrayOnClose = storedTrayOnClose !== null
    ? storedTrayOnClose === 'true'
    : /Windows|Mac/.test(navigator.userAgent);
  if (btnTrayOnClose) {
    btnTrayOnClose.classList.toggle('active', savedTrayOnClose);
    btnTrayOnClose.addEventListener('click', () => {
      const next = !btnTrayOnClose.classList.contains('active');
      btnTrayOnClose.classList.toggle('active', next);
      localStorage.setItem('eclipse_tray_on_close', next ? 'true' : 'false');
      if (window.electronAPI && window.electronAPI.setTrayOnClose) {
        window.electronAPI.setTrayOnClose(next);
      }
    });
  }
  if (window.electronAPI && window.electronAPI.setTrayOnClose) {
    window.electronAPI.setTrayOnClose(savedTrayOnClose);
  }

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
  // Android back: leave the search, then the open category, before leaving Settings. true = handled
  window.EclipseSettingsBack = function () {
    if (!settingsView || !settingsView.classList.contains('active')) return false;
    if (settingsSearchInput && settingsSearchInput.value) { clearSettingsSearch(); return true; }
    if (settingsNarrow.matches && !settingsView.classList.contains('settings-at-list')) { showSettingsList(); return true; }
    return false;
  };
  settingsNarrow.addEventListener('change', () => { if (!settingsNarrow.matches && settingsView) settingsView.classList.remove('settings-at-list'); });

  const settingsNav = document.getElementById('settings-nav');
  if (settingsNav) {
    settingsNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.settings-nav-btn');
      if (btn && btn.dataset.cat) {
        showSettingsCategory(btn.dataset.cat);
      }
    });
  }
  const btnSettingsBack = document.getElementById('btn-settings-back');
  if (btnSettingsBack) btnSettingsBack.addEventListener('click', showSettingsList);
  if (settingsSearchInput && settingsView) {
    let searchTimer = 0;
    settingsSearchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSettingsSearch, 80); });
    settingsSearchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && settingsSearchInput.value) { e.preventDefault(); e.stopPropagation(); clearSettingsSearch(); } });
    if (settingsSearchClear) settingsSearchClear.addEventListener('click', () => { clearSettingsSearch(); settingsSearchInput.focus(); });
  }

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === 'KeyR') {
      e.preventDefault();
      e.stopPropagation();
      resetCustomStyling();
    }
  }, true);

  const btnAddTheme = document.getElementById('btn-add-theme');
  if (btnAddTheme && window.electronAPI && window.electronAPI.importThemes) {
    btnAddTheme.addEventListener('click', async () => {
      const added = await window.electronAPI.importThemes();
      if (!added.length) return;
      customThemes.push(...added);
      renderThemeCards();
      showToast(added.length > 1 ? Tm('Added {0} themes. Turn one on to try it', added.length) : Tm('Added 1 theme. Turn it on to try it'), 'info');
    });
  }
  pluginsApi = window.electronAPI;
  if (pluginsApi && pluginsApi.listPlugins) {
    document.getElementById('btn-plugins-folder').addEventListener('click', () => pluginsApi.openPluginsFolder());
    document.getElementById('btn-plugins-reload').addEventListener('click', reloadPluginsList);
    document.getElementById('btn-add-plugin').addEventListener('click', async () => {
      const added = await pluginsApi.importPlugins();
      if (!added) return;
      pluginsCache = await pluginsApi.listPlugins();
      renderPluginCards();
      showToast(added > 1 ? Tm('Added {0} plugins. Turn one on to run it', added) : Tm('Added 1 plugin. Turn it on to run it'), 'info');
    });
  }

  const btnOpenCssEditor = document.getElementById('btn-open-css-editor');
  if (btnOpenCssEditor) btnOpenCssEditor.addEventListener('click', openCssEditor);
  const btnCssClose = document.getElementById('btn-css-close');
  if (btnCssClose) btnCssClose.addEventListener('click', () => document.getElementById('css-editor').classList.add('hidden'));
  const btnCssClear = document.getElementById('btn-css-clear');
  if (btnCssClear) btnCssClear.addEventListener('click', () => {
    const current = localStorage.getItem('eclipse_custom_css') || '';
    if (current.trim()) localStorage.setItem('eclipse_custom_css_backup', current);
    if (cssEditorInstance) cssEditorInstance.setValue('');
    else { localStorage.removeItem('eclipse_custom_css'); applyCustomStyles(); }
  });
  const btnCssRestore = document.getElementById('btn-css-restore');
  if (btnCssRestore) btnCssRestore.addEventListener('click', () => {
    const backup = localStorage.getItem('eclipse_custom_css_backup');
    if (!backup) { showToast(Tm('Nothing to restore'), 'info'); return; }
    if (cssEditorInstance) cssEditorInstance.setValue(backup);
    else { localStorage.setItem('eclipse_custom_css', backup); applyCustomStyles(); }
  });

  const scaleInput = document.getElementById('settings-slider-scale');
  if (scaleInput) addSliderTicks(scaleInput);
  document.querySelectorAll('#view-settings .pill-range').forEach(input => {
    if (input === scaleInput) return;
    const item = input.closest('.setting-item') || input.parentElement;
    const hints = item ? item.querySelector('.setting-hints') : null;
    if (!hints) return;
    const min = +input.min, max = +input.max, step = +input.step || 1;
    if ((max - min) / step <= 20) {
      addSliderTicks(input);
    }
  });
  let swRaf = 0;
  new MutationObserver((muts) => { if (swRaf || !addsElements(muts)) return; swRaf = requestAnimationFrame(() => { swRaf = 0; decorateSwitches(); }); }).observe(document.body, { childList: true, subtree: true });
  decorateSwitches();

  const settingWinMediaKeys = document.getElementById('setting-win-media-keys');
  const btnWinMediaKeys = document.getElementById('btn-win-media-keys');
  const isWindows = (window.electronAPI && typeof window.electronAPI.isWindows === 'boolean')
    ? window.electronAPI.isWindows
    : (navigator.userAgent.includes('Windows') || (navigator.platform && navigator.platform.includes('Win')));

  if (settingWinMediaKeys) {
    settingWinMediaKeys.style.display = isWindows ? '' : 'none';
  }

  // a new key, off by default: the old one was on for everyone, which hid Eclipse from the Windows media overlay
  const savedWinMediaKeys = localStorage.getItem('eclipse_win_global_media_keys') === 'true';
  if (btnWinMediaKeys) {
    btnWinMediaKeys.classList.toggle('active', savedWinMediaKeys);
    btnWinMediaKeys.addEventListener('click', () => {
      const next = !btnWinMediaKeys.classList.contains('active');
      btnWinMediaKeys.classList.toggle('active', next);
      localStorage.setItem('eclipse_win_global_media_keys', next ? 'true' : 'false');
      if (window.electronAPI && window.electronAPI.setMediaKeys) {
        window.electronAPI.setMediaKeys(next);
      }
    });
  }
  if (window.electronAPI && window.electronAPI.setMediaKeys) {
    window.electronAPI.setMediaKeys(savedWinMediaKeys);
  }

  if (window.electronAPI && window.electronAPI.onMediaCommand) {
    window.electronAPI.onMediaCommand((cmd) => handleMediaCommand(cmd, 'ipc'));
  }
  if (window.electronAPI && window.electronAPI.onWelcomeResult) window.electronAPI.onWelcomeResult((d) => applyWelcomeResult(d));
  window.addEventListener('resize', checkCompactLayout);
  checkCompactLayout();
  window.toggleMiniWindow = toggleMiniWindow;

  const btnMiniPlayer = document.getElementById('btn-mini-player');
  if (btnMiniPlayer) {
    btnMiniPlayer.addEventListener('click', () => {
      toggleMiniWindow();
    });
  }

  const sliderCrossfade = document.getElementById('slider-crossfade');
  const valCrossfade = document.getElementById('val-crossfade');
  if (sliderCrossfade) {
    const cf = parseInt(localStorage.getItem('eclipse_crossfade') || '0', 10);
    sliderCrossfade.value = cf;
    if (valCrossfade) valCrossfade.textContent = cf > 0 ? `${cf}s` : 'Off';
    sliderCrossfade.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valCrossfade) valCrossfade.textContent = v > 0 ? `${v}s` : 'Off';
      localStorage.setItem('eclipse_crossfade', String(v));
    });
  }

  if (el.btnTrEnabled) {
    el.btnTrEnabled.addEventListener('click', () => {
      state.trEnabled = !state.trEnabled;
      localStorage.setItem('eclipse_tr_enabled', String(state.trEnabled));
      updateLyricsTranslationUI();
      if (!state.trEnabled) {
        state.trActive = false;
        state.currentTranslations = null;
        renderLyricsView();
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      } else if (state.trAuto) {
        state.trActive = true;
        updateLyricsTranslationUI();
        fetchAndApplyTranslation();
      }
    });
  }

  const trLangDropdown = document.getElementById('tr-lang-dropdown');
  const trLangTrigger = document.getElementById('tr-lang-trigger');
  const trLangLabel = document.getElementById('tr-lang-label');
  const trLangMenu = document.getElementById('tr-lang-menu');
  const trLangList = document.getElementById('tr-lang-list');
  const trLangSearch = document.getElementById('tr-lang-search');

  if (trLangDropdown && trLangTrigger && trLangMenu) {
    const curLang = state.trLang || 'en';
    if (trLangList) {
      trLangList.innerHTML = '';
      const frag = document.createDocumentFragment();
      TRANSLATION_LANGUAGES.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'm3-dropdown-option';
        btn.dataset.value = item.code;
        const text = `${item.flag} ${item.name} (${item.code})`;
        btn.textContent = text;
        if (item.code === curLang) {
          btn.classList.add('selected');
          if (trLangLabel) trLangLabel.textContent = text;
        }
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          state.trLang = item.code;
          localStorage.setItem('eclipse_tr_lang', state.trLang);
          if (trLangLabel) trLangLabel.textContent = text;
          trLangMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
          btn.classList.add('selected');
          if (el.selectTrLang) el.selectTrLang.value = item.code;
          trLangDropdown.classList.remove('open');
          if (state.trActive) {
            fetchAndApplyTranslation();
          }
        });
        frag.appendChild(btn);
      });
      trLangList.appendChild(frag);

      if (el.selectTrLang) {
        el.selectTrLang.innerHTML = '';
        TRANSLATION_LANGUAGES.forEach(item => {
          const opt = document.createElement('option');
          opt.value = item.code;
          opt.textContent = `${item.flag} ${item.name} (${item.code})`;
          el.selectTrLang.appendChild(opt);
        });
        el.selectTrLang.value = curLang;
      }
    }

    if (trLangSearch) {
      trLangSearch.addEventListener('click', (e) => e.stopPropagation());
      trLangSearch.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        if (!trLangList) return;
        trLangList.querySelectorAll('.m3-dropdown-option').forEach(opt => {
          const text = (opt.textContent || '').toLowerCase();
          const code = (opt.dataset.value || '').toLowerCase();
          opt.style.display = (!q || text.includes(q) || code.includes(q)) ? '' : 'none';
        });
      });
      trLangSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          trLangDropdown.classList.remove('open');
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const firstVisible = trLangList ? trLangList.querySelector('.m3-dropdown-option:not([style*="display: none"])') : null;
          if (firstVisible) firstVisible.click();
        }
      });
    }

    trLangTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = trLangDropdown.classList.toggle('open');
      if (isOpen && trLangSearch) {
        trLangSearch.value = '';
        if (trLangList) {
          trLangList.querySelectorAll('.m3-dropdown-option').forEach(opt => opt.style.display = '');
        }
        setTimeout(() => trLangSearch.focus(), 50);
      }
    });

    document.addEventListener('click', () => {
      trLangDropdown.classList.remove('open');
    });
  }

  // ---- Settings → Interface → Language (i18n.js translates; this is only the picker) ----
  // The list stays in English names with flags and is never translated, so the way back is always readable.
  const uiLangDropdown = document.getElementById('ui-lang-dropdown');
  const uiLangTrigger = document.getElementById('ui-lang-trigger');
  const uiLangLabel = document.getElementById('ui-lang-label');
  const uiLangMenu = document.getElementById('ui-lang-menu');
  const uiLangList = document.getElementById('ui-lang-list');
  const uiLangSearch = document.getElementById('ui-lang-search');
  const uiLangText = (item) => `${item.flag} ${item.name} (${item.code})`;

  if (uiLangDropdown && uiLangTrigger && uiLangMenu && uiLangList) {
    const showUiLang = (code) => {
      const found = TRANSLATION_LANGUAGES.find((l) => l.code === code) || TRANSLATION_LANGUAGES.find((l) => l.code === 'en');
      if (uiLangLabel && found) uiLangLabel.textContent = uiLangText(found);
      uiLangList.querySelectorAll('.m3-dropdown-option').forEach((o) => o.classList.toggle('selected', o.dataset.value === code));
    };
    let uiLangPick = 0;
    const frag = document.createDocumentFragment();
    TRANSLATION_LANGUAGES.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm3-dropdown-option';
      btn.dataset.value = item.code;
      btn.textContent = uiLangText(item);
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        uiLangDropdown.classList.remove('open');
        if (item.code === I18N.lang) return;
        const pick = ++uiLangPick;
        showUiLang(item.code);
        // the arrow turns while the words are on their way
        uiLangTrigger.classList.add('is-busy');
        const ok = await I18N.setLang(item.code);
        if (pick !== uiLangPick) return;
        uiLangTrigger.classList.remove('is-busy');
        if (!ok) showToast(Tm("Couldn't reach the translation service. What is missing stays in English for now."), 'warning');
      });
      frag.appendChild(btn);
    });
    uiLangList.appendChild(frag);
    showUiLang(I18N.lang);
    // also when something else switched (window.applyI18n from a plugin)
    window.addEventListener('eclipse:i18n', () => showUiLang(I18N.lang));

    if (uiLangSearch) {
      uiLangSearch.addEventListener('click', (e) => e.stopPropagation());
      uiLangSearch.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        uiLangList.querySelectorAll('.m3-dropdown-option').forEach((opt) => {
          const text = (opt.textContent || '').toLowerCase();
          const code = (opt.dataset.value || '').toLowerCase();
          opt.style.display = (!q || text.includes(q) || code.includes(q)) ? '' : 'none';
        });
      });
      uiLangSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          uiLangDropdown.classList.remove('open');
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const firstVisible = uiLangList.querySelector('.m3-dropdown-option:not([style*="display: none"])');
          if (firstVisible) firstVisible.click();
        }
      });
    }

    uiLangTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = uiLangDropdown.classList.toggle('open');
      if (isOpen && uiLangSearch) {
        uiLangSearch.value = '';
        uiLangList.querySelectorAll('.m3-dropdown-option').forEach((opt) => { opt.style.display = ''; });
        const sel = uiLangList.querySelector('.m3-dropdown-option.selected');
        if (sel) uiLangList.scrollTop = Math.max(0, sel.getBoundingClientRect().top - uiLangList.getBoundingClientRect().top - uiLangList.clientHeight / 2);
        setTimeout(() => uiLangSearch.focus(), 50);
      }
    });

    document.addEventListener('click', () => {
      uiLangDropdown.classList.remove('open');
    });
  }

  if (el.btnTrAuto) {
    el.btnTrAuto.addEventListener('click', () => {
      state.trAuto = !state.trAuto;
      localStorage.setItem('eclipse_tr_auto', String(state.trAuto));
      updateLyricsTranslationUI();
      if (state.trEnabled && state.trAuto && !state.trActive) {
        state.trActive = true;
        updateLyricsTranslationUI();
        fetchAndApplyTranslation();
      }
    });
  }

  const lyricsEaseDropdown = document.getElementById('lyrics-ease-dropdown');
  const lyricsEaseTrigger = document.getElementById('lyrics-ease-trigger');
  const lyricsEaseLabel = document.getElementById('lyrics-ease-label');
  const lyricsEaseMenu = document.getElementById('lyrics-ease-menu');

  if (lyricsEaseDropdown && lyricsEaseTrigger && lyricsEaseMenu) {
    const curEase = getLyricsEase();
    lyricsEaseMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      const isSel = opt.dataset.value === curEase;
      opt.classList.toggle('selected', isSel);
      if (isSel && lyricsEaseLabel) lyricsEaseLabel.textContent = opt.textContent;
    });

    lyricsEaseTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      lyricsEaseDropdown.classList.toggle('open');
    });

    lyricsEaseMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        localStorage.setItem('eclipse_lyrics_ease', val);
        if (lyricsEaseLabel) lyricsEaseLabel.textContent = opt.textContent;
        lyricsEaseMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.toggle('selected', o === opt));
        applyLyricsEase();
        lyricsEaseDropdown.classList.remove('open');
      });
    });

    document.addEventListener('click', () => {
      lyricsEaseDropdown.classList.remove('open');
    });
  }

  const sliderLyricsSpeed = document.getElementById('slider-lyrics-speed');
  const valLyricsSpeed = document.getElementById('val-lyrics-speed');
  if (sliderLyricsSpeed && valLyricsSpeed) {
    const currentSpeed = getLyricsSpeed();
    sliderLyricsSpeed.value = Math.round(currentSpeed * 10);
    valLyricsSpeed.textContent = `${currentSpeed.toFixed(1)}x`;

    sliderLyricsSpeed.addEventListener('input', () => {
      const val = parseInt(sliderLyricsSpeed.value, 10) / 10;
      valLyricsSpeed.textContent = `${val.toFixed(1)}x`;
      localStorage.setItem('eclipse_lyrics_speed', val.toString());
      applyLyricsEase();
    });
  }

  const lyricsWordStyleDropdown = document.getElementById('lyrics-wordstyle-dropdown');
  const lyricsWordStyleTrigger = document.getElementById('lyrics-wordstyle-trigger');
  const lyricsWordStyleLabel = document.getElementById('lyrics-wordstyle-label');
  const lyricsWordStyleMenu = document.getElementById('lyrics-wordstyle-menu');

  if (lyricsWordStyleDropdown && lyricsWordStyleTrigger && lyricsWordStyleMenu) {
    const curStyle = getLyricsWordStyle();
    lyricsWordStyleMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      const isSel = opt.dataset.value === curStyle;
      opt.classList.toggle('selected', isSel);
      if (isSel && lyricsWordStyleLabel) lyricsWordStyleLabel.textContent = opt.textContent;
    });

    lyricsWordStyleTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      lyricsWordStyleDropdown.classList.toggle('open');
    });

    lyricsWordStyleMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        localStorage.setItem('eclipse_lyrics_word_style', val);
        if (lyricsWordStyleLabel) lyricsWordStyleLabel.textContent = opt.textContent;
        lyricsWordStyleMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.toggle('selected', o === opt));
        lyricsWordStyleDropdown.classList.remove('open');
        renderLyricsView();
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      });
    });

    document.addEventListener('click', () => {
      lyricsWordStyleDropdown.classList.remove('open');
    });
  }

  const sliderLyricsTightness = document.getElementById('slider-lyrics-tightness');
  const valLyricsTightness = document.getElementById('val-lyrics-tightness');
  if (sliderLyricsTightness && valLyricsTightness) {
    const currentTightness = getLyricsGradientTightness();
    sliderLyricsTightness.value = currentTightness;
    valLyricsTightness.textContent = `${currentTightness}%`;

    sliderLyricsTightness.addEventListener('input', () => {
      const val = parseInt(sliderLyricsTightness.value, 10);
      valLyricsTightness.textContent = `${val}%`;
      localStorage.setItem('eclipse_lyrics_gradient_tightness', val.toString());
      localStorage.setItem('eclipse_gradient_tight', val.toString());
      applyLyricsGradientTightness();
      updateActiveGradient();
    });
  }

  if (el.btnResetAudio) {
    el.btnResetAudio.addEventListener('click', () => {
      state.activePresetId = 'p_default';
      state.audioSettings = { speed: 1.0, speedPitch: 1.0, pitch: 0, reverb: 0, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      state.hqSettings = { engine: 'hqmusic-3', preset: 'studio', vocal: 0, air: 0, bass: 0 };
      state.hqEnabled = false;
      syncSettingsSlidersToState();
      applyAudioSettings();
      applyHqSettings();
      renderPresets();
      showToast(Tm('Audio settings reset'), 'info');
    });
  }

  const toggleNormalize = document.getElementById('toggle-normalize');
  if (toggleNormalize) {
    const isNorm = localStorage.getItem('eclipse_audio_normalize') === '1';
    toggleNormalize.classList.toggle('active', isNorm);
    toggleNormalize.addEventListener('click', () => {
      const active = !toggleNormalize.classList.contains('active');
      toggleNormalize.classList.toggle('active', active);
      localStorage.setItem('eclipse_audio_normalize', active ? '1' : '0');
      if (!active) resetLevelWatcher();
      audioEngine.applySettings(); // phones: routes the sound through the engine, or past it again
    });
  }

  if (window.electronAPI && window.electronAPI.getAppVersion) {
    window.electronAPI.getAppVersion().then((v) => {
      const a = document.getElementById('about-version'); if (a) a.textContent = 'Version ' + v;
      const t = document.querySelector('.settings-version-tag'); if (t) t.textContent = 'v' + v;
    }).catch(() => {});
  }

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !isTextInput(e.target)) {
      e.preventDefault();
    }
  }, true);

  window.addEventListener('keydown', (e) => {
    // Encore (full-screen) handles its own keys; shortcuts here acted on the app hidden behind it
    if (document.querySelector('.encore')) return;
    const inInput = isTextInput(e.target);

    if (e.code === 'Escape' || e.key === 'Escape') {
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop:not(.hidden)'));
      if (openModals.length > 0) {
        e.preventDefault();
        closeModal(openModals[openModals.length - 1]);
        return;
      }
      const tvkPanel = document.getElementById('tvk-panel');
      if (state.isTvKaraokeOpen && tvkPanel && tvkPanel.classList.contains('open')) {
        e.preventDefault();
        tvkPanel.classList.remove('open');
        const btnSettings = document.getElementById('btn-tvk-settings');
        if (btnSettings) btnSettings.classList.remove('open');
        resetTvIdleTimer();
        return;
      }
      if (state.isTvKaraokeOpen && typeof closeTvKaraoke === 'function') {
        e.preventDefault();
        closeTvKaraoke();
        return;
      }
      if (inInput) {
        e.preventDefault();
        e.target.blur();
        return;
      }
      if (state.currentView === 'album') {
        e.preventDefault();
        const target = (state.previousView && state.previousView !== 'album') ? state.previousView : 'discover';
        switchView(target);
        return;
      }
      if (state.currentView === 'artist') {
        e.preventDefault();
        const target = (state.previousView && state.previousView !== 'artist') ? state.previousView : 'discover';
        switchView(target);
        return;
      }
      return;
    }

    if (inInput) {
      if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        return;
      }
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (syncState && syncState.active && syncState.currentIndex < syncState.lines.length) {
        handleSyncLineClick(syncState.currentIndex);
      } else {
        togglePlayPause();
      }
      return;
    }

    if ((e.code === 'KeyK' && (e.ctrlKey || e.metaKey)) || (!inInput && (e.code === 'Slash' || e.key === '/'))) {
      e.preventDefault();
      if (el.searchInput) {
        el.searchInput.focus();
        el.searchInput.select();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
      if (e.code === 'ArrowRight' || e.key === 'ArrowRight') {
        e.preventDefault();
        playNext();
        return;
      }
      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft') {
        e.preventDefault();
        playPrev();
        return;
      }
      if (e.code === 'ArrowUp' || e.key === 'ArrowUp') {
        e.preventDefault();
        adjustVolume(0.05);
        return;
      }
      if (e.code === 'ArrowDown' || e.key === 'ArrowDown') {
        e.preventDefault();
        adjustVolume(-0.05);
        return;
      }
    }

    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'ArrowRight' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (el.nativeAudio) el.nativeAudio.currentTime = Math.min(el.nativeAudio.duration || 0, el.nativeAudio.currentTime + 5);
        return;
      }
      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (el.nativeAudio) el.nativeAudio.currentTime = Math.max(0, el.nativeAudio.currentTime - 5);
        return;
      }
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (e.code === 'KeyM') {
        e.preventDefault();
        if (el.btnVolumeMute) el.btnVolumeMute.click();
        return;
      }
      if (e.code === 'KeyH') {
        e.preventDefault();
        if (typeof window.toggleShuffle === 'function') window.toggleShuffle();
        return;
      }
      if (e.code === 'KeyR') {
        e.preventDefault();
        if (typeof window.toggleRepeat === 'function') window.toggleRepeat();
        return;
      }
      if (e.code === 'KeyL') {
        e.preventDefault();
        if (el.btnToggleLyricsPanel) el.btnToggleLyricsPanel.click();
        return;
      }
      if (e.code === 'KeyF') {
        e.preventDefault();
        if (typeof openTvKaraoke === 'function') openTvKaraoke();
        return;
      }
      if (e.code === 'KeyP') {
        e.preventDefault();
        if (typeof toggleMiniWindow === 'function') toggleMiniWindow();
        return;
      }
    }
  }, true);
  window.createWavyProgress = createWavyProgress;

  const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' };
  function normalizeForMatch(s) {
    return String(s || '').toLowerCase()
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(/\b(feat|ft|remaster(ed)?|remix|version|official|audio|video|lyrics?)\b.*$/g, ' ')
      .split('').map((c) => (CYR[c] !== undefined ? CYR[c] : c)).join('')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // the artist has to match as well as the title, covers / live / sped-up uploads lose (#18; track-match.js)
  const pickBestMatch = (sp, results) => window.trackMatch.pickBestMatch(sp, results);

  async function matchSpotifyTracks(list, onProgress) {
    const total = Array.isArray(list) ? list.length : 0;
    let completed = 0;
    let errorCount = 0;
    let nomatchCount = 0;
    let aborted = false;
    const errorMap = {};

    if (typeof onProgress === 'function') onProgress(0, total);

    async function searchCandidates(q, plat = state.platform || 'youtube') {
      const sRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(q)}&platform=${plat}&limit=8`);
      const sData = await sRes.json();
      if (sData && sData.success && Array.isArray(sData.tracks)) {
        return sData.tracks.slice(0, 8);
      }
      throw new Error((sData && sData.error) || `Status ${sRes.status}`);
    }

    const results = await pool(list || [], 6, async (t) => {
      if (aborted) return null;
      let matched = null;
      let lastErr = null;
      let hadCandidates = false;

      // YouTube Music's song results (artist-tagged official audio) first, then the chosen source
      const plat = state.platform || 'youtube';
      const platforms = plat === 'soundcloud' ? ['soundcloud'] : Array.from(new Set(['ytmusic', plat]));
      const queries = window.trackMatch.matchQueries(t);
      const q1 = queries[0] || '';
      outer: for (const p of platforms) {
        for (const q of queries) {
          if (aborted) break outer;
          try {
            const r = await searchCandidates(q, p);
            hadCandidates = true;
            matched = pickBestMatch(t, r);
            if (matched) break outer;
          } catch (e) {
            lastErr = e.message || String(e);
          }
        }
      }

      const fullText = `${t.artist || ''} ${t.title || ''}`;
      if (!matched && !aborted && /[а-яёіїєґ]/i.test(fullText)) {
        const q3 = normalizeForMatch(fullText);
        if (q3 && q3 !== q1) {
          try {
            const r3 = await searchCandidates(q3);
            hadCandidates = true;
            matched = pickBestMatch(t, r3);
          } catch (e) {
            lastErr = e.message || String(e);
          }
        }
      }

      completed++;
      if (!matched) {
        if (!hadCandidates && lastErr) {
          errorCount++;
          errorMap[lastErr] = (errorMap[lastErr] || 0) + 1;
        } else {
          nomatchCount++;
        }
      }

      if (completed <= 8 && completed === errorCount) {
        if (completed === 8) {
          aborted = true;
        }
      }

      if (typeof onProgress === 'function') onProgress(completed, total);
      return matched;
    });

    if (aborted) {
      throw new Error('search_unresponsive');
    }

    let commonError = '';
    let maxErrCount = 0;
    for (const [k, v] of Object.entries(errorMap)) {
      if (v > maxErrCount) {
        maxErrCount = v;
        commonError = k;
      }
    }

    const matchedTracks = results.filter(Boolean);
    matchedTracks.failStats = {
      errors: errorCount,
      nomatch: nomatchCount,
      commonError
    };
    return matchedTracks;
  }

  spotifyModal = document.getElementById('spotify-import-modal');
  const btnOpenSpotifyImport = document.getElementById('btn-open-spotify-import');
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
  const spotifyProgressLabel = document.getElementById('spotify-import-progress-label');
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

  if (spModesContainer) {
    spModesContainer.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        setSpotifyImportMode(btn.dataset.mode);
      });
    });
  }

  if (spClientIdInput) {
    const savedId = localStorage.getItem('eclipse_spotify_client_id') || '';
    spClientIdInput.value = savedId;
    if (btnSpLogin) {
      btnSpLogin.disabled = !/^[a-f0-9]{32}$/i.test(savedId.trim());
    }
    spClientIdInput.addEventListener('input', () => {
      const val = spClientIdInput.value.trim();
      localStorage.setItem('eclipse_spotify_client_id', val);
      if (btnSpLogin) {
        btnSpLogin.disabled = !/^[a-f0-9]{32}$/i.test(val);
      }
    });
  }

  if (btnSpLogin) {
    btnSpLogin.addEventListener('click', async () => {
      const clientId = spClientIdInput ? spClientIdInput.value.trim() : '';
      if (!/^[a-f0-9]{32}$/i.test(clientId)) {
        if (spLoginStatus) {
          spLoginStatus.textContent = 'Invalid Client ID';
          spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        }
        return;
      }

      if (spLoginStatus) {
        spLoginStatus.textContent = 'Starting login...';
        spLoginStatus.style.color = 'var(--md-sys-color-on-surface-variant)';
      }

      try {
        const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-auth-start?clientId=${encodeURIComponent(clientId)}`, { headers: spotifyHeaders });
        const data = await res.json();
        if (!data.success) {
          if (spLoginStatus) {
            spLoginStatus.textContent = data.error || 'Failed to start auth';
            spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          }
          return;
        }

        if (spRedirectUri && data.redirectUri) {
          spRedirectUri.textContent = data.redirectUri;
        }

        if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') {
          window.electronAPI.openExternal(data.url);
        } else {
          window.open(data.url, '_blank');
        }

        if (spLoginStatus) {
          spLoginStatus.textContent = 'Waiting for login in browser...';
          spLoginStatus.style.color = 'var(--md-sys-color-on-surface-variant)';
        }

        if (spLoginPollTimer) clearInterval(spLoginPollTimer);
        let elapsed = 0;
        spLoginPollTimer = setInterval(async () => {
          elapsed += 2000;
          if (elapsed > 180000) {
            clearInterval(spLoginPollTimer);
            spLoginPollTimer = null;
            if (spLoginStatus) {
              spLoginStatus.textContent = 'Login timed out';
              spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
            }
            return;
          }
          try {
            const sRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-status`, { headers: spotifyHeaders });
            const sData = await sRes.json();
            if (sData.connected) {
              clearInterval(spLoginPollTimer);
              spLoginPollTimer = null;
              spotifyConnected = true;
              if (spLoginStatus) {
                spLoginStatus.textContent = sData.error ? `Connected · ${sData.error}` : 'Connected';
                spLoginStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
              }
              if (currentSpotifyImportMode === 'login' && btnConfirmSpotifyImport) {
                btnConfirmSpotifyImport.disabled = false;
              }
            } else if (sData.error) {
              clearInterval(spLoginPollTimer);
              spLoginPollTimer = null;
              if (spLoginStatus) {
                spLoginStatus.textContent = sData.error;
                spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
              }
              return;
            }
          } catch (e) {}
        }, 2000);
      } catch (err) {
        if (spLoginStatus) {
          spLoginStatus.textContent = err.message || 'Error connecting to server';
          spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        }
      }
    });
  }

  if (btnSpPickFiles && spFileInput) {
    btnSpPickFiles.addEventListener('click', () => spFileInput.click());
    spFileInput.addEventListener('change', async () => {
      parsedSpotifyExport = { likes: [], playlists: [] };
      const files = Array.from(spFileInput.files || []);
      if (!files.length) {
        if (spFileInfo) spFileInfo.textContent = 'No files selected';
        return;
      }
      const names = [];
      for (const file of files) {
        names.push(file.name);
        try {
          const text = await file.text();
          const json = JSON.parse(text);
          const rawTracks = Array.isArray(json?.tracks) ? json.tracks : (Array.isArray(json) ? json : null);
          if (rawTracks) {
            for (const item of rawTracks) {
              const title = item.track || item.trackName;
              const artist = item.artist || item.artistName;
              // msPlayed (streaming history) is how long it was listened to, not how long the song is
              const durMs = item.durationMs || item.duration_ms;
              const duration = durMs ? Math.round(durMs / 1000) : undefined;
              if (title && artist) {
                parsedSpotifyExport.likes.push({ title: String(title).trim(), artist: String(artist).trim(), duration });
              }
            }
          }
          const rawPlaylists = Array.isArray(json?.playlists) ? json.playlists : (Array.isArray(json) && json[0]?.items ? json : null);
          if (rawPlaylists) {
            for (const pl of rawPlaylists) {
              const plName = pl.name || 'Imported Playlist';
              const plTracks = [];
              const items = Array.isArray(pl.items) ? pl.items : [];
              for (const it of items) {
                if (!it || !it.track) continue;
                const title = it.track.trackName || it.track.track;
                const artist = it.track.artistName || it.track.artist;
                const durMs = it.track.durationMs || it.track.duration_ms;
                const duration = durMs ? Math.round(durMs / 1000) : undefined;
                if (title && artist) {
                  plTracks.push({ title: String(title).trim(), artist: String(artist).trim(), duration });
                }
              }
              if (plTracks.length) {
                parsedSpotifyExport.playlists.push({ name: plName, tracks: plTracks });
              }
            }
          }
        } catch (e) {}
      }
      // a streaming-history file lists a song once per play: 60 plays of 3 songs meant 60 searches
      const seenLikes = new Set();
      parsedSpotifyExport.likes = parsedSpotifyExport.likes.filter((t) => {
        const k = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
        if (seenLikes.has(k)) return false;
        seenLikes.add(k);
        return true;
      });
      if (spFileInfo) spFileInfo.textContent = names.join(', ');
    });
  }

  if (spotifyTargetTrigger && spotifyTargetDropdown) {
    spotifyTargetTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      spotifyTargetDropdown.classList.toggle('open');
    });
    document.addEventListener('click', () => {
      spotifyTargetDropdown.classList.remove('open');
    });
  }

  const importErrorText = (err, fallback = 'Failed to import tracks') => (err && err.message === 'search_unresponsive'
    ? 'Search is not responding, so the import stopped. Try again later; nothing gets added twice. If it keeps happening, open Settings -> About -> Copy diagnostics and send it with your report.'
    : (err && err.message) || fallback);

  async function runSpotifyImport({ likes = [], playlists = [], skippedPlaylists = [] }) {
    const likesToImport = likes || [];
    const playlistsToImport = playlists || [];
    const totalItemsCount = likesToImport.length + playlistsToImport.reduce((acc, p) => acc + (p.tracks ? p.tracks.length : 0), 0);

    if (totalItemsCount === 0) {
      if (spotifyStatus) {
        spotifyStatus.textContent = 'No tracks found to import';
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      return;
    }

    if (spotifyStatus) spotifyStatus.classList.add('hidden');
    if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = true;
    if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = true;
    if (btnSpPickFiles) btnSpPickFiles.disabled = true;
    if (btnSpLogin) btnSpLogin.disabled = true;
    if (spChkLikes) spChkLikes.disabled = true;
    if (spChkPlaylists) spChkPlaylists.disabled = true;
    if (spChkLikes2) spChkLikes2.disabled = true;
    if (spChkPlaylists2) spChkPlaylists2.disabled = true;

    if (spotifyProgressWrap) spotifyProgressWrap.classList.remove('hidden');
    if (spotifyProgressLabel) spotifyProgressLabel.textContent = `0 / ${totalItemsCount}`;
    const wavy = spotifyWavyContainer ? createWavyProgress(spotifyWavyContainer) : { set() {} };
    wavy.set(0);

    if (totalItemsCount > 2000 && spotifyStatus) {
      spotifyStatus.textContent = `This will take a while (${totalItemsCount} tracks)`;
      spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      spotifyStatus.classList.remove('hidden');
    }

    const hasBusy = typeof beginBusy === 'function';
    if (hasBusy) beginBusy('import');

    let globalCompleted = 0;
    let totalFoundCount = 0;
    try {
      if (likesToImport.length > 0) {
        const foundLikes = await matchSpotifyTracks(likesToImport, (completed) => {
          const cur = globalCompleted + completed;
          wavy.set(Math.round((cur / totalItemsCount) * 100));
          if (spotifyProgressLabel) spotifyProgressLabel.textContent = `${cur} / ${totalItemsCount}`;
        });
        globalCompleted += likesToImport.length;
        totalFoundCount += foundLikes.length;
        const addedFav = mergeIntoFavorites(foundLikes) > 0;
        if (addedFav) {
          localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
          updateFavoritesBadge();
          updateFavoriteIcon();
          if (state.currentView === 'favorites') renderFavoritesView();
        }
      }

      if (playlistsToImport.length > 0) {
        // match every playlist before creating any: a failure half way left some behind, and a retry made them twice
        const matched = [];
        for (const pl of playlistsToImport) {
          const found = await matchSpotifyTracks(pl.tracks || [], (completed) => {
            const cur = globalCompleted + completed;
            wavy.set(Math.round((cur / totalItemsCount) * 100));
            if (spotifyProgressLabel) spotifyProgressLabel.textContent = `${cur} / ${totalItemsCount}`;
          });
          globalCompleted += (pl.tracks || []).length;
          totalFoundCount += found.length;
          matched.push([pl, found]);
        }
        matched.forEach(([pl, found]) => createPlaylist(pl.name, found, pl.cover || ''));
      }

      const notFound = totalItemsCount - totalFoundCount;
      if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
      const finishMsg = (notFound > 0
        ? `Imported ${totalFoundCount} tracks (${notFound} skipped)`
        : `Imported ${totalFoundCount} tracks`) + (skippedPlaylists.length ? `; ${skippedPlaylists.length} Spotify playlists unavailable` : '');
      if (spotifyStatus) {
        spotifyStatus.textContent = finishMsg;
        spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
        spotifyStatus.classList.remove('hidden');
      }
      if (typeof showToast === 'function') showToast(finishMsg, 'success');

      if (btnConfirmSpotifyImport) {
        btnConfirmSpotifyImport.disabled = false;
        if (spotifyBtnIcon) spotifyBtnIcon.classList.add('hidden');
        if (spotifyBtnText) spotifyBtnText.textContent = 'Done';
        btnConfirmSpotifyImport.dataset.action = 'done';
      }
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
    } catch (err) {
      if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
      if (spotifyStatus) {
        spotifyStatus.textContent = importErrorText(err);
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
    } finally {
      if (btnSpPickFiles) btnSpPickFiles.disabled = false;
      if (btnSpLogin && spClientIdInput) btnSpLogin.disabled = !/^[a-f0-9]{32}$/i.test(spClientIdInput.value.trim());
      if (spChkLikes) spChkLikes.disabled = false;
      if (spChkPlaylists) spChkPlaylists.disabled = false;
      if (spChkLikes2) spChkLikes2.disabled = false;
      if (spChkPlaylists2) spChkPlaylists2.disabled = false;
      if (hasBusy && typeof endBusy === 'function') endBusy('import');
    }
  }

  async function handleSpotifyFileImport() {
    const doLikes = !!(spChkLikes && spChkLikes.checked);
    const doPlaylists = !!(spChkPlaylists && spChkPlaylists.checked);

    if (!doLikes && !doPlaylists) {
      if (spotifyStatus) {
        spotifyStatus.textContent = 'Select at least Liked songs or Playlists';
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      return;
    }

    const likesToImport = doLikes ? (parsedSpotifyExport.likes || []) : [];
    const playlistsToImport = doPlaylists ? (parsedSpotifyExport.playlists || []) : [];
    if (!likesToImport.length && !playlistsToImport.length) {
      if (spotifyStatus) {
        spotifyStatus.textContent = 'No tracks found in the selected files';
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      return;
    }
    await runSpotifyImport({ likes: likesToImport, playlists: playlistsToImport });
  }

  async function handleSpotifyLoginImport() {
    const doLikes = !!(spChkLikes2 && spChkLikes2.checked);
    const doPlaylists = !!(spChkPlaylists2 && spChkPlaylists2.checked);

    if (!doLikes && !doPlaylists) {
      if (spotifyStatus) {
        spotifyStatus.textContent = 'Select at least Liked songs or Playlists';
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      return;
    }

    if (spotifyStatus) {
      spotifyStatus.textContent = 'Fetching Spotify library...';
      spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      spotifyStatus.classList.remove('hidden');
    }
    if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = true;
    if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = true;

    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-library?likes=${doLikes ? 1 : 0}&playlists=${doPlaylists ? 1 : 0}`, { headers: spotifyHeaders });
      const data = await res.json();
      if (!data.success) {
        if (spotifyStatus) {
          spotifyStatus.textContent = data.error || 'Failed to fetch Spotify library';
          spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          spotifyStatus.classList.remove('hidden');
        }
        if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
        if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
        return;
      }

      if (!(data.likes?.length || data.playlists?.some(pl => pl.tracks?.length))) {
        if (spotifyStatus) {
          spotifyStatus.textContent = data.partial
            ? `No available tracks to import. ${(data.skippedPlaylists || []).map(pl => `${pl.name}: ${pl.error}`).join('; ')}`
            : 'No tracks found in your Spotify library';
          spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          spotifyStatus.classList.remove('hidden');
        }
        if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
        if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
        return;
      }
      if (data.partial) {
        const skipped = data.skippedPlaylists || [];
        const details = skipped.map(pl => `• ${pl.name}: ${pl.error}`).join('\n');
        if (!window.confirm(`${skipped.length} Spotify playlist(s) could not be read:\n${details}\n\nImport the available tracks only?`)) {
          if (spotifyStatus) {
            spotifyStatus.textContent = 'Partial import cancelled';
            spotifyStatus.classList.remove('hidden');
          }
          if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
          if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
          return;
        }
      }
      await runSpotifyImport({ likes: data.likes || [], playlists: data.playlists || [], skippedPlaylists: data.skippedPlaylists || [] });
    } catch (err) {
      if (spotifyStatus) {
        spotifyStatus.textContent = err.message || 'Failed to fetch Spotify library';
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
    }
  }

  async function handleSpotifyImportAction() {
    if (btnConfirmSpotifyImport && btnConfirmSpotifyImport.dataset.action === 'done') {
      closeSpotifyImportModal();
      return;
    }

    if (currentSpotifyImportMode === 'file') {
      return handleSpotifyFileImport();
    }

    if (currentSpotifyImportMode === 'login') {
      return handleSpotifyLoginImport();
    }

    const url = spotifyImportUrl ? spotifyImportUrl.value.trim() : '';
    if (!url) {
      const errInfo = classifyImportError('spotify', 404, 'invalid spotify playlist url');
      showImportError(spotifyLinkError, errInfo);
      return;
    }

    clearImportError(spotifyLinkError);
    if (spotifyStatus) {
      spotifyStatus.classList.add('hidden');
      spotifyStatus.textContent = '';
    }
    if (spotifyImportUrl) spotifyImportUrl.disabled = true;
    if (spotifyImportTarget) spotifyImportTarget.disabled = true;
    if (spotifyTargetTrigger) spotifyTargetTrigger.disabled = true;
    if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = true;
    if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = true;

    if (spotifyProgressWrap) spotifyProgressWrap.classList.remove('hidden');
    if (spotifyProgressLabel) spotifyProgressLabel.textContent = '0 / 0';
    const wavy = spotifyWavyContainer ? createWavyProgress(spotifyWavyContainer) : { set() {} };
    wavy.set(0);

    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-import?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
        const errInfo = classifyImportError('spotify', res.status, data);
        showImportError(spotifyLinkError, errInfo);
        if (spotifyImportUrl) spotifyImportUrl.disabled = false;
        if (spotifyImportTarget) spotifyImportTarget.disabled = false;
        if (spotifyTargetTrigger) spotifyTargetTrigger.disabled = false;
        if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
        if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
        return;
      }

      const tracks = data.tracks;
      const total = tracks.length;
      if (spotifyProgressLabel) spotifyProgressLabel.textContent = `0 / ${total}`;

      let foundTracks;
      try {
        foundTracks = await matchSpotifyTracks(tracks, (completed, tot) => {
          wavy.set(Math.round((completed / tot) * 100));
          if (spotifyProgressLabel) spotifyProgressLabel.textContent = `${completed} / ${tot}`;
        });
      } catch (err) {
        if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
        const msg = importErrorText(err, 'Import failed');
        if (spotifyStatus) {
          spotifyStatus.textContent = msg;
          spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          spotifyStatus.classList.remove('hidden');
        }
        if (typeof showToast === 'function') showToast(msg, 'error');
        if (spotifyImportUrl) spotifyImportUrl.disabled = false;
        if (spotifyImportTarget) spotifyImportTarget.disabled = false;
        if (spotifyTargetTrigger) spotifyTargetTrigger.disabled = false;
        if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
        if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
        return;
      }
      const notFound = total - foundTracks.length;

      const targetVal = spotifyImportTarget ? spotifyImportTarget.value : 'new';
      if (targetVal === 'new') {
        createPlaylist(data.name || 'Spotify Playlist', foundTracks, data.cover || '');
      } else {
        const pl = state.playlists.find(p => p.id === targetVal);
        if (pl) {
          if (!pl.cover && data.cover) pl.cover = data.cover;
          const existingIds = new Set(pl.tracks.map(t => t.id));
          const newTracks = foundTracks.filter(t => !existingIds.has(t.id));
          pl.tracks.push(...newTracks.map(stampAddedAt));
          localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
          renderPlaylistsList();
        }
      }

      if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
      let finishMsg = `Imported ${foundTracks.length} tracks.`;
      if (notFound > 0) {
        finishMsg = `Imported ${foundTracks.length} tracks. ${notFound} not found.`;
        const fs = foundTracks.failStats || {};
        if (fs.errors > notFound / 2 && fs.commonError) {
          finishMsg += ` Search errors: ${fs.commonError}`;
        }
      }
      if (window.__eclipseLogError) window.__eclipseLogError('INFO', 'Import summary: ' + finishMsg);
      if (spotifyStatus) {
        spotifyStatus.textContent = finishMsg;
        spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
        spotifyStatus.classList.remove('hidden');
      }
      if (typeof showToast === 'function') showToast(finishMsg, 'success');

      if (btnConfirmSpotifyImport) {
        btnConfirmSpotifyImport.disabled = false;
        if (spotifyBtnIcon) spotifyBtnIcon.classList.add('hidden');
        if (spotifyBtnText) spotifyBtnText.textContent = 'Done';
        btnConfirmSpotifyImport.dataset.action = 'done';
      }
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
    } catch (err) {
      if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
      const errInfo = classifyImportError('spotify', err, err.message);
      showImportError(spotifyLinkError, errInfo);
      if (spotifyImportUrl) spotifyImportUrl.disabled = false;
      if (spotifyImportTarget) spotifyImportTarget.disabled = false;
      if (spotifyTargetTrigger) spotifyTargetTrigger.disabled = false;
      if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
    }
  }

  if (btnOpenSpotifyImport) btnOpenSpotifyImport.addEventListener('click', openSpotifyImportModal);
  if (btnCancelSpotifyImport) btnCancelSpotifyImport.addEventListener('click', closeSpotifyImportModal);
  if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.addEventListener('click', handleSpotifyImportAction);
  if (spotifyImportUrl) {
    spotifyImportUrl.addEventListener('input', () => clearImportError(spotifyLinkError));
    spotifyImportUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSpotifyImportAction();
      }
    });
  }

  appleModal = document.getElementById('apple-import-modal');
  const btnOpenAppleImport = document.getElementById('btn-open-apple-import');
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
  const appleProgressLabel = document.getElementById('apple-import-progress-label');
  appleStatus = document.getElementById('apple-import-status');
  appleBtnIcon = document.getElementById('apple-import-btn-icon');
  appleBtnText = document.getElementById('apple-import-btn-text');

  if (appleModesContainer) {
    appleModesContainer.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        setAppleImportMode(btn.dataset.mode);
      });
    });
  }

  if (btnApplePickFiles && appleFileInput) {
    btnApplePickFiles.addEventListener('click', () => {
      appleFileInput.click();
    });

    appleFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      parsedAppleExport = { likes: [], playlists: [] };
      const names = [];
      for (const file of files) {
        names.push(file.name);
        try {
          const text = await file.text();
          if (file.name.toLowerCase().endsWith('.json')) {
            const json = JSON.parse(text);
            const res = parseAppleExportJSON(json);
            parsedAppleExport.likes.push(...res.likes);
            parsedAppleExport.playlists.push(...res.playlists);
          } else {
            const res = parseAppleExportCSV(text);
            parsedAppleExport.likes.push(...res.likes);
            parsedAppleExport.playlists.push(...res.playlists);
          }
        } catch (err) {}
      }
      if (appleFileInfo) appleFileInfo.textContent = names.join(', ');

      const hasLikes = parsedAppleExport.likes.length > 0;
      const hasPlaylists = parsedAppleExport.playlists.length > 0;

      if (hasLikes && hasPlaylists) {
        if (appleChkContainer) appleChkContainer.classList.remove('hidden');
        if (appleChkLikes) { appleChkLikes.checked = true; appleChkLikes.disabled = false; }
        if (appleChkPlaylists) { appleChkPlaylists.checked = true; appleChkPlaylists.disabled = false; }
        if (appleFileSummary) {
          appleFileSummary.classList.remove('hidden');
          appleFileSummary.textContent = `Found ${parsedAppleExport.likes.length} liked songs and ${parsedAppleExport.playlists.length} playlists`;
        }
      } else {
        if (appleChkContainer) appleChkContainer.classList.add('hidden');
        if (appleFileSummary) {
          appleFileSummary.classList.remove('hidden');
          if (hasPlaylists) {
            const totalTracks = parsedAppleExport.playlists.reduce((acc, p) => acc + (p.tracks ? p.tracks.length : 0), 0);
            appleFileSummary.textContent = `Found ${parsedAppleExport.playlists.length} playlists (${totalTracks} tracks)`;
          } else if (hasLikes) {
            appleFileSummary.textContent = `Found ${parsedAppleExport.likes.length} liked tracks`;
          } else {
            appleFileSummary.textContent = 'No tracks found in selected files';
          }
        }
      }
    });
  }

  if (appleTargetTrigger && appleTargetDropdown) {
    appleTargetTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      appleTargetDropdown.classList.toggle('open');
    });
    document.addEventListener('click', () => {
      appleTargetDropdown.classList.remove('open');
    });
  }

  async function handleAppleImportAction() {
    if (btnConfirmAppleImport && btnConfirmAppleImport.dataset.action === 'done') {
      closeAppleImportModal();
      return;
    }

    if (currentAppleImportMode === 'file') {
      const hasLikes = parsedAppleExport.likes.length > 0;
      const hasPlaylists = parsedAppleExport.playlists.length > 0;
      let likesToImport = [];
      let playlistsToImport = [];

      if (hasLikes && hasPlaylists) {
        if (appleChkLikes && appleChkLikes.checked) likesToImport = parsedAppleExport.likes;
        if (appleChkPlaylists && appleChkPlaylists.checked) playlistsToImport = parsedAppleExport.playlists;
      } else if (hasPlaylists) {
        playlistsToImport = parsedAppleExport.playlists;
      } else if (hasLikes) {
        likesToImport = parsedAppleExport.likes;
      }

      const totalItemsCount = likesToImport.length + playlistsToImport.reduce((acc, p) => acc + (p.tracks ? p.tracks.length : 0), 0);
      if (totalItemsCount === 0) {
        if (appleStatus) {
          appleStatus.textContent = 'No tracks selected or found to import';
          appleStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          appleStatus.classList.remove('hidden');
        }
        return;
      }

      if (btnConfirmAppleImport) btnConfirmAppleImport.disabled = true;
      if (btnCancelAppleImport) btnCancelAppleImport.disabled = true;
      if (btnApplePickFiles) btnApplePickFiles.disabled = true;
      if (appleChkLikes) appleChkLikes.disabled = true;
      if (appleChkPlaylists) appleChkPlaylists.disabled = true;

      if (appleProgressWrap) appleProgressWrap.classList.remove('hidden');
      if (appleProgressLabel) appleProgressLabel.textContent = `0 / ${totalItemsCount}`;
      const wavy = appleWavyContainer ? createWavyProgress(appleWavyContainer) : { set() {} };
      wavy.set(0);

      const hasBusy = typeof beginBusy === 'function';
      if (hasBusy) beginBusy('import');

      let globalCompleted = 0;
      let totalFoundCount = 0;
      try {
        if (likesToImport.length > 0) {
          const foundLikes = await matchSpotifyTracks(likesToImport, (completed) => {
            const cur = globalCompleted + completed;
            wavy.set(Math.round((cur / totalItemsCount) * 100));
            if (appleProgressLabel) appleProgressLabel.textContent = `${cur} / ${totalItemsCount}`;
          });
          globalCompleted += likesToImport.length;
          totalFoundCount += foundLikes.length;
          const addedFav = mergeIntoFavorites(foundLikes) > 0;
          if (addedFav) {
            localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
            updateFavoritesBadge();
            updateFavoriteIcon();
            if (state.currentView === 'favorites') renderFavoritesView();
          }
        }

        if (playlistsToImport.length > 0) {
          // match every playlist before creating any (see the Spotify import)
          const matched = [];
          for (const pl of playlistsToImport) {
            const found = await matchSpotifyTracks(pl.tracks || [], (completed) => {
              const cur = globalCompleted + completed;
              wavy.set(Math.round((cur / totalItemsCount) * 100));
              if (appleProgressLabel) appleProgressLabel.textContent = `${cur} / ${totalItemsCount}`;
            });
            globalCompleted += (pl.tracks || []).length;
            totalFoundCount += found.length;
            matched.push([pl, found]);
          }
          matched.forEach(([pl, found]) => createPlaylist(pl.name, found, pl.cover || ''));
        }

        const notFound = totalItemsCount - totalFoundCount;
        if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
        const finishMsg = notFound > 0
          ? `Imported ${totalFoundCount} tracks (${notFound} skipped)`
          : `Imported ${totalFoundCount} tracks`;
        if (appleStatus) {
          appleStatus.textContent = finishMsg;
          appleStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
          appleStatus.classList.remove('hidden');
        }
        if (typeof showToast === 'function') showToast(finishMsg, 'success');

        if (btnConfirmAppleImport) {
          btnConfirmAppleImport.disabled = false;
          if (appleBtnIcon) appleBtnIcon.classList.add('hidden');
          if (appleBtnText) appleBtnText.textContent = 'Done';
          btnConfirmAppleImport.dataset.action = 'done';
        }
        if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
      } catch (err) {
        if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
        if (appleStatus) {
          appleStatus.textContent = importErrorText(err);
          appleStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
          appleStatus.classList.remove('hidden');
        }
        if (btnConfirmAppleImport) btnConfirmAppleImport.disabled = false;
        if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
      } finally {
        if (btnApplePickFiles) btnApplePickFiles.disabled = false;
        if (appleChkLikes) appleChkLikes.disabled = false;
        if (appleChkPlaylists) appleChkPlaylists.disabled = false;
        if (hasBusy && typeof endBusy === 'function') endBusy('import');
      }
      return;
    }

    const url = appleImportUrl ? appleImportUrl.value.trim() : '';
    if (!url) {
      const errInfo = classifyImportError('apple', 404, 'invalid apple music playlist url');
      showImportError(appleLinkError, errInfo);
      return;
    }

    clearImportError(appleLinkError);
    if (appleStatus) {
      appleStatus.classList.add('hidden');
      appleStatus.textContent = '';
    }
    if (appleImportUrl) appleImportUrl.disabled = true;
    if (appleImportTarget) appleImportTarget.disabled = true;
    if (appleTargetTrigger) appleTargetTrigger.disabled = true;
    if (btnConfirmAppleImport) btnConfirmAppleImport.disabled = true;
    if (btnCancelAppleImport) btnCancelAppleImport.disabled = true;

    if (appleProgressWrap) appleProgressWrap.classList.remove('hidden');
    if (appleProgressLabel) appleProgressLabel.textContent = '0 / 0';
    const wavy = appleWavyContainer ? createWavyProgress(appleWavyContainer) : { set() {} };
    wavy.set(0);

    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/apple-import?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
        const errInfo = classifyImportError('apple', res.status, data);
        showImportError(appleLinkError, errInfo);
        if (appleImportUrl) appleImportUrl.disabled = false;
        if (appleImportTarget) appleImportTarget.disabled = false;
        if (appleTargetTrigger) appleTargetTrigger.disabled = false;
        if (btnConfirmAppleImport) btnConfirmAppleImport.disabled = false;
        if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
        return;
      }

      const tracks = data.tracks;
      const total = tracks.length;
      if (appleProgressLabel) appleProgressLabel.textContent = `0 / ${total}`;

      const foundTracks = await matchSpotifyTracks(tracks, (completed, tot) => {
        wavy.set(Math.round((completed / tot) * 100));
        if (appleProgressLabel) appleProgressLabel.textContent = `${completed} / ${tot}`;
      });
      const notFound = total - foundTracks.length;

      const targetVal = appleImportTarget ? appleImportTarget.value : 'new';
      if (targetVal === 'new') {
        createPlaylist(data.name || 'Apple Music Playlist', foundTracks, data.cover || '');
      } else {
        const pl = state.playlists.find(p => p.id === targetVal);
        if (pl) {
          if (!pl.cover && data.cover) pl.cover = data.cover;
          const existingIds = new Set(pl.tracks.map(t => t.id));
          const newTracks = foundTracks.filter(t => !existingIds.has(t.id));
          pl.tracks.push(...newTracks.map(stampAddedAt));
          localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
          renderPlaylistsList();
        }
      }

      if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
      let finishMsg = notFound > 0
        ? `Imported ${foundTracks.length} tracks (${notFound} skipped)`
        : `Imported ${foundTracks.length} tracks`;
      if (data.hasMore) {
        finishMsg += `. Imported the first ${tracks.length} tracks. Use Export files to import everything.`;
      }
      if (appleStatus) {
        appleStatus.textContent = finishMsg;
        appleStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
        appleStatus.classList.remove('hidden');
      }
      if (typeof showToast === 'function') showToast(finishMsg, 'success');

      if (btnConfirmAppleImport) {
        btnConfirmAppleImport.disabled = false;
        if (appleBtnIcon) appleBtnIcon.classList.add('hidden');
        if (appleBtnText) appleBtnText.textContent = 'Done';
        btnConfirmAppleImport.dataset.action = 'done';
      }
      if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
    } catch (err) {
      if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
      const errInfo = classifyImportError('apple', err, err.message);
      showImportError(appleLinkError, errInfo);
      if (appleImportUrl) appleImportUrl.disabled = false;
      if (appleImportTarget) appleImportTarget.disabled = false;
      if (appleTargetTrigger) appleTargetTrigger.disabled = false;
      if (btnConfirmAppleImport) btnConfirmAppleImport.disabled = false;
      if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
    }
  }

  if (btnOpenAppleImport) btnOpenAppleImport.addEventListener('click', openAppleImportModal);
  if (btnCancelAppleImport) btnCancelAppleImport.addEventListener('click', closeAppleImportModal);
  if (btnConfirmAppleImport) btnConfirmAppleImport.addEventListener('click', handleAppleImportAction);
  if (appleImportUrl) {
    appleImportUrl.addEventListener('input', () => clearImportError(appleLinkError));
    appleImportUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAppleImportAction();
      }
    });
  }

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
  googleApi = () => {
    if (window.electronAPI && typeof window.electronAPI.googleImportLibrary === 'function' && !window.electronAPI.isMobile) {
      return window.electronAPI;
    }
    if (isMobileApp()) {
      return {
        googleAuthStatus: async () => {
          try {
            const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/ytm/accounts`);
            const data = await res.json();
            const me = window.EclipseProfiles && window.EclipseProfiles.current ? window.EclipseProfiles.current() : null;
            const active = data && data.success ? data.activeAccount : null;
            if (!active) return { loggedIn: false };
            if (me && me.ytAccountId && me.ytAccountId !== active.id) return { loggedIn: false };
            if (me && !me.ytAccountId && (window.EclipseProfiles.list() || []).some((p) => p.id !== me.id && p.ytAccountId === active.id)) return { loggedIn: false };
            return { loggedIn: true };
          } catch (_) {
            return { loggedIn: false };
          }
        },
        googleLogin: async () => {
          try {
            const loginRes = await window.EclipseNative.openGoogleLogin({ freshSession: true });
            if (!loginRes || !loginRes.success || !loginRes.cookie) {
              return { loggedIn: false, error: loginRes?.error || 'Login cancelled' };
            }
            const postRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/ytm/intercept-cookie`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ cookie: loginRes.cookie })
            });
            const data = await postRes.json();
            return { loggedIn: !!(data && data.success), error: data && !data.success ? data.error : undefined };
          } catch (err) {
            return { loggedIn: false, error: err?.message || String(err) };
          }
        },
        googleLogout: async () => {
          try {
            const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/ytm/accounts`);
            const data = await res.json();
            if (data && data.activeAccount && data.activeAccount.id) {
              await fetch(`http://127.0.0.1:${state.serverPort}/api/ytm/remove-account`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: data.activeAccount.id })
              });
            }
            const P = window.EclipseProfiles;
            if (P && P.current && P.current().ytAccountId) { P.update(P.id, { ytAccountId: '' }); window.dispatchEvent(new Event('eclipse:profiles')); }
          } catch (_) {}
          return { loggedIn: false };
        },
        googleImportLibrary: async (opts) => {
          try {
            const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/ytm/library`);
            const data = await res.json();
            if (!data || !data.success || !data.library) {
              return { success: false, error: data?.error || 'Failed to fetch library' };
            }
            const lib = data.library;
            // ytm-auth answers { success: false, error } inside library: that error used to be dropped,
            // which showed up as "0 playlists" with no reason
            if (lib.success === false) return { success: false, error: lib.error || 'Không lấy được thư viện YouTube', debug: lib.debug || [] };
            return {
              success: true,
              likes: opts.doLikes ? (lib.likes || []) : [],
              playlists: opts.doPlaylists ? (lib.playlists || []) : [],
              debug: lib.debug || [],
              albums: lib.albums || []
            };
          } catch (err) {
            return { success: false, error: err?.message || String(err) };
          }
        }
      };
    }
    return null;
  };
 // sessionStorage: survives the reload of a profile switch
  ytApiBase = () => `http://127.0.0.1:${state.serverPort}`;
  currentProfile = () => { const P = profilesApi(); try { return P ? P.current() : null; } catch (_) { return null; } };
  window.eclipseSyncYoutubePlaylists = syncYoutubePlaylists;

  // Settings / top bar "Add profile" on the phone: sign in to another YouTube account, then open a new profile
  // for it (or the profile that already has that account) and pull its playlists in there.
  let _addAccountBusy = false;
  window.EclipseYoutubeProfiles = {
    available: () => isMobileApp(),
    addAccountProfile: async () => {
      if (_addAccountBusy) return;
      const P = profilesApi();
      if (!P) return;
      _addAccountBusy = true;
      try {
        const before = currentProfile();
        const acc = await youtubeSignIn();
        if (!acc || !acc.id) {
          // signing in made nothing new: the open profile keeps its own account active
          if (before && before.ytAccountId) await ytSwitchAccount(before.ytAccountId).catch(() => {});
          return;
        }
        const owner = P.list().find((p) => p.ytAccountId === acc.id);
        let target = owner;
        if (!target && before && !before.ytAccountId && !(JSON.parse(localStorage.getItem('devsize_playlists') || '[]') || []).length) {
          target = before; // an empty profile with no account: use it
        }
        if (!target) target = P.create({ name: ytDisplayName(acc) || 'YouTube', ytAccountId: acc.id });
        else P.update(target.id, { ytAccountId: acc.id, name: ytDisplayName(acc) || target.name });
        window.dispatchEvent(new Event('eclipse:profiles'));
        if (target.id === P.id) {
          await syncYoutubePlaylists().catch((e) => showToast && showToast(e.message, 'error'));
          return;
        }
        try { sessionStorage.setItem(YT_AFTER_SWITCH, JSON.stringify({ profile: target.id, sync: true })); } catch (_) {}
        if (typeof window.EclipseProfileSwitch === 'function') window.EclipseProfileSwitch(target.id);
        else if (P.open(target.id)) location.reload();
      } catch (e) {
        if (typeof showToast === 'function') showToast(e?.message || String(e), 'error');
      } finally {
        _addAccountBusy = false;
      }
    },
  };
  setTimeout(() => { youtubeProfileBoot().catch((e) => console.warn(`YouTube profile boot: ${e && e.message}`)); }, 800);

  let _quickYtAuthBusy = false;
  window.eclipseQuickYoutubeLoginAndImport = async () => {
    if (_quickYtAuthBusy) return;
    const api = googleApi();
    if (!api) return;
    _quickYtAuthBusy = true;
    try {
      const status = await api.googleAuthStatus().catch(() => ({ loggedIn: false }));
      if (status && status.loggedIn) return;
      const acc = await youtubeSignIn();
      if (!acc) return;
      bindProfileToAccount(acc);
      await syncYoutubePlaylists();
    } catch (e) {
      if (typeof showToast === 'function') showToast(e?.message || String(e), 'error');
    } finally {
      _quickYtAuthBusy = false;
    }
  };

  if (linkModesContainer) linkModesContainer.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setLinkImportMode(b.dataset.mode)));

  if (btnGoogleLogin) {
    btnGoogleLogin.addEventListener('click', async () => {
      const api = googleApi();
      if (!api) return;
      if (googleLoginStatus) { googleLoginStatus.textContent = 'Logging in…'; googleLoginStatus.style.color = 'var(--md-sys-color-on-surface-variant)'; }
      try { googleConnected = !!(await api.googleLogin(googleProfile())).loggedIn; } catch (e) {}
      updateGoogleAuthUI();
      // Google often refuses sign-ins inside an app window ("This browser or app may not be secure", #10):
      // say so, and point to what still works without a login
      if (!googleConnected && googleLoginStatus) {
        googleLoginStatus.textContent = T('Not connected. If Google said this browser or app may not be secure, it blocks sign-ins inside apps: import your public playlists with their link instead.');
      }
    });
  }
  if (btnGoogleLogout) {
    btnGoogleLogout.addEventListener('click', async () => {
      const api = googleApi();
      try { if (api) await api.googleLogout(googleProfile()); } catch (e) {}
      googleConnected = false;
      updateGoogleAuthUI();
    });
  }

  // Yandex Music: the server reads the playlist (titles and artists), then each song is found on YouTube
  async function handleYandexLinkImport(url) {
    const progress = linkImportProgress();
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/yandex-import?url=${encodeURIComponent(url)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success || !Array.isArray(data.tracks) || !data.tracks.length) {
      if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
      showImportError(linkImportError, classifyImportError('link', res.status, data));
      setLinkImportBusy(false);
      return;
    }
    progress(0, data.tracks.length);
    let found;
    try {
      found = await matchSpotifyTracks(data.tracks, progress);
    } catch (err) {
      if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
      setLinkStatus(importErrorText(err, 'Import failed'), true);
      setLinkImportBusy(false);
      return;
    }
    const target = document.getElementById('link-import-target');
    const added = addImportedTracks(target ? target.value : 'new', data.name || 'Yandex Music playlist', found, data.cover || '');
    const missing = data.tracks.length - found.length;
    linkImportDone(missing > 0 ? `Imported ${added} tracks. ${missing} not found on YouTube.` : `Imported ${added} tracks.`);
  }

  async function handleLinkImportAction() {
    if (btnConfirmLinkImport && btnConfirmLinkImport.dataset.action === 'done') { closeLinkImportModal(); return; }
    if (currentLinkImportMode === 'login') { await handleGoogleLoginImport(); return; }
    clearImportError(linkImportError);
    const url = linkImportUrl ? linkImportUrl.value.trim() : '';
    if (window.EclipseShare && window.EclipseShare.payloadFrom(url)) { closeLinkImportModal(); importSharedPlaylist(url); return; }
    if (!url) {
      const errInfo = classifyImportError('link', 404, 'unsupported link');
      showImportError(linkImportError, errInfo);
      return;
    }

    setLinkStatus('');
    setLinkImportBusy(true);

    const hasBusy = typeof beginBusy === 'function';
    if (hasBusy) beginBusy('import');
    try {
      if (/^https?:\/\/(?:[\w-]+\.)*music\.yandex\./i.test(url) || (currentLinkImportPlatform === 'yandex' && /yandex\./i.test(url))) {
        await handleYandexLinkImport(url);
        return;
      }
      if (isFacebookLink(url) || currentLinkImportPlatform === 'facebook') {
        const fbRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/facebook-import?url=${encodeURIComponent(url)}`);
        const fbData = await fbRes.json().catch(() => ({}));
        if (!fbRes.ok || !fbData.success || !fbData.track) {
          showImportError(linkImportError, classifyImportError('link', fbRes.status, fbData));
          setLinkImportBusy(false);
          return;
        }
        const fbTrack = stampAddedAt({ ...fbData.track, id: 'fb_' + fbData.track.id, platform: 'facebook' });
        const target = document.getElementById('link-import-target');
        const targetId = target ? target.value : 'new';
        let pl = targetId !== 'new' ? state.playlists.find((p) => p.id === targetId) : null;
        if (!pl) {
          pl = { id: 'pl_' + Date.now(), name: Array.from(fbTrack.title).slice(0, 32).join(''), tracks: [] };
          state.playlists.unshift(pl);
        }
        // imported before: the new entry (with its fresh link) takes the old one's place
        const had = pl.tracks.findIndex((t) => isSameTrack(t, fbTrack));
        if (had >= 0) pl.tracks[had] = fbTrack; else pl.tracks.push(fbTrack);
        savePlaylists();
        closeLinkImportModal();
        playTrack(fbTrack, pl.tracks, pl.tracks.indexOf(fbTrack));
        return;
      }
      if (/tiktok\.com/i.test(url) || currentLinkImportPlatform === 'tiktok') {
        const ttRes = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`);
        const ttJson = await ttRes.json().catch(() => ({}));
        const d = ttJson && ttJson.data;
        const audioUrl = d && (d.music || (d.music_info && d.music_info.play));
        if (!d || !audioUrl) {
          showImportError(linkImportError, classifyImportError('link', 404, 'unsupported link'));
          setLinkImportBusy(false);
          return;
        }
        const ttTrack = {
          id: 'tt_' + (d.id || Date.now()),
          title: d.title || 'TikTok Audio',
          artist: (d.author && d.author.nickname) || 'TikTok',
          duration: Number(d.duration) || 0,
          platform: 'tiktok',
          streamUrl: audioUrl
        };
        const target = document.getElementById('link-import-target');
        const targetId = target ? target.value : 'new';
        let pl = targetId !== 'new' ? state.playlists.find((p) => p.id === targetId) : null;
        if (!pl) {
          pl = { id: 'pl_' + Date.now(), name: (d.title || 'TikTok').slice(0, 32), tracks: [] };
          state.playlists.unshift(pl);
        }
        pl.tracks.push(ttTrack);
        savePlaylists();
        if (typeof renderPlaylistsList === 'function') renderPlaylistsList();
        closeLinkImportModal();
        if (typeof playTrack === 'function') playTrack(ttTrack, pl.tracks);
        return;
      }
      // an import doesn't take the search bar off "All"
      if (!state.searchAll) {
        if (url.includes('soundcloud.com')) setPlatform('soundcloud', false);
        else if (url.includes('music.youtube.com')) setPlatform('ytmusic', false);
        else if (url.includes('youtube.com') || url.includes('youtu.be')) setPlatform('youtube', false);
      }

      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/playlist-import?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        const errInfo = classifyImportError('link', res.status, data);
        showImportError(linkImportError, errInfo);
        setLinkImportBusy(false);
        return;
      }
      const target = document.getElementById('link-import-target');
      const targetId = target ? target.value : 'new';
      const added = addImportedTracks(targetId, data.name, data.tracks, data.cover || '');
      showToast(`Imported ${added} tracks`, 'success');
      closeLinkImportModal();
    } catch (err) {
      if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
      const errInfo = classifyImportError('link', err, err.message);
      showImportError(linkImportError, errInfo);
      setLinkImportBusy(false);
    } finally {
      if (hasBusy && typeof endBusy === 'function') {
        endBusy('import');
      }
    }
  }

  const linkImportBtns = document.querySelectorAll('.btn-open-link-import, #btn-open-link-import');
  linkImportBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      // the round buttons in "Create playlist" open the importer in its place
      if (el.createPlaylistModal && el.createPlaylistModal.contains(btn)) closeModal(el.createPlaylistModal);
      if (!state.searchAll && btn.dataset.platform && btn.dataset.platform !== 'yandex' && btn.dataset.platform !== 'tiktok' && btn.dataset.platform !== 'facebook') setPlatform(btn.dataset.platform, false);
      openLinkImportModal(btn.dataset.platform || '');
    });
  });
  // "Create playlist" → import from Spotify / Apple Music: the same dialogs as in Settings → Integrations
  [['btn-cpm-spotify', 'btn-open-spotify-import'], ['btn-cpm-apple', 'btn-open-apple-import']].forEach(([from, to]) => {
    const b = document.getElementById(from);
    if (b) b.addEventListener('click', () => {
      if (el.createPlaylistModal) closeModal(el.createPlaylistModal);
      const target = document.getElementById(to);
      if (target) target.click();
    });
  });
  if (btnCancelLinkImport) btnCancelLinkImport.addEventListener('click', closeLinkImportModal);
  if (btnConfirmLinkImport) btnConfirmLinkImport.addEventListener('click', handleLinkImportAction);
  if (linkImportUrl) {
    linkImportUrl.addEventListener('input', () => clearImportError(linkImportError));
    linkImportUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLinkImportAction();
      }
    });
  }
  selectedFormat = localStorage.getItem('eclipse_download_format') || 'mp3';
  let selectedQuality = '0';

  document.querySelectorAll('.format-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      setDownloadFormat(chip.dataset.format);
    });
  });

  setDownloadFormat(selectedFormat);

  document.querySelectorAll('.quality-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.quality-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedQuality = chip.dataset.quality;
    });
  });

  if (el.btnCloseDownloadModal) {
    el.btnCloseDownloadModal.addEventListener('click', () => {
      if (!cancelCurrentDownload()) {
        if (el.downloadModal) closeModal(el.downloadModal);
      }
    });
  }

  if (el.btnCancelDownload) {
    el.btnCancelDownload.addEventListener('click', () => {
      if (!cancelCurrentDownload()) {
        if (el.downloadModal) closeModal(el.downloadModal);
      }
    });
  }

  if (el.btnPlaybarTrim) {
    el.btnPlaybarTrim.addEventListener('click', () => {
      if (state.currentTrack) {
        openTrimModalForTrack(state.currentTrack);
      } else {
        showToast(Tm('No track currently playing'), 'info');
      }
    });
  }

  if (el.btnPlaybarMore) {
    el.btnPlaybarMore.addEventListener('click', () => {
      if (state.currentTrack) {
        openDownloadModal(state.currentTrack);
      } else {
        showToast(Tm('No track currently playing'), 'info');
      }
    });
  }

  if (el.btnConfirmDownload) {
    el.btnConfirmDownload.addEventListener('click', async () => {
      if (downloadBatch) {
        const batch = downloadBatch;
        el.btnConfirmDownload.disabled = true;
        let lastDir = null;
        // Cancel/X used to only hide the dialog while every song kept downloading
        const batchAbort = new AbortController();
        downloadAbort = batchAbort;
        const total = batch.tracks.length;
        // songs already in the Downloads folder aren't downloaded again (#29)
        const present = await downloadedInFolder(batch.tracks).catch(() => null);
        const tracks = present ? batch.tracks.filter((_, i) => !present[i]) : batch.tracks;
        const skipped = total - tracks.length;
        const setProgress = (p) => {
          if (el.downloadBtnText) el.downloadBtnText.textContent = Tf('Downloading {0}/{1}', Math.min(tracks.length, p.done + p.failed + 1), tracks.length) + (p.failed ? ` · ${Tf('{0} failed', p.failed)}` : '');
          if (typeof batch.onProgress === 'function') batch.onProgress(p.done + p.failed, tracks.length);
        };
        setProgress({ done: 0, failed: 0 });
        const downloadOne = async (t, { fresh }) => {
          // an album's songs are found on YouTube first (the file keeps the album's title and artist)
          let src = t;
          if (typeof batch.resolve === 'function') {
            const found = await batch.resolve(t).catch(() => null);
            if (found && found.url) src = { ...t, url: found.url, id: found.id || t.id };
          }
          const downloadUrl = `http://127.0.0.1:${state.serverPort}/api/download?url=${encodeURIComponent(src.url || '')}&id=${encodeURIComponent(src.id || '')}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&format=${selectedFormat}&quality=${selectedQuality}${fresh ? '&fresh=1' : ''}`;
          const res = await fetch(downloadUrl, { signal: batchAbort.signal });
          const text = await res.text();
          let data;
          try { data = JSON.parse(text); } catch (e) { throw Object.assign(new Error(text || 'server error'), { status: res.status }); }
          if (!data.success) throw Object.assign(new Error(data.error || 'Failed to download'), { status: res.status });
          if (data.directory) lastDir = data.directory;
          noteDownloaded(t);
        };
        const result = tracks.length ? await window.EclipseDownloadBatch.runDownloadBatch(tracks, downloadOne, {
          concurrency: 2, signal: batchAbort.signal, onProgress: setProgress,
        }) : { done: [], failed: [], aborted: batchAbort.signal.aborted };
        for (const f of result.failed) console.error('Download failed:', f.item.title || f.item.url || '', f.error && f.error.message);
        const done = result.done.length;
        const failedTracks = result.failed.map((f) => f.item);
        el.btnConfirmDownload.disabled = false;
        if (downloadAbort === batchAbort) downloadAbort = null;
        if (typeof batch.onDone === 'function') batch.onDone(done + skipped, total);
        // on phones the server answers with the app's internal path (/data/Downloads); name the real folder
        if (isPhoneApp && lastDir) {
          try { lastDir = (await window.electronAPI.getDownloadDir()).dir || lastDir; } catch (e) {}
        }
        if (batchAbort.signal.aborted) {
          // cancelCurrentDownload already closed the dialog; another one may be open by now
          if (done) showToast(lastDir ? Tm('Stopped. {0} of {1} songs were downloaded to {2}', done, tracks.length, lastDir) : Tm('Stopped. {0} of {1} songs were downloaded', done, tracks.length), 'info');
          return;
        }
        const summary = [Tf('{0} downloaded', done)];
        if (skipped) summary.push(Tf('{0} already downloaded', skipped));
        if (failedTracks.length) summary.push(Tf('{0} failed', failedTracks.length));
        if (failedTracks.length) {
          // the dialog stays open with the summary; its button now retries just the failed songs
          downloadBatch = { ...batch, tracks: failedTracks, retry: true };
          if (el.downloadPreviewArtist) el.downloadPreviewArtist.textContent = summary.join(' · ');
          updateDownloadBtnLabel();
          showToast(Tm('Downloaded {0}/{1} ({2} failed)', done + skipped, total, failedTracks.length), 'error');
          return;
        }
        downloadBatch = null;
        if (el.downloadModal) closeModal(el.downloadModal);
        showToast(lastDir ? Tm('Downloaded {0} tracks to {1}', done, lastDir) + (skipped ? ` (${summary.slice(1).join(', ')})` : '') : summary.join(' · '), 'success');
        return;
      }
      if (!trackToDownload) return;
      const t = trackToDownload;

      const trimStartEl = document.getElementById('trim-start');
      const trimEndEl = document.getElementById('trim-end');
      const rawStart = trimStartEl ? trimStartEl.value.trim() : '';
      const rawEnd = trimEndEl ? trimEndEl.value.trim() : '';

      const parsedStart = parseTimeInputToSeconds(rawStart);
      const startSec = (parsedStart !== null && parsedStart >= 0) ? parsedStart : 0;
      const endSec = rawEnd ? parseTimeInputToSeconds(rawEnd) : null;

      if (endSec !== null && endSec <= startSec) {
        showToast(Tm('Trim end must be after start'), 'error');
        return;
      }

      if (el.btnConfirmDownload) {
        el.btnConfirmDownload.disabled = true;
        el.btnConfirmDownload.style.display = 'none';
      }
      const spinnerEl = el.downloadSpinner || document.getElementById('download-spinner');
      if (spinnerEl) {
        spinnerEl.innerHTML = `
          <div class="m3-spinner-container" style="width: 32px; height: 32px; padding: 4px; background: transparent;">
            <svg class="m3-circular-progress" viewBox="0 0 48 48" style="width: 24px; height: 24px;">
              <circle class="m3-spinner-track" cx="24" cy="24" r="18" fill="none" stroke-width="4"></circle>
              <circle class="m3-spinner-head" cx="24" cy="24" r="18" fill="none" stroke-width="4" stroke="var(--md-sys-color-primary)"></circle>
            </svg>
          </div>
        `;
      }

      showToast(Tm('Downloading: {0}', `${t.title || T('Track')} (.${selectedFormat})`), 'info');
      downloadAbort = new AbortController();

      try {
        // Phones have no audio rendering pipeline or ffmpeg: the server saves the song file as it is
        // (the decode-and-encode path below always ended in "Download failed" there)
        if (isPhoneApp) {
          if (t.platform === 'local') throw new Error('This song is already on your phone');
          const r = await fetch(`http://127.0.0.1:${state.serverPort}/api/download?url=${encodeURIComponent(t.url || '')}&id=${encodeURIComponent(t.id || '')}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&format=${selectedFormat}&quality=${selectedQuality}`, { signal: downloadAbort.signal });
          const d = await r.json();
          if (!d.success) throw new Error(d.error || 'Download failed');
          noteDownloaded(t);
          showToast(Tm('Download complete: saved as {0}', d.filename), 'info');
          if (el.downloadModal) closeModal(el.downloadModal);
          return;
        }
        let audioSourceUrl = null;
        const isCurrent = isSameTrack(t, state.currentTrack);
        if (isCurrent && el.nativeAudio && el.nativeAudio.src && !el.nativeAudio.src.startsWith('blob:')) {
          audioSourceUrl = el.nativeAudio.src;
        }

        if (!audioSourceUrl && t.platform === 'local' && t.id) {
          audioSourceUrl = `http://127.0.0.1:${state.serverPort}/api/library-file?id=${encodeURIComponent(t.id)}`;
        }

        if (!audioSourceUrl && t.id) {
          try {
            const checkRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/check-cache?id=${encodeURIComponent(t.id)}`, { signal: downloadAbort.signal });
            const checkData = await checkRes.json();
            if (checkData && checkData.cached) {
              audioSourceUrl = `http://127.0.0.1:${state.serverPort}/api/local-track?id=${encodeURIComponent(t.id)}`;
            }
          } catch (_) {}
        }

        if (!audioSourceUrl) {
          const streamInfoUrl = `http://127.0.0.1:${state.serverPort}/api/stream-info?url=${encodeURIComponent(t.url || '')}&id=${encodeURIComponent(t.id || '')}&platform=${t.platform || 'youtube'}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&duration=${encodeURIComponent(t.duration || 0)}`;
          const streamRes = await fetch(streamInfoUrl, { signal: downloadAbort.signal });
          const streamData = await streamRes.json();
          if (!streamData || !streamData.success || (!streamData.streamUrl && !streamData.proxyUrl)) {
            throw new Error((streamData && streamData.error) || 'Failed to locate track audio stream');
          }
          audioSourceUrl = streamData.isLocal ? streamData.streamUrl : (streamData.proxyUrl || streamData.streamUrl);
        }

        let fetchUrl = audioSourceUrl;
        const isLoopback = fetchUrl.startsWith('http://127.0.0.1') || fetchUrl.startsWith('http://localhost');
        if (!isLoopback) {
          fetchUrl = `http://127.0.0.1:${state.serverPort}/api/audio-proxy?url=${encodeURIComponent(audioSourceUrl)}`;
        }

        const resFile = await fetch(fetchUrl, { signal: downloadAbort.signal });
        if (!resFile.ok) throw new Error(`Failed to load audio (${resFile.status})`);
        const arrayBuffer = await resFile.arrayBuffer();

        if (downloadAbort?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        const decodeCtx = audioEngine.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const decodedBuffer = await new Promise((resolve, reject) => {
          decodeCtx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
        });

        if (downloadAbort?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        let bufferToProcess = decodedBuffer;
        if (startSec > 0 || (endSec !== null && endSec < decodedBuffer.duration)) {
          bufferToProcess = trimAudioBuffer(decodeCtx, decodedBuffer, startSec, endSec);
        }

        const applyEffects = Boolean(document.getElementById('download-apply-effects')?.checked);
        let finalBuffer = bufferToProcess;
        if (applyEffects) {
          const currentSettings = {
            ...state.audioSettings,
            volume: 1.0,
            eq: { ...(state.audioSettings.eq || {}) },
            eqBands: Array.isArray(state.audioSettings.eqBands) ? [...state.audioSettings.eqBands] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
          };
          finalBuffer = await audioEngine.renderOffline(bufferToProcess, currentSettings);
        }

        if (downloadAbort?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        const wavBlob = audioBufferToWav(finalBuffer);

        if (downloadAbort?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        const encodeUrl = `http://127.0.0.1:${state.serverPort}/api/encode?title=${encodeURIComponent(t.title || 'untitled')}&artist=${encodeURIComponent(t.artist || 'unknown artist')}&format=${selectedFormat}&quality=${selectedQuality}`;
        const resEncode = await fetch(encodeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: wavBlob,
          signal: downloadAbort.signal
        });
        const textEncode = await resEncode.text();
        let dataEncode;
        try {
          dataEncode = JSON.parse(textEncode);
        } catch (e) {
          throw new Error(textEncode || 'Server error');
        }
        if (!dataEncode.success) throw new Error(dataEncode.error || 'Failed to encode');

        showToast(Tm('Download complete: saved to {0}', `${dataEncode.directory ? dataEncode.directory + '/' : ''}${dataEncode.filename}`), 'info');
        if (el.downloadModal) closeModal(el.downloadModal);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Download error:', err);
        showToast(Tm('Download failed: {0}', err.message), 'error');
      } finally {
        downloadAbort = null;
        const curSpinner = el.downloadSpinner || document.getElementById('download-spinner');
        if (curSpinner) curSpinner.innerHTML = '';
        if (el.btnConfirmDownload) {
          el.btnConfirmDownload.style.display = '';
          el.btnConfirmDownload.disabled = false;
        }
        updateDownloadBtnLabel();
      }
    });
  }

  const btnDownloadPlaylist = document.getElementById('btn-download-playlist');
  if (btnDownloadPlaylist) {
    btnDownloadPlaylist.addEventListener('click', () => {
      const pl = (state.playlists || []).find(p => p.id === state.currentPlaylistId);
      openDownloadAllModal(pl);
    });
  }
  // downloaded songs play straight from the device: no waiting for them to load
  const btnDownloadFavorites = document.getElementById('btn-download-favorites');
  if (btnDownloadFavorites) {
    btnDownloadFavorites.addEventListener('click', () => {
      openDownloadAllModal({ name: 'Favorites', tracks: sortTracksFor('favorites', state.favorites || []) }, 'Download favorites');
    });
  }
  const btnMultiDownload = document.getElementById('multi-select-download');
  if (btnMultiDownload) {
    btnMultiDownload.addEventListener('click', () => {
      const tracks = [...multiSel.tracks.values()];
      if (!tracks.length) return;
      openDownloadAllModal({ name: multiSel.context === 'favorites' ? 'Favorites' : ((state.playlists || []).find(p => p.id === state.currentPlaylistId) || {}).name || 'Songs', tracks },
        `Download ${tracks.length} song${tracks.length === 1 ? '' : 's'}`);
    });
  }

  updateFavoritesBadge();
  fetch(`http://127.0.0.1:${state.serverPort}/api/library`).then(r => r.json()).then(data => {
    state.localTracks = data;
    updateLocalBadge();
  }).catch(() => {});
  renderPlaylistsList();
  renderPresets();
  syncSettingsSlidersToState();
  applyVisualEffects();
  homeMode = localStorage.getItem('eclipse_home_pane') === 'recent' ? 'recent' : 'wave';

  window.addEventListener('resize', () => {
    ['my-wave-focused-title', 'my-wave-focused-artist', 'jump-focused-title', 'jump-focused-artist'].forEach(id => {
      const el = document.getElementById(id);
      if (el) updateTextFade(el);
    });
  });

  const btnPlayMyWave = document.getElementById('btn-play-my-wave');
  if (btnPlayMyWave) {
    btnPlayMyWave.addEventListener('click', async () => {
      if (!myWaveCurrentTracks || myWaveCurrentTracks.length === 0) {
        const profile = await computeTasteProfile();
        if (profile.trackCount < 5) {
          showToast(Tm('Save at least 5 tracks to tune My Wave'));
          return;
        }
        await loadHomePage();
      }
      if (myWaveCurrentTracks && myWaveCurrentTracks.length > 0) {
        state.myWaveActive = true;
        const startIdx = (currentWaveFocusedIndex >= 0 && currentWaveFocusedIndex < myWaveCurrentTracks.length) ? currentWaveFocusedIndex : 0;
        playTrack(myWaveCurrentTracks[startIdx], [...myWaveCurrentTracks], startIdx);
        showToast(Tm('Playing My Wave'));
      }
    });
  }

  if (el.btnRefreshVibe) {
    el.btnRefreshVibe.addEventListener('click', async () => {
      const btn = el.btnRefreshVibe;
      if (btn.classList.contains('loading')) return;

      const wrapper = document.querySelector('#section-my-wave .my-wave-carousel-wrapper');
      btn.classList.add('loading');
      if (wrapper) wrapper.classList.add('loading');

      let spinner = wrapper ? wrapper.querySelector('.my-wave-carousel-spinner') : null;
      if (!spinner && wrapper) {
        spinner = document.createElement('div');
        spinner.className = 'my-wave-carousel-spinner';
        spinner.innerHTML = `
          <div class="m3-spinner-container">
            <svg class="m3-circular-progress" viewBox="0 0 48 48">
              <circle class="m3-spinner-track" cx="24" cy="24" r="18" fill="none" stroke-width="4"></circle>
              <circle class="m3-spinner-head" cx="24" cy="24" r="18" fill="none" stroke-width="4"></circle>
            </svg>
          </div>
        `;
        wrapper.appendChild(spinner);
      }
      if (spinner) spinner.style.display = 'flex';

      try {
        const ok = await loadHomePage(true);
        if (!ok) {
          showToast(Tm('Could not refresh'), 'error');
        }
      } catch (err) {
        showToast(Tm('Could not refresh'), 'error');
      } finally {
        btn.classList.remove('loading');
        if (wrapper) wrapper.classList.remove('loading');
        if (spinner) spinner.style.display = 'none';
      }
    });
  }

  let isWheelModeLocked = false;
  let isCarouselWheelLocked = false;

  const viewDiscoverEl = document.getElementById('view-discover');
  if (viewDiscoverEl) {
    viewDiscoverEl.addEventListener('wheel', (e) => {
      if (!isDiscoverActive() || isFormInputFocused()) return;
      if (el.searchResultsContainer && !el.searchResultsContainer.classList.contains('hidden')) return;
      if (e.target.closest('#search-results-container')) return;
      // the home page scrolls (recommendations below the card): only sideways scrolling, or scrolling
      // over the card row itself, flips cards
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (!sideways && !e.target.closest('.my-wave-carousel-wrapper')) return;
      const delta = sideways ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 8) return;
      if (isCarouselWheelLocked) return;
      e.preventDefault();
      isCarouselWheelLocked = true;
      setTimeout(() => { isCarouselWheelLocked = false; }, 85);
      stepCarouselFocus(delta > 0 ? 1 : -1);
    }, { passive: false });

    let touchStartY = 0;
    let touchStartX = 0;
    viewDiscoverEl.addEventListener('touchstart', (e) => {
      if (!isDiscoverActive()) return;
      if (el.searchResultsContainer && !el.searchResultsContainer.classList.contains('hidden')) return;
      if (e.touches.length > 0) {
        touchStartY = e.touches[0].clientY;
        touchStartX = e.touches[0].clientX;
      }
    }, { passive: true });

    viewDiscoverEl.addEventListener('touchend', (e) => {
      if (!isDiscoverActive()) return;
      if (el.searchResultsContainer && !el.searchResultsContainer.classList.contains('hidden')) return;
      if (e.changedTouches.length > 0) {
        const touchEndY = e.changedTouches[0].clientY;
        const touchEndX = e.changedTouches[0].clientX;
        const diffY = touchStartY - touchEndY;
        const diffX = touchStartX - touchEndX;
        // vertical swipes scroll the page; sideways swipes flip cards
        if (Math.abs(diffX) > 40 && Math.abs(diffX) > Math.abs(diffY)) {
          stepCarouselFocus(diffX > 0 ? 1 : -1);
        }
      }
    }, { passive: true });
  }

  window.addEventListener('keydown', (e) => {
    if (!isDiscoverActive() || isFormInputFocused()) return;
    if (el.searchResultsContainer && !el.searchResultsContainer.classList.contains('hidden')) return;
    // Up/Down scroll the (now scrolling) Home page; nothing behind an open dialog or Encore moves
    if (document.querySelector('.encore, .modal-backdrop.visible:not(.hidden)')) return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepCarouselFocus(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepCarouselFocus(1);
    }
  });
  spThumb = (t) => (t && (getTrackThumbUrl(t) || t.thumbnail || t.cover)) || '';

  // ---- Daily Mixes: a few of the artists you play most each, with songs like theirs (library-pages.js) ----
  readDailyMixes = () => {
    const v = safeJson(DAILY_MIXES_KEY, null);
    return v && v.day === Lib.localDay() && Array.isArray(v.mixes) ? v : null;
  };
  const btnRegenMixes = document.getElementById('btn-regen-mixes');
  if (btnRegenMixes) {
    btnRegenMixes.addEventListener('click', (e) => {
      e.stopPropagation();
      if (mixesBusy) return;
      try { localStorage.removeItem(DAILY_MIXES_KEY); } catch (err) {}
      generateDailyMixes(true);
    });
  }
  btnShowArtists = document.getElementById('btn-show-artists');
  if (btnShowArtists) {
    btnShowArtists.addEventListener('click', () => {
      localStorage.setItem('eclipse_show_artists', localStorage.getItem('eclipse_show_artists') === '1' ? '0' : '1');
      applyShowArtists();
    });
  }
  applyShowArtists();
  document.querySelectorAll('#home-layout-toggle .theme-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      try { localStorage.setItem('eclipse_home_layout', btn.dataset.layout === 'spotify' ? 'spotify' : 'eclipse'); } catch (e) {}
      applyHomeLayout();
    });
  });
  // the home toggles of Settings > Advanced also switch rows of this layout on and off
  document.querySelectorAll('.effect-switch-btn[data-adv="fav_artists"], .effect-switch-btn[data-adv="my_wave"], .effect-switch-btn[data-adv="jump_back"]').forEach((btn) => {
    btn.addEventListener('click', () => setTimeout(() => { renderFollowedArtists(); renderSpotifyHome(); }, 0));
  });
  spHomeReady = true;
  applyHomeLayout();

  const vibeGridEl = document.getElementById('home-vibe-grid');
  if (vibeGridEl) {
    vibeGridEl.addEventListener('scroll', () => {
      const curTracks = (homeMode === 'recent') ? jumpBackCurrentTracks : myWaveCurrentTracks;
      updateCoverflowCards(vibeGridEl, document.getElementById('my-wave-focused-title'), document.getElementById('my-wave-focused-artist'), document.getElementById('my-wave-ambient-light'), curTracks);
    }, { passive: true });
  }

  const quickRowEl = document.getElementById('home-quick-play-row');
  if (quickRowEl) {
    quickRowEl.addEventListener('scroll', () => {
      updateCoverflowCards(quickRowEl, document.getElementById('jump-focused-title'), document.getElementById('jump-focused-artist'), document.getElementById('jump-ambient-light'), jumpBackCurrentTracks);
    }, { passive: true });
  }

  cacheModal = document.getElementById('cache-modal');
  cacheModalCard = document.querySelector('.cache-modal-card');
  btnCancelCache = document.getElementById('btn-cancel-cache');
  btnConfirmClearCache = document.getElementById('btn-confirm-clear-cache');
  const cacheAudioSize = document.getElementById('cache-audio-size');
  const cacheWebSize = document.getElementById('cache-web-size');

  cacheBars = {
    audio: { canvas: document.getElementById('cache-audio-bar'), current: 0, from: 0, to: 0, t0: 0, dur: 0 },
    web: { canvas: document.getElementById('cache-web-bar'), current: 0, from: 0, to: 0, t0: 0, dur: 0 }
  };
  let cacheBusy = false;

  const cacheWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('#btn-open-clear-cache');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (!cacheModal || cacheBusy) return;

    cacheColors = readCacheColors();
    cacheSpeed = 0.06;
    cacheTargetSpeed = 0.06;
    Object.keys(cacheBars).forEach((key) => {
      const bar = cacheBars[key];
      bar.current = 0;
      bar.from = 0;
      bar.to = 0;
      bar.dur = 0;
    });
    if (cacheAudioSize) { cacheAudioSize.textContent = 'calculating...'; cacheAudioSize.dataset.val = '0'; }
    if (cacheWebSize) { cacheWebSize.textContent = 'calculating...'; cacheWebSize.dataset.val = '0'; }

    cacheModal.classList.remove('hidden');
    requestAnimationFrame(() => cacheModal.classList.add('visible'));
    if (!cacheRafId) cacheRafId = requestAnimationFrame(cacheFrame);

    let sizes = { audio: 0, web: 0 };
    try {
      if (window.electronAPI && window.electronAPI.getCacheSize) {
        sizes = await window.electronAPI.getCacheSize();
      }
    } catch (err) {
      console.warn('getCacheSize failed', err);
    }
    if (cacheAudioSize) { cacheAudioSize.textContent = formatBytes(sizes.audio); cacheAudioSize.dataset.val = String(sizes.audio); }
    if (cacheWebSize) { cacheWebSize.textContent = formatBytes(sizes.web); cacheWebSize.dataset.val = String(sizes.web); }
    setCacheBarTarget(cacheBars.audio, sizes.audio, 900);
    setCacheBarTarget(cacheBars.web, sizes.web, 900);
  });

  if (btnCancelCache) {
    btnCancelCache.addEventListener('click', () => {
      if (cacheBusy) return;
      closeCacheModal();
    });
  }

  if (btnConfirmClearCache) {
    btnConfirmClearCache.addEventListener('click', async () => {
      if (cacheBusy) return;
      cacheBusy = true;
      btnConfirmClearCache.disabled = true;
      if (btnCancelCache) btnCancelCache.disabled = true;

      cacheModalCard.classList.add('cleaning');
      cacheTargetSpeed = 0.2;

      const startAudio = parseInt(cacheAudioSize.dataset.val || '0', 10);
      const startWeb = parseInt(cacheWebSize.dataset.val || '0', 10);
      animateValue(cacheAudioSize, startAudio, 0, 1500);
      animateValue(cacheWebSize, startWeb, 0, 1500);
      setCacheBarTarget(cacheBars.audio, 0, 1500);
      setCacheBarTarget(cacheBars.web, 0, 1500);

      const startedAt = Date.now();
      try {
        await window.electronAPI.clearCache();
      } catch (err) {
        console.warn('clearCache failed', err);
      }
      await cacheWait(Math.max(0, 1500 - (Date.now() - startedAt)));

      cacheModalCard.classList.add('finishing');
      cacheTargetSpeed = 0;
      await cacheWait(350);

      cacheModalCard.classList.remove('cleaning', 'finishing');
      cacheModalCard.classList.add('done');
      cacheAudioSize.dataset.val = '0';
      cacheWebSize.dataset.val = '0';
      await cacheWait(1200);

      cacheBusy = false;
      closeCacheModal();
    });
  }

  const btnChangeMusicFolder = document.getElementById('btn-change-music-folder');
  if (btnChangeMusicFolder) {
    btnChangeMusicFolder.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.pickDataDir) return;
      if (btnChangeMusicFolder.disabled) return;
      let info = null;
      try { info = await window.electronAPI.getDataDir(); } catch (e) {}
      const dir = await window.electronAPI.pickDataDir();
      if (!dir) return;
      if (info && info.dir && dir === info.dir) {
        showToast(Tm('This is already the music folder'));
        return;
      }
      const move = window.confirm(
        T('Move your existing music to the new folder?') + '\n\n' +
        T('OK: move all downloaded and imported files, then restart Eclipse.') + '\n' +
        T('Cancel: switch to the new folder without moving (files stay in the old one).')
      );
      btnChangeMusicFolder.disabled = true;
      const originalLabel = btnChangeMusicFolder.textContent;
      btnChangeMusicFolder.textContent = move ? 'Moving...' : 'Switching...';
      showToast(move ? Tm('Moving your music, this may take a while...') : Tm('Switching music folder...'));
      let res = null;
      try {
        res = await window.electronAPI.setDataDir(dir, move);
      } catch (e) {
        res = { ok: false, error: e.message };
      }
      if (!res || !res.ok) {
        showToast((res && res.error) || Tm('Could not change the music folder'), 'error');
        btnChangeMusicFolder.disabled = false;
        btnChangeMusicFolder.textContent = originalLabel;
        return;
      }
      btnChangeMusicFolder.textContent = 'Restarting...';
      showToast(Tm('Restarting Eclipse...'));
      setTimeout(() => { if (window.electronAPI.restartApp) window.electronAPI.restartApp(); }, 400);
    });
  }

  const btnChangeDownloadFolder = document.getElementById('btn-change-download-folder');
  if (btnChangeDownloadFolder) {
    btnChangeDownloadFolder.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.pickDownloadDir) return;
      if (btnChangeDownloadFolder.disabled) return;
      let info = null;
      try { info = await window.electronAPI.getDownloadDir(); } catch (e) {}
      const dir = await window.electronAPI.pickDownloadDir();
      if (!dir) return;
      if (info && info.dir && dir === info.dir) {
        showToast(Tm('This is already the download folder'));
        return;
      }
      btnChangeDownloadFolder.disabled = true;
      let res = null;
      try {
        res = await window.electronAPI.setDownloadDir(dir);
      } catch (e) {
        res = { ok: false, error: e.message };
      }
      btnChangeDownloadFolder.disabled = false;
      if (!res || !res.ok) {
        showToast((res && res.error) || Tm('Could not change the download folder'), 'error');
        return;
      }
      updateDownloadFolderUI();
      updateDownloadCaptionPath();
      showToast(Tm('Downloads will be saved to {0}', res.dir));
    });
  }

  const btnResetDownloadFolder = document.getElementById('btn-reset-download-folder');
  if (btnResetDownloadFolder) {
    btnResetDownloadFolder.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.resetDownloadDir) return;
      if (btnResetDownloadFolder.disabled) return;
      btnResetDownloadFolder.disabled = true;
      let res = null;
      try {
        res = await window.electronAPI.resetDownloadDir();
      } catch (e) {
        res = { ok: false, error: e.message };
      }
      btnResetDownloadFolder.disabled = false;
      if (!res || !res.ok) {
        showToast((res && res.error) || Tm('Could not reset the download folder'), 'error');
        return;
      }
      updateDownloadFolderUI();
      showToast(Tm('Download folder reset to default'));
    });
  }

  const btnDeleteOfflineTrack = document.getElementById('btn-delete-offline-track');
  if (btnDeleteOfflineTrack) {
    btnDeleteOfflineTrack.addEventListener('click', async () => {
      if (!trackToDownload || !trackToDownload.id) return;
      try {
        await fetch(`http://127.0.0.1:${state.serverPort}/api/offline-delete?id=${encodeURIComponent(trackToDownload.id)}`, { method: 'POST' });
        showToast(Tm('Track removed from offline cache'));
        updateOfflineStorageUI();
        if (el.downloadModal) closeModal(el.downloadModal);
      } catch (e) {
        showToast(Tm('Failed to delete offline track'));
      }
    });
  }

  const btnClearOffline = document.getElementById('btn-clear-offline');
  const clearOfflineModal = document.getElementById('clear-offline-modal');
  const btnCancelClearOffline = document.getElementById('btn-cancel-clear-offline');
  const btnConfirmClearOffline = document.getElementById('btn-confirm-clear-offline');

  if (btnClearOffline && clearOfflineModal) {
    btnClearOffline.addEventListener('click', () => {
      openModal(clearOfflineModal);
    });
  }
  if (btnCancelClearOffline && clearOfflineModal) {
    btnCancelClearOffline.addEventListener('click', () => {
      closeModal(clearOfflineModal);
    });
  }
  if (btnConfirmClearOffline && clearOfflineModal) {
    btnConfirmClearOffline.addEventListener('click', async () => {
      try {
        await fetch(`http://127.0.0.1:${state.serverPort}/api/clear-offline-library`, { method: 'POST' });
        showToast(Tm('Offline library cleared'));
        updateOfflineStorageUI();
      } catch (e) {
        showToast(Tm('Failed to clear offline library'));
      }
      closeModal(clearOfflineModal);
    });
  }

  const btnInstallTools = document.getElementById('btn-install-tools');
  if (btnInstallTools) {
    btnInstallTools.addEventListener('click', () => {
      startToolsInstall();
    });
  }

  const toolsModal = document.getElementById('tools-install-modal');
  const btnConfirmInstallTools = document.getElementById('btn-confirm-install-tools');
  const btnDismissToolsModal = document.getElementById('btn-dismiss-tools-modal');
  const btnCloseToolsModal = document.getElementById('btn-close-tools-modal');
  const btnRetryTools = document.getElementById('btn-retry-tools');

  if (btnConfirmInstallTools) {
    btnConfirmInstallTools.addEventListener('click', () => {
      startToolsInstall();
    });
  }

  if (btnRetryTools) {
    btnRetryTools.addEventListener('click', () => {
      startToolsInstall();
    });
  }

  if (btnDismissToolsModal && toolsModal) {
    btnDismissToolsModal.addEventListener('click', () => {
      sessionStorage.setItem('eclipse_tools_prompt_dismissed', '1');
      closeModal(toolsModal);
    });
  }

  if (btnCloseToolsModal && toolsModal) {
    btnCloseToolsModal.addEventListener('click', () => {
      sessionStorage.setItem('eclipse_tools_prompt_dismissed', '1');
      closeModal(toolsModal);
    });
  }



  const btnOpenShortcuts = document.getElementById('btn-open-shortcuts');
  const shortcutsModal = document.getElementById('shortcuts-modal');
  const btnCloseShortcutsModal = document.getElementById('btn-close-shortcuts-modal');
  if (btnOpenShortcuts && shortcutsModal) btnOpenShortcuts.addEventListener('click', () => openModal(shortcutsModal));
  if (btnCloseShortcutsModal && shortcutsModal) btnCloseShortcutsModal.addEventListener('click', () => closeModal(shortcutsModal));

  const btnCopyDiagnostics = document.getElementById('btn-copy-diagnostics');
  if (btnCopyDiagnostics) {
    btnCopyDiagnostics.addEventListener('click', async () => {
      const api = window.electronAPI || {};
      let text = '';
      try {
        if (typeof api.getDiagnostics === 'function') text = await api.getDiagnostics();
        else {
          // phones: no main process to ask, so the app's own details and its error log
          const b = window.ECLIPSE_BUILD || window.ECLIPSE_BUILD || {}; text = [`Eclipse ${b.version ? `v${b.version}` : ''} (${(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || 'web'})`,
            navigator.userAgent, `Language ${navigator.language}`, '--- log ---', window.EclipseLog ? window.EclipseLog.text() : 'no log'].join('\n');
        }
      } catch (e) { text = `Diagnostics failed: ${e && e.message}`; }
      if (await copyText(text)) showToast(Tm('Diagnostics copied. Paste it into your report'), 'info');
      else showToast(Tm("Couldn't copy the diagnostics"), 'error');
    });
  }

  const btnOpenLogs = document.getElementById('btn-open-logs');
  if (btnOpenLogs) {
    btnOpenLogs.addEventListener('click', async () => {
      const api = window.electronAPI || {};
      if (typeof api.openLogsFolder === 'function') api.openLogsFolder();
      // phones have no folder to open: share the log instead
      else if (typeof api.shareText === 'function') {
        const res = await api.shareText('Eclipse error log', window.EclipseLog ? window.EclipseLog.text() : 'no log');
        if (res === 'copied') showToast(Tm('Log copied to clipboard'), 'info');
      }
    });
  }
  window.openTrackArtModal = openTrackArtModal;

  const trackArtModal = document.getElementById('track-art-modal');
  const btnCloseTrackArtModal = document.getElementById('btn-close-track-art-modal');
  const btnChooseTrackCover = document.getElementById('btn-choose-track-cover');
  const btnResetTrackCover = document.getElementById('btn-reset-track-cover');
  const btnChooseTrackBanner = document.getElementById('btn-choose-track-banner');
  const btnResetTrackBanner = document.getElementById('btn-reset-track-banner');
  const btnRightPanelArt = document.getElementById('btn-right-panel-art');

  if (btnRightPanelArt) {
    btnRightPanelArt.addEventListener('click', () => {
      if (state.currentTrack) {
        openTrackArtModal(state.currentTrack, btnRightPanelArt);
      }
    });
  }

  if (btnCloseTrackArtModal) {
    btnCloseTrackArtModal.addEventListener('click', closeTrackArtModal);
  }

  if (trackArtModal) {
    trackArtModal.addEventListener('click', (e) => {
      if (e.target === trackArtModal) closeTrackArtModal();
    });
  }

  const isImageFile = (u) => /\.(png|jpe?g|webp|gif)($|\?)/i.test(u);
  const isMediaFile = (u) => /\.(png|jpe?g|webp|gif|mp4|webm)($|\?)/i.test(u);

  if (btnChooseTrackCover) {
    btnChooseTrackCover.addEventListener('click', async () => {
      if (!trackArtCurrentTrack) return;
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          if (!isImageFile(url)) {
            showToast(Tm('Cover must be an image (PNG, JPG, WebP, GIF)'));
            return;
          }
          setTrackArt(trackArtCurrentTrack, { cover: url });
          onTrackArtUpdated(trackArtCurrentTrack);
          renderTrackArtModal();
        }
      }
    });
  }

  if (btnResetTrackCover) {
    btnResetTrackCover.addEventListener('click', () => {
      if (!trackArtCurrentTrack) return;
      setTrackArt(trackArtCurrentTrack, { cover: undefined });
      onTrackArtUpdated(trackArtCurrentTrack);
      renderTrackArtModal();
    });
  }

  // Cover picker (#18): the song's own covers in several sizes, the first YouTube results for artist + title,
  // and Apple Music (iTunes) album covers through the app's existing album search. Picking one saves it as the
  // song's custom cover; Reset goes back to the default.
  coverPickerGrid = document.getElementById('track-art-picker-grid');
  coverPickerStatus = document.getElementById('track-art-picker-status');
  btnFindTrackCover = document.getElementById('btn-find-track-cover');

  if (btnFindTrackCover && coverPickerGrid) {
    btnFindTrackCover.addEventListener('click', async () => {
      const track = trackArtCurrentTrack;
      if (!track) return;
      const run = ++coverPickerRun;
      btnFindTrackCover.disabled = true;
      if (coverPickerStatus) I18N.text(coverPickerStatus, 'Looking for covers…');
      const list = await coverCandidatesFor(track);
      if (run !== coverPickerRun) return;
      btnFindTrackCover.disabled = false;
      const current = getTrackThumbUrl(track);
      coverPickerGrid.innerHTML = '';
      list.forEach(({ url, source }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'track-art-choice' + (url === current ? ' selected' : '');
        b.title = source;
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        // a size YouTube doesn't have comes back as an error (or a 120px grey frame): leave it out
        img.onerror = () => b.remove();
        img.onload = () => { if (img.naturalWidth <= 120 && /ytimg\.com\/vi\/[^/]+\/(maxres|sd)default/.test(url)) b.remove(); };
        img.src = url;
        const tag = document.createElement('span');
        tag.className = 'track-art-choice-src';
        tag.textContent = source;
        b.append(img, tag);
        b.addEventListener('click', () => {
          setTrackArt(track, { cover: url });
          onTrackArtUpdated(track);
          renderTrackArtModal();
          coverPickerGrid.querySelectorAll('.track-art-choice').forEach((x) => x.classList.toggle('selected', x === b));
        });
        coverPickerGrid.appendChild(b);
      });
      coverPickerGrid.hidden = !list.length;
      if (coverPickerStatus) I18N.text(coverPickerStatus, list.length ? 'Tap a cover to use it for this song' : 'No covers found');
    });
  }

  if (btnChooseTrackBanner) {
    btnChooseTrackBanner.addEventListener('click', async () => {
      if (!trackArtCurrentTrack) return;
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          if (!isMediaFile(url)) {
            showToast(Tm('Banner must be image or video (PNG, JPG, WebP, GIF, MP4, WebM)'));
            return;
          }
          setTrackArt(trackArtCurrentTrack, { banner: url });
          onTrackArtUpdated(trackArtCurrentTrack);
          renderTrackArtModal();
        }
      }
    });
  }

  if (btnResetTrackBanner) {
    btnResetTrackBanner.addEventListener('click', () => {
      if (!trackArtCurrentTrack) return;
      setTrackArt(trackArtCurrentTrack, { banner: undefined });
      onTrackArtUpdated(trackArtCurrentTrack);
      renderTrackArtModal();
    });
  }

  // Search results: All / Songs / Artists / Albums (from Eclipse 43.1). Only shows or hides the sections, so the
  // choice stays for the next search.
  (function initSearchFilterChips() {
    const box = el.searchResultsContainer;
    const chips = document.getElementById('search-filter-chips');
    if (!box || !chips) return;
    chips.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip-btn[data-filter]');
      if (!chip) return;
      box.dataset.filter = chip.dataset.filter;
      chips.querySelectorAll('.chip-btn').forEach((c) => {
        const on = c === chip;
        c.classList.toggle('active', on);
        c.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    });
  })();

  // The mouse's back button goes back like the page's own Back button (from Eclipse 43.1; computers)
  (function initMouseBack() {
    if (isPhoneApp) return;
    const back = (e) => {
      if (e.button !== 3) return;
      e.preventDefault();
      if (e.type !== 'mouseup') return;
      if (document.querySelector('.modal-backdrop:not(.hidden)')) return;
      const btn = ['btn-back-artist', 'btn-back-album', 'btn-back-playlists', 'btn-settings-back']
        .map((id) => document.getElementById(id)).find((b) => b && b.offsetParent !== null && b.closest('.content-view.active'));
      if (btn) { btn.click(); return; }
      if (state.previousView && state.previousView !== state.currentView && state.currentView !== 'discover') switchView(state.previousView);
    };
    window.addEventListener('mousedown', back, true);
    window.addEventListener('mouseup', back, true);
  })();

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
  if (typeof m3cInit === 'function') m3cInit();
  requestAnimationFrame(() => requestAnimationFrame(() => updateNavIndicator(false)));

  if (localStorage.getItem('eclipse_perf_mode') === null && window.electronAPI && window.electronAPI.getGpuCompositing) {
    window.electronAPI.getGpuCompositing().then((status) => {
      if (status && !status.startsWith('enabled')) {
        localStorage.setItem('eclipse_perf_mode', '1');
        applyPerfMode(true);
        if (btnPerfMode) btnPerfMode.classList.add('active');
        showToast(Tm('Performance mode enabled: no GPU acceleration detected. You can turn it off in Settings'));
      }
    }).catch(() => {});
  }

  wireSleepTimer();
  wireLoopPanel();
  dropSmartPlaylistRules();
  wireLibraryHub();
  wireAutoMix();

  window.addEventListener('beforeunload', saveQueueState);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveQueueState();
  });

  if (el.commandPaletteInput) {
    el.commandPaletteInput.addEventListener('input', () => renderCommandPalette(el.commandPaletteInput.value));
    el.commandPaletteInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setPaletteIndex((state.paletteIndex || 0) + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setPaletteIndex((state.paletteIndex || 0) - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runPaletteRow(state.paletteIndex || 0);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(el.commandPalette);
      }
    });
  }

  if (el.commandPalette) {
    el.commandPalette.addEventListener('mousedown', (e) => {
      if (e.target === el.commandPalette) closeModal(el.commandPalette);
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyK') {
      e.preventDefault();
      if (el.commandPalette && el.commandPalette.classList.contains('visible')) closeModal(el.commandPalette);
      else openCommandPalette();
    }
  }, true);

  if (el.btnDedupePlaylist) el.btnDedupePlaylist.addEventListener('click', removePlaylistDuplicates);

  // ======================= Eclipse 43: player & look =======================
  // Everything below is from Eclipse 43, fitted to Eclipse. Variables are `var` because code above (lyrics, the
  // player events) can call these functions before this part of the file has run.

  // ---- hide the titlebar (desktop): it slides down when the pointer touches the top edge ----
  (function setupHideTitlebar() {
    const btn = document.getElementById('btn-hide-titlebar');
    const titlebar = document.getElementById('titlebar');
    if (!titlebar) return;
    const zone = document.createElement('div');
    zone.id = 'titlebar-reveal-zone';
    document.body.appendChild(zone);
    let hideTimer = null;
    const peek = (on) => {
      clearTimeout(hideTimer);
      if (on) document.body.classList.add('titlebar-peek');
      else hideTimer = setTimeout(() => document.body.classList.remove('titlebar-peek'), 350);
    };
    zone.addEventListener('mouseenter', () => peek(true));
    zone.addEventListener('mouseleave', () => peek(false));
    titlebar.addEventListener('mouseenter', () => peek(true));
    titlebar.addEventListener('mouseleave', () => peek(false));
    const apply = (on) => {
      document.body.classList.toggle('hide-titlebar', on && !isPhoneApp);
      if (!on) document.body.classList.remove('titlebar-peek');
      if (btn) btn.classList.toggle('active', on);
    };
    apply(localStorage.getItem('eclipse_hide_titlebar') === '1');
    if (btn) btn.addEventListener('click', () => {
      const next = !btn.classList.contains('active');
      localStorage.setItem('eclipse_hide_titlebar', next ? '1' : '0');
      apply(next);
    });
  })();

  // ---- "Apply intensity to background" (generateM3Palette reads it) ----
  (function setupIntensityBg() {
    const btn = document.getElementById('btn-intensity-bg');
    if (!btn) return;
    btn.classList.toggle('active', getAdv('intensity_bg', false));
    btn.addEventListener('click', () => {
      const next = !btn.classList.contains('active');
      btn.classList.toggle('active', next);
      setAdv('intensity_bg', next);
      updateThemeFromState();
    });
  })();

  // ---- icon packs: other shapes for the rail and the player controls ----
  var REPEAT_ONE_MARK = '<polyline class="repeat-one-mark" points="10.5 10.5 12.5 9 12.5 15" stroke-linecap="round" stroke-linejoin="round"></polyline>';
  ICON_PACKS = {
    sf: {
      '#nav-discover svg': '<circle cx="12" cy="12" r="9.5"></circle><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" fill="currentColor"></polygon>',
      '#nav-favorites svg': '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"></path>',
      '#nav-albums svg': '<circle cx="12" cy="12" r="9.5"></circle><circle cx="12" cy="12" r="3.2"></circle><circle cx="12" cy="12" r="1" fill="currentColor"></circle>',
      '#nav-local svg': '<path d="M2.5 7A2.5 2.5 0 0 1 5 4.5h4.2c.8 0 1.5.4 1.9 1l1.2 1.8c.4.6 1.1 1 1.9 1H19A2.5 2.5 0 0 1 21.5 11v6.5a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1-2.5-2.5V7z"></path>',
      '#nav-history svg': '<circle cx="12" cy="12" r="9.5"></circle><polyline points="12 6.5 12 12 15.5 14"></polyline>',
      '#nav-queue svg': '<path d="M4 6.5h16M4 12h16M4 17.5h16" stroke-linecap="round"></path>',
      '#nav-settings svg': '<circle cx="12" cy="12" r="3.2"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
      '#btn-shuffle svg': '<path d="M16 4h4v4M4 20l16-16M16 20h4v-4M4 4l5 5m6 6l5 5"></path>',
      '#btn-prev svg': '<polygon points="19 20 9 12 19 4 19 20"></polygon><line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" stroke-width="2.5"></line>',
      '#btn-next svg': '<polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.5"></line>',
      '#btn-repeat svg': '<path d="M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v2M7 22l-4-4 4-4M3 18h14a4 4 0 0 0 4-4v-2"></path>' + REPEAT_ONE_MARK,
      '#btn-toggle-lyrics-panel svg': '<path d="M9 18V5l12-2v13M9 9l12-2"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
      '#btn-open-settings svg': '<line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line>',
      '#volume-icon': '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"></path>'
    },
    lucide: {
      '#nav-discover svg': '<circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>',
      '#nav-favorites svg': '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path>',
      '#nav-albums svg': '<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="4"></circle><circle cx="12" cy="12" r="1"></circle>',
      '#nav-local svg': '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>',
      '#nav-history svg': '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
      '#nav-queue svg': '<line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="14" y2="17"></line>',
      '#nav-settings svg': '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle>',
      '#btn-shuffle svg': '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.6-8.6c.8-1.1 2-1.7 3.3-1.7H22"></path><path d="m18 2 4 4-4 4"></path><path d="M2 6h1.4c1.3 0 2.5.6 3.3 1.7l1.7 2.2"></path><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"></path><path d="m18 14 4 4-4 4"></path>',
      '#btn-prev svg': '<polygon points="19 20 9 12 19 4 19 20"></polygon><line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" stroke-width="2"></line>',
      '#btn-next svg': '<polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2"></line>',
      '#btn-repeat svg': '<path d="m17 2 4 4-4 4"></path><path d="M3 11v-1a4 4 0 0 1 4-4h14"></path><path d="m7 22-4-4 4-4"></path><path d="M21 13v1a4 4 0 0 1-4 4H3"></path>' + REPEAT_ONE_MARK,
      '#btn-toggle-lyrics-panel svg': '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
      '#btn-open-settings svg': '<line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="2" y1="14" x2="6" y2="14"></line><line x1="10" y1="8" x2="14" y2="8"></line><line x1="18" y1="16" x2="22" y2="16"></line>',
      '#volume-icon': '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>'
    },
    solar: {
      '#nav-discover svg': '<circle cx="12" cy="12" r="9.5"></circle><polygon points="16 8 13.8 13.8 8 16 10.2 10.2 16 8"></polygon>',
      '#nav-favorites svg': '<path d="M12.62 20.89c-.38.14-.86.14-1.24 0C8.48 19.82 2 15.69 2 8.69A5.69 5.69 0 0 1 7.69 3c1.64 0 3.12.7 4.31 1.83A6.05 6.05 0 0 1 16.31 3 5.69 5.69 0 0 1 22 8.69c0 7-6.48 11.13-9.38 12.2z"></path>',
      '#nav-albums svg': '<circle cx="12" cy="12" r="9.5"></circle><circle cx="12" cy="12" r="3"></circle>',
      '#nav-local svg': '<path d="M2 11c0-2.83 0-4.24.88-5.12C3.76 5 5.17 5 8 5h.5c.78 0 1.43 0 1.98.24.54.23.97.66 1.52 1.48L13 8h3c2.83 0 4.24 0 5.12.88C22 9.76 22 11.17 22 14v2c0 2.83 0 4.24-.88 5.12C20.24 22 18.83 22 16 22H8c-2.83 0-4.24 0-5.12-.88C2 20.24 2 18.83 2 16v-5z"></path>',
      '#nav-history svg': '<circle cx="12" cy="12" r="9.5"></circle><polyline points="12 7 12 12 15 13.5"></polyline>',
      '#nav-queue svg': '<path d="M4 7h16M4 12h16M4 17h11"></path>',
      '#nav-settings svg': '<circle cx="12" cy="12" r="3.5"></circle><path d="M12 2v2m0 16v2m10-10h-2M4 12H2m15.07-7.07-1.41 1.41M8.34 17.66l-1.41 1.41m12.14 0-1.41-1.41M8.34 6.34 6.93 4.93"></path>',
      '#btn-shuffle svg': '<polyline points="16 3 21 3 21 8"></polyline><line x1="4" y1="20" x2="21" y2="3"></line><polyline points="21 16 21 21 16 21"></polyline><line x1="15" y1="15" x2="21" y2="21"></line><line x1="4" y1="4" x2="9" y2="9"></line>',
      '#btn-prev svg': '<polygon points="19 20 9 12 19 4 19 20"></polygon><line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" stroke-width="2.5"></line>',
      '#btn-next svg': '<polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.5"></line>',
      '#btn-repeat svg': '<path d="M17 1l4 4-4 4H7a4 4 0 0 0-4 4v1M7 23l-4-4 4-4h10a4 4 0 0 0 4-4v-1"></path>' + REPEAT_ONE_MARK,
      '#btn-toggle-lyrics-panel svg': '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
      '#btn-open-settings svg': '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"></path>',
      '#volume-icon': '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>'
    }
  };
  applyIconPack(localStorage.getItem('eclipse_icon_pack') || 'material');
  wireSettingDropdown('icon-pack', 'eclipse_icon_pack', 'material', applyIconPack);

  // ---- the icon on the Home button: the classic glyph, Eclipse's app icon or one of its styles, or your own ----
  var HOME_ICONS = [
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
  ];
  homeIconSrc = (val) => {
    if (!val || val === 'classic') return '';
    if (/^(file:|https?:|data:|capacitor:|blob:)/.test(val)) return val;
    const item = HOME_ICONS.find((i) => i.id === val);
    if (!item) return '';
    return item.src || `assets/app-icons/${item.id}.svg`;
  };
  (function setupHomeIconPicker() {
    const grid = document.getElementById('app-icon-picker-grid');
    if (grid) {
      const compass = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill="currentColor"></polygon></svg>';
      grid.innerHTML = HOME_ICONS.map((i) => `<button type="button" class="app-icon-option" data-icon="${i.id}" title="${escapeHtml(i.label)}"><div class="app-icon-option-box">${i.id === 'classic' ? compass : `<img src="${homeIconSrc(i.id)}" alt="" draggable="false" loading="lazy">`}</div><span class="app-icon-option-label">${escapeHtml(i.label)}</span></button>`).join('');
      grid.querySelectorAll('.app-icon-option').forEach((b) => b.addEventListener('click', () => setHomeAppIcon(b.dataset.icon)));
    }
    const btnCustom = document.getElementById('btn-pick-custom-home-icon');
    if (btnCustom) {
      if (!window.electronAPI || !window.electronAPI.pickMedia) btnCustom.classList.add('hidden');
      else btnCustom.addEventListener('click', async () => {
        const url = await window.electronAPI.pickMedia();
        if (!url) return;
        if (/\.(mp4|webm)($|\?)/i.test(url)) { showToast('Pick an image for the icon', 'info'); return; }
        setHomeAppIcon(url);
      });
    }
    applyHomeAppIcon(localStorage.getItem('eclipse_app_icon') || 'eclipse');
  })();

  // ---- playbar visualizer: compact (right of the bar) or wide behind the bar; bars or one liquid wave ----
  (function setupBarVisualizer() {
    const group = document.getElementById('bar-viz-pos-group');
    const applyPos = (pos) => {
      document.body.classList.toggle('bar-viz-behind', pos === 'behind' && !isPhoneApp);
      if (group) group.querySelectorAll('.theme-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.barVizPos === pos));
      resizeCanvases();
      if (state.isPlaying) startVisualizers();
    };
    applyPos(localStorage.getItem('eclipse_bar_viz_pos') || 'behind');
    if (group) group.querySelectorAll('.theme-mode-btn').forEach((b) => b.addEventListener('click', () => {
      localStorage.setItem('eclipse_bar_viz_pos', b.dataset.barVizPos);
      applyPos(b.dataset.barVizPos);
    }));

    const slider = document.getElementById('slider-bar-viz-opacity');
    const val = document.getElementById('val-bar-viz-opacity');
    const applyOpacity = (v) => {
      const n = Math.max(5, Math.min(85, parseInt(v, 10) || 22));
      document.documentElement.style.setProperty('--bar-viz-opacity', String(n / 100));
      if (val) val.textContent = `${n}%`;
      if (slider && String(slider.value) !== String(n)) slider.value = n;
    };
    applyOpacity(localStorage.getItem('eclipse_bar_viz_opacity') || '22');
    if (slider) slider.addEventListener('input', (e) => { localStorage.setItem('eclipse_bar_viz_opacity', e.target.value); applyOpacity(e.target.value); });

    const btns = [document.getElementById('btn-viz-connected'), document.getElementById('btn-tvk-viz-connected')].filter(Boolean);
    const sync = () => btns.forEach((b) => b.classList.toggle('active', vizConnected));
    btns.forEach((b) => b.addEventListener('click', () => {
      vizConnected = !vizConnected;
      localStorage.setItem('eclipse_viz_connected', vizConnected ? '1' : '0');
      sync();
    }));
    sync();
  })();
  (function setupTvkSeek() {
    const slider = document.getElementById('tvk-seek-slider');
    if (!slider) return;
    const durNow = () => {
      const a = el.nativeAudio;
      return a && Number.isFinite(a.duration) && a.duration > 0 ? a.duration : ((state.currentTrack && Number(state.currentTrack.duration)) || 0);
    };
    slider.addEventListener('pointerdown', () => { tvkSeekDragging = true; });
    slider.addEventListener('input', () => {
      tvkSeekDragging = true;
      const t = (Number(slider.value) / 1000) * durNow();
      const curEl = document.getElementById('tvk-time-current');
      if (curEl) curEl.textContent = formatDuration(t);
    });
    slider.addEventListener('change', () => {
      const dur = durNow();
      const t = (Number(slider.value) / 1000) * dur;
      if (el.nativeAudio && dur > 0 && Number.isFinite(t)) {
        el.nativeAudio.currentTime = t;
        updateMediaPositionState();
      }
      tvkSeekDragging = false;
    });
    slider.addEventListener('pointerup', () => { setTimeout(() => { tvkSeekDragging = false; }, 0); });
    // the slider must not start a lyrics drag or hide the controls
    slider.addEventListener('mousemove', (e) => e.stopPropagation());
  })();
  document.addEventListener('visibilitychange', syncTvkAmbientPlayback);

  (function setupTvkTopHover() {
    const zone = document.getElementById('tvk-top-hover-zone');
    const panel = document.getElementById('tvk-panel');
    const btnSettings = document.getElementById('btn-tvk-settings');
    if (!zone || !panel || isPhoneApp) return;
    let closeTimer = null;
    const open = () => {
      clearTimeout(closeTimer);
      if (panel.classList.contains('open')) return;
      panel.classList.add('open');
      panel.dataset.hoverOpened = '1';
      if (btnSettings) btnSettings.classList.add('open');
      if (el.tvKaraoke) el.tvKaraoke.classList.remove('tv-idle');
      clearTimeout(tvIdleTimer);
    };
    const scheduleClose = () => {
      clearTimeout(closeTimer);
      if (panel.dataset.hoverOpened !== '1') return;
      closeTimer = setTimeout(() => {
        const font = document.getElementById('tvk-font-dropdown');
        if (font && font.classList.contains('open')) return;
        panel.classList.remove('open');
        delete panel.dataset.hoverOpened;
        if (btnSettings) btnSettings.classList.remove('open');
        resetTvIdleTimer();
      }, 320);
    };
    zone.addEventListener('mouseenter', open);
    zone.addEventListener('mouseleave', scheduleClose);
    panel.addEventListener('mouseenter', () => clearTimeout(closeTimer));
    panel.addEventListener('mouseleave', scheduleClose);
    // opened by the gear: stays until closed the usual way
    if (btnSettings) btnSettings.addEventListener('click', () => { delete panel.dataset.hoverOpened; });
  })();
  (function setupMiniLyrics() {
    const btn = document.getElementById('btn-mini-lyrics');
    const wanted = () => localStorage.getItem('eclipse_mini_lyrics') === '1';
    const sync = () => {
      const on = document.body.classList.contains('mini') && wanted();
      document.body.classList.toggle('mini-lyrics-on', on);
      if (btn) btn.classList.toggle('active', on);
      if (on) renderMiniLyrics();
    };
    // the mini window is a body class set on resize (checkCompactLayout); follow it
    new MutationObserver(() => {
      const on = document.body.classList.contains('mini') && wanted();
      if (on !== document.body.classList.contains('mini-lyrics-on')) sync();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sync();
    if (btn) btn.addEventListener('click', async () => {
      const next = !wanted();
      localStorage.setItem('eclipse_mini_lyrics', next ? '1' : '0');
      if (window.electronAPI && window.electronAPI.setMiniLyrics) {
        try { await window.electronAPI.setMiniLyrics(next); } catch (e) {}
      }
      sync();
    });
  })();
  window.addEventListener('eclipse:queue', () => {
    renderSongRadioLabel();
    if (activeSongRadio()) extendSongRadio();
  });
  (function setupSongRadio() {
    const toggle = document.getElementById('toggle-song-radio');
    const apply = () => {
      const on = songRadioEnabled();
      document.body.classList.toggle('no-song-radio', !on);
      if (toggle) toggle.classList.toggle('active', on);
    };
    if (toggle) {
      toggle.addEventListener('click', () => {
        try { localStorage.setItem('eclipse_song_radio', songRadioEnabled() ? '0' : '1'); } catch (e) {}
        apply();
      });
    }
    apply();
    const btn = document.getElementById('btn-playbar-radio');
    if (btn) {
      btn.addEventListener('click', () => {
        if (!state.currentTrack) { showToast(Tm('No track currently playing'), 'info'); return; }
        startSongRadio([state.currentTrack]);
      });
    }
  })();

  // ---- share the playing song: a one-song Eclipse link, the same kind playlists use ----
  (function setupPlaybarShare() {
    const btn = document.getElementById('btn-playbar-share');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const t = state.currentTrack;
      if (!t) { showToast('Nothing is playing', 'info'); return; }
      if (t.platform === 'local') { showToast("Songs from your own files can't be shared", 'info'); return; }
      sharePlaylist({ name: [t.title, t.artist].filter(Boolean).join(' · ') || 'A song', tracks: [t] });
    });
  })();
  syncColorMixFallback();

  (function initLyricsOffsetControls() {
    if (!el.lyricsContainer || document.getElementById('lyrics-offset-group')) return;
    const grp = document.createElement('span');
    grp.id = 'lyrics-offset-group';
    grp.className = 'lyrics-offset-group';
    grp.style.display = 'none';
    grp.innerHTML =
      '<button type="button" class="lyrics-action-btn lyrics-offset-btn" id="btn-lyrics-offset-minus" aria-label="Lyrics earlier">-0.5s</button>' +
      '<button type="button" class="lyrics-action-btn lyrics-offset-val" id="btn-lyrics-offset-reset" aria-label="Reset lyrics offset">0.0s</button>' +
      '<button type="button" class="lyrics-action-btn lyrics-offset-btn" id="btn-lyrics-offset-plus" aria-label="Lyrics later">+0.5s</button>';
    el.lyricsContainer.insertAdjacentElement('beforebegin', grp);
    const step = (delta) => {
      if (!state.currentTrack) return;
      const next = getLyricsOffset(state.currentTrack) + delta;
      setLyricsOffset(state.currentTrack, next);
      applyLyricsOffset();
    };
    document.getElementById('btn-lyrics-offset-minus')?.addEventListener('click', () => step(-0.5));
    document.getElementById('btn-lyrics-offset-plus')?.addEventListener('click', () => step(0.5));
    document.getElementById('btn-lyrics-offset-reset')?.addEventListener('click', () => {
      if (!state.currentTrack) return;
      setLyricsOffset(state.currentTrack, 0);
      applyLyricsOffset();
    });
  })();
  reloadLyrics = () => { if (state.currentTrack) loadSyncedLyrics(state.currentTrack.title, state.currentTrack.artist, state.loadToken); };
  releaseStuckCustomSource();
  // a new style counts from the next song on
  wireSettingDropdown('shuffle-style', 'eclipse_shuffle_style', 'smart', () => { shuffleBag.planned = null; });
  wireSettingDropdown('lyrics-source', 'eclipse_lyrics_source', 'lrclib', reloadLyrics);
  wireSettingDropdown('word-source', 'eclipse_word_source', 'auto', reloadLyrics);

  const LYRICS_SOURCES = ['lrclib', 'synclrc', 'zingmp3', 'nhaccuatui', 'genius', 'netease', 'kugou'];
  const LYRICS_SOURCE_NAMES = { custom: 'Custom', lrclib: 'LRCLIB', synclrc: 'SyncLRC', zingmp3: 'Zing MP3', nhaccuatui: 'NhacCuaTui', genius: 'Genius', musixmatch: 'Musixmatch', netease: 'NetEase', kugou: 'KuGou' };

  const btnCycleSource = el.btnCycleLyricsSource || document.getElementById('btn-cycle-lyrics-source');
  if (btnCycleSource) {
    btnCycleSource.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = lyricsSourcePref();
      const idx = LYRICS_SOURCES.indexOf(cur);
      const next = LYRICS_SOURCES[(idx + 1) % LYRICS_SOURCES.length];
      // remembered for this song (next time it opens with this source); the default for other songs stays in Settings
      if (state.currentTrack && (typeof window !== 'undefined' && window.EclipseSongMemory)) (typeof window !== 'undefined' && window.EclipseSongMemory).rememberSource(state.currentTrack, next);
      else localStorage.setItem('eclipse_lyrics_source', next);
      const pill = el.lyricsProviderPill || document.getElementById('lyrics-provider-pill');
      if (pill) pill.textContent = LYRICS_SOURCE_NAMES[next] || next.toUpperCase();
      // the Settings menu keeps showing the default for other songs
      if (!(state.currentTrack && (typeof window !== 'undefined' && window.EclipseSongMemory))) {
        const sourceLabel = document.getElementById('lyrics-source-label');
        if (sourceLabel) sourceLabel.textContent = LYRICS_SOURCE_NAMES[next] || next;
        const sourceMenu = document.getElementById('lyrics-source-menu');
        if (sourceMenu) {
          sourceMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.toggle('selected', o.dataset.value === next));
        }
      }
      wordsSessionCache.clear();
      const engName = LYRICS_SOURCE_NAMES[next] || next;
      showToast('Nguồn lời cho bài này: ' + engName, 'info');
      if (state.currentTrack) {
        loadSyncedLyrics(state.currentTrack.title, state.currentTrack.artist, state.loadToken, { engineName: engName });
      }
    });
  }

  // ---- stream timeout: a song that has loaded nothing for this long is given up on ----
  (function setupStreamTimeout() {
    const slider = document.getElementById('slider-stream-timeout');
    const val = document.getElementById('val-stream-timeout');
    const seconds = () => Math.max(5, Math.min(30, parseInt(localStorage.getItem('eclipse_stream_timeout') || '12', 10) || 12));
    const show = () => { if (val) val.textContent = `${seconds()}s`; if (slider) slider.value = seconds(); };
    show();
    if (slider) slider.addEventListener('input', (e) => { localStorage.setItem('eclipse_stream_timeout', e.target.value); show(); });
    const audio = el.nativeAudio;
    if (!audio) return;
    // checked once a second while a song with a source is loading; anything new buffered counts as progress
    let poll = null;
    let token = -1;
    let lastProgressAt = 0;
    let lastBuffered = -1;
    const stop = () => { clearInterval(poll); poll = null; };
    const bufferedEnd = () => { try { const b = audio.buffered; return b.length ? b.end(b.length - 1) : 0; } catch (e) { return 0; } };
    const giveUp = () => {
      stop();
      if (hlsInstance) { try { hlsInstance.destroy(); } catch (e) {} hlsInstance = null; }
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
      state.isPlaying = false;
      document.body.classList.remove('is-playing');
      if (retryFresh(token, state.currentTrack)) return;
      updatePlayPauseButton(false, false);
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      if (!skipUnplayable(token, state.currentTrack)) showToast('This song took too long to load. Try again or skip.', 'error');
    };
    const arm = () => {
      stop();
      if (!state.trackLoading || !state.currentTrack || state.currentTrack.platform === 'local') return;
      if (!audio.getAttribute('src') && !hlsInstance) return;
      token = state.loadToken;
      lastProgressAt = Date.now();
      lastBuffered = -1;
      poll = setInterval(() => {
        if (token !== state.loadToken || !state.trackLoading || (!audio.paused && audio.currentTime > 0)) { stop(); return; }
        const b = bufferedEnd() + audio.readyState * 1e-3;
        if (b !== lastBuffered) { lastBuffered = b; lastProgressAt = Date.now(); return; }
        if (Date.now() - lastProgressAt > seconds() * 1000) giveUp();
      }, 1000);
    };
    audio.addEventListener('loadstart', () => setTimeout(arm, 0));
    audio.addEventListener('playing', stop);
  })();
  window.addEventListener('storage', (e) => { if (!e.key || /eclipse_track_trims$/.test(e.key)) trackTrims = null; });
  if (el.nativeAudio) {
    // a trimmed song starts at its trim
    const toTrimStart = () => {
      const trim = state.currentTrack && window.EclipseTrim ? getTrackTrim(state.currentTrack) : null;
      if (window.EclipseTrim && window.EclipseTrim.trimAction(trim, el.nativeAudio.currentTime) === 'start') el.nativeAudio.currentTime = trim.start;
    };
    el.nativeAudio.addEventListener('loadedmetadata', toTrimStart);
    el.nativeAudio.addEventListener('play', toTrimStart);
  }
  (function setupTrimmer() {
    document.querySelectorAll('.dl-mode-tab').forEach((tab) => tab.addEventListener('click', () => showDownloadPane(tab.dataset.dlTab)));
    const stage = document.getElementById('capcut-wave-stage');
    if (!stage) return;
    const minKeep = window.EclipseTrim ? window.EclipseTrim.MIN_KEEP : 1;
    const ratioAt = (e) => { const r = stage.getBoundingClientRect(); return r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0; };
    const dragHandle = (handle, side) => {
      if (!handle) return;
      let dragging = false;
      handle.addEventListener('pointerdown', (e) => { e.stopPropagation(); dragging = true; handle.setPointerCapture(e.pointerId); handle.classList.add('dragging'); });
      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const t = Math.round(ratioAt(e) * trimDraft.dur * 10) / 10;
        if (side === 'start') trimDraft.start = Math.max(0, Math.min(t, trimDraft.end - minKeep));
        else trimDraft.end = Math.min(trimDraft.dur, Math.max(t, trimDraft.start + minKeep));
        updateTrimmerUI();
      });
      const stop = (e) => { if (!dragging) return; dragging = false; try { handle.releasePointerCapture(e.pointerId); } catch (_) {} handle.classList.remove('dragging'); };
      handle.addEventListener('pointerup', stop);
      handle.addEventListener('pointercancel', stop);
    };
    dragHandle(document.getElementById('cc-handle-left'), 'start');
    dragHandle(document.getElementById('cc-handle-right'), 'end');
    // tap the waveform to listen from there
    const playFrom = async (t) => {
      if (!trackToDownload || !el.nativeAudio) return;
      if (!isSameTrack(state.currentTrack, trackToDownload)) await playTrack(trackToDownload);
      el.nativeAudio.currentTime = t;
      if (el.nativeAudio.paused) playSmooth();
    };
    stage.addEventListener('pointerdown', (e) => { if (!e.target.closest('.cc-handle')) playFrom(ratioAt(e) * trimDraft.dur); });
    const btnPreview = document.getElementById('btn-cc-preview');
    if (btnPreview) btnPreview.addEventListener('click', () => playFrom(trimDraft.start));
    const btnSave = document.getElementById('btn-cc-save');
    const btnReset = document.getElementById('btn-cc-reset');
    if (btnSave) btnSave.addEventListener('click', () => {
      if (!trackToDownload) return;
      const trim = window.EclipseTrim.normalizeTrim(trimDraft.start, trimDraft.end, trimDraft.dur);
      saveTrackTrim(trackToDownload, trim);
      if (btnReset) btnReset.classList.toggle('hidden', !trim);
      const T = window.EclipseTrim;
      showToast(trim ? `Trim saved: ${T.formatPreciseTime(trim.start)} – ${T.formatPreciseTime(trim.end)}` : 'That keeps the whole song, so there is no trim', trim ? 'success' : 'info');
      if (trim) {
        const s = document.getElementById('trim-start');
        const e = document.getElementById('trim-end');
        if (s) s.value = T.formatPreciseTime(trim.start);
        if (e) e.value = T.formatPreciseTime(trim.end);
        if (state.currentTrack && isSameTrack(state.currentTrack, trackToDownload) && el.nativeAudio) {
          const t = el.nativeAudio.currentTime;
          if (t < trim.start || t > trim.end) el.nativeAudio.currentTime = trim.start;
        }
      }
    });
    if (btnReset) btnReset.addEventListener('click', () => {
      if (!trackToDownload) return;
      saveTrackTrim(trackToDownload, null);
      trimDraft.start = 0;
      trimDraft.end = trimDraft.dur;
      updateTrimmerUI();
      btnReset.classList.add('hidden');
      showToast('Trim removed', 'info');
    });
    if (el.nativeAudio) el.nativeAudio.addEventListener('timeupdate', () => {
      const pane = document.getElementById('dl-pane-trim');
      if (pane && !pane.classList.contains('hidden') && el.downloadModal && !el.downloadModal.classList.contains('hidden')) updateTrimPlayhead();
    });
  })();
  // ======================= end of Eclipse 43: player & look =======================

  restoreQueueState();

  emitPluginEvent('ready');

  // ---- Core API for the iPhone interface (mobile/ui), which draws its own screens on this engine ----
  savePlaylists = () => { localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists)); renderPlaylistsList(); window.dispatchEvent(new Event('eclipse:library')); };
  window.EclipseCore = window.EclipseCore = {
    state,
    audio: el.nativeAudio,
    base: () => `http://127.0.0.1:${state.serverPort}`,
    thumb: (t) => getTrackThumbUrl(t),
    playTrack: (track, list, index) => playTrack(track, list || null, typeof index === 'number' ? index : -1),
    togglePlay: () => togglePlayPause(),
    next: () => playNext(),
    prev: () => playPrev(),
    seek: (sec) => { if (isFinite(sec)) el.nativeAudio.currentTime = Math.max(0, sec); },
    toggleShuffle: () => { if (el.btnShuffle) el.btnShuffle.click(); return state.isShuffle; },
    toggleRepeat: () => { if (el.btnRepeat) el.btnRepeat.click(); return state.repeatMode; },
    isFavorite: (t) => state.favorites.some((f) => isSameSong(f, t)),
    toggleFavorite: (t) => { toggleFavoriteTrack(t); window.dispatchEvent(new Event('eclipse:library')); return state.favorites.some((f) => isSameSong(f, t)); },
    createPlaylist(name, tracks = []) {
      if (!name || !name.trim()) return null;
      const pl = { id: 'pl_' + Date.now(), name: name.trim(), tracks: tracks.slice() };
      state.playlists.push(pl);
      savePlaylists();
      return pl;
    },
    renamePlaylist(id, name) { const pl = state.playlists.find((p) => p.id === id); if (pl && name && name.trim()) { pl.name = name.trim(); savePlaylists(); } },
    deletePlaylist(id) { state.playlists = state.playlists.filter((p) => p.id !== id); savePlaylists(); },
    addToPlaylist(id, track) {
      const pl = state.playlists.find((p) => p.id === id);
      if (!pl || pl.tracks.some((t) => isSameTrack(t, track))) return false;
      pl.tracks.push(track);
      savePlaylists();
      return true;
    },
    removeFromPlaylist(id, track) { const pl = state.playlists.find((p) => p.id === id); if (pl) { pl.tracks = pl.tracks.filter((t) => !isSameTrack(t, track)); savePlaylists(); } },
    playNextInQueue(track) {
      const at = Math.max(0, state.queueIndex + 1);
      state.queue.splice(at, 0, track);
      updateQueueBadge();
      window.dispatchEvent(new Event('eclipse:queue'));
    },
    addToQueue(track) { state.queue.push(track); updateQueueBadge(); window.dispatchEvent(new Event('eclipse:queue')); },
    isSameTrack: (a, b) => isSameTrack(a, b),
    formatDuration: (s) => formatDuration(s),
    toast: (msg, kind) => showToast(msg, kind),
    refreshBackground: () => updateCustomBg(),
    // for lastfm.js and backup.js (Last.fm dialog, playlist files, backups)
    openModal: (m) => openModal(m),
    closeModal: (m) => closeModal(m),
    importPlaylist(name, tracks, { cover = '', description = '' } = {}) {
      const pl = createPlaylist(name, tracks || [], cover, { open: false });
      if (pl && description) { pl.description = description; localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists)); }
      if (pl) window.dispatchEvent(new Event('eclipse:library'));
      return pl;
    },
    openPlaylist: (id) => openPlaylistDetail(id),
    // songs known only by title and artist, found on YouTube like a Spotify import
    matchTracks: (list, onProgress) => matchSpotifyTracks(list, onProgress),
    // sync.js wrote these keys with what another device had; show it without a restart
    reloadFromStorage(keys) {
      const has = (k) => keys.includes(k);
      if (has('devsize_playlists')) {
        state.playlists = safeArray('devsize_playlists');
        renderPlaylistsList();
        if (state.currentView === 'playlist-detail' && state.currentPlaylistId) {
          if (state.playlists.some((p) => p.id === state.currentPlaylistId)) openPlaylistDetail(state.currentPlaylistId);
          else switchView('local');
        }
      }
      if (has('devsize_favorites')) {
        state.favorites = dedupeFavoriteTracks(safeArray('devsize_favorites'));
        updateFavoritesBadge();
        updateFavoriteIcon();
        if (state.currentView === 'favorites') renderFavoritesView();
      }
      if (has('devsize_history')) {
        state.history = safeArray('devsize_history');
        if (state.currentView === 'history') renderHistoryView();
      }
      // saved albums and followed artists from another device
      if (has('eclipse_saved_albums')) {
        updateAlbumsCount();
        if (state.currentView === 'albums') renderSavedAlbums();
        if (state.currentView === 'album') updateSaveAlbumButton();
      }
      if (has('eclipse_followed_artists')) {
        renderFollowedArtists();
        if (state.currentView === 'artist') updateFollowButton();
      }
      if (['eclipse_theme_mode', 'eclipse_theme_accent', 'eclipse_theme_intensity', 'eclipse_theme_brightness', 'eclipse_palette_style'].some(has)) {
        state.themeMode = localStorage.getItem('eclipse_theme_mode') || 'dark';
        state.themeAccent = localStorage.getItem('eclipse_theme_accent') || '#6750A4';
        state.themeIntensity = parseInt(localStorage.getItem('eclipse_theme_intensity') || '0', 10);
        state.themeBrightness = parseInt(localStorage.getItem('eclipse_theme_brightness') || '50', 10);
        state.paletteStyle = localStorage.getItem('eclipse_palette_style') || 'classic';
        updateThemeFromState();
      }
      if (has('eclipse_font')) {
        state.eclipseFont = localStorage.getItem('eclipse_font') || 'google';
        applyFont(state.eclipseFont);
      }
      if (has('eclipse_track_trims')) trackTrims = null;
      if (has('eclipse_icon_pack')) applyIconPack(localStorage.getItem('eclipse_icon_pack') || 'material');
      if (has('eclipse_adv_intensity_bg')) updateThemeFromState();
      if (has('eclipse_ui_lang') || has('eclipse_ui_lang')) {
        const syncedLang = localStorage.getItem('eclipse_ui_lang') || localStorage.getItem('eclipse_ui_lang') || 'en';
        if (window.EclipseI18n && window.EclipseI18n.lang !== syncedLang) {
          window.EclipseI18n.setLang(syncedLang);
        }
      }
      if (keys.some((k) => k === 'devsize_playlists' || k === 'devsize_favorites')) window.dispatchEvent(new Event('eclipse:library'));
    },
  };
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
