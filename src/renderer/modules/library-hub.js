// The four cards on the Favorites page: Liked, Downloaded, Cached and Top 50. Liked is state.favorites; the others
// are read again each time the page opens: the files in the Downloads folder, the songs kept for offline
// (/api/offline-library) and the listening counts of Encore.

let hubType = 'favorites';
let hubRun = 0;
const hubLists = { downloaded: null, cached: null, top: null }; // null: not read yet
const HUB_TITLES = { favorites: 'Favorites', downloaded: 'Downloaded', cached: 'Cached Music', top: 'Top 50 Most Played' };
const HUB_EMPTY = {
  downloaded: 'No downloaded tracks yet.',
  cached: 'No cached music yet. Songs you stream will be cached here.',
  top: 'Play more tracks to see your top listened songs here.',
};
const HUB_DOWNLOADS_KEY = 'eclipse_downloaded_tracks';

// The Downloads folder holds only file names; what was downloaded is written down here to be played and shown
function noteDownloaded(tracks) {
  const list = (Array.isArray(tracks) ? tracks : [tracks]).filter((t) => t && t.title && t.platform !== 'local')
    .map((t) => ({ id: t.id, platform: t.platform, url: t.url, title: t.title, artist: t.artist, artistId: t.artistId, thumbnail: t.thumbnail, duration: t.duration }));
  if (!list.length) return;
  const keys = new Set(list.map(getTrackCanonicalId));
  const old = safeArray(HUB_DOWNLOADS_KEY).filter((t) => t && !keys.has(getTrackCanonicalId(t)));
  try { localStorage.setItem(HUB_DOWNLOADS_KEY, JSON.stringify([...list, ...old].slice(0, 1000))); } catch (e) {}
  refreshLibraryHub();
}

async function hubDownloaded(pool, cached) {
  const seen = new Set();
  const maybe = [...safeArray(HUB_DOWNLOADS_KEY), ...pool.map((f) => f.track), ...cached].filter((t) => {
    if (!t || !t.title || t.platform === 'local') return false;
    const name = `${t.artist || ''} - ${t.title}`.toLowerCase(); // how the file is named
    return !seen.has(name) && seen.add(name);
  });
  const there = await downloadedInFolder(maybe);
  return maybe.filter((t, i) => there[i]);
}

