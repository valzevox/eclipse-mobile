// AutoMix on phones: how one song goes over into the next. The overlap itself is the Crossfade's (a second player
// plays the old song's end, modules/eq-editor.js); this works out where it starts, how long it takes, how much silence
// the next song skips and how much faster or slower it starts. No DOM or audio here: modules/automix-ui.js measures
// and applies it, test/mix-plan.test.js runs this.
(function () {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const MAX_TEMPO = 0.06; // +-6%: more sounds wrong
  const WIN = 0.05; // seconds per loudness window

  function loudness(samples, rate) {
    const n = Math.max(1, Math.round(rate * WIN));
    const out = new Float32Array(Math.floor(samples.length / n));
    for (let w = 0; w < out.length; w++) {
      let e = 0;
      for (let i = w * n, to = i + n; i < to; i++) e += samples[i] * samples[i];
      out[w] = Math.sqrt(e / n);
    }
    return out;
  }
  const loudLevel = (rms) => { const s = Array.from(rms).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length * 0.9)] : 0; };

  // the last seconds of a song -> { silence: after the last sound, decay: from the last loud moment to the last sound }
  function readTail(samples, rate) {
    const rms = loudness(samples, rate);
    const ref = loudLevel(rms);
    if (!(ref > 0.001)) return null;
    let last = rms.length - 1;
    while (last > 0 && rms[last] < Math.max(0.001, ref * 0.01)) last--; // -40 dB: what is left can't be heard under the next song
    let loud = last;
    while (loud > 0 && rms[loud] < ref * 0.3) loud--;
    return { silence: (rms.length - 1 - last) * WIN, decay: (last - loud) * WIN };
  }

  // seconds of silence a song begins with
  function readHead(samples, rate) {
    const rms = loudness(samples, rate);
    const floor = Math.max(0.001, loudLevel(rms) * 0.01);
    const i = rms.findIndex((v) => v > floor);
    return i > 0 ? i * WIN : 0;
  }

  // beats per minute of some 30-60 s of a song: { bpm, confidence } (bpm null when there is no clear beat)
  function tempo(samples, rate) {
    const none = { bpm: null, confidence: 0 };
    const hop = Math.round(rate / 100);
    const n = Math.floor(samples.length / hop);
    if (n < 800) return none;
    // how much louder the bass, the middle and the top get from one hundredth of a second to the next
    const kLow = 1 - Math.exp(-2 * Math.PI * 150 / rate);
    const kMid = 1 - Math.exp(-2 * Math.PI * 1500 / rate);
    const onset = new Float32Array(n);
    let low = 0, mid = 0, p0 = 0, p1 = 0, p2 = 0;
    for (let f = 0; f < n; f++) {
      let a = 0, b = 0, c = 0;
      for (let i = f * hop, to = i + hop; i < to; i++) {
        const s = samples[i];
        low += (s - low) * kLow; mid += (s - mid) * kMid;
        a += low * low; b += (mid - low) * (mid - low); c += (s - mid) * (s - mid);
      }
      a = Math.log1p(1000 * a / hop); b = Math.log1p(1000 * b / hop); c = Math.log1p(1000 * c / hop);
      if (f) onset[f] = Math.max(0, a - p0) + Math.max(0, b - p1) + Math.max(0, c - p2);
      p0 = a; p1 = b; p2 = c;
    }
    let mean = 0;
    for (const v of onset) mean += v / n;
    let power = 0;
    for (let f = 0; f < n; f++) { onset[f] -= mean; power += onset[f] * onset[f] / n; }
    if (!(power > 1e-6)) return none;
    const fps = rate / hop;
    const maxLag = Math.min(n >> 1, Math.ceil(fps * 60 / 60 * 4) + 2);
    const ac = new Float32Array(maxLag + 1);
    for (let lag = 1; lag <= maxLag; lag++) {
      let s = 0;
      for (let f = 0; f + lag < n; f++) s += onset[f] * onset[f + lag];
      ac[lag] = s / (n - lag) / power;
    }
    const at = (x) => { const i = Math.floor(x); return i + 1 > maxLag ? 0 : ac[i] + (ac[i + 1] - ac[i]) * (x - i); };
    // a beat comes back after one, two and four beats; tempos near 120 are the likelier reading of the same pattern
    let best = 0, bestScore = -1;
    for (let bpm = 60; bpm <= 190; bpm += 0.25) {
      const lag = fps * 60 / bpm;
      const raw = (at(lag) + at(2 * lag) + at(4 * lag)) / 3;
      const score = raw * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
      if (score > bestScore) { bestScore = score; best = bpm; }
    }
    const confidence = clamp(bestScore, 0, 1);
    return confidence < 0.08 ? { bpm: null, confidence } : { bpm: Math.round(best * 2) / 2, confidence };
  }

  // playback speed for the next song so that its beat goes like this one's (half and double time count as the same
  // beat); 1 when they are too far apart
  function tempoRatio(bpm, nextBpm) {
    if (!(bpm > 0) || !(nextBpm > 0)) return 1;
    let best = 1, diff = Infinity;
    for (const m of [0.5, 1, 2]) {
      const r = bpm / (nextBpm * m);
      if (Math.abs(r - 1) < diff) { diff = Math.abs(r - 1); best = r; }
    }
    return diff <= MAX_TEMPO ? best : 1;
  }

  // whole bars (4 beats) that take 4 to 10 seconds, as close to 6.5 as they come; 6 s without a beat
  function barsLength(bpm) {
    if (!(bpm > 0)) return 6;
    const bar = 240 / bpm;
    let best = 0;
    for (let k = 1; k * bar <= 10; k++) if (k * bar >= 4 && (!best || Math.abs(k * bar - 6.5) < Math.abs(best - 6.5))) best = k * bar;
    return best || 6;
  }

  // info: { duration, tail, bpm, nextBpm, nextHead, lastLine, fixed, matchTempo } ->
  // { end: the old song's last sound, length: seconds the two overlap, skip: where the next song starts, rate }
  // Only silence is left out: the old song always plays to its last sound.
  function plan(info) {
    const dur = Number(info.duration) || 0;
    const tail = info.tail;
    const end = tail && tail.silence > 0.2 && tail.silence < dur / 4 ? dur - tail.silence : dur;
    let length = info.fixed > 0 ? info.fixed : barsLength(info.bpm);
    if (!(info.fixed > 0)) {
      // a song that dies away by itself: the next one comes in while it does
      if (tail && tail.decay > length) length = Math.min(12, tail.decay);
      // two voices at once are a mess: wait for the last line to be sung (~3.5 s), as long as 2.5 s are left
      const sung = Number(info.lastLine) > 0 ? Number(info.lastLine) + 3.5 : 0;
      if (sung > end - length) length = Math.max(2.5, end - sung);
    }
    length = Math.min(length, 15, end / 3);
    const head = Number(info.nextHead) || 0;
    return {
      end, length,
      skip: head > 0.3 && head < 20 ? head - 0.1 : 0,
      rate: info.matchTempo ? tempoRatio(info.bpm, info.nextBpm) : 1,
    };
  }

  // songs of one album played in order belong together as they are. Songs often carry no album: the same cover and
  // artist say it too
  function sameAlbum(a, b) {
    if (!a || !b) return false;
    const name = (t) => String(t.album && t.album.name || t.album || '').trim().toLowerCase();
    if (name(a) && name(b)) return name(a) === name(b);
    return !!a.thumbnail && a.thumbnail === b.thumbnail && !!a.artist && a.artist === b.artist;
  }

  // the first whole AAC (ADTS) frame: three in a row whose lengths lead from one to the next
  function adtsStart(b) {
    const len = (i) => i + 7 <= b.length && b[i] === 0xFF && (b[i + 1] & 0xF6) === 0xF0 ? ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5) : 0;
    for (let i = 0; i + 7 <= b.length; i++) {
      const a = len(i);
      if (a < 8) continue;
      const c = len(i + a);
      if (c >= 8 && len(i + a + c) >= 8) return i;
    }
    return -1;
  }

  // How long an AAC (ADTS) file really is, from its frames: the file says nothing about it, and the browser's guess
  // (duration) comes out seconds short. 0 for other files.
  function adtsSeconds(b) {
    let i = adtsStart(b.subarray(0, 8192));
    if (i < 0) return 0;
    const rate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000][(b[i + 2] >> 2) & 15];
    if (!rate) return 0;
    let frames = 0;
    while (i + 7 <= b.length) {
      const len = b[i] === 0xFF && (b[i + 1] & 0xF6) === 0xF0 ? ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5) : 0;
      if (len < 8) { // something between two frames
        const on = adtsStart(b.subarray(i + 1));
        if (on < 0) break;
        i += 1 + on;
        continue;
      }
      frames += (b[i + 6] & 3) + 1;
      i += len;
    }
    return frames * 1024 / rate;
  }

  // The last bytes of a song as a file that can be decoded. AAC: from its first whole frame. WebM/Opus: the header
  // (from the start of the file) goes in front of the first whole cluster. null for anything else.
  function joinTail(head, tail) {
    if (head && tail && adtsStart(head.subarray(0, 8192)) >= 0) {
      const at = adtsStart(tail);
      return at < 0 ? null : tail.slice(at);
    }
    const cluster = (b) => { for (let i = 0; i + 4 <= b.length; i++) if (b[i] === 0x1F && b[i + 1] === 0x43 && b[i + 2] === 0xB6 && b[i + 3] === 0x75) return i; return -1; };
    if (!head || !tail || head[0] !== 0x1A || head[1] !== 0x45) return null;
    const h = cluster(head), t = cluster(tail);
    if (h < 0 || t < 0) return null;
    const out = new Uint8Array(h + tail.length - t);
    out.set(head.subarray(0, h));
    out.set(tail.subarray(t), h);
    return out;
  }

  const api = { readTail, readHead, tempo, tempoRatio, barsLength, plan, sameAlbum, joinTail, adtsStart, adtsSeconds };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipseMix = api;
})();
