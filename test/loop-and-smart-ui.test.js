const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readAppSource } = require('./helpers/app-source');

const src = readAppSource().replace(/\r\n/g, '\n');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');

// runs the two runtimes with a small fake page
function page() {
  const listeners = {};
  const on = (k, f) => (listeners[k] = listeners[k] || []).push(f);
  const audio = { currentTime: 0, duration: 200, playbackRate: 1, paused: false, on: {}, addEventListener(k, f) { this.on[k] = f; } };
  const store = {};
  global.window = { EclipseCore: { audio }, addEventListener: on, dispatchEvent: (e) => (listeners[e.type] || []).forEach((f) => f(e)) };
  global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  require('../mobile/ab-loop')();
  require('../mobile/repeat-n')();
  const track = (id) => window.dispatchEvent(Object.assign(new Event('eclipse:track'), { detail: { platform: 'youtube', id } }));
  return { audio, track, L: window.EclipseABLoop, N: window.EclipseRepeatN };
}

test('the loop jumps back, stops for another song and survives a new cover of the same one', () => {
  const { audio, track, L } = page();
  track('x');
  L.setA(10); L.setB(20);
  assert.equal(L.active(), true);
  audio.currentTime = 20.1; audio.on.timeupdate();
  assert.equal(audio.currentTime, 10);
  track('x');
  assert.equal(L.active(), true);
  L.addBookmark('youtube:x', 12, 'solo');
  track('y');
  assert.deepEqual(L.state(), { a: null, b: null, enabled: false });
  assert.equal(L.getBookmarks('youtube:x').length, 1);
  L.removeBookmark('youtube:x', 12);
  assert.equal(L.getBookmarks('youtube:x').length, 0);
  delete global.window; delete global.localStorage;
});

test('three times means two repeats, then the queue goes on', () => {
  const { track, N } = page();
  track('x');
  N.set(3);
  assert.deepEqual([N.shouldRepeatOnEnd(), N.shouldRepeatOnEnd(), N.shouldRepeatOnEnd()], [true, true, false]);
  assert.equal(N.remaining(), 0);
  N.set(5); track('y');
  assert.equal(N.remaining(), 0);
  delete global.window; delete global.localStorage;
});

test('every place a song can end asks for the count and the loop', () => {
  const ended = src.slice(src.indexOf("addEventListener('ended'"));
  assert.match(ended.slice(0, 1800), /sleepStopsHere\(\)[\s\S]*loopActive\(\)[\s\S]*takeSongRepeat\(\)/);
  const trim = src.slice(src.indexOf('function enforceTrackTrim'), src.indexOf('function showDownloadPane'));
  assert.match(trim, /loopActive\(\)/);
  assert.match(trim, /!songRepeats\(\) && queueFinished\(\)/);
  assert.match(trim, /if \(takeSongRepeat\(\)\)/);
  assert.match(src, /crossfadeTriggered && !songRepeats\(\) && !loopActive\(\)/);
  assert.match(src, /songRepeats\(\) \|\| loopActive\(\) \|\| queueFinished\(\)/);
});

test('smart playlists are gone from the phone app, and saved ones become ordinary playlists', () => {
  assert.doesNotMatch(src, /isSmartPlaylist|manualPlaylists|wireSmartPlaylists|EclipseSmartPlaylists/);
  assert.doesNotMatch(html, /smart-playlist/);
  for (const f of ['src/renderer/modules/smart-playlists.js', 'mobile/smart-playlist.js', 'mobile/smart-playlist-core.js']) {
    assert.equal(fs.existsSync(path.join(root, f)), false, f);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'mobile/bridge.js'), 'utf8'), /smart-playlist/);
  const body = src.match(/function dropSmartPlaylistRules\(\) \{[\s\S]*?\r?\n\}\r?\n/)[0];
  const saved = {};
  const state = { playlists: [{ id: 'a', name: 'Top', smart: { order: 'plays' }, tracks: [{ id: 1 }] }, { id: 'b', name: 'Mine', tracks: [] }] };
  const run = new Function('state', 'localStorage', `${body}; return dropSmartPlaylistRules();`);
  assert.equal(run(state, { setItem: (k, v) => { saved[k] = v; } }), true);
  assert.deepEqual(state.playlists[0], { id: 'a', name: 'Top', tracks: [{ id: 1 }] });
  assert.equal(JSON.parse(saved.devsize_playlists).length, 2);
  assert.equal(run(state, { setItem: () => { throw new Error('nothing to save'); } }), false);
});

test('every control the loop code looks for is on the page', () => {
  for (const f of ['loop-ui']) {
    const code = fs.readFileSync(path.join(root, `src/renderer/modules/${f}.js`), 'utf8');
    for (const [, id] of code.matchAll(/getElementById\('([^']+)'\)/g)) if (id !== 'loop-band') assert.ok(html.includes(`id="${id}"`), id);
  }
});

test('one button marks the start, then the end, then stops; the choices match the player\'s repeat button', () => {
  const code = fs.readFileSync(path.join(root, 'src/renderer/modules/loop-ui.js'), 'utf8');
  const calls = [];
  const state = { isRepeat: true, currentTrack: { id: 'x' } };
  const { loopStep, loopSeconds, setSongRepeats } = new Function('state', 'window', 'setRepeatMode', 'eclipseShowToast', 'Tm',
    `${code}; return { loopStep, loopSeconds, setSongRepeats };`)(
    state, { EclipseRepeatN: { set: (n) => calls.push(n) } }, (m) => { calls.push(m); state.isRepeat = m === 'one'; }, () => {}, (s) => s);
  assert.deepEqual([loopStep({ a: null, b: null }), loopStep({ a: 5, b: null }), loopStep({ a: 5, b: 9 })], ['start', 'end', 'stop']);
  assert.equal(loopSeconds(119.7), '2:00');
  setSongRepeats('0'); setSongRepeats('forever'); setSongRepeats('3');
  assert.deepEqual(calls, ['off', 0, 'one', 'off', 3]);
});

test('iPhone shows the Repeat tab', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'mobile/mobile.css'), 'utf8'), /is-ios[^\n]*"loop"/);
});