async function hubCached(pool) {
  const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/offline-library`);
  const data = await res.json();
  if (!data || !data.success || !Array.isArray(data.tracks)) throw new Error('offline-library failed');
  const known = new Map(pool.map((f) => [String(f.track.id || ''), f.track]));
  return data.tracks
    .filter((c) => known.has(c.id) || (c.title && c.title !== c.cleanId)) // a file nobody knows the title of says nothing
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
    .map((c) => known.get(c.id) || { id: c.id, platform: c.platform, title: c.title, artist: c.artist, thumbnail: c.thumbnail || c.localThumbnail, duration: Number(c.duration) || 0 });
}

// songs the hub lists: favorites, playlists, history and Encore plays (blocked songs out)
function hubSongPool() {
  const keyOf = (t) => (typeof getTrackCanonicalId === 'function' && getTrackCanonicalId(t)) || t.id || `${t.artist || ''}::${t.title || ''}`;
  const byKey = new Map();
  const add = (t) => {
    if (!t || !t.title) return null;
    if (typeof isBlocked === 'function' && isBlocked(t)) return null;
    const k = keyOf(t);
    if (!byKey.has(k)) byKey.set(k, { track: t, playCount: 0, lastPlayedAt: Number(t.playedAt) || 0 });
    return byKey.get(k);
  };
  [state.favorites, ...(state.playlists || []).map((p) => p && p.tracks), state.history].forEach((list) => (Array.isArray(list) ? list : []).forEach(add));
  const plays = (window.EclipseEncore && typeof window.EclipseEncore.playsByTrack === 'function') ? window.EclipseEncore.playsByTrack() : new Map();
  for (const v of plays.values()) {
    const e = v && add(v.track);
    if (!e) continue;
    e.playCount += Number(v.plays) || 0;
    e.lastPlayedAt = Math.max(e.lastPlayedAt, Number(v.lastAt) || 0);
  }
  return [...byKey.values()];
}

async function refreshLibraryHub() {
  if (!document.getElementById('library-auto-hub') || state.currentView !== 'favorites') return;
  const run = ++hubRun;
  const pool = hubSongPool();
  hubLists.top = pool.filter((f) => f.playCount > 0).sort((a, b) => b.playCount - a.playCount || b.lastPlayedAt - a.lastPlayedAt).slice(0, 50).map((f) => f.track);
  paintLibraryHub();
  const cached = await hubCached(pool).catch(() => hubLists.cached || []);
  if (run !== hubRun) return;
  hubLists.cached = cached;
  const downloaded = await hubDownloaded(pool, cached).catch(() => hubLists.downloaded || []);
  if (run !== hubRun) return;
  hubLists.downloaded = downloaded;
  paintLibraryHub();
  if (hubType !== 'favorites' && state.currentView === 'favorites') renderHubList();
}

function paintLibraryHub() {
  const counts = { liked: state.favorites, downloaded: hubLists.downloaded, cached: hubLists.cached, top: hubLists.top };
  for (const [id, list] of Object.entries(counts)) {
    const n = document.getElementById(`auto-count-${id}`);
    if (n) I18N.text(n, list ? list.length === 1 ? Tm('{0} track', list.length) : Tm('{0} tracks', list.length) : Tm('…'));
  }
  updateLibraryWelcome();
}

// the list of a card other than Liked (eclipseRenderFavoritesView hands over to this)
function renderHubList() {
  const list = hubLists[hubType];
  const query = el.favoritesSearchInput ? normalizeSearch(el.favoritesSearchInput.value) : '';
  const shown = (list || []).filter((t) => !query || matchesTrackQuery(t, query));
  const n = (list || []).length;
  if (el.favoritesSubtitle) I18N.text(el.favoritesSubtitle, query ? Tm('{0} of {1} tracks', shown.length, n) : n === 1 ? Tm('{0} track', n) : Tm('{0} tracks', n));
  const box = el.favoritesTracksList;
  if (!box) return;
  renderTracks(box, shown, 'hub');
  if (!shown.length && !query) {
    const hint = box.querySelector('.empty-hint');
    if (hint) I18N.text(hint, list ? Tm(HUB_EMPTY[hubType]) : Tm('Loading…'));
  }
}

function showHubCard(type) {
  if (!HUB_TITLES[type]) return;
  hubType = type;
  if (multiSel.active) exitMultiSelect(false);
  document.querySelectorAll('.auto-hub-card').forEach((c) => c.classList.toggle('active', c.dataset.autoType === type));
  const title = document.querySelector('#view-favorites .view-header h2');
  if (title) I18N.text(title, HUB_TITLES[type]);
  // selecting, sorting and "Download all" work on the favorites
  document.getElementById('view-favorites').classList.toggle('hub-other', type !== 'favorites');
  if (el.favoritesSearchInput) I18N.attr(el.favoritesSearchInput, 'placeholder', type === 'favorites' ? 'Search favorites...' : 'Search these songs...');
  eclipseRenderFavoritesView();
}

function updateLibraryWelcome() {
  const view = document.getElementById('view-favorites');
  if (!view) return;
  const known = hubLists.cached && hubLists.downloaded;
  const empty = known && !state.favorites.length && !hubLists.cached.length && !hubLists.downloaded.length;
  let card = document.getElementById('library-onboarding-hub');
  if (!empty) { if (card) card.remove(); return; }
  if (card) return;
  card = document.createElement('div');
  card.id = 'library-onboarding-hub';
  card.className = 'library-onboarding-card';
  card.innerHTML = `
    <div class="onboarding-badge">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
      <span data-i18n>Welcome to Eclipse</span>
    </div>
    <h3 class="onboarding-title" data-i18n>Your library is waiting</h3>
    <p class="onboarding-desc" data-i18n>Discover hot trending songs, import your existing playlists, or listen to songs on your device.</p>
    <div class="onboarding-actions">
      <button class="onboarding-btn primary" type="button" data-go="nav-discover">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill="currentColor"></polygon></svg>
        <span data-i18n>Explore Trending Songs</span>
      </button>
      <button class="onboarding-btn secondary" type="button" data-go="nav-local">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        <span data-i18n>Scan Local Files</span>
      </button>
    </div>`;
  card.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { const n = document.getElementById(b.dataset.go); if (n) n.click(); }));
  view.insertBefore(card, document.getElementById('favorites-tracks-list'));
}

function wireLibraryHub() {
  const hub = document.getElementById('library-auto-hub');
  if (!hub) return;
  try { localStorage.removeItem('eclipse_cached_tracks'); } catch (e) {} // an older list of titles that could not be played
  const pick = (e) => {
    const card = e.target.closest('.auto-hub-card');
    if (card) showHubCard(card.dataset.autoType);
  };
  hub.addEventListener('click', pick);
  hub.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  paintLibraryHub();
}
