// Sleep timer rules (audio/sleep-timer.js), how the player uses them, and the single Crossfade setting.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ST = require('../src/renderer/audio/sleep-timer');
const { readAppSource } = require('./helpers/app-source');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const html = read('src', 'renderer', 'index.html');
const src = readAppSource().replace(/\r\n/g, '\n');
// a top-level function of modules/*.js
const fn = (name) => { const m = new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm').exec(src); assert.ok(m, name); return m[0]; };

test('minutes: presets and typed values, nonsense refused', () => {
  const t = ST.create('30', 1000);
  assert.deepEqual([t.mode, t.value, t.endsAt], ['time', '30', 1000 + 30 * 60000]);
  for (const bad of ['0', '-5', '1.5', 'abc', '', null, '721', 'off']) assert.equal(ST.create(bad, 0), null, String(bad));
  assert.equal(ST.due(t, t.endsAt - 1), false);
  assert.equal(ST.due(t, t.endsAt), true);
  assert.equal(ST.extend(t, 5).endsAt, t.endsAt + 5 * 60000);
  assert.equal(ST.countdown({ endsAt: 65000 }, 0), '1:05');
  assert.equal(ST.countdown({ endsAt: 3845000 }, 0), '1:04:05');
});

test('a clock time is today, or tomorrow when it has passed', () => {
  const now = new Date(2026, 11, 15, 23, 0).getTime();
  assert.equal(ST.create('at:23:30', now).endsAt, new Date(2026, 11, 15, 23, 30).getTime());
  assert.equal(ST.create('at:06:15', now).endsAt, new Date(2026, 11, 16, 6, 15).getTime());
  assert.equal(ST.create('at:23:00', now).endsAt, new Date(2026, 11, 16, 23, 0).getTime());
  for (const bad of ['at:24:00', 'at:10:60', 'at:', 'at:x']) assert.equal(ST.create(bad, now), null);
});

test('after N songs: the one playing now is the first', () => {
  let t = ST.create('songs:3');
  const heard = [];
  for (let i = 1; i <= 5; i++) { heard.push(i); if (ST.stopsAfterSong(t, false)) break; t = ST.afterSong(t); }
  assert.deepEqual(heard, [1, 2, 3]);
  for (const bad of ['songs:0', 'songs:100', 'songs:x']) assert.equal(ST.create(bad), null);
});

test('end of track and end of queue', () => {
  assert.equal(ST.stopsAfterSong(ST.create('end'), false), true);
  assert.equal(ST.stopsAfterSong(ST.create('queue'), false), false);
  assert.equal(ST.stopsAfterSong(ST.create('queue'), true), true);
  assert.equal(ST.stopsAfterSong(ST.create('30'), true), false);
  assert.equal(ST.stopsAfterSong(null, true), false);
});

test('fade length: 5 seconds unless one of the choices was saved', () => {
  assert.deepEqual([null, '', '0', '30', '7', 'x'].map(ST.fadeSeconds), [5, 5, 0, 30, 5, 5]);
});

test('every choice on the page is one the timer understands', () => {
  const values = [...html.matchAll(/data-sleep="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(values.length >= 11);
  for (const v of values) if (v !== 'off') assert.equal(ST.create(v).value, v);
  for (const m of html.matchAll(/data-sleep-fade="(\d+)"/g)) assert.equal(ST.fadeSeconds(m[1]), Number(m[1]));
});

// the real fade, on a fake player and clock
function fadeRig() {
  let now = 0; const jobs = new Map(); let id = 0;
  const a = { volume: 0.8, paused: false };
  const track = { id: 'a' };
  const ctx = {
    a, jobs, isPhoneApp: true, el: { nativeAudio: a }, state: { isPlaying: true, isMuted: false, volume: 1, currentTrack: track }, audioEngine: null,
    sleepFade: null, xfade: {}, window: { EclipseSleepTimer: ST }, localStorage: { getItem: () => '15' },
    Date: { now: () => now }, setInterval: (f, ms) => { jobs.set(++id, { f, ms, at: now + ms }); return id; }, clearInterval: (i) => jobs.delete(i),
    setTimeout: (f, ms) => { jobs.set(++id, { f, once: true, at: now + ms }); return id; },
    cancelAnimationFrame() {}, elementVolumeWorks: () => true, stopCrossfadeTail() {}, cancelEndFade() {}, isSameTrack: (x, y) => x.id === y.id,
    pauseSmooth() { ctx.state.isPlaying = false; a.paused = true; ctx.pausedAt = now; ctx.pausedLevel = a.volume; },
  };
  vm.createContext(ctx);
  vm.runInContext(fn('fadeOutAndPause'), ctx);
  ctx.run = (ms, step = 50) => { for (const end = now + ms; now < end;) { now += step; for (const [k, j] of [...jobs]) if (jobs.has(k) && now >= j.at) { if (j.once) jobs.delete(k); else j.at = now + j.ms; j.f(); } } };
  return ctx;
}

test('phones fade the element itself, pause in silence and get their volume back', () => {
  for (const step of [50, 1000]) { // 1000: timers slowed down with the screen off
    const r = fadeRig();
    r.fadeOutAndPause();
    r.run(8000, step);
    assert.ok(r.a.volume > 0.2 && r.a.volume < 0.6 && !r.a.paused, `half way: ${r.a.volume}`);
    r.run(10000, step);
    assert.ok(r.a.paused && r.pausedLevel === 0 && r.pausedAt <= 16000);
    assert.equal(r.a.volume, 0.8);
    assert.equal(r.sleepFade, null);
    assert.equal(r.jobs.size, 0);
  }
});

test('picking another song during the fade keeps the music on', () => {
  const r = fadeRig();
  r.fadeOutAndPause();
  r.run(5000);
  r.state.currentTrack = { id: 'b' };
  r.run(100);
  assert.deepEqual([r.a.paused, r.a.volume, r.sleepFade], [false, 0.8, null]);
});

test('the player stops and counts in every place a song can end', () => {
  const ended = src.slice(src.indexOf("addEventListener('ended', () => {\n      updatePlayPauseButton"));
  assert.ok(ended.indexOf('sleepStopsHere()') < ended.indexOf('countSleepSong()') && ended.indexOf('countSleepSong()') < ended.indexOf('takeSongRepeat()'));
  const trim = fn('enforceTrackTrim');
  assert.ok(trim.indexOf('sleepStopsHere()') < trim.indexOf('countSleepSong()') && trim.indexOf('countSleepSong()') < trim.indexOf('playNext()'));
  const cross = fn('startCrossfade');
  assert.ok(cross.includes('sleepStopsHere()') && cross.indexOf('countSleepSong()') < cross.indexOf('playNext()'));
});

test('one Crossfade setting: the old switch is gone and its value moves to the slider', () => {
  assert.doesNotMatch(read('mobile', 'mobile-ui.js') + read('mobile', 'bridge.js'), /crossfade_sec|crossfade-mobile|\.\/crossfade/);
  const code = /\(\(\) => \{\n  try \{\n    const old = parseInt[\s\S]*?\}\)\(\);/.exec(read('src', 'renderer', 'modules', 'app-state.js'))[0];
  const migrate = (store) => {
    const m = new Map(Object.entries(store));
    vm.runInNewContext(code, { parseInt, localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } });
    return Object.fromEntries(m);
  };
  assert.deepEqual(migrate({ eclipse_crossfade_sec: '4' }), { eclipse_crossfade: '4' });
  assert.deepEqual(migrate({ eclipse_crossfade_sec: '4', eclipse_crossfade: '9' }), { eclipse_crossfade: '9' });
  assert.deepEqual(migrate({ eclipse_crossfade_sec: '0', eclipse_crossfade: '0' }), { eclipse_crossfade: '0' });
});

test('Settings > Integrations has TikTok and Facebook', () => {
  for (const [id, platform] of [['tiktok', 'tiktok'], ['fb', 'facebook']]) {
    assert.match(html, new RegExp(`id="card-${id}-import"[\\s\\S]{0,2500}?id="btn-open-${id}-import" data-platform="${platform}"`));
  }
});
