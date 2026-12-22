// modules/accounts.js
// Accounts page: sign in to each music service, pick its albums / playlists / liked songs and add them to the
// Library (each service is fetched on its own; picked lists become ordinary playlists marked with their
// source and remote id, so fetching again replaces them instead of adding a copy). Nothing is sent back.
// Also the "Jump back in" rows at the top of Home: recent albums/playlists and recent songs, one tap to play.
// Loaded as a classic script before app.js; shares the page's global scope with it.

const RECENT_COLLECTIONS_KEY = 'eclipse_recent_collections';
const RECENT_COLLECTIONS_MAX = 8;

// ---------- recent collections (pure parts first, tested in test/recent-collections.test.js) ----------

function recentCollectionKey(entry) {
  if (!entry) return '';
  if (entry.type === 'playlist') return `pl:${entry.id}`;
  if (entry.type === 'album') return `al:${entry.album && entry.album.id}`;
  return '';
}

// newest first, no doubles, at most max
function pushRecentCollection(list, entry, max = RECENT_COLLECTIONS_MAX) {
  const key = recentCollectionKey(entry);
  if (!key) return Array.isArray(list) ? list.slice(0, max) : [];
  const rest = (Array.isArray(list) ? list : []).filter((e) => recentCollectionKey(e) !== key);
  return [{ ...entry, at: Date.now() }, ...rest].slice(0, max);
}

function readRecentCollections() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_COLLECTIONS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

function noteRecentPlaylist(id) {
  if (!id) return;
  try { localStorage.setItem(RECENT_COLLECTIONS_KEY, JSON.stringify(pushRecentCollection(readRecentCollections(), { type: 'playlist', id }))); } catch (_) {}
}

// an album is kept with its song list (capped), so Play on Home starts it without opening the page
function noteRecentAlbum(album, tracks) {
  if (!album || !album.id || album.type === 'Daily Mix' || !Array.isArray(tracks) || !tracks.length) return;
  const slim = { id: album.id, title: album.title || '', artist: album.artist || '', cover: album.cover || '', type: album.type || 'Album', browseId: album.browseId, source: album.source, url: album.url };
  const keep = tracks.slice(0, 80).map((t) => ({ title: t.title, artist: t.artist, durationMs: t.durationMs, no: t.no, disc: t.disc, isExplicit: t.isExplicit, videoId: t.videoId, id: t.id }));
  try { localStorage.setItem(RECENT_COLLECTIONS_KEY, JSON.stringify(pushRecentCollection(readRecentCollections(), { type: 'album', album: slim, tracks: keep }))); } catch (_) {}
}

// what the Home row shows: entries whose playlist still exists, with what to draw
function resolveRecentCollections(list, playlists) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (e.type === 'playlist') {
      const pl = (playlists || []).find((p) => p.id === e.id);
      if (pl && (pl.tracks || []).length) out.push({ entry: e, pl, name: pl.name || 'Untitled', sub: `${pl.tracks.length} songs` });
    } else if (e.type === 'album' && e.album && Array.isArray(e.tracks) && e.tracks.length) {
      out.push({ entry: e, name: e.album.title || 'Album', sub: e.album.artist || e.album.type || 'Album', cover: e.album.cover || '' });
    }
  }
  return out;
}

function uniqueRecentSongs(history, max = 10) {
  const seen = new Set();
  const out = [];
  for (const t of history || []) {
    const k = t && (t.id || `${t.artist}::${t.title}`);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}


// A mouse (MuMu window, desktop shell) cannot drag a sideways row the way a finger can. One listener for the
// whole page: a mouse drag over any row that scrolls sideways (Home rows, chips, carousels) scrolls it.
// Fingers are left alone (the browser scrolls those itself).
function sidewaysScroller(node) {
  for (let n = node; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 4) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return n;
    }
  }
  return null;
}

function enableMouseDragScroll() {
  if (window.__eclipseMouseDrag) return;
  window.__eclipseMouseDrag = true;
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !e.target.closest) return;
    if (e.target.closest('input, textarea, select, [contenteditable], .scrubber, [draggable="true"]')) return;
    const row = sidewaysScroller(e.target);
    if (row) drag = { row, x: e.clientX, left: row.scrollLeft, moved: false, id: e.pointerId };
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) { drag.moved = true; drag.snap = drag.row.style.scrollSnapType; drag.row.style.scrollSnapType = 'none'; }
    drag.row.scrollLeft = drag.left - dx;
    e.preventDefault();
  }, true);
  const stop = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    d.row.style.scrollSnapType = d.snap || '';
    // the release after a drag is not a tap on a card
    const swallow = (ev) => { ev.stopImmediatePropagation(); ev.preventDefault(); };
    document.addEventListener('click', swallow, true);
    setTimeout(() => document.removeEventListener('click', swallow, true), 60);
  };
  document.addEventListener('pointerup', stop, true);
  document.addEventListener('pointercancel', stop, true);
}

// kept for callers: every row is covered by enableMouseDragScroll()
function enableDragScroll() { enableMouseDragScroll(); }

const SOURCE_LABELS = { soundcloud: 'SoundCloud', youtube: 'YouTube', spotify: 'Spotify' };

// the service a playlist came from (added on the Accounts page), or '' for one made here
function playlistSource(pl) {
  if (!pl) return '';
  if (pl.source && SOURCE_LABELS[pl.source]) return pl.source;
  const m = typeof pl.remoteId === 'string' ? pl.remoteId.match(/^(sc|yt|sp):/) : null;
  return m ? { sc: 'soundcloud', yt: 'youtube', sp: 'spotify' }[m[1]] : '';
}

function sourceBadgeHtml(pl) {
  const src = playlistSource(pl);
  return src ? `<span class="pl-source-badge src-${src}">${SOURCE_LABELS[src]}</span>` : '';
}

// ---------- Home: Jump back in ----------

function playRecentCollection(item, shuffle) {
  const e = item.entry;
  if (e.type === 'playlist') {
    const list = (item.pl.tracks || []).slice();
    if (!list.length) return;
    setShuffle(!!shuffle);
    const i = shuffle ? Math.floor(Math.random() * list.length) : 0;
    noteRecentPlaylist(item.pl.id);
    playTrack(list[i], list, i, 'playlist');
  } else {
    setShuffle(!!shuffle);
    const i = shuffle ? Math.floor(Math.random() * e.tracks.length) : 0;
    playAlbumFrom({ ...e.album }, e.tracks, i);
  }
}

function openRecentCollection(item) {
  if (item.entry.type === 'playlist') openPlaylistDetail(item.pl.id);
  else openAlbum({ ...item.entry.album });
}

