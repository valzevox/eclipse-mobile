// AutoMix on phones: measures the song playing and the next one, and tells the Crossfade (modules/eq-editor.js) where
// to start, how long to take and how fast the next song begins. The rules are in audio/mix-plan.js. The desktop's
// two-deck engine (automix/automix-dj.js) is not used: it needs the song to play through Web Audio, which phones stop
// in the background.

const MIX_RATE = 11025; // samples per second are plenty for a beat, and take a tenth of the memory
const mixMeasured = new Map(); // song -> { bpm, head, tail }, for as long as the app runs
const mixLengths = new Map(); // address of an AAC file -> its real length in seconds (0: take the player's)
const mix = { token: -1, busy: false, next: null, now: null, after: null, start: null, easing: 0, retryAt: 0 };

const mixSetting = (key, fallback) => { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; };
const autoMixOn = () => mixSetting('eclipse_automix', false) && elementVolumeWorks();
const mixTempoOn = () => localStorage.getItem('eclipse_automix_mode') !== 'equal_power';

// the song playNext() goes on to
function mixNextTrack() {
  const q = state.queue || [];
  if (offlineNow()) return (offlineNextSong() || {}).track || null;
  if (state.isShuffle) return planShuffleNext();
  return q.slice(state.queueIndex + 1).find((t) => !isBlocked(t)) || (state.repeatMode === 'all' ? q.find((t) => !isBlocked(t)) : null) || null;
}

async function mixBytes(src, from, max) {
  const res = await fetch(src, { headers: { Range: `bytes=${from}-${from + max - 1}` } });
  if (!res.ok || !res.body) return null;
  // some of the servers behind a song's address send everything after `from`: stop reading once it's enough
  const reader = res.body.getReader();
  const out = new Uint8Array(max);
  let at = 0;
  let skip = res.status === 206 ? 0 : from; // /api/local-track sends the whole file whatever is asked
  while (at < max) {
    const { done, value } = await reader.read();
    if (done) break;
    const late = Math.min(skip, value.length);
    skip -= late;
    const part = value.subarray(late, late + max - at);
    out.set(part, at);
    at += part.length;
  }
  try { reader.cancel(); } catch (e) {}
  return { bytes: out.slice(0, at), size: Number(res.status === 206 ? String(res.headers.get('content-range') || '').split('/')[1] : res.headers.get('content-length')) || 0 };
}

async function mixDecode(bytes) {
  const d = await new OfflineAudioContext(1, MIX_RATE, MIX_RATE).decodeAudioData(bytes.slice().buffer);
  return d.getChannelData(0);
}

// an AAC file's real length, for the Crossfade too: the player says 4-7 s less, and the song was cut off there
const mixLengthJobs = new Map();
function mixMeasureLength(src) {
  if (!mixLengthJobs.has(src)) mixLengthJobs.set(src, mixCountLength(src).finally(() => mixLengthJobs.delete(src)));
  return mixLengthJobs.get(src);
}

async function mixCountLength(src) {
  if (mixLengths.has(src)) return;
  if (mixLengths.size > 100) mixLengths.clear();
  mixLengths.set(src, 0);
  try {
    const head = await mixBytes(src, 0, 8192);
    if (!head || !(head.size > 0) || head.size > 40e6 || window.EclipseMix.adtsStart(head.bytes) < 0) return;
    const all = await mixBytes(src, 0, head.size);
    if (all) mixLengths.set(src, window.EclipseMix.adtsSeconds(all.bytes));
  } catch (e) {}
}

// where the song really ends
function mixSongEnd(dur) {
  const real = mixLengths.get(el.nativeAudio.currentSrc) || 0;
  return real > dur && real < dur * 1.15 ? real : dur;
}

// only songs on the phone are measured: reading must not cost a download of its own
const onPhone = (src) => /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(src || '');

// what can't be measured stays null, and the plan does without it
async function mixMeasure(track, src, wantTail) {
  const M = window.EclipseMix;
  const key = getTrackCanonicalId(track);
  const known = mixMeasured.get(key) || { bpm: null, head: 0, headDone: false, tail: null, tailDone: false };
  if (known.headDone && (known.tailDone || !wantTail)) return known;
  let head = null;
  try { head = await mixBytes(src, 0, known.headDone ? 65536 : 786432); } catch (e) {}
  if (head && !known.headDone) {
    try {
      const pcm = await mixDecode(head.bytes);
      known.bpm = M.tempo(pcm, MIX_RATE).bpm;
      known.head = M.readHead(pcm, MIX_RATE);
      known.headDone = true;
    } catch (e) {}
  }
  if (head && wantTail && !known.tailDone) {
    known.tailDone = true;
    try {
      const end = head.size > 600000 ? await mixBytes(src, head.size - 524288, 524288) : null;
      const file = end && M.joinTail(head.bytes, end.bytes);
      if (file) known.tail = M.readTail(await mixDecode(file), MIX_RATE);
    } catch (e) {}
  }
  if (mixMeasured.size > 200) mixMeasured.clear();
  mixMeasured.set(key, known);
  return known;
}

