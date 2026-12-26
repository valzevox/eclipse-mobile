// modules/eq-editor.js
// Sound settings, EQ presets, per-track speed/pitch/volume, output device, crossfade and volume.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function normalizePreset(p) {
  if (!p) return null;
  const s = p.settings || p.values || {};
  const eq = s.eq || {};
  return {
    id: p.id,
    name: p.name || 'preset',
    settings: {
      speed: typeof s.speed === 'number' ? s.speed : 1.0,
      speedPitch: typeof s.speedPitch === 'number' ? s.speedPitch : 1.0,
      pitch: typeof s.pitch === 'number' ? s.pitch : (typeof s.pitchSemitones === 'number' ? s.pitchSemitones : 0),
                        reverb: typeof s.reverb === 'number' ? s.reverb : 0,
                        distortion: typeof s.distortion === 'number' ? s.distortion : 0,
                        volume: typeof s.volume === 'number' ? s.volume : (typeof s.gain === 'number' ? s.gain : 1.0),
                        echo: typeof s.echo === 'number' ? s.echo : 0,
                        eq: {
                          low: typeof eq.low === 'number' ? eq.low : 0,
                          mid: typeof eq.mid === 'number' ? eq.mid : 0,
                          high: typeof eq.high === 'number' ? eq.high : 0
                        },
                        eqBands: Array.isArray(s.eqBands) && s.eqBands.length === 10 ? s.eqBands.map(v => typeof v === 'number' ? v : 0) : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    }
  };
}

function loadSoundSettings() {
  if (!soundPersistenceEnabled) {
    return {
      audioSettings: { ...DEFAULT_AUDIO_SETTINGS, eq: { ...DEFAULT_AUDIO_SETTINGS.eq }, eqBands: [...DEFAULT_AUDIO_SETTINGS.eqBands] },
      hqEnabled: false,
      hqSettings: { ...DEFAULT_HQ_SETTINGS }
    };
  }
  const savedAudio = safeJson('eclipse_audio_settings', null);
  const savedHq = safeJson('eclipse_hq_settings', null);
  const audioObj = savedAudio && typeof savedAudio === 'object' ? savedAudio : {};
  const hqObj = savedHq && typeof savedHq === 'object' ? savedHq : {};
  return {
    audioSettings: {
      ...DEFAULT_AUDIO_SETTINGS,
      ...audioObj,
      eq: { ...DEFAULT_AUDIO_SETTINGS.eq, ...(audioObj.eq && typeof audioObj.eq === 'object' ? audioObj.eq : {}) },
      eqBands: Array.isArray(audioObj.eqBands) && audioObj.eqBands.length === 10 ? audioObj.eqBands.map(v => typeof v === 'number' ? v : 0) : [...DEFAULT_AUDIO_SETTINGS.eqBands]
    },
    hqEnabled: localStorage.getItem('eclipse_hq_enabled') === '1',
    hqSettings: { ...DEFAULT_HQ_SETTINGS, ...hqObj }
  };
}

function resetLevelWatcher() { levelAvgDb = -120; if (audioEngine && audioEngine.setNormalizeGainDb) audioEngine.setNormalizeGainDb(0); }

function initAudioContext() {
  audioEngine.init(el.nativeAudio);
  
  if (audioEngine.ctx && audioEngine.ctx.state === 'suspended') {
    audioEngine.ctx.resume().catch(() => {});
  }
  
  audioEngine.setHqEnabled(state.hqEnabled);
  audioEngine.setHqSettings(state.hqSettings);
  audioEngine.setAudioSettings(effectiveAudioSettings());
  audioEngine.setVolume(state.volume, state.isMuted);
  
  startVisualizers();
}

function updateHqRouting() {
  audioEngine.setHqEnabled(state.hqEnabled);
  if (el.btnToggleHqAudio) el.btnToggleHqAudio.classList.toggle('active', !!state.hqEnabled);
  if (el.hqPanelWrapper) el.hqPanelWrapper.classList.toggle('expanded', !!state.hqEnabled);
  if (el.hqEnhancerCard) el.hqEnhancerCard.classList.toggle('is-expanded', !!state.hqEnabled);
}

function persistSoundSettings() {
  if (!soundPersistenceEnabled) return;
  if (soundSettingsSaveTimer) clearTimeout(soundSettingsSaveTimer);
  soundSettingsSaveTimer = setTimeout(() => {
    soundSettingsSaveTimer = null;
    try {
      localStorage.setItem('eclipse_hq_enabled', state.hqEnabled ? '1' : '0');
      localStorage.setItem('eclipse_hq_settings', JSON.stringify(state.hqSettings));
      localStorage.setItem('eclipse_audio_settings', JSON.stringify(state.audioSettings));
      localStorage.setItem('eclipse_active_preset', state.activePresetId || '');
    } catch (e) {
      console.warn('Failed to save sound settings', e);
    }
  }, 300);
}

function applyHqSettings() {
  updateHqRouting();
  audioEngine.setHqSettings(state.hqSettings);
  persistSoundSettings();
}

