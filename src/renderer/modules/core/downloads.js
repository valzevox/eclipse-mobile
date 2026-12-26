// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireI18N2() {
  // shown often but not on the page until then (a song's menu, everyday messages): asked for along with the page
  if (I18N.known) I18N.known(['Play next', 'Add to queue', 'Add to playlist…', 'Add to favorites', 'Remove from favorites', 'Go to artist',
    'Download…', 'Remove from playlist', 'Playing next', 'Added to queue', 'Already in the queue', 'Added to "{0}"', 'Already in "{0}"',
    'Added {0} tracks to "{1}"', 'Playlist deleted', 'Link copied{0}', 'Removed from library', 'Could not play this song. Try again or skip.',
    'Offline: connect to the internet to search new tracks', 'No matching tracks. Try a different search', 'Search for "{0}"', 'Actions',
    'Playlists', 'Favorites', 'In playlists', 'Queue', 'History', 'Library', 'Online', 'Discover', 'View', 'Audio', 'Your stats',
    'Repeat: playlist', 'Repeat: this song', 'Start radio', 'Radio · {0}', 'Radio · {0} and {1} more', 'Sleep timer: {0} min', 'Sleep timer: end of track', 'Sleep timer: end of queue', 'Sleep timer: after {0} songs', 'Sleep timer: at {0}',
    'End of track', 'End of queue', 'Songs left: {0}']);
}

function wireBtnCancelRenameTrack() {
  if (el.btnCancelRenameTrack) el.btnCancelRenameTrack.addEventListener('click', () => eclipseCloseModal(el.renameTrackModal));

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

      if (el.renameTrackModal) eclipseCloseModal(el.renameTrackModal);
      eclipseShowToast(Tm('Track info updated'), 'info');
    });
  }
}

function wireBtnDmLike() {
  if (btnDmLike) btnDmLike.addEventListener('click', () => rateDailyMix(true));
  if (btnDmDislike) btnDmDislike.addEventListener('click', () => rateDailyMix(false));
}

function wireBtnDownloadAlbum() {
  if (btnDownloadAlbum) {
    btnDownloadAlbum.addEventListener('click', (e) => {
      e.stopPropagation();
      const d = albumDownload;
      if (!d || !d.items.length) return;
      if (d.busy) { eclipseShowToast(Tm('This album is downloading: {0}', d.progress), 'info'); return; }
      const missing = d.items.filter((_, i) => !d.downloaded[i]);
      if (!missing.length) { eclipseShowToast(Tm('This album is already downloaded'), 'info'); return; }
      const byId = new Map(d.items.map((t, i) => [t.id, d.sources[i]]));
      if (missing.length < d.items.length) eclipseShowToast(Tm('{0} of {1} songs are already downloaded: getting the rest', d.items.length - missing.length, d.items.length), 'info');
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
}

function wireFavoritesTracksList() {
  initListReordering({
    container: el.favoritesTracksList,
    itemSelector: '.track-row',
    isFilterActive: () => Boolean(el.favoritesSearchInput && el.favoritesSearchInput.value.trim()) || getTrackSortMode('favorites') !== 'manual',
    setOrder: (fromIdx, toIdx) => {
      const [moved] = state.favorites.splice(fromIdx, 1);
      state.favorites.splice(toIdx, 0, moved);
      localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      if (el.favoritesSubtitle) {
        I18N.text(el.favoritesSubtitle, '{0} tracks saved', state.favorites.length);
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
}

function wireBtnConfirmSavePreset() {
  if (el.btnConfirmSavePreset) {
    el.btnConfirmSavePreset.addEventListener('click', () => {
      const name = el.newPresetName ? el.newPresetName.value : '';
      if (name.trim()) {
        saveCustomPreset(name);
        if (el.savePresetModal) eclipseCloseModal(el.savePresetModal);
      }
    });
  }
}

function wireBtnConfirmRenamePreset() {
  if (el.btnConfirmRenamePreset) {
    el.btnConfirmRenamePreset.addEventListener('click', () => {
      const name = el.renamePresetName ? el.renamePresetName.value : '';
      if (name.trim() && state.presetToRenameId) {
        renameCustomPreset(state.presetToRenameId, name);
        if (el.renamePresetModal) eclipseCloseModal(el.renamePresetModal);
      }
    });
  }
}

function wireSearchIconBtn() {
  if (el.searchIconBtn) {
    el.searchIconBtn.addEventListener('click', () => {
      const val = el.searchInput ? el.searchInput.value.trim() : '';
      if (val) { rememberSearch(val); performSearch(val); } else if (el.searchInput) el.searchInput.focus();
    });
  }
}

function wireBtnConfirmNewPlaylist() {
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
        if (pl) eclipseShowToast(pl.tracks.length === 1 ? Tm('Added to "{0}"', pl.name) : Tm('Added {0} tracks to "{1}"', pl.tracks.length, pl.name), 'success');
      } else {
        createPlaylist(name);
      }
      if (el.createPlaylistModal) eclipseCloseModal(el.createPlaylistModal);
    });
  }
}

function wireBtnCssClear() {
  if (btnCssClear) btnCssClear.addEventListener('click', () => {
    const current = localStorage.getItem('eclipse_custom_css') || '';
    if (current.trim()) localStorage.setItem('eclipse_custom_css_backup', current);
    if (cssEditorInstance) cssEditorInstance.setValue('');
    else { localStorage.removeItem('eclipse_custom_css'); applyCustomStyles(); }
  });
}

function wireBtnCssRestore() {
  if (btnCssRestore) btnCssRestore.addEventListener('click', () => {
    const backup = localStorage.getItem('eclipse_custom_css_backup');
    if (!backup) { eclipseShowToast(Tm('Nothing to restore'), 'info'); return; }
    if (cssEditorInstance) cssEditorInstance.setValue(backup);
    else { localStorage.setItem('eclipse_custom_css', backup); applyCustomStyles(); }
  });
}

function wireQuerySelectorAll2() {
  document.querySelectorAll('.format-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      setDownloadFormat(chip.dataset.format);
    });
  });
}

