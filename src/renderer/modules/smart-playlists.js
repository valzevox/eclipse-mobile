// Smart playlists: ordinary entries of state.playlists with `smart` (rules, mobile/smart-playlist-core.js).
// Their songs are worked out again when they are opened or played, so playing, shuffling, downloading, sharing and
// syncing work as for any playlist. Songs can't be added or removed by hand (manualPlaylists()).

let smartEditId = null; // playlist being edited; null: a new one
let smartDraft = null;
let smartPool = null; // the library while the editor is open

const isSmartPlaylist = (pl) => !!(pl && pl.smart);

// the playlists songs can be put into
function manualPlaylists() {
  return (state.playlists || []).filter((p) => !isSmartPlaylist(p));
}

// every song Eclipse knows of (favorites, playlists, history, listening counts) with what the rules look at
function smartSongPool() {
  const facts = new Map();
  const add = (t, at) => {
    if (!t || !t.title) return;
    const key = getTrackCanonicalId(t);
    let f = facts.get(key);
    if (!f) { f = { track: t, title: t.title, artist: t.artist, playCount: 0, lastPlayedAt: 0, addedAt: 0, liked: false }; facts.set(key, f); }
    const added = Number(at) || 0;
    if (added && (!f.addedAt || added < f.addedAt)) f.addedAt = added; // when it first came in
    return f;
  };
  for (const t of state.favorites || []) { const f = add(t, t && t.addedAt); if (f) f.liked = true; }
  for (const p of manualPlaylists()) for (const t of p.tracks || []) add(t, t && t.addedAt);
  for (const h of state.history || []) {
    if (!h) continue;
    const { playedAt, ...t } = h;
    const f = add(t);
    if (f) f.lastPlayedAt = Math.max(f.lastPlayedAt, new Date(playedAt || 0).getTime() || 0);
  }
  const E = window.EclipseEncore;
  if (E && E.playsByTrack) {
    for (const [key, { track, plays, lastAt }] of E.playsByTrack()) {
      const f = facts.get(key) || add(track);
      if (!f) continue;
      f.playCount = plays;
      f.lastPlayedAt = Math.max(f.lastPlayedAt, lastAt);
    }
  }
  return [...facts.values()].filter((f) => !isBlocked(f.track));
}

// works the songs out again; true when they changed (and were saved)
function refreshSmartPlaylist(pl, pool) {
  const S = window.EclipseSmartPlaylists;
  if (!isSmartPlaylist(pl) || !S) return false;
  const songs = S.build(pool || smartSongPool(), pl.smart).songs.map((f) => f.track);
  const key = (list) => (list || []).map(getTrackCanonicalId).join('|');
  if (key(songs) === key(pl.tracks)) return false;
  pl.tracks = songs;
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  return true;
}

function refreshSmartPlaylists() {
  const lists = (state.playlists || []).filter(isSmartPlaylist);
  if (!lists.length) return;
  const pool = smartSongPool();
  if (lists.map((p) => refreshSmartPlaylist(p, pool)).some(Boolean)) renderPlaylistsList();
}

// the parts of the playlist page that differ
function renderSmartPlaylistHeader(pl) {
  const smart = isSmartPlaylist(pl);
  const badge = document.querySelector('#view-playlist-detail .playlist-type-badge');
  if (badge) badge.textContent = T(smart ? 'Smart playlist' : 'Playlist');
  const edit = document.getElementById('btn-edit-smart-playlist');
  if (edit) edit.hidden = !smart;
  const sort = document.getElementById('playlist-sort-label');
  if (sort && smart && getTrackSortMode('playlist') === 'manual') sort.textContent = T('By its rules');
}