function applyAudioSettings() {
  audioEngine.setAudioSettings(effectiveAudioSettings());
  audioEngine.setVolume(state.volume, state.isMuted);
  audioEngine.applySettings(el.nativeAudio);
  persistSoundSettings();
  
  if (el.settingsModifiedDot) {
    if (audioEngine.isModified()) {
      el.settingsModifiedDot.classList.remove('hidden');
    } else {
      el.settingsModifiedDot.classList.add('hidden');
    }
  }
}

function trackAudioLib() { return window.EclipseTrackAudio || null; }

function allTrackAudio() {
  if (!trackAudioStore) {
    const TA = trackAudioLib();
    const raw = safeJson('eclipse_track_audio', {});
    trackAudioStore = TA ? TA.cleanStore(raw) : {};
  }
  return trackAudioStore;
}

function saveAllTrackAudio() {
  try { localStorage.setItem('eclipse_track_audio', JSON.stringify(trackAudioStore || {})); } catch (e) { console.warn('Failed to save per-track audio', e); }
}

function trackAudioKey(track) { return track ? (getTrackCanonicalId(track) || '') : ''; }

function ignoreTrackAudio() { try { return localStorage.getItem('eclipse_ignore_track_audio') === '1'; } catch (e) { return false; } }

function currentTrackAudio() {
  const key = trackAudioKey(state.currentTrack);
  return key ? allTrackAudio()[key] || null : null;
}

function effectiveAudioSettings() {
  const TA = trackAudioLib();
  if (!TA) return state.audioSettings;
  return TA.effectiveSettings(state.audioSettings, currentTrackAudio(), ignoreTrackAudio());
}

// a speed / pitch / volume change from a slider or a preset: the playing song's own, or the global one
function setTempoValues(values) {
  const TA = trackAudioLib();
  const key = trackAudioKey(state.currentTrack);
  const perTrack = TA && key && !ignoreTrackAudio() && (trackAudioOnlyDraft || currentTrackAudio());
  if (perTrack) {
    const base = TA.normalizeEntry(currentTrackAudio() || {}, TA.normalizeEntry(state.audioSettings));
    trackAudioStore = TA.setEntry(allTrackAudio(), key, { ...base, ...values });
    trackAudioOnlyDraft = false;
    saveAllTrackAudio();
  } else {
    Object.assign(state.audioSettings, values);
  }
  renderTrackAudioControls();
}

function renderTrackAudioControls() {
  const sw = document.getElementById('toggle-track-audio');
  const ign = document.getElementById('toggle-ignore-track-audio');
  const hint = document.getElementById('track-audio-hint');
  const ignored = ignoreTrackAudio();
  const has = !!currentTrackAudio();
  if (sw) {
    sw.classList.toggle('active', !ignored && (has || trackAudioOnlyDraft));
    sw.disabled = ignored || !state.currentTrack;
    const row = sw.closest('.setting-item');
    if (row) row.classList.toggle('is-disabled', sw.disabled);
  }
  if (ign) ign.classList.toggle('active', ignored);
  if (hint) {
    I18N.text(hint, !state.currentTrack ? 'Play a song to give it its own speed, pitch and volume'
      : ignored ? 'Per-track settings are ignored: every song uses the global values'
      : has ? 'This song keeps its own speed, pitch and volume'
      : 'Speed, pitch and volume changes apply to the playing song only');
  }
  renderTempoPresets();
}

function onTrackAudioTrackChange() {
  const key = trackAudioKey(state.currentTrack);
  if (key === trackAudioLastKey) return;
  trackAudioLastKey = key;
  trackAudioOnlyDraft = false;
  applyAudioSettings();
  syncSettingsSlidersToState();
  renderTrackAudioControls();
}

function customTempoPresets() {
  const TA = trackAudioLib();
  return TA ? TA.cleanPresets(safeJson('eclipse_tempo_presets', [])) : [];
}

function renderTempoPresets() {
  const wrap = document.getElementById('tempo-preset-chips');
  const TA = trackAudioLib();
  if (!wrap || !TA) return;
  const cur = effectiveAudioSettings();
  const custom = customTempoPresets();
  wrap.innerHTML = '';
  for (const p of [...TA.BUILTIN_PRESETS, ...custom]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip-btn tempo-preset-chip' + (TA.presetMatches(p, cur) ? ' active' : '');
    const label = document.createElement('span');
    if (p.builtin) { I18N.text(label, p.name); } else { label.textContent = p.name; label.setAttribute('data-no-i18n', ''); }
    chip.appendChild(label);
    chip.addEventListener('click', () => {
      initAudioContext();
      setTempoValues(p.values);
      state.activePresetId = null;
      applyAudioSettings();
      syncSettingsSlidersToState();
      renderPresets();
    });
    if (!p.builtin) {
      const del = document.createElement('span');
      del.className = 'tempo-preset-del';
      del.setAttribute('role', 'button');
      I18N.attr(del, 'aria-label', 'Delete preset');
      I18N.attr(del, 'title', 'Delete preset');
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        const list = customTempoPresets().filter(x => x.id !== p.id);
        try { localStorage.setItem('eclipse_tempo_presets', JSON.stringify(list)); } catch (err) {}
        renderTempoPresets();
      });
      chip.appendChild(del);
    }
    wrap.appendChild(chip);
  }
}