function wireBtnCloseDownloadModal() {
  if (el.btnCloseDownloadModal) {
    el.btnCloseDownloadModal.addEventListener('click', () => {
      if (!cancelCurrentDownload()) {
        if (el.downloadModal) eclipseCloseModal(el.downloadModal);
      }
    });
  }

  if (el.btnCancelDownload) {
    el.btnCancelDownload.addEventListener('click', () => {
      if (!cancelCurrentDownload()) {
        if (el.downloadModal) eclipseCloseModal(el.downloadModal);
      }
    });
  }

  if (el.btnPlaybarTrim) {
    el.btnPlaybarTrim.addEventListener('click', () => {
      if (state.currentTrack) {
        openTrimModalForTrack(state.currentTrack);
      } else {
        eclipseShowToast(Tm('No track currently playing'), 'info');
      }
    });
  }

  if (el.btnPlaybarMore) {
    el.btnPlaybarMore.addEventListener('click', () => {
      if (state.currentTrack) {
        openDownloadModal(state.currentTrack);
      } else {
        eclipseShowToast(Tm('No track currently playing'), 'info');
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
          if (done) eclipseShowToast(lastDir ? Tm('Stopped. {0} of {1} songs were downloaded to {2}', done, tracks.length, lastDir) : Tm('Stopped. {0} of {1} songs were downloaded', done, tracks.length), 'info');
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
          eclipseShowToast(Tm('Downloaded {0}/{1} ({2} failed)', done + skipped, total, failedTracks.length), 'error');
          return;
        }
        downloadBatch = null;
        if (el.downloadModal) eclipseCloseModal(el.downloadModal);
        eclipseShowToast(lastDir ? Tm('Downloaded {0} tracks to {1}', done, lastDir) + (skipped ? ` (${summary.slice(1).join(', ')})` : '') : summary.join(' · '), 'success');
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
        eclipseShowToast(Tm('Trim end must be after start'), 'error');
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

      eclipseShowToast(Tm('Downloading: {0}', `${t.title || T('Track')} (.${selectedFormat})`), 'info');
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
          eclipseShowToast(Tm('Download complete: saved as {0}', d.filename), 'info');
          if (el.downloadModal) eclipseCloseModal(el.downloadModal);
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

        eclipseShowToast(Tm('Download complete: saved to {0}', `${dataEncode.directory ? dataEncode.directory + '/' : ''}${dataEncode.filename}`), 'info');
        if (el.downloadModal) eclipseCloseModal(el.downloadModal);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Download error:', err);
        eclipseShowToast(Tm('Download failed: {0}', err.message), 'error');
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
}

function wireBtnDownloadPlaylist() {
  if (btnDownloadPlaylist) {
    btnDownloadPlaylist.addEventListener('click', () => {
      const pl = (state.playlists || []).find(p => p.id === state.currentPlaylistId);
      openDownloadAllModal(pl);
    });
  }
}

function wireBtnDownloadFavorites() {
  if (btnDownloadFavorites) {
    btnDownloadFavorites.addEventListener('click', () => {
      openDownloadAllModal({ name: 'Favorites', tracks: sortTracksFor('favorites', state.favorites || []) }, 'Download favorites');
    });
  }
}

function wireTracks() {
  if (btnMultiDownload) {
    btnMultiDownload.addEventListener('click', () => {
      const tracks = [...multiSel.tracks.values()];
      if (!tracks.length) return;
      openDownloadAllModal({ name: multiSel.context === 'favorites' ? 'Favorites' : ((state.playlists || []).find(p => p.id === state.currentPlaylistId) || {}).name || 'Songs', tracks },
        tracks.length === 1 ? Tm('Download {0} song', 1) : Tm('Download {0} songs', tracks.length));
    });
  }
}

function wireGetElementById10() {
  cacheBars = {
    audio: { canvas: document.getElementById('cache-audio-bar'), current: 0, from: 0, to: 0, t0: 0, dur: 0 },
    web: { canvas: document.getElementById('cache-web-bar'), current: 0, from: 0, to: 0, t0: 0, dur: 0 }
  };
}

const cacheWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function wireBtnCancelCache() {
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
}

function wireElectronAPI15() {
  if (btnChangeDownloadFolder) {
    btnChangeDownloadFolder.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.pickDownloadDir) return;
      if (btnChangeDownloadFolder.disabled) return;
      let info = null;
      try { info = await window.electronAPI.getDownloadDir(); } catch (e) {}
      const dir = await window.electronAPI.pickDownloadDir();
      if (!dir) return;
      if (info && info.dir && dir === info.dir) {
        eclipseShowToast(Tm('This is already the download folder'));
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
        eclipseShowToast((res && res.error) || Tm('Could not change the download folder'), 'error');
        return;
      }
      updateDownloadFolderUI();
      updateDownloadCaptionPath();
      eclipseShowToast(Tm('Downloads will be saved to {0}', res.dir));
    });
  }
}

