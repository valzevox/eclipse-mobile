// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireAddEventListener() {
  window.addEventListener('scroll', () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
  }, { passive: true });
}

function wireNativeAudio() {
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
}

function wireBtnTvkPlay() {
  if (btnTvkPlay) btnTvkPlay.addEventListener('click', () => togglePlayPause());
  if (el.btnTvkFav) el.btnTvkFav.addEventListener('click', () => {
    if (state.currentTrack) toggleFavoriteTrack(state.currentTrack);
  });
}

function wirePlaybarArtist() {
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
}

function wirePlaylistsList() {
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
}

function wirePlaylistDescEl() {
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
}

function wireBtnSharePlaylist() {
  if (btnSharePlaylist) btnSharePlaylist.addEventListener('click', () => sharePlaylist(state.playlists.find(p => p.id === state.currentPlaylistId)));
}

function wireNavQueue() {
  if (el.navQueue) el.navQueue.addEventListener('click', () => switchView('queue'));
  if (el.navSettings) el.navSettings.addEventListener('click', () => switchView('settings'));

  if (el.btnAddLocalFiles) el.btnAddLocalFiles.addEventListener('click', () => importLocalFiles());
}

function wireElectronAPI2() {
  if (btnAddLocalFolder && !isPhoneApp && window.electronAPI && window.electronAPI.importAudioFiles) {
    btnAddLocalFolder.hidden = false;
    btnAddLocalFolder.addEventListener('click', () => importLocalFiles({ folder: true }));
  }
  if (el.btnAddLocalFilesEmpty) el.btnAddLocalFilesEmpty.addEventListener('click', () => importLocalFiles());
}

function wirePlatformAll() {
  if (el.platformAll) el.platformAll.addEventListener('click', () => setPlatform('all'));
  if (el.platformYt) el.platformYt.addEventListener('click', () => {
    setPlatform('youtube');
    if (typeof window.eclipseQuickYoutubeLoginAndImport === 'function') {
      window.eclipseQuickYoutubeLoginAndImport();
    }
  });
  if (el.platformYtm) el.platformYtm.addEventListener('click', () => setPlatform('ytmusic'));
}

function wireBtnConfirmDeletePlaylist() {
  if (btnConfirmDeletePlaylist && deletePlaylistModal) {
    btnConfirmDeletePlaylist.addEventListener('click', () => {
      deleteCurrentPlaylist();
      eclipseCloseModal(deletePlaylistModal);
      eclipseShowToast(Tm('Playlist deleted'));
    });
  }
}

// "Or import one" (the service buttons under Create) only when making an empty playlist
const showCreateImportBar = (on) => { const bar = el.createPlaylistModal && el.createPlaylistModal.querySelector('.cpm-import-bar'); if (bar) bar.classList.toggle('hidden', !on); };

function wireBtnNewPlaylist() {
  if (el.btnNewPlaylist) {
    el.btnNewPlaylist.addEventListener('click', () => {
      tracksForNewPlaylist = null;
      if (el.newPlaylistInput) el.newPlaylistInput.value = '';
      showCreateImportBar(true);
      if (el.createPlaylistModal) eclipseOpenModal(el.createPlaylistModal);
      if (el.newPlaylistInput) el.newPlaylistInput.focus();
    });
  }
}

function wireBlock2() {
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
}

function wireSliderSpeed() {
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
}

function wireBtnCloseMeshModal() {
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
}

function wireBtnResetMesh() {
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
}

function wireElectronAPI7() {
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
}

function wireGetElementById5() {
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
}

function wireElectronAPI9() {
  if (btnAddTheme && window.electronAPI && window.electronAPI.importThemes) {
    btnAddTheme.addEventListener('click', async () => {
      const added = await window.electronAPI.importThemes();
      if (!added.length) return;
      customThemes.push(...added);
      renderThemeCards();
      eclipseShowToast(added.length > 1 ? Tm('Added {0} themes. Turn one on to try it', added.length) : Tm('Added 1 theme. Turn it on to try it'), 'info');
    });
  }
}

function wireSettingWinMediaKeys() {
  if (settingWinMediaKeys) {
    settingWinMediaKeys.style.display = isWindows ? '' : 'none';
  }
}

