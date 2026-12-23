'use strict';

// Phones got YouTube songs as ~128 kbps AAC (the visionOS client's HLS). The same player answer also lists the
// full-quality Opus file (itag 251); Android, which plays WebM/Opus, now downloads that in ranges and falls back
// to the AAC stream when it can't. iOS keeps AAC.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const written = new Map();
const aborted = [];
const fakes = {
  [path.join(__dirname, '../mobile/shims/fs.js')]: { _register: () => {} },
  [path.join(__dirname, '../mobile/shims/store.js')]: {
    writeBytes: async (out, bytes) => { written.set(out, bytes); },
    openWriter: (out) => { const got = []; return { write: async (b) => { got.push(Buffer.from(b)); }, close: async () => { const all = new Uint8Array(Buffer.concat(got)); written.set(out, all); return all.length; }, abort: async () => { aborted.push(out); } }; },
    download: async (url, out) => { written.set(out, { direct: url }); return 1000; },
  },
  [path.join(__dirname, '../mobile/cache-limit.js')]: { enforceCacheLimit: () => {} },
};
const realLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (parent && parent.filename) {
    const resolved = path.resolve(path.dirname(parent.filename), request);
    for (const ext of ['', '.js']) if (fakes[resolved + ext]) return fakes[resolved + ext];
  }
  return realLoad.call(this, request, parent, ...rest);
};

const { spawn, _resetOpusRefused, _opusRefused } = require('../mobile/shims/child_process');

// ---- a fake YouTube ----
const OPUS = 'https://rr1.googlevideo.com/videoplayback?itag=251&c=VISIONOS';
const MASTER = 'https://manifest.googlevideo.com/master.m3u8';
const AAC = 'https://manifest.googlevideo.com/itag/234/playlist.m3u8';
let opusSize;
let opusStatus;
let opusShort;
let requested;
function respond(body, status = 200) {
  return {
    ok: status < 400, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  };
}
globalThis.__eclipseFetch = async (input) => {
  const url = String(input);
  requested.push(url);
  if (url === 'https://www.youtube.com/') return respond('"VISITOR_DATA":"visitor123"');
  if (url.startsWith('https://www.youtube.com/youtubei/v1/player')) {
    return respond({
      playabilityStatus: { status: 'OK' },
      videoDetails: { title: 'Song', author: 'Artist - Topic', lengthSeconds: '150' },
      streamingData: {
        hlsManifestUrl: MASTER,
        adaptiveFormats: [
          { itag: 140, url: 'https://rr1.googlevideo.com/videoplayback?itag=140', contentLength: '999' },
          { itag: 251, url: OPUS, contentLength: String(opusSize) },
        ],
      },
    });
  }
  if (url === MASTER) return respond(`#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="${AAC}"\n`);
  if (url === AAC) return respond('#EXTM3U\n#EXTINF:10,\nhttps://manifest.googlevideo.com/seg/0\n#EXT-X-ENDLIST\n');
  if (url === 'https://manifest.googlevideo.com/seg/0') return respond(new Uint8Array([0xff, 0xf1, 7]));
  if (url.startsWith(`${OPUS}&range=`)) {
    if (opusStatus !== 200) return respond('', opusStatus);
    const [a, b] = url.split('&range=')[1].split('-').map(Number);
    const part = new Uint8Array(b - a + 1).map((_, i) => (a + i) % 251);
    return respond(opusShort ? part.subarray(1) : part);
  }
  return respond('', 404);
};

function runDownload(extra = []) {
  return new Promise((resolve, reject) => {
    const p = spawn('yt-dlp', ['-x', ...extra, '-o', '/data/cache/abc.temp.%(ext)s', '--', 'https://www.youtube.com/watch?v=nac6B__nFl0']);
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err))));
  });
}

const warn = console.warn;
beforeEach(() => { written.clear(); requested = []; opusSize = (1 << 20) + 5; opusStatus = 200; opusShort = false; globalThis.__eclipsePlaysOpus = true; _resetOpusRefused(); console.warn = () => {}; });
afterEach(() => { console.warn = warn; });

test('Android gets the whole Opus file, fetched in 1 MiB ranges', async () => {
  await runDownload();
  const file = written.get('/data/cache/abc.temp.webm');
  assert.ok(file instanceof Uint8Array);
  assert.equal(file.length, opusSize);
  assert.ok(file.every((x, i) => x === i % 251));
  assert.deepEqual(requested.filter((u) => u.startsWith(OPUS)).map((u) => u.split('&range=')[1]), ['0-1048575', `1048576-${opusSize - 1}`]);
  assert.equal(written.has('/data/cache/abc.temp.aac'), false);
});

