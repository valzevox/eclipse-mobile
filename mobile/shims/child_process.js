// `child_process.spawn` for the iOS build. iOS can't run processes; the only thing server.js spawns
// is yt-dlp, so this emulates the yt-dlp invocations it makes on top of the in-app extractor.
const { EventEmitter } = require('events');
const fs = require('./fs');
const store = require('./store');
const ex = require('../extract');
const { segmentsToAac, stripId3 } = require('../ts2aac');
const { createPacker } = require('../aac-mp4');
const { enforceCacheLimit } = require('../cache-limit');

function fakeProcess(work) {
  const p = new EventEmitter();
  p.stdout = new EventEmitter();
  p.stderr = new EventEmitter();
  let killed = false;
  const ac = new AbortController();
  // like a killed process: stop the work and report the exit right away (server.js cleans up on 'close')
  p.kill = () => { if (killed) return; killed = true; ac.abort(); setTimeout(() => p.emit('close', null), 0); };
  setTimeout(async () => {
    try {
      const out = await work(ac.signal);
      if (killed) return;
      if (out) p.stdout.emit('data', out);
      p.emit('close', 0);
    } catch (e) {
      if (killed) return;
      p.stderr.emit('data', `ERROR: ${e && e.message || e}`);
      p.emit('close', 1);
    }
  }, 0);
  return p;
}

const opt = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

