// modules/library.js
// Library: playlists, albums, favorites, sorting, multi-select, track art, downloads and trimming.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function migrateAddedAt() {
  // the same song favourited from several places (album row, player bar, search) was kept once per source (#10)
  const favorites = backfillAddedAt(dedupeFavoriteTracks(state.favorites), true);
  if (favorites !== state.favorites) {
    state.favorites = favorites;
    localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
  }
  let playlistsChanged = false;
  for (const pl of state.playlists) {
    if (!pl || !Array.isArray(pl.tracks)) continue;
    const tracks = backfillAddedAt(pl.tracks, false);
    if (tracks !== pl.tracks) {
      pl.tracks = tracks;
      playlistsChanged = true;
    }
  }
  if (playlistsChanged) localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
}

function getTrackArt(t) {
  try {
    return JSON.parse(localStorage.getItem('eclipse_track_art') || '{}')[getTrackCanonicalId(t)] || {};
  } catch (e) {
    return {};
  }
}

function setTrackArt(t, patch) {
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem('eclipse_track_art') || '{}');
  } catch (e) {}
  const id = getTrackCanonicalId(t);
  if (!id) return;
  const cur = { ...(all[id] || {}), ...patch };
  for (const k in cur) if (!cur[k]) delete cur[k];
  if (Object.keys(cur).length) all[id] = cur; else delete all[id];
  localStorage.setItem('eclipse_track_art', JSON.stringify(all));
}

async function resolveAlbumTrack(album, t) {
  if (!album || !t) return null;
  const albumId = album.id || '';
  const trackNo = t.no != null ? t.no : 1;
  const cacheKey = `${albumId}:${trackNo}`;
  if (albumResolved.has(cacheKey)) {
    return albumResolved.get(cacheKey);
  }

  const query = `${t.artist || album.artist || ''} ${t.title || ''}`.trim();
  const platform = state.platform || 'youtube';
  let picked = null;
  try {
    const url = `http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(query)}&platform=${platform}&limit=5`;
    const res = await fetch(url);
    const data = await res.json();
    const results = (data && Array.isArray(data.tracks)) ? data.tracks.slice(0, 5) : [];
    if (results.length > 0) {
      const normAlbumTitle = normalizeMatchText((t.title || '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/\b(feat|ft)\b.*$/i, ''));
      const targetSec = t.durationMs ? t.durationMs / 1000 : null;
      const matching = normAlbumTitle
        ? results.filter(cand => normalizeMatchText(cand.title).includes(normAlbumTitle))
        : [];

      if (matching.length > 0) {
        if (targetSec != null) {
          picked = matching.find(c => {
            const cSec = toSeconds(c.duration);
            return cSec > 0 && Math.abs(cSec - targetSec) <= 6;
          }) || matching[0];
        } else {
          picked = matching[0];
        }
      }
    }
  } catch (err) {
    console.warn('[albums] resolve error:', err);
  }

  if (picked) {
    albumResolved.set(cacheKey, picked);
    capMap(albumResolved, 200);
  }
  return picked;
}

function isEpisodeAlbum(tracks) {
  if (!tracks || tracks.length < 4) return false;
  const chapterLike = tracks.filter(t => /^(kapitel|inhaltsangabe|titelmusik|teil|chapter)\b|\((teil|kapitel|part|chapter)\s*\d+\)/i.test((t.title || '').trim())).length;
  return chapterLike / tracks.length >= 0.6;
}

async function playEpisodeAlbum(album, tracks, runId) {
  const totalSec = tracks.reduce((a, t) => a + (t.durationMs || 0), 0) / 1000;
  const platform = state.platform || 'youtube';
  const queries = [
    `${album.artist || ''} ${album.title || ''} ganzes Hörspiel`.trim(),
    `${album.artist || ''} ${album.title || ''}`.trim()
  ];
  let picked = null;
  for (const query of queries) {
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(query)}&platform=${platform}&limit=8`);
      const data = await res.json();
      const results = (data && Array.isArray(data.tracks)) ? data.tracks : [];
      const epTitle = normalizeMatchText((album.title || '').replace(/^\s*folge\s*\d+\s*[:\-]?\s*/i, '').replace(/\(.*?\)/g, ''));
      const epNum = ((album.title || '').match(/folge\s*(\d+)/i) || [])[1];
      const long = results.filter(c => {
        if (toSeconds(c.duration) < 600) return false;
        const ct = normalizeMatchText(c.title);
        if (epTitle && ct.includes(epTitle)) return true;
        return !!epNum && new RegExp('folge\\s*' + epNum + '(\\D|$)').test(ct);
      });
      if (long.length) {
        picked = long.slice().sort((a, b) => Math.abs(toSeconds(a.duration) - totalSec) - Math.abs(toSeconds(b.duration) - totalSec))[0];
        break;
      }
    } catch (e) {}
  }
  if (currentAlbumPlayRunId !== runId) return;
  if (!picked) {
    eclipseShowToast(Tm('This album does not exist'), 'warning');
    return;
  }
  playTrack(picked, [picked], 0, 'album');
}

async function playAlbumFrom(album, tracks, startIndex = 0) {
  if (!album || !tracks || !tracks.length) return;
  const runId = ++currentAlbumPlayRunId;

  const toastTimer = setTimeout(() => {
    eclipseShowToast(Tm('Finding tracks…'), 'info');
  }, 800);

  if (isEpisodeAlbum(tracks)) {
    await playEpisodeAlbum(album, tracks, runId);
    clearTimeout(toastTimer);
    return;
  }

  const startIdx = Math.max(0, Math.min(startIndex, tracks.length - 1));
  const firstResolved = await resolveAlbumTrack(album, tracks[startIdx]);
  clearTimeout(toastTimer);

  if (currentAlbumPlayRunId !== runId) return;

  if (!firstResolved) {
    eclipseShowToast(Tm('This album does not exist'), 'warning');
    return;
  }

  playTrack(firstResolved, [firstResolved], 0, 'album');

  const hasBusy = typeof beginBusy === 'function';
  if (hasBusy) beginBusy('import');

  try {
    const remaining = tracks.map((t, idx) => ({ t, idx })).filter(item => item.idx !== startIdx);
    const resolvedMap = new Map();
    let skippedCount = 0;

    await pool(remaining, 4, async (item) => {
      if (currentAlbumPlayRunId !== runId) return;
      const resTrack = await resolveAlbumTrack(album, item.t);
      if (currentAlbumPlayRunId !== runId) return;
      if (resTrack) {
        resolvedMap.set(item.idx, resTrack);
      } else {
        skippedCount++;
      }
    });

    if (currentAlbumPlayRunId !== runId) return;

    // the album continues after the song that was clicked; the earlier songs come after the last one
    // (they used to be queued right after it, so Next on track 4 played track 1)
    for (let k = 1; k < tracks.length; k++) {
      const i = (startIdx + k) % tracks.length;
      const cand = resolvedMap.get(i);
      if (!cand) continue;
      const alreadyInQueue = state.queue.some(q => isSameTrack(q, cand));
      if (!alreadyInQueue) {
        state.queue.push(cand);
      }
    }
    updateQueueBadge();
    if (state.currentView === 'queue') renderQueueView();

    if (skippedCount > 0) {
      eclipseShowToast(Tm('{0} tracks not found', skippedCount), 'warning');
    }
  } finally {
    if (hasBusy) endBusy('import');
  }
}

function setSavedAlbums(list) {
  try { localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify(list)); } catch (e) {}
  updateAlbumsCount();
  if (state.currentView === 'albums') renderSavedAlbums();
}

function updateAlbumsCount() {
  const n = getSavedAlbums().length;
  const badge = document.getElementById('albums-count');
  if (badge) badge.textContent = n;
  const sub = document.getElementById('albums-subtitle');
  if (sub) I18N.text(sub, n === 1 ? Tm('{0} album saved', n) : Tm('{0} albums saved', n));
}

function renderSavedAlbums() {
  const grid = document.getElementById('saved-albums-grid');
  if (!grid) return;
  updateAlbumsCount();
  const albums = sortedLibrary('albums', getSavedAlbums());
  if (!albums.length) {
    grid.innerHTML = '<div class="empty-hint" data-i18n>No saved albums yet. Open an album and tap the heart to save it.</div>';
    return;
  }
  renderAlbumCards(grid, albums, (a) => [a.type && a.type !== 'Album' ? a.type : '', a.artist, a.year].filter(Boolean).join(' · '));
}

function applyShowAlbums() {
  const show = localStorage.getItem('eclipse_show_albums') === '1';
  document.body.classList.toggle('hide-albums-tab', !show);
  if (el.navAlbums) el.navAlbums.classList.toggle('nav-collapsed', !show);
  if (btnShowAlbums) btnShowAlbums.classList.toggle('active', show);
  if (!show && state.currentView === 'albums') switchView('discover');
  refreshStacks();
  updateNavIndicator(false);
}

function updateSaveAlbumButton() {
  const btn = document.getElementById('btn-save-album');
  if (!btn || !albumOnPage) return;
  const saved = Lib.isAlbumSaved(getSavedAlbums(), albumOnPage);
  btn.classList.toggle('active', saved);
  btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
  btn.setAttribute('data-i18n-attr', 'title aria-label');
  I18N.attr(btn, 'title', saved ? 'Remove from your albums' : 'Save album');
  btn.setAttribute('aria-label', btn.title);
  const svg = btn.querySelector('svg');
  if (svg) svg.setAttribute('fill', saved ? 'currentColor' : 'none');
}

function showAlbumExtras(album) {
  albumOnPage = album;
  const isMix = album.type === 'Daily Mix';
  if (btnSaveAlbum) btnSaveAlbum.hidden = isMix || !!album.ready;
  const page = document.getElementById('view-album');
  if (page) {
    page.classList.toggle('song-list', !!album.ready); // small header: the songs are what it is opened for
    page.classList.toggle('mixed-songs', isMix || !!album.ready);
  }
  updateSaveAlbumButton();
  const box = document.getElementById('daily-mix-feedback');
  if (!box) return;
  box.classList.toggle('hidden', !isMix || Lib.isMixRated(getMixFeedback(), album.id));
  box.classList.remove('fading-out');
  box.querySelectorAll('.daily-mix-rate-btn').forEach(b => b.classList.remove('active'));
}

function renderAlbumDownloadButton() {
  const btn = document.getElementById('btn-download-album');
  if (!btn) return;
  const d = albumDownload;
  const items = d ? d.items : [];
  const all = !!d && items.length > 0 && d.downloaded.length === items.length && d.downloaded.every(Boolean);
  btn.disabled = !items.length;
  btn.classList.toggle('is-done', all && !(d && d.busy));
  btn.classList.toggle('is-busy', !!(d && d.busy));
  const prog = btn.querySelector('.dl-album-progress');
  if (prog) prog.textContent = d && d.busy ? d.progress : '';
  btn.title = d && d.busy ? Tf('Downloading {0}', d.progress) : all ? T('Album downloaded') : T('Download album');
  btn.setAttribute('aria-label', btn.title);
}

async function refreshAlbumDownloadState(d) {
  if (!d || !state.serverPort) return;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/downloaded-status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks: d.items.map((t) => ({ title: t.title || '', artist: t.artist || '', id: String(t.id || '') })) }),
    });
    const data = await res.json();
    if (albumDownload !== d || !data || !data.success || !Array.isArray(data.downloaded)) return;
    d.downloaded = data.downloaded.map(Boolean);
  } catch (e) {}
  if (albumDownload === d) renderAlbumDownloadButton();
}

// items: the rows of the album page; sources: the album's own songs (found on YouTube when downloaded)
function setupAlbumDownload(album, items, sources, isMix) {
  // a download of another album still running keeps its own object; this page gets a new one
  const keep = (items || []).map((t, i) => ({ t, src: (sources || [])[i] })).filter((x) => x.t && x.t.platform !== 'local');
  albumDownload = { album, items: keep.map((x) => x.t), sources: keep.map((x) => x.src), isMix, downloaded: [], busy: false, progress: '' };
  renderAlbumDownloadButton();
  refreshAlbumDownloadState(albumDownload);
}

function resetAlbumDownload() {
  albumDownload = null;
  renderAlbumDownloadButton();
}

// An album from iTunes (its songs are found on YouTube when played), or a Daily Mix (album.type 'Daily Mix',
// its songs already in album.tracks, playable as they are), or a list from Home (album.ready, its songs come from
// album.load(); see modules/home-lists.js)
async function openAlbum(album) {
  if (!album || !album.id) return;
  const runId = ++currentAlbumRunId;
  // songs that play as they are, not an album whose songs are looked up
  const isMix = album.type === 'Daily Mix' || !!album.ready;
  const kind = album.type || 'Album';

  state.previousView = state.currentView;
  switchView('album');
  showAlbumExtras(album);
  resetAlbumDownload();

  const coverEl = document.getElementById('album-detail-cover');
  const drawCover = () => {
    if (!coverEl) return;
    if (Array.isArray(album.gridCovers) && album.gridCovers.length >= 4) {
      coverEl.innerHTML = `<div class="sp-grid-cover album-grid-cover">${album.gridCovers.slice(0, 4).map(c => `<img loading="lazy" decoding="async" src="${escapeHtml(c)}" alt="" />`).join('')}</div>`;
    } else {
      coverEl.innerHTML = album.cover
        ? `<img loading="lazy" decoding="async" src="${escapeHtml(album.cover)}" alt="${escapeHtml(album.title)}" style="width:100%;height:100%;aspect-ratio:1;border-radius:20px;object-fit:cover;box-shadow:none;" />`
        : '<div style="width:100%;height:100%;aspect-ratio:1;border-radius:20px;background:var(--md-sys-color-surface-container);"></div>';
    }
  };
  drawCover();

  const titleEl = document.getElementById('album-detail-title');
  // a list opened from Home is named by Eclipse ("Party"), so its name follows the language
  const listName = album.ready && album.title ? I18N.englishOf(album.title) : undefined;
  if (titleEl) { if (listName) I18N.text(titleEl, listName); else if (album.title) titleEl.textContent = album.title; else I18N.text(titleEl, 'Untitled album'); }

  const artistBtn = document.getElementById('album-detail-artist');
  const setAlbumArtist = (name) => {
    if (!artistBtn) return;
    artistBtn.textContent = name;
    // a mix lists the artists it was made from: nothing to open
    artistBtn.title = isMix ? '' : Tf('View {0}', name);
    artistBtn.classList.toggle('is-static', isMix);
    artistBtn.onclick = isMix ? null : () => {
      if (name && typeof openArtistProfile === 'function') openArtistProfile(name);
    };
  };
  setAlbumArtist(album.artist || '');

  const countEl = document.getElementById('album-detail-count');
  const baseCount = album.trackCount ? (album.trackCount === 1 ? Tm('1 track') : Tm('{0} tracks', album.trackCount)) : '';
  const initialMeta = [kind && Tm(kind), album.year, baseCount].filter(Boolean);
  if (countEl) I18N.text(countEl, initialMeta.map((_, i) => `{${i}}`).join(' · '), ...initialMeta);

  const albumView = document.getElementById('view-album');
  const albumHeroFx = document.getElementById('album-hero-fx');
  const drawColors = () => {
  const colorCover = album.cover || (album.gridCovers && album.gridCovers[0]) || '';
  if (albumHeroFx) {
    albumHeroFx.style.backgroundImage = colorCover ? `url("${colorCover}")` : '';
  }
  if (colorCover) {
    getCoverDominantColors(colorCover).then(([domColor]) => {
      if (state.currentView === 'album' && currentAlbumRunId === runId) {
        if (albumView) albumView.style.setProperty('--playlist-accent-color', domColor);
        if (albumHeroFx) albumHeroFx.style.setProperty('--playlist-accent-color', domColor);
        document.documentElement.style.setProperty('--playlist-accent-color', domColor);
      }
    });
  } else {
    if (albumView) albumView.style.removeProperty('--playlist-accent-color');
    if (albumHeroFx) albumHeroFx.style.removeProperty('--playlist-accent-color');
    document.documentElement.style.removeProperty('--playlist-accent-color');
  }
  };
  drawColors();

  const playAlbumBtnInit = document.getElementById('btn-play-album');
  if (playAlbumBtnInit) {
    playAlbumBtnInit.disabled = true;
    playAlbumBtnInit.onclick = null;
  }

  const listEl = document.getElementById('album-tracks-list');
  if (listEl) {
    listEl.innerHTML = `<div class="m3-loader-container" style="display: flex; justify-content: center; align-items: center; padding: 64px 0; width: 100%;">
      <svg class="g-spinner" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>
    </div>`;
  }

  try {
    let tracks = isMix && Array.isArray(album.tracks) && album.tracks.length ? album.tracks : null;
    let albumArtist = album.artist || '';
    let albumYear = album.year || '';
    if (album.ready) {
      tracks = ((await album.load()) || []).filter((t) => t && t.title && !isBlocked(t));
      if (currentAlbumRunId !== runId) return;
      if (!tracks.length) throw new Error(T('Nothing to play here yet'));
      if (!album.cover) { Object.assign(album, songListCovers(tracks)); drawCover(); drawColors(); }
    }
    if (!tracks) {
      // the id first; the title and artist find the album when the id doesn't (iTunes gives it another id in
      // another country, and saved albums come along from linked devices)
      const q = new URLSearchParams({ id: album.id });
      if (album.title) q.set('title', album.title);
      if (album.artist) q.set('artist', album.artist);
      if (album.source) q.set('source', album.source);
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/album-tracks?${q}`);
      const data = await res.json();
      if (currentAlbumRunId !== runId) return;

      if (!data || !data.success || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        throw new Error(data && data.error ? data.error : 'Failed to load album tracks');
      }
      tracks = data.tracks;
      albumArtist = (data.album && data.album.artist) || albumArtist;
      albumYear = (data.album && data.album.year) || albumYear;
      // opened without a cover (a saved album from a device that had none): the album's own, here and in the saved list
      if (!album.cover && data.album && data.album.cover) {
        album.cover = data.album.cover;
        if (coverEl) coverEl.innerHTML = `<img loading="lazy" decoding="async" src="${escapeHtml(album.cover)}" alt="${escapeHtml(album.title)}" style="width:100%;height:100%;aspect-ratio:1;border-radius:20px;object-fit:cover;box-shadow:none;" />`;
        if (albumHeroFx) albumHeroFx.style.backgroundImage = `url("${album.cover}")`;
        const saved = getSavedAlbums();
        if (saved.some(a => Lib.sameAlbum(a, album) && !a.cover)) setSavedAlbums(saved.map(a => (Lib.sameAlbum(a, album) && !a.cover ? { ...a, cover: album.cover } : a)));
      }
    }

    if (albumArtist && !isMix) setAlbumArtist(albumArtist);

    if (countEl) {
      const parts = [kind && Tm(kind), albumYear, tracks.length === 1 ? Tm('1 track') : Tm('{0} tracks', tracks.length)].filter(Boolean);
      I18N.text(countEl, parts.map((_, i) => `{${i}}`).join(' · '), ...parts);
    }

    album._tracks = tracks;
    if (!album.trackCount) album.trackCount = tracks.length;
    if (!isMix) noteRecentAlbum(album, tracks);

    // a mix's songs play as they are; an album's are found on YouTube (playAlbumFrom)
    const items = tracks.map((t, idx) => (isMix ? { ...t, albumArtist } : {
      id: `${album.id}_${t.disc || 1}_${t.no || (idx + 1)}`,
      title: t.title,
      artist: t.artist || albumArtist,
      albumArtist: albumArtist,
      duration: Math.round((t.durationMs || 0) / 1000),
      durationMs: t.durationMs || 0,
      album: album.title || '',
      cover: album.cover,
      thumbnail: album.cover,
      no: t.no || (idx + 1),
      disc: t.disc || 1,
      ...(t.isExplicit ? { isExplicit: true } : {})
    }));
    const playFrom = (idx) => (isMix ? playTrack(items[idx], items, idx, 'album') : playAlbumFrom(album, tracks, idx));
    setupAlbumDownload(album, items, isMix ? items : tracks, isMix);

    const playAlbumBtn = document.getElementById('btn-play-album');
    if (playAlbumBtn) {
      playAlbumBtn.disabled = false;
      playAlbumBtn.onclick = () => playFrom(0);
    }

    if (listEl) {
      listEl.innerHTML = '';
      const currentCanonicalId = state.currentTrack ? getTrackCanonicalId(state.currentTrack) : '';
      const addRow = (trackItem, idx) => {
        const row = createTrackRow(trackItem, idx, currentCanonicalId, 'album', isMix ? items : tracks, listEl);
        row.addEventListener('click', (e) => {
          if (e.target.closest('.track-row-actions')) return;
          if (e.target.classList.contains('track-row-artist')) {
            e.stopPropagation();
            openTrackArtist(trackItem);
            return;
          }
          e.stopImmediatePropagation();
          playFrom(idx);
        }, true);
        listEl.appendChild(row);
      };
      // liked songs can be thousands: the first screens now, the rest a slice at a time
      const ROWS_AT_ONCE = 100;
      const addRows = (from) => {
        if (currentAlbumRunId !== runId) return;
        items.slice(from, from + ROWS_AT_ONCE).forEach((trackItem, i) => addRow(trackItem, from + i));
        if (from + ROWS_AT_ONCE < items.length) setTimeout(() => { addRows(from + ROWS_AT_ONCE); highlightPlayingRow(); }, 30);
      };
      addRows(0);
      highlightPlayingRow();
      const albumTracksCol = document.querySelector('#view-album .album-tracks-col');
      if (albumTracksCol) {
        albumTracksCol.scrollTop = 0;
        updateFade(albumTracksCol);
        if (!albumTracksCol._fadeBound) {
          albumTracksCol._fadeBound = true;
          albumTracksCol.addEventListener('scroll', () => updateFade(albumTracksCol), { passive: true });
        }
      }
    }
  } catch (err) {
    if (currentAlbumRunId !== runId) return;
    if (listEl) {
      listEl.innerHTML = `<div class="empty-hint" style="color: var(--md-sys-color-error, #ba1a1a);">${album.ready ? '' : '<span data-i18n>Failed to load album:</span> '}${escapeHtml(T(err.message))}</div>`;
    }
  }
}

