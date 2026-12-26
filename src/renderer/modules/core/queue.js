// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireState() {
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
    trLang: localStorage.getItem('eclipse_tr_lang') || (window.EclipseI18n && window.EclipseI18n.lang) || 'en',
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
}

function wireBtnPlayPlaylist() {
  if (el.btnPlayPlaylist) el.btnPlayPlaylist.addEventListener('click', () => playOpenPlaylist(false));
}

function wireBtnShufflePlaylist() {
  if (btnShufflePlaylist) btnShufflePlaylist.addEventListener('click', () => playOpenPlaylist(true));
}

function wireNavArtistsBtn() {
  if (navArtistsBtn) navArtistsBtn.addEventListener('click', () => switchView('artists'));
  if (el.navLocal) el.navLocal.addEventListener('click', () => switchView('local'));
  if (el.navHistory) el.navHistory.addEventListener('click', () => switchView('history'));
}

function wireBtnToggleQueue() {
  if (btnToggleQueue) btnToggleQueue.addEventListener('click', () => togglePanelDrawer('queue'));
}

function wireBtnPlayPause() {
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
}

function wireBtnRepeat() {
  if (el.btnRepeat) {
    el.btnRepeat.addEventListener('click', () => setRepeatMode(({ off: 'all', all: 'one', one: 'off' })[state.repeatMode]));
  }
  if (el.btnTvkRepeat) {
    el.btnTvkRepeat.addEventListener('click', () => setRepeatMode(({ off: 'all', all: 'one', one: 'off' })[state.repeatMode]));
  }
}

function wireBtnToggleFav() {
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
}

function wireAddEventListener17() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveQueueState();
  });
}

function wireAddEventListener18() {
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
        if (!state.currentTrack) { eclipseShowToast(Tm('No track currently playing'), 'info'); return; }
        startSongRadio([state.currentTrack]);
      });
    }
  })();
}
