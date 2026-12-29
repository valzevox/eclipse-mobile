// modules/local-songs.js
// My files: finds the songs on the phone by itself (mobile/phone-songs.js), and finds out which song of the music service
// each file is (/api/local-match), for its cover, Canvas and music video. The sound stays the file's own; that song plays
// only when the file is broken or gone.
// Loaded as a classic script before app.js; shares the page's global scope with it.

const LOCAL_MATCH_PAUSE = 4000; // between two searches: many at once and the search refuses the whole network for a while
const LOCAL_MATCH_MOST = 60;    // per start of the app; a song that is played is looked up at any time
let localSongsAllowed = true;   // false: Android has not let Eclipse read the music yet
let localScanAt = 0;
let localScanning = null;
let localFilling = false;
let localMatchesLeft = LOCAL_MATCH_MOST;

const localApi = (path, body) => fetch(`http://127.0.0.1:${state.serverPort}${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined).then((r) => r.json());

// pure: the song as the rest of the app may look it up. null: not known which song it is
function localTwin(t) {
  if (!t || t.platform !== 'local') return t;
  const m = t.match;
  if (!m) return null;
  return { id: m.id, url: `https://www.youtube.com/watch?v=${m.id}`, title: m.title, artist: m.artist, duration: t.duration || m.duration, thumbnail: t.thumbnail || m.thumbnail, platform: 'youtube', localId: t.id };
}

async function scanPhoneSongs({ ask = false, tell = false } = {}) {
  const phone = window.EclipsePhoneSongs;
  if (!phone) return;
  if (!ask && Date.now() - localScanAt < 30000) return;
  if (localScanning) return localScanning;
  localScanAt = Date.now();
  localScanning = (async () => {
    try {
      const r = await phone.scan(ask);
      localSongsAllowed = r.allowed;
      if (!r.allowed) { localScanAt = 0; paintLocalFinder(); return; } // looked at again on the way back from the phone's settings
      const j = await localApi('/api/library-found', { items: r.items });
      if (state.currentView === 'local' || j.added) await renderLocalView(true);
      if (ask || tell) eclipseShowToast(j.added ? Tm('Found {0} songs on this phone', j.added) : Tm('No new songs on this phone'), 'info');
      fillLocalSongs();
    } catch (e) {
      console.warn('phone songs', e);
      if (ask || tell) eclipseShowToast(Tm("Could not read the phone's music"), 'error');
    } finally { localScanning = null; }
  })();
  return localScanning;
}

// the card above the list: asks for the permission (Android), or says where to put songs (iPhone)
function paintLocalFinder() {
  const card = document.getElementById('local-finder');
  document.getElementById('view-local').classList.toggle('local-empty', !(state.localTracks || []).length);
  const phone = window.EclipsePhoneSongs;
  paintLocalRestore();
  if (!card || !phone) return;
  const ios = phone.platform === 'ios';
  card.hidden = ios ? !!(state.localTracks || []).length : localSongsAllowed;
  I18N.text(document.getElementById('local-finder-text'), ios
    ? 'Put songs into the Eclipse folder in the Files app and they show up here'
    : 'Eclipse finds the songs on this phone by itself once it may read music. They stay where they are.');
  document.getElementById('btn-local-finder').hidden = ios;
}

// songs taken out of the list whose files are still on the phone can come back
async function paintLocalRestore() {
  const b = document.getElementById('btn-local-restore');
  if (!b || !window.EclipsePhoneSongs) return;
  const { count = 0 } = await localApi('/api/library-removed').catch(() => ({}));
  b.hidden = !count;
  if (count) I18N.text(b, 'Bring back removed songs ({0})', count);
}

async function restoreLocalSongs() {
  await localApi('/api/library-removed', {});
  await renderLocalView(true);
  fillLocalSongs();
}

// the lyrics are those of the matched song, and that is known only now
function localLyricsAgain(t, always) {
  const now = state.currentTrack;
  if (!now || now.platform !== 'local' || now.id !== t.id || state.isCustomLyrics) return;
  if (always || !(state.syncedLyrics || []).length) loadSyncedLyrics(now.title, now.artist, state.loadToken);
}

function localTrackChanged(id, change) {
  const all = [state.localTracks, state.queue, [state.currentTrack]];
  for (const list of all) for (const t of list || []) if (t && t.platform === 'local' && t.id === id) Object.assign(t, change);
  const now = state.currentTrack;
  if (now && now.platform === 'local' && now.id === id) updateNowPlayingUI(now); // also tells Canvas and the video
}

async function askLocalMatch(t) {
  const j = await localApi(`/api/local-match?id=${encodeURIComponent(t.id)}`);
  if (!j.success) return null;
  const known = (state.localTracks || []).find((x) => x.id === t.id) || t;
  localTrackChanged(t.id, { matchAsked: true, ...(j.match ? { match: j.match, thumbnail: known.thumbnail || j.match.thumbnail } : {}) });
  if (j.match) localLyricsAgain(t);
  return j.match;
}