function updateRowFade(row) {
  if (!row) return;
  const maxScroll = row.scrollWidth - row.clientWidth;
  if (maxScroll <= 0) {
    row.classList.remove('fade-left', 'fade-right');
    return;
  }
  row.classList.toggle('fade-left', row.scrollLeft > 4);
  row.classList.toggle('fade-right', row.scrollLeft < maxScroll - 4);
}

// a mouse wheel over a sideways row scrolls the row while it can still go that way; at its ends the page
// scrolls on (Ctrl+wheel is zoom, left alone)
function wheelRowSideways(row, e) {
  if (e.ctrlKey || e.defaultPrevented || row.scrollWidth <= row.clientWidth + 1) return;
  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if ((delta < 0 && row.scrollLeft > 0) || (delta > 0 && row.scrollLeft < row.scrollWidth - row.clientWidth - 1)) {
    e.preventDefault();
    row.scrollBy({ left: e.deltaMode === 1 ? delta * 40 : delta, behavior: 'smooth' });
  }
}

async function fetchAlbumsForSearch(query, token) {
  let container = document.getElementById('search-albums-container');
  if (!container) {
    const artistContainer = document.getElementById('search-artist-card-container');
    if (artistContainer && artistContainer.parentNode) {
      container = document.createElement('div');
      container.id = 'search-albums-container';
      artistContainer.parentNode.insertBefore(container, artistContainer.nextSibling);
    }
  }
  if (!container) return;

  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/albums/search?q=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (state.searchToken !== token) return;
    if (!data || !data.success || !Array.isArray(data.albums) || data.albums.length === 0) {
      container.innerHTML = '';
      return;
    }

    const albums = data.albums;
    container.innerHTML = `
      <div class="search-albums-section">
        <div class="section-sub-header">
          <h3 data-i18n>Albums</h3>
        </div>
        <div class="search-albums-row">
          ${albums.map(album => {
            const sub = album.year ? `${escapeHtml(album.artist)} · ${escapeHtml(album.year)}` : escapeHtml(album.artist || '');
            return `
              <div class="search-album-card" role="button" tabindex="0">
                <img class="search-album-cover" src="${escapeHtml(album.cover || '')}" alt="${escapeHtml(album.title)}" loading="lazy" />
                <div class="search-album-info">
                  <span class="search-album-title" title="${escapeHtml(album.title)}">${escapeHtml(album.title)}</span>
                  <span class="search-album-sub" title="${sub}">${sub}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const row = container.querySelector('.search-albums-row');
    if (row) {
      bindHorizontalWheel(row);
      requestAnimationFrame(() => updateRowFade(row));
    }

    const cards = container.querySelectorAll('.search-album-card');
    cards.forEach((card, idx) => {
      const album = albums[idx];
      if (!album) return;
      card.addEventListener('click', () => openAlbum(album));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openAlbum(album);
        }
      });
    });
  } catch (e) {
    if (state.searchToken === token && container) {
      container.innerHTML = '';
    }
  }
}

function updateMultiSelectBar() {
  const bar = document.getElementById('multi-select-bar');
  if (!bar) return;
  bar.classList.toggle('hidden', !multiSel.active);
  const count = document.getElementById('multi-select-count');
  if (count) I18N.text(count, '{0} selected', multiSel.tracks.size);
  const hasSel = multiSel.tracks.size > 0;
  ['multi-select-fav', 'multi-select-add', 'multi-select-radio', 'multi-select-download', 'multi-select-remove'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = !hasSel;
  });
}

function rerenderMultiSelectView() {
  if (multiSel.context === 'playlist' && state.currentPlaylistId) openPlaylistDetail(state.currentPlaylistId);
  else if (multiSel.context === 'favorites') eclipseRenderFavoritesView();
}

function exitMultiSelect(rerender = true) {
  if (!multiSel.active) return;
  multiSel.active = false;
  multiSel.tracks.clear();
  document.body.classList.remove('multi-select-on');
  updateMultiSelectBar();
  if (rerender) rerenderMultiSelectView();
}

function startMultiSelect(context) {
  if (multiSel.active) return exitMultiSelect();
  multiSel.active = true;
  multiSel.context = context;
  multiSel.tracks.clear();
  document.body.classList.add('multi-select-on');
  updateMultiSelectBar();
  rerenderMultiSelectView();
}

function toggleTrackSelection(track, row) {
  const key = getTrackCanonicalId(track);
  if (multiSel.tracks.has(key)) multiSel.tracks.delete(key);
  else multiSel.tracks.set(key, track);
  if (row) row.classList.toggle('selected', multiSel.tracks.has(key));
  updateMultiSelectBar();
}

