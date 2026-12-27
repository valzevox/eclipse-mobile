// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireAddEventListener3() {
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
}

function wireAddEventListener4() {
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
}

function wireBtnEditCurrentTrack() {
  if (el.btnEditCurrentTrack) el.btnEditCurrentTrack.addEventListener('click', openTrackRenameDialog);
}

function wireAddEventListener5() {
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
}

function wireBtnCancelSync() {
  if (el.btnCancelSync) el.btnCancelSync.addEventListener('click', closeSyncMode);

  if (el.syncModeOverlay) {
    el.syncModeOverlay.addEventListener('click', (e) => {
      if (e.target === el.syncModeOverlay) closeSyncMode();
    });
  }
}

function wireElectronAPI() {
  if (window.electronAPI) {
    if (el.btnMinimize) el.btnMinimize.addEventListener('click', () => window.electronAPI.minimizeWindow());
    if (el.btnMaximize) el.btnMaximize.addEventListener('click', () => window.electronAPI.maximizeWindow());
    if (el.btnClose) el.btnClose.addEventListener('click', () => window.electronAPI.closeWindow());
  }
}

function wireBtnSavePresetDialog() {
  if (el.btnSavePresetDialog) {
    el.btnSavePresetDialog.addEventListener('click', () => {
      if (el.newPresetName) el.newPresetName.value = '';
      if (el.savePresetModal) eclipseOpenModal(el.savePresetModal);
      if (el.newPresetName) el.newPresetName.focus();
    });
  }

  if (el.btnCancelPreset) {
    el.btnCancelPreset.addEventListener('click', () => {
      if (el.savePresetModal) eclipseCloseModal(el.savePresetModal);
    });
  }
}

function wireBtnCancelRenamePreset() {
  if (el.btnCancelRenamePreset) {
    el.btnCancelRenamePreset.addEventListener('click', () => {
      if (el.renamePresetModal) eclipseCloseModal(el.renamePresetModal);
    });
  }
}

function wireBtnCancelDeletePreset() {
  if (btnCancelDeletePreset) {
    btnCancelDeletePreset.addEventListener('click', () => {
      if (deletePresetModal) eclipseCloseModal(deletePresetModal);
    });
  }

  if (btnConfirmDeletePreset) {
    btnConfirmDeletePreset.addEventListener('click', () => {
      if (state.presetToDeleteId) {
        deleteCustomPreset(state.presetToDeleteId);
        state.presetToDeleteId = null;
      }
      if (deletePresetModal) eclipseCloseModal(deletePresetModal);
    });
  }
}

function wirePlatformSc() {
  if (el.platformSc) el.platformSc.addEventListener('click', () => setPlatform('soundcloud'));
}

function wireSelectBannerFit() {
  if (selectBannerFit) {
    selectBannerFit.value = savedBannerFit;
  }
}

function wireTextContent2() {
  if (paletteDropdown && paletteTrigger && paletteMenu) {
    const currentStyle = state.paletteStyle || 'classic';
    const styleObj = PALETTE_STYLES[currentStyle] || PALETTE_STYLES.classic;
    if (paletteLabel) I18N.text(paletteLabel, styleObj.label);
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
}

function wireElectronAPI10() {
  if (window.electronAPI && window.electronAPI.setMediaKeys) {
    window.electronAPI.setMediaKeys(savedWinMediaKeys);
  }

  if (window.electronAPI && window.electronAPI.onMediaCommand) {
    window.electronAPI.onMediaCommand((cmd) => handleMediaCommand(cmd, 'ipc'));
  }
}

function wireEclipseYoutubeProfiles() {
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
          await syncYoutubePlaylists().catch((e) => eclipseShowToast && eclipseShowToast(e.message, 'error'));
          return;
        }
        try { sessionStorage.setItem(YT_AFTER_SWITCH, JSON.stringify({ profile: target.id, sync: true })); } catch (_) {}
        if (typeof window.EclipseProfileSwitch === 'function') window.EclipseProfileSwitch(target.id);
        else if (P.open(target.id)) location.reload();
      } catch (e) {
        if (typeof eclipseShowToast === 'function') eclipseShowToast(e?.message || String(e), 'error');
      } finally {
        _addAccountBusy = false;
      }
    },
  };
}

