// modules/home.js
// Home screen: carousel, Daily Mixes, My Wave, song radio, trending, ambient light.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function rateDailyMix(isLike) {
  const mix = albumOnPage;
  if (!mix || mix.type !== 'Daily Mix') return;
  const fb = Lib.rateMix(getMixFeedback(), { id: mix.id, artists: mix.mixArtists || [], tracks: mix.tracks || [] }, isLike, (t) => getTrackNormalizedKey(t.artist, t.title));
  try { localStorage.setItem(MIX_FEEDBACK_KEY, JSON.stringify(fb)); } catch (e) {}
  const like = document.getElementById('btn-dm-like');
  const dislike = document.getElementById('btn-dm-dislike');
  if (like) like.classList.toggle('active', isLike);
  if (dislike) dislike.classList.toggle('active', !isLike);
  eclipseShowToast(isLike ? Tm('Glad you like this mix') : Tm('Got it. Less like this from now on'), 'info');
  const box = document.getElementById('daily-mix-feedback');
  setTimeout(() => {
    if (!box) return;
    box.classList.add('fading-out');
    setTimeout(() => { box.classList.add('hidden'); box.classList.remove('fading-out'); }, 280);
  }, 350);
}

// Home: "Your playlists". They only lived in a side drawer, and many people never found them.
function renderHomePlaylists() {
  const box = document.getElementById('section-home-playlists');
  if (!box) return;
  const lists = state.playlists || [];
  box.innerHTML = `<div class="onrepeat-head"><h3 class="section-title" data-i18n>Your playlists</h3></div><div class="home-pl-row"></div>`;
  const row = box.querySelector('.home-pl-row');
  if (typeof enableDragScroll === 'function') enableDragScroll(row);
  const card = (cls, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `home-pl-card ${cls}`;
    b.addEventListener('click', onClick);
    row.appendChild(b);
    return b;
  };
  const add = card('home-pl-new', () => { if (el.btnNewPlaylist) el.btnNewPlaylist.click(); });
  add.innerHTML = `<span class="home-pl-cover"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></span><b data-i18n>New playlist</b>${lists.length ? '<span>&nbsp;</span>' : '<span data-i18n>Make your first one</span>'}`;
  lists.forEach((pl) => {
    const b = card('', () => openPlaylistDetail(pl.id));
    const cover = document.createElement('span');
    cover.className = 'home-pl-cover';
    renderPlaylistCover(cover, pl, 150);
    const n = (pl.tracks || []).length;
    b.append(cover);
    b.insertAdjacentHTML('beforeend', `<b>${escapeHtml(pl.name || 'Untitled')}</b><span data-i18n>${n} song${n === 1 ? '' : 's'}</span>`);
    if (typeof sourceBadgeHtml === 'function') cover.insertAdjacentHTML('beforeend', sourceBadgeHtml(pl));
  });
}

