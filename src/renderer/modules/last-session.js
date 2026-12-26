// modules/last-session.js
// The song and queue the app was closed with come back on the next start, at the second they stopped (Android may
// end the app at any time, without telling the page). And Play with no song at all starts a random song from a
// playlist or album that is listened to a lot.
// Loaded as a classic script before app.js; shares the page's global scope with it.

const QUEUE_STATE_KEY = 'eclipse_queue_state';
// the position alone, written every few seconds while a song plays: the queue can be hundreds of songs
const QUEUE_POSITION_KEY = 'eclipse_queue_position';
const POSITION_SAVE_MS = 5000;

// ---------- pure parts (test/last-session.test.js) ----------

const foldName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
// title + artist: a chart song gets its real id only once it plays, and an album's songs have none
const songNameKey = (t) => (t && t.title ? `${foldName(t.artist)}::${foldName(t.title)}` : '');

// at most max songs around the one that plays (when the storage is full)
function queueAround(queue, index, max) {
  if (queue.length <= max) return { queue, index };
  const from = Math.max(0, Math.min(index - Math.floor(max / 4), queue.length - max));
  return { queue: queue.slice(from, from + max), index: index - from };
}

// what was saved -> { queue, index, track, position }, or null when there is nothing to bring back
function parseLastSession(rawState, rawPosition) {
  const parse = (raw) => { try { return JSON.parse(raw || 'null'); } catch (e) { return null; } };
  const saved = parse(rawState);
  if (!saved || typeof saved !== 'object') return null;
  let track = saved.currentTrack && typeof saved.currentTrack === 'object' ? saved.currentTrack : null;
  const queue = (Array.isArray(saved.queue) ? saved.queue : []).filter((t) => t && typeof t === 'object');
  if (!queue.length && track) queue.push(track);
  if (!queue.length) return null;
  const index = Number.isInteger(saved.queueIndex) && saved.queueIndex >= 0 && saved.queueIndex < queue.length ? saved.queueIndex : 0;
  track = track || queue[index];
  const late = parse(rawPosition);
  const position = Number(late && late.song === songNameKey(track) ? late.position : saved.position);
  return { queue, index, track, position: position > 0 && Number.isFinite(position) ? position : 0 };
}

// playlists and albums with their songs and how often those were played: [{ kind, id|album, tracks, plays }]
// plays: Map(songNameKey -> count); recent: eclipse_recent_collections, newest first
function listenedCollections(playlists, recent, plays) {
  const recentIds = new Set((recent || []).filter((e) => e && e.type === 'playlist').map((e) => e.id));
  const count = (tracks) => tracks.reduce((n, t) => n + (plays.get(songNameKey(t)) || 0), 0);
  const out = [];
  for (const p of playlists || []) {
    const tracks = ((p && p.tracks) || []).filter((t) => t && t.title);
    if (tracks.length) out.push({ kind: 'playlist', id: p.id, tracks, plays: count(tracks), recent: recentIds.has(p.id) });
  }
  for (const e of recent || []) {
    if (!e || e.type !== 'album' || !e.album) continue;
    const tracks = (e.tracks || []).filter((t) => t && t.title);
    if (tracks.length) out.push({ kind: 'album', album: e.album, tracks, plays: count(tracks), recent: true });
  }
  return out;
}

// one of the five most played, a more played one more often; none ever played: one opened lately, else any
function pickCollection(cols, rand = Math.random) {
  const top = cols.filter((c) => c.plays > 0).sort((a, b) => b.plays - a.plays).slice(0, 5);
  if (top.length) {
    let r = rand() * top.reduce((n, c) => n + c.plays, 0);
    return top.find((c) => (r -= c.plays) < 0) || top[0];
  }
  const recent = cols.filter((c) => c.recent);
  const from = recent.length ? recent : cols;
  return from.length ? from[Math.floor(rand() * from.length)] : null;
}

// ---------- in the app ----------

// Before a restored song is played the element holds its position as the place to start (it has no source yet), so
// this is right then too; it used to be saved as 0 when the app was opened and left without playing
let resumePending = null; // { token, at }: a restored song that is loading and not at its second yet

