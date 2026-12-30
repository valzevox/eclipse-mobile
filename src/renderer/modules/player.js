// modules/player.js
// Playback core: media session, queue, shuffle/repeat, streams, play/pause and shared helpers.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// message: a string as it is (it is not translated: it may hold a song title), or Tm('...', ...) to translate
function eclipseShowToast(message, type = 'info', duration = null) {
  if (!message) return;
  const container = document.getElementById('toast-container');
  if (!container) return;
  if (I18N) message = I18N.own(message); // an error text of Eclipse's own

  if (message && message.i18n && I18N.lang !== 'en') {
    I18N.ready(message.i18n).then(() => renderToastItem(message, type, duration));
  } else {
    renderToastItem(message, type, duration);
  }
}

function renderToastItem(message, type = 'info', duration = null) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  // Prune excessive toasts if already at cap
  const activeToasts = Array.from(container.querySelectorAll('.eclipse-toast:not(.leaving)'));
  if (activeToasts.length >= MAX_ACTIVE_TOASTS) {
    const oldest = activeToasts[0];
    if (oldest && typeof oldest._dismissToast === 'function') {
      oldest._dismissToast();
    }
  }

  const toast = document.createElement('div');
  toast.className = `eclipse-toast ${type}${duration ? ' wide' : ''}`;

  let iconSvg = '';
  if (type === 'error') {
    iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="14"/><line x1="12" y1="19" x2="12.01" y2="19"/></svg>';
  } else if (type === 'success') {
    iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>';
  } else if (type === 'warning') {
    iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  }

  const cleanMessage = String(message).charAt(0).toUpperCase() + String(message).slice(1);

  toast.innerHTML = `
    ${iconSvg ? `<span class="toast-icon">${iconSvg}</span>` : ''}
    <span class="toast-text">${escapeHtml(cleanMessage)}</span>
  `;
  if (message && message.i18n) I18N.text(toast.querySelector('.toast-text'), message);

  // Prepend or append to stack container
  container.appendChild(toast);

  let dismissed = false;
  let timer = null;
  let remaining = duration || 2200;
  let startTimestamp = Date.now();

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (timer) clearTimeout(timer);
    toast.classList.add('leaving');
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      toast.remove();
    };
    toast.addEventListener('animationend', finish, { once: true });
    setTimeout(finish, 220);
  };

  toast._dismissToast = dismiss;

  const startTimer = (dur) => {
    startTimestamp = Date.now();
    timer = setTimeout(dismiss, dur);
  };

  toast.addEventListener('mouseenter', () => {
    if (timer) clearTimeout(timer);
    remaining -= (Date.now() - startTimestamp);
    if (remaining < 400) remaining = 400;
  });

  toast.addEventListener('mouseleave', () => {
    if (!dismissed) {
      startTimer(remaining);
    }
  });

  toast.addEventListener('click', dismiss);

  startTimer(remaining);
}

function eclipseOpenModal(elModal) {
  if (!elModal) return;
  if (elModal._closeTimer) { clearTimeout(elModal._closeTimer); elModal._closeTimer = null; }
  elModal.classList.remove('hidden');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      elModal.classList.add('visible');
    });
  });
}

function eclipseCloseModal(elModal) {
  if (!elModal) return;
  elModal.classList.remove('visible');
  if (elModal._closeTimer) clearTimeout(elModal._closeTimer);
  elModal._closeTimer = setTimeout(() => {
    elModal._closeTimer = null;
    elModal.classList.add('hidden');
  }, 200);
}

function safeJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function safeArray(key) {
  const value = safeJson(key, []);
  return Array.isArray(value) ? value : [];
}

