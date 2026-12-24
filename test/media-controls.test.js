'use strict';

// mobile/media-controls.js: the Android "now playing" notification / lock-screen controls.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const path = require('path');

function setup(platform = 'android', { unrestricted = true, island = null } = {}) {
  const calls = [];
  const asked = [];
  let actionListener = null;
  const plugin = {
    update: (data) => { calls.push(data); return Promise.resolve(); },
    addListener: (name, cb) => { if (name === 'action') actionListener = cb; return Promise.resolve({ remove() {} }); },
    backgroundStatus: () => Promise.resolve({ unrestricted }),
    allowBackground: () => { asked.push('allow'); return Promise.resolve(); },
    // like an older native side when null: the call fails
    islandStatus: () => (island ? Promise.resolve(island) : Promise.reject(new Error('not implemented'))),
    allowIsland: (opts) => { asked.push(`island ${JSON.stringify(opts || {})}`); return Promise.resolve(island); },
  };
  const fakeCore = { Capacitor: { getPlatform: () => platform }, registerPlugin: () => plugin };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) { return request === '@capacitor/core' ? fakeCore : origLoad.call(this, request, ...rest); };
  const file = path.join(__dirname, '../mobile/media-controls.js');
  delete require.cache[file];
  const audio = new EventTarget();
  Object.assign(audio, { paused: true, currentTime: 0, duration: NaN, playbackRate: 1 });
  const did = [];
  const state = { currentTrack: null, isPlaying: false };
  global.window = new EventTarget();
  const store = new Map();
  global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  global.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  window.EclipseCore = {
    state, audio, thumb: (t) => t.thumbnail,
    togglePlay: () => { did.push('toggle'); state.isPlaying = !state.isPlaying; },
    next: () => did.push('next'), prev: () => did.push('prev'), seek: (s) => did.push(`seek ${s}`),
  };
  try { require(file)(); } finally { Module._load = origLoad; }
  return { calls, asked, audio, state, did, action: (a) => actionListener(a) };
}

const tick = () => new Promise((r) => setTimeout(r, 120));

test('one update per song change with title, cover, length and play state', async () => {
  const { calls, audio, state } = setup();
  state.currentTrack = { title: 'Song', artist: 'Someone', duration: 200, thumbnail: 'https://i.ytimg.com/vi/a/mqdefault.jpg' };
  state.isPlaying = true;
  window.dispatchEvent(new Event('eclipse:track'));
  Object.assign(audio, { currentTime: 3, duration: 201.5 });
  audio.dispatchEvent(new Event('durationchange'));
  audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], { title: 'Song', artist: 'Someone', album: '', artwork: 'https://i.ytimg.com/vi/a/mqdefault.jpg', duration: 201.5, position: 3, playing: true, loading: false, rate: 1, shuffle: false, repeat: 'off', island: 'auto', ticker: '' });
});

test('the island setting goes along: the phone decides until it is picked, then on or off', async () => {
  const { calls, state } = setup();
  state.currentTrack = { title: 'T' };
  assert.strictEqual(window.EclipseIsland.enabled({ defaultOn: true }), true);
  assert.strictEqual(window.EclipseIsland.enabled({ defaultOn: false }), false);
  window.EclipseIsland.setEnabled(true);
  await tick();
  assert.strictEqual(calls[0].island, 'on');
  assert.strictEqual(window.EclipseIsland.enabled({ defaultOn: false }), true);
  window.EclipseIsland.setEnabled(false);
  await tick();
  assert.strictEqual(calls[1].island, 'off');
  assert.strictEqual(window.EclipseIsland.enabled({ defaultOn: true }), false);
});

test('island status survives a native side without it', async () => {
  setup();
  assert.deepStrictEqual(await window.EclipseIsland.status(), {});
  assert.strictEqual(window.EclipseIsland.enabled({}), false);
});

