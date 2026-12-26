// The song, queue and second the app was closed with come back; Play with no song starts something listened to a lot
// (src/renderer/modules/last-session.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const src = read('src', 'renderer', 'modules', 'last-session.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const song = (title, artist = 'A') => ({ id: title, title, artist, duration: 200 });

function app({ store = {}, playlists = [], recent = [], favorites = [], history = [], plays = [], full = false, album = async () => {}, blocked = [] } = {}) {
  const calls = { play: [], toast: [], album: [] };
  const audio = { currentTime: 0, src: '', paused: true, l: {}, addEventListener(k, f) { (this.l[k] = this.l[k] || []).push(f); }, fire(k) { (this.l[k] || []).forEach((f) => f()); } };
  const ctx = {
    console, calls, audio, clearTimeout, setTimeout, queueSaveTimer: null,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { if (full && String(v).length > full) throw new Error('QuotaExceededError'); store[k] = String(v); } },
    state: { queue: [], queueIndex: -1, currentTrack: null, playlists, favorites, history },
    el: { nativeAudio: audio, timeCurrent: {}, timeDuration: {} },
    document: { getElementById: () => null }, window: { l: {}, addEventListener(k, f) { this.l[k] = f; }, EclipseEncore: { playsByTrack: () => new Map(plays.map(([t, n], i) => [i, { track: t, plays: n }])) } },
    formatDuration: (s) => String(Math.round(s)), updateNowPlayingUI() {}, onTrackAudioTrackChange() {}, updateQueueBadge() {}, renderQueueView() {}, updatePlayPauseButton() {},
    isBlocked: (t) => blocked.includes(t.title), readRecentCollections: () => recent, noteRecentPlaylist() {}, Tm: (s) => s, eclipseShowToast: (m) => calls.toast.push(m),
    playTrack(t, q, i) { calls.play.push({ t, q, i }); ctx.state.currentTrack = t; },
    playAlbumFrom: async (a, t, i) => { calls.album.push({ a, t, i }); await album(ctx, t[i]); },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx;
}

test('closed while playing: the song, the queue and the last saved second come back', () => {
  const store = {};
  const a = app({ store });
  a.restoreQueueState();
  a.wireLastSession();
  a.state.queue = [song('one'), song('two'), song('three')];
  a.state.queueIndex = 1;
  a.state.currentTrack = a.state.queue[1];
  a.saveQueueState();
  Object.assign(a.audio, { src: 'x', paused: false, currentTime: 93 });
  a.audio.fire('timeupdate'); // then the app is killed: nothing else runs
  const b = app({ store });
  b.restoreQueueState();
  assert.equal(b.state.currentTrack.title, 'two');
  assert.deepEqual(plain(b.state.queue.map((t) => t.title)), ['one', 'two', 'three']);
  assert.equal(b.state.queueIndex, 1);
  assert.equal(b.audio.currentTime, 93);
  assert.equal(b.el.timeCurrent.textContent, '93');
});

test('opened and left without playing: the second is kept, not saved as 0', () => {
  const store = { eclipse_queue_state: JSON.stringify({ queue: [song('one')], queueIndex: 0, currentTrack: song('one'), position: 50 }) };
  for (let i = 0; i < 2; i++) {
    const a = app({ store });
    a.restoreQueueState();
    a.saveQueueState();
    assert.equal(a.audio.currentTime, 50);
  }
});

test('killed again while the restored song is still loading: the second is kept', () => {
  const store = {};
  const a = app({ store });
  a.restoreQueueState();
  a.state.queue = [song('one')];
  a.state.currentTrack = a.state.queue[0];
  a.state.loadToken = 4;
  vm.runInContext('resumePending = { token: 4, at: 61 }', a);
  a.saveQueueState();
  assert.equal(JSON.parse(store.eclipse_queue_position).position, 61);
  a.state.loadToken = 5; // another song was picked meanwhile
  assert.equal(a.playbackPosition(), 0);
});

test('the saved second of another song is not used; an ended song starts over; broken data is ignored', () => {
  const a = app();
  const raw = JSON.stringify({ queue: [song('one')], queueIndex: 0, currentTrack: song('one'), position: 7 });
  assert.equal(a.parseLastSession(raw, JSON.stringify({ song: 'a::two', position: 99 })).position, 7);
  assert.equal(a.parseLastSession('{bad', null), null);
  assert.equal(a.parseLastSession(null, null), null);
  assert.equal(a.parseLastSession(JSON.stringify({ queue: [], currentTrack: song('solo') }), null).queue.length, 1);
  a.showRestoredPosition(song('one'), 198);
  assert.equal(a.audio.currentTime, 0);
});

test('storage full: the songs around the current one are saved', () => {
  const store = {};
  const a = app({ store, full: 12000 });
  a.state._queueRestored = true;
  a.state.queue = Array.from({ length: 500 }, (_, i) => song(`s${i}`));
  a.state.queueIndex = 400;
  a.state.currentTrack = a.state.queue[400];
  a.saveQueueState();
  const last = a.parseLastSession(store.eclipse_queue_state, null);
  assert.equal(last.queue.length, 100);
  assert.equal(last.queue[last.index].title, 's400');
});