function getWaveSkips() {
  try {
    const raw = localStorage.getItem(WAVE_SKIPS_KEY);
    return Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function recordWaveSkip(track) {
  if (!track) return;
  const key = (typeof getTrackNormalizedKey === 'function') ? getTrackNormalizedKey(track.artist, track.title) : '';
  const artist = (track.artist || '').trim();
  if (!key && !artist) return;
  const skips = getWaveSkips();
  skips.push({ key, artist, t: Date.now() });
  if (skips.length > 200) {
    skips.splice(0, skips.length - 200);
  }
  try {
    localStorage.setItem(WAVE_SKIPS_KEY, JSON.stringify(skips));
  } catch (e) {}
}

function getWaveAvoid() {
  const skips = getWaveSkips();
  const keys = [];
  const artistCounts = {};
  const artistDisplay = {};

  for (const s of skips) {
    if (s && s.key) {
      keys.push(s.key);
    }
    if (s && s.artist) {
      const a = s.artist.trim();
      const normA = normalizeArtistName(a);
      if (normA) {
        artistCounts[normA] = (artistCounts[normA] || 0) + 1;
        if (!artistDisplay[normA]) {
          artistDisplay[normA] = a;
        }
      }
    }
  }

  const artists = Object.entries(artistCounts)
    .filter(([_, count]) => count >= 3)
    .map(([normA]) => artistDisplay[normA]);

  // what a thumbs down on a Daily Mix keeps out (library-pages.js)
  const disliked = Lib.feedbackAvoid(getMixFeedback());
  keys.push(...disliked.keys);
  disliked.artists.forEach((a) => { if (!artists.includes(a)) artists.push(a); });
  // and blocked artists and songs
  const blocks = getBlocks();
  blocks.artists.forEach((a) => { if (!artists.includes(a)) artists.push(a); });
  blocks.songs.forEach((t) => keys.push(getTrackNormalizedKey(t.artist, t.title)));

  return {
    keys: Array.from(new Set(keys)),
    artists
  };
}

async function computeTasteProfile(maxSeeds = 8) {
  const favs = Array.isArray(state.favorites) ? state.favorites : [];
  const hist = Array.isArray(state.history) ? state.history : [];

  let cyrillicCount = 0;
  const durations = [];
  const allTracks = [...favs, ...hist];

  allTracks.forEach(track => {
    if (!track) return;
    if (track.title && /[\u0400-\u04FF]/.test(track.title)) {
      cyrillicCount++;
    }
    if (track.duration > 0) {
      durations.push(track.duration);
    }
  });

  const seenHistCanIds = new Set();
  const canIdRepeatBonus = new Map();
  const canIdRecency = new Map();

  hist.forEach((track, index) => {
    if (!track) return;
    const rawCanId = String(track.id || track.url || track.key || (typeof getTrackCanonicalId === 'function' ? getTrackCanonicalId(track) : '') || '').trim();
    const normKey = (track.artist && track.title && typeof getTrackNormalizedKey === 'function') ? getTrackNormalizedKey(track.artist, track.title) : '';
    const effectiveCanId = rawCanId || normKey;
    if (!effectiveCanId) return;

    if (!seenHistCanIds.has(effectiveCanId)) {
      seenHistCanIds.add(effectiveCanId);
      let recency;
      const ts = Number(track.playedAt || track.timestamp || track.date || track.time);
      if (ts && !isNaN(ts) && ts > 0) {
        const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
        recency = Math.pow(0.5, ageDays / 21);
      } else {
        recency = Math.pow(0.97, index);
      }
      canIdRecency.set(effectiveCanId, recency);
    } else {
      const curBonus = canIdRepeatBonus.get(effectiveCanId) || 0;
      if (curBonus < 2.0) {
        canIdRepeatBonus.set(effectiveCanId, Math.min(2.0, curBonus + 0.5));
      }
    }
  });

  const mergedMap = new Map();

  function getOrCreateEntry(track) {
    if (!track || !track.artist || !track.title) return null;
    const artist = String(track.artist).trim();
    const title = String(track.title).trim();
    if (!artist || !title) return null;
    const normKey = (typeof getTrackNormalizedKey === 'function') ? getTrackNormalizedKey(artist, title) : '';
    if (!normKey || normKey === '::') return null;

    if (!mergedMap.has(normKey)) {
      mergedMap.set(normKey, {
        artist,
        title,
        id: track.id || '',
        platform: track.platform || state.platform || 'youtube',
        weight: 0,
        seenHistCanIds: new Set(),
        favAdded: false
      });
    }
    const entry = mergedMap.get(normKey);
    if (!entry.id && track.id) {
      entry.id = track.id;
      entry.platform = track.platform || state.platform || 'youtube';
    }
    return { entry, normKey };
  }

  favs.forEach(track => {
    const res = getOrCreateEntry(track);
    if (!res) return;
    const { entry } = res;
    if (!entry.favAdded) {
      entry.weight += 3;
      entry.favAdded = true;
    }
  });

  hist.forEach(track => {
    const res = getOrCreateEntry(track);
    if (!res) return;
    const { entry, normKey } = res;
    const rawCanId = String(track.id || track.url || track.key || (typeof getTrackCanonicalId === 'function' ? getTrackCanonicalId(track) : '') || '').trim();
    const effectiveCanId = rawCanId || normKey;

    if (!entry.seenHistCanIds.has(effectiveCanId)) {
      entry.seenHistCanIds.add(effectiveCanId);
      const recency = canIdRecency.get(effectiveCanId) || 0;
      const repeatBonus = canIdRepeatBonus.get(effectiveCanId) || 0;
      entry.weight += (recency + repeatBonus);
    }
  });

  // songs from Daily Mixes you gave a thumbs up count like favourites, their artists a bit more
  const mixFeedback = getMixFeedback();
  mixFeedback.likedTracks.forEach(track => {
    const res = getOrCreateEntry(track);
    if (res) res.entry.weight += 3;
  });

  const artistWeights = {};
  const artistDisplayNames = {};
  mergedMap.forEach(item => {
    if (item.artist) {
      const a = item.artist.trim();
      const normArtist = normalizeArtistName(a);
      if (normArtist) {
        artistWeights[normArtist] = (artistWeights[normArtist] || 0) + item.weight;
        if (!artistDisplayNames[normArtist]) {
          artistDisplayNames[normArtist] = a;
        }
      }
    }
  });
  mixFeedback.likedArtists.forEach(a => {
    const normArtist = normalizeArtistName(a);
    if (!normArtist) return;
    artistWeights[normArtist] = (artistWeights[normArtist] || 0) + 4;
    if (!artistDisplayNames[normArtist]) artistDisplayNames[normArtist] = a.trim();
  });

  const sortedArtists = Object.entries(artistWeights)
    .sort((a, b) => b[1] - a[1])
    .map(([normArtist]) => artistDisplayNames[normArtist]);

  const seeds = Array.from(mergedMap.values())
    .filter(s => s.artist && s.title && s.artist.trim() && s.title.trim())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, maxSeeds)
    .map(s => ({
      artist: s.artist,
      title: s.title,
      id: s.id,
      platform: s.platform || 'youtube',
      weight: Math.round(s.weight * 1000) / 1000
    }));

  const dominantScript = cyrillicCount > (allTracks.length ? allTracks.length * 0.35 : 0) ? 'Cyrillic' : 'Latin';
  const avgDuration = durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;

  return {
    trackCount: Math.max(mergedMap.size, favs.length),
    topArtists: sortedArtists.slice(0, 5),
    dominantScript,
    avgDuration,
    bpmLabel: null,
    energyLabel: null,
    seeds
  };
}

function renderMyWaveChips(profile) {
  const chipsContainer = document.getElementById('my-wave-chips');
  if (chipsContainer) chipsContainer.innerHTML = '';
}

function updateTextFade(el) {
  if (!el) return;
  el.classList.toggle('fade-end', el.scrollWidth > el.clientWidth);
}

function scrollCarouselTo(row, idx) {
  if (!row) return;
  const cards = row.querySelectorAll('.my-wave-track-card');
  if (cards.length === 0) return;
  const clampedIdx = Math.max(0, Math.min(cards.length - 1, idx));
  row._targetIndex = clampedIdx;
  let step = 304;
  if (cards.length > 1) {
    step = cards[1].offsetLeft - cards[0].offsetLeft;
  } else if (cards.length === 1) {
    step = cards[0].offsetWidth + 24;
  }
  const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
  const target = Math.max(0, Math.min(maxScroll, clampedIdx * step));
  row.scrollTo({ left: target, behavior: 'smooth' });
}

function updateCoverflowCards(row, titleEl, artistEl, ambientEl, tracks) {
  if (!row) row = document.getElementById('home-vibe-grid');
  if (!row) return;
  if (!tracks) {
    tracks = (row.id === 'home-vibe-grid')
      ? (homeMode === 'recent' ? jumpBackCurrentTracks : myWaveCurrentTracks)
      : jumpBackCurrentTracks;
  }
  if (!tracks || tracks.length === 0) return;
  const cards = row.querySelectorAll('.my-wave-track-card');
  if (cards.length === 0) return;

  if (!titleEl) titleEl = document.getElementById(row.id === 'home-vibe-grid' ? 'my-wave-focused-title' : 'jump-focused-title');
  if (!artistEl) artistEl = document.getElementById(row.id === 'home-vibe-grid' ? 'my-wave-focused-artist' : 'jump-focused-artist');
  if (!ambientEl) ambientEl = document.getElementById(row.id === 'home-vibe-grid' ? 'my-wave-ambient-light' : 'jump-ambient-light');

  let step = 304;
  if (cards.length > 1) {
    step = cards[1].offsetLeft - cards[0].offsetLeft;
  } else if (cards.length === 1) {
    step = cards[0].offsetWidth + 24;
  }
  if (!step || step <= 0) step = 304;

  const floatIndex = row.scrollLeft / step;
  const newFocused = Math.max(0, Math.min(cards.length - 1, Math.round(floatIndex)));
  if (typeof row._targetIndex === 'number' && Math.abs(row.scrollLeft - (row._targetIndex * step)) < 12) {
    row._targetIndex = undefined;
  }

  cards.forEach((card, j) => {
    const dist = Math.abs(j - newFocused);
    card.classList.remove('near', 'far');
    if (dist === 0) {
      card.style.zIndex = '10';
    } else if (dist === 1) {
      card.classList.add('near');
      card.style.zIndex = '5';
    } else {
      card.classList.add('far');
      card.style.zIndex = '1';
    }
  });

  const prevFocused = (typeof row._focusedIndex === 'number') ? row._focusedIndex : -1;
  if (newFocused !== prevFocused && tracks[newFocused]) {
    row._focusedIndex = newFocused;
    if (row.id === 'home-vibe-grid') {
      currentWaveFocusedIndex = newFocused;
    }
    const track = tracks[newFocused];
    if (titleEl && artistEl) {
      if (track.title) titleEl.textContent = track.title; else I18N.text(titleEl, 'Untitled');
      if (track.artist) artistEl.textContent = track.artist; else I18N.text(artistEl, 'Unknown');
      updateTextFade(titleEl);
      updateTextFade(artistEl);
    }
    const thumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(track) : '') || track.thumbnail || track.cover || track.image || '';
    updateAmbientLight(ambientEl, thumb);
  }
}

