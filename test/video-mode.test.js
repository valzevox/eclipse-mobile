const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Sync = require('../src/renderer/mv/mv-sync.js');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

test('the picture follows the song: small gaps by speed, large ones by a seek, never the other way round', () => {
  assert.deepEqual(Sync.follow({ song: 10, video: 10.02 }), { rate: 1 });
  assert.ok(Sync.follow({ song: 10, video: 9.5 }).rate > 1.2);
  assert.ok(Sync.follow({ song: 10, video: 10.5 }).rate < 0.8);
  const far = Sync.follow({ song: 60, video: 10, late: 0.8 });
  assert.ok(Math.abs(far.seek - 60.8) < 1e-9 && !far.rate);
  assert.ok(Math.abs(Sync.follow({ song: 60, video: 72, offset: 12 }).rate - 1) < 1e-9);
  assert.equal(Sync.follow({ song: 1, video: 0, offset: -5 }).hold, true);
  assert.equal(Sync.follow({ song: 200, video: 180, length: 190 }).hold, true);
});

// a made-up song: beats of uneven loudness, the same for every run
function noise(n, seed) { let x = seed; return Float32Array.from({ length: n }, () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 1073741824 - 1; }); }
function song(sec, seed) {
  const sr = 8000;
  const beat = noise(sec * 5, seed);
  const n = noise(sec * sr, seed + 7);
  return n.map((v, i) => v * (0.05 + Math.abs(beat[Math.floor(i / (sr / 5))]) * 0.6));
}
const join = (...parts) => Float32Array.from([].concat(...parts.map((p) => Array.from(p))));

const close = (map, want) => assert.ok(map && map.length === want.length && map.every(([t, o], i) => Math.abs(t - want[i][0]) <= 0.6 && Math.abs(o - want[i][1]) <= 0.05), JSON.stringify(map));

test('a scene before the song, scenes in the middle, and a different recording', () => {
  const s = song(90, 5);
  const curve = (x) => Sync.curve(x, 8000);
  close(Sync.findMap(curve(s), curve(join(song(12, 99), s.map((v) => v * 0.4)))), [[0, 12]]);
  const film = join(song(7, 98), s.subarray(0, 38 * 8000), song(9, 33), s.subarray(38 * 8000));
  const map = Sync.findMap(curve(s), curve(film));
  close(map, [[0, 7], [38, 16]]);
  assert.deepEqual([Sync.offsetAt(map, 10), Sync.offsetAt(map, 60), Sync.offsetAt(null, 60)].map(Math.round), [7, 16, 0]);
  assert.equal(Sync.findMap(curve(s), curve(song(100, 1234))), null);
  // the song's upload starts with silence the video does not have
  close(Sync.findMap(curve(join(new Float32Array(3 * 8000), s)), curve(s)), [[0, -3]]);
});

test('quality: less on mobile data and on phones with little memory, unless chosen by hand', () => {
  assert.equal(Sync.heightFor({ type: 'wifi', memory: 8 }), 480);
  assert.equal(Sync.heightFor({ type: 'cellular', memory: 8 }), 360);
  assert.equal(Sync.heightFor({ type: 'wifi', memory: 2 }), 360);
  assert.equal(Sync.heightFor({ type: 'wifi', memory: 8, perf: true }), 240);
  assert.equal(Sync.heightFor({ want: '1080', type: 'cellular', memory: 2, perf: true }), 1080, 'a size picked by hand stays');
});

test('the ID3 tag before the AAC frames is dropped', () => {
  const b = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 2, 9, 9, 0xff, 0xf1]);
  assert.deepEqual([...Sync.stripTag(b)], [0xff, 0xf1]);
});

test('Canvas stops from the tap on MV, not from its first picture; a chosen recording is never swapped', () => {
  const canvas = read('src', 'renderer', 'features', 'canvas-bg.js');
  assert.match(canvas, /mvOn: body\.contains\('mv-busy'\)/);
  assert.match(canvas, /if \(!on \|\| s\.mvOn\) \{ releaseDecoder\(\); return; \}/);
  assert.match(read('src', 'renderer', 'features', 'video-mode.js'), /toggle\('mv-busy', s\.want && \(s\.waiting \|\| s\.asking \|\| s\.loading \|\| s\.showing\)\)/);
  assert.match(read('src', 'renderer', 'modules', 'eq-editor.js'), /if \(track && track\.exactSound\) return null;/);
  assert.match(read('mobile', 'bridge.js'), /EclipseVideo\.back\(\)/);
  const html = read('src', 'renderer', 'index.html');
  const order = ['mv/fetch-loader.js', 'mv/mv-sync.js', 'mv/hls-engine.js', 'features/canvas-bg.js', 'features/video-mode.js', 'features/video-page.js'].map((f) => html.indexOf(`src="${f}"`));
  assert.ok(order.every((at, i) => at > 0 && (!i || at > order[i - 1])));
  assert.ok(!read('src', 'server', 'server.js').includes('/api/ytm/mv'));
});