function wireBtnPlayMyWave() {
  if (btnPlayMyWave) {
    btnPlayMyWave.addEventListener('click', async () => {
      if (!myWaveCurrentTracks || myWaveCurrentTracks.length === 0) {
        const profile = await computeTasteProfile();
        if (profile.trackCount < 5) {
          eclipseShowToast(Tm('Save at least 5 tracks to tune My Wave'));
          return;
        }
        await loadHomePage();
      }
      if (myWaveCurrentTracks && myWaveCurrentTracks.length > 0) {
        state.myWaveActive = true;
        const startIdx = (currentWaveFocusedIndex >= 0 && currentWaveFocusedIndex < myWaveCurrentTracks.length) ? currentWaveFocusedIndex : 0;
        playTrack(myWaveCurrentTracks[startIdx], [...myWaveCurrentTracks], startIdx);
        eclipseShowToast(Tm('Playing My Wave'));
      }
    });
  }
}

function wireBtnInstallTools() {
  if (btnInstallTools) {
    btnInstallTools.addEventListener('click', () => {
      startToolsInstall();
    });
  }
}

function wireBtnConfirmInstallTools() {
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
      eclipseCloseModal(toolsModal);
    });
  }
}

function wireElectronAPI17() {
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
      if (await copyText(text)) eclipseShowToast(Tm('Diagnostics copied. Paste it into your report'), 'info');
      else eclipseShowToast(Tm("Couldn't copy the diagnostics"), 'error');
    });
  }
}

function wireBtnRightPanelArt() {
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
}

function wireElectronAPI19() {
  if (btnChooseTrackCover) {
    btnChooseTrackCover.addEventListener('click', async () => {
      if (!trackArtCurrentTrack) return;
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          if (!isImageFile(url)) {
            eclipseShowToast(Tm('Cover must be an image (PNG, JPG, WebP, GIF)'));
            return;
          }
          setTrackArt(trackArtCurrentTrack, { cover: url });
          onTrackArtUpdated(trackArtCurrentTrack);
          renderTrackArtModal();
        }
      }
    });
  }
}

function wireElectronAPI20() {
  if (btnChooseTrackBanner) {
    btnChooseTrackBanner.addEventListener('click', async () => {
      if (!trackArtCurrentTrack) return;
      if (window.electronAPI && window.electronAPI.pickMedia) {
        const url = await window.electronAPI.pickMedia();
        if (url) {
          if (!isMediaFile(url)) {
            eclipseShowToast(Tm('Banner must be image or video (PNG, JPG, WebP, GIF, MP4, WebM)'));
            return;
          }
          setTrackArt(trackArtCurrentTrack, { banner: url });
          onTrackArtUpdated(trackArtCurrentTrack);
          renderTrackArtModal();
        }
      }
    });
  }
}

function wireHomeIconPicker() {
  (function setupHomeIconPicker() {
    const grid = document.getElementById('app-icon-picker-grid');
    if (grid) {
      const compass = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill="currentColor"></polygon></svg>';
      grid.innerHTML = HOME_ICONS.map((i) => `<button type="button" class="app-icon-option" data-icon="${i.id}" title="${escapeHtml(i.label)}"><div class="app-icon-option-box">${i.id === 'classic' ? compass : `<img src="${homeIconSrc(i.id)}" alt="" draggable="false" loading="lazy">`}</div><span class="app-icon-option-label"${i.id === 'classic' || i.id === '01-default' ? ' data-i18n' : ''}>${escapeHtml(i.label)}</span></button>`).join('');
      grid.querySelectorAll('.app-icon-option').forEach((b) => b.addEventListener('click', () => setHomeAppIcon(b.dataset.icon)));
    }
    const btnCustom = document.getElementById('btn-pick-custom-home-icon');
    if (btnCustom) {
      if (!window.electronAPI || !window.electronAPI.pickMedia) btnCustom.classList.add('hidden');
      else btnCustom.addEventListener('click', async () => {
        const url = await window.electronAPI.pickMedia();
        if (!url) return;
        if (/\.(mp4|webm)($|\?)/i.test(url)) { eclipseShowToast(Tm('Pick an image for the icon'), 'info'); return; }
        setHomeAppIcon(url);
      });
    }
    applyHomeAppIcon(localStorage.getItem('eclipse_app_icon') || 'eclipse');
  })();
}