async function mixNextSource(track) {
  if (track.platform === 'facebook') return ''; // streams from its own link, never through stream-info
  if (track.platform === 'local') return tokenUrl(`http://127.0.0.1:${state.serverPort}/api/library-file?id=${encodeURIComponent(track.id)}`);
  const m = await resolveAudioMatch(track).catch(() => null);
  const id = (m && m.id) || track.id || '';
  const url = m && m.url ? m.url : track.url || '';
  const r = await fetch(`http://127.0.0.1:${state.serverPort}/api/stream-info?url=${encodeURIComponent(url)}&id=${encodeURIComponent(id)}&platform=${track.platform || state.platform}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}&duration=${encodeURIComponent(track.duration || 0)}&next=1`);
  const d = await r.json();
  // only a song that is on the phone already: measuring must not cost a download of its own
  return d && d.success && d.isLocal ? d.streamUrl : '';
}

// called on timeupdate: measures once the song is half over (the next one is being downloaded by then) and again when
// another song has become the next one
function mixPrepare(cur, dur) {
  if (mix.busy || !(dur > 30) || (cur < dur * 0.5 && dur - cur > 60)) return;
  const playing = el.nativeAudio.currentSrc;
  if ((autoMixOn() || crossfadeSeconds() > 0) && canOverlap(el.nativeAudio) && onPhone(playing) && !mixLengths.has(playing)) mixMeasureLength(playing);
  if (!autoMixOn()) return;
  const token = state.loadToken;
  const next = mixNextTrack();
  // the next song may not be on the phone yet: look again every 10 s until it is
  if (!next || (mix.token === token && mix.next === next && (mix.after || Date.now() < mix.retryAt))) return;
  const track = state.currentTrack;
  const src = el.nativeAudio.currentSrc;
  if (!track || !onPhone(src)) return;
  mix.busy = true;
  (async () => {
    try {
      const now = await mixMeasure(track, src, true);
      let after = null;
      try {
        const nextSrc = mixMeasured.get(getTrackCanonicalId(next)) ? 'known' : await mixNextSource(next);
        if (nextSrc) after = await mixMeasure(next, nextSrc, false);
      } catch (e) {}
      if (state.loadToken === token) Object.assign(mix, { token, next, now, after, retryAt: Date.now() + 10000 });
    } finally {
      mix.busy = false;
      updateAutoMixUI();
    }
  })();
}

// where the Crossfade takes over: { length (0: not at all), end, skip, rate, next }. Without AutoMix it is the
// Crossfade slider and the end of the song
function mixWindow(hardEnd, trimmed) {
  if (!autoMixOn()) return { length: crossfadeSeconds(), end: hardEnd, skip: 0, rate: 1, next: null };
  const next = mixNextTrack();
  const none = { length: 0, end: hardEnd, skip: 0, rate: 1, next };
  if (mixSetting('eclipse_automix_skip_album', true) && !state.isShuffle && window.EclipseMix.sameAlbum(state.currentTrack, next)) return none;
  const ready = mix.token === state.loadToken;
  const now = ready ? mix.now : null;
  const after = ready && mix.next === next ? mix.after : null;
  const lines = (state.syncedLyrics || []).filter((l) => l.time > 0 && String(l.text || '').trim());
  const speed = audioEngine && audioEngine.playbackFor ? audioEngine.playbackFor() : null;
  return {
    next,
    ...window.EclipseMix.plan({
      duration: hardEnd,
      tail: trimmed || !now ? null : now.tail,
      bpm: now && now.bpm,
      nextBpm: after && after.bpm,
      nextHead: after && after.head,
      lastLine: lines.length ? lines[lines.length - 1].time : 0,
      fixed: mixSetting('eclipse_automix_auto', true) ? 0 : crossfadeSeconds() || 6,
      matchTempo: mixTempoOn() && !!(speed && speed.preservePitch), // otherwise the song would also change key
    }),
  };
}

// the Crossfade is about to call playNext(): how the next song starts
function mixHandOver(win) {
  mixStopEasing();
  if (!win || !win.next) return;
  mix.start = win.skip > 0 ? { track: win.next, at: win.skip } : null;
  mix.ratePending = win.rate !== 1 ? { track: win.next, rate: win.rate } : null;
}

function setMixRate(rate) {
  if (!audioEngine) return;
  audioEngine.mixRate = rate;
  const a = el.nativeAudio;
  const want = audioEngine.playbackFor().rate;
  a.defaultPlaybackRate = want;
  if (Math.abs(a.playbackRate - want) > 0.0005) a.playbackRate = want;
}

function mixStopEasing() {
  clearInterval(mix.easing);
  mix.easing = 0;
  mix.start = null;
  mix.ratePending = null;
  if (audioEngine && audioEngine.mixRate && audioEngine.mixRate !== 1) setMixRate(1);
}