// undoes the Crossfade fade-out of the playing song (a seek back, a pause, a skip, the queue ending)
function cancelEndFade() {
  if (!crossfadeTriggered) return;
  crossfadeTriggered = false;
  if (xfade.endFade) {
    clearInterval(xfade.endFade);
    xfade.endFade = 0;
    try { el.nativeAudio.volume = xfade.endFadeFrom; } catch (e) {}
  }
  if (audioEngine && audioEngine.masterGain && audioEngine.ctx) {
    try { audioEngine.masterGain.gain.cancelScheduledValues(audioEngine.ctx.currentTime); } catch (e) {}
    audioEngine._applyMasterVolume();
  }
}

// the plain fade-out of a song that can't overlap the next one: the song still plays to its end
function fadeOutSongEnd(end, secs) {
  crossfadeTriggered = true;
  if (!isPhoneApp) { if (audioEngine) audioEngine.fadeOut(secs); return; }
  // phones have no Web Audio graph to fade with: the element's own volume, along the song's time
  const a = el.nativeAudio;
  if (!a || !elementVolumeWorks()) return;
  const from = a.currentTime || 0;
  clearInterval(xfade.endFade);
  xfade.endFadeFrom = a.volume;
  xfade.endFade = setInterval(() => {
    try { a.volume = xfade.endFadeFrom * window.EclipseTrim.fadeOutGain((a.currentTime - from) / Math.max(0.3, end - from)); } catch (e) {}
  }, 40);
}

function elementVolumeWorks() {
  if (volumeWorks === null) {
    try { const t = new Audio(); t.volume = 0.5; volumeWorks = Math.abs(t.volume - 0.5) < 0.01; } catch (e) { volumeWorks = false; }
  }
  return volumeWorks;
}

function canOverlap(a) {
  if (!a || hlsInstance) return false;
  const src = a.currentSrc || '';
  if (!src || /^(blob|data):/.test(src)) return false;
  return elementVolumeWorks();
}

// the level the song plays at: on computers the engine's master volume (the tail skips the effects chain)
function tailLevel() {
  if (!audioEngine) return 1;
  if (audioEngine.isMuted) return 0;
  if (isPhoneApp) return 1;
  const v = (Number(audioEngine.volume) || 0) * ((audioEngine.audioSettings && Number(audioEngine.audioSettings.volume)) || 1);
  return Math.max(0, Math.min(1, v));
}

function disposeTailEl(t) {
  if (!t) return;
  try { t.pause(); t.removeAttribute('src'); t.load(); } catch (e) {}
  if (t._fxSource) { try { t._fxSource.disconnect(); } catch (e) {} t._fxSource = null; }
}

function dropCrossfadePrep() {
  const p = xfade.prep;
  xfade.prep = null;
  if (p) { clearTimeout(p.timer); disposeTailEl(p.el); }
}

// ends the old song's tail: at its end, or quickly (`fadeSec`) on a skip
function stopCrossfadeTail(fadeSec = 0) {
  const t = xfade.tail;
  if (!t) return;
  xfade.tail = null;
  clearInterval(t.loop);
  if (!(fadeSec > 0) || t.el.paused) { disposeTailEl(t.el); return; }
  const from = t.el.volume;
  const started = performance.now();
  const step = setInterval(() => {
    const p = (performance.now() - started) / (fadeSec * 1000);
    if (p >= 1) { clearInterval(step); disposeTailEl(t.el); return; }
    try { t.el.volume = from * (1 - p); } catch (e) {}
  }, 30);
}

function resumeCrossfadeTail() {
  const t = xfade.tail;
  if (t) Promise.resolve(t.el.play()).then(null, () => { if (xfade.tail === t) stopCrossfadeTail(0); });
}

function crossfadeTailRemaining() {
  const t = xfade.tail;
  if (!t) return 0;
  return Math.max(0, (t.end - (t.el.currentTime || 0)) / (t.el.playbackRate || 1));
}