function sendStateToServer(currentWordText = '', wordIndex = -1, lineIndex = -1) {
  if (!state.currentTrack) return;
  fetch(`http://127.0.0.1:${state.serverPort}/api/state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: state.currentTrack.title,
      artist: state.currentTrack.artist,
      isPlaying: state.isPlaying,
      word: currentWordText,
      wordIndex: wordIndex,
      lineIndex: lineIndex
    })
  }).catch(() => {});
}

function getMediaArtwork(thumb) {
  if (!thumb || typeof thumb !== 'string') return [];
  const trimmed = thumb.trim();
  if (!trimmed) return [];
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:')) {
    return [];
  }
  let type = 'image/jpeg';
  if (trimmed.startsWith('data:image/png') || /\.png(\?|$)/i.test(trimmed)) type = 'image/png';
  else if (trimmed.startsWith('data:image/webp') || /\.webp(\?|$)/i.test(trimmed)) type = 'image/webp';
  else if (trimmed.startsWith('data:image/gif') || /\.gif(\?|$)/i.test(trimmed)) type = 'image/gif';
  return [
    { src: trimmed, sizes: '96x96', type },
    { src: trimmed, sizes: '128x128', type },
    { src: trimmed, sizes: '192x192', type },
    { src: trimmed, sizes: '256x256', type },
    { src: trimmed, sizes: '512x512', type }
  ];
}

function updateMediaPositionState() {
  if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return;
  try {
    const audio = (state.secondaryAudio && !state.secondaryAudio.paused) ? state.secondaryAudio : el.nativeAudio;
    const pos = window.EclipseNowPlaying.positionState(audio, state.currentTrack && state.currentTrack.duration);
    if (pos) navigator.mediaSession.setPositionState(pos);
    else navigator.mediaSession.setPositionState();
  } catch (_) {}
}

function updateDiscordPresence() {
  const api = window.electronAPI;
  if (!api) return;
  if (!discordPresenceOn()) return;
  if (!state.currentTrack) {
    if (discordPresenceClearTimer) clearTimeout(discordPresenceClearTimer);
    discordPresenceClearTimer = setTimeout(() => {
      discordPresenceClearTimer = null;
      if (!state.currentTrack && api.discordPresenceClear) api.discordPresenceClear();
    }, 1500);
    return;
  }
  if (discordPresenceClearTimer) {
    clearTimeout(discordPresenceClearTimer);
    discordPresenceClearTimer = null;
  }
  if (!api.discordPresenceUpdate) return;

  const track = state.currentTrack;
  const audio = (state.secondaryAudio && !state.secondaryAudio.paused) ? state.secondaryAudio : el.nativeAudio;
  const duration = Number(track.duration) > 0
    ? Number(track.duration)
    : (audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0);
  const position = audio && Number.isFinite(audio.currentTime) && audio.currentTime >= 0
    ? audio.currentTime
    : 0;
  const thumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(track) : '') || track.thumbnail || '';
  const isRemoteUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value) && !value.includes('127.0.0.1');
  const link = typeof track.url === 'string' && /^https:\/\//i.test(track.url) ? track.url : '';
  api.discordPresenceUpdate({
    title: track.title || 'Unknown Track',
    artist: track.artist || 'Unknown Artist',
    duration,
    position,
    isPlaying: !!state.isPlaying,
    thumbnail: isRemoteUrl(thumb) ? thumb : '',
    url: link
  });
}

function updateMediaSession() {
  updateDiscordPresence();
  if (!('mediaSession' in navigator)) return;
  if (state.currentTrack) {
    const rawTitle = (typeof state.currentTrack.title === 'string' ? state.currentTrack.title.trim() : '');
    const rawArtist = (typeof state.currentTrack.artist === 'string' ? state.currentTrack.artist.trim() : '');
    const rawAlbum = (typeof state.currentTrack.album === 'string' ? state.currentTrack.album.trim() : '');
    const title = rawTitle || 'Unknown track';
    const artist = rawArtist || 'Unknown artist';
    const thumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(state.currentTrack) : '') || state.currentTrack.thumbnail || '';
    const artwork = getMediaArtwork(thumb);
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album: rawAlbum,
      artwork
    });
    updateMediaPositionState();
  } else {
    navigator.mediaSession.metadata = null;
  }
  navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
}

function handleMediaCommand(cmd, src) {
  const g = MEDIA_GROUP[cmd];
  if (!g) return;
  const now = performance.now();
  if (lastMedia.g === g && now - lastMedia.t < 350) return;
  lastMedia = { g, t: now };
  if (cmd === 'toggle') togglePlayPause();
  // togglePlayPause also handles a restored session that has no audio loaded yet (lock screen / headset play)
  else if (cmd === 'play') { if (!state.isPlaying) togglePlayPause(); }
  else if (cmd === 'pause') { if (state.isPlaying) pauseSmooth(); }
  else if (cmd === 'next') playNext();
  else if (cmd === 'prev') playPrev();
  else if (cmd === 'stop') { if (state.isPlaying) pauseSmooth(); }
}

function registerMediaActions() {
  if (!('mediaSession' in navigator)) return;
  for (const [action, handler] of Object.entries(mediaActions)) {
    // one action the browser doesn't know must not stop the others
    try { navigator.mediaSession.setActionHandler(action, handler); } catch (_) {}
  }
}

function onEffectiveModeChanged(mode) {
  if (lastEffectiveMode === null || !document.getElementById('slider-ui-alpha')) {
    // first paint on a light theme with the default opacity: start solid
    if (mode === 'light' && localStorage.getItem('eclipse_ui_alpha') === null && document.getElementById('slider-ui-alpha')) {
      localStorage.setItem('eclipse_ui_alpha', '100');
      document.documentElement.style.setProperty('--ui-alpha', '100%');
      document.getElementById('slider-ui-alpha').value = 100;
      localStorage.setItem('eclipse_ui_alpha_light_prev', '20');
      localStorage.setItem('eclipse_ui_alpha_light_auto', '100');
    }
    lastEffectiveMode = mode;
    return;
  }
  if (lastEffectiveMode !== mode) {
    if (mode === 'light') {
      const now = currentUiAlpha();
      if (now < 100) {
        localStorage.setItem('eclipse_ui_alpha_light_prev', String(now));
        localStorage.setItem('eclipse_ui_alpha_light_auto', '100');
        setUiAlphaViaSlider(100);
      }
    } else if (lastEffectiveMode === 'light') {
      const auto = localStorage.getItem('eclipse_ui_alpha_light_auto'), prev = localStorage.getItem('eclipse_ui_alpha_light_prev');
      if (auto !== null && prev !== null && currentUiAlpha() === Number(auto)) setUiAlphaViaSlider(Number(prev));
      localStorage.removeItem('eclipse_ui_alpha_light_auto');
      localStorage.removeItem('eclipse_ui_alpha_light_prev');
    }
    lastEffectiveMode = mode;
  }
}

function applyDrawerState(triggerBtn) {
  if (!railDrawer) return;

  if (!openDrawerState) {
    if (activeDrawerMode !== null) {
      if (sidebarEl) sidebarEl.classList.remove('has-drawer-open');
      if (btnTogglePresets) btnTogglePresets.classList.remove('active');
      if (btnTogglePlaylists) btnTogglePlaylists.classList.remove('active');
      activeDrawerMode = null;
      if (railDrawerCloseTimeout) {
        clearTimeout(railDrawerCloseTimeout);
        railDrawerCloseTimeout = null;
      }
      railDrawer.classList.remove('open');
      railDrawerCloseTimeout = setTimeout(() => {
        railDrawer.classList.add('hidden');
        railDrawerCloseTimeout = null;
      }, 200);
    }
  } else {
    const isPresets = openDrawerState === 'presets';
    const trigger = triggerBtn || (isPresets ? btnTogglePresets : btnTogglePlaylists);

    if (btnTogglePresets) btnTogglePresets.classList.toggle('active', isPresets);
    if (btnTogglePlaylists) btnTogglePlaylists.classList.toggle('active', !isPresets);
    railDrawer.classList.toggle('drawer-presets-mode', isPresets);

    if (activeDrawerMode === null) {
      activeDrawerMode = openDrawerState;
      if (railDrawerCloseTimeout) {
        clearTimeout(railDrawerCloseTimeout);
        railDrawerCloseTimeout = null;
      }
      railDrawer.classList.remove('hidden');
      void railDrawer.offsetWidth;
      railDrawer.classList.add('open');
      if (sectionPresets) sectionPresets.style.display = isPresets ? 'flex' : 'none';
      if (sectionPlaylists) sectionPlaylists.style.display = isPresets ? 'none' : 'flex';
      if (drawerTitle) I18N.text(drawerTitle, isPresets ? Tm('Presets') : Tm('Playlists'));
      if (el.btnSavePresetDialog) el.btnSavePresetDialog.style.display = isPresets ? 'inline-flex' : 'none';
      if (el.btnNewPlaylist) el.btnNewPlaylist.style.display = isPresets ? 'none' : 'inline-flex';
      if (sidebarEl) sidebarEl.classList.add('has-drawer-open');
      if (isPresets) {
        renderPresets();
        requestAnimationFrame(updatePresetsFade);
      } else {
        renderPlaylistsList();
      }
    } else if (activeDrawerMode !== openDrawerState) {
      activeDrawerMode = openDrawerState;
      const outgoing = isPresets ? sectionPlaylists : sectionPresets;
      const incoming = isPresets ? sectionPresets : sectionPlaylists;

      if (outgoing) outgoing.classList.add('section-switching-out');
      setTimeout(() => {
        if (outgoing) {
          outgoing.style.display = 'none';
          outgoing.classList.remove('section-switching-out');
        }
        if (drawerTitle) I18N.text(drawerTitle, isPresets ? Tm('Presets') : Tm('Playlists'));
        railDrawer.classList.toggle('drawer-presets-mode', isPresets);
        if (el.btnSavePresetDialog) el.btnSavePresetDialog.style.display = isPresets ? 'inline-flex' : 'none';
        if (el.btnNewPlaylist) el.btnNewPlaylist.style.display = isPresets ? 'none' : 'inline-flex';
        if (incoming) {
          incoming.style.display = 'flex';
          incoming.classList.add('section-switching-in');
          setTimeout(() => incoming.classList.remove('section-switching-in'), 200);
          if (isPresets) {
            renderPresets();
            requestAnimationFrame(updatePresetsFade);
          } else {
            renderPlaylistsList();
          }
        }
      }, 120);
    }
  }
}

function openDrawer(mode, triggerBtn) {
  openDrawerState = mode;
  applyDrawerState(triggerBtn);
}

function closeDrawer() {
  openDrawerState = null;
  applyDrawerState();
}

function openTrackRenameDialog() {
  const currentTitle = state.currentTrack?.title || '';
  const currentArtist = state.currentTrack?.artist || '';

  if (el.inputRenameTitle) el.inputRenameTitle.value = currentTitle;
  if (el.inputRenameArtist) el.inputRenameArtist.value = currentArtist;
  if (el.renameTrackModal) eclipseOpenModal(el.renameTrackModal);
  if (el.inputRenameTitle) el.inputRenameTitle.focus();
}

function normalizeEnabled() { return localStorage.getItem('eclipse_audio_normalize') === '1'; }

// when to look up the next song: phones download it whole, so halfway through; the computer only needs
// a stream URL (a few seconds of yt-dlp), so in the last 45 seconds (#16)
function nextPrefetchDue(cur, dur) {
  if (!(dur > 0) || !(cur >= 0)) return false;
  // the computer looks the next song up once this one has played 10 s (a quick skip costs nothing), so
  // it starts at once (Eclipse 44); phones download whole songs, so they wait until halfway
  return isPhoneApp ? cur / dur > 0.5 : cur >= 10 || dur - cur <= 45;
}

function handleVisibilityChange(visible) {
  state.isWindowVisible = visible;
  syncBgVideoPlayback();
  if (audioEngine && audioEngine.setHidden) audioEngine.setHidden(!visible);
  if (!visible) {
    if (typeof lyricsScrollRaf !== 'undefined' && lyricsScrollRaf) {
      cancelAnimationFrame(lyricsScrollRaf);
      lyricsScrollRaf = 0;
    }
    if (typeof gradientRaf !== 'undefined' && gradientRaf) {
      cancelAnimationFrame(gradientRaf);
      gradientRaf = 0;
    }
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    if (typeof cacheRafId !== 'undefined' && cacheRafId) {
      cancelAnimationFrame(cacheRafId);
      cacheRafId = 0;
    }
    document.body.classList.add('app-paused');
    document.body.classList.add('hidden-window');
    if (getAdv('trim_bg', true)) {
      clearTimeout(handleVisibilityChange.trimTimer);
      // wait a bit so quick alt-tabs don't throw away decoded images we're about to redraw
      handleVisibilityChange.trimTimer = setTimeout(() => {
        if (!state.isWindowVisible && window.electronAPI && window.electronAPI.trimMemory) window.electronAPI.trimMemory();
      }, 10000);
    }
  } else {
    document.body.classList.remove('app-paused');
    document.body.classList.remove('hidden-window');
    resizeCanvases();
    // the daily mixes wait while the window is hidden (#16): make them now if they're still missing
    try { if (spHomeReady && isSpotifyHome() && !readDailyMixes()) renderMadeForYou(); } catch (e) {}
    hasDrawnPausedFrame = false;
    if (state.isPlaying || isDraggingScrubber) startVisualizers();
    if (typeof cacheModal !== 'undefined' && cacheModal && cacheModal.classList.contains('visible') && typeof cacheRafId !== 'undefined' && !cacheRafId) {
      cacheRafId = requestAnimationFrame(cacheFrame);
    }
    if (typeof updateLyricsPadding === 'function') {
      const syncOnRestore = () => {
        updateLyricsPadding();
        state.forceSnapLyrics = true;
        state.forceLyricsScroll = true;
        state.lastActiveLyricIdx = -1;
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      };
      syncOnRestore();
      requestAnimationFrame(syncOnRestore);
      setTimeout(syncOnRestore, 80);
      setTimeout(syncOnRestore, 220);
    }
  }
}

function applyVisualEffects() {
  const v = state.vfx;

  if (el.coverContainer) {
    el.coverContainer.classList.toggle('vinyl-mode', !!v.vinylSpin);
    el.coverContainer.classList.toggle('spinning', !!v.vinylSpin && state.isPlaying);
  }
  document.body.classList.toggle('vfx-spotlight-on', !!v.lyricsSpotlight);
  syncVisualSettingsUI();
}

// i.ytimg.com answers a missing cover with a 120x90 grey picture instead of an error
function isYoutubePlaceholderArt(img) {
  if (!img || img.naturalWidth !== 120 || img.naturalHeight !== 90) return false;
  return /i\.ytimg\.com\/vi\/[^/]+\/(maxresdefault|sddefault|hqdefault|mqdefault|hq720)\b/.test(img.getAttribute('src') || '');
}

function updateNowPlayingUI(track) {
  window.dispatchEvent(new CustomEvent('eclipse:track', { detail: track }));
  if (el.playbarTitle) { if (track.title) el.playbarTitle.textContent = track.title; else I18N.text(el.playbarTitle, 'Untitled'); }
  if (el.playbarTitle) el.playbarTitle.dataset.origTitle = track.title || '';
  if (el.playbarArtist) el.playbarArtist.textContent = track.artist || 'Unknown artist';

  const thumb = getTrackThumbUrl(track);
  if (thumb) {
    if (el.playbarArtwork) {
      el.playbarArtwork.onload = () => {
        // YouTube answers a missing picture with a 120x90 grey placeholder that loads fine: treat it as dead
        if (isYoutubePlaceholderArt(el.playbarArtwork) && el.playbarArtwork.onerror) { el.playbarArtwork.onerror(); return; }
        // a fallback that loaded replaces the song's dead cover for good
        const shown = el.playbarArtwork.getAttribute('src') || '';
        if (el.playbarArtwork.__artTrack === track && shown !== thumb) rememberTrackArt(getTrackCanonicalId(track), shown);
        if (state.currentTrack && 'mediaSession' in navigator && navigator.mediaSession.metadata) {
          const curThumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(state.currentTrack) : '') || state.currentTrack.thumbnail || '';
          const art = getMediaArtwork(curThumb);
          if (art.length > 0) {
            navigator.mediaSession.metadata.artwork = art;
          }
        }
      };
      swapArtwork(el.playbarArtwork, thumb);
      if (typeof m3cSetImage === 'function') m3cSetImage(thumb);
      el.playbarArtwork.onerror = () => {
        // a dead cover: try the song's other covers (the right panel follows) before showing the placeholder
        const next = nextPlayerArt(track, el.playbarArtwork);
        if (next) {
          if (typeof m3cSetImage === 'function') m3cSetImage(next);
          if (el.rightPanelCover) el.rightPanelCover.src = next;
          updateRightPanelBanner(next);
          updateThemeFromState();
          return;
        }
        el.playbarArtwork.style.display = 'none';
        if (el.artworkFallback) el.artworkFallback.style.display = 'flex';
      };
    }
    if (el.artworkFallback) el.artworkFallback.style.display = 'none';
    if (el.rightPanelCover) {
      el.rightPanelCover.onload = () => {
        if (isYoutubePlaceholderArt(el.rightPanelCover) && el.rightPanelCover.onerror) el.rightPanelCover.onerror();
      };
      swapArtwork(el.rightPanelCover, thumb);
      el.rightPanelCover.onerror = () => {
        const next = nextPlayerArt(track, el.rightPanelCover);
        if (next) { updateRightPanelBanner(next); return; }
        el.rightPanelCover.style.display = 'none';
        if (el.rightPanelFallback) el.rightPanelFallback.style.display = 'flex';
      };
    }
    if (el.rightPanelFallback) el.rightPanelFallback.style.display = 'none';
  } else {
    if (el.playbarArtwork) el.playbarArtwork.style.display = 'none';
    if (typeof m3cSetImage === 'function') m3cSetImage('');
    if (el.artworkFallback) el.artworkFallback.style.display = 'flex';
    if (el.rightPanelCover) el.rightPanelCover.style.display = 'none';
    if (el.rightPanelFallback) el.rightPanelFallback.style.display = 'flex';
  }

  if (el.rightPanelTitle) { if (track.title) el.rightPanelTitle.textContent = track.title; else I18N.text(el.rightPanelTitle, 'Untitled'); }
  if (el.rightPanelArtist) el.rightPanelArtist.textContent = track.artist || 'Unknown artist';

  if (el.btnPlaybarMore) el.btnPlaybarMore.style.display = track.platform === 'local' ? 'none' : '';
  if (el.timeDuration && track && track.duration) el.timeDuration.textContent = formatDuration(track.duration);

  updateRightPanelBanner(thumb);
  tintNowPlaying(thumb);
  refreshMeshCover();
  setCoverBg(thumb);
  updateFavoriteIcon();
  applyVisualEffects();
  highlightPlayingRow();
  updateThemeFromState();
  updateMediaSession();
  if (state.isTvKaraokeOpen) updateTvKaraokeMeta();
}

function getTrackCanonicalId(track) {
  if (!track) return '';
  const platform = track.platform || state.platform || 'yt';
  if (track.id) return `${platform}:${track.id}`;
  if (track.url || track.videoId) return `${platform}:${track.url || track.videoId}`;
  const t = (track.title || '').trim().toLowerCase();
  const a = (track.artist || '').trim().toLowerCase();
  const d = Math.round(Number(track.duration) || 0);
  return `${platform}:${t}|${a}|${d}`;
}

function isSameTrack(a, b) {
  if (!a || !b) return false;
  return getTrackCanonicalId(a) === getTrackCanonicalId(b);
}

function matchesTrackQuery(track, query) {
  if (!query) return true;
  return normalizeSearch(track && track.title).includes(query) || normalizeSearch(track && track.artist).includes(query);
}

function pushPlayHistory(track) {
  if (!track) return;
  const h = state.playHistory || (state.playHistory = []);
  if (h.length && h[h.length - 1].id === track.id) return;
  h.push(track);
  if (h.length > 100) h.shift();
}

// a song object already in the queue goes in again as its own copy, with its own key and time added
function queueEntryFor(track) {
  if (!track || !state.queue.includes(track)) return track;
  return { ...track, _qk: ++queueKeySeq, queuedAt: Date.now() };
}

// where a song is in the queue: that very entry first, else the copy nearest to [near]
function queueIndexOf(track, near = state.queueIndex) {
  if (!track) return -1;
  const exact = state.queue.indexOf(track);
  if (exact >= 0) return exact;
  let best = -1;
  state.queue.forEach((t, i) => {
    if (isSameTrack(t, track) && (best < 0 || Math.abs(i - near) < Math.abs(best - near))) best = i;
  });
  return best;
}

// true from the moment a song is asked for until it plays (or fails for good). Nothing is audible in
// between, so the phone apps keep themselves running on this (mobile/background-audio.js, media-controls.js).
function setTrackLoading(on) {
  if (!!state.trackLoading === on) return;
  state.trackLoading = on;
  window.dispatchEvent(new Event('eclipse:loading'));
}

// every failure path asks this; a false answer means nothing else will be loaded, so loading is over
function skipUnplayable(token, track) {
  if (token !== state.loadToken) return false;
  if (token !== skipOnFailToken) { setTrackLoading(false); return false; }
  if (offlineNow() && failStreak < 5) { failStreak++; return playNextOffline(); }
  probeConnection(); // known by the time the next one is asked for
  if (state.queue.length < 2 || failStreak >= Math.min(5, state.queue.length - 1)) { failStreak = 0; setTrackLoading(false); return false; }
  failStreak++;
  eclipseShowToast(track && track.title ? Tm('Couldn\'t play "{0}", playing the next one', track.title) : Tm("Couldn't play this song, playing the next one"), 'info');
  setTimeout(() => { if (token === state.loadToken) playNext(); }, 1200);
  return true;
}

async function playTrack(track, queueList = null, startIndex = -1, context = null) {
  if (!track || !el.nativeAudio) return;
  resetLevelWatcher();
  vizPrev = null;
  if (state.currentTrack && state.currentTrack.id !== track.id && !navigatingBack) pushPlayHistory(state.currentTrack);

  if (!state._isNaturalEnding && state.myWaveActive && state.currentTrack && !isSameTrack(state.currentTrack, track)) {
    const curId = (typeof getTrackCanonicalId === 'function' ? getTrackCanonicalId(state.currentTrack) : '') || state.currentTrack.id;
    if (state._skipRecordedFor !== curId) {
      const cur = (el.nativeAudio && typeof el.nativeAudio.currentTime === 'number') ? el.nativeAudio.currentTime : 0;
      if (cur < 12 && typeof recordWaveSkip === 'function') {
        recordWaveSkip(state.currentTrack);
      }
    }
  }
  state._skipRecordedFor = null;

  if (context !== 'album') currentAlbumPlayRunId++;
  cancelEndFade();
  crossfadeOnTrackChange();
  smoothNormalizeOnTrack();
  state.nextTrackPrefetched = false;
  initAudioContext();
  el.nativeAudio.preload = 'auto';

  try {
    el.nativeAudio.pause();
    el.nativeAudio.removeAttribute('src');
    el.nativeAudio.load();
    // the start position of a restored song must not carry over to this one
    el.nativeAudio.currentTime = 0;
  } catch (e) {}

  if (hlsInstance) {
    try { hlsInstance.destroy(); } catch (e) {}
    hlsInstance = null;
  }

  state.isPlaying = false;
  updatePlayPauseButton(false, true);
  sendStateToServer();

  if (el.lyricsContainer) el.lyricsContainer.scrollTop = 0;
  if (typeof lyricsScrollRaf !== 'undefined' && lyricsScrollRaf) {
    cancelAnimationFrame(lyricsScrollRaf);
    lyricsScrollRaf = 0;
  }
  state.lastActiveLyricIdx = -1;
  state.forceLyricsScroll = true;
  state.forceSnapLyrics = true;

  if (el.timeCurrent) el.timeCurrent.textContent = '0:00';
  if (el.timeDuration) el.timeDuration.textContent = formatDuration(track.duration || 0);
  scrubPrevKnobX = null;
  scrubProgress = 0;

  if (el.trackLoadingOverlay) {
    if (el.trackLoadingTitle) { if (track.title) el.trackLoadingTitle.textContent = track.title; else I18N.text(el.trackLoadingTitle, 'loading track...'); }
    if (el.trackLoadingSub) I18N.text(el.trackLoadingSub, track.artist ? '{0} • buffering stream' : 'buffering audio stream', track.artist);
    el.trackLoadingOverlay.classList.remove('hidden');
  }

  state.loadToken++;
  const currentToken = state.loadToken;
  if (advancing || SKIP_CONTEXTS.has(context)) skipOnFailToken = currentToken;
  setTrackLoading(true);

  if (state.currentAbortController) {
    state.currentAbortController.abort();
  }
  state.currentAbortController = new AbortController();
  const signal = state.currentAbortController.signal;

  state.currentTrack = track;
  emitPluginEvent('trackchange', track);
  onTrackAudioTrackChange();
  state.currentTrackContext = context;
  state.currentTrackIndexInContext = startIndex;

  if (queueList) {
    state.queue = [...queueList];
    shuffleBag.next = [];
    if (startIndex >= 0 && startIndex < state.queue.length && isSameTrack(state.queue[startIndex], track)) {
      state.queueIndex = startIndex;
    } else {
      state.queueIndex = queueIndexOf(track, startIndex);
    }
    if (state.queueIndex === -1) {
      state.queue.unshift(track);
      state.queueIndex = 0;
    }
    state.queueHistory = [state.queueIndex];
  } else {
    const existingIndex = queueIndexOf(track);
    if (existingIndex === -1) {
      state.queue.push(track);
      state.queueIndex = state.queue.length - 1;
    } else {
      state.queueIndex = existingIndex;
    }
    state.queueHistory = [state.queueIndex];
  }
  updateQueueBadge();

  track.playedAt = Date.now();
  state.history = state.history.filter(t => !isSameTrack(t, track));
  state.history.unshift(track);
  if (state.history.length > 100) state.history.pop();
  localStorage.setItem('devsize_history', JSON.stringify(state.history));
  if (state.currentView === 'history') renderHistoryView();

  updateNowPlayingUI(track);
  updatePlayPauseButton(false, true);

  loadSyncedLyrics(track.title, track.artist, currentToken);

  try {
    if (track.platform === 'local') {
      const streamUrl = tokenUrl(`http://127.0.0.1:${state.serverPort}/api/library-file?id=${encodeURIComponent(track.id)}`);
      if (currentToken !== state.loadToken) return;
      el.nativeAudio.preload = 'auto';
      el.nativeAudio.src = streamUrl;
      playSmooth();
      applyAudioSettings();
      return;
    }

    let resolvedUrl = track.url;
    let resolvedId = track.id;

    if ((!resolvedUrl && !resolvedId) || (resolvedUrl && resolvedUrl.includes('/results?search_query='))) {
      if (track.searchQuery) {
        try {
          const searchRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(track.searchQuery)}&platform=youtube&limit=1`, { signal });
          const sData = await searchRes.json();
          if (sData.success && sData.tracks && sData.tracks[0]) {
            resolvedUrl = sData.tracks[0].url;
            resolvedId = sData.tracks[0].id;
            state.currentTrack.id = resolvedId;
            state.currentTrack.url = resolvedUrl;
            if (!state.currentTrack.thumbnail && sData.tracks[0].thumbnail) state.currentTrack.thumbnail = sData.tracks[0].thumbnail;
          }
        } catch (e) {}
      }
    }

    if (!await attachStream(track, resolvedUrl, resolvedId, currentToken, signal, false)) return;
    applyAudioSettings();
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (currentToken === state.loadToken) {
      logPlaybackIssue('Track playback notice', err);
      if (retryFresh(currentToken, track)) return;
      updatePlayPauseButton(false, false);
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      if (!skipUnplayable(currentToken, track)) eclipseShowToast(err.message || Tm('Could not load audio stream'), 'error');
    }
  }
}

async function audioMatchForStream(track, signal) {
  // _playingAudio: the official audio this stream plays, null when it plays the song itself. _audio alone is not
  // enough: it stays remembered after "Play the official audio" is turned off, while the video plays.
  const lookup = resolveAudioMatch(track, signal).then((am) => { track._playingAudio = am || null; return am; });
  audioMatchPending.set(track, lookup);
  try { return await lookup; } finally { if (audioMatchPending.get(track) === lookup) audioMatchPending.delete(track); }
}

// Facebook's media links carry their end time (oe, hex seconds) and stop working after a few days
function facebookLinkExpired(streamUrl) {
  try {
    const oe = parseInt(new URL(streamUrl).searchParams.get('oe'), 16);
    return Number.isFinite(oe) && oe * 1000 < Date.now() + 10 * 60000;
  } catch (e) { return true; }
}

// The sound link of an imported Facebook video, asked for again when it has expired (or failed: fresh)
async function facebookStreamUrl(track, fresh, signal) {
  if (track.streamUrl && !fresh && !facebookLinkExpired(track.streamUrl)) return track.streamUrl;
  const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/facebook-import?url=${encodeURIComponent(track.url || '')}`, { signal });
  const data = await res.json();
  if (!data || !data.success || !data.track) throw new Error(Tm('Could not load audio stream'));
  const { streamUrl, thumbnail } = data.track;
  const apply = (t) => { t.streamUrl = streamUrl; if (thumbnail) t.thumbnail = thumbnail; };
  apply(track);
  state.playlists.forEach((p) => (p.tracks || []).forEach((t) => { if (isSameTrack(t, track)) apply(t); }));
  savePlaylists();
  return streamUrl;
}

// another song was started meanwhile; throws when there is nothing to play.
async function attachStream(track, resolvedUrl, resolvedId, currentToken, signal, fresh) {
  if (track && track.platform === 'tiktok' && track.streamUrl) {
    const a = (typeof audioEngine !== 'undefined' && audioEngine && audioEngine.audio) || (el && el.audio) || document.querySelector('audio');
    if (a) {
      a.src = track.streamUrl;
      a.play().catch(() => {});
    }
    return { ok: true, direct: true };
  }
  if (track && track.platform === 'facebook') {
    const src = await facebookStreamUrl(track, fresh, signal);
    if (currentToken !== state.loadToken) return false;
    if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
    el.nativeAudio.preload = 'auto';
    el.nativeAudio.src = src;
    playSmooth();
    return true;
  }
  const am = await audioMatchForStream(track, signal);
  const useUrl = am ? am.url : resolvedUrl;
  const useId = am ? am.id : resolvedId;
  const useDur = am ? am.duration : (track.duration || 0);
  if (am) {
    if (window.EclipseLog?.info) window.EclipseLog.info(`audio-match ${track.id} -> ${am.id} (${am.duration}s)`);
  }
  refreshLyricsForAudio(track);
  const buildStreamUrl = (u, idVal, dVal) => `http://127.0.0.1:${state.serverPort}/api/stream-info?url=${encodeURIComponent(u || '')}&id=${encodeURIComponent(idVal || '')}${fresh ? '&fresh=1' : ''}&platform=${track.platform || state.platform}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}&duration=${encodeURIComponent(dVal || 0)}&thumbnail=${encodeURIComponent(track.thumbnail || '')}`;
  let res = await fetch(buildStreamUrl(useUrl, useId, useDur), { signal });
  let data = await res.json();
  if (am && (!data || !data.success || !data.streamUrl) && currentToken === state.loadToken) {
    track._audio = null;
    track._playingAudio = null;
    refreshLyricsForAudio(track);
    res = await fetch(buildStreamUrl(resolvedUrl, resolvedId, track.duration || 0), { signal });
    data = await res.json();
  }

  if (currentToken !== state.loadToken) return false;

  if (!data || !data.success || !data.streamUrl) {
    if (!navigator.onLine) {
      eclipseShowToast(Tm('Offline: this track is not available in local cache'));
      throw new Error('Offline: track not cached locally');
    }
    throw new Error((data && data.error) || 'Failed to extract audio stream');
  }

  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  el.nativeAudio.preload = 'auto';

  if (data.isHls && window.Hls && Hls.isSupported()) {
    hlsInstance = new Hls({ enableWorker: true, lowLatencyMode: true, maxBufferLength: 30, maxMaxBufferLength: 60, maxBufferSize: 30 * 1000 * 1000 });
    hlsInstance.loadSource(data.streamUrl);
    hlsInstance.attachMedia(el.nativeAudio);
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      if (currentToken === state.loadToken) {
        playSmooth();
      }
    });
    // without this a dead HLS stream just sat on the loading spinner
    hlsInstance.on(Hls.Events.ERROR, (evt, info) => {
      if (!info || !info.fatal || currentToken !== state.loadToken) return;
      const hls = hlsInstance;
      if (info.type === Hls.ErrorTypes.MEDIA_ERROR && !hls._eclipseRecovered) {
        hls._eclipseRecovered = true;
        try { hls.recoverMediaError(); return; } catch (e) {}
      }
      try { hls.destroy(); } catch (e) {}
      if (hlsInstance === hls) hlsInstance = null;
      state.isPlaying = false;
      document.body.classList.remove('is-playing');
      updatePlayPauseButton(false, false);
      if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
      if (retryFresh(currentToken, track)) return;
      if (!skipUnplayable(currentToken, track)) eclipseShowToast(Tm('Could not play this song. Try again or skip.'), 'error');
    });
  } else {
    // #17: a YouTube media URL is bound to the player client yt-dlp resolved it with; Chromium fetching it
    // with its own headers got "Format error" (code 4). On desktop it plays through the local proxy,
    // which fetches with yt-dlp's headers; the direct URL stays as a fallback.
    const src = pickStreamSrc(data);
    proxyFallback = src !== data.streamUrl ? null : { token: currentToken, track, url: data.proxyUrl || '' };
    el.nativeAudio.src = src;
    playSmooth();
  }
  return true;
}