function renderQuickResume() {
  const box = document.getElementById('section-quick-resume');
  if (!box) return;
  const cols = resolveRecentCollections(readRecentCollections(), state.playlists);
  const songs = uniqueRecentSongs(state.history, 10);
  if (!cols.length && !songs.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const playSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
  const shufSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="16 3 21 3 21 8"></polyline><line x1="4" y1="20" x2="21" y2="3"></line><polyline points="21 16 21 21 16 21"></polyline><line x1="15" y1="15" x2="21" y2="21"></line><line x1="4" y1="4" x2="9" y2="9"></line></svg>';
  box.innerHTML = `<div class="qr-head"><h3 class="section-title"><span data-i18n>Jump back in</span> <span class="eclipse-new-badge">New</span></h3></div>`
    + (cols.length ? '<div class="qr-row qr-cols"></div>' : '')
    + (songs.length ? '<div class="qr-sub" data-i18n>Recently played</div><div class="qr-row qr-songs"></div>' : '');
  const colRow = box.querySelector('.qr-cols');
  cols.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'qr-card';
    card.innerHTML = `<button type="button" class="qr-cover" aria-label="Open"></button><div class="qr-text"><b></b><span></span></div><div class="qr-actions"><button type="button" class="qr-btn qr-play" aria-label="Play">${playSvg}</button><button type="button" class="qr-btn qr-shuffle" aria-label="Shuffle">${shufSvg}</button></div>`;
    card.querySelector('b').textContent = item.name;
    card.querySelector('.qr-text span').textContent = item.sub;
    const cover = card.querySelector('.qr-cover');
    if (item.pl) renderPlaylistCover(cover, item.pl, 132);
    if (item.pl) card.querySelector('.qr-text').insertAdjacentHTML('afterbegin', sourceBadgeHtml(item.pl));
    else if (item.cover) cover.innerHTML = `<img loading="lazy" decoding="async" alt="" src="${escapeHtml(item.cover)}">`;
    cover.addEventListener('click', () => openRecentCollection(item));
    card.querySelector('.qr-text').addEventListener('click', () => openRecentCollection(item));
    card.querySelector('.qr-play').addEventListener('click', () => playRecentCollection(item, false));
    card.querySelector('.qr-shuffle').addEventListener('click', () => playRecentCollection(item, true));
    colRow.appendChild(card);
  });
  box.querySelectorAll('.qr-row').forEach(enableDragScroll);
  const songRow = box.querySelector('.qr-songs');
  songs.forEach((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'qr-song';
    const thumb = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(t) : '') || t.thumbnail || t.cover || '';
    b.innerHTML = `<span class="qr-song-art">${thumb ? `<img loading="lazy" decoding="async" alt="" src="${escapeHtml(thumb)}">` : ''}</span><span class="qr-song-text"><b></b><span></span></span>`;
    b.querySelector('b').textContent = t.title || 'Untitled';
    b.querySelector('.qr-song-text span').textContent = t.artist || '';
    b.addEventListener('click', () => { state.myWaveActive = false; playTrack(t, songs.slice(), i); });
    songRow.appendChild(b);
  });
}

// ---------- Accounts page ----------

const ACCOUNT_SERVICES = [
  { key: 'youtube', id: 'svc-yt', name: 'YouTube', note: 'Playlists, albums and liked songs from your YouTube Music account', color: '#ff3b3b' },
  { key: 'soundcloud', id: 'svc-sc', name: 'SoundCloud', note: 'Your likes, playlists, albums and recent plays', color: '#ff7a1a' },
  { key: 'spotify', id: 'svc-sp', name: 'Spotify', note: 'Your liked songs and playlists', color: '#1ed760' }
];

let accountsOverview = null;
let accountsPicker = null; // { service, items: [{ key, kind, name, sub, cover, tracks?, scId? }], picked: Set }

function accountsApi(path, init) {
  return fetch(`http://127.0.0.1:${state.serverPort}${path}`, init).then((r) => r.json().catch(() => ({ success: false, error: `HTTP ${r.status}` })));
}

function ensureAccountsSheet() {
  let sheet = document.getElementById('accounts-sheet');
  if (sheet) return sheet;
  sheet = document.createElement('div');
  sheet.id = 'accounts-sheet';
  sheet.className = 'accounts-sheet hidden';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = `<div class="accounts-panel">
    <div class="accounts-top"><button type="button" class="accounts-back" aria-label="Back"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="15 18 9 12 15 6"></polyline></svg></button><h2 class="accounts-title" data-i18n>Accounts</h2></div>
    <div class="accounts-body"></div>
    <div class="accounts-foot hidden"><button type="button" class="accounts-selall" data-i18n>Select all</button><button type="button" class="accounts-add btn-pill-primary"></button></div>
  </div>`;
  document.body.appendChild(sheet);
  sheet.querySelector('.accounts-back').addEventListener('click', () => { if (accountsPicker) { accountsPicker = null; renderAccountsHome(); } else closeAccountsPage(); });
  sheet.querySelector('.accounts-selall').addEventListener('click', () => {
    if (!accountsPicker) return;
    const all = accountsPicker.items.length && accountsPicker.picked.size === accountsPicker.items.length;
    accountsPicker.picked = all ? new Set() : new Set(accountsPicker.items.map((x) => x.key));
    renderAccountsPicker();
  });
  sheet.querySelector('.accounts-add').addEventListener('click', addPickedAccountLists);
  return sheet;
}

function openAccountsPage() {
  const sheet = ensureAccountsSheet();
  accountsPicker = null;
  sheet.classList.remove('hidden');
  renderAccountsHome();
  refreshAccountsOverview();
}

function closeAccountsPage() {
  const sheet = document.getElementById('accounts-sheet');
  if (sheet) sheet.classList.add('hidden');
  accountsPicker = null;
}

async function refreshAccountsOverview() {
  const r = await accountsApi('/api/accounts/overview').catch(() => null);
  if (r && r.success) { accountsOverview = r; noteProfilePhoto(r); markAccountsDot(r); }
  if (!accountsPicker) renderAccountsHome();
}

function accountsStatus(key) {
  return (accountsOverview && accountsOverview[key]) || { connected: false };
}

function renderAccountsHome() {
  const sheet = ensureAccountsSheet();
  sheet.querySelector('.accounts-title').textContent = 'Accounts';
  sheet.querySelector('.accounts-foot').classList.add('hidden');
  const body = sheet.querySelector('.accounts-body');
  body.innerHTML = '<p class="accounts-lead" data-i18n>Sign in, then pick what to bring into your Library. Each service is read on its own; nothing is changed on your account.</p>';
  for (const svc of ACCOUNT_SERVICES) {
    const st = accountsStatus(svc.key);
    const card = document.createElement('div');
    card.className = `accounts-card ${st.connected ? 'is-on' : ''}`;
    card.id = svc.id;
    card.style.setProperty('--svc', svc.color);
    card.innerHTML = `<div class="accounts-card-main"><span class="accounts-dot"></span><div class="accounts-card-text"><b></b><span class="accounts-who"></span><span class="accounts-note"></span></div></div><div class="accounts-card-btns"></div>`;
    card.querySelector('b').textContent = svc.name;
    card.querySelector('.accounts-who').textContent = st.connected ? `Connected${st.name ? ` · ${st.name}` : ''}` : 'Not connected';
    card.querySelector('.accounts-note').textContent = svc.note;
    const btns = card.querySelector('.accounts-card-btns');
    const btn = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.addEventListener('click', fn); btns.appendChild(b); return b; };
    const saved = Array.isArray(st.accounts) ? st.accounts : [];
    if (saved.length) card.insertBefore(accountRowsEl(svc.key, saved), btns);
    if (st.connected) {
      btn('Choose lists', 'btn-pill-primary', () => openAccountsPicker(svc.key));
      btn('Add account', 'btn-outline-pill', (ev) => connectAccount(svc.key, ev.currentTarget));
    } else {
      btn(saved.length ? 'Add account' : 'Connect', 'btn-pill-primary', (ev) => connectAccount(svc.key, ev.currentTarget));
    }
    body.appendChild(card);
  }
}

