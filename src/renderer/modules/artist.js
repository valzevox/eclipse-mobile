// modules/artist.js
// Artist page, following artists, "Your artists" and the Artists tab.
// Loaded as a classic script before app.js; shares the page's global scope with it.

async function fetchArtistCardForSearch(query, token, searchTracks) {
  const container = document.getElementById('search-artist-card-container');
  if (!container) return;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist?name=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (state.searchToken !== token) return;
    if (!data.success || !data.artist || !data.artist.name) return;

    const artist = data.artist;
    const normQ = normalizeImportText(query);
    const normA = normalizeImportText(artist.name);

    const isExactOrPrefix = normA === normQ || normA.startsWith(normQ) || normQ.startsWith(normA);
    const isTopTrackArtist = Array.isArray(searchTracks) && searchTracks.slice(0, 5).some(t => {
      const normT = normalizeImportText(t.artist);
      return normT === normA || normT.includes(normA) || normA.includes(normT);
    });

    if (!isExactOrPrefix && !isTopTrackArtist) {
      return;
    }
    // for a name it doesn't know the server answers with the typed words and some video's picture:
    // "sơn tùng chạy ngay đi" was shown as an artist above the songs
    // (the song title 月亮代表我的心 too: an entry in the catalogue that nobody follows)
    if (!(artist.fans > 0) && !(searchTracks || []).some((t) => normalizeImportText(t.artist) === normA)) return;

    const avatarUrl = artist.avatar || (searchTracks && searchTracks[0] ? searchTracks[0].thumbnail : '');
    container.innerHTML = `
      <div class="search-artist-card" role="button" tabindex="0">
        <div class="search-artist-avatar-wrap">
          ${avatarUrl ? `<img class="search-artist-avatar" loading="lazy" decoding="async" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(artist.name)}" />` : '<div style="width:100%;height:100%;background:var(--md-sys-color-surface-container);"></div>'}
        </div>
        <div class="search-artist-info">
          <span class="search-artist-name">${escapeHtml(artist.name)}</span>
          <span class="search-artist-label" data-i18n>Artist</span>
        </div>
      </div>
    `;

    const card = container.querySelector('.search-artist-card');
    if (card) {
      card.addEventListener('click', () => openArtistProfile(artist.name));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openArtistProfile(artist.name);
        }
      });
    }
  } catch (e) {}
}

function toggleBlockArtist(name) {
  const r = Lib.toggleBlockedArtist(getBlocks().artists, name);
  saveBlocks(BLOCKED_ARTISTS_KEY, r.list);
  eclipseShowToast(Tm(r.blocked ? 'Blocked {0}: their songs are skipped' : 'Unblocked {0}', name), 'info');
}

function setArtistTab(tab, animate = true) {
  ['tracks', 'albums'].forEach((t) => {
    const btn = document.getElementById(`artist-tab-${t}`);
    const pane = document.getElementById(`artist-pane-${t}`);
    const on = t === tab;
    if (btn) { btn.classList.toggle('active', on); btn.setAttribute('aria-selected', on ? 'true' : 'false'); }
    if (!pane) return;
    pane.classList.toggle('hidden', !on);
    pane.classList.toggle('active', on);
    if (on && animate) { pane.style.animation = 'none'; void pane.offsetWidth; pane.style.animation = ''; }
  });
}

async function loadArtistAlbums(artistQuery, run) {
  const tabs = document.getElementById('artist-horiz-tabs');
  const grid = document.getElementById('artist-albums-grid');
  const countEl = document.getElementById('artist-albums-count');
  if (!grid) return;
  if (tabs) tabs.style.display = 'none';
  grid.innerHTML = '';
  if (countEl) countEl.textContent = '';
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist-albums?${artistQuery}`);
    const data = await res.json();
    if (run !== artistRunId) return;
    if (!data || !data.success || !Array.isArray(data.albums) || data.albums.length === 0) return;
    const albums = data.albums;
    renderAlbumCards(grid, albums, (a) => a.year || '');
    if (countEl) I18N.text(countEl, albums.length === 1 ? Tm('{0} album', albums.length) : Tm('{0} albums', albums.length));
    // the tabs only show once there is something besides songs
    if (tabs) tabs.style.display = '';
  } catch (e) {}
}