function isGoogleVideoUrl(u) {
  try { const h = new URL(u).hostname; return h === 'googlevideo.com' || h.endsWith('.googlevideo.com'); } catch (e) { return false; }
}

// the src the audio element gets for a /api/stream-info answer (same rule as stream-source.js): phones
// play downloaded files and keep the URL they were given
function pickStreamSrc(data) {
  const isMobile = !!(window.electronAPI && window.electronAPI.isMobile);
  if (!isMobile && !data.isHls && !data.isLocal && data.proxyUrl && isGoogleVideoUrl(data.streamUrl)) return data.proxyUrl;
  return data.streamUrl;
}

function tryProxyFallback(token, track) {
  const fb = proxyFallback;
  proxyFallback = null;
  if (!fb || !fb.url || fb.token !== token || token !== state.loadToken || fb.track !== track || track !== state.currentTrack) return false;
  if (window.electronAPI && window.electronAPI.isMobile) return false;
  const me = el.nativeAudio.error;
  if (!me || (me.code !== 4 && me.code !== 2)) return false;
  console.warn('Track playback: direct stream failed, trying the local proxy');
  el.nativeAudio.src = fb.url;
  playSmooth();
  return true;
}

// One line for the console and the app log: what failed, with the DOMException's name and message and
// the audio element's state (error code, readyState, networkState, which host it was loading from).
function describeMediaState(audio) {
  if (!audio) return 'no audio element';
  let host = '';
  try { const s = audio.currentSrc || audio.src; host = s ? new URL(s).host : '(none)'; } catch (e) { host = '(bad url)'; }
  const me = audio.error;
  return `mediaError=${me ? me.code + (me.message ? ' ' + me.message : '') : 'none'} readyState=${audio.readyState} networkState=${audio.networkState} paused=${audio.paused} src=${host}${hlsInstance ? ' hls' : ''}`;
}

function logPlaybackIssue(what, err) {
  const desc = err ? `${err.name || 'Error'}: ${err.message || String(err)}` : 'no details';
  const line = `${what}: ${desc} | ${describeMediaState(el.nativeAudio)} | load=${state.loadToken}`;
  console.warn(line);
  try { if (window.__eclipseLogError) window.__eclipseLogError('WARN', line, null); } catch (e) {}
  return line;
}

function retryFresh(token, track) {
  if (token !== state.loadToken || freshRetryToken === token || !state.trackLoading || !track || track !== state.currentTrack || track.platform === 'local') return false;
  if (!navigator.onLine) return false;
  freshRetryToken = token;
  console.warn('Track playback: retrying with a fresh lookup');
  if (hlsInstance) { try { hlsInstance.destroy(); } catch (e) {} hlsInstance = null; }
  try { el.nativeAudio.pause(); el.nativeAudio.removeAttribute('src'); el.nativeAudio.load(); } catch (e) {}
  setTrackLoading(true);
  if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.remove('hidden');
  const signal = state.currentAbortController ? state.currentAbortController.signal : undefined;
  attachStream(track, track.url, track.id, token, signal, true).then((ok) => { if (ok) applyAudioSettings(); }, (err) => {
    if (err && err.name === 'AbortError') return;
    if (token !== state.loadToken) return;
    logPlaybackIssue('Track playback notice (fresh retry)', err);
    updatePlayPauseButton(false, false);
    if (el.trackLoadingOverlay) el.trackLoadingOverlay.classList.add('hidden');
    if (!skipUnplayable(token, track)) eclipseShowToast((err && err.message) || Tm('Could not load audio stream'), 'error');
  });
  return true;
}

function openSyncMode() {
  if (!state.currentTrack) {
    eclipseShowToast(Tm('Play a track first to sync lyrics'), 'info');
    return;
  }

  if (state.syncedLyrics.length === 0) {
    eclipseShowToast(Tm('Add lyrics first using the edit button, then sync them'), 'info');
    return;
  }

  syncState.active = true;
  syncState.lines = state.syncedLyrics.map(l => ({ text: l.text, time: null }));
  syncState.currentIndex = 0;
  // the overlay stays open when the song ends: the timings belong to this song, not whatever plays at Save
  syncState.song = { title: state.currentTrack.title || '', artist: state.currentTrack.artist || '', id: state.currentTrack.id || '' };

  renderSyncLines();
  // the banner shipped with placeholder text and was never filled in
  const syncTitle = document.getElementById('sync-track-title');
  const syncArtist = document.getElementById('sync-track-artist');
  if (syncTitle) { if ((state.currentTrack && state.currentTrack.title)) syncTitle.textContent = (state.currentTrack && state.currentTrack.title); else I18N.text(syncTitle, 'Untitled'); }
  if (syncArtist) syncArtist.textContent = (state.currentTrack && state.currentTrack.artist) || '';
  if (el.syncModeOverlay) eclipseOpenModal(el.syncModeOverlay);

  if (state.currentTrack && !state.isPlaying) {
    playSmooth();
  }

  eclipseShowToast(Tm('Press play, then click or tap each line when you hear it'), 'info');
}

function renderSyncLines() {
  if (!el.syncModeLyrics) return;
  const prevTop = el.syncModeLyrics.scrollTop;
  el.syncModeLyrics.innerHTML = '';
  syncState.lines.forEach((line, idx) => {
    const div = document.createElement('div');
    div.className = 'sync-line';
    div.textContent = line.text;

    if (line.time !== null) {
      div.classList.add('synced');
      const min = Math.floor(line.time / 60);
      const sec = (line.time % 60).toFixed(2);
      div.setAttribute('data-time', `[${min}:${sec.padStart(5, '0')}]`);
    }

    if (idx === syncState.currentIndex && line.time === null) {
      div.classList.add('next-line');
    }

    div.addEventListener('click', () => handleSyncLineClick(idx));
    el.syncModeLyrics.appendChild(div);
  });

  el.syncModeLyrics.scrollTop = prevTop;
  updateSyncProgress();

  const nextEl = el.syncModeLyrics.querySelector('.next-line');
  if (nextEl) {
    const c = el.syncModeLyrics;
    const cr = c.getBoundingClientRect(), nr = nextEl.getBoundingClientRect();
    animateLyricsScroll(c, c.scrollTop + (nr.top - cr.top) - c.clientHeight / 2 + nr.height / 2);
  }
}

function handleSyncLineClick(idx) {
  if (!syncState.active || !el.nativeAudio) return;
  if (!isCurrentSong(syncState.song)) { eclipseShowToast(Tm('The song changed. Save or restart the sync.'), 'info'); return; }

  const currentTime = el.nativeAudio.currentTime || 0;
  syncState.lines[idx].time = currentTime;

  let next = -1;
  for (let i = idx + 1; i < syncState.lines.length; i++) {
    if (syncState.lines[i].time === null) {
      next = i;
      break;
    }
  }
  syncState.currentIndex = next >= 0 ? next : syncState.lines.length;

  renderSyncLines();
}

function restartSync() {
  syncState.lines.forEach(l => l.time = null);
  syncState.currentIndex = 0;
  if (el.nativeAudio && isCurrentSong(syncState.song)) el.nativeAudio.currentTime = 0;
  renderSyncLines();
  eclipseShowToast(Tm('Sync restarted'), 'info');
}

async function saveSyncAndExit() {
  if (!syncState.song) return;

  const lrcLines = syncState.lines.map(line => {
    if (line.time !== null) {
      const min = Math.floor(line.time / 60);
      const sec = (line.time % 60).toFixed(2);
      return `[${min}:${sec.padStart(5, '0')}]${line.text}`;
    }
    return line.text;
  });
  const lrcContent = lrcLines.join('\n');

  const { title, artist, id } = syncState.song;

  try {
    const res = await fetch(
      `http://127.0.0.1:${state.serverPort}/api/save-custom-lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&id=${encodeURIComponent(id || '')}`,
                            {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ lyrics: lrcContent })
                            }
    );
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Save failed');
    if (isCurrentSong({ title, artist }) && state.currentTrack) setLyricsOffset(state.currentTrack, 0);

    eclipseShowToast(Tm('Synced lyrics saved'), 'info');
    closeSyncMode();
    if (isCurrentSong({ title, artist })) loadSyncedLyrics(title, artist, state.loadToken);
  } catch (e) {
    eclipseShowToast(Tm('Failed to save synced lyrics: {0}', e.message), 'error');
  }
}

function closeSyncMode() {
  syncState.active = false;
  if (el.syncModeOverlay) eclipseCloseModal(el.syncModeOverlay);
}