function getJumpBackTracks() {
  const raw = Array.isArray(state.history) ? state.history : [];
  const seen = new Set();
  const tracks = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const canId = (typeof getTrackCanonicalId === 'function' ? getTrackCanonicalId(t) : '') || t.id || `${t.artist || ''}::${t.title || ''}`;
    if (seen.has(canId)) continue;
    seen.add(canId);
    const thumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(t) : '') || t.thumbnail || t.cover || t.image || t.localThumbnail || '';
    tracks.push({
      ...t,
      thumbnail: thumb,
      title: t.title || 'Untitled',
      artist: t.artist || t.uploader || 'Unknown artist'
    });
    if (tracks.length >= 15) break;
  }
  return tracks;
}

function buildHomeCard(track, mode, idx) {
  const card = document.createElement('div');
  card.className = 'my-wave-track-card';
  if (typeof idx === 'number') card.dataset.index = String(idx);
  const thumbUrl = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(track) : '') || track.thumbnail || track.cover || track.image || '';
  card.innerHTML = `
    <div class="my-wave-track-cover-wrap">
      <img class="my-wave-track-cover" loading="lazy" decoding="async" src="${escapeHtml(thumbUrl)}" alt="" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'280\\' height=\\'280\\' fill=\\'%23555\\'><rect width=\\'100%\\' height=\\'100%\\'/></svg>'">
      <div class="my-wave-track-play-overlay">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
      </div>
    </div>
  `;

  card.addEventListener('click', () => {
    const row = document.getElementById('home-vibe-grid');
    const curIdx = (typeof idx === 'number') ? idx : parseInt(card.dataset.index, 10);
    const focusedIndex = (row && typeof row._focusedIndex === 'number') ? row._focusedIndex : 0;
    if (curIdx === focusedIndex) {
      if (mode === 'wave') {
        state.myWaveActive = true;
        const waveQueue = [...myWaveCurrentTracks];
        playTrack(track, waveQueue, curIdx);
      } else {
        state.myWaveActive = false;
        const recentTracks = jumpBackCurrentTracks.length > 0 ? jumpBackCurrentTracks : getJumpBackTracks();
        playTrack(track, [...recentTracks], curIdx);
      }
    } else if (row) {
      scrollCarouselTo(row, curIdx);
    }
  });

  return card;
}

function getWaveSpinnerHtml() {
  return `
    <div class="m3-spinner-container" style="margin: auto;">
      <svg class="m3-circular-progress" viewBox="0 0 48 48">
        <circle class="m3-spinner-track" cx="24" cy="24" r="18" fill="none" stroke-width="4"></circle>
        <circle class="m3-spinner-head" cx="24" cy="24" r="18" fill="none" stroke-width="4"></circle>
      </svg>
    </div>
  `;
}

function renderHomeCarousel(mode) {
  if (!mode) mode = homeMode || 'wave';
  homeMode = mode;

  const headerLabel = document.querySelector('#section-my-wave .home-pane-label');
  if (headerLabel) {
    const waveLabel = (state.isHotPicks && state.hotPicksTitle) ? state.hotPicksTitle : 'My Wave';
    if (mode === 'recent' || waveLabel === 'My Wave') I18N.text(headerLabel, mode === 'recent' ? 'Jump back in' : 'My Wave');
    else headerLabel.textContent = waveLabel;
    headerLabel.style.cursor = availableModes().length > 1 ? 'pointer' : 'default';
    headerLabel.style.pointerEvents = 'auto';
    if (!headerLabel._hasToggleListener) {
      headerLabel._hasToggleListener = true;
      headerLabel.addEventListener('click', () => {
        const avail = availableModes();
        if (avail.length > 1) {
          const nextMode = homeMode === 'wave' ? 'recent' : 'wave';
          const curIdx = avail.indexOf(homeMode);
          const nextIdx = avail.indexOf(nextMode);
          if (nextIdx !== -1) {
            switchHomeMode(nextIdx - curIdx);
          }
        }
      });
    }
  }
  const actions = document.querySelector('#section-my-wave .my-wave-actions');
  if (actions) {
    actions.style.display = (mode === 'wave') ? '' : 'none';
  }

  const vibeGrid = document.getElementById('home-vibe-grid');
  const focusedMeta = document.getElementById('my-wave-focused-meta');
  if (!vibeGrid) return;

  if (mode === 'recent') {
    jumpBackCurrentTracks = getJumpBackTracks();
  }
  const source = (mode === 'recent') ? jumpBackCurrentTracks : myWaveCurrentTracks;

  vibeGrid.innerHTML = '';

  if (!source || source.length === 0) {
    if (focusedMeta) focusedMeta.innerHTML = '';
    if (mode === 'recent') {
      vibeGrid.innerHTML = `<div class="vibe-empty-hint" data-i18n>Play some tracks to see them here</div>`;
    } else {
      vibeGrid.innerHTML = getWaveSpinnerHtml();
    }
    updateAmbientLight('my-wave-ambient-light', '');
    return;
  }

  const fragment = document.createDocumentFragment();
  source.forEach((track, idx) => {
    fragment.appendChild(buildHomeCard(track, mode, idx));
  });
  vibeGrid.appendChild(fragment);

  const firstThumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(source[0]) : '') || source[0].thumbnail || source[0].cover || source[0].image || '';

  if (focusedMeta && source[0]) {
    focusedMeta.innerHTML = `
      <div class="my-wave-focused-title" id="my-wave-focused-title">${escapeHtml(source[0].title || 'Untitled')}</div>
      <div class="my-wave-focused-artist" id="my-wave-focused-artist">${escapeHtml(source[0].artist || 'Unknown')}</div>
    `;
    const titleEl = document.getElementById('my-wave-focused-title');
    const artistEl = document.getElementById('my-wave-focused-artist');
    if (titleEl) updateTextFade(titleEl);
    if (artistEl) updateTextFade(artistEl);
    updateAmbientLight('my-wave-ambient-light', firstThumb);
  }

  vibeGrid.scrollLeft = 0;
  vibeGrid._focusedIndex = -1;
  updateCoverflowCards(vibeGrid, document.getElementById('my-wave-focused-title'), document.getElementById('my-wave-focused-artist'), document.getElementById('my-wave-ambient-light'), source);
}

