// Music that goes on without a connection. While there is one, the next songs of the queue are fetched ahead (the very
// next at full quality, the others at ~128 kbps as a reserve). When it is lost, the queue goes on with the songs that
// are on the phone; once none is left, with other songs saved here. Songs that could not play stay in the queue, after
// the one that plays, and get their turn when the connection is back.

const AHEAD_WIFI = 5;
const AHEAD_UNKNOWN = 3; // iPhone does not say whether it is on Wi-Fi
const AHEAD_MOBILE = 2;
const RESERVE_MAX_SEC = 20 * 60; // hour-long mixes are fetched only when they are next
const AHEAD_START_MS = 2000;
const AHEAD_SONG_MS = 60000; // one song may take this long before the next is asked for
const SLOW_LOAD_MS = 6000;
const PROBE_MS = 4000;
const PROBE_URLS = ['https://www.gstatic.com/generate_204', 'https://www.youtube.com/generate_204'];

const offline = { down: false, probe: null, plan: null, planRun: 0, told: false, heard: new Set(), loading: 0 };
let aheadRun = 0;
let aheadDone = '';

const offlineNow = () => offline.down;
const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));

function setOffline(down) {
  if (offline.down === down) return;
  offline.down = down;
  offline.plan = null;
  aheadDone = '';
  if (down) { aheadRun++; planOffline(); return; }
  offline.told = false;
  offline.heard.clear();
  if (state.isPlaying) fetchAhead();
}

// Is there really a connection? A Wi-Fi without internet still counts as "online" for the phone.
function probeConnection() {
  if (offline.probe) return offline.probe;
  const reach = PROBE_URLS.map((u) => fetch(u, { cache: 'no-store' }).then((r) => { if (!(r.status > 0 && r.status < 500)) throw new Error('no answer'); return true; }));
  offline.probe = Promise.race([Promise.any(reach).catch(() => false), waitMs(PROBE_MS).then(() => false)])
    .then((up) => { offline.probe = null; setOffline(!up); return up; });
  return offline.probe;
}

// ---- which songs are on this phone ----

// the official audio remembered for a song, however old: without a connection it can't be looked up again
function knownAudio(track, memory) {
  if (track.exactSound) return null;
  if ((track.platform || state.platform) !== 'youtube' || localStorage.getItem('eclipse_prefer_official_audio') === '0') return null;
  if (track._audio && track._audio.id) return track._audio;
  const hit = memory[track.id];
  return hit && hit.id ? { id: hit.id, url: hit.url, duration: hit.duration } : null;
}

// [{ track, audio }] of the songs that can play now; audio: the official recording whose file is there, else null
async function songsOnPhone(tracks) {
  let memory = {};
  try { memory = JSON.parse(localStorage.getItem('eclipse_audio_match') || '{}') || {}; } catch (e) {}
  const asked = [];
  const wanted = tracks.map((track) => {
    if (track.platform === 'local') return { track, local: true };
    if (track.platform === 'facebook' || track.platform === 'tiktok') return { track };
    const audio = knownAudio(track, memory);
    const ask = (id) => asked.push({ id: String(id || ''), title: track.title || '', artist: track.artist || '' }) - 1;
    return { track, audio, own: ask(track.id), match: audio ? ask(audio.id) : -1 };
  });
  const there = [];
  for (let i = 0; i < asked.length; i += 500) {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/downloaded-status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tracks: asked.slice(i, i + 500) }),
    });
    const data = await res.json();
    if (!data || !data.success) throw new Error('downloaded-status failed');
    there.push(...data.downloaded);
  }
  return wanted.filter((w) => w.local || there[w.own] || there[w.match]).map((w) => ({ track: w.track, audio: !w.local && there[w.match] ? w.audio : null, local: !!w.local }));
}

// the file found is the one to play: no lookup that would only fail
function usePhoneFile(song) {
  if (song.local) return;
  song.track._audio = song.audio;
  if (!song.audio) song.track._audioMissAt = Date.now();
}