async function searchJson(target, limit) {
  let entries;
  let m = target.match(/^(yt|sc)search(\d*):(.*)$/);
  if (m) {
    const n = Number(m[2]) || limit || 20;
    entries = m[1] === 'sc' ? await ex.soundcloudSearch(m[3], n) : await ex.youtubeSearch(m[3], n);
  } else if ((m = target.match(/music\.youtube\.com\/search\?q=([^#&]+)/))) {
    entries = await ex.ytMusicSearch(decodeURIComponent(m[1].replace(/\+/g, ' ')), limit || 20);
  } else if (/^https?:\/\//.test(target)) {
    // playlist / album / set link (link import)
    const pl = await ex.playlist(target, limit || 500);
    return JSON.stringify({ title: pl.title, entries: pl.entries });
  } else {
    throw new Error(`unsupported search target ${target}`);
  }
  return JSON.stringify({ entries });
}

// Joins downloaded HLS segments into one playable file:
//  'aac'  (default, YouTube): packed audio / MPEG-TS → raw ADTS .aac
//  'mp3'  (SoundCloud): MP3 segments, ID3 tags stripped, frames appended → .mp3
//  'fmp4' (SoundCloud): init segment + moof/mdat fragments appended → fragmented .m4a
function joinSegments(parts, container) {
  if (container === 'aac' || !container) return segmentsToAac(parts);
  return concat(container === 'mp3' ? parts.map(stripId3) : parts);
}

function concat(pieces) {
  const out = new Uint8Array(pieces.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of pieces) { out.set(x, o); o += x.length; }
  return out;
}

// Where a song being fetched goes. The song cache downloads to "<id>.temp.<ext>" and renames it when it is whole, so that
// one is written as the parts arrive; any other name would look like a finished song half-way, so it is saved in one go.
function songWriter(out) {
  if (/\.temp\.\w+$/.test(out)) return store.openWriter(out);
  const parts = [];
  return {
    write: async (bytes) => { parts.push(bytes); },
    close: async () => { const all = concat(parts); await store.writeBytes(out, all); return all.length; },
    abort: async () => {},
  };
}

// Fetches the URLs into one file; `size` (when known) is checked, so a cut-off song is not kept. Returns the file's size.
async function saveParts(urls, headers, signal, out, { convert = (x) => x, end, size } = {}) {
  const file = songWriter(out);
  try {
    let got = 0;
    await fetchInOrder(urls, headers, signal, (part) => { const bytes = convert(part); got += bytes.length; return file.write(bytes); });
    if (end) await file.write(end());
    if (size !== undefined && got !== size) throw new Error(`incomplete download: ${got} of ${size} bytes`);
    if (signal && signal.aborted) throw new Error('download cancelled');
    return await file.close();
  } catch (e) {
    await file.abort();
    throw e;
  }
}

// Fetches every segment of an HLS media playlist and joins them into one file.
async function downloadHls(playlistUrl, headers, signal, container, out, packed) {
  const m3u = await (await globalThis.__eclipseFetch(playlistUrl, { headers, signal })).text();
  const lines = m3u.split('\n').map((l) => l.trim());
  const key = lines.find((l) => l.startsWith('#EXT-X-KEY') && !/METHOD=NONE/.test(l));
  if (key) throw new Error('this song is only available encrypted (DRM)');
  const urls = lines.filter((l) => l && !l.startsWith('#')).map((l) => new URL(l, playlistUrl).href);
  // fragmented MP4 needs its init segment (EXT-X-MAP) in front of the first fragment
  const map = lines.map((l) => l.startsWith('#EXT-X-MAP') && (l.match(/URI="([^"]+)"/) || [])[1]).find(Boolean);
  if (map) urls.unshift(new URL(map, playlistUrl).href);
  if (!urls.length) throw new Error('empty HLS playlist');
  if (packed) {
    const packer = createPacker();
    return saveParts(urls, headers, signal, out, { convert: (seg) => packer.push(joinSegments([seg], container)), end: packer.end });
  }
  return saveParts(urls, headers, signal, out, { convert: (seg) => joinSegments([seg], container) });
}

// Fetches every URL (4 at a time) and hands their bodies to sink() in order. A worker keeps its part until its turn, so
// no more than 4 parts are ever in memory (whole songs used to be held, more than once: two or three at a time while
// the next ones are fetched ahead).
async function fetchInOrder(urls, headers, signal, sink) {
  let next = 0;
  let turn = Promise.resolve(); // the parts before the one being handed out are written
  // once one segment has failed for good (or the download was cancelled) the other workers stop too,
  // instead of fetching the rest of a song that can't be finished
  let failed = null;
  const worker = async () => {
    while (next < urls.length && !failed) {
      if (signal && signal.aborted) throw (failed = new Error('download cancelled'));
      const i = next++;
      const before = turn;
      let written;
      turn = new Promise((res) => { written = res; });
      try {
        const part = await fetchPart(urls[i], i, headers, signal, () => failed);
        await before;
        if (failed) return;
        await sink(part);
      } catch (e) {
        throw (failed = failed || e);
      } finally { written(); }
    }
  };
  // all of them have stopped before the file is given up: nothing may write to it after that
  const ends = await Promise.allSettled(Array.from({ length: Math.min(4, urls.length) }, worker));
  if (failed || ends.some((x) => x.status === 'rejected')) throw failed;
}

async function fetchPart(url, i, headers, signal, givenUp) {
  // a flaky segment shouldn't sink the whole song: retry it a couple of times with a short backoff
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await globalThis.__eclipseFetch(url, { headers, signal });
      if (!r.ok) throw Object.assign(new Error(`segment ${i} failed: ${r.status}`), { status: r.status });
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      // a 403/404 won't change on retry
      if (attempt >= 2 || givenUp() || (signal && signal.aborted) || (e.status >= 400 && e.status < 500)) throw e;
      await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
    }
  }
}

// A googlevideo file in 1 MiB ranges (like yt-dlp: long single requests get throttled or cut off),
// checked to have arrived whole.
function downloadRanges(url, headers, signal, size, out) {
  const step = 1 << 20;
  const urls = [];
  for (let a = 0; a < size; a += step) urls.push(`${url}&range=${a}-${Math.min(size, a + step) - 1}`);
  return saveParts(urls, headers, signal, out, { size });
}

// Android plays Opus (WebM) natively; set by bridge.js. iOS keeps the AAC stream.
const playsOpus = () => !!globalThis.__eclipsePlaysOpus;
// On some networks YouTube marks the Opus links it hands the phone (pcm2cms) and refuses (403) every range after the
// first MiB, while the HLS AAC segments still download. Every song then downloaded part of the Opus file, failed and
// started again on AAC. After such a refusal the Opus file is not tried again for a while.
const OPUS_REFUSED_MS = 30 * 60 * 1000;
let opusRefusedAt = 0;
const opusRefused = () => Date.now() - opusRefusedAt < OPUS_REFUSED_MS;

async function download(args, target, signal) {
  const audio = await ex.resolveAudio(target);
  if (signal && signal.aborted) throw new Error('download cancelled');
  const template = opt(args, '-o');
  // yt-dlp templates: the user-facing download keeps the real container (no ffmpeg on iOS to convert)
  const named = (ext) => (template.includes('%(ext)s') ? template.replace('%(ext)s', ext) : template);
  let out = named(audio.ext);
  let size;
  // full-quality Opus when the extractor found it; any failure falls back to the stream below
  // a song fetched ahead asks for ~128 kbps (-f bestaudio[abr<=130]): the AAC stream (itag 234, 128 kbps), not the Opus file
  const capped = /abr<=\d+/.test(opt(args, '-f') || '');
  // a better copy of a song that is here already as AAC: only the Opus file is worth it
  const opusOnly = /acodec=opus/.test(opt(args, '-f') || '');
  if (opusOnly && !(audio.opus && playsOpus() && !opusRefused())) throw new Error('no Opus file to be had');
  const opus = !capped && audio.opus && playsOpus() && !opusRefused() ? await downloadRanges(audio.opus.url, audio.headers, signal, audio.opus.size, named('webm')).catch((e) => {
    if (signal && signal.aborted) throw e;
    if (e && e.status === 403) opusRefusedAt = Date.now();
    if (opusOnly) throw e;
    console.warn('[eclipse] Opus download failed, using AAC', e && e.message);
    return null;
  }) : null;
  if (opus) {
    out = named('webm');
    size = opus;
  } else if (audio.kind === 'hls') {
    // iPhone: as .m4a, which tells the player the exact time (aac-mp4.js); set by bridge.js
    const packs = (audio.container || 'aac') === 'aac' && !!globalThis.__eclipsePacksAac && globalThis.__eclipsePacksAac();
    if (packs) {
      size = await downloadHls(audio.url, audio.headers, signal, audio.container, named('m4a'), true).catch((e) => {
        // a refused or lost segment fails the same way below; only a stream that can't be packed is worth another go
        if ((signal && signal.aborted) || !/AAC/.test(e && e.message)) throw e;
        console.warn('[eclipse] saved as plain AAC', e.message);
        return null;
      });
    }
    if (size) out = named('m4a');
    else size = await downloadHls(audio.url, audio.headers, signal, audio.container, out);
  } else {
    size = await store.download(audio.url, out, audio.headers || { 'User-Agent': 'Mozilla/5.0' });
  }
  fs._register(out, size);
  enforceCacheLimit();
  return '';
}

function spawn(bin, args) {
  args = args || [];
  // yt-dlp takes the target anywhere: server.js puts search terms first and URLs last
  const target = [...args].reverse().find((a) => /^(yt|sc)search\d*:|^https?:\/\//.test(a)) || args[args.length - 1];
  const limit = Number(opt(args, '--playlist-end')) || undefined;

  if (args.includes('-g')) return fakeProcess(async () => `${(await ex.resolveAudio(target)).url}\n`);
  if (args.includes('--dump-single-json') || args.includes('-J')) return fakeProcess(() => searchJson(target, limit));
  if (args.includes('--print')) return fakeProcess(async () => `${(await ex.resolveAudio(target)).artist || 'NA'}\n`);
  if (args.includes('-x')) return fakeProcess((signal) => download(args, target, signal));
  return fakeProcess(async () => { throw new Error(`unsupported yt-dlp call: ${args.join(' ')}`); });
}

module.exports = { joinSegments, _download: download, spawn, _opusRefused: opusRefused, _resetOpusRefused: () => { opusRefusedAt = 0; }, execFile: () => { throw new Error('execFile is not available on iOS'); } };