function availableModes() {
  const modes = [];
  if (getAdv('my_wave', true)) modes.push('wave');
  if (getAdv('jump_back', true)) modes.push('recent');
  return modes;
}

function updateHomeDots() {
  const dotsContainer = document.getElementById('home-hero-dots');
  if (!dotsContainer) return;
  const avail = availableModes();
  if (avail.length <= 1) {
    dotsContainer.style.display = 'none';
    dotsContainer.innerHTML = '';
    return;
  }
  dotsContainer.style.display = '';
  dotsContainer.innerHTML = '';
  avail.forEach(m => {
    const btn = document.createElement('button');
    const label = m === 'recent' ? 'Jump back in' : 'My Wave';
    I18N.attr(btn, 'aria-label', label);
    I18N.attr(btn, 'title', label);
    if (m === homeMode) btn.classList.add('active');
    btn.addEventListener('click', () => {
      if (m !== homeMode) {
        const curIdx = avail.indexOf(homeMode);
        const targetIdx = avail.indexOf(m);
        switchHomeMode(targetIdx - curIdx);
      }
    });
    dotsContainer.appendChild(btn);
  });
}

function switchHomeMode(dir) {
  const avail = availableModes();
  if (avail.length <= 1) return;
  const curIdx = avail.indexOf(homeMode);
  if (curIdx === -1) return;
  const targetIdx = curIdx + dir;
  if (targetIdx < 0 || targetIdx >= avail.length) return;
  const newMode = avail[targetIdx];
  if (newMode === homeMode) return;

  homeMode = newMode;
  localStorage.setItem('eclipse_home_pane', newMode);
  updateHomeDots();

  const isPerf = document.body.classList.contains('perf') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (isPerf) {
    renderHomeCarousel(newMode);
    return;
  }

  const vibeGrid = document.getElementById('home-vibe-grid');
  const focusedMeta = document.getElementById('my-wave-focused-meta');
  const animTargets = [vibeGrid, focusedMeta].filter(Boolean);

  const shiftOut = dir > 0 ? '-16px' : '16px';
  const shiftIn = dir > 0 ? '16px' : '-16px';

  animTargets.forEach(el => {
    el.style.setProperty('--home-shift', shiftOut);
    el.classList.remove('home-in');
    el.classList.add('home-out');
  });

  setTimeout(() => {
    renderHomeCarousel(newMode);
    const newVibeGrid = document.getElementById('home-vibe-grid');
    const newFocusedMeta = document.getElementById('my-wave-focused-meta');
    const newTargets = [newVibeGrid, newFocusedMeta].filter(Boolean);
    newTargets.forEach(el => {
      el.style.setProperty('--home-in-shift', shiftIn);
      el.classList.remove('home-out');
      el.classList.add('home-in');
      setTimeout(() => {
        el.classList.remove('home-in');
      }, 260);
    });
  }, 180);
}

function initHomeHero() {
  const avail = availableModes();
  const hero = document.getElementById('home-hero') || document.querySelector('#view-discover .discover-content');
  const dots = document.getElementById('home-hero-dots');

  if (avail.length === 0) {
    if (hero) hero.style.display = 'none';
    if (dots) dots.style.display = 'none';
    const homeAmbient = document.getElementById('home-ambient');
    if (homeAmbient) homeAmbient.style.display = 'none';
    return;
  }

  if (hero) hero.style.display = '';

  if (!avail.includes(homeMode)) {
    homeMode = avail[0];
    localStorage.setItem('eclipse_home_pane', homeMode);
  }

  updateHomeDots();
  renderHomeCarousel(homeMode);
  syncHomeAmbientVisibility();
}

function stepCarouselFocus(delta) {
  const row = document.getElementById('home-vibe-grid');
  if (!row) return;
  const cards = row.querySelectorAll('.my-wave-track-card');
  if (cards.length === 0) return;
  const base = (typeof row._targetIndex === 'number')
    ? row._targetIndex
    : ((typeof row._focusedIndex === 'number') ? row._focusedIndex : 0);
  const next = Math.max(0, Math.min(cards.length - 1, base + delta));
  scrollCarouselTo(row, next);
}

function isDiscoverActive() {
  const view = document.getElementById('view-discover');
  return !!(view && view.classList.contains('active'));
}

function isFormInputFocused() {
  const activeEl = document.activeElement;
  if (!activeEl) return false;
  const tag = activeEl.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || activeEl.isContentEditable;
}

function spCoverPlaceholder(wrap) {
  if (wrap.querySelector('.sp-cover-note')) return;
  wrap.insertAdjacentHTML('beforeend', '<svg class="sp-cover-note" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>');
}

function spCard({ cover, gridCovers, title, sub, explicit, round, onClick }) {
  const card = document.createElement('div');
  card.className = 'sp-card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  const coverWrap = document.createElement('div');
  coverWrap.className = round ? 'sp-card-cover round' : 'sp-card-cover';
  if (Array.isArray(gridCovers) && gridCovers.length >= 4) {
    const grid = document.createElement('div');
    grid.className = 'sp-grid-cover';
    gridCovers.slice(0, 4).forEach((c) => {
      const img = document.createElement('img');
      img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = c || '';
      grid.appendChild(img);
    });
    coverWrap.appendChild(grid);
  } else if (cover) {
    const img = document.createElement('img');
    img.loading = 'lazy'; img.decoding = 'async'; img.alt = '';
    // a music note instead of the broken-image icon when the cover doesn't load (from Eclipse 43.2)
    img.addEventListener('error', () => { img.remove(); spCoverPlaceholder(coverWrap); }, { once: true });
    img.src = cover;
    coverWrap.appendChild(img);
  } else if (!round) {
    spCoverPlaceholder(coverWrap);
  }
  const titleEl = document.createElement('div');
  titleEl.className = 'sp-card-title sp-fade';
  // Eclipse's own names come as messages (Tm) and follow the language
  if (title && title.i18n) I18N.text(titleEl, title); else titleEl.textContent = title || '';
  const subEl = document.createElement('div');
  subEl.className = 'sp-card-sub sp-fade';
  if (explicit) subEl.insertAdjacentHTML('afterbegin', '<span data-i18n-attr="title" class="explicit-badge" title="Explicit">E</span>');
  if (sub && sub.i18n) I18N.text(subEl, sub); else subEl.appendChild(document.createTextNode(sub || ''));
  card.append(coverWrap, titleEl, subEl);
  if (onClick) {
    card.addEventListener('click', onClick);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } });
  }
  return card;
}