// the songs of the queue still to come, in the order they would play
function queueAhead(max = 200) {
  const q = state.queue || [];
  const at = state.queueIndex;
  // played to its end with repeat off: other saved songs come next, not the same queue once more
  if (offline.down && state.repeatMode === 'off' && !state.myWaveActive && queueAtEnd()) return [];
  if (state.isShuffle) {
    const played = shuffleBag.queue === q ? shuffleBag.played : new Set();
    const first = shuffleBag.next.filter((t) => q.includes(t) && t !== q[at]);
    const planned = q.length > 1 ? planShuffleNext() : null;
    const rest = q.filter((t, i) => i !== at && !played.has(t) && t !== planned && !first.includes(t));
    return [...first, ...(planned && !first.includes(planned) ? [planned] : []), ...rest].filter((t) => !isBlocked(t)).slice(0, max);
  }
  const after = q.slice(at + 1).filter((t) => !isBlocked(t));
  // at the end the queue starts over, as playNextSong does
  return (after.length || state.myWaveActive ? after : q.slice(0, Math.max(0, at)).filter((t) => !isBlocked(t))).slice(0, max);
}

async function savedSongs() {
  const pool = hubSongPool();
  const cached = await hubCached(pool).catch(() => []);
  const downloaded = await hubDownloaded(pool, cached).catch(() => []);
  if (!Array.isArray(state.localTracks) || !state.localTracks.length) {
    try { const l = await (await fetch(`http://127.0.0.1:${state.serverPort}/api/library`)).json(); if (Array.isArray(l)) state.localTracks = l; } catch (e) {}
  }
  const seen = new Set();
  return [...downloaded, ...cached, ...(state.localTracks || []).map((t) => ({ ...t, platform: 'local' }))].filter((t) => {
    const key = `${t.title || ''}|${t.artist || ''}`.toLowerCase();
    return t.title && !isBlocked(t) && !seen.has(key) && seen.add(key);
  });
}

// a saved song not heard since the connection went; the same rules as shuffle (liked, often played, not the same artist
// twice in a row)
function pickSaved(songs) {
  const key = getTrackCanonicalId;
  const now = state.currentTrack;
  let pool = songs.filter((t) => !isSameTrack(t, now) && !offline.heard.has(key(t)));
  if (!pool.length) { offline.heard.clear(); pool = songs.filter((t) => !isSameTrack(t, now)); }
  if (!pool.length) return null;
  const recent = [now, ...(state.playHistory || []).slice(-3).reverse()].filter(Boolean).map((t) => splitArtists(t.artist));
  return pool[window.EclipseShuffle.pick(shuffleFacts(pool), { mode: shuffleStyle(), recent })] || null;
}

async function chooseOffline() {
  const ahead = await songsOnPhone(queueAhead());
  if (ahead.length) return { ...ahead[0], saved: false };
  const pick = pickSaved(await savedSongs());
  if (!pick) return null;
  const [song] = await songsOnPhone([pick]);
  return song ? { ...song, saved: true } : null;
}

// chosen while the song plays, so the change to the next one needs no waiting (iOS stops an app that goes quiet in the
// background, and the Crossfade hands over at once)
async function planOffline() {
  const run = ++offline.planRun;
  const token = state.loadToken;
  try {
    const song = await chooseOffline();
    if (run !== offline.planRun || token !== state.loadToken || !offline.down) return;
    if (song) {
      usePhoneFile(song);
      if (song.saved) song.track = queueEntryFor(song.track);
    }
    offline.plan = song ? { token, song } : null;
  } catch (e) {}
}

// the song that follows without a connection, once it is chosen; AutoMix prepares for this one, and the queue does not
// end while there is one
function offlineNextSong() {
  const plan = offline.plan;
  if (!offline.down || !plan || plan.token !== state.loadToken) return null;
  return plan.song.saved || state.queue.includes(plan.song.track) ? plan.song : null;
}

function playOffline(song) {
  const q = state.queue;
  const at = Math.max(-1, state.queueIndex);
  let entry = song.track;
  usePhoneFile(song);
  if (song.saved) {
    entry = queueEntryFor(song.track);
    q.splice(at + 1, 0, entry);
    if (!offline.told) {
      offline.told = true;
      eclipseShowToast(Tm('No connection: playing songs saved on this phone'), 'info');
    }
  } else if (!state.isShuffle) {
    // the songs passed over stay ahead, for when the connection is back
    const from = q.indexOf(entry);
    if (from > at + 1) { q.splice(from, 1); q.splice(at + 1, 0, entry); }
  }
  offline.heard.add(getTrackCanonicalId(entry));
  offline.plan = null;
  if (state.isShuffle) {
    if (shuffleBag.queue !== q) { shuffleBag.queue = q; shuffleBag.played = new Set(); }
    if (q[at]) shuffleBag.played.add(q[at]);
    shuffleBag.next = shuffleBag.next.filter((t) => t !== entry);
  }
  state.queueIndex = q.indexOf(entry);
  recordPlayedIndex(state.queueIndex);
  updateQueueBadge();
  const was = advancing;
  advancing = true;
  try { playTrack(entry); } finally { advancing = was; }
}

