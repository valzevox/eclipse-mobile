// Canvas on phones: the server lookup (src/server/canvas-lookup.js, offline with a fake iTunes) and the page's
// rules (src/renderer/features/canvas-bg.js), plus the wiring in index.html, server.js and mobile.css.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createCanvasLookup, isMatch, upgradeArtwork, searchTitle, searchArtist } = require('../src/server/canvas-lookup');
const C = require('../src/renderer/features/canvas-bg');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

function fakeItunes(answers) {
  const calls = [];
  return { calls, fetchJson: async (url) => { calls.push(url); const k = /entity=(\w+)/.exec(url)[1]; return answers[k] === undefined ? { results: [] } : answers[k]; } };
}

test('the first matching music video WITH a .m4v/.mp4 preview wins, not the first match', async () => {
  const it = fakeItunes({ musicVideo: { results: [
    { trackName: 'Lạc Trôi', artistName: 'Sơn Tùng M-TP', artworkUrl100: 'https://a/100x100bb.jpg' },
    { trackName: 'Lac Troi (Official MV)', artistName: 'Son Tung M-TP', previewUrl: 'https://video.example/p.m4v' },
  ] } });
  const r = await createCanvasLookup({ fetchJson: it.fetchJson }).lookup('Lạc Trôi', 'Sơn Tùng M-TP', 'Llw9Q6akRo4');
  assert.deepEqual(r, { success: true, canvasUrl: 'https://video.example/p.m4v', isVideo: true });
  assert.equal(it.calls.length, 1);
});

test('no video: the big cover of a matching song, then the YouTube picture, never a stranger', async () => {
  const it = fakeItunes({ musicVideo: { results: [{ trackName: 'Other', artistName: 'Someone', previewUrl: 'https://x/y.m4v' }] },
    song: { results: [{ trackName: 'Hello', artistName: 'Adele', artworkUrl100: 'https://a/b/100x100bb.jpg' }] } });
  const r = await createCanvasLookup({ fetchJson: it.fetchJson }).lookup('Hello', 'Adele', '');
  assert.deepEqual(r, { success: true, canvasUrl: 'https://a/b/1000x1000bb.jpg', isVideo: false });
  const none = await createCanvasLookup({ fetchJson: fakeItunes({}).fetchJson }).lookup('Hello', 'Adele', 'YQHsXMglC9A');
  assert.equal(none.canvasUrl, 'https://i.ytimg.com/vi/YQHsXMglC9A/hqdefault.jpg');
  assert.equal(none.isVideo, false);
});

test('fail-soft: a throwing network answers success with no video', async () => {
  const r = await createCanvasLookup({ fetchJson: async () => { throw new Error('reset'); } }).lookup('A', 'B', '');
  assert.deepEqual(r, { success: true, canvasUrl: null, isVideo: false, failed: true });
});

test('the cache keeps at most 200 songs, oldest out, and does not ask twice', async () => {
  const it = fakeItunes({});
  const L = createCanvasLookup({ fetchJson: it.fetchJson, max: 200 });
  for (let i = 0; i < 250; i++) await L.lookup(`Song ${i}`, 'X', '');
  assert.equal(L.size(), 200);
  const n = it.calls.length;
  await L.lookup('Song 249', 'X', '');
  assert.equal(it.calls.length, n);
});

test('a refused or failed search is not cached, and iTunes rests a minute after a refusal', async () => {
  let t = 0; let calls = 0; let answer = { rateLimited: true };
  const L = createCanvasLookup({ now: () => t, fetchJson: async () => { calls++; return answer; } });
  assert.equal((await L.lookup('Dynamite', 'BTS', '')).isVideo, false);
  assert.equal(L.size(), 0);
  await L.lookup('Dynamite', 'BTS', '');
  assert.equal(calls, 1, 'resting: iTunes not asked again');
  t = 61000;
  answer = { results: [{ trackName: 'Dynamite', artistName: 'BTS', previewUrl: 'https://v/d.m4v' }] };
  assert.equal((await L.lookup('Dynamite', 'BTS', '')).isVideo, true);
  const L2 = createCanvasLookup({ fetchJson: async () => null });
  await L2.lookup('A', 'B', '');
  assert.equal(L2.size(), 0);
});

test('YouTube title and channel noise is left out of the search', async () => {
  assert.equal(searchTitle('Dynamite (Official MV)'), 'Dynamite');
  assert.equal(searchTitle('Shape of You [Official Video]'), 'Shape of You');
  assert.equal(searchTitle('Seven (feat. Latto) (Lyric Video)'), 'Seven');
  assert.equal(searchTitle('Song ft. Someone'), 'Song');
  assert.equal(searchTitle('Lạc Trôi | Official Music Video'), 'Lạc Trôi');
  assert.equal(searchTitle('Hello - Official Audio'), 'Hello');
  assert.equal(searchTitle('Live Forever'), 'Live Forever');
  assert.equal(searchArtist('The Weeknd - Topic'), 'The Weeknd');
  assert.equal(searchArtist('TaylorSwiftVEVO'), 'Taylor Swift');
  assert.equal(searchArtist('Paul McCartney'), 'Paul McCartney');
  const urls = [];
  await createCanvasLookup({ fetchJson: async (u) => { urls.push(u); return { results: [] }; } }).lookup('Dynamite (Official MV)', 'BTS', '');
  assert.match(urls[0], /term=Dynamite%20BTS&/);
});