function spSpinnerCard(title) {
  const card = spCard({ title });
  card.classList.add('sp-card-loading');
  card.querySelector('.sp-card-cover').innerHTML = '<svg class="g-spinner" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>';
  return card;
}

function finishRow(row) {
  bindHorizontalWheel(row);
  requestAnimationFrame(() => updateRowFade(row));
}

async function generateDailyMixes(force = false) {
  if (mixesBusy || !getAdv('my_wave', true) || !isSpotifyHome()) return;
  if (!force && readDailyMixes()) return;
  mixesBusy = true;
  const day = Lib.localDay();
  const mixes = [];
  try {
    const profile = await computeTasteProfile(40);
    const plans = Lib.planMixes(profile.seeds, { day, normalize: normalizeArtistName });
    plannedMixes = plans.length;
    renderMadeForYou();
    for (const plan of plans) {
      try {
        const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/vibe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            history: (state.history || []).slice(0, 30),
            favorites: (state.favorites || []).slice(0, 25),
            platform: 'youtube',
            limit: 20,
            clientProfile: profile,
            seeds: plan.seeds,
            avoid: getWaveAvoid()
          })
        });
        const data = await res.json();
        // a mix of a handful of songs is not much of a mix
        const mixTracks = data && data.success && Array.isArray(data.tracks) ? data.tracks.filter(t => !isBlocked(t)) : [];
        if (mixTracks.length >= 8) {
          mixes.push({ id: plan.id, title: `Daily Mix ${mixes.length + 1}`, artists: plan.artists, tracks: mixTracks });
          try { localStorage.setItem(DAILY_MIXES_KEY, JSON.stringify({ day, mixes })); } catch (e) {}
          renderMadeForYou();
        }
      } catch (e) {
        break;
      }
    }
  } catch (e) {
  } finally {
    mixesBusy = false;
    plannedMixes = 0;
    // an empty day is remembered too, so a failed try doesn't run again on every visit to Home
    try { localStorage.setItem(DAILY_MIXES_KEY, JSON.stringify({ day, mixes })); } catch (e) {}
    renderMadeForYou();
  }
}

// saved with their English names
function mixTitle(mix, i) {
  const m = /^Daily Mix (\d+)$/.exec(mix.title || '');
  return mix.title && !m ? mix.title : Tm('Daily Mix {0}', m ? m[1] : i + 1);
}

function renderMadeForYou() {
  const sec = document.getElementById('sp-made-sec');
  const row = document.getElementById('sp-made');
  if (!sec || !row) return;
  if (!getAdv('my_wave', true)) { sec.hidden = true; return; }
  const cached = readDailyMixes();
  const mixes = cached ? cached.mixes : [];
  if (!cached && !mixesBusy && !mixesTimer) {
    // not straight away: the home page's own recommendations go first; and not while nobody sees the
    // window (each mix runs yt-dlp several times, #16): the home page asks again when it's shown
    mixesTimer = setTimeout(() => { mixesTimer = 0; if (!document.hidden && state.isWindowVisible !== false) generateDailyMixes(false); }, 3000);
  }
  const wave = Array.isArray(myWaveCurrentTracks) ? myWaveCurrentTracks : [];
  if (!wave.length && !mixes.length && !mixesBusy) { sec.hidden = true; return; }
  sec.hidden = false;
  row.innerHTML = '';
  const playWave = () => { const b = document.getElementById('btn-play-my-wave'); if (b) b.click(); };
  row.appendChild(wave.length
    ? spCard({ cover: spThumb(wave[0]), title: state.isHotPicks ? (state.hotPicksTitle || Tm('Hot picks')) : Tm('My Wave'), sub: state.isHotPicks ? Tm('Popular right now') : Tm('Based on your taste'), onClick: playWave })
    : spSpinnerCard(Tm('My Wave')));
  mixes.forEach((mix, i) => {
    const covers = mixCovers(mix);
    row.appendChild(spCard({
      cover: covers[0] || '',
      gridCovers: covers.length >= 4 ? covers : null,
      title: mixTitle(mix, i),
      sub: (mix.artists || []).join(', '),
      onClick: () => openAlbum({
        id: mix.id,
        title: String(mixTitle(mix, i)),
        type: 'Daily Mix',
        artist: (mix.artists || []).join(', ') || 'Daily Mix',
        mixArtists: mix.artists || [],
        trackCount: (mix.tracks || []).length,
        tracks: [...(mix.tracks || [])],
        gridCovers: covers.length >= 4 ? covers : null,
        cover: covers[0] || ''
      })
    }));
  });
  if (mixesBusy) {
    for (let n = mixes.length + 1; n <= Math.max(mixes.length + 1, plannedMixes); n++) row.appendChild(spSpinnerCard(Tm('Daily Mix {0}', n)));
  }
  finishRow(row);
}

function renderTrendingCards(row, tracks) {
  row.innerHTML = '';
  tracks.forEach((t, i) => row.appendChild(spCard({
    cover: spThumb(t),
    title: t.title || 'Untitled',
    sub: t.artist || '',
    explicit: Lib.isTrackExplicit(t),
    onClick: () => { state.myWaveActive = false; playTrack(t, [...tracks], i); }
  })));
  finishRow(row);
}

// Trending songs are fetched ahead so the first tap plays at once: the first 3, one after another, at ~128 kbps,
// only on Wi-Fi (or an unknown connection), never with Data Saver or Performance mode, never the song that plays.
const TRENDING_PRECACHE_COUNT = 3;
const TRENDING_PRECACHE_GAP_MS = 4000;
let trendingPrecacheTimer = null;
let trendingPrecacheRun = 0;