function wireBtnResetAudio() {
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
      eclipseShowToast(Tm('Audio settings reset'), 'info');
    });
  }
}

function wireAddEventListener13() {
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !isTextInput(e.target)) {
      e.preventDefault();
    }
  }, true);
}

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
          matched = appPickBestMatch(t, r);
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
          matched = appPickBestMatch(t, r3);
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

function wireSpModesContainer() {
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
          I18N.text(spLoginStatus, 'Invalid Client ID');
          spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        }
        return;
      }

      if (spLoginStatus) {
        I18N.text(spLoginStatus, 'Starting login...');
        spLoginStatus.style.color = 'var(--md-sys-color-on-surface-variant)';
      }

      try {
        const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-auth-start?clientId=${encodeURIComponent(clientId)}`, { headers: spotifyHeaders });
        const data = await res.json();
        if (!data.success) {
          if (spLoginStatus) {
            if (data.error) spLoginStatus.textContent = data.error; else I18N.text(spLoginStatus, 'Failed to start auth');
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
          I18N.text(spLoginStatus, 'Waiting for login in browser...');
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
              I18N.text(spLoginStatus, 'Login timed out');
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
                I18N.text(spLoginStatus, sData.error ? Tm('Connected · {0}', sData.error) : Tm('Connected'));
                spLoginStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
              }
              if (currentSpotifyImportMode === 'login' && btnConfirmSpotifyImport) {
                btnConfirmSpotifyImport.disabled = false;
              }
            } else if (sData.error) {
              clearInterval(spLoginPollTimer);
              spLoginPollTimer = null;
              if (spLoginStatus) {
                I18N.message(spLoginStatus, sData.error);
                spLoginStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
              }
              return;
            }
          } catch (e) {}
        }, 2000);
      } catch (err) {
        if (spLoginStatus) {
          if (err.message) I18N.message(spLoginStatus, err.message); else I18N.text(spLoginStatus, 'Error connecting to server');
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
        if (spFileInfo) I18N.text(spFileInfo, 'No files selected');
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
      I18N.text(spotifyStatus, 'No tracks found to import');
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
    I18N.text(spotifyStatus, 'This will take a while ({0} tracks)', totalItemsCount);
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
        if (state.currentView === 'favorites') eclipseRenderFavoritesView();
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
    let finishMsg = notFound > 0
      ? Tm('Imported {0} tracks ({1} skipped)', totalFoundCount, notFound)
      : Tm('Imported {0} tracks', totalFoundCount);
    if (skippedPlaylists.length) finishMsg = Tm('{0}; {1}', finishMsg, Tm('{0} Spotify playlists unavailable', skippedPlaylists.length));
    if (spotifyStatus) {
      I18N.text(spotifyStatus, finishMsg);
      spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      spotifyStatus.classList.remove('hidden');
    }
    if (typeof eclipseShowToast === 'function') eclipseShowToast(finishMsg, 'success');

    if (btnConfirmSpotifyImport) {
      btnConfirmSpotifyImport.disabled = false;
      if (spotifyBtnIcon) spotifyBtnIcon.classList.add('hidden');
      if (spotifyBtnText) I18N.text(spotifyBtnText, 'Done');
      btnConfirmSpotifyImport.dataset.action = 'done';
    }
    if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
  } catch (err) {
    if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
    if (spotifyStatus) {
      I18N.message(spotifyStatus, importErrorText(err));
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
      I18N.text(spotifyStatus, 'Select at least Liked songs or Playlists');
      spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
      spotifyStatus.classList.remove('hidden');
    }
    return;
  }

  const likesToImport = doLikes ? (parsedSpotifyExport.likes || []) : [];
  const playlistsToImport = doPlaylists ? (parsedSpotifyExport.playlists || []) : [];
  if (!likesToImport.length && !playlistsToImport.length) {
    if (spotifyStatus) {
      I18N.text(spotifyStatus, 'No tracks found in the selected files');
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
      I18N.text(spotifyStatus, 'Select at least Liked songs or Playlists');
      spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
      spotifyStatus.classList.remove('hidden');
    }
    return;
  }

  if (spotifyStatus) {
    I18N.text(spotifyStatus, 'Fetching Spotify library...');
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
        if (data.error) spotifyStatus.textContent = data.error; else I18N.text(spotifyStatus, 'Failed to fetch Spotify library');
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      if (btnConfirmSpotifyImport) btnConfirmSpotifyImport.disabled = false;
      if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
      return;
    }

    if (!(data.likes?.length || data.playlists?.some(pl => pl.tracks?.length))) {
      if (spotifyStatus) {
        I18N.text(spotifyStatus, data.partial ? Tm('No available tracks to import. {0}', (data.skippedPlaylists || []).map(pl => `${pl.name}: ${pl.error}`).join('; ')) : Tm('No tracks found in your Spotify library'));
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
      if (!window.confirm(`${Tf('{0} Spotify playlists could not be read:', skipped.length)}\n${details}\n\n${T('Import the available tracks only?')}`)) {
        if (spotifyStatus) {
          I18N.text(spotifyStatus, 'Partial import cancelled');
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
      if (err.message) I18N.message(spotifyStatus, err.message); else I18N.text(spotifyStatus, 'Failed to fetch Spotify library');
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
        I18N.message(spotifyStatus, msg);
        spotifyStatus.style.color = 'var(--md-sys-color-error, #ba1a1a)';
        spotifyStatus.classList.remove('hidden');
      }
      if (typeof eclipseShowToast === 'function') eclipseShowToast(msg, 'error');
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
    let finishMsg = Tm('Imported {0} tracks.', foundTracks.length);
    if (notFound > 0) {
      finishMsg = Tm('Imported {0} tracks. {1} not found.', foundTracks.length, notFound);
      const fs = foundTracks.failStats || {};
      if (fs.errors > notFound / 2 && fs.commonError) {
        finishMsg = Tm('{0} {1}', finishMsg, Tm('Search errors: {0}', fs.commonError));
      }
    }
    if (window.__eclipseLogError) window.__eclipseLogError('INFO', 'Import summary: ' + finishMsg);
    if (spotifyStatus) {
      I18N.text(spotifyStatus, finishMsg);
      spotifyStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      spotifyStatus.classList.remove('hidden');
    }
    if (typeof eclipseShowToast === 'function') eclipseShowToast(finishMsg, 'success');

    if (btnConfirmSpotifyImport) {
      btnConfirmSpotifyImport.disabled = false;
      if (spotifyBtnIcon) spotifyBtnIcon.classList.add('hidden');
      if (spotifyBtnText) I18N.text(spotifyBtnText, 'Done');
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

function wireBtnOpenSpotifyImport() {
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
}

function wireAppleModesContainer() {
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
          I18N.text(appleFileSummary, 'Found {0} liked songs and {1} playlists', parsedAppleExport.likes.length, parsedAppleExport.playlists.length);
        }
      } else {
        if (appleChkContainer) appleChkContainer.classList.add('hidden');
        if (appleFileSummary) {
          appleFileSummary.classList.remove('hidden');
          if (hasPlaylists) {
            const totalTracks = parsedAppleExport.playlists.reduce((acc, p) => acc + (p.tracks ? p.tracks.length : 0), 0);
            I18N.text(appleFileSummary, 'Found {0} playlists ({1} tracks)', parsedAppleExport.playlists.length, totalTracks);
          } else if (hasLikes) {
            I18N.text(appleFileSummary, 'Found {0} liked tracks', parsedAppleExport.likes.length);
          } else {
            I18N.text(appleFileSummary, 'No tracks found in selected files');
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
        I18N.text(appleStatus, 'No tracks selected or found to import');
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
          if (state.currentView === 'favorites') eclipseRenderFavoritesView();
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
        ? Tm('Imported {0} tracks ({1} skipped)', totalFoundCount, notFound)
        : Tm('Imported {0} tracks', totalFoundCount);
      if (appleStatus) {
        I18N.text(appleStatus, finishMsg);
        appleStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
        appleStatus.classList.remove('hidden');
      }
      if (typeof eclipseShowToast === 'function') eclipseShowToast(finishMsg, 'success');

      if (btnConfirmAppleImport) {
        btnConfirmAppleImport.disabled = false;
        if (appleBtnIcon) appleBtnIcon.classList.add('hidden');
        if (appleBtnText) I18N.text(appleBtnText, 'Done');
        btnConfirmAppleImport.dataset.action = 'done';
      }
      if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
    } catch (err) {
      if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
      if (appleStatus) {
        I18N.message(appleStatus, importErrorText(err));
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
      ? Tm('Imported {0} tracks ({1} skipped)', foundTracks.length, notFound)
      : Tm('Imported {0} tracks', foundTracks.length);
    if (data.hasMore) {
      finishMsg = Tm('{0}. {1}', finishMsg, Tm('Imported the first {0} tracks. Use Export files to import everything.', tracks.length));
    }
    if (appleStatus) {
      I18N.text(appleStatus, finishMsg);
      appleStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      appleStatus.classList.remove('hidden');
    }
    if (typeof eclipseShowToast === 'function') eclipseShowToast(finishMsg, 'success');

    if (btnConfirmAppleImport) {
      btnConfirmAppleImport.disabled = false;
      if (appleBtnIcon) appleBtnIcon.classList.add('hidden');
      if (appleBtnText) I18N.text(appleBtnText, 'Done');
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

function wireBtnOpenAppleImport() {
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
}

function wireElectronAPI13() {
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
            if (lib.success === false) return { success: false, error: lib.error || T("Couldn't read the YouTube library"), debug: lib.debug || [] };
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
}

function wireEclipseQuickYoutubeLoginAndImport() {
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
      if (typeof eclipseShowToast === 'function') eclipseShowToast(e?.message || String(e), 'error');
    } finally {
      _quickYtAuthBusy = false;
    }
  };

  if (linkModesContainer) linkModesContainer.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setLinkImportMode(b.dataset.mode)));

  if (btnGoogleLogin) {
    btnGoogleLogin.addEventListener('click', async () => {
      const api = googleApi();
      if (!api) return;
      if (googleLoginStatus) { I18N.text(googleLoginStatus, 'Logging in…'); googleLoginStatus.style.color = 'var(--md-sys-color-on-surface-variant)'; }
      try { googleConnected = !!(await api.googleLogin(googleProfile())).loggedIn; } catch (e) {}
      updateGoogleAuthUI();
      // Google often refuses sign-ins inside an app window ("This browser or app may not be secure", #10):
      // say so, and point to what still works without a login
      if (!googleConnected && googleLoginStatus) {
        I18N.text(googleLoginStatus, 'Not connected. If Google said this browser or app may not be secure, it blocks sign-ins inside apps: import your public playlists with their link instead.');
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
  linkImportDone(missing > 0 ? Tm('Imported {0} tracks. {1} not found on YouTube.', added, missing) : Tm('Imported {0} tracks.', added));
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
    eclipseShowToast(Tm('Imported {0} tracks', added), 'success');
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

function wireCreatePlaylistModal() {
  linkImportBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      // the round buttons in "Create playlist" open the importer in its place
      if (el.createPlaylistModal && el.createPlaylistModal.contains(btn)) eclipseCloseModal(el.createPlaylistModal);
      if (!state.searchAll && btn.dataset.platform && btn.dataset.platform !== 'yandex' && btn.dataset.platform !== 'tiktok' && btn.dataset.platform !== 'facebook') setPlatform(btn.dataset.platform, false);
      openLinkImportModal(btn.dataset.platform || '');
    });
  });
  // "Create playlist" → import from Spotify / Apple Music: the same dialogs as in Settings → Integrations
  [['btn-cpm-spotify', 'btn-open-spotify-import'], ['btn-cpm-apple', 'btn-open-apple-import']].forEach(([from, to]) => {
    const b = document.getElementById(from);
    if (b) b.addEventListener('click', () => {
      if (el.createPlaylistModal) eclipseCloseModal(el.createPlaylistModal);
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
}

function wireQuerySelectorAll4() {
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
}

function wireAddEventListener16() {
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
    if (cacheAudioSize) { I18N.text(cacheAudioSize, 'calculating...'); cacheAudioSize.dataset.val = '0'; }
    if (cacheWebSize) { I18N.text(cacheWebSize, 'calculating...'); cacheWebSize.dataset.val = '0'; }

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
}

function wireMouseBack() {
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
}

function wireBarVisualizer() {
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
}

function wireTvkTopHover() {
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
}