test('matching ignores accents, brackets and wrong artists', () => {
  assert.ok(isMatch({ trackName: 'Bạc Phận (Live)', artistName: 'Jack' }, 'Bac Phan', 'Jack'));
  assert.ok(!isMatch({ trackName: 'Bạc Phận', artistName: 'Someone Else' }, 'Bac Phan', 'Jack'));
  assert.equal(upgradeArtwork('https://a/x/100x100bb.png'), 'https://a/x/1000x1000bb.jpg');
});

test('the page moves the canvas only when it can be seen and the phone can afford it', () => {
  const ok = { on: true, open: true, hidden: false, perf: false, reduced: false, lowBattery: false };
  assert.equal(C.shouldMove(ok), true);
  for (const k of ['hidden', 'perf', 'reduced', 'lowBattery']) assert.equal(C.shouldMove({ ...ok, [k]: true }), false, k);
  assert.equal(C.shouldMove({ ...ok, open: false }), false);
  assert.equal(C.shouldMove({ ...ok, on: false }), false);
});

test('videos only on Wi-Fi by default; unknown connections are allowed; switches default on', () => {
  assert.equal(C.networkAllows({ type: 'cellular' }, true), false);
  assert.equal(C.networkAllows({ type: 'wifi' }, true), true);
  assert.equal(C.networkAllows({ type: 'cellular' }, false), true);
  assert.equal(C.networkAllows({ type: 'wifi', saveData: true }, true), false);
  assert.equal(C.networkAllows(null, true), true);
  assert.equal(C.isOn(null), true);
  assert.equal(C.isOn('0'), false);
  assert.equal(C.wifiOnly(null), true);
});

test('phones with 3 GB or less keep the cover only; unknown memory may play the video', () => {
  assert.equal(C.videoFits({ memory: 2 }), false);
  assert.equal(C.videoFits({ memory: 3 }), false);
  assert.equal(C.videoFits({ memory: 4 }), true);
  assert.equal(C.videoFits({ memory: undefined }), true);
});

test('loops the first 8 s only, and skips local files and imports', () => {
  assert.equal(C.loopBack(7.9, 30), false);
  assert.equal(C.loopBack(8, 30), true);
  assert.equal(C.loopBack(4.8, 5), true);
  assert.equal(C.canLookUp({ title: 'x', platform: 'local' }), false);
  assert.equal(C.canLookUp({ title: 'x', platform: 'youtube' }), true);
  assert.match(C.canvasQuery({ title: 'Lạc Trôi', artist: 'A', id: 'am_123' }), /videoId=$/);
});

test('wired into the app: settings, script, server route, one video, battery rules', () => {
  const html = read('src', 'renderer', 'index.html');
  assert.match(html, /id="btn-canvas-bg"/);
  assert.match(html, /id="btn-canvas-wifi"/);
  assert.match(html, /<script src="features\/canvas-bg\.js"><\/script>/);
  assert.match(read('src', 'server', 'server.js'), /pathname === '\/api\/canvas'/);
  const js = read('src', 'renderer', 'features', 'canvas-bg.js');
  assert.equal((js.match(/createElement\('video'\)/g) || []).length, 1);
  assert.match(js, /visibilitychange/);
  assert.match(js, /removeAttribute\('src'\)/);
  const css = read('mobile', 'mobile.css');
  assert.match(css, /:is\(#right-panel, #tv-karaoke\) > \.np-canvas \{/);
});

test('Chinese, Japanese and Korean names are names: matched, and asked for in a store that writes them so', async () => {
  const { normalizeText, isMatch } = require('../src/server/canvas-lookup');
  assert.equal(normalizeText('강남스타일'), '강남스타일');
  assert.equal(normalizeText('アイドル'), 'アイドル');
  assert.ok(isMatch({ trackName: '告白氣球', artistName: '周杰倫' }, '告白气球', '周杰伦'), 'traditional = simplified');
  assert.ok(!isMatch({ trackName: '一口氣全唸對', artistName: '周杰倫' }, '告白氣球', '周杰倫'));
  const asked = [];
  const l = createCanvasLookup({ fetchJson: async (u) => { asked.push(u); return { results: [{ trackName: '告白氣球', artistName: '周杰倫', previewUrl: 'https://v/a.m4v' }] }; } });
  assert.equal((await l.lookup('告白氣球', '周杰倫', '')).canvasUrl, 'https://v/a.m4v');
  assert.match(asked[0], /country=TW/);
});

test('an upright clip is made smaller on a wide screen, a wide one still fills it', () => {
  const { isTallClip } = require('../src/renderer/features/canvas-bg.js');
  assert.equal(isTallClip(720, 1280), true);
  assert.equal(isTallClip(1080, 1080), true);
  assert.equal(isTallClip(1920, 1080), false);
  assert.equal(isTallClip(0, 0), false);
  const css = require('fs').readFileSync(require('path').join(__dirname, '../mobile/mobile.css'), 'utf8');
  const at = css.indexOf('@media (min-aspect-ratio: 4/5)');
  assert.ok(at > 0);
  assert.match(css.slice(at, at + 400), /tall-clip \.canvas-video-bg \{[^}]*width: min\(100%, 112\.5vh\)/);
});