function precacheNetworkAllows(conn) {
  if (!conn) return true;
  if (conn.saveData) return false;
  return !conn.type || conn.type === 'wifi' || conn.type === 'ethernet' || conn.type === 'unknown';
}

function needsChartLookup(t) {
  return !!(t && t.searchQuery && (!(t.url || t.id) || String(t.url || '').includes('/results?search_query=')));
}

// The Trending chart lists songs by name (am_ ids, a search page as url). Same lookup as playTrack: the first YouTube
// result, written onto the track itself, so tapping it plays the file already fetched instead of searching again.
async function resolveChartTrack(t) {
  if (!needsChartLookup(t)) return true;
  try {
    const r = await fetch(`http://127.0.0.1:${state.serverPort}/api/search?q=${encodeURIComponent(t.searchQuery)}&platform=youtube&limit=1`);
    const d = await r.json();
    const hit = d && d.success && d.tracks && d.tracks[0];
    if (!hit || !hit.id) return false;
    t.id = hit.id;
    t.url = hit.url || `https://www.youtube.com/watch?v=${hit.id}`;
    if (!t.thumbnail && hit.thumbnail) t.thumbnail = hit.thumbnail;
    return true;
  } catch (e) { return false; }
}

// songs the server can download by id: a YouTube video id, or a page link; not local files, imports whose links expire,
// or chart entries that only carry a search page
function canPrecacheTrack(t) {
  if (!t || !t.title) return false;
  const p = String(t.platform || '').toLowerCase();
  if (p === 'local' || p === 'facebook' || p === 'tiktok') return false;
  const url = String(t.url || '');
  // chart entries (am_ ids) carry only a YouTube search: looked up first, as playTrack does
  if (needsChartLookup(t)) return true;
  if (/youtube\.com\/results/.test(url)) return false;
  if (url) return /^https?:\/\//.test(url);
  return /^[A-Za-z0-9_-]{11}$/.test(String(t.id || ''));
}

function trendingPrecachePicks(tracks, currentKey) {
  return (Array.isArray(tracks) ? tracks : [])
    .filter((t) => canPrecacheTrack(t) && String(t.id || t.url) !== String(currentKey || ''))
    .slice(0, TRENDING_PRECACHE_COUNT);
}

// what playTrack will really download: the official audio upload when "Play the official audio" finds one
// (resolveAudioMatch keeps it on the track, so the tap picks the same file), else the song's own video
async function precacheTarget(t, signal) {
  const am = typeof resolveAudioMatch === 'function' ? await resolveAudioMatch(t, signal) : null;
  return am && am.id ? { ...t, id: am.id, url: am.url || `https://www.youtube.com/watch?v=${am.id}`, duration: am.duration || t.duration } : t;
}

function precacheQuery(t) {
  return `url=${encodeURIComponent(t.url || '')}&id=${encodeURIComponent(t.id || '')}&platform=${encodeURIComponent(t.platform || state.platform || 'youtube')}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&duration=${encodeURIComponent(t.duration || 0)}&thumbnail=${encodeURIComponent(t.thumbnail || '')}&quality=128`;
}

function precacheTrending(tracks) {
  if (trendingPrecacheTimer) { clearTimeout(trendingPrecacheTimer); trendingPrecacheTimer = null; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!precacheNetworkAllows(typeof navigator !== 'undefined' ? navigator.connection : null)) return;
  if (document.body.classList.contains('perf')) return;
  const cur = state.queue && state.queue[state.queueIndex];
  const picks = trendingPrecachePicks(tracks, cur && (cur.id || cur.url));
  const run = ++trendingPrecacheRun;
  const step = async (i) => {
    trendingPrecacheTimer = null;
    if (run !== trendingPrecacheRun || i >= picks.length || document.body.classList.contains('perf')) return;
    if (await resolveChartTrack(picks[i]) && run === trendingPrecacheRun) {
      const target = await precacheTarget(picks[i]);
      if (run === trendingPrecacheRun) fetch(`http://127.0.0.1:${state.serverPort}/api/prefetch?${precacheQuery(target)}`).catch(() => {});
    }
    if (run === trendingPrecacheRun) trendingPrecacheTimer = setTimeout(() => step(i + 1), TRENDING_PRECACHE_GAP_MS);
  };
  // after the page has drawn and the playing song has had its turn
  trendingPrecacheTimer = setTimeout(() => step(0), 2500);
}

// which service Home's trending row comes from (picked in the avatar menu); saved per profile
const HOME_SOURCE_KEY = 'eclipse_home_source';
function homeSource() {
  const v = localStorage.getItem(HOME_SOURCE_KEY);
  return v === 'spotify' || v === 'soundcloud' ? v : 'youtube';
}
let sourceTrendLoaded = { key: '', at: 0 };

// Spotify / SoundCloud chart; false when it could not be read (the YouTube row is drawn instead)
async function renderSourceTrending(sec, row, src) {
  const label = sec.querySelector('h2 span');
  const cacheKey = `eclipse_trending_${src}`;
  const cached = safeJson(cacheKey, null);
  const draw = (data) => {
    sec.hidden = false;
    if (label) { if (data.title) label.textContent = data.title; else I18N.text(label, 'Trending now'); }
    renderTrendingCards(row, data.tracks);
    row.dataset.source = src;
  };
  if (sourceTrendLoaded.key === src && Date.now() - sourceTrendLoaded.at < 3600e3 && cached) return true;
  sourceTrendLoaded = { key: src, at: Date.now() };
  try {
    const data = await fetch(`http://127.0.0.1:${state.serverPort}/api/trending?source=${src}`).then((r) => r.json());
    if (data && data.success && Array.isArray(data.tracks) && data.tracks.length) {
      try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), tracks: data.tracks, title: data.title })); } catch (e) {}
      draw(data);
      return true;
    }
    // the source answered but this profile is not connected to it: the saved copy is not this profile's
    if (data && data.success === false) {
      try { localStorage.removeItem(cacheKey); } catch (e) {}
      sourceTrendLoaded = { key: '', at: 0 };
      return false;
    }
  } catch (e) {}
  sourceTrendLoaded = { key: '', at: 0 };
  // no answer (offline): the saved copy
  if (cached && Array.isArray(cached.tracks) && cached.tracks.length) { if (row.dataset.source !== src) draw(cached); return true; }
  return false;
}

function setHomeSource(src) {
  try { localStorage.setItem(HOME_SOURCE_KEY, src); } catch (e) {}
  const row = document.getElementById('sp-trend');
  if (row) { row.innerHTML = ''; delete row.dataset.source; }
  trendingLoadedAt = 0;
  sourceTrendLoaded = { key: '', at: 0 };
  renderTrending();
  window.dispatchEvent(new Event('eclipse:home-source'));
  if (typeof refreshAccountsOverview === 'function') refreshAccountsOverview();
}