function renderSmartEditor() {
  const modal = document.getElementById('smart-playlist-modal');
  const S = window.EclipseSmartPlaylists;
  if (!modal || !S || !smartDraft) return;
  modal.querySelectorAll('[data-smart]').forEach((btn) => {
    const [field, value] = btn.dataset.smart.split('=');
    const on = String(smartDraft[field]) === value;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  const { songs, total } = S.build(smartPool || [], smartDraft);
  const count = document.getElementById('smart-playlist-count');
  if (count) {
    count.textContent = !total ? T('No song fits yet. It fills up by itself later.')
      : total > songs.length ? Tf('{0} songs fit, the first {1} are used', total, songs.length)
        : Tf('Songs that fit: {0}', total);
  }
}

function openSmartPlaylistEditor(playlistId) {
  const modal = document.getElementById('smart-playlist-modal');
  const S = window.EclipseSmartPlaylists;
  if (!modal || !S) return;
  const pl = playlistId ? state.playlists.find((p) => p.id === playlistId) : null;
  smartEditId = isSmartPlaylist(pl) ? pl.id : null;
  smartDraft = S.clean(smartEditId ? pl.smart : S.PRESETS.top.smart);
  smartPool = smartSongPool();
  document.getElementById('smart-playlist-heading').textContent = T(smartEditId ? 'Edit smart playlist' : 'New smart playlist');
  document.getElementById('btn-save-smart-playlist').textContent = T(smartEditId ? 'Save' : 'Create');
  document.getElementById('smart-playlist-presets').hidden = !!smartEditId;
  document.getElementById('smart-playlist-name').value = smartEditId ? pl.name || '' : T(S.PRESETS.top.name);
  document.getElementById('smart-playlist-artist').value = smartDraft.artist;
  renderSmartEditor();
  eclipseOpenModal(modal);
  const body = modal.querySelector('.smart-body');
  if (body) body.scrollTop = 0;
}

function closeSmartPlaylistEditor() {
  smartPool = null;
  eclipseCloseModal(document.getElementById('smart-playlist-modal'));
}

function saveSmartPlaylist() {
  const S = window.EclipseSmartPlaylists;
  const input = document.getElementById('smart-playlist-name');
  const name = input.value.trim();
  if (!name) { input.focus(); eclipseShowToast(Tm('Give the playlist a name'), 'info'); return; }
  const smart = S.clean(smartDraft);
  let pl = smartEditId ? state.playlists.find((p) => p.id === smartEditId) : null;
  if (pl) { pl.name = name; pl.smart = smart; } else {
    pl = createPlaylist(name, [], '', { open: false });
    if (!pl) return;
    pl.smart = smart;
  }
  pl.tracks = S.build(smartPool || smartSongPool(), smart).songs.map((f) => f.track);
  savePlaylists();
  closeSmartPlaylistEditor();
  openPlaylistDetail(pl.id);
}

function wireSmartPlaylists() {
  const modal = document.getElementById('smart-playlist-modal');
  const S = window.EclipseSmartPlaylists;
  const open = document.getElementById('btn-new-smart-playlist');
  if (!modal || !S) { if (open) open.hidden = true; return; }
  if (open) open.addEventListener('click', () => {
    if (el.createPlaylistModal) eclipseCloseModal(el.createPlaylistModal);
    openSmartPlaylistEditor(null);
  });
  const edit = document.getElementById('btn-edit-smart-playlist');
  if (edit) edit.addEventListener('click', () => openSmartPlaylistEditor(state.currentPlaylistId));
  modal.querySelectorAll('[data-smart-preset]').forEach((btn) => btn.addEventListener('click', () => {
    const preset = S.PRESETS[btn.dataset.smartPreset];
    smartDraft = S.clean(preset.smart);
    document.getElementById('smart-playlist-name').value = T(preset.name);
    document.getElementById('smart-playlist-artist').value = '';
    renderSmartEditor();
  }));
  modal.querySelectorAll('[data-smart]').forEach((btn) => btn.addEventListener('click', () => {
    const [field, value] = btn.dataset.smart.split('=');
    smartDraft = S.clean({ ...smartDraft, [field]: field === 'liked' ? value === 'true' : value });
    renderSmartEditor();
  }));
  document.getElementById('smart-playlist-artist').addEventListener('input', (e) => {
    smartDraft = S.clean({ ...smartDraft, artist: e.target.value });
    renderSmartEditor();
  });
  document.getElementById('btn-cancel-smart-playlist').addEventListener('click', closeSmartPlaylistEditor);
  document.getElementById('btn-save-smart-playlist').addEventListener('click', saveSmartPlaylist);
  (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(refreshSmartPlaylists); // counts and covers on the home page
}