// covers and matches of the list, one after another, while the list is open
async function fillLocalSongs() {
  if (localFilling) return;
  localFilling = true;
  let changed = 0;
  const open = () => state.currentView === 'local' && !document.hidden;
  try {
    for (const t of [...(state.localTracks || [])]) {
      if (!open()) break;
      if (t.phone && !t.coverAsked) {
        const cover = await window.EclipsePhoneSongs.cover(t.id, t.phone);
        await localApi('/api/library-update', { id: t.id, cover });
        localTrackChanged(t.id, { coverAsked: true, ...(cover ? { thumbnail: cover } : {}) });
        if (cover && ++changed % 12 === 0) renderLocalView(false);
      }
    }
    if (changed) renderLocalView(false);
    const conn = navigator.connection || {};
    for (const t of [...(state.localTracks || [])]) {
      if (!open() || localMatchesLeft <= 0 || !navigator.onLine || conn.saveData || conn.type === 'cellular') break;
      if (t.matchAsked) continue;
      localMatchesLeft--;
      const had = !!t.thumbnail;
      const m = await askLocalMatch(t).catch(() => null);
      if (m && !had && open()) renderLocalView(false);
      await new Promise((r) => setTimeout(r, LOCAL_MATCH_PAUSE));
    }
  } catch (e) { console.warn('local songs', e); } finally { localFilling = false; }
}

// a file that starts playing: which song is it? (Canvas and the video wait for the answer)
function localSongStarted(t) {
  if (!t || t.platform !== 'local' || t.match || t.matchAsked || !navigator.onLine) return;
  askLocalMatch(t).catch(() => {});
}

// the file is broken or gone: the song it was matched with, once. True when there is something to try
let localOnlineToken = -1;
function playLocalOnline(token, track) {
  if (!track || track.platform !== 'local' || token !== state.loadToken || localOnlineToken === token || !navigator.onLine) return false;
  localOnlineToken = token;
  (async () => {
    if (!track.match) await askLocalMatch(track).catch(() => {});
    const twin = localTwin(track);
    if (token !== state.loadToken) return;
    const signal = state.currentAbortController ? state.currentAbortController.signal : undefined;
    try {
      if (!twin) throw new Error('not matched');
      if (await attachStream(twin, twin.url, twin.id, token, signal, false) === false) return;
      applyAudioSettings();
      eclipseShowToast(Tm('The file could not be played, so it plays online'), 'info');
    } catch (e) {
      if (e.name === 'AbortError' || token !== state.loadToken) return;
      updatePlayPauseButton(false, false);
      if (!skipUnplayable(token, track)) eclipseShowToast(Tm('File missing from library'));
    }
  })();
  return true;
}

// ---- choosing the song by hand ----
async function chooseLocalMatch(track) {
  const modal = document.getElementById('local-match-modal');
  const list = document.getElementById('local-match-list');
  const input = document.getElementById('local-match-input');
  if (!modal || !list || !input) return;
  const save = async (match) => {
    eclipseCloseModal(modal);
    await localApi('/api/library-update', { id: track.id, match });
    localTrackChanged(track.id, { match: match || undefined, matchAsked: true });
    localLyricsAgain(track, true);
    if (state.currentView === 'local') renderLocalView(true);
    eclipseShowToast(match ? Tm('Matched with "{0}"', match.title) : Tm('No song is matched with this file'), 'success');
  };
  let asked = 0;
  const search = async () => {
    const mine = ++asked;
    const hint = (text) => { list.innerHTML = '<div class="empty-hint"></div>'; I18N.text(list.firstChild, text); };
    hint('Searching…');
    let found = [];
    try { found = (await localApi(`/api/search?q=${encodeURIComponent(input.value.trim())}&platform=ytmusic&limit=12`)).tracks || []; } catch (e) {}
    if (mine !== asked) return;
    if (!found.length) { hint('No songs found'); return; }
    list.innerHTML = '';
    for (const s of found) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'local-match-row' + (track.match && track.match.id === s.id ? ' chosen' : '');
      b.innerHTML = '<img alt="" loading="lazy"><span class="local-match-names" data-no-i18n><b></b><small></small></span><span class="local-match-time" data-no-i18n></span>';
      const img = b.querySelector('img');
      img.onerror = () => img.removeAttribute('src');
      if (s.thumbnail) img.src = listThumb(s.thumbnail);
      b.querySelector('b').textContent = s.title;
      b.querySelector('small').textContent = s.artist || '';
      b.querySelector('.local-match-time').textContent = s.duration ? formatDuration(s.duration) : '';
      b.addEventListener('click', () => save({ id: s.id, title: s.title, artist: s.artist || '', duration: Number(s.duration) || 0, thumbnail: s.thumbnail || '' }));
      list.appendChild(b);
    }
  };
  input.value = `${track.title}${/^unknown artist$/i.test(track.artist || '') ? '' : ` ${track.artist}`}`.trim();
  document.getElementById('local-match-form').onsubmit = (e) => { e.preventDefault(); input.blur(); search(); };
  document.getElementById('btn-local-match-none').onclick = () => save(null);
  document.getElementById('btn-close-local-match').onclick = () => eclipseCloseModal(modal);
  eclipseOpenModal(modal);
  search();
}

function wireLocalSongs() {
  const find = document.getElementById('btn-local-finder');
  if (find) find.addEventListener('click', () => scanPhoneSongs({ ask: true }));
  if (!window.EclipsePhoneSongs) return;
  document.getElementById('btn-local-restore').addEventListener('click', () => restoreLocalSongs().catch((e) => console.warn('removed songs', e)));
  window.addEventListener('eclipse:track', (e) => localSongStarted(e.detail));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { scanPhoneSongs(); if (state.currentView === 'local') fillLocalSongs(); } });
  setTimeout(() => scanPhoneSongs(), 6000);
}

// the list as it is shown now, for Play all and Shuffle (mobile/mobile-ui.js)
function localSongsShown() {
  const q = el.localSearchInput ? normalizeSearch(el.localSearchInput.value) : '';
  return (state.localTracks || []).filter((t) => !q || matchesTrackQuery(t, q));
}