// the second player opened at the crossfade point, ready before it's needed
function prepareCrossfade(point, end, win = null) {
  const a = el.nativeAudio;
  dropCrossfadePrep();
  const t = new Audio();
  const p = { el: t, token: state.loadToken, point, end, win, ready: false, timer: 0 };
  xfade.prep = p;
  try {
    t.preload = 'auto';
    if (a.crossOrigin) t.crossOrigin = a.crossOrigin;
    t.volume = 0;
    t.playbackRate = a.playbackRate;
    if ('preservesPitch' in a) t.preservesPitch = a.preservesPitch;
    if (a.sinkId && typeof t.setSinkId === 'function') t.setSinkId(a.sinkId).catch(() => {});
    t.addEventListener('loadedmetadata', () => { try { t.currentTime = point; } catch (e) {} }, { once: true });
    t.addEventListener('seeked', () => { if (xfade.prep === p) p.ready = true; }, { once: true });
    t.addEventListener('error', () => { if (xfade.prep === p) dropCrossfadePrep(); }, { once: true });
    t.src = a.currentSrc;
  } catch (e) { dropCrossfadePrep(); return; }
  // timeupdate comes only every quarter second or so: a timer starts the overlap on time
  const arm = () => {
    clearTimeout(p.timer);
    const wait = Math.max(0, ((point - (a.currentTime || 0)) / (a.playbackRate || 1)) * 1000);
    p.timer = setTimeout(() => {
      if (xfade.prep !== p) return;
      if ((a.currentTime || 0) < point - 0.03) { arm(); return; }
      startCrossfade();
    }, wait);
  };
  p.arm = arm; // again after a seek ('seeked'): the wait was for where the song was
  arm();
}

// the main player is at the point: the tail takes over the old song, the main player goes on to the next one
function startCrossfade() {
  const a = el.nativeAudio;
  const p = xfade.prep;
  if (!p || p.started) return;
  p.started = true;
  clearTimeout(p.timer);
  const fallback = () => {
    if (xfade.prep === p) dropCrossfadePrep();
    if (p.token !== state.loadToken || a.paused || crossfadeTriggered) return;
    // the plain fade-out of #22: the song still plays to its end, the next one starts on 'ended'
    const end = p.win ? p.win.hardEnd : p.end; // AutoMix may have planned to leave the silence at the end out
    fadeOutSongEnd(end, Math.max(0.3, (end - a.currentTime) / (a.playbackRate || 1)));
  };
  if (!p.ready || p.token !== state.loadToken || a.paused || songRepeats() || loopActive() || queueFinished() || sleepStopsHere()) { fallback(); return; }
  const t = p.el;
  const level = tailLevel();
  try { t.currentTime = Math.min(p.end, a.currentTime + 0.02); } catch (e) {}
  t.volume = 0; // silent until the main player lets go, or the two would play the same seconds twice
  if (audioEngine && audioEngine.attachTail) audioEngine.attachTail(t);
  const played = t.play();
  Promise.resolve(played).then(() => {
    if (xfade.prep !== p || p.token !== state.loadToken || a.paused) { if (xfade.prep === p) dropCrossfadePrep(); else disposeTailEl(t); return; }
    xfade.prep = null;
    stopCrossfadeTail(0);
    t.volume = level;
    const tail = { el: t, end: p.end, point: Math.max(p.point, Math.min(p.end - 0.3, a.currentTime || 0)), level, loop: 0 };
    xfade.tail = tail;
    // fade out along the song's own time, so a pause holds the fade where it is
    tail.loop = setInterval(() => {
      if (xfade.tail !== tail) { clearInterval(tail.loop); return; }
      const cur = t.currentTime || 0;
      if (t.ended || cur >= tail.end - 0.02) { stopCrossfadeTail(0); return; }
      try { t.volume = tail.level * window.EclipseTrim.fadeOutGain((cur - tail.point) / (tail.end - tail.point)); } catch (e) {}
    }, 40);
    countSleepSong();
    crossfadeFadeInPending = true;
    xfade.handingOver = true;
    state._isNaturalEnding = true;
    mixHandOver(p.win);
    try { playNext(); mixStarted(); } finally { state._isNaturalEnding = false; xfade.handingOver = false; }
  }, () => fallback());
}

// the next song fades in while the tail fades out: through the engine on computers, the volume on phones
function crossfadeFadeIn() {
  const X = crossfadeSeconds();
  const secs = Math.max(0.5, crossfadeTailRemaining() || X / 2);
  if (!isPhoneApp) { if (X > 0 && audioEngine) audioEngine.fadeIn(secs); return; }
  if (!elementVolumeWorks()) return;
  const a = el.nativeAudio;
  const token = state.loadToken;
  let done = 0; // seconds faded so far; a pause holds the fade, as it holds the old song's
  let last = performance.now();
  clearInterval(xfade.fadeInTimer);
  cancelAnimationFrame(xfade.fadeInRaf);
  const step = () => {
    const now = performance.now();
    if (token !== state.loadToken) { clearInterval(timer); return false; }
    if (!a.paused) done += (now - last) / 1000;
    last = now;
    const p = done / secs;
    try { a.volume = p >= 1 ? 1 : window.EclipseTrim.fadeInGain(p); } catch (e) {}
    if (p >= 1) clearInterval(timer);
    return p < 1;
  };
  const tick = () => { if (step()) xfade.fadeInRaf = requestAnimationFrame(tick); };
  // a timer, not only frames: a phone with the screen off draws none
  const timer = setInterval(step, 100);
  xfade.fadeInTimer = timer;
  tick();
}