function createTrackRow(track, idx, currentCanonicalId, context, tracks, container) {
    const row = document.createElement('div');
    row.className = 'track-row';
    row.tabIndex = 0;
    const canonicalId = getTrackCanonicalId(track);
    row.dataset.canonicalId = canonicalId;
    row.dataset.trackIndex = String(idx);
    row.dataset.trackId = track.id || '';
    row.dataset.trackTitle = track.title || '';
    row.dataset.trackArtist = track.artist || '';

    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        row.click();
      }
    });

    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openTrackContextMenu(e.clientX, e.clientY, track, context, row);
    });

    const isMatch = currentCanonicalId && canonicalId === currentCanonicalId;
    // in the queue, only the entry that plays: other copies of the song are other entries
    if (context === 'queue') {
      if (isMatch && idx === state.queueIndex) row.classList.add('playing');
    } else if (isMatch) {
      if (state.currentTrackContext === context && state.currentTrackIndexInContext >= 0) {
        if (state.currentTrackIndexInContext === idx) {
          row.classList.add('playing');
        }
      } else {
        row.classList.add('playing');
      }
    }

    const isFav = state.favorites.some(f => isSameSong(f, track));
    const rowThumb = getTrackThumbUrl(track);
    // a mix or a list from Home has songs of many artists: its rows show the cover and the artist
    const isAlbum = context === 'album' && !(albumOnPage && (albumOnPage.ready || albumOnPage.type === 'Daily Mix'));
    const albumArtist = (track.albumArtist || '').trim().toLowerCase();
    const trackArtist = (track.artist || '').trim().toLowerCase();
    const showArtist = isAlbum ? (Boolean(trackArtist) && Boolean(albumArtist) && trackArtist !== albumArtist) : true;
    // [E] before the artist (Settings > Tracks > Show explicit tag hides it)
    const explicitTag = window.EclipseLibrary && window.EclipseLibrary.isTrackExplicit(track) ? '<span data-i18n-attr="title" class="explicit-badge" title="Explicit">E</span>' : '';
    const artistSpan = showArtist ? `<span class="track-row-artist" title="view artist profile" data-i18n-attr="title">${escapeHtml(track.artist || 'unknown artist')}</span>` : '';

    // a search over every source says where each song comes from
    const srcName = context === 'search' && track.source ? ({ ytmusic: 'YT Music', youtube: 'YouTube', soundcloud: 'SoundCloud' })[track.source] : '';
    const srcTag = srcName ? `<span class="track-src" data-src="${track.source}">${srcName}</span>` : '';

    const mvTag = window.EclipseVideo && window.EclipseVideo.available() && window.EclipseVideo.known(track) ? '<span class="track-src mv-tag">MV</span>' : '';

    row.innerHTML = `
    <span class="track-row-index">${(isAlbum && track.no) ? track.no : (idx + 1)}</span>
    ${!isAlbum ? `<img class="track-row-thumb" src="${escapeHtml(listThumb(rowThumb) || '')}" data-full="${escapeHtml(rowThumb || '')}" data-saved="${escapeHtml(track.thumbnail || '')}" data-art="${escapeHtml(JSON.stringify(trackArtCandidates(track)))}" alt="" loading="lazy" decoding="async" onerror="${THUMB_FALLBACK}">` : ''}
    <div class="track-row-info">
    <span class="track-row-title">${escapeHtml(track.title || 'untitled')}</span>
    ${explicitTag || srcTag || mvTag ? `<span class="track-row-artist-wrap">${explicitTag}${mvTag}${srcTag}${artistSpan}</span>` : artistSpan}
    </div>
    <span class="track-row-duration">${formatDuration(track.duration)}</span>
    <div class="track-row-actions">
    <button class="btn-icon-pill btn-row-fav" title="favorite" data-i18n-attr="title">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path></svg>
    </button>
    <button class="btn-icon-pill btn-row-art" title="Customize cover & banner" data-i18n-attr="title">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
    </button>
    <button class="btn-icon-pill btn-row-add-playlist" title="add to playlist" data-i18n-attr="title">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
    </button>
    ${track.platform === 'local' ? `
    <button class="btn-icon-pill btn-row-remove-local delete-btn" title="Remove from library" data-i18n-attr="title">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
    </button>` : ''}
    ${track.platform !== 'local' || isPhoneApp ? `
    <button class="btn-icon-pill btn-row-more" title="download &amp; options" data-i18n-attr="title">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle><circle cx="5" cy="12" r="2"></circle></svg>
    </button>` : ''}
    ${context === 'playlist' ? `
      <button class="btn-icon-pill btn-row-remove-playlist delete-btn" title="remove from playlist">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>` : ''}
      </div>
      `;

      if (multiSel.active && multiSel.context === context) {
        const chk = document.createElement('span');
        chk.className = 'track-row-check';
        chk.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        row.insertBefore(chk, row.firstChild);
        row.classList.add('selectable');
        if (multiSel.tracks.has(canonicalId)) row.classList.add('selected');
      }

      row.addEventListener('click', (e) => {
        if (e.target.closest('.track-row-actions')) return;
        if (multiSel.active && multiSel.context === context) {
          toggleTrackSelection(track, row);
          return;
        }
        if (e.target.classList.contains('track-row-artist')) {
          e.stopPropagation();
          openTrackArtist(track);
          return;
        }
        let clickIndex = idx;
        let currentList = tracks;
        // the row's own object first: with a song in the list twice, the second copy played from the first
        const indexIn = (list) => { const i = list.indexOf(track); return i >= 0 ? i : list.findIndex(t => isSameTrack(t, track)); };
        if (context === 'favorites') {
          currentList = sortTracksFor('favorites', state.favorites);
          clickIndex = indexIn(currentList);
        } else if (context === 'playlist') {
          const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
          if (pl && pl.tracks) {
            currentList = sortTracksFor('playlist', pl.tracks);
            clickIndex = indexIn(currentList);
          }
        } else if (context === 'artist') {
          const artistTracks = (state.currentArtistData && state.currentArtistData.tracks) || tracks;
          if (artistTracks) {
            currentList = artistTracks;
            clickIndex = indexIn(artistTracks);
          }
        } else if (context === 'queue') {
          // the queue as it is now: the rendered list could predate "Play next", and replaying it dropped that song
          currentList = state.queue;
          clickIndex = indexIn(currentList);
        }
        if (context === 'search') rememberSearch(track);
        playTrack(track, currentList, clickIndex >= 0 ? clickIndex : idx, context);
      });

      // A finger tap gets moved onto the nearest element that listens for clicks, and only the buttons did,
      // so a tap on a short song title on a phone hit the heart. Listening here makes the title area its own
      // target; the click still bubbles to the row above, which plays the song.
      if (isPhoneApp) {
        const info = row.querySelector('.track-row-info');
        if (info) info.addEventListener('click', () => {});
      }

      const btnFav = row.querySelector('.btn-row-fav');
      if (btnFav) {
        btnFav.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleFavoriteTrack(track);
          const isFavNow = state.favorites.some(f => isSameSong(f, track));
          const svg = btnFav.querySelector('svg');
          if (svg) svg.setAttribute('fill', isFavNow ? 'currentColor' : 'none');
        });
      }

      const btnArt = row.querySelector('.btn-row-art');
      if (btnArt) {
        btnArt.addEventListener('click', (e) => {
          e.stopPropagation();
          openTrackArtModal(track, btnArt);
        });
      }

      const btnMore = row.querySelector('.btn-row-more');
      if (btnMore) {
        btnMore.addEventListener('click', (e) => {
          e.stopPropagation();
          // phones have no right-click: "..." opens the song's menu there (Download is one of its items)
          if (isPhoneApp) {
            const r = btnMore.getBoundingClientRect();
            openTrackContextMenu(r.right, r.bottom, track, context, row);
            return;
          }
          openDownloadModal(track);
        });
      }

      const btnAddPl = row.querySelector('.btn-row-add-playlist');
      if (btnAddPl) {
        btnAddPl.addEventListener('click', (e) => {
          e.stopPropagation();
          openAddToPlaylistModal(track);
        });
      }

      const btnRemPl = row.querySelector('.btn-row-remove-playlist');
      if (btnRemPl) {
        btnRemPl.addEventListener('click', (e) => {
          e.stopPropagation();
          removeTrackFromCurrentPlaylist(track);
        });
      }

      const btnRemLocal = row.querySelector('.btn-row-remove-local');
      if (btnRemLocal) {
        btnRemLocal.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            await fetch(`http://127.0.0.1:${state.serverPort}/api/library-remove`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: track.id })
            });
            if (Array.isArray(state.localTracks)) {
              state.localTracks = state.localTracks.filter(t => t.id !== track.id);
            }
            if (Array.isArray(tracks)) {
              const tIdx = tracks.findIndex(t => isSameTrack(t, track));
              if (tIdx !== -1) tracks.splice(tIdx, 1);
            }
            updateLocalBadge();
            row.remove();
            if (state.currentView === 'local') {
              if (!state.localTracks || state.localTracks.length === 0) {
                renderLocalView();
              } else if (el.localSubtitle) {
                const query = el.localSearchInput ? el.localSearchInput.value.trim().toLowerCase() : '';
                I18N.text(el.localSubtitle, query ? Tm('{0} of {1} tracks', tracks.length, state.localTracks.length) : Tm('{0} tracks in library', state.localTracks.length));
              }
            }
            eclipseShowToast(Tm('Removed from library'));
          } catch (err) {
            console.warn('Remove local track error:', err);
          }
        });
      }
      
    return row;
}

function closeTrackContextMenu() {
  if (trackMenuEl) {
    trackMenuEl.remove();
    trackMenuEl = null;
  }
}

function getBlocks() {
  let rawA = '', rawS = '';
  try { rawA = localStorage.getItem(BLOCKED_ARTISTS_KEY) || ''; rawS = localStorage.getItem(BLOCKED_SONGS_KEY) || ''; } catch (e) {}
  if (blocksCache && blocksCache.rawA === rawA && blocksCache.rawS === rawS) return blocksCache;
  const parse = (raw) => { try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  blocksCache = { rawA, rawS, artists: parse(rawA).filter((a) => typeof a === 'string'), songs: parse(rawS).filter((t) => t && typeof t === 'object') };
  return blocksCache;
}

function isBlocked(track) {
  const b = getBlocks();
  return (b.artists.length > 0 || b.songs.length > 0) && Lib.isTrackBlocked(b, track);
}

function saveBlocks(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) {}
  blocksCache = null;
  renderBlockedSettings();
  updateArtistBlockButton();
}

function toggleBlockSong(track) {
  const r = Lib.toggleBlockedSong(getBlocks().songs, track);
  saveBlocks(BLOCKED_SONGS_KEY, r.list);
  eclipseShowToast(Tm(r.blocked ? 'Blocked "{0}": it is skipped' : 'Unblocked "{0}"', track.title || ''), 'info');
}

function openTrackContextMenu(x, y, track, context, row) {
  closeTrackContextMenu();
  const isFav = state.favorites.some(f => isSameSong(f, track));
  const items = [
    { label: 'Play', run: () => row.click() },
    { label: 'Play next', run: () => {
      if (!state.queue.length || state.queueIndex < 0) { playTrack(track); return; }
      state.queue = state.queue.filter((t, i) => i <= state.queueIndex || !isSameTrack(t, track));
      const entry = queueEntryFor(track);
      state.queue.splice(state.queueIndex + 1, 0, entry);
      // the filter made a new queue array; keep shuffle's "already heard" list instead of starting over
      if (shuffleBag.queue) shuffleBag.queue = state.queue;
      shuffleBag.next.push(entry);
      updateQueueBadge();
      eclipseShowToast(Tm('Playing next'), 'success');
    } },
    { label: 'Add to queue', run: () => {
      // only songs still to come count: one that already played is queued again
      const upcoming = state.queue.findIndex((t, i) => i > state.queueIndex && isSameTrack(t, track));
      if (upcoming >= 0 || (state.queue[state.queueIndex] && isSameTrack(state.queue[state.queueIndex], track))) {
        eclipseShowToast(Tm('Already in the queue'), 'info');
        return;
      }
      state.queue.push(queueEntryFor(track));
      updateQueueBadge();
      eclipseShowToast(Tm('Added to queue'), 'success');
    } },
    ...(songRadioEnabled() ? [{ label: 'Start radio', run: () => startSongRadio([track]) }] : []),
    { label: 'Add to playlist…', run: () => openAddToPlaylistModal(track) },
    { label: isFav ? 'Remove from favorites' : 'Add to favorites', run: () => {
      toggleFavoriteTrack(track);
      const on = state.favorites.some(f => isSameSong(f, track));
      const svg = row.querySelector('.btn-row-fav svg');
      if (svg) svg.setAttribute('fill', on ? 'currentColor' : 'none');
    } }
  ];
  if (track.artist && !/^unknown artist$/i.test(track.artist)) {
    items.push({ label: 'Go to artist', run: () => openTrackArtist(track) });
  }
  items.push({ label: 'Trim best part', run: () => openTrimModalForTrack(track) });
  if (track.platform === 'local') {
    items.push({ label: track.match ? 'Change the matched song' : 'Choose the matching song', run: () => chooseLocalMatch(track) });
    const remove = row.querySelector('.btn-row-remove-local'); // hidden on phones, the menu stands for it
    if (remove) items.push({ label: 'Remove from library', danger: true, run: () => remove.click() });
  } else {
    items.push({ label: 'Download…', run: () => openDownloadModal(track) });
  }
  if (context === 'playlist') {
    items.push({ label: 'Remove from playlist', danger: true, run: () => removeTrackFromCurrentPlaylist(track) });
  }
  if (track.title) {
    items.push({ label: Lib.isSongBlocked(getBlocks().songs, track) ? 'Unblock song' : 'Block song', run: () => toggleBlockSong(track) });
  }
  if (track.artist && !/^unknown artist$/i.test(track.artist)) {
    const artistName = String(track.artist).split(/\s*(?:,|&|\bfeat\.?|\bft\.?)\s*/i)[0].trim();
    if (artistName) items.push({ label: Lib.isArtistBlocked(getBlocks().artists, artistName) ? 'Unblock artist' : 'Block artist', run: () => toggleBlockArtist(artistName) });
  }

  const menu = document.createElement('div');
  menu.className = 'track-context-menu';
  menu.setAttribute('role', 'menu');
  items.forEach(item => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'track-context-item' + (item.danger ? ' danger' : '');
    b.setAttribute('role', 'menuitem');
    I18N.text(b, item.label);
    b.dataset.i18n = '';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTrackContextMenu();
      item.run();
    });
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
  trackMenuEl = menu;
}

