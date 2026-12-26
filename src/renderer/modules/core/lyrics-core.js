// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireAddEventListener6() {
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
}

function wireBtnLyricsMode() {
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
        eclipseShowToast(Tm('No lyrics to romanize yet'), 'info');
        return;
      }
      const hasCjk = state.syncedLyrics.some(l => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(l.text));
      if (!hasCjk) {
        eclipseShowToast(Tm('This song has no Chinese, Japanese or Korean words to romanize'), 'info');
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
}

function wireBtnTvKaraoke() {
  if (el.btnTvKaraoke) {
    el.btnTvKaraoke.addEventListener('click', openTvKaraoke);
  }
  if (el.tvKaraokeClose) {
    el.tvKaraokeClose.addEventListener('click', closeTvKaraoke);
  }
  if (el.tvKaraoke) {
    el.tvKaraoke.addEventListener('mousemove', resetTvIdleTimer);
    // while a clip plays alone the buttons are hidden: the first touch brings them back and must not press the one
    // that happens to be under the finger (the click comes after the button is visible again)
    let wakeTouch = false;
    el.tvKaraoke.addEventListener('pointerdown', () => {
      const c = el.tvKaraoke.classList;
      wakeTouch = c.contains('tv-idle') && c.contains('tv-nolyrics') && document.body.classList.contains('canvas-video');
      resetTvIdleTimer();
    }, true);
    el.tvKaraoke.addEventListener('click', (e) => {
      if (!wakeTouch) return;
      wakeTouch = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }
}

function wireBtnAddCustomLyrics() {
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
}

function wireBtnToggleLyricsPanel() {
  if (el.btnToggleLyricsPanel) el.btnToggleLyricsPanel.addEventListener('click', () => togglePanelDrawer('now'));
}

function wireBtnTrEnabled() {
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
}

function wireBtnTrAuto() {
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
}

function wireLyricsEaseDropdown() {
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
}

function wireSliderLyricsSpeed() {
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
}

function wireLyricsWordStyleDropdown() {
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
}

function wireSliderLyricsTightness() {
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
}

function wireBtnDedupePlaylist() {
  if (el.btnDedupePlaylist) el.btnDedupePlaylist.addEventListener('click', removePlaylistDuplicates);
}

function wireMiniLyrics() {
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
}

function wireLyricsOffsetControls() {
  (function initLyricsOffsetControls() {
    if (!el.lyricsContainer || document.getElementById('lyrics-offset-group')) return;
    const grp = document.createElement('span');
    grp.id = 'lyrics-offset-group';
    grp.className = 'lyrics-offset-group';
    grp.style.display = 'none';
    grp.innerHTML =
      '<button type="button" class="lyrics-action-btn lyrics-offset-btn" id="btn-lyrics-offset-minus" data-i18n-attr="aria-label" aria-label="Lyrics earlier">-0.5s</button>' +
      '<button type="button" class="lyrics-action-btn lyrics-offset-val" id="btn-lyrics-offset-reset" data-i18n-attr="aria-label" aria-label="Reset lyrics offset">0.0s</button>' +
      '<button type="button" class="lyrics-action-btn lyrics-offset-btn" id="btn-lyrics-offset-plus" data-i18n-attr="aria-label" aria-label="Lyrics later">+0.5s</button>';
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
}

function wireBtnCycleSource() {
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
      eclipseShowToast(Tm('Lyrics source for this song: {0}', engName), 'info');
      if (state.currentTrack) {
        loadSyncedLyrics(state.currentTrack.title, state.currentTrack.artist, state.loadToken, { engineName: engName });
      }
    });
  }
}