// after playNext(): a different song than planned (the queue changed at the last moment) starts as it is
function mixStarted() {
  const p = mix.ratePending;
  mix.ratePending = null;
  if (mix.start && mix.start.track !== state.currentTrack) mix.start = null;
  if (!p || p.track !== state.currentTrack) return;
  setMixRate(p.rate);
  // back to its own speed over 12 s of the song, once the old one is gone
  const token = state.loadToken;
  let from = null;
  mix.easing = setInterval(() => {
    if (token !== state.loadToken) { mixStopEasing(); return; }
    const a = el.nativeAudio;
    if (a.paused || xfade.tail || xfade.handingOver) return;
    if (from === null) from = a.currentTime;
    const k = (a.currentTime - from) / 12;
    if (k < 0 || k >= 1) { clearInterval(mix.easing); mix.easing = 0; setMixRate(1); return; }
    setMixRate(p.rate + (1 - p.rate) * k);
  }, 400);
}

function updateAutoMixUI() {
  const on = mixSetting('eclipse_automix', false);
  const auto = mixSetting('eclipse_automix_auto', true);
  const flag = (id, v) => { const b = document.getElementById(id); if (b) { b.classList.toggle('active', v); b.setAttribute('aria-pressed', String(v)); } };
  flag('toggle-automix', on);
  flag('toggle-automix-auto', auto);
  flag('toggle-automix-skip-album', mixSetting('eclipse_automix_skip_album', true));
  const more = document.getElementById('automix-more');
  if (more) more.hidden = !on;
  const tempoOn = mixTempoOn();
  document.querySelectorAll('[data-automix-mode]').forEach((b) => {
    const mine = (b.dataset.automixMode === 'tempo_synced') === tempoOn;
    b.classList.toggle('active', mine);
    b.setAttribute('aria-pressed', String(mine));
  });
  const slider = document.getElementById('slider-crossfade');
  const val = document.getElementById('val-crossfade');
  if (slider) {
    slider.disabled = on && auto;
    const item = slider.closest('.setting-item');
    if (item) item.classList.toggle('automix-owns', on && auto);
  }
  if (val && slider) val.textContent = on && auto ? T('AutoMix') : Number(slider.value) > 0 ? `${slider.value}s` : T('Off');
  const status = document.getElementById('automix-status');
  if (!status) return;
  const dur = el.nativeAudio ? el.nativeAudio.duration : 0;
  let text = T('The next mix is worked out in the second half of a song.');
  if (on && dur > 0 && mix.token === state.loadToken && mix.next) {
    const w = mixWindow(mixSongEnd(dur), false);
    if (!w.next) text = T('This is the last song of the queue.');
    else if (!w.length) text = T('Same album: the next song follows without a mix.');
    else {
      text = Tf('Next: {0}, mixed over {1} s', w.next.title || '', w.length.toFixed(1));
      if (mix.now && mix.now.bpm && mix.after && mix.after.bpm) text += ` · ${mix.now.bpm} → ${mix.after.bpm} BPM${w.rate !== 1 ? ` (${w.rate > 1 ? '+' : ''}${((w.rate - 1) * 100).toFixed(1)}%)` : ''}`;
    }
  }
  status.textContent = text;
}

function wireAutoMix() {
  const card = document.getElementById('setting-automix');
  if (!card) return;
  if (!elementVolumeWorks()) { card.hidden = true; return; } // iPhones: a page can't change a song's volume there
  const changed = () => { dropCrossfadePrep(); updateAutoMixUI(); };
  const flip = (id, key, fallback) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => {
      const v = !mixSetting(key, fallback);
      localStorage.setItem(key, v ? '1' : '0');
      if (key === 'eclipse_automix_auto' && !v && !crossfadeSeconds()) {
        localStorage.setItem('eclipse_crossfade', '6');
        const s = document.getElementById('slider-crossfade');
        if (s) s.value = 6;
      }
      changed();
    });
  };
  flip('toggle-automix', 'eclipse_automix', false);
  flip('toggle-automix-auto', 'eclipse_automix_auto', true);
  flip('toggle-automix-skip-album', 'eclipse_automix_skip_album', true);
  document.querySelectorAll('[data-automix-mode]').forEach((b) => b.addEventListener('click', () => {
    localStorage.setItem('eclipse_automix_mode', b.dataset.automixMode);
    changed();
  }));
  // the next song skips its silence as soon as it can be moved
  el.nativeAudio.addEventListener('loadedmetadata', () => {
    const s = mix.start;
    if (!s) return;
    mix.start = null;
    if (s.track === state.currentTrack && el.nativeAudio.currentTime < s.at) el.nativeAudio.currentTime = s.at;
  });
  window.addEventListener('eclipse:track', updateAutoMixUI);
  window.addEventListener('eclipse:i18n', updateAutoMixUI);
  updateAutoMixUI();
}