async function fetchArtistMatches(name) {
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist-matches?name=${encodeURIComponent(name)}`);
    const data = await res.json();
    return (data && data.success && Array.isArray(data.artists)) ? data.artists : [];
  } catch (e) {
    return [];
  }
}

// other artists with the same name, so the right one is a tap away when the page shows a namesake
async function showArtistMatches(matchesPromise, artist, name, run) {
  const section = document.getElementById('artist-matches-section');
  const row = document.getElementById('artist-matches-row');
  if (!section || !row) return;
  const matches = await matchesPromise;
  if (run !== artistRunId) return;
  const shown = (artist && artist.ids) || [];
  const others = matches.filter(m => !shown.includes(m.id));
  // opened by name, the page can't tell which namesake it shows: offer them once there are two
  if (!others.length || (!shown.length && others.length < 2)) return;
  const title = document.getElementById('artist-matches-title');
  if (title) I18N.text(title, shown.length ? 'Other artists named {0}' : 'Artists named {0}', name);
  row.innerHTML = others.map(m => `
    <button class="fy-artist" type="button" title="${escapeHtml(m.subtitle || m.name)}">
      <img src="${escapeHtml(m.thumbnail || '')}" alt="" loading="lazy" decoding="async">
      <span>${escapeHtml(m.name)}</span>
      ${m.subtitle ? `<span class="fy-artist-name">${escapeHtml(m.subtitle)}</span>` : ''}
    </button>`).join('');
  row.querySelectorAll('.fy-artist').forEach((b, i) => b.addEventListener('click', () => openArtistProfile(others[i].name, { id: others[i].id })));
  section.style.display = '';
}

function openTrackArtist(track) {
  if (track && track.artist) openArtistProfile(track.artist, { id: track.artistId, video: trackVideoId(track) });
}

// About: four lines of the bio; "Show all" opens the whole of it
function setArtistBio(text) {
  const card = document.getElementById('artist-about-card');
  const more = document.getElementById('btn-artist-bio-more');
  const bioEl = el.artistProfileBio;
  if (!bioEl) return;
  bioEl.textContent = text || '';
  bioEl.classList.remove('fade-end');
  if (card) card.classList.toggle('hidden', !text);
  if (more) more.classList.add('hidden');
  if (!text) return;
  requestAnimationFrame(() => {
    const over = bioEl.scrollHeight > bioEl.clientHeight + 1;
    bioEl.classList.toggle('fade-end', over);
    if (more) more.classList.toggle('hidden', !over);
  });
}

// the banner (YouTube Music's wide header picture, or the artist's picture), tinted by its colours
function setArtistHero(banner, avatar, run) {
  const hero = el.artistHero;
  const img = el.artistHeroImg;
  if (img) {
    img.onerror = null;
    if (banner || avatar) {
      img.onerror = () => {
        if (avatar && img.src !== avatar) img.src = avatar;
        else { img.onerror = null; img.style.display = 'none'; }
      };
      img.src = banner || avatar;
      img.style.display = 'block';
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
    }
  }
  const fallback = 'var(--md-sys-color-primary-container)';
  const setAccent = (c) => {
    if (hero) hero.style.setProperty('--artist-accent-color', c);
    document.documentElement.style.setProperty('--artist-accent-color', c);
  };
  if (!(banner || avatar)) { setAccent(fallback); return; }
  getCoverDominantColors(avatar || banner).then(([domColor]) => {
    if (run === artistRunId && state.currentView === 'artist') setAccent(domColor || fallback);
  }).catch(() => setAccent(fallback));
}

function setArtistFans(artist) {
  const line = el.artistFansLine;
  if (!line) return;
  const text = (artist && (artist.fansText || (artist.fans > 0 ? Tm('{0} fans', compactCount(artist.fans)) : ''))) || '';
  I18N.message(line, text);
  line.style.display = text ? '' : 'none';
}

// Popular songs: the top five, "Show all" for the rest. Playing one plays them all, in this order.
function renderArtistTracks() {
  const all = (state.currentArtistData && state.currentArtistData.tracks) || [];
  const btn = document.getElementById('btn-artist-tracks-toggle');
  if (btn) {
    btn.classList.toggle('hidden', all.length <= ARTIST_TOP_SONGS);
    I18N.text(btn, artistTracksExpanded ? Tm('Show less') : Tm('Show all'));
  }
  if (el.artistTracksList) renderTracks(el.artistTracksList, artistTracksExpanded ? all : all.slice(0, ARTIST_TOP_SONGS), 'artist');
}

function setFollowedArtists(list) {
  try { localStorage.setItem(FOLLOWED_ARTISTS_KEY, JSON.stringify(list)); } catch (e) {}
  renderFollowedArtists();
}

function updateFollowButton() {
  updateArtistBlockButton();
  const btn = document.getElementById('btn-artist-follow');
  if (!btn) return;
  const on = !!artistOnPage && Lib.isArtistFollowed(getFollowedArtists(), artistOnPage);
  btn.classList.toggle('following', on);
  I18N.text(btn, on ? 'Following' : 'Follow');
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function updateArtistBlockButton() {
  const btn = document.getElementById('btn-artist-block');
  if (!btn) return;
  const on = !!artistOnPage && Lib.isArtistBlocked(getBlocks().artists, artistOnPage.name);
  btn.classList.toggle('blocked', on);
  I18N.text(btn, on ? 'Blocked' : 'Block');
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

// `id` (the artist's channel) or `video` (a video of theirs) tells artists with the same name apart;
// a name alone opens the best-known namesake, and the page offers the others
async function openArtistProfile(artistName, { id = '', video = '' } = {}) {
  if (!artistName || !artistName.trim()) return;
  const cleanName = artistName.replace(/ - Topic|VEVO|Official|Records/gi, '').trim();
  // a slow reply for an artist opened earlier must not replace the one opened since
  const run = ++artistRunId;
  const artistQuery = `name=${encodeURIComponent(cleanName)}${id ? `&id=${encodeURIComponent(id)}` : video ? `&video=${encodeURIComponent(video)}` : ''}`;

  // from one artist to another (a namesake), Back still returns to where the first was opened from
  if (state.currentView !== 'artist') state.previousView = state.currentView;
  switchView('artist');
  const main = document.querySelector('.main-content');
  if (main) main.scrollTop = 0;
  state.currentArtistData = null;
  artistTracksExpanded = false;
  setArtistTab('tracks', false);
  loadArtistAlbums(artistQuery, run);
  const matches = fetchArtistMatches(cleanName);
  const matchesSection = document.getElementById('artist-matches-section');
  if (matchesSection) matchesSection.style.display = 'none';

  artistOnPage = { name: cleanName, id: id || '' };
  updateFollowButton();
  if (el.artistProfileName) el.artistProfileName.textContent = cleanName;
  setArtistBio('');
  setArtistFans(null);
  setArtistHero('', '', run);
  if (el.artistTracksCount) el.artistTracksCount.textContent = '';
  if (el.btnPlayArtistTracks) el.btnPlayArtistTracks.disabled = true;
  const tracksToggle = document.getElementById('btn-artist-tracks-toggle');
  if (tracksToggle) tracksToggle.classList.add('hidden');
  if (el.artistVerifiedBadge) el.artistVerifiedBadge.classList.add('hidden');
  if (el.artistTracksList) el.artistTracksList.innerHTML = '<div class="empty-hint" data-i18n>Fetching official releases...</div>';

  // with only a video to go by, the server works out which artist it is: no cached bio of a namesake meanwhile
  const bioCacheKey = id || (video ? '' : cleanName.toLowerCase());
  let bioFromCache = false;
  if (bioCacheKey && artistBioCache.has(bioCacheKey)) {
    const cached = artistBioCache.get(bioCacheKey);
    if (cached) {
      bioFromCache = true;
      setArtistBio(cached);
    }
  }

  const bioController = new AbortController();
  const bioTimeout = setTimeout(() => bioController.abort(), 8000);

  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist?${artistQuery}`, { signal: bioController.signal });
    clearTimeout(bioTimeout);
    const data = await res.json();
    if (run !== artistRunId) return;

    if (!data.success || !data.artist) throw new Error('Artist not found');

    const artist = data.artist;
    state.currentArtistData = artist;
    if (el.artistProfileName) el.artistProfileName.textContent = artist.name;
    showArtistMatches(matches, artist, cleanName, run);

    // follow by the channel when the page has one; a followed entry learns the picture and the channel
    artistOnPage = { name: artist.name || cleanName, id: artist.id || id || '', ids: artist.ids || [], avatar: artist.avatar || '', fans: artist.fans || 0 };
    const refreshed = Lib.refreshFollowed(getFollowedArtists(), artistOnPage);
    if (refreshed.changed) setFollowedArtists(refreshed.list);
    updateFollowButton();

    if (!bioFromCache) {
      const cleanBio = String(artist.bio || '').replace(/<[^>]*>/g, '').trim();
      artistBioCache.set(artist.id || cleanName.toLowerCase(), cleanBio);
      capMap(artistBioCache, 100);
      setArtistBio(cleanBio);
    }

    if (el.artistVerifiedBadge) el.artistVerifiedBadge.classList.toggle('hidden', !artist.isVerified);
    setArtistFans(artist);
    setArtistHero(artist.banner || '', artist.avatar || '', run);

    const tracks = artist.tracks || [];
    if (el.artistTracksCount) I18N.text(el.artistTracksCount, tracks.length ? Tm('{0} songs', tracks.length) : Tm(''));
    if (el.btnPlayArtistTracks) el.btnPlayArtistTracks.disabled = tracks.length === 0;
    requestAnimationFrame(() => {
      if (run !== artistRunId) return;
      if (tracks.length) renderArtistTracks();
      else if (el.artistTracksList) el.artistTracksList.innerHTML = '<div class="empty-hint" data-i18n>No tracks found for this artist.</div>';
    });
  } catch (e) {
    clearTimeout(bioTimeout);
    if (run !== artistRunId) return;
    console.warn('Artist load error:', e);
    showArtistMatches(matches, null, cleanName, run);
    setArtistHero('', '', run);
    if (!bioFromCache) setArtistBio('');
    if (el.artistTracksList) el.artistTracksList.innerHTML = '<div class="empty-hint" data-i18n>No tracks found for this artist.</div>';
  }
}