async function renderTrending() {
  const sec = document.getElementById('sp-trend-sec');
  const row = document.getElementById('sp-trend');
  if (!sec || !row) return;
  if (!getAdv('my_wave', true)) { sec.hidden = true; return; }
  const src = homeSource();
  if (src !== 'youtube' && typeof profileReady === 'function') await profileReady();
  if (src !== 'youtube' && await renderSourceTrending(sec, row, src)) return;
  if (row.dataset.source) { row.innerHTML = ''; delete row.dataset.source; }
  const label = sec.querySelector('h2 span');
  if (label) I18N.text(label, 'Trending now');
  const cached = safeJson(TRENDING_CACHE_KEY, null);
  const hasCached = !!(cached && Array.isArray(cached.tracks) && cached.tracks.length);
  if (hasCached) {
    sec.hidden = false;
    if (!row.children.length) renderTrendingCards(row, cached.tracks);
    precacheTrending(cached.tracks);
  }
  // the chart changes slowly: once an hour is plenty
  if (Date.now() - trendingLoadedAt < 3600e3 && hasCached) return;
  trendingLoadedAt = Date.now();
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/trending`);
    const data = await res.json();
    if (data && data.success && Array.isArray(data.tracks) && data.tracks.length) {
      try { localStorage.setItem(TRENDING_CACHE_KEY, JSON.stringify({ at: Date.now(), tracks: data.tracks })); } catch (e) {}
      sec.hidden = false;
      renderTrendingCards(row, data.tracks);
      precacheTrending(data.tracks);
      return;
    }
  } catch (e) {}
  if (!hasCached) { sec.hidden = true; trendingLoadedAt = 0; }
}

function applyHomeLayout() {
  const sp = isSpotifyHome();
  document.body.classList.toggle('home-spotify', sp);
  const btnSp = document.getElementById('home-layout-spotify');
  const btnMu = document.getElementById('home-layout-riff');
  if (btnSp) btnSp.classList.toggle('active', sp);
  if (btnMu) btnMu.classList.toggle('active', !sp);
  renderFollowedArtists();
  if (sp) renderSpotifyHome();
  if (typeof syncHomeAmbientVisibility === 'function') syncHomeAmbientVisibility();
}

async function loadHomePage(isRefresh = false) {
  loadForYou();
  const jumpSection = document.getElementById('section-jump-back');
  if (jumpSection) {
    jumpSection.style.display = 'none';
  }

  const waveSection = document.getElementById('section-my-wave');
  if (waveSection) {
    waveSection.style.display = '';
  }

  if (!isRefresh) {
    jumpBackCurrentTracks = getJumpBackTracks();
    initHomeHero();
  }
  if (availableModes().length === 0) return false;

  if (!getAdv('my_wave', true)) {
    if (homeMode === 'recent') {
      renderHomeCarousel('recent');
    }
    return false;
  }

  const vibeGrid = document.getElementById('home-vibe-grid');
  const focusedMeta = document.getElementById('my-wave-focused-meta');

  if (!isRefresh && focusedMeta && homeMode === 'wave' && myWaveCurrentTracks.length === 0) {
    focusedMeta.innerHTML = `
      <div class="my-wave-skeleton-title-bar skeleton-shimmer"></div>
      <div class="my-wave-skeleton-artist-bar skeleton-shimmer"></div>
    `;
  }

  if (!isRefresh && vibeGrid && homeMode === 'wave' && myWaveCurrentTracks.length === 0) {
    vibeGrid.style.opacity = '1';
    vibeGrid.innerHTML = getWaveSpinnerHtml();
  }

  try {
    const profile = await computeTasteProfile();
    const vibePayload = {
      history: (state.history || []).slice(0, 30),
      favorites: (state.favorites || []).slice(0, 25),
      platform: 'youtube',
      limit: 10,
      clientProfile: profile,
      seeds: profile.seeds,
      avoid: getWaveAvoid()
    };
    if (isRefresh) {
      vibePayload.refresh = true;
    }
    let uniqueTracks = [];
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/vibe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vibePayload)
      });

      const data = await res.json();
      if (data && data.success && Array.isArray(data.tracks)) {
        const seenIds = new Set();
        const seenKeys = new Set();
        for (const t of data.tracks) {
          const cid = getTrackCanonicalId(t);
          const nkey = getTrackNormalizedKey(t.artist, t.title);
          if (!seenIds.has(cid) && !seenKeys.has(nkey)) {
            seenIds.add(cid);
            seenKeys.add(nkey);
            uniqueTracks.push(t);
          }
        }
      }
    } catch (_) {}

    state.isHotPicks = false;
    state.hotPicksTitle = '';

    if (uniqueTracks.length < 5) {
      try {
        const hotRes = await fetch(`http://127.0.0.1:${state.serverPort}/api/hot?limit=12`);
        const hotData = await hotRes.json();
        if (hotData && hotData.success && Array.isArray(hotData.tracks) && hotData.tracks.length > 0) {
          uniqueTracks = hotData.tracks;
          state.isHotPicks = true;
          state.hotPicksTitle = hotData.title || `Hot picks ${new Date().getFullYear()}`;
        }
      } catch (_) {}
    }

    if (uniqueTracks.length === 0) {
      if (!isRefresh) {
        myWaveCurrentTracks = [];
        if (homeMode === 'wave') {
          if (focusedMeta) focusedMeta.innerHTML = '';
          if (vibeGrid) {
            vibeGrid.innerHTML = `
              <div class="my-wave-retry-container" style="display: flex; align-items: center; justify-content: center; gap: 8px; margin: auto; padding: 24px; color: var(--md-sys-color-on-surface-variant); font-size: 14px;">
                <span data-i18n>Couldn't load recommendations</span>
                <button class="btn-icon-pill" id="btn-retry-vibe" title="Retry" aria-label="Retry" data-i18n-attr="title aria-label" style="width: 32px; height: 32px;">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
                </button>
              </div>
            `;
            const retryBtn = vibeGrid.querySelector('#btn-retry-vibe');
            if (retryBtn) {
              retryBtn.addEventListener('click', () => {
                if (el.btnRefreshVibe) el.btnRefreshVibe.click();
                else loadHomePage(true);
              });
            }
          }
          updateAmbientLight('my-wave-ambient-light', '');
        }
      }
      return false;
    }

    // blocked artists and songs never make it into My Wave (the server leaves them out too; this is the safety net)
    myWaveCurrentTracks = uniqueTracks.filter(t => !isBlocked(t));
    if (!myWaveCurrentTracks.length) myWaveCurrentTracks = uniqueTracks;
    currentWaveFocusedIndex = 0;
    if (spHomeReady && isSpotifyHome()) renderMadeForYou();
    if (homeMode === 'wave') {
      if (vibeGrid) {
        vibeGrid.style.transition = 'none';
        vibeGrid.style.opacity = '0';
      }
      renderHomeCarousel('wave');
      currentWaveFocusedIndex = 0;
      if (vibeGrid) {
        vibeGrid.scrollLeft = 0;
        vibeGrid._focusedIndex = 0;
        const firstCard = vibeGrid.querySelector('.my-wave-track-card');
        if (firstCard && document.activeElement && document.activeElement.closest('#home-vibe-grid')) {
          firstCard.focus();
        }
        vibeGrid.offsetHeight;
        vibeGrid.style.transition = 'opacity 250ms ease';
        vibeGrid.style.opacity = '1';
      }
    }
    return true;
  } catch (err) {
    if (!isRefresh) {
      myWaveCurrentTracks = [];
      if (homeMode === 'wave') {
        if (focusedMeta) focusedMeta.innerHTML = '';
        if (vibeGrid) {
          vibeGrid.innerHTML = `
            <div class="my-wave-retry-container" style="display: flex; align-items: center; justify-content: center; gap: 8px; margin: auto; padding: 24px; color: var(--md-sys-color-on-surface-variant); font-size: 14px;">
              <span data-i18n>Couldn't load recommendations</span>
              <button class="btn-icon-pill" id="btn-retry-vibe" title="Retry" aria-label="Retry" data-i18n-attr="title aria-label" style="width: 32px; height: 32px;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
              </button>
            </div>
          `;
          const retryBtn = vibeGrid.querySelector('#btn-retry-vibe');
          if (retryBtn) {
            retryBtn.addEventListener('click', () => {
              if (el.btnRefreshVibe) el.btnRefreshVibe.click();
              else loadHomePage(true);
            });
          }
        }
        updateAmbientLight('my-wave-ambient-light', '');
      }
    }
    return false;
  }
}

