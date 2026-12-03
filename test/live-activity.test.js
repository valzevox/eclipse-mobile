'use strict';

// mobile/live-activity.js: what the page sends to the iPhone lock-screen lyrics (Live Activity) plugin.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const path = require('path');

function setup({ platform = 'ios', stored = {} } = {}) {
  const calls = [];
  let onAction = null;
  const plugin = new Proxy({}, {
    get: (_, method) => (method === 'addListener'
      ? (name, cb) => { if (name === 'action') onAction = cb; return Promise.resolve({ remove() {} }); }
      : (data) => { calls.push([method, data]); return Promise.resolve({ available: true }); }),
  });
  const fakeCore = { Capacitor: { getPlatform: () => platform }, registerPlugin: () => plugin };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) { return request === '@capacitor/core' ? fakeCore : origLoad.call(this, request, ...rest); };
  const file = path.join(__dirname, '../mobile/live-activity.js');
  delete require.cache[file];
  const store = { ...stored };
  const audio = new EventTarget();
  Object.assign(audio, { paused: true, ended: false, currentTime: 0, playbackRate: 1 });
  const state = { currentTrack: null, syncedLyrics: [] };
  global.window = new EventTarget();
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  window.EclipseCore = { state, audio, thumb: (t) => t.thumbnail };
  try { require(file)(); } finally { Module._load = origLoad; }
  return { calls, audio, state, store, action: (a) => onAction && onAction({ action: a }) };
}

test('sends the song, its synced lines and playback to the plugin', () => {
  const { calls, audio, state } = setup();
  state.currentTrack = { platform: 'youtube', id: 'abc', title: 'Song', artist: 'Someone', thumbnail: 'https://i.ytimg.com/vi/abc/mqdefault.jpg' };
  window.dispatchEvent(new Event('eclipse:track'));
  state.syncedLyrics = [{ time: -1, text: 'plain' }, { time: 1.5, text: 'one' }, { time: 4, text: '' }, { time: 6, text: 'two' }];
  window.dispatchEvent(new Event('eclipse:lyrics'));
  Object.assign(audio, { paused: false, currentTime: 12.5 });
  audio.dispatchEvent(new Event('playing'));

  const [track, , lyrics, playback] = calls;
  assert.deepStrictEqual(track, ['setTrack', { id: 'youtube:abc:Song', title: 'Song', artist: 'Someone', artwork: 'https://i.ytimg.com/vi/abc/mqdefault.jpg' }]);
  assert.strictEqual(lyrics[0], 'setLyrics');
  assert.strictEqual(lyrics[1].id, 'youtube:abc:Song');
  assert.deepStrictEqual(JSON.parse(lyrics[1].lines), [{ t: 1.5, x: 'one' }, { t: 6, x: 'two' }]);
  assert.deepStrictEqual(playback, ['setPlayback', { playing: true, position: 12.5, rate: 1, duration: 0, shuffle: false }]);
});

test('the song length and shuffle go along, for the progress bar and the shuffle button', () => {
  const { calls, audio, state } = setup();
  state.currentTrack = { id: 'x', title: 'T', duration: 200 };
  state.isShuffle = true;
  Object.assign(audio, { paused: false, currentTime: 3 });
  audio.dispatchEvent(new Event('playing'));
  assert.deepStrictEqual(calls[0], ['setPlayback', { playing: true, position: 3, rate: 1, duration: 200, shuffle: true }]);
  audio.duration = 201.4; // the real length, once the file is loaded
  audio.dispatchEvent(new Event('durationchange'));
  assert.strictEqual(calls[1][1].duration, 201.4);
  state.isShuffle = false;
  window.dispatchEvent(new Event('eclipse:modes'));
  assert.strictEqual(calls[2][1].shuffle, false);
});

test('the Dynamic Island buttons drive the player', () => {
  const { action } = setup();
  const did = [];
  Object.assign(window.EclipseCore, { togglePlay: () => did.push('toggle'), next: () => did.push('next'), prev: () => did.push('prev'), toggleShuffle: () => did.push('shuffle') });
  ['toggle', 'next', 'prev', 'shuffle', 'bogus'].forEach(action);
  assert.deepStrictEqual(did, ['toggle', 'next', 'prev', 'shuffle']);
});

test('artwork that is not https is left out', () => {
  const { calls, state } = setup();
  state.currentTrack = { id: 'x', title: 'Local', artist: '', thumbnail: 'capacitor://localhost/_capacitor_file_/a.jpg' };
  window.dispatchEvent(new Event('eclipse:track'));
  assert.strictEqual(calls[0][1].artwork, '');
});

test('switched off: nothing is sent, and switching off ends the activity', () => {
  const { calls, state, audio, store } = setup({ stored: { eclipse_live_activity: '0' } });
  state.currentTrack = { id: 'x', title: 'T' };
  window.dispatchEvent(new Event('eclipse:track'));
  audio.dispatchEvent(new Event('pause'));
  assert.strictEqual(calls.length, 0);
  window.EclipseLiveActivity.setEnabled(true);
  assert.strictEqual(store.eclipse_live_activity, '1');
  assert.deepStrictEqual(calls.map((c) => c[0]), ['setTrack', 'setLyrics', 'setPlayback']);
  window.EclipseLiveActivity.setEnabled(false);
  assert.strictEqual(calls[calls.length - 1][0], 'stop');
});

