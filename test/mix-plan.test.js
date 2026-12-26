const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { readAppSource } = require('./helpers/app-source.js');
const M = require('../src/renderer/audio/mix-plan.js');
const RATE = 11025;

function beat(bpm, secs) {
  const out = new Float32Array(RATE * secs);
  const step = RATE * 60 / bpm;
  for (let k = 0; k * step < out.length; k++) {
    const at = Math.round(k * step);
    for (let i = 0; i < 900 && at + i < out.length; i++) out[at + i] += Math.sin(2 * Math.PI * 70 * i / RATE) * Math.exp(-i / 250);
  }
  return out;
}
const tone = (secs, gain) => Float32Array.from({ length: Math.round(RATE * secs) }, (_, i) => (typeof gain === 'function' ? gain(i / RATE) : gain) * Math.sin(i * 0.3));
const join = (...parts) => { const o = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not near ${b}`);

test('the tempo of a clear beat, and none without one', () => {
  for (const bpm of [84, 96, 120, 128, 140]) near(M.tempo(beat(bpm, 40), RATE).bpm, bpm, 1);
  assert.strictEqual(M.tempo(new Float32Array(RATE * 40), RATE).bpm, null);
  assert.strictEqual(M.tempo(beat(120, 4), RATE).bpm, null);
  let seed = 1;
  const noise = Float32Array.from({ length: RATE * 40 }, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; });
  assert.strictEqual(M.tempo(noise, RATE).bpm, null);
});

test('speeds match within 6%, half and double time included', () => {
  near(M.tempoRatio(126, 120), 1.05, 1e-9);
  near(M.tempoRatio(85.5, 171), 1, 1e-9);
  near(M.tempoRatio(64, 125), 1.024, 1e-9);
  assert.strictEqual(M.tempoRatio(100, 120), 1);
  assert.strictEqual(M.tempoRatio(null, 120), 1);
  for (let a = 60; a < 190; a += 3) for (let b = 60; b < 190; b += 3) near(M.tempoRatio(a, b), 1, 0.06 + 1e-9);
});

test('silence at both ends and a song that dies away', () => {
  const t = M.readTail(join(tone(10, 0.5), new Float32Array(RATE * 3)), RATE);
  near(t.silence, 3, 0.1);
  near(t.decay, 0, 0.1);
  near(M.readTail(join(tone(10, 0.5), tone(10, (s) => 0.5 * Math.pow(10, -s / 5))), RATE).decay, 7.4, 0.4);
  assert.strictEqual(M.readTail(new Float32Array(RATE * 5), RATE), null);
  near(M.readHead(join(new Float32Array(RATE * 5), tone(5, 0.5)), RATE), 5, 0.1);
  assert.strictEqual(M.readHead(tone(5, 0.5), RATE), 0);
});

test('the plan leaves out silence only', () => {
  const p = M.plan({ duration: 200, tail: { silence: 3, decay: 0.5 }, bpm: 120, nextBpm: 125, nextHead: 4.8, matchTempo: true });
  assert.strictEqual(p.end, 197);
  assert.strictEqual(p.length, 6); // three bars at 120
  near(p.skip, 4.7, 1e-9);
  near(p.rate, 0.96, 1e-9);
  assert.strictEqual(M.plan({ duration: 200, bpm: 120, nextBpm: 125 }).rate, 1);
  const none = M.plan({ duration: 200 });
  assert.deepStrictEqual(none, { end: 200, length: 6, skip: 0, rate: 1 });
});

test('the length: fixed, along a fade-out, and after the last line', () => {
  assert.strictEqual(M.plan({ duration: 200, fixed: 9, lastLine: 195 }).length, 9);
  assert.strictEqual(M.plan({ duration: 200, tail: { silence: 0, decay: 10 } }).length, 10);
  assert.strictEqual(M.plan({ duration: 200, tail: { silence: 0, decay: 40 } }).length, 12);
  assert.strictEqual(M.plan({ duration: 200, lastLine: 192 }).length, 4.5);
  assert.strictEqual(M.plan({ duration: 200, lastLine: 199 }).length, 2.5);
  assert.ok(M.plan({ duration: 12, fixed: 12 }).length <= 4);
  for (let bpm = 60; bpm <= 190; bpm++) { const l = M.barsLength(bpm); assert.ok(l >= 4 && l <= 10, bpm + ' ' + l); }
});

test('songs of one album', () => {
  assert.ok(M.sameAlbum({ album: 'A' }, { album: 'a ' }));
  assert.ok(M.sameAlbum({ album: { name: 'A' } }, { album: 'A' }));
  assert.ok(!M.sameAlbum({ album: 'A', thumbnail: 'x', artist: 'y' }, { album: 'B', thumbnail: 'x', artist: 'y' }));
  assert.ok(M.sameAlbum({ thumbnail: 'x', artist: 'y' }, { thumbnail: 'x', artist: 'y' }));
  assert.ok(!M.sameAlbum({ thumbnail: '', artist: 'y' }, { thumbnail: '', artist: 'y' }));
  assert.ok(!M.sameAlbum({ album: 'A' }, null));
});

const frame = (len) => { const b = new Uint8Array(len); b.set([0xFF, 0xF1, 0x50, 0x80 | (len >> 11), (len >> 3) & 255, ((len & 7) << 5) | 0x1F, 0xFC]); return b; };
const bytes = (...p) => Uint8Array.from(p.flatMap((x) => Array.from(x)));

test('AAC files: real length and the last whole frames', () => {
  const file = bytes(...Array.from({ length: 431 }, (_, i) => frame(200 + (i % 7))));
  near(M.adtsSeconds(file), 431 * 1024 / 44100, 1e-9);
  near(M.adtsSeconds(bytes(frame(200), frame(210), frame(200), [1, 2, 3], frame(200), frame(200), frame(200))), 6 * 1024 / 44100, 1e-9);
  const tail = M.joinTail(file, file.subarray(50000));
  assert.strictEqual(M.adtsStart(tail), 0);
  assert.strictEqual(M.adtsSeconds(new Uint8Array(1000)), 0);
});

test('WebM files: the header goes in front of the last whole cluster', () => {
  const C = [0x1F, 0x43, 0xB6, 0x75];
  const head = bytes([0x1A, 0x45, 0xDF, 0xA3, 9], C, [1, 1]);
  assert.deepStrictEqual(Array.from(M.joinTail(head, bytes([7, 7], C, [2, 2]))), [0x1A, 0x45, 0xDF, 0xA3, 9, ...C, 2, 2]);
  assert.strictEqual(M.joinTail(head, bytes([7, 7, 7, 7, 7])), null);
  assert.strictEqual(M.joinTail(bytes([0, 0, 0, 1]), bytes(C)), null);
});

test('the player asks AutoMix for every transition, and no second engine does it', () => {
  const app = readAppSource();
  assert.match(app, /mixPrepare\(cur, dur\);/);
  assert.match(app, /const win = !xfade\.prep && !crossfadeTriggered \? mixWindow\(hardEnd, trimmed\) : null;/);
  assert.match(app, /mixHandOver\(p\.win\);\s+try \{ playNext\(\); mixStarted\(\); \}/);
  assert.match(app, /mixStopEasing\(\);\s+stopCrossfadeTail\(0\.25\);/); // a skip puts the speed back
  assert.doesNotMatch(app, /executeCrossfade\(/);
});

test('AutoMix settings: on the page, saved with the account, hidden where a page cannot set the volume', () => {
  const root = path.join(__dirname, '..', 'src', 'renderer');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const id of ['setting-automix', 'toggle-automix', 'toggle-automix-auto', 'toggle-automix-skip-album', 'automix-status']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.indexOf('audio/mix-plan.js') < html.indexOf('modules/automix-ui.js'));
  const sync = fs.readFileSync(path.join(root, 'features', 'sync.js'), 'utf8');
  for (const k of ['eclipse_automix', 'eclipse_automix_mode', 'eclipse_automix_auto', 'eclipse_automix_skip_album']) assert.ok(sync.includes(`'${k}'`), k);
  assert.match(readAppSource(), /if \(!elementVolumeWorks\(\)\) \{ card\.hidden = true; return; \}/);
});

test('a seek moves the moment of the crossfade, a pause holds the fade-in', () => {
  const app = readAppSource();
  assert.match(app, /addEventListener\('seeked', \(\) => \{\s+if \(xfade\.prep && !xfade\.prep\.started && xfade\.prep\.arm\) xfade\.prep\.arm\(\);/);
  assert.match(app, /if \(!a\.paused\) done \+= \(now - last\) \/ 1000;/);
});