function highlightPlayingRow() {
  const currentCanonicalId = state.currentTrack ? getTrackCanonicalId(state.currentTrack) : '';
  const rows = document.querySelectorAll('.track-row');

  if (!currentCanonicalId) {
    rows.forEach(r => r.classList.remove('playing'));
    return;
  }

  const containers = new Set();
  rows.forEach(r => {
    r.classList.remove('playing');
    if (r.parentElement) containers.add(r.parentElement);
  });

  containers.forEach(container => {
    const matches = Array.from(container.querySelectorAll('.track-row')).filter(r => r.dataset.canonicalId === currentCanonicalId);
    if (matches.length === 1) {
      matches[0].classList.add('playing');
    } else if (matches.length > 1) {
      const targetIdx = String(container === el.queueTracksList ? state.queueIndex : state.currentTrackIndexInContext);
      const exact = matches.find(r => r.dataset.trackIndex === targetIdx);
      if (exact) {
        exact.classList.add('playing');
      } else {
        matches[0].classList.add('playing');
      }
    }
  });
}

// album cards for the artist page and the Albums tab
function renderAlbumCards(container, albums, subOf) {
  container.innerHTML = albums.map(album => {
    const sub = escapeHtml(subOf(album) || '');
    return `
      <div class="search-album-card" role="button" tabindex="0">
        <img class="search-album-cover" src="${escapeHtml(album.cover || '')}" alt="${escapeHtml(album.title || '')}" loading="lazy" decoding="async" />
        <div class="search-album-info">
          <span class="search-album-title" title="${escapeHtml(album.title || '')}">${escapeHtml(album.title || '')}</span>
          <span class="search-album-sub" title="${sub}">${sub}</span>
        </div>
      </div>`;
  }).join('');
  container.querySelectorAll('.search-album-card').forEach((card, idx) => {
    const album = albums[idx];
    if (!album) return;
    card.addEventListener('click', () => openAlbum(album));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAlbum(album);
      }
    });
  });
}

function toggleFavoriteTrack(track) {
  if (!track) return;
  const exists = state.favorites.some(f => isSameSong(f, track));
  
  if (exists) {
    state.favorites = state.favorites.filter(f => !isSameSong(f, track));
  } else {
    state.favorites.unshift(stampAddedAt(track));
  }
  
  localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
  updateFavoritesBadge();
  updateFavoriteIcon();
  if (state.currentView === 'favorites') eclipseRenderFavoritesView();
}

function updateFavoriteIcon() {
  const isFav = !!(state.currentTrack && state.favorites.some(f => isSameSong(f, state.currentTrack)));
  if (el.favIcon) el.favIcon.setAttribute('fill', isFav ? 'currentColor' : 'none');
  if (el.tvkFavIcon) el.tvkFavIcon.setAttribute('fill', isFav ? 'currentColor' : 'none');
  if (el.btnTvkFav) {
    el.btnTvkFav.classList.toggle('active', isFav);
    el.btnTvkFav.setAttribute('aria-pressed', String(isFav));
    el.btnTvkFav.disabled = !state.currentTrack;
  }
}

function updateFavoritesBadge() {
  if (el.favoritesCount) { el.favoritesCount.textContent = state.favorites.length; el.favoritesCount.hidden = !state.favorites.length; }
}

function getTrackSortMode(kind) {
  const stored = localStorage.getItem(TRACK_SORT_KEYS[kind]);
  return TRACK_SORT_MODES.includes(stored) ? stored : 'manual';
}

function setTrackSortMode(kind, mode) {
  localStorage.setItem(TRACK_SORT_KEYS[kind], TRACK_SORT_MODES.includes(mode) ? mode : 'manual');
}

function stampAddedAt(track) {
  return { ...track, addedAt: Date.now() };
}

function eclipseRenderFavoritesView() {
  paintLibraryHub();
  if (hubType !== 'favorites') { renderHubList(); return; }
  const query = el.favoritesSearchInput ? normalizeSearch(el.favoritesSearchInput.value) : '';
  let filtered = state.favorites;
  if (query) {
    filtered = filtered.filter(t => matchesTrackQuery(t, query));
  }
  filtered = sortTracksFor('favorites', filtered);
  if (el.favoritesSort) { el.favoritesSort.value = getTrackSortMode('favorites'); syncSortDropdown('favorites'); }
  if (el.favoritesSubtitle) I18N.text(el.favoritesSubtitle, query ? Tm('{0} of {1} tracks', filtered.length, state.favorites.length) : Tm('{0} tracks saved', state.favorites.length));
  if (el.favoritesTracksList) renderTracks(el.favoritesTracksList, filtered, 'favorites');
}

function getLibrarySort(kind) {
  let v = null;
  try { v = localStorage.getItem((LIBRARY_SORT_KEYS || {})[kind] || ''); } catch (e) {}
  return librarySortMode(kind, v);
}

function sortedLibrary(kind, items) {
  return sortLibrary(kind, items, getLibrarySort(kind), kind === 'artists' ? { plays: (a) => artistPlays(a.name) } : {});
}

function updateLocalBadge() {
  if (el.localCount) { const n = (state.localTracks && state.localTracks.length) || 0; el.localCount.textContent = n; el.localCount.hidden = !n; }
}

function scheduleLocalCoverRefresh() {
  if (localCoverRefreshTimer) clearTimeout(localCoverRefreshTimer);
  localCoverRefreshTimer = null;
  const missing = (state.localTracks || []).filter(t => !t.thumbnail).length;
  if (!missing) { localCoverRefreshCount = 0; return; }
  if (localCoverRefreshCount >= 40) return;
  localCoverRefreshTimer = setTimeout(async () => {
    localCoverRefreshTimer = null;
    if (state.currentView !== 'local') return;
    localCoverRefreshCount++;
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/library`);
      const fresh = await res.json();
      const before = (state.localTracks || []).filter(t => t.thumbnail).length;
      const after = fresh.filter(t => t.thumbnail).length;
      if (after !== before) {
        state.localTracks = fresh;
        renderLocalView(false);
        return;
      }
    } catch (e) {}
    scheduleLocalCoverRefresh();
  }, 15000);
}

async function renderLocalView(forceFetch = true) {
  if (forceFetch || !state.localTracks) {
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/library`);
      state.localTracks = await res.json();
    } catch (e) {
      if (!Array.isArray(state.localTracks)) state.localTracks = [];
    }
  }
  updateLocalBadge();
  paintLocalFinder();
  scheduleLocalCoverRefresh();
  const query = el.localSearchInput ? normalizeSearch(el.localSearchInput.value) : '';
  let filtered = state.localTracks || [];
  if (query) {
    filtered = filtered.filter(t => matchesTrackQuery(t, query));
  }
  if (el.localSubtitle) {
    I18N.text(el.localSubtitle, query ? Tm('{0} of {1} tracks', filtered.length, state.localTracks.length) : Tm('{0} tracks in library', state.localTracks.length));
  }
  if (el.localTracksList) {
    if (!state.localTracks || state.localTracks.length === 0) {
      el.localTracksList.style.paddingTop = '0px';
      el.localTracksList.style.paddingBottom = '0px';
      el.localTracksList.innerHTML = `
        <div class="empty-hint" style="display:flex;flex-direction:column;align-items:center;gap:12px;">
          <span data-i18n>No local tracks in library yet.</span>
          <button class="btn-pill-primary" id="btn-add-local-files-empty" data-i18n>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Add files
          </button>
        </div>`;
      const emptyBtn = el.localTracksList.querySelector('#btn-add-local-files-empty');
      if (emptyBtn) emptyBtn.addEventListener('click', importLocalFiles);
    } else {
      renderTracks(el.localTracksList, filtered, 'local');
    }
  }
}

async function importLocalFiles(opts) {
  if (!window.electronAPI || !window.electronAPI.importAudioFiles) return;
  try {
    const items = await window.electronAPI.importAudioFiles(opts && opts.folder ? { folder: true } : undefined);
    if (!items || items.length === 0) return;

    await fetch(`http://127.0.0.1:${state.serverPort}/api/library-add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items })
    });

    if (state.currentView === 'local') renderLocalView(true);

    let idx = 0;
    async function worker() {
      while (idx < items.length) {
        const item = items[idx++];
        if (!item || !item.id) continue;
        await new Promise(resolve => {
          const url = tokenUrl(`http://127.0.0.1:${state.serverPort}/api/library-file?id=${encodeURIComponent(item.id)}`);
          // set src after construction: new Audio(url) skips the phone bridge's src rewrite
          const a = new Audio();
          a.preload = 'metadata';
          a.src = url;
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            a.src = '';
            resolve();
          };
          a.onloadedmetadata = async () => {
            const dur = Math.round(a.duration || 0);
            if (dur > 0) {
              try {
                await fetch(`http://127.0.0.1:${state.serverPort}/api/library-update`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: item.id, duration: dur })
                });
              } catch (e) {}
            }
            finish();
          };
          a.onerror = () => finish();
          setTimeout(finish, 5000);
        });
      }
    }
    // one at a time on phones: each probe can pull a whole (lossless, so big) file into memory there
    await Promise.all(isPhoneApp ? [worker()] : [worker(), worker()]);

    await renderLocalView(true);
    eclipseShowToast(Tm('Added {0} tracks', items.length));
  } catch (e) {
    console.warn('Import audio files error:', e);
  }
}