function smoothNormalizeOnTrack() {
if (!el.nativeAudio || xfade.handingOver) return; // the crossfade sets the volume itself
// phones: the hardware buttons set the volume; state.volume (0.85) made a song quieter than one that faded in to 1
const target = isPhoneApp ? 1 : (typeof state.volume === "number") ? state.volume : (el.nativeAudio.volume || 1);
if (normalizerFadeInterval) clearInterval(normalizerFadeInterval);
try { el.nativeAudio.volume = target * 0.85; } catch (e) {}
let step = 0;
normalizerFadeInterval = setInterval(() => {
  step++;
  if (step >= 5 || !el.nativeAudio) {
    clearInterval(normalizerFadeInterval);
    normalizerFadeInterval = null;
    if (el.nativeAudio) { try { el.nativeAudio.volume = target; } catch (e) {} }
  } else {
    if (el.nativeAudio) { try { el.nativeAudio.volume = Math.min(target, el.nativeAudio.volume + (target * 0.03)); } catch (e) {} }
  }
}, 100);
}

function crossfadeOnTrackChange() {
  dropCrossfadePrep();
  if (xfade.handingOver) {
    // the next song starts silent and fades in once it plays ('playing' -> crossfadeFadeIn)
    if (isPhoneApp && elementVolumeWorks()) { try { el.nativeAudio.volume = 0; } catch (e) {} }
    else if (audioEngine && audioEngine.masterGain && audioEngine.ctx) {
      try { audioEngine.masterGain.gain.cancelScheduledValues(audioEngine.ctx.currentTime); audioEngine.masterGain.gain.setValueAtTime(0.001, audioEngine.ctx.currentTime); } catch (e) {}
    }
    return;
  }
  mixStopEasing();
  stopCrossfadeTail(0.25);
  cancelAnimationFrame(xfade.fadeInRaf);
  clearInterval(xfade.fadeInTimer);
  // a song that ended after the plain fade-out still fades the next one in ('ended' set it)
  if (state._isNaturalEnding) return;
  crossfadeFadeInPending = false;
  if (isPhoneApp && elementVolumeWorks()) { try { el.nativeAudio.volume = 1; } catch (e) {} }
}

// v: which rules found it. Before 2 (2026-12-25) a concert edition, a remix or a cover could be remembered for a song,
// in the saved list and on the tracks of playlists alike: those are asked for again.
async function resolveAudioMatch(track, signal) {
  const RULES = 2;
  let old = null; // still better than nothing when there is no answer
  if (track && track.exactSound) return null; // a live version or the sound of a video, chosen by hand (features/video-mode.js)
  try {
    if (localStorage.getItem('eclipse_prefer_official_audio') === '0') return null;
    const plat = (track && track.platform) || state.platform;
    if (plat !== 'youtube' || !track || !track.id) return null;
    const now = Date.now();
    if (track._audio) {
      if (track._audio.v === RULES || (typeof offline !== 'undefined' && offline && offline.down)) return track._audio;
      old = track._audio;
    }
    // "not found" is kept for half an hour only: a track saved with it (in the queue, a playlist, the history) was
    // never looked up again, so a song stayed on its music video after the lookup was fixed
    if (track._audio === null && track._audioMissAt && now - track._audioMissAt < 30 * 60000) return null;
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem('eclipse_audio_match') || '{}'); } catch (_) {}
    const hit = cache[track.id];
    if (hit && hit.at && hit.v === RULES && now - hit.at < 7 * 86400000) {
      track._audio = { id: hit.id, url: hit.url, duration: hit.duration, v: RULES };
      return track._audio;
    }
    const ac = new AbortController();
    // two YouTube Music searches (both orders of title and artist) can take more than 6 seconds on a phone
    const timer = setTimeout(() => ac.abort(), 10000);
    if (signal) {
      if (signal.aborted) ac.abort();
      else signal.addEventListener('abort', () => ac.abort(), { once: true });
    }
    try {
      const u = `http://127.0.0.1:${state.serverPort}/api/audio-match?title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}&duration=${encodeURIComponent(Math.round(track.duration || 0))}&id=${encodeURIComponent(track.id)}`;
      const r = await fetch(u, { signal: ac.signal });
      const j = await r.json();
      if (j && j.match && j.match.id) {
        track._audio = { id: j.match.id, url: j.match.url, duration: j.match.duration, v: RULES };
        const keys = Object.keys(cache);
        if (keys.length >= 500) delete cache[keys[0]];
        cache[track.id] = { ...track._audio, at: now };
        try { localStorage.setItem('eclipse_audio_match', JSON.stringify(cache)); } catch (_) {}
        return track._audio;
      }
      if (old && (!j || j.reason === 'ytm-unavailable')) return old;
      if (hit && hit.v !== RULES) {
        delete cache[track.id];
        try { localStorage.setItem('eclipse_audio_match', JSON.stringify(cache)); } catch (_) {}
      }
    } finally {
      clearTimeout(timer);
    }
    track._audio = null;
    track._audioMissAt = now;
    return null;
  } catch (_) {
    return old;
  }
}