function togglePlayPause() {
  if (!state.currentTrack) {
    if (state.queue.length > 0) playTrack(state.queue[0]);
    else if (el.nativeAudio && el.nativeAudio.src) {
      if (state.isPlaying) pauseSmooth();
      else playSmooth();
    } else playSomethingListened();
    return;
  }
  if (state.isPlaying) {
    pauseSmooth();
    saveQueueState();
  } else if (queueEndedToken === state.loadToken && el.nativeAudio && el.nativeAudio.ended) {
    queueEndedToken = -1;
    playNext();
  } else if (el.nativeAudio && !el.nativeAudio.src && state.currentTrack) {
    // a restored song: the element holds the second it stopped at (modules/last-session.js)
    const resumeAt = playbackPosition();
    playTrack(state.currentTrack, state.queue, state.queueIndex);
    // playTrack bumps loadToken before its first await: a skip before the song loads must not seek the next one
    const resumeToken = state.loadToken;
    if (resumeAt > 3) {
      resumePending = { token: resumeToken, at: resumeAt };
      const seekOnce = () => {
        el.nativeAudio.removeEventListener('loadedmetadata', seekOnce);
        if (resumeToken !== state.loadToken) return;
        resumePending = null;
        if (!el.nativeAudio.duration || resumeAt < el.nativeAudio.duration - 5) el.nativeAudio.currentTime = resumeAt;
      };
      el.nativeAudio.addEventListener('loadedmetadata', seekOnce);
    }
  } else if (!startPreparedSong()) {
    playSmooth();
  }
}

// Shuffle used to roll any index, the current song included (a third of Nexts in a 3-song queue replayed
// it), and never looked at "Play next". Now it plays the Play-next songs first, then songs not heard yet
// in this queue, and starts a new round once everything has played.
function pickShuffleIndex() {
  const q = state.queue;
  if (shuffleBag.queue !== q) { shuffleBag.queue = q; shuffleBag.played = new Set(); }
  if (q[state.queueIndex]) shuffleBag.played.add(q[state.queueIndex]);
  while (shuffleBag.next.length) {
    const i = q.indexOf(shuffleBag.next.shift());
    if (i >= 0 && i !== state.queueIndex) return i;
  }
  if (q.length < 2) return 0;
  // the song chosen (and downloaded) in advance by planShuffleNext
  const planned = shufflePlan();
  shuffleBag.planned = null;
  // everything has played: a new round
  if (q.every((t, i) => i === state.queueIndex || shuffleBag.played.has(t) || isBlocked(t))) shuffleBag.played = new Set([q[state.queueIndex]]);
  return q.indexOf(planned || chooseShuffleTrack());
}

// Shuffle picks the next song while this one plays, so it can be downloaded in time: songs are fetched
// ahead, and a gap between songs could let iOS suspend Eclipse with the screen locked.
function planShuffleNext() {
  const q = state.queue;
  if (q.length < 2) return null;
  const pending = shuffleBag.next.find(t => q.indexOf(t) >= 0 && t !== q[state.queueIndex]);
  if (pending) return pending;
  if (!shufflePlan()) {
    shuffleBag.planned = chooseShuffleTrack();
    shuffleBag.plannedAfter = q[state.queueIndex];
  }
  return shuffleBag.planned;
}

// the planned song, as long as it still fits: another song may have been picked by hand since
function shufflePlan() {
  const q = state.queue;
  const t = shuffleBag.planned;
  const cur = q[state.queueIndex];
  if (!t || t === cur || q.indexOf(t) < 0 || isBlocked(t)) return null;
  const played = shuffleBag.queue === q ? shuffleBag.played : new Set();
  if (shuffleBag.plannedAfter === cur) return t;
  if (played.has(t)) return null;
  return cur && window.EclipseShuffle.shares(splitArtists(t.artist), splitArtists(cur.artist)) ? null : t;
}

function shuffleStyle() {
  return window.EclipseShuffle.style(localStorage.getItem('eclipse_shuffle_style'));
}

