// A music video without sound behind the song. The song is the clock: it is never paused, moved or slowed for the
// picture. Pure rules (test/video-mode.test.js), used by features/video-mode.js.
(function (root) {
  'use strict';
  const JUMP_S = 2.5;  // further off than this: seek. Nearer: run faster or slower, nobody hears it, and a seek costs
  const CLOSE_S = 0.04; // a new decode (~0.5-1 s on a phone), which can chase the song forever
  const STEPS = 50;    // loudness readings a second

  // the second of the video that belongs to the song's second; offset = how much later the song starts in the video
  const targetOf = (songSec, offsetSec) => songSec + offsetSec;

  // what to do now: { seek } | { rate } | { hold: true } (the video has not begun yet, or is over)
  function follow({ song, video, offset = 0, rate = 1, length = 0, late = 0 }) {
    const want = targetOf(song, offset);
    if (want < 0) return { hold: true, seek: Math.abs(video) > 0.3 ? 0 : undefined };
    if (length > 0 && want >= length - 0.3) return { hold: true };
    const off = want - video;
    if (Math.abs(off) > JUMP_S) return { seek: want + Math.min(2, Math.max(0, late)) * rate };
    if (Math.abs(off) <= CLOSE_S) return { rate };
    return { rate: Math.round(rate * (1 + Math.max(-0.5, Math.min(0.6, off * 0.8))) * 100) / 100 };
  }

  // loudness curve, STEPS a second: log of the RMS minus its average over a second (mastering differs, the beat does not)
  function curve(samples, sampleRate) {
    const n = Math.floor(sampleRate / STEPS);
    const len = Math.floor(samples.length / n);
    const raw = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let k = i * n, e = k + n; k < e; k++) sum += samples[k] * samples[k];
      raw[i] = Math.log10(Math.sqrt(sum / n) + 1e-3);
    }
    const out = new Float32Array(len);
    const half = STEPS / 2;
    let sum = 0;
    let from = 0;
    let to = 0;
    for (let i = 0; i < len; i++) {
      while (to < len && to <= i + half) sum += raw[to++];
      while (from < i - half) sum -= raw[from++];
      out[i] = raw[i] - sum / (to - from);
    }
    return out;
  }

  const sumSq = (a, from, to) => { let n = 0; for (let i = from; i < to; i++) n += a[i] * a[i]; return n; };

  const score = (song, from, video, at, size) => {
    if (at < 0 || at + size > video.length) return 0;
    let dot = 0;
    let pp = 0;
    let vv = 0;
    for (let i = 0; i < size; i++) { const a = song[from + i]; const b = video[at + i]; dot += a * b; pp += a * a; vv += b * b; }
    return pp > 1e-2 && vv > 1e-2 ? dot / Math.sqrt(pp * vv) : 0;
  };
  // every two readings as one: looking there first is four times less work
  const half = (a) => Float32Array.from({ length: a.length >> 1 }, (_, i) => (a[2 * i] + a[2 * i + 1]) / 2);

  // the places in `video` where `song[from, from+size)` fits: [{ off (steps), score }], best first, 0.3 s apart
  function fits(song, video, song2, video2, from, size, most) {
    const n = size >> 1;
    const f = from >> 1;
    const last = video2.length - n;
    const pp = sumSq(song2, f, f + n);
    if (pp < 1e-2 || last < 0) return [];
    const scores = new Float32Array(last + 1);
    let vv = sumSq(video2, 0, n);
    for (let at = 0; at <= last; at++) {
      if (at) vv += video2[at + n - 1] ** 2 - video2[at - 1] ** 2;
      let dot = 0;
      for (let i = 0; i < n; i++) dot += song2[f + i] * video2[at + i];
      scores[at] = vv > 1e-2 ? dot / Math.sqrt(pp * vv) : 0;
    }
    const out = [];
    for (let tries = 0; tries < most; tries++) {
      let best = -1;
      for (let at = 0; at <= last; at++) if (scores[at] >= 0.5 && (best < 0 || scores[at] > scores[best])) best = at;
      if (best < 0) break;
      let top = { off: 0, score: 0 };
      for (let at = best * 2 - 3; at <= best * 2 + 3; at++) { const v = score(song, from, video, at, size); if (v > top.score) top = { off: at - from, score: v }; }
      if (top.score >= 0.6) out.push(top);
      scores.fill(0, Math.max(0, best - 8), Math.min(last + 1, best + 9));
    }
    return out;
  }

  // Where every part of the song is in the video: [[from (s of the song), offset (s)], ...], or null when the two do not
  // clearly fit. Music videos cut scenes in or leave verses out, and some run a little slower than the song (the offset
  // grows bit by bit). A chorus fits in several places, so the way through all parts counts, and it changes place only
  // when that fits clearly better.
  function findMap(song, video) {
    const size = 10 * STEPS;
    const hop = 5 * STEPS;
    const NONE = 0.6; // a part that fits nowhere
    const [song2, video2] = [half(song), half(video)];
    const rows = [];
    for (let from = 0; from + size <= song.length; from += hop) rows.push({ from, fits: [{ off: null, score: NONE }, ...fits(song, video, song2, video2, from, size, 6)] });
    if (rows.length < 4) return null;
    const near = (a, b) => Math.abs(a - b) <= 5;
    let before = [];
    for (const row of rows) {
      for (const f of row.fits) {
        f.sum = f.score;
        f.prev = null;
        f.place = f.off; // where the song goes on after a part that fits nowhere
        let best = -Infinity;
        for (const b of before) {
          const moved = f.off !== null && b.place !== null && !near(f.off, b.place);
          const v = b.sum - (moved ? (f.off < b.place ? 1 : 0.6) : 0);
          if (v > best) { best = v; f.prev = b; }
        }
        if (f.prev) { f.sum += best; if (f.off === null) f.place = f.prev.place; }
      }
      before = row.fits;
    }
    let end = before.reduce((a, b) => (b.sum > a.sum ? b : a));
    const way = [];
    for (let k = rows.length - 1; end; end = end.prev, k--) if (end.off !== null) way.unshift({ from: rows[k].from, off: end.off, score: end.score });
    const good = way.filter((w) => w.score >= 0.75).length;
    if (good < 4 || good < rows.length * 0.35) return null;
    const map = [];
    way.forEach((w, i) => {
      const p = way[i - 1];
      if (!p) { map.push([0, w.off / STEPS]); return; }
      if (p.off === w.off) return;
      if (near(p.off, w.off)) { map.push([(w.from + size / 2) / STEPS, w.off / STEPS]); return; }
      // the exact moment of the cut: up to it the old place fits better, after it the new one
      const at = (off, k) => (k + off >= 0 && k + off < video.length ? song[k] * video[k + off] - video[k + off] ** 2 / 2 : -0.5);
      let sum = 0;
      let best = -Infinity;
      let cut = w.from;
      for (let k = p.from; k < w.from + size; k++) {
        if (sum > best) { best = sum; cut = k; }
        sum += at(p.off, k) - at(w.off, k);
      }
      while (map.length > 1 && map[map.length - 1][0] >= cut / STEPS) map.pop();
      map.push([cut / STEPS, w.off / STEPS]);
    });
    return map;
  }
  const offsetAt = (map, sec) => { let o = 0; for (const [from, off] of map || []) { if (from > sec && from > 0) break; o = off; } return o; };

  // the height to ask for: 'auto' depends on the connection and the phone's memory
  function heightFor({ want = 'auto', type = '', memory = 0, perf = false }) {
    const n = Number(want);
    if (n > 0) return n;
    if (perf) return 240;
    if (memory > 0 && memory <= 3) return 360;
    return type === 'cellular' ? 360 : 480;
  }

  // YouTube's sound-only pieces are AAC frames behind an ID3 tag
  function stripTag(b) {
    let p = 0;
    while (b[p] === 0x49 && b[p + 1] === 0x44 && b[p + 2] === 0x33) p += 10 + ((b[p + 6] << 21) | (b[p + 7] << 14) | (b[p + 8] << 7) | b[p + 9]) + (b[p + 5] & 0x10 ? 10 : 0);
    return b.subarray(p);
  }

  const api = { stripTag, follow, targetOf, curve, findMap, offsetAt, heightFor, STEPS, JUMP_S };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EclipseMvSync = api;
  // also run as a worker: comparing takes a second or two of work, which would hold up the page
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = (e) => root.postMessage(findMap(e.data.song, e.data.video));
  }
})(typeof window !== 'undefined' ? window : globalThis);