// Small-list art: a 44px row doesn't need a 720p frame decoded into RAM (~1.1 MB each).
// Falls back to the full URL via data-full if the small variant 404s.
function listThumb(url) {
  if (!url || !getAdv('light_thumbs', true)) return url;
  const yt = url.match(/^https?:\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/([\w-]{6,})\//);
  if (yt) return `https://i.ytimg.com/vi/${yt[1]}/mqdefault.jpg`;
  if (/(googleusercontent|ggpht)\.com/.test(url)) return url.replace(/=w\d+-h\d+[^&?]*$/, '=w120-h120-l90-rj').replace(/=s\d+[^&?]*$/, '=s120');
  if (/sndcdn\.com/.test(url)) return url.replace(/-(t500x500|original|crop)\./, '-t300x300.');
  return url;
}

// other sizes of a cover we already have (YouTube frames, SoundCloud artwork)
function artVariants(url) {
  if (!url || typeof url !== 'string') return [];
  const yt = url.match(YT_THUMB);
  if (yt) return ['hqdefault', 'mqdefault', 'default'].map((s) => `https://i.ytimg.com/vi/${yt[1]}/${s}.jpg`);
  if (/sndcdn\.com\/.*-(t500x500|original|large|crop|t300x300)\./.test(url)) return ['t500x500', 'large', 't300x300'].map((s) => url.replace(/-(t500x500|original|large|crop|t300x300)\./, `-${s}.`));
  return [];
}

function derivedTrackArt(track) {
  const id = trackYoutubeId(track);
  return id ? artVariants(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`) : [];
}

// every picture worth trying for a song, best first
function trackArtCandidates(track) {
  if (!track) return [];
  const out = [];
  const add = (u) => { if (u && typeof u === 'string' && !out.includes(u)) out.push(u); };
  [getTrackArt(track).cover, track.localThumbnail, track.thumbnail, track.cover, track.image, track.artworkUrl].forEach((u) => { add(u); artVariants(u).forEach(add); });
  derivedTrackArt(track).forEach(add);
  // last: the same picture through the in-app server (kept on disk, so a blocked or dead cover host costs one
  // try), which falls back to the song's iTunes cover by artist and title. Computers only.
  if (!isPhoneApp && state.serverPort && track.title) {
    const first = out.find((u) => /^https?:\/\//.test(u) && !u.startsWith('http://127.0.0.1')) || '';
    add(tokenUrl(`http://127.0.0.1:${state.serverPort}/api/image-proxy?url=${encodeURIComponent(first)}&artist=${encodeURIComponent(track.artist || '')}&title=${encodeURIComponent(track.title)}`));
  }
  return out;
}

// next cover to try in a player <img> whose current one failed ('' when none is left)
function nextPlayerArt(track, img) {
  if (!img || !track) return '';
  if (img.__artTrack !== track) { img.__artTrack = track; img.__artTried = new Set(); }
  const cur = img.getAttribute('src') || '';
  img.__artTried.add(cur);
  const next = trackArtCandidates(track).concat(artVariants(cur)).find((u) => !img.__artTried.has(u));
  if (!next) return '';
  img.__artTried.add(next);
  img.style.display = 'block';
  img.src = next;
  return next;
}

function getTrackThumbUrl(track) {
  if (!track) return '';
  const o = getTrackArt(track).cover;
  if (o) return o;
  if (track.localThumbnail) return track.localThumbnail;
  return track.thumbnail || track.cover || track.image || track.artworkUrl || derivedTrackArt(track)[0] || '';
}

// A song's cover that loaded in place of its saved (missing or dead) one is saved with the song.
function rememberTrackArt(canonicalId, url) {
  if (!canonicalId || !/^https:\/\//.test(url || '')) return;
  const fix = (arr) => {
    let changed = false;
    (arr || []).forEach((t) => {
      if (t && t.thumbnail !== url && getTrackCanonicalId(t) === canonicalId && !getTrackArt(t).cover) { t.thumbnail = url; changed = true; }
    });
    return changed;
  };
  try {
    if (fix(state.favorites)) localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
    if (fix(state.history)) localStorage.setItem('devsize_history', JSON.stringify(state.history));
    let pl = false;
    (state.playlists || []).forEach((p) => { if (p && fix(p.tracks)) pl = true; });
    if (pl) localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
    if (state.currentTrack && getTrackCanonicalId(state.currentTrack) === canonicalId && !getTrackArt(state.currentTrack).cover) state.currentTrack.thumbnail = url;
  } catch (e) {}
}

// onerror of a cover <img>: next candidate (data-full, then data-art, then other sizes), hidden when none is left
function nextTrackArt(img) {
  if (!img) return false;
  const tried = img.__artTried || (img.__artTried = new Set());
  const cur = img.getAttribute('src') || '';
  tried.add(cur);
  let list = [];
  try { list = JSON.parse(img.dataset.art || '[]'); } catch (e) {}
  if (img.dataset.full) list.unshift(img.dataset.full);
  list = list.concat(artVariants(cur));
  const next = list.find((u) => u && !tried.has(u));
  if (!next) { img.style.visibility = 'hidden'; return false; }
  tried.add(next);
  const row = img.closest && img.closest('[data-canonical-id]');
  if (row && !img.__artRemember) {
    img.__artRemember = true;
    img.addEventListener('load', () => {
      const ok = img.getAttribute('src');
      if (img.naturalWidth > 0 && ok && ok !== img.dataset.saved) rememberTrackArt(row.dataset.canonicalId, ok);
    });
  }
  img.style.visibility = '';
  img.src = next;
  return true;
}

// Old saves: give YouTube songs without a cover the one derived from their id (no network), once, when idle.
function backfillTrackArt() {
  const fill = (arr) => {
    let changed = false;
    (arr || []).forEach((t) => {
      if (t && !t.thumbnail && !t.localThumbnail) { const d = derivedTrackArt(t)[0]; if (d) { t.thumbnail = d; changed = true; } }
    });
    return changed;
  };
  try {
    if (fill(state.favorites)) localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
    if (fill(state.history)) localStorage.setItem('devsize_history', JSON.stringify(state.history));
    let pl = false;
    (state.playlists || []).forEach((p) => { if (p && fill(p.tracks)) pl = true; });
    if (pl) localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  } catch (e) {}
}

function renderPlaylistCover(container, playlist, size = 64) {
  if (!container) return;
  container.innerHTML = '';
  container.classList.add('playlist-cover-art');

  function renderFallback() {
    container.innerHTML = '';
    container.classList.remove('cover-single', 'cover-empty');
    const tracks = (playlist && playlist.tracks) ? playlist.tracks : [];
    let firstThumb = null;
    let firstTrack = null;
    for (const t of tracks) {
      const src = getTrackThumbUrl(t);
      if (src) {
        firstThumb = src;
        firstTrack = t;
        break;
      }
    }

    if (firstThumb) {
      container.classList.add('cover-single');
      const img = document.createElement('img');
      img.className = 'cover-single-img';
      img.src = firstThumb;
      img.alt = '';
      img.loading = 'lazy';
      img.style.objectFit = 'cover';
      img.dataset.art = JSON.stringify(trackArtCandidates(firstTrack));
      img.onerror = () => {
        if (nextTrackArt(img)) return;
        container.classList.remove('cover-single');
        container.classList.add('cover-empty');
        container.innerHTML = `<svg width="${Math.round(size * 0.45)}" height="${Math.round(size * 0.45)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`;
      };
      container.appendChild(img);
    } else {
      container.classList.add('cover-empty');
      container.innerHTML = `
        <svg width="${Math.round(size * 0.45)}" height="${Math.round(size * 0.45)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18V5l12-2v13"></path>
          <circle cx="6" cy="18" r="3"></circle>
          <circle cx="18" cy="16" r="3"></circle>
        </svg>
      `;
    }
  }

  if (playlist && playlist.cover && typeof playlist.cover === 'string' && playlist.cover.trim()) {
    container.classList.add('cover-single');
    const img = document.createElement('img');
    img.className = 'cover-single-img';
    img.src = playlist.cover.trim();
    img.alt = '';
    img.loading = 'lazy';
    img.style.objectFit = 'cover';
    img.onerror = () => {
      renderFallback();
    };
    container.appendChild(img);
    return;
  }

  renderFallback();
}

function renderPlaylistsList() {
  renderHomePlaylists();
  if (!el.playlistsList) return;
  el.playlistsList.innerHTML = '';
  if (!state.playlists || state.playlists.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.className = 'playlists-empty-note';
    emptyMsg.style.cssText = 'padding: 24px 12px; text-align: center; color: var(--md-sys-color-on-surface-variant); font-size: calc(13px * var(--font-scale, 1));';
    I18N.text(emptyMsg, 'No playlists yet');
    emptyMsg.dataset.i18n = '';
    el.playlistsList.appendChild(emptyMsg);
    return;
  }
  sortedLibrary('playlists', state.playlists).forEach(pl => {
    const item = document.createElement('div');
    item.className = 'playlist-item';
    item.dataset.playlistId = pl.id;
    if (state.currentView === 'playlist-detail' && state.currentPlaylistId === pl.id) {
      item.classList.add('active');
    }

    const thumbEl = document.createElement('div');
    thumbEl.className = 'playlist-item-thumb';
    renderPlaylistCover(thumbEl, pl, 44);

    const infoEl = document.createElement('div');
    infoEl.className = 'playlist-item-info';
    const trackCount = (pl.tracks || []).length;
    infoEl.innerHTML = `
      <span class="playlist-item-name">${escapeHtml(pl.name || 'untitled')}</span>
      <span class="playlist-item-count" data-i18n>${trackCount} track${trackCount === 1 ? '' : 's'}</span>
    `;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-icon-pill playlist-item-del';
    I18N.attr(delBtn, 'aria-label', 'Delete playlist');
    delBtn.setAttribute('data-i18n-attr', 'aria-label');
    delBtn.style.cssText = 'margin-left:auto;flex-shrink:0;opacity:0.75;';
    delBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.playlists = state.playlists.filter((p) => p.id !== pl.id);
      savePlaylists();
      renderPlaylistsList();
    });

    item.appendChild(thumbEl);
    item.appendChild(infoEl);
    item.appendChild(delBtn);

    item.addEventListener('click', () => {
      openPlaylistDetail(pl.id);
    });
    el.playlistsList.appendChild(item);
  });
}

function initListReordering({ container, itemSelector, setOrder, canDragItem, isFilterActive }) {
  if (!container) return;

  let draggedItem = null;
  let startX = 0;
  let startY = 0;
  let activePointerId = null;
  let isDragging = false;
  let pressTimer = null;
  let autoScrollTimer = null;
  let suppressClick = false;
  let startIndex = -1;
  let targetIndex = -1;
  let itemMetrics = [];
  let items = [];
  let draggedHeight = 0;
  let draggedStartTop = 0;
  let isTouch = false;

  const scrollParent = container.closest('.main-content, .rail-drawer') || container;

  window.addEventListener('click', (e) => {
    if (suppressClick) {
      e.stopImmediatePropagation();
      e.preventDefault();
      suppressClick = false;
    }
  }, true);

  const startDrag = () => {
    if (!draggedItem || isDragging) return;
    isDragging = true;
    suppressClick = true;
    container._isDraggingReorder = true;
    try {
      if (activePointerId !== null && draggedItem.setPointerCapture) {
        draggedItem.setPointerCapture(activePointerId);
      }
    } catch (e) {}

    container.style.userSelect = 'none';
    draggedItem.classList.add('is-dragging');

    items = Array.from(container.querySelectorAll(itemSelector)).filter(el => !canDragItem || canDragItem(el));
    startIndex = items.indexOf(draggedItem);
    targetIndex = startIndex;
    draggedHeight = draggedItem.offsetHeight;
    draggedStartTop = draggedItem.offsetTop;

    itemMetrics = items.map((el, i) => ({
      el,
      index: i,
      top: el.offsetTop,
      height: el.offsetHeight
    }));
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    // a second finger must not hijack a row that is already being moved
    if (draggedItem && isDragging) return;
    clearTimeout(pressTimer);
    if (isFilterActive && isFilterActive()) return;

    const item = e.target.closest(itemSelector);
    if (!item || item.parentElement !== container) return;
    if (canDragItem && !canDragItem(item)) return;

    if (e.target.closest('button, input, select, textarea, .btn-icon-pill, .track-fav, .track-download-btn, .btn-rename-p, .btn-delete-p')) return;

    draggedItem = item;
    startX = e.clientX;
    startY = e.clientY;
    activePointerId = e.pointerId;
    isDragging = false;
    isTouch = e.pointerType === 'touch';

    pressTimer = setTimeout(() => {
      startDrag();
    }, isTouch ? TOUCH_HOLD_MS : 250);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const onPointerMove = (e) => {
    if (!draggedItem) return;

    if (e.pointerId !== activePointerId) return;
    if (!isDragging) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (dist > 7) {
        clearTimeout(pressTimer);
        // a finger that moves before the hold is scrolling the list, not dragging a row
        if (isTouch) { onPointerUp(e); return; }
        startDrag();
      } else {
        return;
      }
    }

    const dy = e.clientY - startY;

    if (scrollParent) {
      const scRect = scrollParent.getBoundingClientRect();
      clearInterval(autoScrollTimer);
      if (e.clientY < scRect.top + 40) {
        autoScrollTimer = setInterval(() => { scrollParent.scrollTop -= 8; }, 16);
      } else if (e.clientY > scRect.bottom - 40) {
        autoScrollTimer = setInterval(() => { scrollParent.scrollTop += 8; }, 16);
      }
    }

    draggedItem.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;

    if (itemMetrics.length <= 1) return;

    const currentCenter = draggedStartTop + (draggedHeight / 2) + dy;
    let newTarget = 0;
    for (let i = 0; i < itemMetrics.length; i++) {
      const m = itemMetrics[i];
      const mid = m.top + (m.height / 2);
      if (currentCenter > mid) {
        newTarget = i;
      }
    }
    newTarget = Math.max(0, Math.min(newTarget, itemMetrics.length - 1));

    if (newTarget !== targetIndex) {
      targetIndex = newTarget;
      const shiftDistance = (itemMetrics.length > 1 && Math.abs(itemMetrics[1].top - itemMetrics[0].top) > 0)
        ? Math.abs(itemMetrics[1].top - itemMetrics[0].top)
        : draggedHeight;

      itemMetrics.forEach(metric => {
        if (metric.el === draggedItem) return;
        if (startIndex < targetIndex) {
          if (metric.index > startIndex && metric.index <= targetIndex) {
            metric.el.style.transform = `translate3d(0, -${shiftDistance}px, 0)`;
            metric.el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
          } else {
            metric.el.style.transform = '';
            metric.el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
          }
        } else if (startIndex > targetIndex) {
          if (metric.index >= targetIndex && metric.index < startIndex) {
            metric.el.style.transform = `translate3d(0, ${shiftDistance}px, 0)`;
            metric.el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
          } else {
            metric.el.style.transform = '';
            metric.el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
          }
        } else {
          metric.el.style.transform = '';
          metric.el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
        }
      });
    }
  };

  const onPointerUp = (e) => {
    if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
    // the browser took the gesture over (it began a scroll): put the row back where it was
    if (e && e.type === 'pointercancel') targetIndex = startIndex;
    clearTimeout(pressTimer);
    clearInterval(autoScrollTimer);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);

    if (!draggedItem) return;

    const item = draggedItem;
    const currentActiveId = activePointerId;
    draggedItem = null;
    activePointerId = null;

    try {
      if (currentActiveId !== null && item.hasPointerCapture && item.hasPointerCapture(currentActiveId)) {
        item.releasePointerCapture(currentActiveId);
      }
    } catch (e) {}

    // the gesture is over: from here on the list scrolls again whatever the finger touches first (isDragging
    // stayed true after a reorder, so a touch that began on a button or between rows could not scroll the list)
    const wasDragging = isDragging;
    isDragging = false;
    if (wasDragging) {
      let targetSlotDy = 0;
      if (targetIndex >= 0 && targetIndex < itemMetrics.length && targetIndex !== startIndex) {
        targetSlotDy = itemMetrics[targetIndex].top - draggedStartTop;
      }

      item.style.transition = 'transform 160ms cubic-bezier(0.2, 0, 0, 1)';
      item.style.transform = `translate3d(0, ${targetSlotDy}px, 0) scale(1)`;

      // Long track lists are virtualised (renderTracks): `items` is only the rendered slice, so positions
      // in it are not positions in the list. Each row knows its real index; without this, a drag in a
      // scrolled list reordered two other songs and saved that.
      const absolute = (i) => {
        const n = items[i] && items[i].dataset.trackIndex !== undefined ? Number(items[i].dataset.trackIndex) : NaN;
        return Number.isFinite(n) ? n : i;
      };
      const fromAbs = startIndex >= 0 ? absolute(startIndex) : -1;
      const toAbs = targetIndex >= 0 ? absolute(targetIndex) : -1;
      const sliceStart = container._lastStartIndex > 0 ? container._lastStartIndex : 0;

      setTimeout(() => {
        if (targetIndex !== startIndex && targetIndex >= 0 && targetIndex < items.length) {
          const targetItem = items[targetIndex];
          if (targetIndex > startIndex) {
            targetItem.after(item);
          } else {
            targetItem.before(item);
          }
        }

        item.classList.remove('is-dragging');
        item.style.transform = '';
        item.style.transition = '';
        item.style.willChange = '';

        items.forEach(el => {
          el.style.transform = '';
          el.style.transition = '';
        });

        container.style.userSelect = '';
        container.classList.add('no-enter-anim');

        container.querySelectorAll('.track-row').forEach((r, i) => {
          r.dataset.trackIndex = String(sliceStart + i);
          const num = r.querySelector('.track-row-index');
          if (num) num.textContent = String(sliceStart + i + 1);
        });

        if (fromAbs !== -1 && toAbs !== -1 && fromAbs !== toAbs) {
          setOrder(fromAbs, toAbs);
        }

        container._isDraggingReorder = false;
        setTimeout(() => { suppressClick = false; }, 80);
      }, 160);
    } else {
      suppressClick = false;
    }
  };

  container.addEventListener('pointerdown', onPointerDown);
  // once a held row is lifted the finger moves it, so the list must not scroll underneath
  container.addEventListener('touchmove', (e) => { if (isDragging && draggedItem) e.preventDefault(); }, { passive: false });
}