function shuffleSkips() {
  try { const s = JSON.parse(localStorage.getItem('eclipse_shuffle_skips') || '{}'); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch (e) { return {}; }
}

// what shuffle knows about a song (audio/smart-shuffle.js)
function shuffleFacts(tracks) {
  const listens = window.EclipseEncore && window.EclipseEncore.recentPlays ? window.EclipseEncore.recentPlays() : new Map();
  const skips = shuffleSkips();
  const liked = new Set((state.favorites || []).map(getTrackCanonicalId));
  const heard = new Map((state.history || []).filter((t) => t && t.playedAt).reverse().map((t) => [getTrackCanonicalId(t), new Date(t.playedAt).getTime() || 0]));
  return tracks.map((t) => {
    const key = getTrackCanonicalId(t);
    const l = listens.get(key);
    return { artists: splitArtists(t.artist), plays: l ? l.plays : 0, lastAt: Math.max(heard.get(key) || 0, l ? l.lastAt : 0), skips: window.EclipseShuffle.skipsOf(skips, key), liked: liked.has(key) };
  });
}

// a song of the queue that hasn't played in this round, never the one playing
function chooseShuffleTrack() {
  const q = state.queue;
  const cur = q[state.queueIndex];
  const played = shuffleBag.queue === q ? shuffleBag.played : new Set();
  let pool = q.filter((t, i) => i !== state.queueIndex && !played.has(t) && !isBlocked(t));
  if (!pool.length) pool = q.filter((t, i) => i !== state.queueIndex && !isBlocked(t));
  // everything else is blocked: the queue still moves on
  if (!pool.length) pool = q.filter((t, i) => i !== state.queueIndex);
  const before = [cur, ...(state.playHistory || []).slice(-3).reverse().filter((t) => t !== cur)].filter(Boolean);
  const i = window.EclipseShuffle.pick(shuffleFacts(pool), { mode: shuffleStyle(), recent: before.map((t) => splitArtists(t.artist)) });
  return pool[i] || null;
}

// Next pressed soon after a song began: shuffle brings it later from now on; heard to the end, a skip is forgiven
function noteShuffleSkip() {
  const t = state.currentTrack;
  const a = el.nativeAudio;
  if (!t || !a) return;
  const S = window.EclipseShuffle;
  const key = getTrackCanonicalId(t);
  const store = shuffleSkips();
  let next = store;
  if (state._isNaturalEnding) next = S.forgive(store, key);
  else if (S.isSkip(a.currentTime || 0, a.duration || t.duration || 0)) next = S.addSkip(store, key);
  if (next !== store) { try { localStorage.setItem('eclipse_shuffle_skips', JSON.stringify(next)); } catch (e) {} }
}

// With repeat off, the queue plays once: true while the last song of it plays (with shuffle on, the last
// one not heard yet). Repeat 'all' starts over instead, My Wave keeps adding songs, and without a connection the
// songs saved on the phone follow (modules/offline-play.js).
function queueFinished() {
  const q = state.queue;
  if (state.repeatMode !== 'off' || state.myWaveActive || !q.length) return false;
  return queueAtEnd() && !offlineNextSong();
}

// the same whatever repeat says: the sleep timer's "End of queue" stops here
function queueAtEnd() {
  const q = state.queue;
  // blocked songs are never played, so they can't be what is left
  if (!state.isShuffle) return q.slice(state.queueIndex + 1).every(isBlocked);
  if (shuffleBag.next.some(t => q.indexOf(t) >= 0 && t !== q[state.queueIndex])) return false;
  const played = shuffleBag.queue === q ? shuffleBag.played : new Set();
  return q.every((t, i) => i === state.queueIndex || played.has(t) || isBlocked(t));
}

function recordPlayedIndex(idx) {
  if (typeof idx !== 'number' || idx < 0) return;
  const h = state.queueHistory;
  if (h[h.length - 1] !== idx) h.push(idx);
  if (h.length > 200) h.shift();
}

function playNext() {
  advancing = true;
  try { playNextSong(); } finally { advancing = false; }
}

function playNextSong() {
  if (state.queue.length === 0) return;
  noteShuffleSkip();
  if (playNextOffline()) return; // no connection: the songs on this phone (modules/offline-play.js)

  if (!state._isNaturalEnding && state.myWaveActive && state.currentTrack) {
    const cur = (el.nativeAudio && typeof el.nativeAudio.currentTime === 'number') ? el.nativeAudio.currentTime : 0;
    if (cur < 12 && typeof recordWaveSkip === 'function') {
      recordWaveSkip(state.currentTrack);
      state._skipRecordedFor = (typeof getTrackCanonicalId === 'function' ? getTrackCanonicalId(state.currentTrack) : '') || state.currentTrack.id;
    }
  }

  if (state.isShuffle) {
    const nextIdx = pickShuffleIndex();
    state.queueIndex = nextIdx;
    recordPlayedIndex(nextIdx);
    playTrack(state.queue[nextIdx]);
    return;
  }

  let nextIdx = state.queueIndex + 1;
  while (nextIdx < state.queue.length && isBlocked(state.queue[nextIdx])) nextIdx++;
  if (nextIdx >= state.queue.length) {
    if (state.myWaveActive && typeof extendMyWaveQueue === 'function') {
      const tok = state.loadToken;
      setTrackLoading(true); // the next songs are still being picked
      const done = () => { if (tok === state.loadToken) setTrackLoading(false); };
      extendMyWaveQueue().then(added => {
        if (added && tok === state.loadToken && state.queueIndex + 1 < state.queue.length) {
          playNext();
        } else done();
      }, done);
      return;
    }
    nextIdx = 0;
    while (nextIdx < state.queueIndex && isBlocked(state.queue[nextIdx])) nextIdx++;
  }
  if (shuffleBag.next.length) shuffleBag.next = shuffleBag.next.filter(t => t !== state.queue[nextIdx]);
  state.queueIndex = nextIdx;
  recordPlayedIndex(nextIdx);
  playTrack(state.queue[nextIdx]);

  // "End of queue" on the sleep timer: My Wave stops adding songs, or the end would never come
  if (state.myWaveActive && !(state.sleepTimer && state.sleepTimer.mode === 'queue') && state.queueIndex >= state.queue.length - 3 && typeof extendMyWaveQueue === 'function') {
    extendMyWaveQueue();
  }
}

function playPrev() {
  if (el.nativeAudio && el.nativeAudio.currentTime > 3) {
    el.nativeAudio.currentTime = 0;
    return;
  }
  {
    const h = state.playHistory || [];
    if (h.length) {
      const prev = h.pop();
      navigatingBack = true;
      try { playTrack(prev); } finally { navigatingBack = false; }
      // the copy that played, not the first one with that id
      const prevIdx = queueIndexOf(prev, state.queueIndex - 1);
      if (prevIdx !== -1) state.queueIndex = prevIdx;
      return;
    }
  }
  if (state.queue.length === 0) return;

  const h = state.queueHistory;
  if (h.length > 1) {
    h.pop();
    const prevIdx = h[h.length - 1];
    if (prevIdx >= 0 && prevIdx < state.queue.length) {
      state.queueIndex = prevIdx;
      playTrack(state.queue[prevIdx]);
      return;
    }
    h.push(state.queueIndex);
  }

  let prevIdx = state.queueIndex - 1;
  if (prevIdx < 0) prevIdx = state.queue.length - 1;
  state.queueIndex = prevIdx;
  state.queueHistory = [prevIdx];
  playTrack(state.queue[prevIdx]);
}

function updateScrubberPositionFromEvent(e) {
  if (!el.scrubberTrack) return 0;
  const rect = el.scrubberTrack.getBoundingClientRect();
  const padLeft = 5.5;
  const trackWidth = rect.width - 2 * padLeft;
  let pos = trackWidth > 0 ? (e.clientX - rect.left - padLeft) / trackWidth : 0;
  pos = Math.max(0, Math.min(1, pos));
  const dur = (el.nativeAudio && Number.isFinite(el.nativeAudio.duration) && el.nativeAudio.duration > 0)
    ? el.nativeAudio.duration
    : (state.currentTrack && Number.isFinite(state.currentTrack.duration) ? state.currentTrack.duration : 0);
  const targetTime = pos * dur;

  state.scrubberDragTargetTime = targetTime;
  if (el.timeCurrent) el.timeCurrent.textContent = formatDuration(targetTime);
  return targetTime;
}

function updateFade(el) {
  if (!el) return;
  el.classList.toggle('fade-top', el.scrollTop > 4);
  el.classList.toggle('fade-bottom', el.scrollTop + el.clientHeight < el.scrollHeight - 4);
}

function normalizeMatchText(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function bindHorizontalWheel(row) {
  if (!row || row._wheelBound) return;
  row._wheelBound = true;
  row.addEventListener('wheel', (e) => wheelRowSideways(row, e), { passive: false });

  row.addEventListener('scroll', () => updateRowFade(row), { passive: true });
  fadeRows.add(row);
  updateRowFade(row);
}

// A source that answered late: its songs go below the ones already shown, so no row moves under a finger
async function addLateSearchResults(searchUrl, searchToken) {
  try {
    const data = await (await fetch(`${searchUrl}&wait=1`)).json();
    if (state.searchToken !== searchToken || !data.success || !Array.isArray(data.tracks)) return;
    const shown = new Set(state.searchResults.map((t) => getTrackCanonicalId(t)));
    const late = data.tracks.filter((t) => !shown.has(getTrackCanonicalId(t)));
    if (!late.length) return;
    state.searchResults = state.searchResults.concat(late);
    if (el.searchTracksList) renderTracks(el.searchTracksList, state.searchResults, 'search');
  } catch (e) {
    console.warn('Search: the slower sources did not answer', e);
  }
}

async function performSearch(query) {
  if (!query || !query.trim()) return;
  closeSearchSuggest();
  // a shared playlist link pasted into the search bar adds the playlist
  if (window.EclipseShare && window.EclipseShare.payloadFrom(query)) {
    if (el.searchInput) { el.searchInput.value = ''; el.searchInput.blur(); }
    if (el.searchClearBtn) el.searchClearBtn.classList.add('hidden');
    importSharedPlaylist(query);
    return;
  }

  const searchToken = (state.searchToken || 0) + 1;
  state.searchToken = searchToken;

  state.searchQuery = query.trim().toLowerCase();
  switchView('discover');

  if (el.discoverEmpty) el.discoverEmpty.classList.add('hidden');
  if (el.searchResultsContainer) el.searchResultsContainer.classList.remove('hidden');
  if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();

  const artistCardContainer = document.getElementById('search-artist-card-container');
  if (artistCardContainer) artistCardContainer.innerHTML = '';

  const albumsContainer = document.getElementById('search-albums-container');
  if (albumsContainer) albumsContainer.innerHTML = '';

  const trimmedQuery = query.trim();
  if (getAdv('albums', true) && trimmedQuery.length >= 3) {
    fetchAlbumsForSearch(trimmedQuery, searchToken);
  }

  if (el.searchTracksList) {
    el.searchTracksList.innerHTML = `<div class="m3-loader-container" style="display: flex; justify-content: center; align-items: center; padding: 64px 0; width: 100%;">
      <svg class="g-spinner" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>
    </div>`;
  }

  try {
    if (!navigator.onLine) {
      if (el.searchTracksList) el.searchTracksList.innerHTML = `<div class="empty-hint" data-i18n>Offline: connect to the internet to search new tracks</div>`;
      return;
    }
    const searchUrl = `http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(state.searchQuery)}&platform=${state.searchAll ? 'all&limit=40' : `${state.platform}&limit=20`}`;
    const res = await fetch(searchUrl);
    const data = await res.json();
    if (state.searchToken !== searchToken) return;

    if (!data.success || !data.tracks) {
      if (state.platform === 'ytmusic') eclipseShowToast(Tm('YouTube Music is unavailable'));
      throw new Error(data.error || 'Failed to load search results');
    }

    state.searchResults = data.tracks;
    if (data.pending) addLateSearchResults(searchUrl, searchToken);

    requestAnimationFrame(() => {
      if (el.searchTracksList) renderTracks(el.searchTracksList, data.tracks, 'search');
    });

    const showArtists = localStorage.getItem('eclipse_search_artists') !== '0';
    const trimmedQuery = query.trim();
    if (showArtists && trimmedQuery.length >= 3) {
      fetchArtistCardForSearch(trimmedQuery, searchToken, data.tracks);
    }
  } catch (err) {
    if (state.searchToken !== searchToken) return;
    console.error('Search error:', err);
    const isOff = !navigator.onLine;
    if (el.searchTracksList) el.searchTracksList.innerHTML = `<div class="empty-hint">${isOff ? '<span data-i18n>Offline: connect to the internet to search new tracks</span>' : `<span data-i18n>Search failed</span>: ${escapeHtml(T(err.message))}`}</div>`;
  }
}

// only what the list shows: with a search typed in, "Select all" took every song and Remove deleted hidden ones
function multiSelectSourceTracks() {
  const fav = multiSel.context === 'favorites';
  const pl = fav ? null : state.playlists.find(p => p.id === state.currentPlaylistId);
  const all = fav ? state.favorites : (pl ? (pl.tracks || []) : []);
  const input = fav ? el.favoritesSearchInput : el.playlistSearchInput;
  const query = input ? normalizeSearch(input.value) : '';
  return query ? all.filter(t => matchesTrackQuery(t, query)) : all;
}

function renderTracks(container, tracks, context = 'search') {
  if (!container) return;
  
  // lists inside the drawer scroll the drawer pane, everything else scrolls the main column
  const scrollParent = container.closest('.drawer-pane') || document.querySelector('.main-content');
  if (container._vScrollHandler && scrollParent) {
    scrollParent.removeEventListener('scroll', container._vScrollHandler);
  }
  
  container.innerHTML = '';
  
  if (!tracks || tracks.length === 0) {
    container.style.paddingTop = '0px';
    container.style.paddingBottom = '0px';
    const emptyMessages = {
      search: 'No matching tracks. Try a different search',
      favorites: 'No favourites yet. Use the heart on a track to save it',
      playlist: 'This playlist is empty',
      local: 'Your library is empty. Add some music to get started',
      queue: 'Queue is empty. Play a track to start.'
    };
    container.innerHTML = `<div class="empty-hint" data-i18n>${emptyMessages[context] || 'No tracks to show'}</div>`;
    return;
  }

  // the real row height, measured once rows exist: the list used a fixed 64px while phone rows are taller
  // (about 69px), so every time the visible slice moved the padding above it was off and the rows jumped
  let itemHeight = container._rowH || 64;
  const overscan = 15;
  
  function renderChunk() {
    if (!scrollParent || container._isDraggingReorder) return;
    const parentRect = scrollParent.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const relativeTop = containerRect.top - parentRect.top + scrollParent.scrollTop;
    
    const visibleTop = Math.max(0, scrollParent.scrollTop - relativeTop);
    let startIndex = Math.floor(visibleTop / itemHeight) - overscan;
    let endIndex = Math.ceil((visibleTop + scrollParent.clientHeight) / itemHeight) + overscan;
    
    startIndex = Math.floor(startIndex / 5) * 5;
    endIndex = Math.ceil(endIndex / 5) * 5;
    
    startIndex = Math.max(0, startIndex);
    endIndex = Math.min(tracks.length, endIndex);
    
    if (container._lastStartIndex === startIndex && container._lastEndIndex === endIndex) return;
    
    const prevStart = container._lastStartIndex;
    const prevEnd = container._lastEndIndex;
    container._lastStartIndex = startIndex;
    container._lastEndIndex = endIndex;

    const currentCanonicalId = state.currentTrack ? getTrackCanonicalId(state.currentTrack) : '';
    const makeRows = ([from, to]) => {
      const fragment = document.createDocumentFragment();
      for (let idx = from; idx < to; idx++) {
        const row = createTrackRow(tracks[idx], idx, currentCanonicalId, context, tracks, container);
        if (container._hasInitialRendered) row.style.animation = 'none';
        fragment.appendChild(row);
      }
      return fragment;
    };
    // only the rows that left the window go and only the new ones are made: wiping and rebuilding all ~45 rows
    // every few rows cost 50+ ms frames on phones and took away the row under the finger, so a drag stuttered
    // or stopped now and then
    const edit = virtualSliceEdit(prevStart, prevEnd, startIndex, endIndex, container.children.length);
    if (edit.full) {
      container.innerHTML = '';
      container.appendChild(makeRows([startIndex, endIndex]));
    } else {
      for (let i = 0; i < edit.dropFront; i++) container.firstElementChild.remove();
      for (let i = 0; i < edit.dropBack; i++) container.lastElementChild.remove();
      if (edit.addFront[1] > edit.addFront[0]) container.insertBefore(makeRows(edit.addFront), container.firstChild);
      if (edit.addBack[1] > edit.addBack[0]) container.appendChild(makeRows(edit.addBack));
    }
    container.style.paddingTop = `${startIndex * itemHeight}px`;
    container.style.paddingBottom = `${(tracks.length - endIndex) * itemHeight}px`;
    container._hasInitialRendered = true;
    const rows = container.children;
    if (rows.length >= 2) {
      const step = rows[1].offsetTop - rows[0].offsetTop;
      if (step > 20 && Math.abs(step - itemHeight) >= 1) {
        itemHeight = step;
        container._rowH = step;
        // keep the same rows on screen, now with padding of the right size
        container.style.paddingTop = `${startIndex * itemHeight}px`;
        container.style.paddingBottom = `${(tracks.length - endIndex) * itemHeight}px`;
      }
    }
    highlightPlayingRow();
  }
  
  container._vScrollHandler = () => {
    if (!container._ticking) {
      window.requestAnimationFrame(() => {
        renderChunk();
        container._ticking = false;
      });
      container._ticking = true;
    }
  };
  
  if (scrollParent) {
     scrollParent.addEventListener('scroll', container._vScrollHandler, { passive: true });
  }
  
  container._hasInitialRendered = false;
  container._lastStartIndex = -1;
  container._lastEndIndex = -1;
  renderChunk();
}

// What a virtual list must change when its window of rows moves from [prevStart, prevEnd) to [start, end):
// rows to drop at each end and index ranges to add before/after the rows kept. full = start over (no overlap,
// first draw, or the rows on the page no longer match the window).
function virtualSliceEdit(prevStart, prevEnd, start, end, rowCount) {
  const overlap = prevStart >= 0 && prevEnd > prevStart && rowCount === prevEnd - prevStart
    && start < prevEnd && end > prevStart;
  if (!overlap) return { full: true, dropFront: 0, dropBack: 0, addFront: [start, start], addBack: [end, end] };
  return {
    full: false,
    dropFront: Math.max(0, start - prevStart),
    dropBack: Math.max(0, prevEnd - end),
    addFront: [start, Math.max(start, Math.min(prevStart, end))],
    addBack: [Math.min(end, Math.max(prevEnd, start)), end],
  };
}

// the YouTube video a track plays, for tracks saved before they kept their artist's channel (artistId)
function trackVideoId(track) {
  const m = String((track && track.url) || '').match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/);
  if (m) return m[1];
  return track && track.platform === 'youtube' && /^[\w-]{11}$/.test(String(track.id || '')) ? track.id : '';
}

function sortTracksFor(kind, tracks) {
  return sortTracks(tracks, getTrackSortMode(kind));
}

function renderHistoryView() {
  if (el.historyTracksList) renderTracks(el.historyTracksList, state.history, 'history');
}

function updateQueueBadge() {
  window.dispatchEvent(new Event('eclipse:queue'));
  if (el.queueCount) { el.queueCount.textContent = state.queue.length; el.queueCount.style.display = state.queue.length ? 'inline-block' : 'none'; }
  scheduleQueueSave();
  // an open queue list kept showing the old order after Play next / Add to queue
  if (!queueRerender && (state.currentView === 'queue' || (state.isRightPanelOpen && state.drawerTab === 'queue'))) {
    queueRerender = requestAnimationFrame(() => {
      queueRerender = 0;
      const list = el.queueTracksList;
      // a plain skip keeps the same queue (the row highlight follows on its own); only redraw when it changed
      if (list && (list._renderedQueue !== state.queue || list._renderedLen !== state.queue.length)) renderQueueView();
    });
  }
}

function renderQueueView() {
  if (!el.queueTracksList) return;
  renderTracks(el.queueTracksList, state.queue, 'queue');
  el.queueTracksList._renderedQueue = state.queue;
  el.queueTracksList._renderedLen = state.queue.length;
}

function trackYoutubeId(track) {
  if (!track) return '';
  const p = String(track.platform || '').toLowerCase();
  if (p === 'local' || p === 'soundcloud' || p === 'sc') return '';
  const m = String(track.url || track.videoId || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return m[1];
  if (/^[\w-]{11}$/.test(String(track.videoId || ''))) return track.videoId;
  if ((p === 'youtube' || p === 'ytmusic' || p === 'yt' || (!p && !track.url)) && /^[\w-]{11}$/.test(String(track.id || ''))) return String(track.id);
  return '';
}

function switchView(viewName) {
  // the queue lives in the drawer now, not in its own page
  if (viewName === 'queue') { openPanelDrawer('queue'); return; }
  state.currentView = viewName;
  if (multiSel.active) {
    const keep = (viewName === 'playlist-detail' && multiSel.context === 'playlist') || (viewName === 'favorites' && multiSel.context === 'favorites');
    if (!keep) exitMultiSelect(false);
  }

  requestAnimationFrame(() => {
    document.querySelectorAll('.no-enter-anim').forEach(c => c.classList.remove('no-enter-anim'));
    [el.viewDiscover, el.viewFavorites, el.viewAlbums, document.getElementById('view-artists'), el.viewLocal, el.viewHistory, el.viewQueue, el.viewPlaylistDetail, el.viewAlbum, el.viewArtist, el.viewSettings].forEach(v => {
      if (v) v.classList.remove('active');
    });

      [el.navDiscover, el.navFavorites, el.navAlbums, document.getElementById('nav-artists'), el.navLocal, el.navHistory, el.navQueue, el.navSettings].forEach(n => {
        if (n) n.classList.remove('active');
      });

        if (viewName === 'discover') {
          if (el.viewDiscover) el.viewDiscover.classList.add('active');
          if (el.navDiscover) el.navDiscover.classList.add('active');
          loadForYou();
          if (isSpotifyHome()) renderSpotifyHome();
          renderQuickResume();
        } else if (viewName === 'favorites') {
          if (el.viewFavorites) el.viewFavorites.classList.add('active');
          if (el.navFavorites) el.navFavorites.classList.add('active');
          eclipseRenderFavoritesView();
          refreshLibraryHub();
        } else if (viewName === 'albums') {
          if (el.viewAlbums) el.viewAlbums.classList.add('active');
          if (el.navAlbums) el.navAlbums.classList.add('active');
          renderSavedAlbums();
        } else if (viewName === 'artists') {
          const v = document.getElementById('view-artists');
          const n = document.getElementById('nav-artists');
          if (v) v.classList.add('active');
          if (n) n.classList.add('active');
          renderArtistsTab();
        } else if (viewName === 'local') {
          if (el.viewLocal) el.viewLocal.classList.add('active');
          if (el.navLocal) el.navLocal.classList.add('active');
          renderLocalView().then(() => scanPhoneSongs()).then(() => fillLocalSongs());
        } else if (viewName === 'history') {
          if (el.viewHistory) el.viewHistory.classList.add('active');
          if (el.navHistory) el.navHistory.classList.add('active');
          renderHistoryView();
        } else if (viewName === 'queue') {
          if (el.viewQueue) el.viewQueue.classList.add('active');
          if (el.navQueue) el.navQueue.classList.add('active');
          renderQueueView();
        } else if (viewName === 'playlist-detail') {
          if (el.viewPlaylistDetail) el.viewPlaylistDetail.classList.add('active');
        } else if (viewName === 'album') {
          if (el.viewAlbum) el.viewAlbum.classList.add('active');
        } else if (viewName === 'artist') {
          if (el.viewArtist) el.viewArtist.classList.add('active');
        } else if (viewName === 'settings') {
          if (el.viewSettings) el.viewSettings.classList.add('active');
          if (el.navSettings) el.navSettings.classList.add('active');
          enterSettings();
          renderBlockedSettings(); // a linked device may have changed it
          updateOfflineStorageUI();
          updateMusicFolderUI();
updateDownloadFolderUI();
updateDownloadCaptionPath();
          checkToolsStatus(false);
        }

        updateNavIndicator(true);

        highlightPlayingRow();
        if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();
        updateFxVisibility();
  });
}

function setPlayPauseState(playing, animate = true) {
  const btn = el.btnPlayPause;
  const tvkBtn = document.getElementById('btn-tvk-play');

  const tvkPlay = document.getElementById('tvk-play-icon');
  const tvkPause = document.getElementById('tvk-pause-icon');
  if (tvkPlay && tvkPlay.getAnimations) {
    try { tvkPlay.getAnimations().forEach(a => a.cancel()); } catch (e) {}
  }
  if (tvkPause && tvkPause.getAnimations) {
    try { tvkPause.getAnimations().forEach(a => a.cancel()); } catch (e) {}
  }
  if (el.playIcon && el.playIcon.getAnimations) {
    try { el.playIcon.getAnimations().forEach(a => a.cancel()); } catch (e) {}
  }
  if (el.pauseIcon && el.pauseIcon.getAnimations) {
    try { el.pauseIcon.getAnimations().forEach(a => a.cancel()); } catch (e) {}
  }

  if (tvkBtn) {
    const isTvkPlaying = tvkBtn.classList.contains('playing');
    if (tvkBtn._morphAnim) {
      try { tvkBtn._morphAnim.cancel(); } catch (e) {}
      tvkBtn._morphAnim = null;
    }
    const H = 56;
    const pausedW = H;
    const pausedR = H / 2;
    const playingW = Math.round(H * 1.39);
    const playingR = 20;

    tvkBtn.classList.toggle('playing', !!playing);

    if (animate && isTvkPlaying !== !!playing) {
      const cs = window.getComputedStyle(tvkBtn);
      const curW = parseFloat(cs.width) || (isTvkPlaying ? playingW : pausedW);
      const curR = parseFloat(cs.borderRadius) || (isTvkPlaying ? playingR : pausedR);

      const targetW = playing ? playingW : pausedW;
      const targetR = playing ? playingR : pausedR;
      const mid1W = playing ? targetW * 1.10 : targetW * 0.90;
      const mid2W = playing ? targetW * 0.97 : targetW * 1.03;

      const keyframes = [
        { width: `${curW}px`, borderRadius: `${curR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
        { width: `${mid1W}px`, borderRadius: `${targetR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', offset: 0.45 },
        { width: `${mid2W}px`, borderRadius: `${targetR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', offset: 0.72 },
        { width: `${targetW}px`, borderRadius: `${targetR}px`, offset: 1 }
      ];

      tvkBtn._morphAnim = tvkBtn.animate(keyframes, { duration: 340, easing: 'linear' });
    }
  }

  if (!btn) return;
  const isCurrentlyPlaying = btn.classList.contains('playing');
  if (btn._morphAnim) {
    try { btn._morphAnim.cancel(); } catch (e) {}
    btn._morphAnim = null;
  }

  const H = 48;
  const pausedW = H;
  const pausedR = H / 2;
  const playingW = Math.round(H * 1.45);
  const playingR = Math.round(H * 0.38);

  btn.classList.toggle('playing', !!playing);

  if (animate && isCurrentlyPlaying !== !!playing) {
    const cs = window.getComputedStyle(btn);
    const curW = parseFloat(cs.width) || (isCurrentlyPlaying ? playingW : pausedW);
    const curR = parseFloat(cs.borderRadius) || (isCurrentlyPlaying ? playingR : pausedR);

    const targetW = playing ? playingW : pausedW;
    const targetR = playing ? playingR : pausedR;
    const mid1W = playing ? targetW * 1.10 : targetW * 0.90;
    const mid2W = playing ? targetW * 0.97 : targetW * 1.03;

    const keyframes = [
      { width: `${curW}px`, borderRadius: `${curR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { width: `${mid1W}px`, borderRadius: `${targetR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', offset: 0.45 },
      { width: `${mid2W}px`, borderRadius: `${targetR}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', offset: 0.72 },
      { width: `${targetW}px`, borderRadius: `${targetR}px`, offset: 1 }
    ];

    btn._morphAnim = btn.animate(keyframes, { duration: 340, easing: 'linear' });
  }
}

function updatePlayPauseButton(isPlaying, isBuffering = false) {
  const actuallyPlaying = !!(isPlaying || (el.nativeAudio && !el.nativeAudio.paused && !el.nativeAudio.ended));
  const tvkBtn = document.getElementById('btn-tvk-play');
  const tvkPlayIcon = document.getElementById('tvk-play-icon');
  const tvkPauseIcon = document.getElementById('tvk-pause-icon');
  const tvkPlaySpinner = document.getElementById('tvk-play-spinner');
  if (tvkBtn) {
    if (isBuffering) {
      tvkBtn.classList.add('buffering');
      if (tvkPlaySpinner) tvkPlaySpinner.classList.remove('hidden');
      if (tvkPlayIcon) tvkPlayIcon.classList.add('hidden');
      if (tvkPauseIcon) tvkPauseIcon.classList.add('hidden');
    } else {
      tvkBtn.classList.remove('buffering');
      if (tvkPlaySpinner) tvkPlaySpinner.classList.add('hidden');
      if (tvkPlayIcon) tvkPlayIcon.classList.remove('hidden');
      if (tvkPauseIcon) tvkPauseIcon.classList.remove('hidden');
    }
  }
  if (isBuffering) {
    if (el.btnPlayPause) el.btnPlayPause.classList.add('buffering');
    if (el.playbarSpinner) el.playbarSpinner.classList.remove('hidden');
    if (el.playIcon) el.playIcon.classList.add('hidden');
    if (el.pauseIcon) el.pauseIcon.classList.add('hidden');
    setPlayPauseState(true, true);
  } else {
    if (el.btnPlayPause) el.btnPlayPause.classList.remove('buffering');
    if (el.playbarSpinner) el.playbarSpinner.classList.add('hidden');
    if (el.playIcon) el.playIcon.classList.remove('hidden');
    if (el.pauseIcon) el.pauseIcon.classList.remove('hidden');
    setPlayPauseState(actuallyPlaying, true);
  }
}

function formatDuration(sec) {
  if (!sec || isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function syncDrawerUI() {
  const open = state.isRightPanelOpen;
  if (open && !animationFrameId) { hasDrawnPausedFrame = false; startVisualizers(); }
  if (el.rightPanel) el.rightPanel.classList.toggle('hidden', !open);
  drawerTabs.forEach(t => t.classList.toggle('active', t.dataset.drawerTab === state.drawerTab));
  const now = document.getElementById('drawer-now');
  const queue = document.getElementById('drawer-queue');
  if (now) now.classList.toggle('hidden', state.drawerTab !== 'now');
  if (queue) queue.classList.toggle('hidden', state.drawerTab !== 'queue');
  if (document.body) document.body.classList.toggle('np-queue', open && state.drawerTab === 'queue'); // the list keeps its shade over a clip
  if (el.btnToggleLyricsPanel) el.btnToggleLyricsPanel.classList.toggle('active', open && state.drawerTab === 'now');
  if (btnToggleQueue) btnToggleQueue.classList.toggle('active', open && state.drawerTab === 'queue');
}

function openPanelDrawer(tab) {
  state.drawerTab = tab || state.drawerTab;
  state.isRightPanelOpen = true;
  if (state.drawerTab === 'queue') renderQueueView();
  syncDrawerUI();
  setTimeout(resizeCanvases, 150);
}

function closePanelDrawer() {
  state.isRightPanelOpen = false;
  syncDrawerUI();
}

function togglePanelDrawer(tab) {
  if (state.isRightPanelOpen && state.drawerTab === tab) closePanelDrawer(); else openPanelDrawer(tab);
}

function setPlatform(platform, triggerSearch = true) {
  if (!['all', 'youtube', 'ytmusic', 'soundcloud'].includes(platform)) platform = 'all';
  // "all" is only a way to search: everything else that asks for a platform (imports, song matching, tracks saved
  // without one) goes on with YouTube
  state.searchAll = platform === 'all';
  state.platform = state.searchAll ? 'youtube' : platform;
  localStorage.setItem('eclipse_platform', platform);

  if (el.platformAll) el.platformAll.classList.toggle('active', platform === 'all');
  if (el.platformYt) el.platformYt.classList.toggle('active', platform === 'youtube');
  if (el.platformYtm) el.platformYtm.classList.toggle('active', platform === 'ytmusic');
  if (el.platformSc) el.platformSc.classList.toggle('active', platform === 'soundcloud');

  const select = document.getElementById('select-engine-api');
  if (select) select.value = platform;
  const label = document.getElementById('engine-api-label');
  const nameMap = { all: 'All sources', youtube: 'YouTube', ytmusic: 'YouTube Music', soundcloud: 'SoundCloud' };
  if (label) I18N.text(label, nameMap[platform]);
  const menu = document.getElementById('engine-api-menu');
  if (menu) {
    menu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.classList.toggle('selected', opt.dataset.value === platform);
    });
  }

  if (triggerSearch && el.searchInput && el.searchInput.value.trim()) {
    performSearch(el.searchInput.value);
  }
}

function setShuffle(on) {
  state.isShuffle = !!on;
  localStorage.setItem('eclipse_shuffle', state.isShuffle ? '1' : '0');
  if (el.btnShuffle) el.btnShuffle.classList.toggle('active', state.isShuffle);
  if (el.btnTvkShuffle) {
    el.btnTvkShuffle.classList.toggle('active', state.isShuffle);
    el.btnTvkShuffle.setAttribute('aria-pressed', String(state.isShuffle));
  }
  window.dispatchEvent(new Event('eclipse:modes')); // the phone's lock-screen / Dynamic Island buttons follow
}

function setRepeatMode(mode) {
  state.repeatMode = REPEAT_TITLES[mode] ? mode : 'off';
  state.isRepeat = state.repeatMode === 'one';
  if (state.isRepeat && window.EclipseRepeatN) window.EclipseRepeatN.clear();
  updateLoopUI(); // the Repeat tab shows the same choice
  localStorage.setItem('eclipse_repeat', ({ off: '0', all: 'all', one: '1' })[state.repeatMode]);
  if (el.btnRepeat) {
    el.btnRepeat.classList.toggle('active', state.repeatMode !== 'off');
    el.btnRepeat.classList.toggle('repeat-one', state.isRepeat);
    I18N.attr(el.btnRepeat, 'title', REPEAT_TITLES[state.repeatMode]);
    I18N.attr(el.btnRepeat, 'aria-label', REPEAT_TITLES[state.repeatMode]);
  }
  if (el.btnTvkRepeat) {
    el.btnTvkRepeat.classList.toggle('active', state.repeatMode !== 'off');
    el.btnTvkRepeat.classList.toggle('repeat-one', state.isRepeat);
    I18N.attr(el.btnTvkRepeat, 'title', REPEAT_TITLES[state.repeatMode]);
    I18N.attr(el.btnTvkRepeat, 'aria-label', REPEAT_TITLES[state.repeatMode]);
    el.btnTvkRepeat.setAttribute('aria-pressed', String(state.repeatMode !== 'off'));
  }
  window.dispatchEvent(new Event('eclipse:modes'));
}

function init10BandEqUI() {
  if (!el.eqBands) return;

  el.eqBands.innerHTML = '';
  const currentBands = state.audioSettings.eqBands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  EQ_BAND_LABELS.forEach((freqLabel, i) => {
    const col = document.createElement('div');
    col.className = 'eq-band';

    const valSpan = document.createElement('span');
    valSpan.className = 'eq-band-val';
    const initialVal = currentBands[i] !== undefined ? currentBands[i] : 0;
    valSpan.textContent = `${initialVal > 0 ? '+' : ''}${initialVal} dB`;

    const sliderBox = document.createElement('div');
    sliderBox.className = 'eq-slider-box';

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'eq-band-range';
    input.min = '-12';
    input.max = '12';
    input.step = '1';
    input.value = String(initialVal);
    sliderBox.appendChild(input);

    const freqSpan = document.createElement('span');
    freqSpan.className = 'eq-band-freq';
    freqSpan.textContent = freqLabel;

    input.addEventListener('input', (e) => {
      initAudioContext();
      const val = parseInt(e.target.value, 10);
      if (!Array.isArray(state.audioSettings.eqBands)) {
        state.audioSettings.eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
      state.audioSettings.eqBands[i] = val;
      valSpan.textContent = `${val > 0 ? '+' : ''}${val} dB`;
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });

    input.addEventListener('dblclick', () => {
      initAudioContext();
      input.value = '0';
      if (!Array.isArray(state.audioSettings.eqBands)) {
        state.audioSettings.eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
      state.audioSettings.eqBands[i] = 0;
      valSpan.textContent = '0 dB';
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });

    col.appendChild(valSpan);
    col.appendChild(sliderBox);
    col.appendChild(freqSpan);
    el.eqBands.appendChild(col);
  });

  if (el.btnResetEqBands) {
    el.btnResetEqBands.addEventListener('click', () => {
      initAudioContext();
      state.audioSettings.eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      const inputs = el.eqBands.querySelectorAll('.eq-band-range');
      const valLabels = el.eqBands.querySelectorAll('.eq-band-val');
      inputs.forEach((input, i) => {
        input.value = '0';
        if (valLabels[i]) valLabels[i].textContent = '0 dB';
      });
      state.activePresetId = null;
      applyAudioSettings();
      renderPresets();
    });
  }
}

function applySearchPos(pos) {
  if (!['left', 'middle', 'right'].includes(pos)) pos = 'middle';
  const topNav = document.querySelector('.top-nav');
  if (topNav) {
    topNav.classList.remove('search-pos-left', 'search-pos-middle', 'search-pos-right');
    topNav.classList.add(`search-pos-${pos}`);
  }
  const select = document.getElementById('select-search-pos');
  if (select) select.value = pos;
  const label = document.getElementById('search-pos-label');
  if (label) I18N.text(label, pos.charAt(0).toUpperCase() + pos.slice(1));
  const menu = document.getElementById('search-pos-menu');
  if (menu) {
    menu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.classList.toggle('selected', opt.dataset.value === pos);
    });
  }
}

function updateCustomBg() {
  const bgUrl = localStorage.getItem('eclipse_bg_url') || '';
  const opacityVal = parseInt(localStorage.getItem('eclipse_bg_opacity') ?? '100', 10);
  let blurVal = parseInt(localStorage.getItem('eclipse_bg_blur') ?? '0', 10);
  const isVideo = /\.(mp4|webm)($|\?)/i.test(bgUrl);
  document.body.classList.toggle('has-video-bg', isVideo && !!bgUrl);

  if (sliderBgOpacity) sliderBgOpacity.value = opacityVal;
  if (valBgOpacity) valBgOpacity.textContent = `${opacityVal}%`;
  if (sliderBgBlur) sliderBgBlur.value = blurVal;
  if (valBgBlur) valBgBlur.textContent = `${blurVal}px`;

  const customBg = document.getElementById('custom-bg');
  if (!customBg) return;

  if (!bgUrl) {
    document.body.classList.remove('glass-lite');
    customBg.innerHTML = '';
    customBg.style.display = 'none';
    if (btnRemoveCustomBg) btnRemoveCustomBg.disabled = true;
    syncBgVideoPlayback();
    return;
  }

  if (btnRemoveCustomBg) btnRemoveCustomBg.disabled = false;
  customBg.style.display = 'block';
  customBg.style.opacity = (opacityVal / 100).toString();
  customBg.style.filter = 'none';

  const currentMedia = customBg.firstElementChild;
  const tag = isVideo ? 'VIDEO' : 'IMG';

  if (!currentMedia || currentMedia.tagName !== tag || currentMedia.src !== bgUrl) {
    customBg.innerHTML = '';
    if (isVideo) {
      const vid = document.createElement('video');
      vid.src = bgUrl;
      vid.preload = 'auto';
      vid.autoplay = true;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.disablePictureInPicture = true;
      vid.setAttribute('disableRemotePlayback', '');
      vid.addEventListener('loadedmetadata', () => {
        if (vid.videoWidth * vid.videoHeight > 1920 * 1080 * 1.2) {
          eclipseShowToast(Tm('This background video is larger than 1080p and may stutter. A 1080p file plays smoother.'), 'info');
        }
      }, { once: true });
      vid.play().catch(() => {});
      customBg.appendChild(vid);
    } else {
      const img = document.createElement('img');
      img.src = bgUrl;
      customBg.appendChild(img);
    }
  }

  // Glass over a moving background would re-blur every panel on every frame (~170 MB GPU).
  // "glass-lite" instead blurs the background once and leaves the panels plain see-through.
  const animatedBg = /\.(gif|mp4|webm)($|\?)/i.test(bgUrl);
  const glassLite = animatedBg && getAdv('glass_blur', false);
  document.body.classList.toggle('glass-lite', glassLite);
  if (glassLite) blurVal = Math.max(blurVal, parseInt(localStorage.getItem('eclipse_glass_blur') || '16', 10) || 16);

  const media = customBg.firstElementChild;
  if (media) {
    const q = blurVal > 0 ? 4 : 1;
    media.style.width = `${100 / q}%`;
    media.style.height = `${100 / q}%`;
    media.style.transformOrigin = '0 0';
    media.style.transform = q > 1 ? `scale(${q * 1.06}) translate(-3%, -3%)` : 'none';
    media.style.filter = blurVal > 0 ? `blur(${blurVal / q}px)` : 'none';
  }
  syncBgVideoPlayback();
}

function backgroundActive() { return !!localStorage.getItem('eclipse_bg_url') || getAdv('cover_bg', true); }

function attachDotDrag(dotEl, key) {
  if (!dotEl || !previewBox) return;
  let isDragging = false;

  dotEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    isDragging = true;
    dotEl.setPointerCapture(e.pointerId);
    dotEl.style.cursor = 'grabbing';
    dotEl.focus();
  });

  dotEl.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const rect = previewBox.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    meshCfg[key] = { x, y };
    applyMeshCfg(meshCfg, true);
  });

  const endDrag = (e) => {
    if (isDragging) {
      isDragging = false;
      try { dotEl.releasePointerCapture(e.pointerId); } catch (_) {}
      dotEl.style.cursor = 'grab';
    }
  };
  dotEl.addEventListener('pointerup', endDrag);
  dotEl.addEventListener('pointercancel', endDrag);

  dotEl.addEventListener('keydown', (e) => {
    let dx = 0, dy = 0;
    if (e.key === 'ArrowLeft') dx = -1;
    else if (e.key === 'ArrowRight') dx = 1;
    else if (e.key === 'ArrowUp') dy = -1;
    else if (e.key === 'ArrowDown') dy = 1;
    else return;
    e.preventDefault();
    const cur = meshCfg[key];
    const x = Math.max(0, Math.min(100, cur.x + dx));
    const y = Math.max(0, Math.min(100, cur.y + dy));
    meshCfg[key] = { x, y };
    applyMeshCfg(meshCfg, true);
  });
}

function applyGlass() {
  const on = getAdv('glass_blur', false);
  const px = Math.max(4, Math.min(40, parseInt(localStorage.getItem('eclipse_glass_blur') || '16', 10) || 16));
  document.body.classList.toggle('glass', on);
  document.documentElement.style.setProperty('--glass-blur', `${px}px`);
  if (sliderGlassBlur) sliderGlassBlur.value = px;
  if (valGlassBlur) valGlassBlur.textContent = `${px}px`;
  const strengthRow = document.getElementById('setting-glass-strength');
  if (strengthRow) strengthRow.classList.toggle('is-disabled', !on);
  updateCustomBg();
}

// the English of the names in the settings list, for headings that must follow the language
const SETTINGS_CATS = { integrations: 'Accounts & import', tracks: 'Playback', lyrics: 'Lyrics', video: 'Video & Canvas', theme: 'Colors & background', interface: 'Screen & language', storage: 'Downloads & storage', performance: 'Performance', advanced: 'Advanced', plugins: 'Plugins', about: 'About' };

function settingsCatLabel(cat) {
  const b = document.querySelector(`#settings-nav .settings-nav-btn[data-cat="${cat}"] span`);
  return b ? b.textContent.trim() : '';
}

function settingsScrollTop() {
  let n = settingsView && settingsView.parentElement;
  while (n && n !== document.body) { if (n.scrollTop) n.scrollTop = 0; n = n.parentElement; }
}

function resetCustomStyling() {
  const userCss = localStorage.getItem('eclipse_custom_css') || '';
  if (userCss.trim()) localStorage.setItem('eclipse_custom_css_backup', userCss);
  localStorage.removeItem('eclipse_custom_css');
  customThemes.forEach((t) => { t.enabled = false; });
  if (window.electronAPI && window.electronAPI.disableAllThemes) window.electronAPI.disableAllThemes();
  if (typeof cssEditorInstance !== 'undefined' && cssEditorInstance) cssEditorInstance.setValue('');
  if (window.electronAPI && window.electronAPI.disableAllPlugins) window.electronAPI.disableAllPlugins();
  pluginsCache.forEach((p) => { p.enabled = false; stopPlugin(p, true); });
  renderPluginCards();
  applyCustomStyles();
  renderThemeCards();
  eclipseShowToast(Tm('Custom CSS, themes and plugins reset (Ctrl+Shift+R)'), 'info');
}

function emitPluginEvent(event, data) {
  pluginListeners.filter((l) => l.event === event).forEach((l) => { try { l.cb(data); } catch (e) { reportPluginError(l.file, e); } });
}

function reportPluginError(file, e) {
  console.error('[plugin ' + file + ']', e);
  eclipseShowToast(Tm('Plugin {0} failed: {1}', file, e && e.message ? e.message : e), 'error');
}

function createPluginApi(p) {
  const prefix = `eclipse_plugin_${p.file}_`;
  return {
    plugin: { file: p.file, name: p.name, author: p.author, version: p.version },
    on(event, cb) {
      const l = { event, cb, file: p.file };
      pluginListeners.push(l);
      return () => { const i = pluginListeners.indexOf(l); if (i >= 0) pluginListeners.splice(i, 1); };
    },
    toast: (message, type) => eclipseShowToast(String(message), type || 'info'),
    addStyle(css) {
      const s = document.createElement('style');
      s.dataset.eclipseCustom = 'plugin';
      s.dataset.plugin = p.file;
      s.textContent = css;
      document.head.appendChild(s);
      return () => s.remove();
    },
    storage: {
      get: (k, d) => { const v = localStorage.getItem(prefix + k); return v === null ? d : JSON.parse(v); },
      set: (k, v) => localStorage.setItem(prefix + k, JSON.stringify(v))
    },
    getTrack: () => state.currentTrack,
    isPlaying: () => state.isPlaying,
    audio: () => el.nativeAudio,
    query: (sel) => document.querySelector(sel)
  };
}

function runPlugin(p) {
  if (loadedPlugins.has(p.file)) return;
  try {
    const api = createPluginApi(p);
    const fn = new Function('Eclipse', 'plugin', `${p.code}\n//# sourceURL=eclipse-plugin-${p.file}`);
    const result = fn(api, api.plugin);
    loadedPlugins.set(p.file, { stop: result && typeof result.stop === 'function' ? result.stop : null });
  } catch (e) { reportPluginError(p.file, e); }
}

function stopPlugin(p, silent) {
  const entry = loadedPlugins.get(p.file);
  try { if (entry && entry.stop) entry.stop(); } catch (e) { reportPluginError(p.file, e); }
  for (let i = pluginListeners.length - 1; i >= 0; i--) if (pluginListeners[i].file === p.file) pluginListeners.splice(i, 1);
  document.querySelectorAll(`style[data-plugin="${p.file}"]`).forEach((n) => n.remove());
  const hadStop = !!(entry && entry.stop);
  loadedPlugins.delete(p.file);
  if (!silent && !hadStop) eclipseShowToast(Tm('Restart Eclipse to fully unload "{0}"', p.name), 'info');
}

function renderPluginCards() {
  const list = document.getElementById('plugins-list');
  if (!list) return;
  list.innerHTML = '';
  if (!pluginsCache.length) {
    const empty = document.createElement('div');
    empty.className = 'ct-empty';
    I18N.text(empty, 'No plugins. Put .js files into the plugins folder or click Add.');
    empty.dataset.i18n = '';
    list.appendChild(empty);
    return;
  }
  pluginsCache.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'ct-card plugin-card';
    card.innerHTML = '<div class="ct-info"><div class="ct-name"></div><div class="ct-meta"></div></div><button class="btn-icon-pill ct-remove" title="Delete file" data-i18n-attr="title"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button><button class="effect-switch-btn"><span class="thumb"></span></button>';
    card.querySelector('.ct-name').textContent = `${p.name}${p.version ? ' v' + p.version : ''}`;
    card.querySelector('.ct-meta').textContent = [p.author && `by ${p.author}`, p.description, p.file].filter(Boolean).join(' · ');
    const toggle = card.querySelector('.effect-switch-btn');
    toggle.classList.toggle('active', !!p.enabled);
    toggle.addEventListener('click', () => {
      p.enabled = !p.enabled;
      toggle.classList.toggle('active', p.enabled);
      window.electronAPI.setPluginEnabled(p.file, p.enabled);
      if (p.enabled) runPlugin(p); else stopPlugin(p, false);
    });
    card.querySelector('.ct-remove').addEventListener('click', () => {
      stopPlugin(p, true);
      window.electronAPI.removePlugin(p.file);
      pluginsCache = pluginsCache.filter((x) => x.file !== p.file);
      renderPluginCards();
      eclipseShowToast(Tm('Plugin file deleted'), 'info');
    });
    list.appendChild(card);
  });
}

async function loadPlugins() {
  if (!window.electronAPI || !window.electronAPI.listPlugins) return;
  pluginsCache = await window.electronAPI.listPlugins();
  pluginsCache.filter((p) => p.enabled).forEach(runPlugin);
  renderPluginCards();
}

async function reloadPluginsList() {
  if (pluginsApi && pluginsApi.listPlugins) {
    pluginsCache = await pluginsApi.listPlugins();
    const present = new Set(pluginsCache.map((x) => x.file));
    [...loadedPlugins.keys()].filter((f) => !present.has(f)).forEach((f) => stopPlugin({ file: f, name: f }, true));
  }
  renderPluginCards();
}

async function openCssEditor() {
  const overlay = document.getElementById('css-editor');
  overlay.classList.remove('hidden');
  let monaco;
  try { monaco = await loadMonaco(); } catch (e) { overlay.classList.add('hidden'); eclipseShowToast(Tm('Could not load the CSS editor'), 'error'); return; }
  defineRiffMonacoTheme(monaco);
  if (cssEditorInstance) { cssEditorInstance.focus(); return; }
  cssEditorInstance = monaco.editor.create(document.getElementById('css-editor-host'), {
    value: localStorage.getItem('eclipse_custom_css') || '/* Your CSS goes here. Example:\n.btn-pill-primary { border-radius: 8px; }\n*/\n',
    language: 'css',
    theme: 'riff',
    automaticLayout: true,
    minimap: { enabled: true },
    fontSize: 14,
    fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
    fontLigatures: true,
    roundedSelection: true,
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    cursorSmoothCaretAnimation: 'on',
    padding: { top: 12 },
    tabSize: 2,
    wordWrap: 'on',
    bracketPairColorization: { enabled: true },
    colorDecorators: true
  });
  let saveTimer = 0;
  cssEditorInstance.onDidChangeModelContent(() => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      localStorage.setItem('eclipse_custom_css', cssEditorInstance.getValue());
      applyCustomStyles();
    }, 350);
  });
  cssEditorInstance.focus();
}

