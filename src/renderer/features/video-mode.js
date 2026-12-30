// Song | MV: the song's music video behind its own sound. The song always plays on as it is (lyrics, equalizer, sleep
// timer, background playback); the picture follows it (mv/mv-sync.js). One <video>, moved to wherever it is seen: the
// video page, the fullscreen page, Now Playing, else a small window over the app (features/video-page.js draws those).
// Other recordings (live, covers) and a film's own sound play as a song of their own: { exactSound } on the track.
(function (root) {
  'use strict';
  const KEY = { on: 'eclipse_video_on', wifi: 'eclipse_video_wifi_only', pip: 'eclipse_video_pip', height: 'eclipse_video_quality', picks: 'eclipse_video_picks', offsets: 'eclipse_video_sound' };
  const MAX_SAVED = 300;
  const RELEASE_MS = 5000;     // out of sight: the decoder is let go
  const FIRST_FRAME_MS = 20000;
  const Sync = root.EclipseMvSync;

  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const readMap = (k) => { try { return JSON.parse(read(k) || '{}') || {}; } catch (e) { return {}; } };
  function saveIn(k, id, value) {
    const m = readMap(k);
    delete m[id];
    if (value !== undefined) m[id] = value;
    const ids = Object.keys(m);
    for (const old of ids.slice(0, Math.max(0, ids.length - MAX_SAVED))) delete m[old];
    write(k, JSON.stringify(m));
  }
  const songKey = (t) => (t ? `${String(t.title || '').toLowerCase()}|${String(t.artist || '').toLowerCase()}` : '');
  const trackKey = (t) => (t ? `${t.id || ''}|${songKey(t)}` : '');
  // a file of the user's own goes by the song it was matched with (modules/local-songs.js)
  const known = (t) => (t && t.platform === 'local' && root.localTwin ? root.localTwin(t) || t : t);
  const canHave = (song, t = known(song)) => !!t && !!t.title && !['local', 'facebook', 'tiktok'].includes(t.platform);
  const T = (s) => (root.EclipseI18n && root.EclipseI18n.T ? root.EclipseI18n.T(s) : s);

  const s = {
    want: false, key: '', track: null, list: [], auto: null, asked: false, asking: false,
    waiting: false, id: '', loading: false, showing: false, map: null, shift: 0, matched: '', // map: mv-sync.js findMap; '' | 'same' | 'found' | 'no'
    height: 0, heights: [], duration: 0, storyboard: null, tries: 0, dead: [], // dead: videos YouTube refused (age limit, made for children)
  };
  let engine = null;
  let turn = 0;           // one number per song and per video: late answers are dropped
  let releaseTimer = 0;
  let frameTimer = 0;
  let ticker = 0;
  let hostFor = null;     // set by video-page.js: () => element that shows the video now
  const core = () => root.EclipseCore;
  const conn = navigator.connection || null;
  // mv-busy from the tap on: the Canvas clip (features/canvas-bg.js) stops at once and comes back when the video is gone
  const tell = () => {
    document.body.classList.toggle('mv-busy', s.want && (s.waiting || s.asking || s.loading || s.showing));
    root.dispatchEvent(new Event('eclipse:video'));
  };
  const toast = (text, kind) => core().toast(T(text), kind || 'info');
  const isOn = () => read(KEY.on) !== '0';
  const wifiOnly = () => read(KEY.wifi) !== '0';
  const metered = () => !!conn && (conn.saveData === true || conn.type === 'cellular');
  const supported = () => !!root.EclipseMvEngine && root.EclipseMvEngine.supported();
  const height = () => Sync.heightFor({ want: read(KEY.height) || 'auto', type: conn && conn.type, memory: navigator.deviceMemory, perf: document.body.classList.contains('perf') });
  const get = async (path, params) => (await fetch(`${core().base()}${path}?${new URLSearchParams(params)}`)).json();
  const pickOf = (id) => s.list.find((v) => v.id === id) || null;
  // the recording that sounds: the official audio found for the song, else the song's own upload
  const soundId = (t) => (t && t.localId) || (t && t._playingAudio && t._playingAudio.id) || (t && t.id) || '';

  // ---------- which video ----------
  let asking = null;
  const askVersions = () => (asking = ask());
  async function ask() {
    const t = s.track;
    const mine = turn;
    // a recording that plays as itself has its own picture; the list stays that of the song it came from
    const about = t.exactSound || t;
    s.asking = true;
    tell();
    let j = null;
    for (let i = 0; i < 2 && !(j && j.success); i++) {
      if (i) await new Promise((r) => setTimeout(r, 1500));
      if (mine !== turn) return false;
      try { j = await get('/api/video/versions', { title: about.title || '', artist: about.artist || '', duration: Math.round(about.duration || 0), id: about.id || '' }); } catch (e) { j = null; }
    }
    if (mine !== turn) return false;
    s.asking = false;
    s.asked = !!(j && j.success);
    s.list = (j && j.list) || [];
    s.auto = (j && j.auto) || null;
    if (t.exactSound) {
      if (!pickOf(t.id)) s.list.unshift({ id: t.id, title: t.title, channel: t.artist || '', duration: t.duration || 0, kind: 'video', sameSound: true });
      s.auto = t.id;
    } else if (s.auto) {
      const p = readMap(KEY.picks)[songKey(t)];
      if (!p) saveIn(KEY.picks, songKey(t), { auto: s.auto });
    }
    tell();
    return true;
  }

  function chosen() {
    if (s.track && s.track.exactSound) return s.track.id;
    const p = readMap(KEY.picks)[songKey(s.track)];
    return (p && [p.id, p.fit].find((id) => id && pickOf(id))) || s.auto; // fit: the one with this recording's sound
  }

  // byHand: the user asked for it now, so a song without a video is told about
  async function begin(byHand) {
    if (!s.track || !canHave(s.track)) { if (byHand) { s.want = false; toast(window.EclipseI18n.Tm('No video for this song')); tell(); } return; }
    const mine = turn;
    if (s.asking) await asking; else if (!s.asked && !(await askVersions())) return;
    if (mine !== turn || !s.want) return;
    const id = chosen();
    s.waiting = false;
    if (id) { loadVideo(id); return; }
    if (!byHand) return;
    s.want = false;
    if (!s.asked) toast(window.EclipseI18n.Tm('Could not look for a video. Check the connection and try again'), 'error');
    else if (s.list.length) { toast(window.EclipseI18n.Tm('No music video for this song. Here are its other recordings')); if (api.openPage) api.openPage(); } else toast(window.EclipseI18n.Tm('No video for this song'));
    tell();
  }

  // ---------- the picture ----------
  function makeEngine() {
    if (engine) return engine;
    engine = root.EclipseMvEngine.createEngine({
      onFrame() { clearTimeout(frameTimer); s.loading = false; s.showing = true; s.tries = 0; place(); step(); tell(); },
      onError() { failed(); },
    });
    return engine;
  }

  const songSec = () => { const a = core().audio; return (a && a.currentTime) || 0; };
  const offsetNow = (sec) => Sync.offsetAt(s.map, sec) + s.shift;

  async function loadVideo(id, fresh) {
    const mine = ++turn;
    if (id !== s.id) { s.showing = false; s.tries = 0; useOffset(id); }
    s.id = id;
    s.loading = true;
    tell();
    let j = null;
    try { j = await get('/api/video/stream', { id, height: height(), fresh: fresh ? '1' : '' }); } catch (e) {}
    if (mine !== turn) return;
    if (!j || !j.success) {
      // refused, not a lost connection: the next video with the song's sound, unless this one was chosen by hand
      if (j && j.error && navigator.onLine) {
        s.dead.push(id);
        const p = readMap(KEY.picks)[songKey(s.track)];
        const next = !(p && p.id === id) && !s.track.exactSound && s.dead.length < 4 && s.list.find((v) => v.sameSound && !s.dead.includes(v.id) && (v.kind === 'mv' || v.own || Math.abs(v.duration - (s.track.duration || 0)) <= 20));
        if (next) { loadVideo(next.id); return; }
        s.tries = 1; // asking again would not help
      }
      failed();
      return;
    }
    Object.assign(s, { height: j.height, heights: j.heights || [], duration: j.duration || 0, storyboard: j.storyboard || null, audioUrl: j.audio || '' });
    if (document.hidden) { s.loading = false; tell(); return; }
    makeEngine().load(j.url, songSec() + offsetNow(songSec()) + 0.6);
    place();
    clearTimeout(frameTimer);
    frameTimer = setTimeout(() => { if (mine === turn && !s.showing) failed(); }, FIRST_FRAME_MS);
    run();
    tell();
    if (s.matched === '') findOffset(mine);
  }

  // links end, connections drop: once more with fresh links, then the cover comes back and the song goes on
  function failed() {
    clearTimeout(frameTimer);
    if (!s.want || !s.id) return;
    if (s.tries++ < 1) { loadVideo(s.id, true); return; }
    stop();
    toast(window.EclipseI18n.Tm('The video could not be played. The song goes on'), 'error');
  }

  function stop() {
    turn++;
    clearTimeout(frameTimer);
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (engine && engine.loaded()) { engine.unload(); root.dispatchEvent(new Event('eclipse:video-gone')); }
    Object.assign(s, { id: '', waiting: false, loading: false, showing: false, asking: false, tries: 0 });
    clearInterval(ticker);
    ticker = 0;
    place();
    tell();
  }

  // ---------- in time with the song ----------
  let stuckAt = 0;
  function run() { if (!ticker) ticker = setInterval(step, 250); }
  function step() {
    if (!engine || !engine.loaded() || document.hidden) return;
    const a = core().audio;
    if (!a) return;
    // the connection is gone and the buffer is empty: the cover instead of a frozen picture, until it runs again
    if (a.paused || !engine.starved()) {
      stuckAt = 0;
      if (engine.shown() && !s.showing && s.id) { s.loading = false; s.showing = true; place(); tell(); }
    } else if (!stuckAt) stuckAt = Date.now();
    else if (s.showing && Date.now() - stuckAt > 5000) { s.showing = false; s.loading = true; place(); tell(); }
    const at = songSec();
    const f = Sync.follow({ song: at, video: engine.video.currentTime, offset: offsetNow(at), rate: a.playbackRate || 1, length: s.duration, late: a.paused ? 0 : engine.late() });
    if (f.seek !== undefined && !engine.video.seeking) engine.seek(f.seek);
    if (f.rate && Math.abs(engine.video.playbackRate - f.rate) > 0.005) engine.video.playbackRate = f.rate;
    if (a.paused || f.hold) engine.pause(); else engine.play();
  }

  function useOffset(id) {
    const same = soundId(s.track) === id;
    const o = same ? null : readMap(KEY.offsets)[`${soundId(s.track)}|${id}`];
    s.map = (o && o.map) || null;
    s.shift = (o && o.s) || 0;
    s.matched = same ? 'same' : (o && o.m) || '';
  }
  function saveOffset() {
    if (s.matched === 'same' && !s.shift) return;
    saveIn(KEY.offsets, `${soundId(s.track)}|${s.id}`, { map: s.map, s: s.shift, m: s.matched });
  }

  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('too slow')), ms))]);

  // The loudness curve of a sound-only HLS list. Decoded half a minute at a time: a whole film at once would take 300 MB.
  async function soundCurve(url, mine) {
    const lines = (await (await fetch(url)).text()).split('\n').map((l) => l.trim());
    const pieces = [];
    let sec = 0;
    let len = 0;
    for (const l of lines) {
      if (l.startsWith('#EXTINF:')) len = parseFloat(l.slice(8)) || 0;
      else if (l && !l.startsWith('#')) { pieces.push({ url: new URL(l, url).href, at: sec, len }); sec += len; }
    }
    if (!pieces.length || sec > 1500) throw new Error('no sound to compare');
    const out = new Float32Array(Math.ceil(sec * Sync.STEPS));
    const groups = [];
    for (const p of pieces) { const g = groups[groups.length - 1]; if (g && p.at + p.len - g[0].at <= 30) g.push(p); else groups.push([p]); }
    for (const g of groups) {
      const parts = await Promise.all(g.map(async (p) => {
        const r = await fetch(p.url);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return Sync.stripTag(new Uint8Array(await r.arrayBuffer()));
      }));
      if (mine !== turn) throw new Error('another video');
      const d = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(await new Blob(parts).arrayBuffer());
      const from = Math.round(g[0].at * Sync.STEPS);
      out.set(Sync.curve(d.getChannelData(0), 8000).subarray(0, out.length - from), from);
    }
    return out;
  }

  // off the page's own thread where that works
  function compare(song, video) {
    let w = null;
    try { w = new Worker('mv/mv-sync.js'); } catch (e) { return Promise.resolve(Sync.findMap(song, video)); }
    return new Promise((yes, no) => {
      w.onmessage = (e) => yes(e.data);
      w.onerror = () => no(new Error('worker'));
      w.postMessage({ song, video });
    }).finally(() => w.terminate());
  }

  // the song's own sound: the same upload's small copy, else (SoundCloud) the start of the file that plays
  async function songCurve(id, mine) {
    if (/^[\w-]{11}$/.test(id) && (s.track.platform || 'youtube') === 'youtube') {
      const j = await get('/api/video/stream', { id, height: 144 }).catch(() => null);
      if (j && j.success && j.audio) return soundCurve(j.audio, mine);
    }
    const bytes = await root.readLeadInBytes(core().audio.currentSrc, (s.track.localId ? 5000 : 1500) * 1024);
    const d = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(bytes);
    return Sync.curve(d.getChannelData(0), 8000);
  }

  // Music videos have scenes the song does not have: both sounds are compared once (about 3 MB), the answer is kept.
  async function findOffset(mine) {
    const id = s.id;
    const sound = soundId(s.track);
    if (!s.audioUrl) return;
    try {
      const [song, video] = await within(Promise.all([songCurve(sound, mine), soundCurve(s.audioUrl, mine)]), 60000);
      const map = await within(compare(song, video), 60000);
      if (mine !== turn || soundId(s.track) !== sound || s.id !== id) return;
      if (!map && await tryOthers(song, mine)) return;
      if (mine !== turn) return;
      s.map = map;
      s.matched = map ? 'found' : 'no';
      saveOffset();
      step();
      tell();
    } catch (e) { console.warn('[video] offset', e && e.message); }
  }

  // This video has other sound: an artist often has one video per release ("ngủ một mình" and "ngủ một mình (tình rất
  // tình)"), and only the sound tells which belongs to the recording that plays. The picture stays meanwhile.
  async function tryOthers(song, mine) {
    const key = songKey(s.track);
    const p = readMap(KEY.picks)[key];
    if ((p && p.id === s.id) || s.track.exactSound) return false; // chosen by hand
    const sound = soundId(s.track);
    const length = song.length / Sync.STEPS;
    const far = (v) => Math.abs((v.duration || 0) - length);
    const others = s.list.filter((v) => v.sameSound && v.id !== s.id && !s.dead.includes(v.id)).sort((a, b) => far(a) - far(b)).slice(0, 4);
    for (const v of others) {
      try {
        const j = await get('/api/video/stream', { id: v.id, height: 144 });
        if (mine !== turn) return false;
        if (!j || !j.success || !j.audio) continue;
        const map = await within(compare(song, await within(soundCurve(j.audio, mine), 30000)), 30000);
        if (mine !== turn) return false;
        if (!map) continue;
        saveIn(KEY.offsets, `${sound}|${v.id}`, { map, s: 0, m: 'found' });
        saveIn(KEY.picks, key, { ...p, auto: s.auto, fit: v.id });
        loadVideo(v.id);
        return true;
      } catch (e) { if (mine !== turn) return false; }
    }
    return false;
  }

  // ---------- where it is seen ----------
  function place() {
    const on = s.showing;
    document.body.classList.toggle('mv-on', on);
    if (!engine) return;
    const host = hostFor ? hostFor(on) : null;
    if (host && engine.video.parentNode !== host) {
      host.insertBefore(engine.video, host.firstChild); // moving it pauses it
      step();
    }
  }

  function seen() {
    clearTimeout(releaseTimer);
    releaseTimer = 0;
    if (!s.want || !s.id) return;
    if (document.hidden) {
      if (engine) engine.pause();
      releaseTimer = setTimeout(() => { if (document.hidden && engine) { engine.unload(); s.showing = false; place(); } }, RELEASE_MS);
    } else if (engine && engine.loaded()) step();
    else loadVideo(s.id);
  }

  function onTrack(song) {
    const t = known(song);
    if (trackKey(t) === s.key) return;
    const want = s.want;
    stop();
    Object.assign(s, { key: trackKey(t), track: t, list: [], auto: null, asked: false, asking: false, heights: [], storyboard: null, duration: 0, dead: [], matched: '', shift: 0, map: null });
    s.waiting = want && canHave(t) && !(metered() && wifiOnly() && !allowedNow);
    tell();
    lookAhead();
    if (!s.waiting) return;
    // the song's own file goes first
    const mine = turn;
    setTimeout(() => { if (mine !== turn || !s.want) return; begin(false).finally(() => { if (mine === turn) { s.waiting = false; tell(); } }); }, 1200);
  }
  // Now Playing is open: look the videos up before MV is tapped (names only, no picture), so that it starts sooner
  let aheadTimer = 0;
  function lookAhead() {
    clearTimeout(aheadTimer);
    const body = document.body.classList;
    if (s.asked || s.asking || s.want || !api.available() || !canHave(s.track) || metered()) return;
    if (!body.contains('np-open') && !body.contains('tvk-open')) return;
    aheadTimer = setTimeout(() => { if (!s.asked && !s.asking && !document.hidden) askVersions(); }, 2500);
  }
  let allowedNow = false; // mobile data allowed by the user, until the app closes

  const api = {
    state: s,
    isOn, supported, canHave, wifiOnly, height, KEY, read,
    available: () => isOn() && supported(),
    start() {
      if (!api.available()) return;
      if (metered() && wifiOnly() && !allowedNow) {
        if (!root.confirm(T('Videos use a lot of mobile data. Play them without Wi-Fi this time?'))) return;
        allowedNow = true;
      }
      if (!s.track) onTrack(core().state.currentTrack);
      s.want = true;
      tell();
      begin(true);
    },
    stop() { s.want = false; stop(); },
    toggle() { if (s.want) api.stop(); else api.start(); },
    // the list for the video page, also while the song only sounds
    async look() { if (!s.track) onTrack(core().state.currentTrack); if (s.track && canHave(s.track) && !s.asked && !s.asking) await askVersions(); },
    choose(id) {
      const v = pickOf(id);
      if (!v) return;
      if (!v.sameSound) { api.playAsSong(v); return; }
      if (!s.track.exactSound) saveIn(KEY.picks, songKey(s.track), { auto: s.auto, id });
      s.want = true;
      loadVideo(id);
    },
    // the video's own sound: a song of its own, right after this one in the queue
    playAsSong(v) {
      const c = core();
      const from = s.track.exactSound || { id: s.track.id, title: s.track.title, artist: s.track.artist, duration: s.track.duration };
      const t = { id: v.id, url: `https://www.youtube.com/watch?v=${v.id}`, title: v.title, artist: s.track.artist, duration: v.duration, thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, platform: 'youtube', exactSound: from };
      s.want = true;
      if (c.state.queue.length) { c.playNextInQueue(t); c.playTrack(t, c.state.queue, Math.max(0, c.state.queueIndex + 1)); } else c.playTrack(t, [t], 0);
    },
    setHeight(h) { write(KEY.height, String(h)); if (s.want && s.id) loadVideo(s.id); tell(); },
    nudge(sec) { s.shift = sec === 0 ? 0 : Math.round((s.shift + sec) * 10) / 10; saveOffset(); step(); tell(); },
    known(t) { return !!t && !!knownPicks()[songKey(t)]; },
    setOn(on) { write(KEY.on, on ? '1' : '0'); if (!on) api.stop(); tell(); },
    setWifiOnly(on) { write(KEY.wifi, on ? '1' : '0'); tell(); },
    setHost(fn) { hostFor = fn; place(); },
    place,
    lookAhead,
    pipOn: () => read(KEY.pip) !== '0',
    debug: () => ({ ...s, track: s.track && s.track.title, song: songSec(), video: engine ? engine.video.currentTime : null, off: engine ? songSec() + offsetNow(songSec()) - engine.video.currentTime : null, rate: engine ? engine.video.playbackRate : 0, size: engine ? `${engine.video.videoWidth}x${engine.video.videoHeight}` : '', late: engine ? engine.late() : 0 }),
  };
  // read once per drawn list, not once per row
  let picksCache = null;
  function knownPicks() {
    if (!picksCache) { picksCache = readMap(KEY.picks); setTimeout(() => { picksCache = null; }, 500); }
    return picksCache;
  }
  root.EclipseVideo = api;

  function init() {
    root.addEventListener('eclipse:track', (e) => onTrack(e.detail));
    document.addEventListener('visibilitychange', seen);
    // Performance mode switched: another size, unless one was picked by hand
    root.addEventListener('eclipse:perf', () => { if (s.want && s.id && !(Number(read(KEY.height)) > 0)) loadVideo(s.id); });
    const a = core().audio;
    if (a) ['play', 'pause', 'seeked', 'ratechange'].forEach((n) => a.addEventListener(n, step));
    onTrack(core().state.currentTrack);
  }
  if (root.EclipseCore) init(); else root.addEventListener('eclipse:ready', init, { once: true });
})(window);