async function connectAccount(key, button) {
  if (button) { button.disabled = true; button.textContent = 'Opening…'; }
  try {
    if (key === 'youtube') {
      const api = typeof googleApi === 'function' ? googleApi() : null;
      if (!api) throw new Error('YouTube sign-in is not available here');
      const r = await api.googleLogin();
      if (!r || !r.loggedIn) throw new Error((r && r.error) || 'Sign-in cancelled');
      await claimYoutubeAccount();
    } else if (key === 'soundcloud') {
      let token = '';
      const nat = window.EclipseNative;
      if (nat && typeof nat.openSoundcloudLogin === 'function') {
        const r = await nat.openSoundcloudLogin();
        if (!r || !r.success) throw new Error((r && r.error) || (r && r.cancelled ? 'Sign-in cancelled' : 'Sign-in failed'));
        token = r.token;
      } else {
        // no native login window (iPhone, desktop shell): the token from soundcloud.com's oauth_token cookie
        token = window.prompt('Paste your SoundCloud oauth_token (from the soundcloud.com cookies)') || '';
        if (!token.trim()) throw new Error('Sign-in cancelled');
      }
      const res = await accountsApi('/api/sc-account/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      if (!res.success) throw new Error(res.error || 'SoundCloud did not accept the sign-in');
      eclipseShowToast(`SoundCloud connected${res.me && res.me.name ? `: ${res.me.name}` : ''}`, 'success');
    } else if (key === 'spotify') {
      const clientId = (localStorage.getItem(SP_CLIENT_KEY) || '').trim();
      const nat = window.EclipseNative;
      if (!clientId) {
        // default: just sign in (web session, like the desktop app); the Client ID way stays as a fallback
        if (!nat || typeof nat.openSpotifyLogin !== 'function') { renderSpotifySetup(); return; }
        const w = await nat.openSpotifyLogin({});
        if (!w || !w.success) throw new Error((w && w.error) || (w && w.cancelled ? 'Sign-in cancelled' : 'Sign-in failed'));
        const res = await accountsApi('/api/sp-account/web-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookie: w.cookie }) });
        if (!res.success) { renderSpotifySetup(`Signing in without a Client ID did not work (${res.error || 'unknown error'}). Use a Client ID instead:`); return; }
        eclipseShowToast(`Spotify connected${res.me && res.me.name ? `: ${res.me.name}` : ''}`, 'success');
        await refreshAccountsOverview();
        if (accountsStatus(key).connected) openAccountsPicker(key);
        return;
      }
      if (!nat || typeof nat.openSpotifyLogin !== 'function') throw new Error('Spotify sign-in needs the Android app');
      const start = await accountsApi(`/api/sp-account/start?clientId=${encodeURIComponent(clientId)}`);
      if (!start.success) { renderSpotifySetup(start.error); return; }
      const r = await nat.openSpotifyLogin({ authUrl: start.authUrl, redirect: start.redirect });
      if (!r || !r.success) throw new Error((r && r.error) || (r && r.cancelled ? 'Sign-in cancelled' : 'Sign-in failed'));
      const res = await accountsApi('/api/sp-account/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: r.url }) });
      if (!res.success) { renderSpotifySetup(res.error); return; }
      eclipseShowToast(`Spotify connected${res.me && res.me.name ? `: ${res.me.name}` : ''}`, 'success');
    }
    await refreshAccountsOverview();
    if (accountsStatus(key).connected) openAccountsPicker(key);
  } catch (e) {
    eclipseShowToast((e && e.message) || 'Sign-in failed', 'error');
    renderAccountsHome();
  }
}

const ACCOUNT_ROUTES = {
  youtube: { switch: '/api/ytm/switch-account', remove: '/api/ytm/remove-account' },
  soundcloud: { switch: '/api/sc-account/switch', remove: '/api/sc-account/remove' },
  spotify: { switch: '/api/sp-account/switch', remove: '/api/sp-account/remove' }
};

// the saved accounts of one service: tap one to make it the active account, x to remove it from this phone
function accountRowsEl(key, saved) {
  const wrap = document.createElement('div');
  wrap.className = 'accounts-list';
  for (const a of saved) {
    const row = document.createElement('div');
    row.className = `accounts-acc ${a.active ? 'is-active' : ''}`;
    row.innerHTML = `<button type="button" class="accounts-acc-main"><span class="accounts-acc-pic">${a.avatar ? `<img onerror="this.remove()" alt="" loading="lazy" decoding="async" src="${escapeHtml(a.avatar)}">` : ''}</span><span class="accounts-acc-name"></span><span class="accounts-acc-state"></span></button><button type="button" class="accounts-acc-x" aria-label="Remove account"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    row.querySelector('.accounts-acc-name').textContent = a.name || 'Account';
    row.querySelector('.accounts-acc-state').textContent = a.expired ? 'Sign in again' : (a.active ? 'In use' : 'Switch');
    if (a.expired) row.querySelector('.accounts-acc-main').addEventListener('click', () => connectAccount(key));
    else if (!a.active) row.querySelector('.accounts-acc-main').addEventListener('click', () => switchAccount(key, a));
    row.querySelector('.accounts-acc-x').addEventListener('click', () => removeAccount(key, a));
    wrap.appendChild(row);
  }
  return wrap;
}

// ---------- Accounts belong to the open profile ----------
// The server sees only the open profile's SoundCloud / Spotify accounts (it is told the profile here, at start and
// after every change). YouTube accounts are kept by ytm-auth for the whole device, so the page says which ones this
// profile may see: its own (`ytAccountId` + `eclipse_profile_yt_accounts`, per profile), or for a profile without
// any, the account in use when no other profile owns it.
const PROFILE_YT_KEY = 'eclipse_profile_yt_accounts';

function profileYtIds() {
  try { return (JSON.parse(localStorage.getItem(PROFILE_YT_KEY) || '[]') || []).map(String); } catch (_) { return []; }
}

function setProfileYtIds(ids) {
  try { localStorage.setItem(PROFILE_YT_KEY, JSON.stringify([...new Set(ids.map(String))].slice(0, 20))); } catch (_) {}
}

// told once per page load; anything that reads accounts at start waits for it (Home's trending row)
let profileReadyPromise = null;
function profileReady() {
  if (!profileReadyPromise) profileReadyPromise = tellServerProfile().catch(() => false);
  return profileReadyPromise;
}

async function tellServerProfile() {
  for (let i = 0; i < 40 && !state.serverPort; i++) await new Promise((r) => setTimeout(r, 500));
  if (!state.serverPort) return false;
  const P = window.EclipseProfiles;
  const me = P && P.current ? P.current() : null;
  const id = (P && P.id) || 'default';
  let yt = profileYtIds();
  if (me && me.ytAccountId) yt.push(String(me.ytAccountId));
  if (!yt.length) {
    const info = await accountsApi('/api/ytm/accounts').catch(() => null);
    const ownedByOther = (accId) => (P && P.list ? P.list() : []).some((p) => p.id !== id && String(p.ytAccountId) === String(accId));
    // the first profile had every account before accounts were kept per profile: it keeps the ones no other
    // profile owns (remembered, so it does not change again)
    if (id === 'default') {
      yt = ((info && info.accounts) || []).map((a) => String(a.id)).filter((x) => x && !ownedByOther(x));
      if (yt.length) setProfileYtIds(yt);
    } else {
      const active = info && (info.active || info.activeAccount);
      if (active && active.id && !ownedByOther(active.id)) yt = [String(active.id)];
    }
  }
  const r = await accountsApi('/api/accounts/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, yt: [...new Set(yt)] }) }).catch(() => null);
  return !!(r && r.success);
}

// the YouTube account just signed in to / switched to becomes this profile's account
async function claimYoutubeAccount(accId) {
  let id = accId;
  if (!id) {
    const info = await accountsApi('/api/ytm/accounts').catch(() => null);
    const active = info && (info.active || info.activeAccount);
    id = active && active.id;
  }
  if (!id) return;
  setProfileYtIds([...profileYtIds(), id]);
  const P = window.EclipseProfiles;
  if (P && P.update && P.id) { try { P.update(P.id, { ytAccountId: String(id) }); window.dispatchEvent(new Event('eclipse:profiles')); } catch (_) {} }
  await tellServerProfile();
}

async function switchAccount(key, acc) {
  const r = await accountsApi(ACCOUNT_ROUTES[key].switch, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: acc.id }) }).catch(() => null);
  if (!r || !r.success) { eclipseShowToast((r && r.error) || 'Could not switch account', 'error'); return; }
  if (key === 'youtube') await claimYoutubeAccount(acc.id);
  eclipseShowToast(`Now using ${acc.name || 'that account'}`, 'success');
  await refreshAccountsOverview();
}

async function removeAccount(key, acc) {
  if (!window.confirm(`Remove ${acc.name || 'this account'} from this phone? Lists you added stay in your Library.`)) return;
  if (key === 'youtube') {
    // other profiles may use the same Google account: it only leaves this profile
    const left = profileYtIds().filter((x) => x !== String(acc.id));
    setProfileYtIds(left);
    const P = window.EclipseProfiles;
    const me = P && P.current ? P.current() : null;
    if (me && String(me.ytAccountId) === String(acc.id)) { try { P.update(P.id, { ytAccountId: left[0] || '' }); window.dispatchEvent(new Event('eclipse:profiles')); } catch (_) {} }
    await tellServerProfile();
    eclipseShowToast('Account removed from this profile', 'info');
    await refreshAccountsOverview();
    return;
  }
  const r = await accountsApi(ACCOUNT_ROUTES[key].remove, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: acc.id }) }).catch(() => null);
  if (!r || !r.success) { eclipseShowToast((r && r.error) || 'Could not remove account', 'error'); return; }
  eclipseShowToast('Account removed. Lists you added stay in your Library', 'info');
  await refreshAccountsOverview();
}

// ---------- Profile picture and the avatar menu ----------
// The profile's picture is the one of the first account signed in to (any service); when Home shows another
// service, that service's picture. Saved per profile (profiles-core keeps localStorage apart per profile).
const FIRST_ACCOUNT_KEY = 'eclipse_first_account';
const PROFILE_PHOTO_KEY = 'eclipse_profile_photo';
const PROFILE_NAME_KEY = 'eclipse_profile_display_name';

// ---------- Home from another service ----------
// With Spotify / SoundCloud picked as Home's source, the big cards at the top play that service's charts and the
// account's liked songs, and a row lists the account's own playlists. YouTube = Home as it always was.
const SOURCE_SLIDES = {
  spotify: [
    { tag: 'Top 50', title: 'Top 50 - Global', sub: 'The most played songs on Spotify worldwide', chart: 'global' },
    { tag: 'Top 50', title: 'Top 50 - Vietnam', sub: 'What Vietnam plays most this week', chart: 'vn' },
    { tag: 'Your library', title: 'Liked songs', sub: 'Everything you liked on Spotify', likes: true }
  ],
  soundcloud: [
    { tag: 'Trending', title: 'Trending Hip Hop', sub: 'Rising on SoundCloud right now', chart: 'hip-hop' },
    { tag: 'Trending', title: 'Trending Pop', sub: 'The pop tracks everyone is playing', chart: 'pop' },
    { tag: 'Your library', title: 'Your likes', sub: 'Everything you liked on SoundCloud', likes: true }
  ]
};
let sourceHomeKey = '';
let sourceLibCache = { key: '', at: 0, lib: null };

async function sourceLibrary(src, ov) {
  const key = `${src}|${ov && ov[src] && ov[src].accountId}`;
  if (sourceLibCache.key === key && Date.now() - sourceLibCache.at < 30 * 60e3) return sourceLibCache.lib;
  const r = await accountsApi(`/api/${src === 'soundcloud' ? 'sc' : 'sp'}-account/library`).catch(() => null);
  const lib = r && r.success ? r : null;
  if (lib) sourceLibCache = { key, at: Date.now(), lib };
  return lib;
}

function playSourceList(tracks, title) {
  const list = (tracks || []).filter((t) => t && t.title);
  if (!list.length) { eclipseShowToast('Nothing to play here yet', 'info'); return; }
  state.myWaveActive = false;
  playTrack(list[0], list, 0);
  eclipseShowToast(`Playing ${title}`, 'success');
}

async function playSourceSlide(src, slide, ov) {
  if (slide.likes) {
    const lib = await sourceLibrary(src, ov);
    return playSourceList(lib && lib.likes, slide.title);
  }
  const r = await accountsApi(`/api/trending?source=${src}&region=${slide.chart}`).catch(() => null);
  if (!r || !r.success) { eclipseShowToast((r && r.error) || 'Could not load this chart', 'error'); return; }
  playSourceList(r.tracks, r.title || slide.title);
}

function renderSourceHome(ov) {
  const carousel = document.getElementById('home-hero-carousel');
  const picked = typeof homeSource === 'function' ? homeSource() : 'youtube';
  const src = picked !== 'youtube' && ov && ov[picked] && ov[picked].connected ? picked : 'youtube';
  const key = `${src}|${src !== 'youtube' ? ov[src].accountId : ''}`;
  if (key === sourceHomeKey && (!carousel || carousel.dataset.source === src)) return;
  sourceHomeKey = key;
  if (carousel) {
    carousel.querySelectorAll('.src-slide').forEach((n) => n.remove());
    carousel.querySelectorAll('.hero-slide-card').forEach((n) => { n.style.display = src !== 'youtube' ? 'none' : ''; });
    carousel.dataset.source = src;
    if (src !== 'youtube') {
      const svc = ACCOUNT_SERVICES.find((x) => x.key === src);
      for (const slide of SOURCE_SLIDES[src]) {
        const card = document.createElement('div');
        card.className = 'hero-slide-card src-slide';
        card.style.setProperty('--svc', svc.color);
        card.innerHTML = `<div class="hero-slide-bg src-slide-bg"></div><div class="hero-slide-scrim"></div><div class="hero-slide-content"><span class="hero-tag"></span><h3 class="hero-title"></h3><span class="hero-subtitle"></span></div>`;
        card.querySelector('.hero-tag').textContent = slide.tag;
        card.querySelector('.hero-title').textContent = slide.title;
        card.querySelector('.hero-subtitle').textContent = slide.sub;
        card.addEventListener('click', () => playSourceSlide(src, slide, ov));
        carousel.appendChild(card);
        // the picture: the chart's first cover (the server keeps the chart an hour)
        if (slide.chart) {
          accountsApi(`/api/trending?source=${src}&region=${slide.chart}`).then((r) => {
            const c = r && r.success && (r.tracks.find((t) => t.coverUrl || t.thumbnail) || {});
            const url = c && (c.coverUrl || c.thumbnail);
            if (url) { const img = document.createElement('img'); img.className = 'hero-slide-bg'; img.alt = ''; img.src = url; card.querySelector('.src-slide-bg').replaceWith(img); }
          }).catch(() => {});
        }
      }
    }
  }
  renderSourceLibraryRow(src, ov);
}

// the account's own playlists, under the trending row
async function renderSourceLibraryRow(src, ov) {
  const trend = document.getElementById('sp-trend-sec');
  if (!trend) return;
  let sec = document.getElementById('src-lib-sec');
  if (src === 'youtube') { if (sec) sec.hidden = true; return; }
  if (!sec) {
    sec = document.createElement('section');
    sec.className = 'sp-section';
    sec.id = 'src-lib-sec';
    sec.innerHTML = '<h2><span></span></h2><div class="sp-row" id="src-lib-row"></div>';
    trend.parentNode.insertBefore(sec, trend.nextSibling);
  }
  const row = sec.querySelector('.sp-row');
  sec.querySelector('h2 span').textContent = `From ${ov[src].name || 'your account'}`;
  const lib = await sourceLibrary(src, ov);
  const lists = ((lib && lib.playlists) || []).map((l) => ({ ...l, kind: 'playlist' })).concat(((lib && lib.albums) || []).map((l) => ({ ...l, kind: 'album' }))).filter((l) => l && l.id);
  if (!lists.length && !(lib && lib.likes && lib.likes.length)) { sec.hidden = true; return; }
  sec.hidden = false;
  row.innerHTML = '';
  if (lib.likes && lib.likes.length) {
    row.appendChild(spCard({ cover: ((t) => t.thumbnail || t.coverUrl || '')(lib.likes.find((t) => t.coverUrl || t.thumbnail) || {}), title: src === 'spotify' ? 'Liked songs' : 'Your likes', sub: `${lib.likes.length} songs`, onClick: () => playSourceList(lib.likes, 'your liked songs') }));
  }
  for (const l of lists.slice(0, 30)) {
    row.appendChild(spCard({
      cover: l.cover || '',
      title: l.name || 'Playlist',
      sub: l.owner || (l.count ? `${l.count} songs` : 'Playlist'),
      onClick: async () => {
        const kind = src === 'spotify' ? `&kind=${l.kind}` : '';
        const r = await accountsApi(`/api/${src === 'soundcloud' ? 'sc' : 'sp'}-account/list?id=${encodeURIComponent(l.id)}${kind}`).catch(() => null);
        if (!r || !r.success) { eclipseShowToast((r && r.error) || 'Could not open this list', 'error'); return; }
        playSourceList(r.list && r.list.tracks, l.name || 'playlist');
      }
    }));
  }
  if (typeof finishRow === 'function') finishRow(row);
}


// a dot on the avatar while this profile has no account connected: that is where accounts are
function markAccountsDot(ov) {
  const btn = document.getElementById('profile-switch');
  if (!btn || !ov) return;
  const none = !ACCOUNT_SERVICES.some((x) => ov[x.key] && ov[x.key].connected);
  btn.classList.toggle('needs-accounts', none);
}

function noteProfilePhoto(ov) {
  if (!ov) return;
  const keys = ACCOUNT_SERVICES.map((x) => x.key).filter((k) => ov[k] && ov[k].connected);
  let first = localStorage.getItem(FIRST_ACCOUNT_KEY);
  if (!first || !keys.includes(first)) { first = keys[0] || ''; if (first) localStorage.setItem(FIRST_ACCOUNT_KEY, first); }
  const src = typeof homeSource === 'function' ? homeSource() : 'youtube';
  // SoundCloud's grey default picture counts as none
  const pic = (k) => { const u = k && ov[k] && ov[k].avatar; return u && !/default_avatar/.test(u) ? u : ''; };
  const pick = (ov[src] && ov[src].connected && pic(src)) || pic(first) || ACCOUNT_SERVICES.map((x) => (ov[x.key] && ov[x.key].connected ? pic(x.key) : '')).find(Boolean) || '';
  // the name beside the avatar: the Home source's account name, else the profile's own name
  const name = (src !== 'youtube' && ov[src] && ov[src].connected && ov[src].name) || '';
  const changed = pick !== (localStorage.getItem(PROFILE_PHOTO_KEY) || '') || name !== (localStorage.getItem(PROFILE_NAME_KEY) || '');
  if (pick) localStorage.setItem(PROFILE_PHOTO_KEY, pick); else localStorage.removeItem(PROFILE_PHOTO_KEY);
  if (name) localStorage.setItem(PROFILE_NAME_KEY, name); else localStorage.removeItem(PROFILE_NAME_KEY);
  if (changed) window.dispatchEvent(new Event('eclipse:profiles'));
  renderSourceHome(ov);
}

// drawn inside the avatar menu (features/profiles.js): Home source, every saved account, sync / pick lists
function accountsMenuSection(close) {
  const box = document.createElement('div');
  box.className = 'acc-menu';
  const T = (x) => (window.EclipseI18n && window.EclipseI18n.T ? window.EclipseI18n.T(x) : x);
  const draw = (ov) => {
    // a chosen source this profile is not connected to shows as YouTube, which is what Home falls back to
    const picked = homeSource();
    const src = picked === 'youtube' || (ov && ov[picked] && ov[picked].connected) ? picked : 'youtube';
    const chips = ACCOUNT_SERVICES.map((svc) => `<button type="button" class="acc-menu-chip${svc.key === src ? ' on' : ''}" data-src="${svc.key}" style="--svc:${svc.color}">${escapeHtml(svc.name)}</button>`).join('');
    const groups = ACCOUNT_SERVICES.map((svc) => {
      const st = (ov && ov[svc.key]) || {};
      const accs = Array.isArray(st.accounts) ? st.accounts : [];
      const rows = accs.map((a) => `<button type="button" class="acc-menu-acc${a.active ? ' on' : ''}" data-svc="${svc.key}" data-id="${escapeHtml(a.id)}"><span class="accounts-acc-pic">${a.avatar ? `<img onerror="this.remove()" alt="" src="${escapeHtml(a.avatar)}">` : ''}</span><span class="acc-menu-name">${escapeHtml(a.name || 'Account')}${a.expired ? ` · ${T('Sign in again')}` : ''}</span>${a.active ? '<span class="acc-menu-dot"></span>' : ''}</button>`).join('');
      const acts = st.connected
        ? `<button type="button" class="acc-menu-act" data-act="lists" data-svc="${svc.key}">${T('Add lists')}</button><button type="button" class="acc-menu-act" data-act="add" data-svc="${svc.key}">${T('Add account')}</button>`
        : `<button type="button" class="acc-menu-act" data-act="add" data-svc="${svc.key}">${T('Connect')}</button>`;
      return `<div class="acc-menu-svc" style="--svc:${svc.color}"><div class="acc-menu-svc-head"><span class="accounts-dot"></span>${escapeHtml(svc.name)}</div>${rows}<div class="acc-menu-acts">${acts}</div></div>`;
    }).join('');
    box.innerHTML = `<div class="profile-menu-head">${T('Home from')}</div><div class="acc-menu-chips">${chips}</div><div class="profile-menu-head">${T('Accounts')}</div>${groups}<button type="button" class="acc-menu-sync">${T('Sync lists now')}</button>`;
  };
  draw(accountsOverview);
  accountsApi('/api/accounts/overview').then((r) => { if (r && r.success) { accountsOverview = r; noteProfilePhoto(r); if (box.isConnected) draw(r); } }).catch(() => {});
  box.addEventListener('click', async (e) => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.src) {
      const ov = accountsOverview || {};
      if (b.dataset.src !== 'youtube' && !(ov[b.dataset.src] && ov[b.dataset.src].connected)) {
        eclipseShowToast(`${T('Connect this account first')}`, 'info');
        close(); openAccountsPage(); connectAccount(b.dataset.src);
        return;
      }
      setHomeSource(b.dataset.src);
      noteProfilePhoto(ov);
      draw(ov);
      return;
    }
    if (b.classList.contains('acc-menu-acc')) {
      const acc = ((accountsOverview && accountsOverview[b.dataset.svc] && accountsOverview[b.dataset.svc].accounts) || []).find((x) => x.id === b.dataset.id);
      if (acc && acc.expired) { close(); openAccountsPage(); connectAccount(b.dataset.svc); return; }
      if (b.classList.contains('on')) return;
      close();
      await switchAccount(b.dataset.svc, { id: b.dataset.id, name: b.querySelector('.acc-menu-name').textContent });
      noteProfilePhoto(accountsOverview);
      if (homeSource() === b.dataset.svc) setHomeSource(b.dataset.svc);
      return;
    }
    if (b.classList.contains('acc-menu-sync')) {
      close();
      const r = await syncAccountLists({ force: true }).catch(() => null);
      if (r && !r.changed && !(r.expired || []).length) eclipseShowToast(T('Your lists are up to date'), 'info');
      return;
    }
    close();
    openAccountsPage();
    if (b.dataset.act === 'lists') openAccountsPicker(b.dataset.svc);
    else connectAccount(b.dataset.svc);
  });
  return box;
}
if (typeof window !== 'undefined') window.EclipseAccountsMenu = accountsMenuSection;

// ---------- Keeping added lists up to date ----------
// Lists added from an account are read again from that same account when the app opens (and when it comes back
// after a while): at most every 3 h, not on mobile data with Data Saver, one service request at a time. A list that
// comes back empty or fails keeps its songs. A signed-out account is said once.
const ACCOUNT_SYNC_KEY = 'eclipse_accounts_synced_at';
const ACCOUNT_SYNC_EVERY = 3 * 60 * 60 * 1000;
let accountSyncRunning = false;

// every app start syncs (user request 2026-12-22); coming back from the background only after 3 h
function accountSyncAllowed(force, onOpen) {
  if (accountSyncRunning) return false;
  if (navigator.onLine === false) return false;
  const c = navigator.connection;
  if (!force && c && (c.saveData || c.type === 'cellular')) return false;
  const last = Number(localStorage.getItem(ACCOUNT_SYNC_KEY)) || 0;
  return force || onOpen || Date.now() - last > ACCOUNT_SYNC_EVERY;
}

function syncedTracks(service, kind, lib, key) {
  if (!lib) return null;
  if (kind === 'personal') return /:likes$/.test(key) ? lib.likes : lib.history;
  if (service === 'youtube') {
    if (key === 'yt:likes') return lib.likes;
    const m = key.match(/^yt:(pl|al):(.+)$/);
    const pool = m && m[1] === 'al' ? lib.albums : lib.playlists;
    const hit = m && (pool || []).find((x) => x && String(x.id) === m[2]);
    return hit ? hit.tracks : null;
  }
  return null;
}

async function syncAccountLists(opts) {
  const force = !!(opts && opts.force);
  if (!state.serverPort || !accountSyncAllowed(force, !!(opts && opts.onOpen))) return { changed: 0, skipped: true };
  const lists = (state.playlists || []).filter((p) => p && p.sync && p.sync.service);
  if (!lists.length) return { changed: 0 };
  accountSyncRunning = true;
  localStorage.setItem(ACCOUNT_SYNC_KEY, String(Date.now()));
  let changed = 0;
  const expired = new Set();
  const libs = new Map(); // service|account -> library
  const ov = await accountsApi('/api/accounts/overview').catch(() => null);
  const ytActive = ov && ov.youtube && ov.youtube.accountId;
  try {
    for (const pl of lists) {
      const s = pl.sync;
      if (expired.has(`${s.service}|${s.account}`)) continue;
      const acct = s.account ? `&account=${encodeURIComponent(s.account)}` : '';
      let tracks = null;
      try {
        if (s.service === 'youtube') {
          if (!ytActive || (s.account && s.account !== ytActive)) continue; // only the account in use can be read
          if (!libs.has('youtube')) {
            const api = typeof googleApi === 'function' ? googleApi() : null;
            libs.set('youtube', api ? await api.googleImportLibrary({ doLikes: true, doPlaylists: true }).catch(() => null) : null);
          }
          tracks = syncedTracks('youtube', s.kind, libs.get('youtube'), s.key);
        } else {
          const base = s.service === 'soundcloud' ? '/api/sc-account' : '/api/sp-account';
          let r;
          if (s.kind === 'list') {
            r = await accountsApi(`${base}/list?id=${encodeURIComponent(s.id)}${s.spKind ? `&kind=${s.spKind}` : ''}${acct}`);
            if (r && r.success) tracks = r.list && r.list.tracks;
          } else {
            const k = `${s.service}|${s.account}`;
            if (!libs.has(k)) libs.set(k, await accountsApi(`${base}/library?x=1${acct}`));
            r = libs.get(k);
            if (r && r.success) tracks = syncedTracks(s.service, s.kind, r, s.key);
          }
          if (r && r.expired) { expired.add(`${s.service}|${s.account}`); continue; }
        }
      } catch (_) { continue; }
      if (!Array.isArray(tracks) || !tracks.length) continue;
      const before = (pl.tracks || []).map((t) => t.id).join('|');
      const after = tracks.map((t) => t.id).join('|');
      pl.syncedAt = Date.now();
      if (before === after) continue;
      const old = new Map((pl.tracks || []).map((t) => [t.id, t]));
      pl.tracks = tracks.filter((t) => t && t.title).map((t) => (old.has(t.id) ? { ...t, addedAt: old.get(t.id).addedAt } : stampAddedAt({ ...t })));
      changed++;
    }
  } finally {
    accountSyncRunning = false;
  }
  if (changed) {
    if (typeof savePlaylists === 'function') savePlaylists();
    else localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
    eclipseShowToast(`Updated ${changed} list${changed > 1 ? 's' : ''} from your accounts`, 'success');
    if (typeof renderQuickResume === 'function') renderQuickResume();
  }
  if (expired.size) {
    const names = [...new Set([...expired].map((k) => (ACCOUNT_SERVICES.find((x) => x.key === k.split('|')[0]) || {}).name).filter(Boolean))];
    eclipseShowToast(`${names.join(', ')}: sign in again to keep lists up to date`, 'info');
  }
  return { changed, expired: [...expired] };
}

function scheduleAccountSync() {
  setTimeout(() => { profileReady().then(() => syncAccountLists({ onOpen: true })).catch(() => {}); }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') setTimeout(() => { syncAccountLists().catch(() => {}); }, 4000);
  });
}

// ---------- Spotify setup: the user's own free Client ID (Spotify requires one) ----------
const SP_CLIENT_KEY = 'eclipse_sp_client_id';
const SP_REDIRECT_URI = 'http://127.0.0.1:43019/spotify-callback';

function renderSpotifySetup(error) {
  const sheet = ensureAccountsSheet();
  accountsPicker = null;
  sheet.querySelector('.accounts-title').textContent = 'Spotify';
  sheet.querySelector('.accounts-foot').classList.add('hidden');
  const body = sheet.querySelector('.accounts-body');
  body.innerHTML = `<div class="sp-setup">
    <p class="accounts-lead">Spotify asks each person for a free Client ID. You make it once, in about two minutes:</p>
    <ol class="sp-steps">
      <li>Open <b>developer.spotify.com/dashboard</b> and sign in with your Spotify account.</li>
      <li>Tap <b>Create app</b>. Any name and description. Tick <b>Web API</b>.</li>
      <li>Under <b>Redirect URIs</b> add exactly:<div class="sp-copy-row"><code class="sp-redirect"></code><button type="button" class="btn-outline-pill sp-copy">Copy</button></div></li>
      <li>Save, open the app's <b>Settings</b> and copy the <b>Client ID</b> here.</li>
    </ol>
    <label class="sp-field"><span>Client ID</span><input type="text" class="sp-client" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="32 letters and digits"></label>
    <p class="sp-error" hidden></p>
    <div class="sp-actions"><button type="button" class="btn-outline-pill sp-open">Open the dashboard</button><button type="button" class="btn-pill-primary sp-go">Continue</button></div>
  </div>`;
  body.querySelector('.sp-redirect').textContent = SP_REDIRECT_URI;
  const input = body.querySelector('.sp-client');
  input.value = localStorage.getItem(SP_CLIENT_KEY) || '';
  const err = body.querySelector('.sp-error');
  if (error) { err.textContent = error; err.hidden = false; }
  body.querySelector('.sp-copy').addEventListener('click', async (ev) => {
    try { await navigator.clipboard.writeText(SP_REDIRECT_URI); ev.currentTarget.textContent = 'Copied'; } catch (_) { eclipseShowToast(SP_REDIRECT_URI, 'info'); }
  });
  body.querySelector('.sp-open').addEventListener('click', () => {
    const url = 'https://developer.spotify.com/dashboard';
    if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') window.electronAPI.openExternal(url);
    else window.open(url, '_blank');
  });
  body.querySelector('.sp-go').addEventListener('click', (ev) => {
    const id = input.value.trim().replace(/\s+/g, '');
    if (!/^[a-f0-9]{32}$/i.test(id)) { err.textContent = 'A Client ID is 32 letters and digits (0-9, a-f)'; err.hidden = false; return; }
    localStorage.setItem(SP_CLIENT_KEY, id);
    connectAccount('spotify', ev.currentTarget);
  });
}

// what each service gives the picker
function pickerItemsFromSoundcloud(lib) {
  const items = [];
  if ((lib.likes || []).length) items.push({ key: 'sc:likes', remoteId: 'sc:likes', kind: 'Liked', name: 'Liked songs', sub: `${lib.likes.length} songs`, cover: (lib.likes[0] && lib.likes[0].thumbnail) || '', tracks: lib.likes });
  if ((lib.history || []).length) items.push({ key: 'sc:history', remoteId: 'sc:history', kind: 'Liked', name: 'Recently played', sub: `${lib.history.length} songs`, cover: (lib.history[0] && lib.history[0].thumbnail) || '', tracks: lib.history });
  for (const a of lib.albums || []) items.push({ key: a.remoteId, remoteId: a.remoteId, kind: 'Albums', name: a.name, sub: `${a.owner ? `${a.owner} · ` : ''}${a.count} songs`, cover: a.cover, scId: a.id });
  for (const p of lib.playlists || []) items.push({ key: p.remoteId, remoteId: p.remoteId, kind: 'Playlists', name: p.name, sub: `${p.count} songs`, cover: p.cover, scId: p.id });
  return items;
}

function pickerItemsFromYoutube(lib) {
  const items = [];
  if ((lib.likes || []).length) items.push({ key: 'yt:likes', remoteId: 'yt:likes', kind: 'Liked', name: 'Liked songs', sub: `${lib.likes.length} songs`, cover: (lib.likes[0] && (lib.likes[0].thumbnail || lib.likes[0].cover)) || '', tracks: lib.likes });
  for (const a of lib.albums || []) if (a && (a.tracks || []).length) items.push({ key: `yt:al:${a.id}`, remoteId: `yt:al:${a.id}`, kind: 'Albums', name: a.title || a.name || 'Album', sub: `${a.tracks.length} songs`, cover: a.thumbnail || a.cover || '', tracks: a.tracks });
  for (const p of lib.playlists || []) if (p && (p.tracks || []).length) items.push({ key: `yt:pl:${p.id}`, remoteId: `yt:pl:${p.id}`, kind: 'Playlists', name: p.title || p.name || 'Playlist', sub: `${p.tracks.length} songs`, cover: p.thumbnail || '', tracks: p.tracks });
  return items;
}

function pickerItemsFromSpotify(lib) {
  const items = [];
  if ((lib.likes || []).length) items.push({ key: 'sp:likes', remoteId: 'sp:likes', kind: 'Liked', name: 'Liked songs', sub: `${lib.likes.length} songs`, cover: (lib.likes[0] && lib.likes[0].thumbnail) || '', tracks: lib.likes });
  if ((lib.history || []).length) items.push({ key: 'sp:history', remoteId: 'sp:history', kind: 'Liked', name: 'Recently played', sub: `${lib.history.length} songs`, cover: (lib.history[0] && lib.history[0].thumbnail) || '', tracks: lib.history });
  for (const a of lib.albums || []) items.push({ key: a.remoteId, remoteId: a.remoteId, kind: 'Albums', name: a.name, sub: `${a.owner ? `${a.owner} · ` : ''}${a.count} songs`, cover: a.cover, spId: a.id, spKind: 'album' });
  for (const p of lib.playlists || []) items.push({ key: p.remoteId, remoteId: p.remoteId, kind: 'Playlists', name: p.name, sub: [p.owner, p.count ? `${p.count} songs` : ''].filter(Boolean).join(' · ') || 'Playlist', cover: p.cover, spId: p.id, spKind: 'playlist' });
  return items;
}

async function openAccountsPicker(key) {
  const svc = ACCOUNT_SERVICES.find((s) => s.key === key);
  if (!svc) return;
  accountsPicker = { service: svc, items: null, picked: new Set(), error: '', accountId: accountsStatus(key).accountId || '' };
  renderAccountsPicker();
  try {
    if (key === 'soundcloud') {
      const r = await accountsApi('/api/sc-account/library');
      if (!r.success) { if (r.expired) refreshAccountsOverview(); throw new Error(r.error || 'Could not read your SoundCloud library'); }
      accountsPicker.items = pickerItemsFromSoundcloud(r);
    } else if (key === 'spotify') {
      const r = await accountsApi('/api/sp-account/library');
      if (!r.success) { if (r.expired) refreshAccountsOverview(); throw new Error(r.error || 'Could not read your Spotify library'); }
      accountsPicker.items = pickerItemsFromSpotify(r);
    } else if (key === 'youtube') {
      const api = typeof googleApi === 'function' ? googleApi() : null;
      const r = api ? await api.googleImportLibrary({ doLikes: true, doPlaylists: true }) : { success: false };
      if (!r || !r.success) throw new Error((r && r.error) || 'Could not read your YouTube library');
      accountsPicker.items = pickerItemsFromYoutube(r);
    }
  } catch (e) {
    if (!accountsPicker) return;
    accountsPicker.items = [];
    accountsPicker.error = (e && e.message) || 'Could not read the library';
  }
  if (accountsPicker && accountsPicker.service === svc) renderAccountsPicker();
}

function renderAccountsPicker() {
  const sheet = ensureAccountsSheet();
  const p = accountsPicker;
  if (!p) return;
  sheet.querySelector('.accounts-title').textContent = p.service.name;
  const body = sheet.querySelector('.accounts-body');
  const foot = sheet.querySelector('.accounts-foot');
  if (!p.items) {
    foot.classList.add('hidden');
    body.innerHTML = '<div class="accounts-loading"><span class="accounts-spin"></span><span data-i18n>Reading your library…</span></div>';
    return;
  }
  if (!p.items.length) {
    foot.classList.add('hidden');
    body.innerHTML = `<p class="accounts-empty">${escapeHtml(p.error || 'Nothing found in this account yet')}</p>`;
    return;
  }
  const existing = new Set((state.playlists || []).map((x) => x.remoteId).filter(Boolean));
  const inLib = (it) => existing.has(accountListId(it.remoteId, p.accountId)) || existing.has(it.remoteId);
  body.innerHTML = '';
  for (const kind of ['Liked', 'Albums', 'Playlists']) {
    const group = p.items.filter((x) => x.kind === kind);
    if (!group.length) continue;
    const h = document.createElement('div');
    h.className = 'accounts-group';
    h.textContent = kind === 'Liked' ? 'Songs' : kind;
    body.appendChild(h);
    for (const it of group) {
      const row = document.createElement('label');
      row.className = 'accounts-row';
      row.innerHTML = `<input type="checkbox"><span class="accounts-row-art">${it.cover ? `<img loading="lazy" decoding="async" alt="" src="${escapeHtml(it.cover)}">` : ''}</span><span class="accounts-row-text"><b></b><span></span></span>`;
      row.querySelector('b').textContent = it.name;
      row.querySelector('.accounts-row-text span').textContent = it.sub + (inLib(it) ? ' · in Library' : '');
      const cb = row.querySelector('input');
      cb.checked = p.picked.has(it.key);
      cb.addEventListener('change', () => { if (cb.checked) p.picked.add(it.key); else p.picked.delete(it.key); syncAccountsFoot(); });
      body.appendChild(row);
    }
  }
  foot.classList.remove('hidden');
  syncAccountsFoot();
}

function syncAccountsFoot() {
  const sheet = document.getElementById('accounts-sheet');
  if (!sheet || !accountsPicker || !accountsPicker.items) return;
  const n = accountsPicker.picked.size;
  const add = sheet.querySelector('.accounts-add');
  add.textContent = n ? `Add ${n} to Library` : 'Pick lists to add';
  add.disabled = !n;
  sheet.querySelector('.accounts-selall').textContent = n === accountsPicker.items.length ? 'Select none' : 'Select all';
}

// one list into the Library: replaces the one added from the same remote list before
// liked songs / recent plays belong to one account: their id carries it, so two accounts' liked songs are two lists
function accountListId(remoteId, accountId) {
  return accountId && /:(likes|history)$/.test(remoteId) ? `${remoteId}:${accountId}` : remoteId;
}

// one list into the Library: replaces the one added from the same remote list before (one added before accounts
// were remembered is taken over). `sync` says where to read it again: { service, account, kind, id, spKind, key }
function upsertAccountPlaylist(remoteId, source, name, cover, tracks, sync) {
  const clean = (tracks || []).filter((t) => t && t.title).map((t) => (typeof t.addedAt === 'number' ? t : stampAddedAt({ ...t })));
  if (!clean.length) return null;
  const id = sync ? accountListId(remoteId, sync.account) : remoteId;
  let pl = (state.playlists || []).find((x) => x.remoteId === id) || (id !== remoteId ? (state.playlists || []).find((x) => x.remoteId === remoteId && !x.sync) : null);
  if (pl) {
    pl.tracks = clean;
    pl.remoteId = id;
    pl.name = pl.renamed ? pl.name : name;
    if (cover) pl.cover = cover;
  } else {
    pl = { id: 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, tracks: clean, remoteId: id, source };
    if (cover) pl.cover = cover;
    state.playlists.unshift(pl);
  }
  if (sync) { pl.sync = sync; pl.syncedAt = Date.now(); }
  return pl;
}

async function addPickedAccountLists() {
  const p = accountsPicker;
  if (!p || !p.items || !p.picked.size) return;
  const sheet = document.getElementById('accounts-sheet');
  const add = sheet && sheet.querySelector('.accounts-add');
  if (add) { add.disabled = true; add.textContent = 'Adding…'; }
  const svcName = p.service.name;
  let done = 0;
  let failed = 0;
  let empty = 0;
  let first = null;
  for (const it of p.items.filter((x) => p.picked.has(x.key))) {
    try {
      let tracks = it.tracks;
      let cover = it.cover;
      if (!tracks && it.scId) {
        const r = await accountsApi(`/api/sc-account/list?id=${encodeURIComponent(it.scId)}`);
        if (!r.success) throw new Error(r.error || 'list');
        tracks = r.list.tracks;
        cover = cover || r.list.cover;
      } else if (!tracks && it.spId) {
        const r = await accountsApi(`/api/sp-account/list?kind=${it.spKind}&id=${encodeURIComponent(it.spId)}`);
        if (!r.success) throw new Error(r.error || 'list');
        tracks = r.list.tracks;
        cover = cover || r.list.cover;
      }
      const name = it.name; // the source shows as a badge on the playlist
      const sync = { service: p.service.key, account: p.accountId, key: it.remoteId, kind: it.scId || it.spId ? 'list' : (p.service.key === 'youtube' ? 'yt' : 'personal'), id: it.scId || it.spId || '', spKind: it.spKind || '' };
      const pl = upsertAccountPlaylist(it.remoteId, p.service.key, name, cover, tracks, sync);
      if (pl) { done++; if (!first) first = pl; } else if (Array.isArray(tracks)) empty++; else failed++;
    } catch (_) {
      failed++;
    }
    if (add) add.textContent = `Adding… ${done + failed + empty}/${p.picked.size}`;
  }
  if (typeof savePlaylists === 'function') savePlaylists();
  else localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  const notes = [];
  if (empty) notes.push(`${empty} had no songs (podcast episodes are skipped)`);
  if (failed) notes.push(`${failed} could not be read`);
  eclipseShowToast(notes.length ? `Added ${done}. ${notes.join(', ')}` : `Added ${done} to your Library`, done ? 'success' : 'error');
  renderQuickResume();
  if (first) {
    closeAccountsPage();
    openPlaylistDetail(first.id);
  } else {
    renderAccountsPicker();
  }
}

// entry points: the avatar menu (features/profiles.js) and the Settings row
function wireAccountsEntry() {
  profileReady().then(() => refreshAccountsOverview()).catch(() => {});
  // the old Spotify import (developer key, file export) is gone: its Settings row and "Create playlist" button now
  // sign in to Spotify like SoundCloud (a clone drops the old click handlers; the id stays for callers)
  const oldSp = document.getElementById('btn-open-spotify-import');
  if (oldSp && !oldSp.dataset.accounts) {
    const nb = oldSp.cloneNode(false);
    nb.dataset.accounts = '1';
    nb.textContent = 'Connect';
    nb.setAttribute('data-i18n', '');
    nb.addEventListener('click', () => { openAccountsPage(); connectAccount('spotify', null); });
    oldSp.replaceWith(nb);
  }
  // the source switch beside the search box is gone (user request 2026-12-22): search always asks every
  // source, and that spot opens the Accounts page instead
  const sw = document.querySelector('.platform-switch-container');
  // the source switch beside the search box is gone (user request 2026-12-22): search always asks every
  // source; accounts live in the avatar menu (top right), which has a dot while nothing is connected
  if (sw && !sw.classList.contains('replaced-by-accounts')) {
    if (!state.searchAll && typeof setPlatform === 'function') setPlatform('all');
    sw.classList.add('replaced-by-accounts');
  }
  const resume = document.getElementById('section-quick-resume');
  if (resume) renderQuickResume();
  enableMouseDragScroll();
  if (!window.__eclipseAccountSync) { window.__eclipseAccountSync = true; scheduleAccountSync(); }
  window.EclipseAccounts = { open: openAccountsPage, close: closeAccountsPage, renderQuickResume };
}