function applyWelcomeResult(d) {
  if (!d) return;
  function setSwitch(btn, on) { if (btn && btn.classList.contains('active') !== !!on) btn.click(); }
  if (d.theme) {
    const modeBtn = document.querySelector(`.theme-mode-btn[data-theme-mode="${d.theme.b < 50 ? 'dark' : 'light'}"]`);
    if (modeBtn) modeBtn.click();
    const sH = document.getElementById('slider-theme-hue');
    // the sliders apply and save on 'change'; firing only 'input' moved the knob and kept the default theme
    const fire = (sl) => { sl.dispatchEvent(new Event('input', { bubbles: true })); sl.dispatchEvent(new Event('change', { bubbles: true })); };
    if (sH && d.theme.h !== undefined) { sH.value = d.theme.h; fire(sH); }
    const sB = document.getElementById('slider-theme-brightness');
    if (sB && d.theme.b !== undefined) {
      sB.value = Math.min(Math.max(d.theme.b, Number(sB.min) || 0), Number(sB.max) || 100);
      fire(sB);
    }
  }
  if (d.toggles) {
    setSwitch(document.getElementById('btn-show-local'), d.toggles.eclipse_show_local);
    setSwitch(document.getElementById('btn-search-artists'), d.toggles.eclipse_search_artists);
    setSwitch(document.getElementById('btn-no-hand-cursor'), d.toggles.eclipse_no_hand_cursor);
    setSwitch(document.getElementById('btn-perf-mode'), d.toggles.eclipse_perf_mode);
    if (d.toggles.eclipse_custom_bg_enabled && d.background) {
      localStorage.setItem('eclipse_bg_url', d.background);
      if (typeof updateCustomBg === 'function') updateCustomBg();
      if (typeof onBackgroundChanged === 'function') onBackgroundChanged('custom', true);
    }
  }
  if (d.spotify && d.spotify.url) {
    const btnOpen = document.getElementById('btn-open-spotify-import');
    if (btnOpen) btnOpen.click();
    const urlInput = document.getElementById('spotify-import-url');
    if (urlInput) urlInput.value = d.spotify.url;
    const targetInput = document.getElementById('spotify-import-target');
    if (targetInput) targetInput.value = 'new';
    const btnConfirm = document.getElementById('btn-confirm-spotify-import');
    if (btnConfirm) btnConfirm.click();
  }
  eclipseShowToast(Tm('Welcome to Eclipse!'), 'info');
}