function playbackPosition() {
  if (resumePending && resumePending.token === state.loadToken) return resumePending.at;
  const t = el.nativeAudio ? el.nativeAudio.currentTime : 0;
  return Number.isFinite(t) ? t : 0;
}

function savePlaybackPosition() {
  if (!state._queueRestored || !state.currentTrack) return;
  try { localStorage.setItem(QUEUE_POSITION_KEY, JSON.stringify({ song: songNameKey(state.currentTrack), position: playbackPosition() })); } catch (e) {}
}

function saveQueueState() {
  if (!state._queueRestored) return;
  const write = (queue, queueIndex) => localStorage.setItem(QUEUE_STATE_KEY, JSON.stringify({ queue, queueIndex, currentTrack: state.currentTrack, position: playbackPosition() }));
  try {
    write(state.queue, state.queueIndex);
  } catch (e) {
    // storage full: the songs around this one rather than the queue of some earlier day
    try { const q = queueAround(state.queue, Math.max(0, state.queueIndex), 100); write(q.queue, q.index); } catch (e2) {}
  }
  savePlaybackPosition();
}

function scheduleQueueSave() {
  clearTimeout(queueSaveTimer);
  queueSaveTimer = setTimeout(saveQueueState, 600);
}

function restoreQueueState() {
  state._queueRestored = true;
  if (state.currentTrack) return;
  const last = parseLastSession(localStorage.getItem(QUEUE_STATE_KEY), localStorage.getItem(QUEUE_POSITION_KEY));
  if (!last) return;
  state.queue = last.queue;
  state.queueIndex = last.index;
  state.queueHistory = [last.index];
  state.currentTrack = last.track;
  updateNowPlayingUI(last.track);
  showRestoredPosition(last.track, last.position);
  onTrackAudioTrackChange();
  updateQueueBadge();
  if (el.queueCount) {
    el.queueCount.classList.remove('restored');
    void el.queueCount.offsetWidth;
    el.queueCount.classList.add('restored');
  }
  renderQueueView();
}

// the element without a source keeps this as its start position: the scrubber draws it and a seek changes it
function showRestoredPosition(track, position) {
  const dur = Number(track.duration) || 0;
  if (dur && position > dur - 5) position = 0; // it had ended: from the start
  try { if (el.nativeAudio) el.nativeAudio.currentTime = position; } catch (e) {}
  if (el.timeCurrent) el.timeCurrent.textContent = formatDuration(position);
  if (el.timeDuration && dur) el.timeDuration.textContent = formatDuration(dur);
  const bar = document.getElementById('playbar');
  if (bar && dur) bar.style.setProperty('--mini-progress', String(Math.min(1, position / dur)));
}

function wireLastSession() {
  const a = el.nativeAudio;
  if (!a) return;
  let savedAt = 0;
  a.addEventListener('timeupdate', () => {
    if (a.paused || Date.now() - savedAt < POSITION_SAVE_MS) return;
    savedAt = Date.now();
    savePlaybackPosition();
  });
  // a pause from the lock screen, a headset or a call; not the unloading between two songs
  a.addEventListener('pause', () => { if (a.src && a.currentTime > 0) savePlaybackPosition(); });
  window.addEventListener('pagehide', saveQueueState);
  a.addEventListener('playing', () => { preparedSong = null; });
  if (state.currentTrack) setTimeout(prepareRestoredSong, PREPARE_AFTER_MS);
}

// Opening a downloaded file and moving to the right second took ~6 s on MuMu after Play was pressed, so both happen
// quietly once the app is open. Only for a song already on the phone; another one is fetched ahead on Wi-Fi.
const PREPARE_AFTER_MS = 1200;
let preparedSong = null; // { track, token }: loaded and paused at its second, not played yet