function eclipseSplitArtists(artistStr) {
  if (!artistStr) return [];
  const clean = String(artistStr).replace(/\u00a0/g, ' ');
  return clean
    .split(/[,;&]|(?:\bfeat\.?\b)|(?:\bft\.?\b)|(?:\s+[xX]\s+)/i)
    .map(a => normalizeImportText(a))
    .filter(Boolean);
}

function normalizeArtistName(name) {
  return String(name || '')
    .replace(/\b(official|vevo|records|topic)\b/gi, '')
    .replace(/[^\w\s&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function playFollowedArtist(a) {
  try {
    const q = `name=${encodeURIComponent(a.name)}${a.id ? `&id=${encodeURIComponent(a.id)}` : ''}`;
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist?${q}`);
    const data = await res.json();
    const tracks = (data && data.success && data.artist && data.artist.tracks) || [];
    if (!tracks.length) { eclipseShowToast(Tm('No songs found for {0}', a.name), 'warning'); return; }
    state.myWaveActive = false;
    playTrack(tracks[0], [...tracks], 0);
  } catch (e) {
    eclipseShowToast(Tm("Couldn't play {0}", a.name), 'error');
  }
}

function followedArtistCard(a) {
  const card = document.createElement('div');
  card.className = 'fav-artist-card';
  const plays = artistPlays(a.name);
  const badge = plays > 0 ? Tm(plays === 1 ? '{0} play' : '{0} plays', compactCount(plays)) : (a.fans > 0 ? Tm('{0} fans', compactCount(a.fans)) : '');
  card.innerHTML = `
    <div class="fav-artist-circle">
      ${a.avatar ? `<img class="fav-artist-img" loading="lazy" decoding="async" alt="" src="${escapeHtml(a.avatar)}" onerror="this.style.visibility='hidden'">` : '<svg class="fav-artist-placeholder" width="48" height="48" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>'}
      ${badge ? `<div class="fav-artist-plays"><svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg><span class="fav-artist-count"></span></div>` : ''}
      <div class="fav-artist-hover">
        <button type="button" class="fav-artist-action-btn primary btn-play-fav"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg><span data-i18n>Play</span></button>
        <button type="button" class="fav-artist-action-btn btn-view-fav" data-i18n>Profile</button>
      </div>
    </div>
    <div class="fav-artist-name" title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</div>`;
  if (badge) I18N.text(card.querySelector('.fav-artist-count'), badge);
  I18N.attr(card.querySelector('.btn-play-fav'), 'title', 'Play {0}', a.name);
  I18N.attr(card.querySelector('.btn-view-fav'), 'title', 'Open {0}', a.name);
  const open = () => openArtistProfile(a.name, { id: a.id || '' });
  card.querySelector('.btn-play-fav').addEventListener('click', (e) => { e.stopPropagation(); playFollowedArtist(a); });
  card.querySelector('.btn-view-fav').addEventListener('click', (e) => { e.stopPropagation(); open(); });
  card.addEventListener('click', (e) => { if (!e.target.closest('.fav-artist-action-btn')) open(); });
  return card;
}

async function fetchFollowedMeta(list) {
  const todo = list.filter((a) => !a.avatar && !followedMetaTried.has(a.id || Lib.nameKey(a.name))).slice(0, 8);
  let changed = false;
  let followed = getFollowedArtists();
  for (const a of todo) {
    followedMetaTried.add(a.id || Lib.nameKey(a.name));
    try {
      const q = `name=${encodeURIComponent(a.name)}${a.id ? `&id=${encodeURIComponent(a.id)}` : ''}`;
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/artist?${q}`);
      const data = await res.json();
      const info = data && data.success && data.artist;
      if (!info) continue;
      // a page by name only can't say which namesake it is: it lends the picture, never a channel
      const r = Lib.refreshFollowed(followed, { name: a.name, id: a.id ? (info.id || a.id) : '', ids: info.ids || [], avatar: info.avatar || '', fans: info.fans || 0 });
      if (r.changed) { followed = r.list; changed = true; }
    } catch (e) {}
  }
  if (changed) setFollowedArtists(followed);
}

function renderFollowedArtists() {
  const list = getFollowedArtists().filter((a) => a && a.name);
  const on = getAdv('fav_artists', true) && list.length > 0;
  const sp = isSpotifyHome();
  const spSec = document.getElementById('sp-artists-sec');
  const spRow = document.getElementById('sp-artists');
  if (spSec) spSec.hidden = !(on && sp);
  if (spRow && on && sp) {
    spRow.innerHTML = '';
    list.forEach((a) => spRow.appendChild(followedArtistCard(a)));
    finishRow(spRow);
  }
  const box = document.getElementById('section-home-artists');
  if (box) {
    box.hidden = !(on && !sp);
    if (on && !sp) {
      box.innerHTML = '<div class="onrepeat-head"><h3 class="section-title">Your artists</h3></div><div class="sp-row fav-artists-row" id="home-artists-row"></div>';
      const row = box.querySelector('.sp-row');
      list.forEach((a) => row.appendChild(followedArtistCard(a)));
      finishRow(row);
    } else {
      box.innerHTML = '';
    }
  }
  if (on && state.serverPort) fetchFollowedMeta(list);
  updateArtistsCount();
  if (state.currentView === 'artists') renderArtistsTab();
}

// ---- the Artists tab (#10): the artists you follow, like the Albums tab; Settings > Tracks > Show Artists tab ----
function updateArtistsCount() {
  const n = getFollowedArtists().filter((a) => a && a.name).length;
  const badge = document.getElementById('artists-count');
  if (badge) badge.textContent = n;
  const sub = document.getElementById('artists-subtitle');
  if (sub) I18N.text(sub, n === 1 ? '1 artist followed' : '{0} artists followed', n);
}

function renderArtistsTab() {
  const grid = document.getElementById('followed-artists-grid');
  if (!grid) return;
  const list = getFollowedArtists().filter((a) => a && a.name);
  updateArtistsCount();
  grid.innerHTML = '';
  if (!list.length) {
    grid.innerHTML = '<div class="empty-hint" data-i18n>No artists yet. Open an artist and tap Follow to see them here.</div>';
    return;
  }
  sortedLibrary('artists', list).forEach((a) => grid.appendChild(followedArtistCard(a)));
  if (state.serverPort) fetchFollowedMeta(list);
}

function applyShowArtists() {
  const show = localStorage.getItem('eclipse_show_artists') === '1';
  document.body.classList.toggle('hide-artists-tab', !show);
  const nav = document.getElementById('nav-artists');
  if (nav) nav.classList.toggle('nav-collapsed', !show);
  if (btnShowArtists) btnShowArtists.classList.toggle('active', show);
  if (!show && state.currentView === 'artists') switchView('discover');
  updateArtistsCount();
  refreshStacks();
  updateNavIndicator(false);
}
