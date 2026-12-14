// References the source split left pointing at names no script declares: each one threw at run time.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('the progress loop in modules/visualizer.js reaches app.js\'s prefetch through the shared binding', () => {
  const vis = read('src/renderer/modules/visualizer.js');
  assert.doesNotMatch(vis, /(^|[^.\w])prefetchNextQueueTrack\(\)/m);
  assert.match(vis, /if \(prefetchNextQueueTrackFn\) prefetchNextQueueTrackFn\(\);/);
  assert.match(read('src/renderer/modules/app-state.js'), /let prefetchNextQueueTrackFn = null;/);
  assert.match(read('src/renderer/app.js'), /prefetchNextQueueTrackFn = prefetchNextQueueTrack;/);
});

test('the audio-upload fallback normalizes channel names with a function that exists', () => {
  const srv = read('src/server/server.js');
  assert.doesNotMatch(srv, /typeof normMeta === 'function' \? normMeta : norm/);
  const m = srv.match(/const nm = (\(x\) => [^\n]+);/);
  assert.ok(m);
  const nm = eval(m[1]);
  assert.strictEqual(nm('Sơn Tùng M-TP'), 'sontungmtp');
  assert.strictEqual(nm('ICM & Jack'), nm('icm  jack'));
  assert.strictEqual(nm('Đen Vâu'), 'denvau');
});

test('the overlay update reads the playing state it means, not an undeclared variable', () => {
  const mc = read('mobile/media-controls.js');
  assert.doesNotMatch(mc, /[,{]\s*playing\s*[,}\n]/);
  assert.strictEqual((mc.match(/playing: !!c\.state\.isPlaying/g) || []).length, 3);
});