test('Play with nothing: a playlist or album that was listened to, by its plays', async () => {
  const heard = { id: 'p1', tracks: [song('Bạc Phận', 'Jack'), song('b')] };
  const never = { id: 'p2', tracks: [song('c')] };
  for (let i = 0; i < 20; i++) {
    const a = app({ playlists: [never, heard], plays: [[song('bac phan', 'jack'), 9]] });
    await a.playSomethingListened();
    assert.deepEqual(plain(a.calls.play[0].q.map((t) => t.title)), ['Bạc Phận', 'b']);
    assert.equal(a.calls.play[0].q[a.calls.play[0].i], a.calls.play[0].t);
  }
  const alb = { type: 'album', album: { id: 'x' }, tracks: [song('d')] };
  const c = app({ playlists: [never], recent: [alb], plays: [[song('d'), 3]], album: async (ctx, t) => { ctx.state.currentTrack = t; } });
  await c.playSomethingListened();
  assert.equal(c.calls.album.length, 1);
  assert.equal(c.calls.play.length, 0);
});

test('Play with nothing: an album that cannot be found hands over; blocked songs stay out; empty app says so', async () => {
  const alb = { type: 'album', album: { id: 'x' }, tracks: [song('d')] };
  const a = app({ playlists: [{ id: 'p', tracks: [song('no'), song('yes')] }], recent: [alb], plays: [[song('d'), 3]], blocked: ['no'] });
  await a.playSomethingListened();
  assert.equal(a.calls.album.length, 1);
  assert.deepEqual(plain(a.calls.play[0].q.map((t) => t.title)), ['yes']);
  const liked = app({ favorites: [song('fav')], history: [song('old')] });
  await liked.playSomethingListened();
  assert.equal(liked.calls.play[0].t.title, 'fav');
  const none = app();
  await none.playSomethingListened();
  assert.equal(none.calls.toast.length, 1);
});

function prepared({ cached = true, network = true } = {}) {
  const store = { eclipse_queue_state: JSON.stringify({ queue: [song('one')], queueIndex: 0, currentTrack: { ...song('one'), id: 'vid' }, position: 64 }) };
  const a = app({ store });
  const asked = [];
  Object.assign(a.audio, { removeAttribute() { this.src = ''; }, load() {}, pause() {} });
  Object.assign(a, { asked, navigator: { onLine: true }, loadSyncedLyrics() {}, audioMatchForStream: async () => ({ id: 'official' }), initAudioContext() {}, smoothNormalizeOnTrack() {}, applyAudioSettings() {},
    playSmooth() { a.state.isPlaying = true; asked.push('play'); }, togglePlayPause() { asked.push('toggle'); }, precacheNetworkAllows: () => network, canPrecacheTrack: () => true, resolveChartTrack: async () => true, precacheTarget: async (t) => t, precacheQuery: () => 'q',
    fetch: async (u) => { asked.push(u.replace(/.*\/api\//, '')); return { json: async () => ({ cached, streamUrl: cached ? 'file' : null }) }; } });
  a.document.body = { classList: { contains: () => false } };
  a.state.loadToken = 0;
  a.restoreQueueState();
  return a;
}

test('the last song, when it is on the phone, is opened at its second before Play is pressed', async () => {
  const a = prepared();
  await a.prepareRestoredSong();
  assert.deepEqual(a.asked, ['check-cache?id=official']);
  assert.equal(a.audio.src, 'file');
  a.audio.currentTime = 0;
  assert.equal(a.playbackPosition(), 64, 'still loading: the second is not lost');
  a.audio.fire('loadedmetadata');
  assert.equal(a.audio.currentTime, 64);
  assert.equal(a.startPreparedSong(), true);
  assert.equal(a.asked.pop(), 'play');
  a.state.loadToken = 1; // another song
  assert.equal(a.startPreparedSong(), false);
});

test('a song not on the phone is fetched ahead on Wi-Fi only; a file that cannot be opened is loaded the usual way', async () => {
  const wifi = prepared({ cached: false });
  await wifi.prepareRestoredSong();
  assert.deepEqual(wifi.asked, ['check-cache?id=official', 'prefetch?q']);
  assert.equal(wifi.audio.src, '');
  const mobile = prepared({ cached: false, network: false });
  await mobile.prepareRestoredSong();
  assert.equal(mobile.asked.length, 1);
  const broken = prepared();
  await broken.prepareRestoredSong();
  broken.startPreparedSong();
  assert.equal(broken.preparedSongFailed(), true);
  assert.equal(broken.asked.pop(), 'toggle');
  assert.equal(broken.audio.src, '');
  assert.equal(broken.audio.currentTime, 64);
});

test('wired: loaded by the page, restored at start-up, asked by the play button', () => {
  assert.match(read('src', 'renderer', 'index.html'), /<script src="modules\/last-session\.js"><\/script>/);
  assert.match(read('src', 'renderer', 'app.js'), /restoreQueueState\(\);\n\s*wireLastSession\(\);/);
  const player = read('src', 'renderer', 'modules', 'player.js');
  assert.match(player, /else playSomethingListened\(\);/);
  assert.match(player, /const resumeAt = playbackPosition\(\);/);
});