// what the sync saw, readable on the phone (the shared log only goes to Quick Share on some phones)
function showYoutubeSyncReport(found) {
  if (typeof eclipseShowToast === 'function') {
    eclipseShowToast(found > 0 ? Tm('Synced') : Tm('Sync failed'), found > 0 ? undefined : 'error');
  }
}

// Signs in in the WebView (fresh session) and returns the account ytm-auth saved, or null when cancelled.
async function youtubeSignIn() {
  const api = googleApi();
  if (!api) return null;
  const loginRes = await api.googleLogin();
  if (!loginRes || !loginRes.loggedIn) {
    if (loginRes && loginRes.error && !/cancel/i.test(loginRes.error) && typeof eclipseShowToast === 'function') eclipseShowToast(loginRes.error, 'error');
    return null;
  }
  googleConnected = true;
  updateGoogleAuthUI();
  const { active } = await ytAccounts().catch(() => ({ active: null }));
  return active;
}

// Opening a profile: make its account the active one, then sync its playlists (right after a switch, otherwise
// at most every 30 minutes). A profile without an account adopts the active one if no other profile owns it.
async function youtubeProfileBoot() {
  if (!isMobileApp()) return;
  const P = profilesApi();
  const me = currentProfile();
  if (!P || !me) return;
  let after = null;
  try { after = JSON.parse(sessionStorage.getItem(YT_AFTER_SWITCH) || 'null'); sessionStorage.removeItem(YT_AFTER_SWITCH); } catch (_) {}
  const loudBoot = !!(after && after.profile === me.id);
  const report = (msg) => { console.warn(`YouTube profile: ${msg}`); if (typeof eclipseShowToast === 'function') eclipseShowToast(msg, 'error'); };
  // the in-app server (and state.serverPort) comes up a moment after app.js starts; before, every call failed
  // and the switch-time sync silently never ran
  let info = null;
  for (let i = 0; i < 40 && !info; i++) {
    if (!state.serverPort) { await new Promise((r) => setTimeout(r, 500)); continue; }
    try { info = await ytAccounts(); } catch (_) { await new Promise((r) => setTimeout(r, 750)); }
  }
  if (!info) { report(Tm("Couldn't start the YouTube sync. Close Eclipse and open it again")); return; }
  if (me.ytAccountId) {
    if (!info.accounts.some((a) => a.id === me.ytAccountId)) {
      googleConnected = false; updateGoogleAuthUI();
      report(Tm('The YouTube account of the profile "{0}" is signed out. Sign in again', me.name));
      return;
    }
    if (!info.active || info.active.id !== me.ytAccountId) {
      const ok = await ytSwitchAccount(me.ytAccountId).catch(() => false);
      if (!ok) { report(Tm("Couldn't switch to this profile's YouTube account")); return; }
    }
  } else {
    const active = info.active;
    const owned = active && P.list().some((p) => p.id !== me.id && p.ytAccountId === active.id);
    if (!active || owned) { googleConnected = false; updateGoogleAuthUI(); return; }
    bindProfileToAccount(active);
  }
  googleConnected = true;
  updateGoogleAuthUI();
  // after a switch or an account sign-in, when this profile has none of its YouTube playlists yet, or every 30 min
  const last = Number(localStorage.getItem(YT_LAST_SYNC_KEY) || 0);
  let mapped = 0;
  try { const m = JSON.parse(localStorage.getItem(YT_MAP_KEY) || '{}') || {}; mapped = Object.values(m).filter((id) => state.playlists.some((p) => p.id === id)).length; } catch (_) {}
  const justSwitched = !!(after && after.profile === me.id);
  const due = justSwitched || mapped === 0 || Date.now() - last > 30 * 60 * 1000;
  const loud = justSwitched || mapped === 0;
  if (due) syncYoutubePlaylists({ silent: !loud }).catch((e) => { if (loud && typeof eclipseShowToast === 'function') eclipseShowToast(e.message, 'error'); });
}

function updateLosslessQualityState() {
  const isLossless = selectedFormat === 'flac' || selectedFormat === 'wav';
  const qualityGrid = document.getElementById('quality-chips-grid');
  if (qualityGrid) {
    qualityGrid.classList.toggle('disabled', isLossless);
  }
}

