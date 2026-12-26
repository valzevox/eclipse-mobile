'use strict';
// Raw AAC files do not say how long they are: players guess, seconds short, and lyrics of a shorter release were picked
// by that guess. iPhones keep YouTube songs as .m4a with a table of exact times; elsewhere the frames are counted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createPacker } = require('../mobile/aac-mp4');
const { createAacPack } = require('../mobile/aac-pack');

// n AAC-LC frames, 44.1 kHz stereo, every one with its own size and content
function adts(n, from = 0) {
  const out = [];
  for (let i = from; i < from + n; i++) {
    const body = Buffer.alloc(300 + (i * 37) % 200, i % 251);
    const len = body.length + 7;
    out.push(Buffer.from([0xFF, 0xF1, 0x50, 0x80 | (len >> 11), (len >> 3) & 255, ((len & 7) << 5) | 0x1F, 0xFC]), body);
  }
  return new Uint8Array(Buffer.concat(out));
}
function pack(bytes, step = 40000) {
  const p = createPacker();
  const out = [];
  for (let i = 0; i < bytes.length; i += step) out.push(Buffer.from(p.push(bytes.slice(i, i + step))));
  out.push(Buffer.from(p.end()));
  return Buffer.concat(out);
}
function boxes(b, from = 0, to = b.length) {
  const out = [];
  for (let i = from; i < to;) { const size = b.readUInt32BE(i); assert.ok(size >= 8 && i + size <= to, 'box size'); out.push({ type: b.toString('latin1', i + 4, i + 8), at: i + 8, end: i + size }); i += size; }
  return out;
}
const inside = (b, x, ...names) => names.reduce((p, name) => boxes(b, p.at, p.end).find((y) => y.type === name), x);

test('every frame is found at its place with its exact time', () => {
  const src = adts(1500);
  const b = pack(src);
  const top = boxes(b);
  assert.deepEqual([top[0].type, top[1].type, top.at(-1).type], ['ftyp', 'free', 'moov']);
  const mdia = inside(b, top.at(-1), 'trak', 'mdia');
  const mdhd = inside(b, mdia, 'mdhd');
  assert.equal(b.readUInt32BE(mdhd.at + 12), 44100);
  assert.equal(b.readUInt32BE(mdhd.at + 16), 1500 * 1024);
  const stbl = inside(b, mdia, 'minf', 'stbl');
  const at = (n) => inside(b, stbl, n).at;
  const sizes = Array.from({ length: b.readUInt32BE(at('stsz') + 8) }, (_, i) => b.readUInt32BE(at('stsz') + 12 + i * 4));
  assert.equal(sizes.length, 1500);
  const offsets = Array.from({ length: b.readUInt32BE(at('stco') + 4) }, (_, i) => b.readUInt32BE(at('stco') + 8 + i * 4));
  const runs = Array.from({ length: b.readUInt32BE(at('stsc') + 4) }, (_, i) => [b.readUInt32BE(at('stsc') + 8 + i * 12), b.readUInt32BE(at('stsc') + 12 + i * 12)]);
  let f = 0;
  offsets.forEach((o, c) => {
    const per = runs.filter((r) => r[0] <= c + 1).at(-1)[1];
    for (let k = 0; k < per; k++, f++) {
      assert.equal(sizes[f], 300 + (f * 37) % 200);
      assert.equal(b[o], f % 251);
      assert.equal(b[o + sizes[f] - 1], f % 251);
      o += sizes[f];
    }
  });
  assert.equal(f, 1500);
});

test('a stream that is cut off or not AAC is never packed', () => {
  const src = adts(20);
  const p = createPacker();
  p.push(src.slice(0, src.length - 3));
  assert.throws(() => p.end(), /cut-off AAC/);
  assert.throws(() => createPacker().push(new Uint8Array(100)), /AAC/);
  assert.throws(() => createPacker().end(), /AAC/);
});

const lyrics = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/lyrics.js'), 'utf8').replace(/\r\n/g, '\n');
test('the page gets plain AAC back from the first bytes, to measure the silence', () => {
  const ctx = vm.createContext({ Uint8Array, String });
  vm.runInContext(/function packedAacHead[\s\S]*?\n}\n/.exec(lyrics)[0], ctx);
  const src = adts(1500);
  const head = ctx.packedAacHead(new Uint8Array(pack(src)).slice(0, 150000));
  assert.ok(head.length > 140000);
  assert.ok(Buffer.from(head).equals(Buffer.from(src.slice(0, head.length))));
  const webm = new Uint8Array(200).fill(7);
  assert.equal(ctx.packedAacHead(webm), webm);
});

test('old .aac songs are repacked once when played; two refused songs bring plain .aac back', async () => {
  const saved = {};
  const disk = new Map([['/d/tracks/abc.aac', adts(1500)], ['/d/tracks/bad.aac', new Uint8Array(999)]]);
  const p = createAacPack({
    storage: { getItem: (k) => saved[k] || null, setItem: (k, v) => { saved[k] = v; } },
    fs: { _register: () => {}, unlinkSync: (x) => disk.delete(x) },
    store: { writeBytes: async (x, b) => { disk.set(x, b); } },
    readFile: async (x) => disk.get(x),
  });
  assert.deepEqual(await Promise.all([p.forPlaying('/d/tracks/abc.aac'), p.forPlaying('/d/tracks/abc.aac')]), ['/d/tracks/abc.m4a', '/d/tracks/abc.m4a']);
  assert.deepEqual([...disk.keys()], ['/d/tracks/bad.aac', '/d/tracks/abc.m4a']);
  assert.equal(await p.forPlaying('/d/tracks/bad.aac'), '/d/tracks/bad.aac');
  assert.equal(await p.forPlaying('/d/downloads/x.aac'), '/d/downloads/x.aac');
  const url = (id) => `capacitor://localhost/_capacitor_file_/d/tracks/${id}.m4a`;
  assert.equal(p.failed(url('123456'), 4, '/d/tracks'), false); // not packed here
  assert.equal(p.failed(url('abc'), 2, '/d/tracks'), false); // network
  assert.equal(p.failed(url('abc'), 4, '/d/tracks'), true);
  assert.equal(disk.has('/d/tracks/abc.m4a'), false);
  assert.equal(p.on(), true);
  p.failed(url('def'), 3, '/d/tracks');
  assert.equal(p.on(), false);
});

test('the real length of a raw AAC file is what the lyrics go by', () => {
  const app = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
  assert.match(app, /if \(isRawAac\(src\)\) rawAacSeconds\(src\)\.then/);
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  const ctx = vm.createContext({});
  vm.runInContext(/function lyricsForOtherLength[\s\S]*?\n {2}}/.exec(server.replace(/\r\n/g, '\n'))[0], ctx);
  assert.equal(ctx.lyricsForOtherLength(235, 236, 242), true);
  assert.equal(ctx.lyricsForOtherLength(235, 242, 242), false);
  assert.equal(ctx.lyricsForOtherLength(249, 249, 250), false);
  assert.equal(ctx.lyricsForOtherLength(235, 0, 242), false);
});