async function applyOutputDevice() {
  if (!canPickOutput) return;
  const id = outputDeviceId === 'default' ? '' : outputDeviceId;
  try { if (el.nativeAudio.sinkId !== id) await el.nativeAudio.setSinkId(id); } catch (e) { console.warn('Output device:', e && e.message); }
  const ctx = audioEngine && audioEngine.ctx;
  try { if (ctx && typeof ctx.setSinkId === 'function' && (ctx.sinkId || '') !== id) await ctx.setSinkId(id); } catch (e) {}
}

async function listOutputDevices() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput'); } catch (e) { return []; }
}

async function renderOutputDevices() {
  const menu = document.getElementById('audio-output-menu');
  const label = document.getElementById('audio-output-label');
  if (!canPickOutput || !menu) return;
  const devices = (await listOutputDevices()).filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  knownOutputIds = new Set(devices.map((d) => d.deviceId));
  menu.textContent = '';
  const add = (value, text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'm3-dropdown-option' + ((outputDeviceId || '') === value ? ' selected' : '');
    b.dataset.value = value;
    b.textContent = text;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      outputDeviceId = value;
      try { if (value) localStorage.setItem(OUTPUT_DEVICE_KEY, value); else localStorage.removeItem(OUTPUT_DEVICE_KEY); } catch (_) {}
      document.getElementById('audio-output-dropdown')?.classList.remove('open');
      renderOutputDevices();
      applyOutputDevice().then(() => updateTvkOutput());
    });
    menu.appendChild(b);
    if ((outputDeviceId || '') === value && label) label.textContent = text;
  };
  add('', T('System default'));
  devices.forEach((d, i) => add(d.deviceId, (d.label || '').replace(/^Default\s*[-–—:]\s*/i, '').trim() || Tf('Output {0}', i + 1)));
  // the saved device is not connected now: shown as itself, played on the system default until it is back
  if (outputDeviceId && !knownOutputIds.has(outputDeviceId)) add(outputDeviceId, T('Saved device (not connected)'));
}

function pauseSmooth() {
  const curToken = ++smoothFadeToken;
  state.isPlaying = false;
  // a pause someone asked for: not undone when another app's sound ends (mobile/audio-interruption.js)
  state.pausedByUser = true;
  setTrackLoading(false);
  updatePlayPauseButton(false, false);
  document.body.classList.remove('is-playing');
  if (el.coverContainer) el.coverContainer.classList.remove('spinning');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'paused';
  }
  sendStateToServer();
  updateMediaSession();
  // a pause during a crossfade holds the old song's tail too (the fade follows its time, so it resumes in place)
  dropCrossfadePrep();
  if (xfade.tail) { try { xfade.tail.el.pause(); } catch (e) {} }

  const audio = el.nativeAudio;
  if (isAppClosing || !audio || audio.paused) {
    if (audioEngine && audioEngine.fadeGain && audioEngine.ctx) {
      try {
        audioEngine.fadeGain.gain.cancelScheduledValues(audioEngine.ctx.currentTime);
        audioEngine.fadeGain.gain.setValueAtTime(0, audioEngine.ctx.currentTime);
      } catch (e) {}
    }
    if (audio) {
      try { audio.pause(); } catch (e) {}
    }
    if (state.secondaryAudio) {
      try { state.secondaryAudio.pause(); } catch (e) {}
    }
    if (audioEngine && audioEngine.flushEffects) {
      audioEngine.flushEffects();
    }
    return;
  }

  if (audioEngine && audioEngine.fadeGain && audioEngine.ctx) {
    try {
      const ct = audioEngine.ctx.currentTime;
      audioEngine.fadeGain.gain.cancelScheduledValues(ct);
      audioEngine.fadeGain.gain.setTargetAtTime(0, ct, 0.06);
    } catch (e) {}
  }

  setTimeout(() => {
    if (curToken !== smoothFadeToken) return;
    if (audio) {
      try { audio.pause(); } catch (e) {}
    }
    if (state.secondaryAudio) {
      try { state.secondaryAudio.pause(); } catch (e) {}
    }
    if (audioEngine && audioEngine.flushEffects) {
      audioEngine.flushEffects();
    }
  }, 280);
}