function parseTimeInputToSeconds(str) {
  if (!str || typeof str !== 'string') return null;
  const s = str.trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const val = parseFloat(s);
    return isNaN(val) ? null : Math.max(0, val);
  }
  const parts = s.split(':').map(p => p.trim());
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10);
    const sec = parseFloat(parts[1]);
    if (!isNaN(m) && !isNaN(sec) && m >= 0 && sec >= 0) {
      return m * 60 + sec;
    }
  } else if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const sec = parseFloat(parts[2]);
    if (!isNaN(h) && !isNaN(m) && !isNaN(sec) && h >= 0 && m >= 0 && sec >= 0) {
      return h * 3600 + m * 60 + sec;
    }
  }
  return null;
}

async function loadForYou(force) {
  const box = document.getElementById('section-for-you');
  if (!box || !state.serverPort) return;
  const sig = `${state.history.length}:${state.favorites.length}:${state.history[0] ? state.history[0].id : ''}`;
  if (!force && sig === forYouSig) return;
  forYouSig = sig;
  let data = null;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/discover`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: state.history.slice(0, 60), favorites: state.favorites.slice(0, 60) }),
    });
    data = await res.json();
  } catch (e) {}
  // forget the signature on a failed (or offline, empty) load, or "For you" stayed empty until the history changed
  const empty = !data || !data.success || (!(data.genres || []).length && !(data.sections || []).some((x) => (x.items || x.tracks || []).length));
  if (empty) { if (forYouSig === sig) forYouSig = ''; return; }
  box.innerHTML = '';
  // the server's titles: 'Because you listen to X', 'Top Pop'
  const forYouTitle = (title) => {
    const m = /^Because you listen to (.+)$/.exec(title);
    if (m) return Tm('Because you listen to {0}', m[1]);
    const g = /^Top (.+)$/.exec(title);
    return g ? Tm('Top {0}', Tm(g[1])) : Tm(title);
  };
  const section = (title) => {
    const block = document.createElement('div');
    block.className = 'section-block fy-section';
    block.innerHTML = `<div class="section-header-inline"><h3 class="section-title"></h3></div>`;
    I18N.text(block.querySelector('.section-title'), forYouTitle(String(title)));
    box.appendChild(block);
    return block;
  };
  if (data.genres && data.genres.length) {
    const chips = document.createElement('div');
    chips.className = 'suggestion-chips fy-genres';
    data.genres.slice(0, 6).forEach((g) => {
      const c = document.createElement('button');
      c.className = 'chip-btn';
      I18N.text(c, g);
      c.addEventListener('click', () => { if (el.searchInput) el.searchInput.value = `${g} music`; performSearch(`${g} music`); });
      chips.appendChild(c);
    });
    section('Your genres').appendChild(chips);
  }
  // blocked artists and songs stay out of For you; so do the songs you played just now
  const blockedArtists = getBlocks().artists;
  const recentKeys = new Set((state.history || []).slice(0, 30).map(t => getTrackNormalizedKey(t.artist, t.title)));
  for (const raw of data.sections || []) {
    const sec = raw.type === 'artists'
      ? { ...raw, items: (raw.items || []).filter(a => a && !Lib.isArtistBlocked(blockedArtists, a.name)) }
      : { ...raw, tracks: (raw.tracks || []).filter(t => t && !isBlocked(t) && !recentKeys.has(getTrackNormalizedKey(t.artist, t.title))) };
    if (!(sec.items || sec.tracks || []).length) continue;
    const row = document.createElement('div');
    row.className = 'fy-row';
    if (sec.type === 'artists') {
      sec.items.forEach((a) => {
        const b = document.createElement('button');
        b.className = 'fy-artist';
        b.innerHTML = `<img src="${escapeHtml(a.picture || '')}" alt="" loading="lazy" decoding="async"><span>${escapeHtml(a.name)}</span>`;
        b.addEventListener('click', () => openArtistProfile(a.name));
        row.appendChild(b);
      });
    } else {
      sec.tracks.forEach((t, i) => {
        const b = document.createElement('button');
        b.className = 'fy-card';
        b.innerHTML = `<img src="${escapeHtml(listThumb(getTrackThumbUrl(t)) || '')}" data-art="${escapeHtml(JSON.stringify(trackArtCandidates(t)))}" alt="" loading="lazy" decoding="async" onerror="${THUMB_FALLBACK}"><span class="fy-title">${escapeHtml(t.title)}</span><span class="fy-artist-name">${escapeHtml(t.artist)}</span>`;
        b.addEventListener('click', () => playTrack(t, sec.tracks, i));
        row.appendChild(b);
      });
    }
    section(sec.title).appendChild(row);
  }
}

// Liked songs and the last songs you played (your playlists fill up the grid when there are few)
function renderQuickAccess() {
  const sec = document.getElementById('sp-quick-sec');
  const box = document.getElementById('sp-quick');
  if (!sec || !box) return;
  sec.hidden = !getAdv('jump_back', true);
  if (sec.hidden) return;
  box.innerHTML = '';
  const tile = (cls, title, sub, onClick) => {
    const t = document.createElement('button');
    t.type = 'button';
    t.className = `sp-tile ${cls}`;
    t.innerHTML = `<span class="sp-tile-art"></span><span class="sp-tile-text"><span class="sp-tile-title sp-fade"></span><span class="sp-tile-sub sp-fade"></span></span>`;
    const put = (n, v) => { if (v && v.i18n) I18N.text(n, v); else n.textContent = v || ''; };
    put(t.querySelector('.sp-tile-title'), title);
    put(t.querySelector('.sp-tile-sub'), sub);
    t.addEventListener('click', onClick);
    box.appendChild(t);
    return t.querySelector('.sp-tile-art');
  };
  const favs = (state.favorites || []).length;
  tile('sp-tile-liked', Tm('Liked songs'), favs === 1 ? Tm('{0} song', favs) : Tm('{0} songs', favs), () => switchView('favorites'))
    .innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
  const seen = new Set();
  const recent = [];
  for (const t of state.history || []) {
    const k = t && (getTrackCanonicalId(t) || `${t.artist}::${t.title}`);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    recent.push(t);
    if (recent.length >= 5) break;
  }
  recent.forEach((t, i) => {
    const art = tile('', t.title || Tm('Untitled'), t.artist || '', () => { state.myWaveActive = false; playTrack(t, [...recent], i); });
    art.innerHTML = `<img loading="lazy" decoding="async" alt="" src="${escapeHtml(listThumb(spThumb(t)) || spThumb(t))}">`;
  });
  (state.playlists || []).slice(0, Math.max(0, 5 - recent.length)).forEach((pl) => {
    const n = (pl.tracks || []).length;
    const art = tile('', pl.name || Tm('Untitled'), n === 1 ? Tm('{0} song', n) : Tm('{0} songs', n), () => openPlaylistDetail(pl.id));
    renderPlaylistCover(art, pl, 64);
  });
}

// ---- the artists you follow: "Your artists" (both layouts), Play and Profile on each ----
function artistPlays(name) {
  const k = Lib.nameKey(name);
  return (state.history || []).filter((t) => t && Lib.nameKey(String(t.artist || '').split(/\s*(?:,|&|\bfeat\.|\bft\.)\s*/i)[0]) === k).length;
}

function cacheFrame(now) {
  if (document.hidden || !state.isWindowVisible || !cacheModal || !cacheModal.classList.contains('visible')) {
    cacheRafId = 0;
    return;
  }
  cacheSpeed += (cacheTargetSpeed - cacheSpeed) * 0.08;
  cachePhase += cacheSpeed;
  Object.keys(cacheBars).forEach((key) => {
    const bar = cacheBars[key];
    if (bar.dur > 0) {
      const p = Math.min(1, (now - bar.t0) / bar.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      bar.current = bar.from + (bar.to - bar.from) * ease;
      if (p >= 1) bar.dur = 0;
    }
    drawCacheBar(bar.canvas, bar.current, cachePhase);
  });
  cacheRafId = requestAnimationFrame(cacheFrame);
}

async function coverCandidatesFor(track) {
  const out = [];
  const seen = new Set();
  const add = (url, source) => {
    if (!url || typeof url !== 'string' || !/^https?:\/\//.test(url)) return;
    const key = url.replace(YT_THUMB, 'yt:$1/').replace(/\?.*$/, '');
    if (seen.has(url) || seen.has(key)) return;
    seen.add(url); seen.add(key);
    out.push({ url, source });
  };
  // the same frame in smaller sizes isn't a choice
  const own = trackArtCandidates(track).filter((u) => /^https?:\/\//.test(u) && !u.startsWith('http://127.0.0.1') && !/ytimg\.com\/vi\/[^/]+\/(mq)?default\.jpg/.test(u));
  const ytId = trackYoutubeId(track);
  own.forEach((u) => add(u, YT_THUMB.test(u) ? 'YouTube' : T('Current')));
  if (ytId) ['maxresdefault', 'sddefault'].forEach((s) => add(`https://i.ytimg.com/vi/${ytId}/${s}.jpg`, 'YouTube'));
  const q = [track.artist, track.title].filter(Boolean).join(' ').trim();
  if (!q || !state.serverPort) return out;
  const base = `http://127.0.0.1:${state.serverPort}`;
  const [yt, albums] = await Promise.all([
    fetch(`${base}/api/search?q=${encodeURIComponent(q)}&platform=youtube&limit=6`).then((r) => r.json()).catch(() => null),
    fetch(`${base}/api/albums/search?q=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => null),
  ]);
  ((albums && albums.albums) || []).slice(0, 8).forEach((a) => add(a.cover, a.title ? `Apple Music · ${a.title}` : 'Apple Music'));
  ((yt && yt.tracks) || []).slice(0, 6).forEach((t) => add(t.thumbnail || (t.id ? `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg` : ''), t.title ? `YouTube · ${t.title}` : 'YouTube'));
  return out;
}

// the sleep timer ran out: the music gets quiet over the chosen seconds, then pauses
function fadeOutAndPause() {
  const a = el.nativeAudio;
  const secs = window.EclipseSleepTimer.fadeSeconds(localStorage.getItem('eclipse_sleep_fade'));
  // phones have no Web Audio graph, so there the element's own volume fades (an iPhone's can't be changed)
  const canFade = isPhoneApp ? elementVolumeWorks() : !!(audioEngine && audioEngine.setVolume && state.volume);
  if (!secs || !canFade || !a || a.paused || state.isMuted) {
    stopCrossfadeTail(0);
    pauseSmooth();
    return;
  }
  stopCrossfadeTail(1);
  cancelEndFade();
  cancelAnimationFrame(xfade.fadeInRaf);
  clearInterval(xfade.fadeInTimer);
  const from = isPhoneApp ? a.volume : state.volume;
  const setLevel = (v) => { if (isPhoneApp) { try { a.volume = v; } catch (e) {} } else audioEngine.setVolume(v, false); };
  const restore = () => { if (isPhoneApp) setLevel(from); else audioEngine.setVolume(state.volume, state.isMuted); };
  const track = state.currentTrack;
  const started = Date.now();
  const fade = {
    timer: 0,
    // the timer was set again or switched off, the song was paused or another one picked: as loud as before
    stop() {
      clearInterval(fade.timer);
      if (sleepFade === fade) sleepFade = null;
      restore();
    }
  };
  if (sleepFade) sleepFade.stop();
  sleepFade = fade;
  // timer steps, not animation frames: a locked phone draws none. Each step looks at the clock, so late timers
  // in the background still end on time
  fade.timer = setInterval(() => {
    if (!state.isPlaying || !isSameTrack(state.currentTrack, track)) { fade.stop(); return; }
    const k = Math.min(1, (Date.now() - started) / (secs * 1000));
    setLevel(from * (1 - k));
    if (k < 1) return;
    clearInterval(fade.timer);
    pauseSmooth();
    // pauseSmooth pauses a moment later: louder only once it is silent
    setTimeout(() => fade.stop(), 600);
  }, 50);
}

function paletteActions() {
  return [
    { label: 'Open favorites', hint: 'View', run: () => switchView('favorites') },
    { label: 'Open local library', hint: 'View', run: () => switchView('local') },
    { label: 'Open queue', hint: 'View', run: () => switchView('queue') },
    { label: 'Open history', hint: 'View', run: () => switchView('history') },
    { label: 'Eclipse Encore', hint: 'Your stats', run: () => window.EclipseEncore && window.EclipseEncore.open('month') },
    { label: 'Open discover', hint: 'View', run: () => switchView('discover') },
    { label: 'Open settings', hint: 'View', run: () => switchView('settings') },
    { label: 'Audio settings', hint: 'Audio', run: () => openAudioTab('tempo') },
    { label: 'Sleep timer', hint: 'Audio', run: () => openAudioTab('sleep') }
  ];
}

function radioSeedOf(t) {
  return { id: t.id || '', title: t.title || '', artist: t.artist || '', platform: t.platform || 'youtube' };
}

function radioTrackKey(t) {
  return `${Lib.nameKey(t && t.artist)}::${Lib.nameKey(t && t.title)}`;
}

async function fetchAndUpgradeWords(title, artist, token) {
  const source = localStorage.getItem('eclipse_word_source') || 'auto';
  const S = window.EclipseLyricsSources;
  if (source === 'estimate' || !S || state.isCustomLyrics || !getAdv('online_lyrics', true)) return;
  // only word-by-word karaoke uses them: no lookup for line mode
  if (state.lyricsMode !== 'word' || !getAdv('karaoke_words', true)) return;
  const lines = state.syncedLyrics;
  if (!lines.length) return;
  // "Auto" keeps word times the lyrics brought themselves
  if (source === 'auto' && lines.some((l) => Array.isArray(l.words) && l.words.length)) return;
  const dur = lyricsTrackDuration();
  const key = `${artist}\u0000${title}\u0000${dur}`;
  let data = wordsSessionCache.get(key);
  if (!data || (data.failed && Date.now() - data.at > 10 * 60 * 1000)) {
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/lyrics-words?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}${dur ? `&duration=${dur}` : ''}&source=${encodeURIComponent(source)}`);
      const json = await res.json();
      data = json && json.success && Array.isArray(json.lines) && json.lines.length ? { lines: json.lines } : { failed: true, at: Date.now() };
    } catch (e) {
      data = { failed: true, at: Date.now() };
    }
    wordsSessionCache.set(key, data);
    if (wordsSessionCache.size > 100) wordsSessionCache.delete(wordsSessionCache.keys().next().value);
  }
  if (token !== state.loadToken || state.syncedLyrics !== lines || !data.lines) return;
  if (lines.some((l) => l.time >= 0)) {
    const aligned = S.alignWordTimings(lines, data.lines);
    if (!aligned) return;
    aligned.forEach((words, i) => { if (words) lines[i].words = words; });
  } else {
    // plain lyrics: NetEase's timed lines take their place, when they are the same lyrics
    const ok = data.lines.filter((wl) => lines.some((l) => S.lineSimilarity(l.text, wl.text) >= 0.6)).length / data.lines.length >= 0.6;
    if (!ok) return;
    state.syncedLyricsBase = cloneSyncedLyrics(data.lines.map((l) => ({ time: l.start, text: l.text, words: l.words })));
    applyLyricsOffset();
    if (el.lyricsStatus) I18N.text(el.lyricsStatus, 'Synced lyrics');
    if (state.trActive) fetchAndApplyTranslation();
  }
  renderLyricsView();
  renderMiniLyrics();
  if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
}