// Smart playlists were removed from the phone app (2026-12-17). One saved before keeps the songs it last held
// and becomes an ordinary playlist, so nobody loses a list.
function dropSmartPlaylistRules() {
  let changed = false;
  for (const p of state.playlists || []) if (p && 'smart' in p) { delete p.smart; changed = true; }
  // runs at startup before savePlaylists is set: write the list straight away
  if (changed) localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  return changed;
}

function createPlaylist(name, initialTracks = [], cover = '', { open = true } = {}) {
  if (!name || !name.trim()) return null;
  const newPl = {
    id: 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: name.trim(),
    tracks: Array.isArray(initialTracks)
      ? initialTracks.map(t => (t && typeof t.addedAt === 'number') ? t : stampAddedAt(t))
      : []
  };
  if (cover && typeof cover === 'string' && cover.trim()) {
    newPl.cover = cover.trim();
  }
  state.playlists.push(newPl);
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  renderPlaylistsList();
  if (open) openPlaylistDetail(newPl.id);
  return newPl;
}

function openPlaylistDetail(playlistId) {
  const pl = state.playlists.find(p => p.id === playlistId);
  if (!pl) return;
  // the page shares its scroll with the view it was opened from: opened from "Your playlists" low on the
  // home screen, it showed up halfway down its song list with the header out of sight
  const opening = state.currentView !== 'playlist-detail' || state.currentPlaylistId !== playlistId;
  if (opening) noteRecentPlaylist(playlistId);
  state.currentPlaylistId = playlistId;
  if (el.playlistDetailTitle) el.playlistDetailTitle.textContent = pl.name;
  const query = el.playlistSearchInput ? normalizeSearch(el.playlistSearchInput.value) : '';
  let filtered = pl.tracks;
  if (query) {
    filtered = pl.tracks.filter(t => matchesTrackQuery(t, query));
  }
  filtered = sortTracksFor('playlist', filtered);
  if (el.playlistSort) { el.playlistSort.value = getTrackSortMode('playlist'); syncSortDropdown('playlist'); }
  renderPlaylistDescription(pl);
  renderPlaylistDuplicateButton(pl);
  const totalSec = (pl.tracks || []).reduce((acc, t) => acc + (t.duration || 0), 0);
  const durStr = totalSec > 0 ? ` • ${formatDuration(totalSec)}` : '';
  if (el.playlistDetailCount) {
    const count = document.createElement('span');
    I18N.text(count, '{0}{1}', query ? Tm('{0} of {1} tracks', filtered.length, pl.tracks.length) : pl.tracks.length === 1 ? Tm('1 track') : Tm('{0} tracks', pl.tracks.length), durStr);
    el.playlistDetailCount.replaceChildren(count);
  }
  if (el.playlistDetailCount && typeof sourceBadgeHtml === 'function') el.playlistDetailCount.insertAdjacentHTML('afterbegin', sourceBadgeHtml(pl));
  const detailCover = document.getElementById('playlist-detail-cover');
  if (detailCover) renderPlaylistCover(detailCover, pl, 160);
  const coverSrc = (pl && pl.cover) ? pl.cover : ((pl.tracks && pl.tracks[0]) ? getTrackThumbUrl(pl.tracks[0]) : '');
  const plHeroFx = document.getElementById('playlist-hero-fx');
  if (plHeroFx) {
    plHeroFx.style.backgroundImage = coverSrc ? `url("${coverSrc}")` : '';
  }
  const headerEl = document.querySelector('.playlist-detail-header');
  if (headerEl) {
    if (coverSrc) {
      getCoverDominantColors(coverSrc).then(([domColor]) => {
        if (state.currentPlaylistId === playlistId) {
          headerEl.style.setProperty('--playlist-accent-color', domColor);
          document.documentElement.style.setProperty('--playlist-accent-color', domColor);
        }
      });
    } else {
      headerEl.style.removeProperty('--playlist-accent-color');
      document.documentElement.style.removeProperty('--playlist-accent-color');
    }
  }
  if (opening) { const main = document.querySelector('.main-content'); if (main) main.scrollTop = 0; }
  if (el.playlistTracksList) renderTracks(el.playlistTracksList, filtered, 'playlist');
  switchView('playlist-detail');
  renderPlaylistsList();
}

function renderPlaylistDescription(pl) {
  const desc = document.getElementById('playlist-detail-desc');
  if (!desc || document.activeElement === desc) return;
  desc.textContent = (pl && pl.description) || '';
}

// Play goes through the playlist in the order shown; Shuffle turns shuffle on and starts on a song it picks
function playOpenPlaylist(shuffle) {
  const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
  if (!pl || !pl.tracks || !pl.tracks.length) return;
  const list = sortTracksFor('playlist', pl.tracks);
  setShuffle(shuffle);
  const open = list.filter((t) => !isBlocked(t));
  const from = open.length ? open : list;
  const i = shuffle ? list.indexOf(from[window.EclipseShuffle.pick(shuffleFacts(from), { mode: shuffleStyle() })]) : 0;
  playTrack(list[i], list, i, 'playlist');
}