// Next without a connection. false: nothing for this module to do, the queue goes on as usual
function playNextOffline() {
  if (!offline.down) return false;
  const next = offlineNextSong();
  if (next) {
    playOffline(next);
    return true;
  }
  const token = state.loadToken;
  setTrackLoading(true);
  chooseOffline().catch(() => null).then((song) => {
    if (token !== state.loadToken) return;
    if (song) { playOffline(song); return; }
    setTrackLoading(false);
    updatePlayPauseButton(false, false);
    eclipseShowToast(Tm('No connection, and no other songs are saved on this phone'), 'info');
  });
  return true;
}

// ---- while there is a connection: the reserve ----

function aheadCount(conn) {
  if (conn && conn.saveData) return AHEAD_MOBILE;
  if (!conn || !conn.type || conn.type === 'unknown') return AHEAD_UNKNOWN;
  return precacheNetworkAllows(conn) ? AHEAD_WIFI : AHEAD_MOBILE;
}

async function isCached(id) {
  const r = await (await fetch(`http://127.0.0.1:${state.serverPort}/api/check-cache?id=${encodeURIComponent(id)}`)).json();
  return !!(r && r.cached);
}

// One song after another, in the order they will play. The next one at full quality: on Wi-Fi a reserve copy
// (~128 kbps) of it is replaced by the better one.
async function fetchAhead() {
  if (!isPhoneApp || offline.down || !state.currentTrack) return;
  const key = `${state.loadToken}:${(state.queue || []).length}:${state.isShuffle ? 1 : 0}`;
  if (key === aheadDone) return;
  aheadDone = key;
  const run = ++aheadRun;
  const going = () => run === aheadRun && !offline.down;
  await waitMs(AHEAD_START_MS);
  if (!going()) return;
  const conn = navigator.connection || null;
  const count = document.body.classList.contains('perf') ? AHEAD_MOBILE : aheadCount(conn);
  const songs = queueAhead(count);
  for (let i = 0; i < songs.length; i++) {
    const t = songs[i];
    if (!canPrecacheTrack(t) || (i > 0 && Number(t.duration) > RESERVE_MAX_SEC)) continue;
    try {
      if (!await resolveChartTrack(t) || !going()) continue;
      const target = await precacheTarget(t);
      if (!going()) return;
      const query = precacheQuery(target);
      const better = i === 0 && !!conn && conn.type === 'wifi' && !conn.saveData;
      if (i > 0 || !await isCached(target.id)) await fetch(`http://127.0.0.1:${state.serverPort}/api/prefetch?${i === 0 ? query.replace('&quality=128', '') : query}`);
      else if (better) await fetch(`http://127.0.0.1:${state.serverPort}/api/prefetch?${query.replace('&quality=128', '')}&better=1`);
      const until = Date.now() + AHEAD_SONG_MS;
      while (going() && Date.now() < until && !await isCached(target.id)) await waitMs(1500);
    } catch (e) {}
    if (!going()) return;
  }
}

function wireOffline() {
  if (!el.nativeAudio || !isPhoneApp) return;
  offline.down = navigator.onLine === false;
  // what the phone says is acted on at once and checked: it can be wrong either way
  window.addEventListener('offline', () => { setOffline(true); probeConnection(); });
  window.addEventListener('online', () => probeConnection());
  window.addEventListener('eclipse:queue', () => { if (offline.down) planOffline(); else if (state.isPlaying) fetchAhead(); });
  el.nativeAudio.addEventListener('playing', () => {
    if (offline.down) { if (!offlineNextSong()) planOffline(); probeConnection(); } else fetchAhead(); // a seek keeps the choice
  });
  // a song that takes long to load: is the connection dead? Then the queue goes on with what is here
  window.addEventListener('eclipse:loading', () => {
    clearTimeout(offline.loading);
    if (!state.trackLoading || offline.down) return;
    const token = state.loadToken;
    offline.loading = setTimeout(async () => {
      if (token !== state.loadToken || !state.trackLoading || await probeConnection()) return;
      if (token === state.loadToken && state.trackLoading && token === skipOnFailToken) playNextOffline();
    }, SLOW_LOAD_MS);
  });
}