test('notifications are asked for once, after the battery question, island or not (#25)', async () => {
  const off = { supported: true, vendor: 'vivo', defaultOn: true, notifications: false, promoted: true };
  const vivo = setup('android', { unrestricted: false, island: off });
  vivo.audio.dispatchEvent(new Event('playing'));
  vivo.audio.dispatchEvent(new Event('playing'));
  await tick();
  // never opens Settings by itself
  assert.deepStrictEqual(vivo.asked, ['allow', 'island {"settings":false}']);
  // the playback notification needs them too: also asked with the island off, or before Android 16
  for (const island of [{ ...off, defaultOn: false }, { ...off, vendor: 'xiaomi', supported: false, defaultOn: false }]) {
    const other = setup('android', { island });
    other.audio.dispatchEvent(new Event('playing'));
    await tick();
    assert.deepStrictEqual(other.asked, ['island {"settings":false}']);
  }
  // notifications already allowed, or no answer from the phone: nothing to ask
  for (const island of [{ ...off, notifications: true }, {}]) {
    const other = setup('android', { island });
    other.audio.dispatchEvent(new Event('playing'));
    await tick();
    assert.deepStrictEqual(other.asked, []);
  }
});

test('the gap while the next song downloads is reported as loading, not as a pause', async () => {
  const { calls, audio, state } = setup();
  state.currentTrack = { title: 'One', duration: 100 };
  state.isPlaying = true;
  audio.dispatchEvent(new Event('playing'));
  await tick();
  // the song ends: app.js pauses, then starts loading the next one
  state.isPlaying = false;
  audio.dispatchEvent(new Event('pause'));
  state.currentTrack = { title: 'Two', duration: 100 };
  state.trackLoading = true;
  window.dispatchEvent(new Event('eclipse:loading'));
  await tick();
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[1].title, 'Two');
  assert.strictEqual(calls[1].playing, false);
  assert.strictEqual(calls[1].loading, true);
  state.isPlaying = true;
  state.trackLoading = false;
  audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.deepStrictEqual([calls[2].playing, calls[2].loading], [true, false]);
});

test('a button press is answered with the real state, even when it changed nothing', async () => {
  const { calls, state, action } = setup();
  state.currentTrack = { title: 'T' };
  window.EclipseCore.togglePlay = () => {}; // nothing to resume
  action({ action: 'play' });
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].playing, false);
  assert.strictEqual(calls[0].loading, false);
});

test('asks once to keep running in the background, when the first song starts', async () => {
  const restricted = setup('android', { unrestricted: false });
  restricted.audio.dispatchEvent(new Event('playing'));
  restricted.audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.deepStrictEqual(restricted.asked, ['allow']);
  const fine = setup('android', { unrestricted: true });
  fine.audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.deepStrictEqual(fine.asked, []);
});

test('notification buttons drive the player', () => {
  const { state, did, action } = setup();
  state.isPlaying = true;
  action({ action: 'play' });
  action({ action: 'pause' });
  action({ action: 'pause' });
  action({ action: 'next' });
  action({ action: 'prev' });
  action({ action: 'seek', position: 42 });
  assert.deepStrictEqual(did, ['toggle', 'next', 'prev', 'seek 42']);
});

test('shuffle and repeat: their state goes to the player, and its buttons toggle them', async () => {
  const { calls, state, did, action } = setup();
  state.currentTrack = { title: 'T' };
  Object.assign(window.EclipseCore, {
    toggleShuffle: () => { did.push('shuffle'); state.isShuffle = !state.isShuffle; },
    // like the app's button: off, the playlist, the song
    toggleRepeat: () => { did.push('repeat'); state.repeatMode = { off: 'all', all: 'one', one: 'off' }[state.repeatMode || 'off']; },
  });
  action({ action: 'shuffle' });
  await tick();
  assert.deepStrictEqual([calls[0].shuffle, calls[0].repeat], [true, 'off']);
  action({ action: 'repeat' });
  await tick();
  assert.deepStrictEqual([calls[1].shuffle, calls[1].repeat], [true, 'all']);
  action({ action: 'repeat' });
  await tick();
  assert.strictEqual(calls[2].repeat, 'one');
  // toggled inside the app: the notification follows
  state.isShuffle = false;
  window.dispatchEvent(new Event('eclipse:modes'));
  await tick();
  assert.strictEqual(calls[3].shuffle, false);
  assert.deepStrictEqual(did, ['shuffle', 'repeat', 'repeat']);
});