// Share: the playlist goes inside a link (share-link.js) that opens in the web player or in Eclipse
async function sharePlaylist(pl) {
  const S = window.EclipseShare;
  if (!pl || !S) return;
  let link, count;
  try { const r = await S.encode({ name: pl.name, tracks: pl.tracks || [] }); link = S.webLink(r.payload); count = r.count; } catch (e) { eclipseShowToast(Tm("Couldn't make a link for this playlist"), 'error'); return; }
  if (!count) { eclipseShowToast(Tm("Songs from your own files can't be shared, and this playlist has nothing else"), 'info'); return; }
  const skipped = (pl.tracks || []).length - count;
  const note = skipped > 0 ? ` (${skipped === 1 ? T('1 song from your own files left out') : Tf('{0} songs from your own files left out', skipped)})` : '';
  if (window.electronAPI && window.electronAPI.shareText) { // phones: the share sheet
    const r = await window.electronAPI.shareText(pl.name, `${pl.name} on Eclipse 🎧 ${link}`);
    if (r === 'copied') eclipseShowToast(Tm('Link copied{0}', note), 'success');
    else if (r === 'shared' && note) eclipseShowToast(Tm('Shared{0}', note), 'info');
    else if (r === 'failed') eclipseShowToast(Tm("Couldn't share the link"), 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(link);
    eclipseShowToast(Tm('Link copied. Anyone can open it in the browser or in Eclipse{0}', note), 'success');
  } catch (e) { window.prompt(T('Copy this link'), link); }
}

async function importSharedPlaylist(text) {
  const S = window.EclipseShare;
  const payload = S ? S.payloadFrom(text) : '';
  if (!payload) return false;
  if (importingShare === payload) return true;
  importingShare = payload;
  try {
    const { name, tracks } = await S.decode(payload);
    if (!tracks.length) { eclipseShowToast(Tm('That playlist link has no songs Eclipse can play'), 'info'); return true; }
    // short links carry only YouTube ids: look up titles and artists first
    if (tracks.some(t => t.needsInfo)) { eclipseShowToast(Tm('Adding "{0}"…', name), 'info'); await S.fillInfo(tracks); }
    const key = (list) => list.map(t => `${t.platform}:${t.id}`).join('|');
    const same = state.playlists.find(p => p.name === name && key(p.tracks || []) === key(tracks));
    if (same) { openPlaylistDetail(same.id); eclipseShowToast(Tm('You already have "{0}"', name), 'info'); return true; }
    const taken = new Set(state.playlists.map(p => p.name));
    let finalName = name;
    for (let i = 2; taken.has(finalName); i++) finalName = `${name} (${i})`;
    createPlaylist(finalName, tracks);
    eclipseShowToast(tracks.length === 1 ? Tm('Added "{0}" (1 song)', finalName) : Tm('Added "{0}" ({1} songs)', finalName, tracks.length), 'success');
  } catch (e) {
    eclipseShowToast(Tm("That playlist link didn't work. It may have been cut off, so ask for it again"), 'error');
  } finally {
    setTimeout(() => { if (importingShare === payload) importingShare = ''; }, 3000);
  }
  return true;
}

// takes the row's song object: a playlist can hold the same song twice, and removing one copy took all of them
function removeTrackFromCurrentPlaylist(track) {
  const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
  if (!pl) return;
  const at = pl.tracks.indexOf(track);
  if (at >= 0) pl.tracks.splice(at, 1);
  else pl.tracks = pl.tracks.filter(t => !isSameTrack(t, track));
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  openPlaylistDetail(state.currentPlaylistId);
}

function deleteCurrentPlaylist() {
  if (!state.currentPlaylistId) return;
  state.playlists = state.playlists.filter(p => p.id !== state.currentPlaylistId);
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  state.currentPlaylistId = null;
  renderPlaylistsList();
  switchView('discover');
}

function openAddToPlaylistModal(track, many = null) {
  trackToAddToPlaylist = track;
  manyToAddToPlaylist = many;
  if (!el.playlistPickList) return;

  const trackPreviewEl = document.getElementById('add-playlist-track-preview');
  if (trackPreviewEl) {
    if (track) {
      const thumb = getTrackThumbUrl(track) || '';
      trackPreviewEl.innerHTML = '';
      if (thumb) {
        const previewImg = document.createElement('img');
        previewImg.className = 'add-playlist-track-preview-thumb';
        previewImg.src = thumb;
        previewImg.alt = '';
        previewImg.style.width = '40px';
        previewImg.style.height = '40px';
        previewImg.style.flex = '0 0 40px';
        previewImg.onerror = () => { previewImg.style.visibility = 'hidden'; };
        trackPreviewEl.appendChild(previewImg);
      } else {
        const previewPlaceholder = document.createElement('div');
        previewPlaceholder.className = 'add-playlist-track-preview-thumb';
        previewPlaceholder.style.width = '40px';
        previewPlaceholder.style.height = '40px';
        previewPlaceholder.style.flex = '0 0 40px';
        previewPlaceholder.style.display = 'flex';
        previewPlaceholder.style.alignItems = 'center';
        previewPlaceholder.style.justifyContent = 'center';
        previewPlaceholder.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>';
        trackPreviewEl.appendChild(previewPlaceholder);
      }

      const previewInfo = document.createElement('div');
      previewInfo.className = 'add-playlist-track-preview-info';

      const previewTitle = document.createElement('span');
      previewTitle.className = 'add-playlist-track-preview-title';
      if (track.title) previewTitle.textContent = track.title; else I18N.text(previewTitle, 'untitled');

      const previewArtist = document.createElement('span');
      previewArtist.className = 'add-playlist-track-preview-artist';
      previewArtist.textContent = track.artist || 'unknown artist';

      previewInfo.appendChild(previewTitle);
      previewInfo.appendChild(previewArtist);
      trackPreviewEl.appendChild(previewInfo);
      trackPreviewEl.style.display = 'flex';
    } else {
      trackPreviewEl.style.display = 'none';
      trackPreviewEl.innerHTML = '';
    }
  }

  el.playlistPickList.innerHTML = '';
  if (state.playlists.length === 0) {
    el.playlistPickList.innerHTML = '<div class="empty-hint" data-i18n style="padding: 24px 0; text-align: center; color: var(--md-sys-color-outline);">No playlists yet. Create one first.</div>';
  } else {
    state.playlists.forEach((pl, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'playlist-pick-item';
      item.style.animationDelay = `${idx * 25}ms`;

      const isAlreadyAdded = many
        ? many.length > 0 && many.every(m => (pl.tracks || []).some(t => t.id === m.id))
        : track && (pl.tracks || []).some(t => t.id === track.id);
      if (isAlreadyAdded) item.classList.add('already-added');

      const thumbEl = document.createElement('div');
      thumbEl.className = 'playlist-pick-thumb';
      thumbEl.style.width = '44px';
      thumbEl.style.height = '44px';
      thumbEl.style.flex = '0 0 44px';
      renderPlaylistCover(thumbEl, pl, 44);
      const coverImg = thumbEl.querySelector('img');
      if (coverImg) {
        coverImg.style.width = '44px';
        coverImg.style.height = '44px';
        coverImg.style.objectFit = 'cover';
      }

      const infoEl = document.createElement('div');
      infoEl.className = 'playlist-pick-info';
      const trackCount = (pl.tracks || []).length;

      const nameEl = document.createElement('span');
      nameEl.className = 'playlist-pick-name';
      if (pl.name) nameEl.textContent = pl.name; else I18N.text(nameEl, 'untitled');

      const countEl = document.createElement('span');
      countEl.className = 'playlist-pick-count';
      I18N.text(countEl, trackCount === 1 ? Tm('{0} track', trackCount) : Tm('{0} tracks', trackCount));
      countEl.dataset.i18n = '';

      infoEl.appendChild(nameEl);
      infoEl.appendChild(countEl);

      const actionEl = document.createElement('div');
      if (isAlreadyAdded) {
        actionEl.className = 'playlist-pick-badge in-playlist';
        actionEl.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
          Added
        `;
      } else {
        actionEl.className = 'playlist-pick-action-btn';
        actionEl.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        `;
      }

      item.appendChild(thumbEl);
      item.appendChild(infoEl);
      item.appendChild(actionEl);

      item.addEventListener('click', () => {
        if (many) {
          const fresh = many.filter(m => !pl.tracks.some(t => t.id === m.id));
          fresh.forEach(m => pl.tracks.push(stampAddedAt(m)));
          if (fresh.length) {
            localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
            renderPlaylistsList();
          }
          eclipseShowToast(!fresh.length ? Tm('Already in "{0}"', pl.name) : fresh.length === 1 ? Tm('Added 1 track to "{0}"', pl.name) : Tm('Added {0} tracks to "{1}"', fresh.length, pl.name), fresh.length ? 'success' : 'info');
        } else if (track) {
          if (!pl.tracks.some(t => t.id === track.id)) {
            pl.tracks.push(stampAddedAt(track));
            localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
            renderPlaylistsList();
            eclipseShowToast(Tm('Added to "{0}"', pl.name), 'success');
          } else {
            eclipseShowToast(Tm('Already in "{0}"', pl.name), 'info');
          }
        }
        if (el.addToPlaylistModal) eclipseCloseModal(el.addToPlaylistModal);
      });

      el.playlistPickList.appendChild(item);
    });
  }
  if (el.addToPlaylistModal) eclipseOpenModal(el.addToPlaylistModal);
}

function updateShowLocalUI(animate = false) {
  const show = localStorage.getItem('eclipse_show_local') !== 'false';
  if (el.navLocal) el.navLocal.classList.toggle('nav-collapsed', !show);
  if (btnShowLocal) btnShowLocal.classList.toggle('active', show);
  if (!show && state.currentView === 'local') {
    switchView('discover');
  }
  if (animate) {
    const t0 = performance.now();
    (function f() {
      refreshStacks();
      updateNavIndicator(false);
      if (performance.now() - t0 < 350) requestAnimationFrame(f);
    })();
  } else {
    refreshStacks();
    updateNavIndicator(false);
  }
}

function syncYoutubePlaylists({ silent = false } = {}) {
  if (_ytSyncBusy) return _ytSyncBusy;
  _ytSyncBusy = (async () => {
    const api = googleApi();
    if (!api) throw new Error('YouTube is not available');
    if (!silent && typeof eclipseShowToast === 'function') eclipseShowToast(Tm('Syncing playlists from YouTube…'));
    const res = await api.googleImportLibrary({ profile: googleProfile(), platform: 'youtube', doLikes: false, doPlaylists: true });
    if (!res || !res.success) {
      if (!silent) showYoutubeSyncReport(0, [], [`Error: ${res?.error || 'unknown'}`, ...((res && res.debug) || [])]);
      throw new Error(res?.error || T("Couldn't get playlists from YouTube"));
    }
    let map = {};
    try { map = JSON.parse(localStorage.getItem(YT_MAP_KEY) || '{}') || {}; } catch (_) { map = {}; }
    let added = 0;
    let synced = 0;
    const emptyLists = [];
    // YouTube fills mixes, Liked, Watch later and saved albums by itself: syncing them put songs into Eclipse
    // playlists that the owner never added (feedback). Only the account's own playlists are synced.
    const isAutoList = (id) => { const b = String(id || '').replace(/^VL/, ''); return /^(?:LM|LL|WL|SE|FL)$/.test(b) || /^RD/.test(b) || /^OLAK5uy/.test(b); };
    for (const pl of (Array.isArray(res.playlists) ? res.playlists : [])) {
      if (isAutoList(pl.id)) continue;
      let tracks = Array.isArray(pl.tracks) ? pl.tracks : [];
      if (!tracks.length && pl.id) {
        const listId = String(pl.id).replace(/^VL/, '');
        try {
          const impRes = await fetch(`${ytApiBase()}/api/playlist-import?url=${encodeURIComponent(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`)}`);
          const impData = await impRes.json().catch(() => ({}));
          if (impRes.ok && impData && impData.success && Array.isArray(impData.tracks)) tracks = impData.tracks;
        } catch (_) {}
      }
      if (!tracks.length) emptyLists.push(pl.title || pl.id);
      const key = String(pl.id || '').replace(/^VL/, '');
      const existing = key && map[key] ? state.playlists.find((p) => p.id === map[key]) : null;
      if (existing) {
        added += addImportedTracks(existing.id, pl.title, tracks, pl.thumbnail || '', false);
      } else {
        const created = createPlaylist(pl.title || pl.name || 'YouTube Playlist', tracks, pl.thumbnail || pl.cover || '', { open: false });
        if (created) { added += created.tracks.length; if (key) map[key] = created.id; }
      }
      synced++;
    }
    localStorage.setItem(YT_MAP_KEY, JSON.stringify(map));
    if (synced > 0) localStorage.setItem(YT_LAST_SYNC_KEY, String(Date.now()));
    if (typeof savePlaylists === 'function') savePlaylists();
    if (typeof renderPlaylistsList === 'function') renderPlaylistsList();
    const found = Array.isArray(res.playlists) ? res.playlists.length : 0;
    if (synced === 0 || emptyLists.length) console.warn(`YouTube sync: ${found} playlists found, empty: ${emptyLists.join(', ') || '-'} | ${(res.debug || []).join(' | ')}`);
    if (!silent && (found === 0 || emptyLists.length)) showYoutubeSyncReport(found, emptyLists, res.debug || []);
    if (!silent && typeof eclipseShowToast === 'function' && found === 0) {
      eclipseShowToast(Tm('YouTube has no playlists for this account. Details are in the error log (Settings).'), 'error');
    } else if (!silent && typeof eclipseShowToast === 'function' && emptyLists.length) {
      eclipseShowToast(Tm("Synced {0} playlists; couldn't get the songs of: {1}", synced, emptyLists.slice(0, 3).join(', ')));
    } else if (!silent && typeof eclipseShowToast === 'function') {
      eclipseShowToast(synced > 0 ? Tm('Synced {0} playlists ({1} new songs)', synced, added) : Tm('Signed in to YouTube (no playlists yet)'));
    }
    return { playlists: synced, added };
  })().finally(() => { _ytSyncBusy = null; });
  return _ytSyncBusy;
}

function updateDownloadBtnLabel() {
  if (!el.downloadBtnText) return;
  if (downloadBatch) {
    const count = downloadBatch.tracks.length;
    I18N.text(el.downloadBtnText, downloadBatch.retry ? Tm('Retry failed ({0})', count) : count === 1 ? Tm('Download {0} track', count) : Tm('Download {0} tracks', count));
  } else {
    I18N.text(el.downloadBtnText, 'Download {0}', selectedFormat.toUpperCase());
  }
}

async function updateDownloadCaptionPath() {
  const elPath = document.getElementById('download-caption-path');
  if (!elPath) return;
  try {
    if (window.electronAPI && window.electronAPI.getDownloadDir) {
      const info = await window.electronAPI.getDownloadDir();
      if (info && info.dir) {
        elPath.textContent = info.dir;
        return;
      }
    }
  } catch (e) {
    console.warn('getDownloadDir failed', e);
  }
  I18N.text(elPath, '~/Downloads');
}

function openTrimModalForTrack(track) {
  openDownloadModal(track, 'trim');
}

function openDownloadModal(track, initialTab = 'download') {
  if (!track || !el.downloadModal) return;
  trackToDownload = track;
  downloadBatch = null;
  el.downloadModal.classList.remove('batch-mode');
  const modalTitle = document.getElementById('download-modal-title');
  if (modalTitle) I18N.text(modalTitle, 'Download track');
  if (el.downloadPreviewTitle) { if (track.title) el.downloadPreviewTitle.textContent = track.title; else I18N.text(el.downloadPreviewTitle, 'untitled'); }
  if (el.downloadPreviewArtist) el.downloadPreviewArtist.textContent = track.artist || 'unknown artist';

  const trimStartEl = document.getElementById('trim-start');
  const trimEndEl = document.getElementById('trim-end');
  if (trimStartEl) trimStartEl.value = '0:00';
  if (trimEndEl) {
    const dur = (isSameTrack(track, state.currentTrack) && el.nativeAudio && Number.isFinite(el.nativeAudio.duration) && el.nativeAudio.duration > 0)
      ? Math.round(el.nativeAudio.duration)
      : (track.duration && Number(track.duration) > 0 ? Math.round(Number(track.duration)) : null);
    trimEndEl.value = dur ? formatDuration(dur) : '';
  }
  prepareTrimPane(track);

  if (track.thumbnail) {
    if (el.downloadPreviewThumb) {
      el.downloadPreviewThumb.src = track.thumbnail;
      el.downloadPreviewThumb.style.display = 'block';
    }
    if (el.downloadPreviewFallback) el.downloadPreviewFallback.style.display = 'none';
  } else {
    if (el.downloadPreviewThumb) el.downloadPreviewThumb.style.display = 'none';
    if (el.downloadPreviewFallback) el.downloadPreviewFallback.style.display = 'flex';
  }

  updateDownloadBtnLabel();
  updateLosslessQualityState();
  updateDownloadCaptionPath();

  const btnDeleteOfflineTrack = document.getElementById('btn-delete-offline-track');
  if (btnDeleteOfflineTrack) {
    btnDeleteOfflineTrack.classList.add('hidden');
    if (track && track.id) {
      fetch(`http://127.0.0.1:${state.serverPort}/api/check-cache?id=${encodeURIComponent(track.id)}`)
        .then(r => r.json())
        .then(res => {
          if (res.cached) {
            btnDeleteOfflineTrack.classList.remove('hidden');
          }
        })
        .catch(() => {});
    }
  }

  showDownloadPane(initialTab || 'download');
  eclipseOpenModal(el.downloadModal);
}

// a playlist, all favorites or the selected songs: { name, tracks }
function openDownloadAllModal(playlist, title = 'Download playlist') {
  if (!el.downloadModal) return;
  const tracks = (playlist && Array.isArray(playlist.tracks) ? playlist.tracks : []).filter(t => t.platform !== 'local');
  if (!tracks.length) {
    eclipseShowToast(Tm('No songs to download here (songs from your own files are already on this device)'), 'info');
    return;
  }
  trackToDownload = null;
  downloadBatch = { name: playlist.name || 'Playlist', tracks, resolve: playlist.resolve, onProgress: playlist.onProgress, onDone: playlist.onDone };
  el.downloadModal.classList.add('batch-mode');
  showDownloadPane('download');
  const modalTitle = document.getElementById('download-modal-title');
  if (modalTitle) I18N.text(modalTitle, title);
  if (el.downloadPreviewTitle) { if (playlist.name) el.downloadPreviewTitle.textContent = playlist.name; else I18N.text(el.downloadPreviewTitle, 'Playlist'); }
  if (el.downloadPreviewArtist) I18N.text(el.downloadPreviewArtist, tracks.length === 1 ? '1 track' : '{0} tracks', tracks.length);
  if (el.downloadPreviewThumb) el.downloadPreviewThumb.style.display = 'none';
  if (el.downloadPreviewFallback) el.downloadPreviewFallback.style.display = 'none';
  updateDownloadBtnLabel();
  updateLosslessQualityState();
  updateDownloadCaptionPath();
  eclipseOpenModal(el.downloadModal);
}

function setDownloadFormat(fmt) {
  selectedFormat = fmt || 'mp3';
  localStorage.setItem('eclipse_download_format', selectedFormat);
  document.querySelectorAll('.format-chip').forEach(c => {
    c.classList.toggle('active', c.dataset.format === selectedFormat);
  });
  updateDownloadBtnLabel();
  updateLosslessQualityState();
}

function cancelCurrentDownload() {
  if (downloadAbort) {
    try { downloadAbort.abort(); } catch (_) {}
    downloadAbort = null;
    const curSpinner = el.downloadSpinner || document.getElementById('download-spinner');
    if (curSpinner) curSpinner.innerHTML = '';
    if (el.btnConfirmDownload) {
      el.btnConfirmDownload.style.display = '';
      el.btnConfirmDownload.disabled = false;
    }
    updateDownloadBtnLabel();
    eclipseShowToast(Tm('Download cancelled'), 'info');
    if (el.downloadModal) eclipseCloseModal(el.downloadModal);
    return true;
  }
  return false;
}

function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const length = buffer.length;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'ECLIPSE');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function extendMyWaveQueue() {
  if (!state.myWaveActive) return Promise.resolve(false);
  if (!myWaveExtending) myWaveExtending = extendMyWaveQueueOnce().finally(() => { myWaveExtending = null; });
  return myWaveExtending;
}

async function extendMyWaveQueueOnce() {
  if (isExtendingMyWave) return false;
  isExtendingMyWave = true;
  try {
    const profile = await computeTasteProfile();
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/vibe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        history: (state.history || []).slice(0, 30),
        favorites: (state.favorites || []).slice(0, 25),
        platform: 'youtube',
        limit: 8,
        clientProfile: profile,
        seeds: profile.seeds,
        avoid: getWaveAvoid()
      })
    });
    const data = await res.json();
    if (data.success && Array.isArray(data.tracks) && data.tracks.length > 0) {
      const existingIds = new Set(state.queue.map(t => getTrackCanonicalId(t)));
      const existingKeys = new Set(state.queue.map(t => getTrackNormalizedKey(t.artist, t.title)));
      const newTracks = data.tracks.filter(t => {
        const cid = getTrackCanonicalId(t);
        const nkey = getTrackNormalizedKey(t.artist, t.title);
        return !existingIds.has(cid) && !existingKeys.has(nkey) && !isBlocked(t);
      });
      if (newTracks.length > 0) {
        state.queue.push(...newTracks);
        updateQueueBadge();
        renderQueueView();
        return true;
      }
    }
    return false;
  } catch (e) {
    return false;
  } finally {
    isExtendingMyWave = false;
  }
}

function mixCovers(mix) {
  const out = [];
  for (const t of mix.tracks || []) {
    const c = spThumb(t);
    if (c && !out.includes(c)) out.push(c);
    if (out.length === 4) break;
  }
  return out;
}