function wireElectronAPI16() {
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
        eclipseShowToast((res && res.error) || Tm('Could not reset the download folder'), 'error');
        return;
      }
      updateDownloadFolderUI();
      eclipseShowToast(Tm('Download folder reset to default'));
    });
  }
}

function wireBtnDeleteOfflineTrack() {
  if (btnDeleteOfflineTrack) {
    btnDeleteOfflineTrack.addEventListener('click', async () => {
      if (!trackToDownload || !trackToDownload.id) return;
      try {
        await fetch(`http://127.0.0.1:${state.serverPort}/api/offline-delete?id=${encodeURIComponent(trackToDownload.id)}`, { method: 'POST' });
        eclipseShowToast(Tm('Track removed from offline cache'));
        updateOfflineStorageUI();
        if (el.downloadModal) eclipseCloseModal(el.downloadModal);
      } catch (e) {
        eclipseShowToast(Tm('Failed to delete offline track'));
      }
    });
  }
}

function wireBtnClearOffline() {
  if (btnClearOffline && clearOfflineModal) {
    btnClearOffline.addEventListener('click', () => {
      eclipseOpenModal(clearOfflineModal);
    });
  }
  if (btnCancelClearOffline && clearOfflineModal) {
    btnCancelClearOffline.addEventListener('click', () => {
      eclipseCloseModal(clearOfflineModal);
    });
  }
  if (btnConfirmClearOffline && clearOfflineModal) {
    btnConfirmClearOffline.addEventListener('click', async () => {
      try {
        await fetch(`http://127.0.0.1:${state.serverPort}/api/clear-offline-library`, { method: 'POST' });
        eclipseShowToast(Tm('Offline library cleared'));
        updateOfflineStorageUI();
      } catch (e) {
        eclipseShowToast(Tm('Failed to clear offline library'));
      }
      eclipseCloseModal(clearOfflineModal);
    });
  }
}

function wireNativeAudio2() {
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
      eclipseShowToast(trim ? Tm('Trim saved: {0} – {1}', T.formatPreciseTime(trim.start), T.formatPreciseTime(trim.end)) : Tm('That keeps the whole song, so there is no trim'), trim ? 'success' : 'info');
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
      eclipseShowToast(Tm('Trim removed'), 'info');
    });
    if (el.nativeAudio) el.nativeAudio.addEventListener('timeupdate', () => {
      const pane = document.getElementById('dl-pane-trim');
      if (pane && !pane.classList.contains('hidden') && el.downloadModal && !el.downloadModal.classList.contains('hidden')) updateTrimPlayhead();
    });
  })();
}