test('a refused Opus file falls back to the AAC stream', async () => {
  opusStatus = 403;
  await runDownload();
  assert.deepEqual([...written.get('/data/cache/abc.temp.aac')], [0xff, 0xf1, 7]);
  assert.equal(written.has('/data/cache/abc.temp.webm'), false);
});

test('a cut-off Opus file is not saved', async () => {
  opusShort = true;
  await runDownload();
  assert.equal(written.has('/data/cache/abc.temp.webm'), false);
  assert.ok(written.has('/data/cache/abc.temp.aac'));
});

test('iPhone keeps the AAC stream and never asks for Opus', async () => {
  globalThis.__eclipsePlaysOpus = false;
  await runDownload();
  assert.ok(written.has('/data/cache/abc.temp.aac'));
  assert.equal(requested.some((u) => u.startsWith(OPUS)), false);
});

test('after YouTube refuses the Opus file, the next songs go straight to AAC', async () => {
  opusStatus = 403;
  await runDownload();
  assert.equal(_opusRefused(), true);
  requested = [];
  written.clear();
  opusStatus = 200;
  await runDownload();
  assert.equal(requested.some((u) => u.startsWith(OPUS)), false);
  assert.ok(written.has('/data/cache/abc.temp.aac'));
});

test('a cut-off file (not a refusal) does not stop the next song trying Opus', async () => {
  opusShort = true;
  await runDownload();
  assert.equal(_opusRefused(), false);
});

test('a song fetched ahead (-f bestaudio[abr<=130]) takes the 128 kbps AAC stream, never the Opus file', async () => {
  await runDownload(['-f', 'bestaudio[abr<=130]/bestaudio']);
  assert.ok(!requested.some((u) => u.startsWith(OPUS)), 'Opus not requested');
  assert.ok(requested.includes(AAC), 'AAC itag 234 used');
  assert.ok(![...written.keys()].some((k) => k.endsWith('.webm')));
});

test('a song going to the cache is written as it arrives, never held whole', async () => {
  opusSize = (12 << 20) + 5;
  const real = globalThis.__eclipseFetch;
  const store = fakes[path.join(__dirname, '../mobile/shims/store.js')];
  const openWriter = store.openWriter;
  let held = 0;
  let most = 0;
  let at = 0;
  store.openWriter = () => ({
    write: async (b) => { assert.equal(b[0], at % 251, 'in order'); at += b.length; await new Promise((r) => setTimeout(r, 2)); held--; },
    close: async () => at,
    abort: async () => assert.fail('not given up'),
  });
  globalThis.__eclipseFetch = async (u) => {
    if (!String(u).includes('&range=')) return real(u);
    most = Math.max(most, ++held);
    // the later parts of a group come first
    await new Promise((r) => setTimeout(r, 8 - (held % 4) * 2));
    return real(u);
  };
  try { await runDownload(); } finally { globalThis.__eclipseFetch = real; store.openWriter = openWriter; }
  assert.equal(at, opusSize);
  assert.ok(most <= 4, `${most} parts in memory at once`);
});

test('a song that fails half-way is given up, a download with its final name is saved in one go', async () => {
  aborted.length = 0;
  opusShort = true;
  await runDownload();
  assert.deepEqual(aborted, ['/data/cache/abc.temp.webm']);
  opusShort = false;
  await new Promise((resolve, reject) => {
    const p = spawn('yt-dlp', ['-x', '-o', '/data/Downloads/Artist - Song.%(ext)s', '--', 'https://www.youtube.com/watch?v=nac6B__nFl0']);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('failed'))));
  });
  assert.equal(written.get('/data/Downloads/Artist - Song.webm').length, opusSize);
});

test('iPhone: a stream that cannot be packed into .m4a is still saved as .aac', async () => {
  globalThis.__eclipsePlaysOpus = false;
  globalThis.__eclipsePacksAac = () => true;
  aborted.length = 0;
  try { await runDownload(); } finally { delete globalThis.__eclipsePacksAac; }
  assert.deepEqual([...written.keys()], ['/data/cache/abc.temp.aac']);
  assert.deepEqual(aborted, ['/data/cache/abc.temp.m4a']);
});

test('a better copy of a song that is here already is the Opus file or nothing', async () => {
  await runDownload(['-f', 'bestaudio[acodec=opus]']);
  assert.deepEqual([...written.keys()], ['/data/cache/abc.temp.webm']);
  written.clear();
  opusStatus = 403;
  await assert.rejects(runDownload(['-f', 'bestaudio[acodec=opus]']));
  await assert.rejects(runDownload(['-f', 'bestaudio[acodec=opus]']), /no Opus/);
  assert.equal(written.size, 0);
});