function songRadioEnabled() {
  try { return localStorage.getItem('eclipse_song_radio') !== '0'; } catch (e) { return true; }
}

// the radio is on while its songs are still in the queue (playing something else from a list replaces the queue)
function activeSongRadio() {
  const r = songRadio.current;
  return r && state.queue.some((t) => t && t._radio === r.id) ? r : null;
}

async function fetchSongRadio(r, limit) {
  const blocks = getBlocks();
  const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/radio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seeds: r.seeds.map(radioSeedOf),
      limit,
      exclude: { ids: [...r.ids], keys: [...r.keys] },
      blocks: { artists: blocks.artists, songs: blocks.songs },
    }),
  });
  const data = await res.json();
  const tracks = data && data.success && Array.isArray(data.tracks) ? data.tracks : [];
  // the server already leaves these out; this keeps a repeat out even if it found one under another id
  const fresh = tracks.filter((t) => t && t.title && !r.ids.has(String(t.id || '')) && !r.keys.has(radioTrackKey(t)) && !isBlocked(t));
  fresh.forEach((t) => { if (t.id) r.ids.add(String(t.id)); r.keys.add(radioTrackKey(t)); t._radio = r.id; });
  return fresh;
}

async function startSongRadio(seeds) {
  const list = (seeds || []).filter((t) => t && t.title).slice(0, 5);
  if (!list.length) return;
  const r = {
    id: songRadio.nextId++,
    seeds: list,
    label: list.length === 1 ? Tm('Radio · {0}', list[0].title) : Tm('Radio · {0} and {1} more', list[0].title, list.length - 1),
    ids: new Set(), keys: new Set(), loading: true, exhausted: false,
  };
  list.forEach((t) => { if (t.id) r.ids.add(String(t.id)); r.keys.add(radioTrackKey(t)); });
  songRadio.current = r;
  eclipseShowToast(list.length === 1 ? Tm('Starting radio from "{0}"…', list[0].title) : Tm('Starting radio from {0} songs…', list.length), 'info');
  let tracks = [];
  try { tracks = await fetchSongRadio(r, 25); } catch (e) { console.warn('[radio]', e && e.message); }
  r.loading = false;
  if (songRadio.current !== r) return; // another radio was started meanwhile
  if (!tracks.length) {
    songRadio.current = null;
    eclipseShowToast(navigator.onLine === false ? Tm('Radio needs the internet') : Tm('Couldn\'t find songs for a radio. Try another song'), 'error');
    return;
  }
  state.myWaveActive = false;
  if (list.length === 1) {
    // the song it was started from first; the same track when it is the one playing, so it doesn't restart
    const seed = state.currentTrack && isSameTrack(state.currentTrack, list[0]) ? state.currentTrack : list[0];
    seed._radio = r.id;
    if (seed === state.currentTrack) {
      state.queue = [seed, ...tracks];
      state.queueIndex = 0;
      state.queueHistory = [0];
      shuffleBag.next = []; shuffleBag.queue = state.queue;
      updateQueueBadge();
    } else {
      playTrack(seed, [seed, ...tracks], 0);
    }
  } else {
    playTrack(tracks[0], tracks, 0);
  }
  renderSongRadioLabel();
}

async function extendSongRadio() {
  const r = activeSongRadio();
  if (!r || r.loading || r.exhausted) return;
  if (state.queueIndex < state.queue.length - 5) return;
  r.loading = true;
  let more = [];
  try { more = await fetchSongRadio(r, 20); } catch (e) {}
  r.loading = false;
  if (activeSongRadio() !== r) return;
  if (!more.length) { r.exhausted = true; return; }
  state.queue.push(...more);
  updateQueueBadge();
}

// "Radio · <song>" above the queue while a radio plays
function renderSongRadioLabel() {
  const list = el.queueTracksList;
  if (!list || !list.parentNode) return;
  let label = document.getElementById('queue-radio-label');
  const r = activeSongRadio();
  if (!r) { if (label) label.hidden = true; return; }
  if (!label) {
    label = document.createElement('div');
    label.id = 'queue-radio-label';
    label.className = 'queue-radio-label';
    label.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/></svg><span class="queue-radio-text"></span>';
    list.parentNode.insertBefore(label, list);
  }
  label.hidden = false;
  I18N.text(label.querySelector('.queue-radio-text'), r.label);
}