test('does nothing outside iOS', () => {
  const { calls, state } = setup({ platform: 'android' });
  state.currentTrack = { id: 'x', title: 'T' };
  window.dispatchEvent(new Event('eclipse:track'));
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(window.EclipseLiveActivity, undefined);
});

test.after(() => { delete global.window; delete global.localStorage; });

test('DI-8b-2: eclipse:track sends setTrack then setPlayback; waiting/readyState<3 sends playing=false', () => {
  const Module = require('node:module');
  const { join } = require('node:path');
  const calls = [];
  const winListeners = {};
  const audioListeners = {};
  const audio = {
    paused: false, ended: false, readyState: 4, currentTime: 12, duration: 180, playbackRate: 1,
    addEventListener(ev, fn) { (audioListeners[ev] ||= []).push(fn); },
  };
  globalThis.window = {
    EclipseCore: {
      state: { currentTrack: { id: 't1', title: 'Song 1', artist: 'Artist 1', duration: 180 }, syncedLyrics: [], isShuffle: false },
      audio, thumb: () => 'https://example.com/art.jpg',
    },
    addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
  };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const origLoad = Module._load;
  Module._load = function (request) {
    if (request === '@capacitor/core') {
      return {
        Capacitor: { getPlatform: () => 'ios' },
        registerPlugin: () => ({
          setTrack: (d) => { calls.push({ method: 'setTrack', data: d }); return Promise.resolve(); },
          setLyrics: (d) => { calls.push({ method: 'setLyrics', data: d }); return Promise.resolve(); },
          setPlayback: (d) => { calls.push({ method: 'setPlayback', data: d }); return Promise.resolve(); },
          addListener: () => {}, isAvailable: () => Promise.resolve({ available: true }), stop: () => Promise.resolve(),
        }),
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    const modPath = join(__dirname, '..', 'mobile', 'live-activity.js');
    delete require.cache[require.resolve(modPath)];
    require(modPath)();
  } finally { Module._load = origLoad; }

  (winListeners['eclipse:track'] || []).forEach((fn) => fn());
  assert.deepEqual(calls.map((c) => c.method), ['setTrack', 'setPlayback']);

  calls.length = 0;
  audio.paused = false;
  audio.readyState = 2;
  (audioListeners.waiting || []).forEach((fn) => fn());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'setPlayback');
  assert.equal(calls[0].data.playing, false);

  calls.length = 0;
  audio.readyState = 4;
  (audioListeners.playing || []).forEach((fn) => fn());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'setPlayback');
  assert.equal(calls[0].data.playing, true);
});

test('DI-9b: logs Live Activity results and errors to EclipseLog when enabled', async () => {
  const Module = require('node:module');
  const { join } = require('node:path');
  const logs = [];
  let shouldReject = false;
  let enabledVal = null;
  const winListeners = {};
  const audioListeners = {};
  const audio = {
    paused: false, ended: false, readyState: 4, currentTime: 12.34, duration: 180, playbackRate: 1,
    addEventListener(ev, fn) { (audioListeners[ev] ||= []).push(fn); },
  };
  globalThis.window = {
    EclipseCore: {
      state: { currentTrack: { id: 't1', title: 'Song 1', artist: 'Artist 1', duration: 180 }, syncedLyrics: [], isShuffle: false },
      audio, thumb: () => 'https://example.com/art.jpg',
    },
    EclipseLog: { add: (lvl, msg) => logs.push({ lvl, msg }) },
    addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
  };
  globalThis.localStorage = { getItem: (k) => (k === 'eclipse_live_activity' ? enabledVal : null), setItem: () => {} };
  const origLoad = Module._load;
  Module._load = function (request) {
    if (request === '@capacitor/core') {
      return {
        Capacitor: { getPlatform: () => 'ios' },
        registerPlugin: () => ({
          setTrack: () => Promise.resolve({ result: 'updated', bytes: 1234, activityState: 'active', activities: 1, appState: 'background' }),
          setLyrics: () => Promise.resolve({ result: 'updated', bytes: 1234, activityState: 'active', activities: 1, appState: 'background' }),
          setPlayback: () => (shouldReject ? Promise.reject(new Error('boom')) : Promise.resolve({ result: 'updated', bytes: 1234, activityState: 'active', activities: 1, appState: 'background' })),
          addListener: () => {}, isAvailable: () => Promise.resolve({ available: true }), stop: () => Promise.resolve(),
        }),
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    const modPath = join(__dirname, '..', 'mobile', 'live-activity.js');
    delete require.cache[require.resolve(modPath)];
    require(modPath)();
  } finally { Module._load = origLoad; }

  (winListeners['eclipse:track'] || []).forEach((fn) => fn());
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(logs.some((l) => l.msg.includes('LA setTrack') && l.msg.includes('updated') && l.msg.includes('background')), true);
  assert.equal(logs.some((l) => l.msg.includes('LA setPlayback') && l.msg.includes('updated') && l.msg.includes('background')), true);

  logs.length = 0;
  shouldReject = true;
  (audioListeners.playing || []).forEach((fn) => fn());
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(logs.some((l) => l.msg.includes('LA setPlayback ERROR boom')), true);

  logs.length = 0;
  enabledVal = '0';
  shouldReject = false;
  (winListeners['eclipse:track'] || []).forEach((fn) => fn());
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(logs.length, 0);
});