async function prepareRestoredSong() {
  const a = el.nativeAudio;
  const track = state.currentTrack;
  const token = state.loadToken;
  const untouched = () => token === state.loadToken && track === state.currentTrack && !a.src;
  if (!track || !untouched() || ['local', 'facebook', 'tiktok'].includes(track.platform)) return;
  loadSyncedLyrics(track.title, track.artist, token);
  try {
    const plays = (await audioMatchForStream(track)) || track; // the upload playTrack would play
    const r = await fetch(`http://127.0.0.1:${state.serverPort}/api/check-cache?id=${encodeURIComponent(plays.id || '')}`);
    const file = await r.json();
    if (!untouched()) return;
    if (!plays.id || !file.cached || !file.streamUrl) {
      if (navigator.onLine === false || !precacheNetworkAllows(navigator.connection) || document.body.classList.contains('perf')) return;
      if (!canPrecacheTrack(track) || !await resolveChartTrack(track)) return;
      const target = await precacheTarget(track);
      if (untouched()) fetch(`http://127.0.0.1:${state.serverPort}/api/prefetch?${precacheQuery(target)}`).catch(() => {});
      return;
    }
    const at = playbackPosition();
    preparedSong = { track, token };
    resumePending = { token, at };
    a.addEventListener('loadedmetadata', () => {
      if (token !== state.loadToken) return;
      resumePending = null;
      const to = a.currentTime > 0 ? a.currentTime : at; // moved on the scrubber meanwhile
      if (to > 0 && (!a.duration || to < a.duration - 5)) a.currentTime = to;
    }, { once: true });
    a.preload = 'auto';
    a.src = file.streamUrl;
  } catch (e) {} // Play loads it the usual way
}

function isSongPrepared() {
  return !!preparedSong && preparedSong.token === state.loadToken && preparedSong.track === state.currentTrack && !!el.nativeAudio.src;
}

// Play on a prepared song; false: load it the usual way
function startPreparedSong() {
  if (!isSongPrepared()) return false;
  initAudioContext();
  smoothNormalizeOnTrack();
  applyAudioSettings();
  playSmooth();
  return true;
}

// the prepared file could not be opened: nothing is shown or skipped, Play (or the one already pressed) loads it anew
function preparedSongFailed() {
  if (!isSongPrepared()) return false;
  const a = el.nativeAudio;
  const pressed = state.isPlaying;
  const at = playbackPosition();
  preparedSong = null;
  resumePending = null;
  try { a.pause(); a.removeAttribute('src'); a.load(); a.currentTime = at; } catch (e) {}
  state.isPlaying = false;
  if (pressed) togglePlayPause(); else updatePlayPauseButton(false, false);
  return true;
}

let startingListened = false;

// Play with no song and no queue: a random song of a playlist or album that is played a lot, the rest queued
async function playSomethingListened() {
  if (startingListened) return;
  startingListened = true;
  try {
    const playable = (t) => !isBlocked(t);
    const plays = new Map();
    const encore = window.EclipseEncore && window.EclipseEncore.playsByTrack ? window.EclipseEncore.playsByTrack() : new Map();
    for (const v of encore.values()) {
      const k = songNameKey(v && v.track);
      if (k) plays.set(k, (plays.get(k) || 0) + (Number(v.plays) || 0));
    }
    let cols = listenedCollections(state.playlists, readRecentCollections(), plays).filter((c) => c.tracks.some(playable));
    // an album's songs are looked up first and may not be found (offline): then another one
    for (let tries = 0; cols.length && tries < 3; tries++) {
      const col = pickCollection(cols);
      const songs = col.tracks.filter(playable);
      const i = Math.floor(Math.random() * songs.length);
      if (col.kind === 'playlist') {
        noteRecentPlaylist(col.id);
        playTrack(songs[i], songs, i, 'playlist');
        return;
      }
      updatePlayPauseButton(false, true);
      await playAlbumFrom({ ...col.album }, songs, i);
      if (state.currentTrack) return;
      cols = cols.filter((c) => c !== col);
    }
    // no playlist or album yet: the liked songs, else what was played before
    const songs = [state.favorites, state.history].map((l) => (l || []).filter((t) => t && t.title && playable(t))).find((l) => l.length);
    if (songs) {
      const i = Math.floor(Math.random() * songs.length);
      playTrack(songs[i], songs, i);
      return;
    }
    updatePlayPauseButton(false, false);
    eclipseShowToast(Tm('Nothing to play yet. Search for a song first.'), 'info');
  } finally {
    startingListened = false;
  }
}