async function playSmooth() {
  const curToken = ++smoothFadeToken;
  state.isPlaying = true;
  state.pausedByUser = false;
  document.body.classList.add('is-playing');
  updatePlayPauseButton(true, false);
  if (el.coverContainer && state.vfx.vinylSpin) el.coverContainer.classList.add('spinning');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'playing';
  }
  sendStateToServer();
  updateMediaSession();

  if (xfade.tail && xfade.tail.el.paused) resumeCrossfadeTail();
  initAudioContext();
  if (audioEngine && audioEngine.ctx && audioEngine.ctx.state === 'suspended') {
    // in a backgrounded WebView resume() can hang until the app is opened; don't let it hold play() back (#24).
    // The 'play' / 'playing' handlers ask the context to resume again.
    await Promise.race([audioEngine.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  }
  if (curToken !== smoothFadeToken) return;

  if (crossfadeFadeInPending) {
    if (audioEngine && audioEngine.fadeGain && audioEngine.ctx) {
      try {
        audioEngine.fadeGain.gain.cancelScheduledValues(audioEngine.ctx.currentTime);
        audioEngine.fadeGain.gain.setValueAtTime(1, audioEngine.ctx.currentTime);
      } catch (e) {}
    }
  } else {
    if (audioEngine && audioEngine.fadeGain && audioEngine.ctx) {
      try {
        const ct = audioEngine.ctx.currentTime;
        audioEngine.fadeGain.gain.cancelScheduledValues(ct);
        audioEngine.fadeGain.gain.setValueAtTime(0, ct);
      } catch (e) {}
    }
  }

  if (el.nativeAudio) {
    const loadTok = state.loadToken;
    const playSrc = el.nativeAudio.currentSrc || el.nativeAudio.src;
    el.nativeAudio.play().catch(e => {
      // "[object DOMException]" told nobody anything (#17): say which one, and what the element was doing
      logPlaybackIssue('Play error', e);
      // AbortError: our own pause() or a newer src/load() interrupted this play(), not a failure
      if (e && e.name === 'AbortError') return;
      // a newer song (or a newer play/pause) took over meanwhile
      if (loadTok !== state.loadToken || curToken !== smoothFadeToken) return;
      if ((el.nativeAudio.currentSrc || el.nativeAudio.src) !== playSrc && !hlsInstance) return;
      // a media error also fires the element's 'error' event, which retries / tells the listener itself
      if (el.nativeAudio.error) return;
      if (!el.nativeAudio.paused) return;
      // anything else (NotAllowedError, NotSupportedError without a media error): look it up afresh once
      if (retryFresh(loadTok, state.currentTrack)) return;
      // a refused play() (no gesture yet, source gone) left the button showing pause on a silent player.
      state.isPlaying = false;
      setTrackLoading(false);
      document.body.classList.remove('is-playing');
      updatePlayPauseButton(false, false);
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    });
  }

  if (!crossfadeFadeInPending && audioEngine && audioEngine.fadeGain && audioEngine.ctx) {
    try {
      const ct = audioEngine.ctx.currentTime;
      audioEngine.fadeGain.gain.setTargetAtTime(1, ct, 0.05);
    } catch (e) {}
  }
}

function getAllPresets() {
  return [...defaultPresets, ...state.customPresets];
}

function renderPresets() {
  if (!el.presetsContainer) return;
  el.presetsContainer.innerHTML = '';
  const all = getAllPresets();
  all.forEach(p => {
    const chip = document.createElement('div');
    chip.className = 'preset-chip';
    if (state.activePresetId === p.id) chip.classList.add('active');

    const isCustom = p.id.startsWith('custom_');
    chip.dataset.isCustom = isCustom ? 'true' : 'false';
    chip.dataset.presetId = p.id;

    chip.innerHTML = `
    <span class="preset-name-label"${isCustom ? '' : ' data-i18n'}>${escapeHtml(p.name)}</span>
    ${isCustom ? `
      <div class="preset-actions">
        <button type="button" class="preset-btn-action btn-rename-p" data-i18n-attr="title aria-label" title="Rename" aria-label="Rename preset">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
        </button>
        <button type="button" class="preset-btn-action btn-delete-p" data-i18n-attr="title aria-label" title="Delete" aria-label="Delete preset">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>` : ''}
      `;

      if (isCustom) {
        const btnRename = chip.querySelector('.btn-rename-p');
        const btnDelete = chip.querySelector('.btn-delete-p');
        if (btnRename) {
          btnRename.addEventListener('click', (e) => {
            e.stopPropagation();
            openRenamePresetModal(p);
          });
        }
        if (btnDelete) {
          btnDelete.addEventListener('click', (e) => {
            e.stopPropagation();
            openDeletePresetConfirm(p);
          });
        }
      }

      chip.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-p') || e.target.closest('.btn-rename-p')) return;
        applyPreset(p);
      });

      el.presetsContainer.appendChild(chip);
  });
  updatePresetsFade();
}

function updatePresetsFade() {
  updateFade(document.getElementById('presets-container'));
}

function applyPreset(preset) {
  const normalized = normalizePreset(preset);
  if (!normalized) return;
  state.activePresetId = normalized.id;
  initAudioContext();
  renderPresets();
  if (activeTweenRaf) { cancelAnimationFrame(activeTweenRaf); activeTweenRaf = null; }
  if (localStorage.getItem('eclipse_smooth_presets') === 'false') {
    state.audioSettings = { ...normalized.settings };
    syncSettingsSlidersToState();
    applyAudioSettings();
    return;
  }
  const fromAudio = JSON.parse(JSON.stringify(state.audioSettings));
  const toAudio = JSON.parse(JSON.stringify(normalized.settings));
  tweenSettings(fromAudio, toAudio, 400, (cur) => {
    state.audioSettings = { ...state.audioSettings, ...cur };
    syncSettingsSlidersToState();
    applyAudioSettings();
  });
}