function onTrackArtUpdated(track) {
  if (!track) return;

  const currentCover = getTrackThumbUrl(track);
  if (currentCover) coverAnalysisCache.delete(currentCover);
  if (track.thumbnail) coverAnalysisCache.delete(track.thumbnail);
  const art = getTrackArt(track);
  if (art.cover) coverAnalysisCache.delete(art.cover);

  if (track.id) {
    const cleanId = String(track.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    if (typeof analysisCache !== 'undefined' && analysisCache.delete) {
      analysisCache.delete(cleanId);
    }
  }

  if (state.currentTrack && isSameTrack(state.currentTrack, track)) {
    const thumb = getTrackThumbUrl(state.currentTrack);
    if (thumb) {
      if (el.playbarArtwork) {
        el.playbarArtwork.src = thumb;
        if (typeof m3cSetImage === 'function') m3cSetImage(thumb);
        el.playbarArtwork.style.display = 'block';
      }
      if (el.artworkFallback) el.artworkFallback.style.display = 'none';
      if (el.rightPanelCover) {
        el.rightPanelCover.src = thumb;
        el.rightPanelCover.style.display = 'block';
      }
      if (el.rightPanelFallback) el.rightPanelFallback.style.display = 'none';
    }
    updateRightPanelBanner(thumb);
    if (state.isTvKaraokeOpen) syncTvBanner();
    updateMediaSession();
    updateThemeFromState();
  }

  const canonical = getTrackCanonicalId(track);
  document.querySelectorAll('.track-row').forEach(row => {
    if (row.dataset && row.dataset.canonicalId === canonical) {
      const img = row.querySelector('.track-row-thumb');
      if (img) { const full = getTrackThumbUrl(track); img.dataset.full = full; img.src = listThumb(full); }
    }
  });
}

function renderTrackArtModal() {
  if (!trackArtCurrentTrack) return;
  const t = trackArtCurrentTrack;
  const titleEl = document.getElementById('track-art-modal-title');
  if (titleEl) I18N.text(titleEl, 'Art: {0}', t.title || T('Untitled'));

  const art = getTrackArt(t);

  const coverImg = document.getElementById('track-art-cover-img');
  const coverPh = document.getElementById('track-art-cover-placeholder');
  const coverStatus = document.getElementById('track-art-cover-status');
  const activeCover = getTrackThumbUrl(t);
  if (coverImg) {
    coverImg.dataset.art = JSON.stringify(trackArtCandidates(t));
    coverImg.__artTried = null;
    coverImg.onerror = () => { if (!nextTrackArt(coverImg)) { coverImg.style.display = 'none'; if (coverPh) coverPh.style.display = 'block'; } };
  }
  if (activeCover) {
    if (coverImg) {
      coverImg.src = activeCover;
      coverImg.style.display = 'block';
    }
    if (coverPh) coverPh.style.display = 'none';
  } else {
    if (coverImg) coverImg.style.display = 'none';
    if (coverPh) coverPh.style.display = 'block';
  }
  if (coverStatus) I18N.text(coverStatus, art.cover ? Tm('Custom cover') : Tm('Default art'));

  const bannerImg = document.getElementById('track-art-banner-img');
  const bannerVid = document.getElementById('track-art-banner-vid');
  const bannerPh = document.getElementById('track-art-banner-placeholder');
  const bannerStatus = document.getElementById('track-art-banner-status');
  const activeBanner = art.banner || localStorage.getItem('eclipse_banner_media') || activeCover;
  const isVideo = activeBanner && /\.(mp4|webm)($|\?)/i.test(activeBanner);

  if (activeBanner) {
    if (isVideo) {
      if (bannerImg) bannerImg.style.display = 'none';
      if (bannerVid) {
        bannerVid.src = activeBanner;
        bannerVid.style.display = 'block';
      }
    } else {
      if (bannerVid) bannerVid.style.display = 'none';
      if (bannerImg) {
        bannerImg.src = activeBanner;
        bannerImg.style.display = 'block';
      }
    }
    if (bannerPh) bannerPh.style.display = 'none';
  } else {
    if (bannerImg) bannerImg.style.display = 'none';
    if (bannerVid) bannerVid.style.display = 'none';
    if (bannerPh) bannerPh.style.display = 'block';
  }
  if (bannerStatus) I18N.text(bannerStatus, art.banner ? Tm('Custom banner') : localStorage.getItem('eclipse_banner_media') ? Tm('Global banner') : Tm('Default art'));
  renderTrackBannerFxControls(t, art);
}

function openTrackArtModal(track, triggerEl = null) {
  if (!track) return;
  trackArtCurrentTrack = track;
  const modal = document.getElementById('track-art-modal');
  if (!modal) return;
  resetCoverPicker();
  renderTrackArtModal();
  const card = modal.querySelector('.dialog-card') || modal;
  modal.classList.remove('hidden');
  requestAnimationFrame(() => {
    modal.classList.add('visible');
    if (window.LiquidMotion) {
      LiquidMotion.open(card, triggerEl, 'y');
    }
  });
}

function closeTrackArtModal() {
  const modal = document.getElementById('track-art-modal');
  if (!modal) return;
  const card = modal.querySelector('.dialog-card') || modal;
  if (window.LiquidMotion) {
    LiquidMotion.close(card, () => {
      modal.classList.remove('visible');
      modal.classList.add('hidden');
    });
  } else {
    eclipseCloseModal(modal);
  }
}

function resetCoverPicker() {
  coverPickerRun++;
  if (coverPickerGrid) { coverPickerGrid.innerHTML = ''; coverPickerGrid.hidden = true; }
  if (coverPickerStatus) I18N.text(coverPickerStatus, 'Pick one from YouTube and Apple Music');
  if (btnFindTrackCover) btnFindTrackCover.disabled = false;
}

function renderPlaylistDuplicateButton(pl) {
  if (!el.btnDedupePlaylist || !pl) return;
  const duplicates = pl.tracks.length - dedupeTracks(pl.tracks, isSameTrack, getTrackCanonicalId).length;
  el.btnDedupePlaylist.classList.toggle('hidden', duplicates === 0);
  if (el.btnDedupePlaylistLabel) {
    I18N.text(el.btnDedupePlaylistLabel, duplicates === 1 ? Tm('Remove 1 duplicate') : Tm('Remove {0} duplicates', duplicates));
  }
}

function removePlaylistDuplicates() {
  const pl = state.playlists.find(p => p.id === state.currentPlaylistId);
  if (!pl) return;
  const before = pl.tracks.length;
  pl.tracks = dedupeTracks(pl.tracks, isSameTrack, getTrackCanonicalId);
  const removed = before - pl.tracks.length;
  if (!removed) return;
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  openPlaylistDetail(pl.id);
  renderPlaylistsList();
  eclipseShowToast(removed === 1 ? Tm('Removed 1 duplicate') : Tm('Removed {0} duplicates', removed));
}

function allTrackTrims() {
  if (!trackTrims) trackTrims = safeJson('eclipse_track_trims', {}) || {};
  return trackTrims;
}

function getTrackTrim(track) {
  const id = track ? getTrackCanonicalId(track) : '';
  return id ? allTrackTrims()[id] || null : null;
}

function saveTrackTrim(track, trim) {
  const id = track ? getTrackCanonicalId(track) : '';
  if (!id) return;
  const all = allTrackTrims();
  if (trim) all[id] = { ...trim, updatedAt: Date.now() }; else delete all[id];
  localStorage.setItem('eclipse_track_trims', JSON.stringify(all));
}

// called on every timeupdate: before the kept part, jump to it; after it, the song is over
function enforceTrackTrim() {
  const a = el.nativeAudio;
  if (!a || !state.currentTrack || isDraggingScrubber || !window.EclipseTrim) return false;
  const trim = getTrackTrim(state.currentTrack);
  const action = window.EclipseTrim.trimAction(trim, a.currentTime);
  if (action === 'start') { a.currentTime = trim.start; return true; }
  if (action !== 'end' || a.paused) return false;
  if (loopActive()) { a.currentTime = window.EclipseABLoop.state().a; return true; }
  if (sleepStopsHere() || (!songRepeats() && queueFinished())) {
    a.pause();
    a.dispatchEvent(new Event('ended'));
    return true;
  }
  countSleepSong();
  if (takeSongRepeat()) { a.currentTime = trim.start; return true; }
  if (crossfadeTriggered) crossfadeFadeInPending = true;
  state._isNaturalEnding = true;
  try { playNext(); } finally { state._isNaturalEnding = false; }
  return true;
}

function showDownloadPane(which) {
  document.querySelectorAll('.dl-mode-tab').forEach((t) => t.classList.toggle('active', t.dataset.dlTab === which));
  const dl = document.getElementById('dl-pane-download');
  const tr = document.getElementById('dl-pane-trim');
  if (dl) dl.classList.toggle('hidden', which !== 'download');
  if (tr) tr.classList.toggle('hidden', which !== 'trim');
  if (which === 'trim') { sizeTrimCanvas(); updateTrimmerUI(); }
}

function prepareTrimPane(track) {
  const a = el.nativeAudio;
  const dur = isSameTrack(track, state.currentTrack) && a && Number.isFinite(a.duration) && a.duration > 0
    ? a.duration
    : (Number(track.duration) > 0 ? Number(track.duration) : 180);
  const saved = getTrackTrim(track);
  trimDraft = { start: saved ? Math.max(0, saved.start) : 0, end: saved ? Math.min(dur, saved.end) : dur, dur };
  const reset = document.getElementById('btn-cc-reset');
  if (reset) reset.classList.toggle('hidden', !saved);
  showDownloadPane('download');
  // a saved trim also fills in the download's trim (computers: ffmpeg cuts the file)
  if (saved) {
    const s = document.getElementById('trim-start');
    const e = document.getElementById('trim-end');
    if (s) s.value = window.EclipseTrim.formatPreciseTime(trimDraft.start);
    if (e) e.value = window.EclipseTrim.formatPreciseTime(trimDraft.end);
  }
}

function sizeTrimCanvas() {
  const canvas = document.getElementById('capcut-wave-canvas');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
}

// the bars: the song's real waveform when it is on this device (decoded at a low sample rate, so a long song
// stays small), else a stand-in shape
function trimWavePeaks(track) {
  const id = getTrackCanonicalId(track);
  if (trimPeaks.has(id)) return trimPeaks.get(id);
  const peaks = window.EclipseTrim.placeholderPeaks(id, TRIM_BARS);
  trimPeaks.set(id, peaks);
  if (trimPeaks.size > 30) trimPeaks.delete(trimPeaks.keys().next().value);
  (async () => {
    try {
      let url = '';
      if (track.platform === 'local' && track.id) url = `http://127.0.0.1:${state.serverPort}/api/library-file?id=${encodeURIComponent(track.id)}`;
      else if (track.id) {
        const r = await fetch(`http://127.0.0.1:${state.serverPort}/api/check-cache?id=${encodeURIComponent(track.id)}`);
        const c = await r.json();
        if (c && c.cached) url = `http://127.0.0.1:${state.serverPort}/api/local-track?id=${encodeURIComponent(track.id)}`;
      }
      if (!url) return;
      const res = await fetch(url);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 60e6) return;
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Offline) return;
      const audio = await new Offline(1, 1, 8000).decodeAudioData(buf);
      trimPeaks.set(id, window.EclipseTrim.wavePeaks(audio.getChannelData(0), TRIM_BARS));
      if (trackToDownload && getTrackCanonicalId(trackToDownload) === id) renderTrimWave();
    } catch (e) {}
  })();
  return peaks;
}

function renderTrimWave() {
  const canvas = document.getElementById('capcut-wave-canvas');
  if (!canvas || !trackToDownload) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const peaks = trimWavePeaks(trackToDownload);
  const w = canvas.width;
  const h = canvas.height;
  const dpr = window.devicePixelRatio || 1;
  ctx.clearRect(0, 0, w, h);
  const dur = Math.max(1, trimDraft.dur);
  const from = trimDraft.start / dur;
  const to = trimDraft.end / dur;
  if (!cachedPrimaryColor) refreshCachedThemeColors();
  const step = w / TRIM_BARS;
  const barW = step * 0.6;
  for (let i = 0; i < TRIM_BARS; i++) {
    const at = i / (TRIM_BARS - 1);
    ctx.fillStyle = at >= from - 0.01 && at <= to + 0.01 ? (cachedPrimaryColor || '#a8c7fa') : 'rgba(255, 255, 255, 0.22)';
    const barH = Math.max(6 * dpr, (peaks[i] || 0.3) * (h - 16 * dpr));
    ctx.beginPath();
    ctx.roundRect(i * step + (step - barW) / 2, (h - barH) / 2, barW, barH, 2 * dpr);
    ctx.fill();
  }
}

function updateTrimmerUI() {
  const T = window.EclipseTrim;
  if (!T) return;
  const dur = Math.max(1, trimDraft.dur);
  const startPct = (trimDraft.start / dur) * 100;
  const endPct = (trimDraft.end / dur) * 100;
  const set = (id, fn) => { const n = document.getElementById(id); if (n) fn(n); };
  set('cc-mask-left', (n) => { n.style.width = `${startPct}%`; });
  set('cc-mask-right', (n) => { n.style.width = `${100 - endPct}%`; });
  set('cc-selection-box', (n) => { n.style.left = `${startPct}%`; n.style.width = `${Math.max(0, endPct - startPct)}%`; });
  const s = T.formatPreciseTime(trimDraft.start);
  const e = T.formatPreciseTime(trimDraft.end);
  set('cc-trim-start-val', (n) => { n.textContent = s; });
  set('cc-trim-end-val', (n) => { n.textContent = e; });
  set('cc-trim-dur-val', (n) => { n.textContent = T.formatPreciseTime(Math.max(0, trimDraft.end - trimDraft.start)); });
  set('cc-float-left', (n) => { n.textContent = s; });
  set('cc-float-right', (n) => { n.textContent = e; });
  renderTrimWave();
  updateTrimPlayhead();
}

function updateTrimPlayhead() {
  const head = document.getElementById('cc-playhead');
  if (!head) return;
  const same = trackToDownload && state.currentTrack && isSameTrack(state.currentTrack, trackToDownload);
  head.style.display = same ? '' : 'none';
  if (same && el.nativeAudio) head.style.left = `${Math.max(0, Math.min(100, ((el.nativeAudio.currentTime || 0) / Math.max(1, trimDraft.dur)) * 100))}%`;
}
