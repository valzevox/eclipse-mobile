// Packs AAC frames (ADTS) into an .m4a while the song is still arriving.
// A raw .aac file carries no table of times: a player guesses its length and, on a seek, the place to go to from the
// bitrate (the guess was 2-7 s short on real songs), and the lyrics then follow a clock the music does not keep. The
// table of an MP4 gives every frame its exact time.
// Layout: ftyp, free (sizes of the first frames, see adtsHead), one mdat per piece, moov last, so the file can be
// written from start to end without holding the song in memory.
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const FRAME = 1024; // samples in an AAC frame
const HEAD_SECONDS = 12; // what the first mdat holds at least: enough to measure the silence at the start of a song
const HEAD_TAG = 'EAAC';

const text = (s) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n) => [(n >>> 8) & 255, n & 255];
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function join(list) {
  const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of list) { out.set(x, o); o += x.length; }
  return out;
}
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(type), body]); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts); // version 0

function frameAt(b, i) {
  if (i + 7 > b.length || b[i] !== 0xFF || (b[i + 1] & 0xF6) !== 0xF0) return null;
  const size = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
  const header = b[i + 1] & 1 ? 7 : 9;
  return size > header ? { size, header, profile: b[i + 2] >> 6, rate: (b[i + 2] >> 2) & 15, channels: ((b[i + 2] & 1) << 2) | (b[i + 3] >> 6), blocks: (b[i + 6] & 3) + 1 } : null;
}

// push(adts) and end() return the bytes to append to the file. Both throw on anything that is not plain ADTS: a song
// must never be saved with a part missing.
function createPacker() {
  let info = null;
  let rest = new Uint8Array(0);
  let held = []; // frames kept back until the first mdat is long enough
  let started = false;
  let at = 0;
  const sizes = [];
  const chunks = []; // { offset, frames }

  function flush() {
    const out = [];
    if (!started) {
      started = true;
      out.push(box('ftyp', text('M4A '), u32(0), text('M4A mp42isom')));
      const n = Math.min(held.length, 2000);
      out.push(box('free', text(HEAD_TAG), [info.profile, info.rate, info.channels, 0], u16(n), ...held.slice(0, n).map((f) => u16(f.length))));
      at = out[0].length + out[1].length;
    }
    if (held.length) {
      const mdat = box('mdat', ...held);
      chunks.push({ offset: at + 8, frames: held.length });
      for (const f of held) sizes.push(f.length);
      out.push(mdat);
      at += mdat.length;
      held = [];
    }
    return join(out);
  }

  function push(adts) {
    const b = rest.length ? join([rest, adts]) : adts;
    let i = 0;
    while (i + 7 <= b.length) {
      const f = frameAt(b, i);
      if (!f || f.blocks !== 1) throw new Error('not a plain AAC stream');
      if (!info) {
        if (!RATES[f.rate] || !f.channels) throw new Error('unknown AAC format');
        info = f;
      } else if (f.rate !== info.rate || f.channels !== info.channels || f.profile !== info.profile) throw new Error('the AAC format changes');
      if (i + f.size > b.length) break; // goes on in the next piece
      held.push(b.slice(i + f.header, i + f.size));
      i += f.size;
    }
    rest = b.slice(i);
    if (!info || (!started && held.length * FRAME / RATES[info.rate] < HEAD_SECONDS)) return new Uint8Array(0);
    return flush();
  }

  function end() {
    if (rest.length || !info) throw new Error('cut-off AAC stream');
    const last = flush();
    return join([last, moov()]);
  }

  function moov() {
    const rate = RATES[info.rate];
    const total = sizes.length * FRAME;
    const ms = Math.round(total * 1000 / rate);
    const matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
    const biggest = sizes.reduce((a, b) => Math.max(a, b), 0);
    const bytes = sizes.reduce((a, b) => a + b, 0);
    const average = Math.round(bytes * 8 * rate / total);
    const config = [((info.profile + 1) << 3) | (info.rate >> 1), ((info.rate & 1) << 7) | (info.channels << 3)];
    const decoder = [0x04, 13 + 2 + config.length, 0x40, 0x15, ...u32(biggest).slice(1), ...u32(Math.round(biggest * 8 * rate / FRAME)), ...u32(average), 0x05, config.length, ...config];
    const es = [...u16(1), 0, ...decoder, 0x06, 1, 2];
    const channels = info.channels === 7 ? 8 : info.channels;
    const mp4a = box('mp4a', [0, 0, 0, 0, 0, 0], u16(1), u32(0), u32(0), u16(channels), u16(16), u32(0), u32(rate * 65536), full('esds', 0, [0x03, es.length, ...es]));
    const runs = []; // chunks of the same number of frames in a row
    chunks.forEach((c, i) => { if (!i || chunks[i - 1].frames !== c.frames) runs.push([i + 1, c.frames, 1]); });
    const stsz = new Uint8Array(sizes.length * 4);
    sizes.forEach((n, i) => stsz.set(u32(n), i * 4));
    return box('moov',
      full('mvhd', 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), matrix, ...Array(6).fill(u32(0)), u32(2)),
      box('trak',
        full('tkhd', 7, u32(0), u32(0), u32(1), u32(0), u32(ms), u32(0), u32(0), u16(0), u16(0), u16(0x100), u16(0), matrix, u32(0), u32(0)),
        box('mdia',
          full('mdhd', 0, u32(0), u32(0), u32(rate), u32(total), u16(0x55C4), u16(0)),
          full('hdlr', 0, u32(0), text('soun'), u32(0), u32(0), u32(0), text('Sound'), [0]),
          box('minf',
            full('smhd', 0, u16(0), u16(0)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box('stbl',
              full('stsd', 0, u32(1), mp4a),
              full('stts', 0, u32(1), u32(sizes.length), u32(FRAME)),
              full('stsc', 0, u32(runs.length), ...runs.map((r) => r.flatMap(u32))),
              full('stsz', 0, u32(0), u32(sizes.length), stsz),
              full('stco', 0, u32(chunks.length), ...chunks.map((c) => u32(c.offset))))))));
  }

  return { push, end };
}

module.exports = { createPacker };