function saveCustomPreset(name) {
  if (!name || !name.trim()) return;
  const newPreset = {
    id: 'custom_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: name.trim(),
    settings: {
      ...state.audioSettings,
      eq: { ...(state.audioSettings.eq || {}) },
      eqBands: [...(state.audioSettings.eqBands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]
    }
  };
  state.customPresets.push(newPreset);
  state.activePresetId = newPreset.id;
  localStorage.setItem('devsize_custom_presets', JSON.stringify(state.customPresets));
  renderPresets();
  persistSoundSettings();
}

function openRenamePresetModal(preset) {
  state.presetToRenameId = preset.id;
  if (el.renamePresetName) el.renamePresetName.value = preset.name;
  if (el.renamePresetModal) eclipseOpenModal(el.renamePresetModal);
  if (el.renamePresetName) el.renamePresetName.focus();
}

function renameCustomPreset(id, newName) {
  if (!newName || !newName.trim()) return;
  const p = state.customPresets.find(x => x.id === id);
  if (p) {
    p.name = newName.trim();
    localStorage.setItem('devsize_custom_presets', JSON.stringify(state.customPresets));
    renderPresets();
  }
}

function deleteCustomPreset(id) {
  state.customPresets = state.customPresets.filter(p => p.id !== id);
  if (state.activePresetId === id) state.activePresetId = 'p_default';
  localStorage.setItem('devsize_custom_presets', JSON.stringify(state.customPresets));
  renderPresets();
  persistSoundSettings();
}

function openDeletePresetConfirm(preset) {
  state.presetToDeleteId = preset.id;
  const msg = document.getElementById('delete-preset-msg');
  if (msg) I18N.text(msg, 'Delete preset "{0}"?', preset.name);
  const modal = document.getElementById('delete-preset-modal');
  if (modal) eclipseOpenModal(modal);
}

function persistVolumeState() {
  try {
    localStorage.setItem('eclipse_volume', String(state.volume));
    localStorage.setItem('eclipse_muted', state.isMuted ? '1' : '0');
  } catch (e) {}
}

function syncVolumeControls() {
  if (el.volumeSlider) el.volumeSlider.value = String(state.volume);
  if (el.tvkVolumeSlider) el.tvkVolumeSlider.value = String(state.volume);
  if (el.volumeIcon) el.volumeIcon.classList.toggle('hidden', state.isMuted);
  if (el.volumeMutedIcon) el.volumeMutedIcon.classList.toggle('hidden', !state.isMuted);
}

function setVolumeFromSlider(slider) {
  const value = Number(slider && slider.value);
  if (!Number.isFinite(value)) return;
  state.volume = Math.max(0, Math.min(1, value));
  state.isMuted = false;
  syncVolumeControls();
  persistVolumeState();
  applyAudioSettings();
}

function adjustVolume(delta) {
  state.volume = Math.max(0, Math.min(1, Math.round((state.volume + delta) * 100) / 100));
  state.isMuted = false;
  syncVolumeControls();
  persistVolumeState();
  applyAudioSettings();
}

function trimAudioBuffer(ctx, buffer, startSec, endSec) {
  const sampleRate = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  const totalDuration = buffer.duration;
  const start = Math.max(0, Math.min(startSec || 0, totalDuration));
  const end = (endSec !== null && endSec !== undefined && endSec > start)
    ? Math.min(endSec, totalDuration)
    : totalDuration;

  if (start <= 0 && end >= totalDuration) {
    return buffer;
  }

  const startSample = Math.floor(start * sampleRate);
  const endSample = Math.floor(end * sampleRate);
  const length = Math.max(1, endSample - startSample);

  const trimmed = ctx.createBuffer(numChannels, length, sampleRate);
  for (let ch = 0; ch < numChannels; ch++) {
    const srcData = buffer.getChannelData(ch);
    const dstData = trimmed.getChannelData(ch);
    dstData.set(srcData.subarray(startSample, startSample + length));
  }
  return trimmed;
}

function getTrackNormalizedKey(artist, title) {
  let a = String(artist || '').toLowerCase();
  let t = String(title || '').toLowerCase();
  t = t.replace(/\s*\([^)]*official[^)]*\)/gi, '')
       .replace(/\s*\[[^\]]*\]/gi, '')
       .replace(/\s*\([^)]*(video|audio|remaster(ed)?|lyrics?|visualizer)[^)]*\)/gi, '');
  t = t.replace(/\s*(feat\.?|ft\.?)\s+[^(\[-]+/gi, '')
       .replace(/\s*\((feat\.?|ft\.?)[^)]*\)/gi, '');
  a = a.replace(/\s*(feat\.?|ft\.?)\s+.*$/gi, '');
  a = a.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  return `${a}::${t}`;
}

function openAudioTab(name) {
  const tab = document.querySelector(`.audio-tab[data-audio-tab="${name}"]`);
  if (tab) tab.click();
  if (el.audioSettingsModal) eclipseOpenModal(el.audioSettingsModal);
  refreshStacks();
}