test('does nothing outside Android', async () => {
  const { calls, state } = setup('ios');
  state.currentTrack = { title: 'T' };
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  assert.strictEqual(calls.length, 0);
});

test('ticker (a): off by default or non-1 keeps ticker empty', async () => {
  const { calls, audio, state } = setup();
  state.currentTrack = { title: 'T', artist: 'A', duration: 100 };
  state.syncedLyrics = [{ time: 2, text: 'line1' }];
  audio.currentTime = 3;
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  assert.strictEqual(calls[0].ticker, '');
  localStorage.setItem('eclipse_status_lyrics', '0');
  audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.strictEqual(calls[1].ticker, '');
});

test('ticker (b): picks last line with time <= currentTime + 0.15', async () => {
  const { calls, audio, state } = setup();
  localStorage.setItem('eclipse_status_lyrics', '1');
  state.currentTrack = { title: 'T', artist: 'A', duration: 100 };
  state.syncedLyrics = [{ time: 5, text: 'L1' }, { time: 10, text: 'L2' }, { time: 15, text: 'L3' }];
  audio.currentTime = 4;
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  assert.strictEqual(calls.at(-1).ticker, '');
  audio.currentTime = 5.1;
  audio.dispatchEvent(new Event('playing'));
  await tick();
  assert.strictEqual(calls.at(-1).ticker, 'L1');
  audio.currentTime = 12;
  audio.dispatchEvent(new Event('seeked'));
  await tick();
  assert.strictEqual(calls.at(-1).ticker, 'L2');
  audio.currentTime = 20;
  audio.dispatchEvent(new Event('seeked'));
  await tick();
  assert.strictEqual(calls.at(-1).ticker, 'L3');
});

test('ticker (c): timeupdate only posts when line changes', async () => {
  const { calls, audio, state } = setup();
  localStorage.setItem('eclipse_status_lyrics', '1');
  state.currentTrack = { title: 'T', artist: 'A', duration: 100 };
  state.syncedLyrics = [{ time: 5, text: 'L1' }, { time: 10, text: 'L2' }];
  audio.currentTime = 6;
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  const n0 = calls.length;
  audio.currentTime = 7;
  audio.dispatchEvent(new Event('timeupdate'));
  audio.currentTime = 8;
  audio.dispatchEvent(new Event('timeupdate'));
  await tick();
  assert.strictEqual(calls.length, n0);
  audio.currentTime = 10.5;
  audio.dispatchEvent(new Event('timeupdate'));
  await tick();
  assert.strictEqual(calls.length, n0 + 1);
  assert.strictEqual(calls.at(-1).ticker, 'L2');
});

test('ticker (d): eclipse:lyrics followed by timeupdate in same line does not duplicate update', async () => {
  const { calls, audio, state } = setup();
  localStorage.setItem('eclipse_status_lyrics', '1');
  state.currentTrack = { title: 'T', artist: 'A', duration: 100 };
  state.syncedLyrics = [{ time: 5, text: 'L1' }];
  audio.currentTime = 6;
  window.dispatchEvent(new Event('eclipse:lyrics'));
  await tick();
  const n0 = calls.length;
  audio.currentTime = 7;
  audio.dispatchEvent(new Event('timeupdate'));
  await tick();
  assert.strictEqual(calls.length, n0);
});

test('ticker (e): track change resets lastTicker so first line of new track is sent', async () => {
  const { calls, audio, state } = setup();
  localStorage.setItem('eclipse_status_lyrics', '1');
  state.currentTrack = { title: 'T1', artist: 'A', duration: 100 };
  state.syncedLyrics = [{ time: 5, text: 'L1' }];
  audio.currentTime = 6;
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  state.currentTrack = { title: 'T2', artist: 'A', duration: 100 };
  window.dispatchEvent(new Event('eclipse:track'));
  await tick();
  assert.strictEqual(calls.at(-1).ticker, 'L1');
  assert.strictEqual(calls.at(-1).title, 'T2');
});

test.after(() => { delete global.window; delete global.localStorage; delete global.document; });
