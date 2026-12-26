// modules/lyrics.js
// Synced lyrics, word-level karaoke, gradient fill, translation/romanization, TV karaoke, mini lyrics and lyrics offset.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function updateMeshGradient(accentHex, accent2Hex, mode) {
  lastMeshArgs = [accentHex, accent2Hex, mode];
  const meshA = document.getElementById('bg-mesh-a');
  const meshB = document.getElementById('bg-mesh-b');
  if (!meshA || !meshB) return;

  const isEnabled = getAdv('mesh_gradient', false) && (state.meshBrightness > 0);
  if (!isEnabled) {
    meshA.style.opacity = '0';
    meshB.style.opacity = '0';
    lastMeshKey = '';
    return;
  }

  let c1 = accentHex;
  let c2 = accent2Hex;
  const useCover = getAdv('mesh_cover_color', false);
  if (useCover && meshCoverColors) {
    c1 = meshCoverColors[0];
    c2 = meshCoverColors[1];
  }
  const followIntensity = getAdv('mesh_follow_intensity', true);
  if (followIntensity) {
    const k = Math.max(0, Math.min(1, (Number.isFinite(state.themeIntensity) ? state.themeIntensity : 100) / 100));
    c1 = mixHex(c1, '#9E9E9E', 1 - k);
    c2 = mixHex(c2, '#9E9E9E', 1 - k);
  }

  const meshKey = `${c1}_${c2}_${mode}_${state.meshBrightness}_${followIntensity}_${useCover}`;
  if (meshKey === lastMeshKey) return;
  lastMeshKey = meshKey;

  const rgb1 = hexToRgb(c1);
  const rgb2 = hexToRgb(c2);

  const brightnessScale = Math.max(0, Math.min(100, state.meshBrightness)) / 100;
  const a1 = (mode === 'light' ? 0.22 : 0.55) * brightnessScale;
  const a2 = (mode === 'light' ? 0.18 : 0.45) * brightnessScale;

  const accentRgba = `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, ${a1})`;
  const accent2Rgba = `rgba(${rgb2.r}, ${rgb2.g}, ${rgb2.b}, ${a2})`;

  const gradient = `linear-gradient(to bottom, transparent 35%, var(--md-sys-color-background) 85%), ` +
    `radial-gradient(ellipse at var(--mesh-p1x, 20%) var(--mesh-p1y, 0%), ${accentRgba} 0%, transparent 70%), ` +
    `radial-gradient(ellipse at var(--mesh-p2x, 85%) var(--mesh-p2y, 5%), ${accent2Rgba} 0%, transparent 65%), ` +
    `var(--md-sys-color-background)`;

  const target = activeMeshLayer === 'a' ? meshB : meshA;
  const current = activeMeshLayer === 'a' ? meshA : meshB;

  target.style.background = gradient;
  target.style.opacity = '1';
  current.style.opacity = '0';

  const previewBg = document.getElementById('mesh-preview-bg');
  if (previewBg) {
    previewBg.style.background = gradient;
  }

  activeMeshLayer = activeMeshLayer === 'a' ? 'b' : 'a';
}

function setLyricsEmpty(isEmpty) {
  const panel = el.rightPanel || document.getElementById('right-panel');
  if (!panel) return;

  if (el.btnSyncLyrics) {
    el.btnSyncLyrics.classList.toggle('hidden', !!isEmpty);
  }
  if (el.btnAddCustomLyrics) {
    el.btnAddCustomLyrics.classList.remove('hidden');
  }

  const currentlyEmpty = panel.classList.contains('lyrics-empty');
  if (currentlyEmpty === !!isEmpty) {
    syncTvLayout();
    return;
  }

  const hero = el.rightPanelArtworkBox || document.getElementById('right-panel-artwork-box');

  flipAnimate([hero], () => {
    panel.classList.toggle('lyrics-empty', !!isEmpty);
    syncTvLayout();
  }, 380);
  syncTvLayout(!!isEmpty);
}

// How long the recording that plays is: the official audio when it replaces a music video, else the song itself.
// The player corrects track.duration once the file is loaded (durationchange), so this is the last resort only.
function lyricsTrackDuration() {
  if (!state.currentTrack) return 0;
  const t = state.currentTrack;
  // once the media itself has told its length, that is what plays (the music video when the official audio
  // could not be played, though the lookup found one)
  if (state._mediaDurFor === t && state._mediaDur > 1) return Math.round(state._mediaDur);
  const rec = '_playingAudio' in t ? t._playingAudio : t._audio;
  const known = Number((rec && rec.duration) || t.duration) || 0;
  if (known > 0) return Math.round(known);
  const a = el.nativeAudio;
  return a && a.currentSrc && Number.isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration) : 0;
}

const isRawAac = (src) => /\.aac(?:[?#]|$)/i.test(src || '');

// the real length of a raw AAC file on the phone, counted from its frames (0: could not be read)
async function rawAacSeconds(src) {
  try { await mixMeasureLength(src); } catch (_) {}
  return mixLengths.get(src) || 0;
}

// looks the lyrics up again when they were asked for with another length than what plays now
function refreshLyricsForAudio(track) {
  if (state.currentTrack !== track || !(state._lyricsLoadedDur >= 0)) return; // -1: not asked yet, they will use the right one
  const dur = lyricsTrackDuration();
  if (dur > 0 && (!state._lyricsLoadedDur || Math.abs(dur - state._lyricsLoadedDur) > 3)) reloadLyrics();
}

// Reads LRC text into [{ time, text, words? }]: time -1 for plain lines.
// A line can carry several times ([00:20][01:20]chorus): it is shown at each. Info tags ([ti:], [ar:]...) are
// skipped and [offset:ms] is applied (positive = the lines come earlier).
function parseLrcText(lrc) {
  const out = [];
  let offset = 0;
  const META = /^\[(ti|ar|al|au|by|re|ve|la|id|length|lang|hash|sign|qq|total|kana|tool|#)\s*:[^\]]*\]$/i;
  const TIMES = /^((?:\[\d+:\d+(?:\.\d+)?\]\s*)+)(.*)$/;
  for (const rawLine of String(lrc || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const off = /^\[offset\s*:\s*([+-]?\d+)\s*\]$/i.exec(line);
    if (off) { offset = parseInt(off[1], 10) / 1000; continue; }
    if (META.test(line)) continue;
    const m = TIMES.exec(line);
    if (!m) { out.push({ time: -1, text: line }); continue; }
    const stamps = [...m[1].matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map((x) => parseInt(x[1], 10) * 60 + parseFloat(x[2]));
    const body = m[2].trim();
    // enhanced LRC: <mm:ss.xx> before each word gives that word its own time (only meaningful for one line time)
    const words = stamps.length === 1 && body.includes('<') && window.EclipseLyricsSources ? window.EclipseLyricsSources.parseEnhancedLrcWords(body, stamps[0] + 4) : null;
    const text = body.includes('<') ? body.replace(/<\d+:\d+(?:\.\d+)?>/g, '').replace(/\s+/g, ' ').trim() : body;
    if (!text) continue;
    for (const t of stamps) out.push(words ? { time: t, text, words } : { time: t, text });
  }
  if (offset) {
    const shift = (t) => Math.max(0, Math.round((t - offset) * 1000) / 1000);
    for (const l of out) {
      if (l.time < 0) continue;
      l.time = shift(l.time);
      if (l.words) l.words = l.words.map((w) => ({ ...w, start: shift(w.start), end: shift(w.end) }));
    }
  }
  // lines given out of order (several times per line): put them in time order, unless plain lines are mixed in
  if (out.length && out.every((l) => l.time >= 0)) out.sort((a, b) => a.time - b.time);
  // NetEase and KuGou open with the credits as timed lines ("作词 : 周仁", "作曲 : ..."): they are not sung
  const CREDIT = /^(?:作词|作詞|作曲|编曲|編曲|制作人|製作人|监制|監製|混音|母带|母帶|和声|和聲|录音|錄音|吉他|贝斯|貝斯|鼓|弦乐|弦樂|出品|发行|發行|统筹|統籌|策划|企划|词|詞|曲|演唱|原唱|OP|SP|Lyricist|Lyrics\s+by|Composer|Composed\s+by|Arranger|Arranged\s+by|Producer|Produced\s+by)\s*[:：]/i;
  let lead = 0;
  while (lead < out.length && lead < 15 && CREDIT.test(out[lead].text)) lead++;
  if (lead && lead < out.length) out.splice(0, lead);
  return out;
}

async function loadSyncedLyrics(title, artist, token, options) {
  // two lookups for the same song can overlap: only the newest one may show its answer
  const seq = ++lyricsLoadSeq;
  const outdated = () => seq !== lyricsLoadSeq || token !== state.loadToken;
  state._lyricsLoadedDur = -1;
  if (el.lyricsContainer) {
    el.lyricsContainer.scrollTop = 0;
    el.lyricsContainer.style.transition = 'opacity 200ms cubic-bezier(0.2, 0, 0, 1)';
    el.lyricsContainer.style.opacity = '0';
  }
  if (typeof lyricsScrollRaf !== 'undefined' && lyricsScrollRaf) {
    cancelAnimationFrame(lyricsScrollRaf);
    lyricsScrollRaf = 0;
  }
  state.lastActiveLyricIdx = -1;
  state.forceLyricsScroll = true;
  state.forceSnapLyrics = true;
  state.syncedLyrics = [];
  state.syncedLyricsBase = [];
  updateLyricsOffsetUI();
  state.isCustomLyrics = false;
  // the previous song's translations were shown under the new song's lines until its own translation loaded
  state.currentTranslations = null;
  // and the previous song's romanization too: it was never cleared nor asked again for the new lines
  state.currentRomanized = null;
  // the iPhone lock screen / Dynamic Island lyrics (mobile/live-activity.js) follow state.syncedLyrics
  window.dispatchEvent(new Event('eclipse:lyrics'));
  renderMiniLyrics();

  // a video clip has no lyrics to look up (after the clearing above: the previous song's lines stayed behind)
  if (state.currentTrack && (state.currentTrack.platform === 'tiktok' || state.currentTrack.platform === 'facebook')) {
    if (el.lyricsStatus) el.lyricsStatus.textContent = '';
    if (el.lyricsContainer) {
      el.lyricsContainer.innerHTML = '';
      el.lyricsContainer.style.opacity = '1';
    }
    setLyricsEmpty(true);
    return;
  }

  try {
    // skipping through songs fired one lookup (several lrclib requests) per song and got rate limited
    await new Promise(r => setTimeout(r, 350));
    if (outdated()) return;
    // which recording plays is decided first: the official audio can be much shorter than the video
    if (state.currentTrack && (state.currentTrack.title || '') === title) {
      await audioMatchPending.get(state.currentTrack);
      if (outdated()) return;
    }
    const onlineParam = getAdv('online_lyrics', true) ? '1' : '0';
    const dur = state.currentTrack && (state.currentTrack.title || '') === title ? lyricsTrackDuration() : 0;
    state._lyricsLoadedDur = dur;
    // lyrics are kept by video: id is the video picked (its own lyrics), pid the one that really plays
    const cur = state.currentTrack && (state.currentTrack.title || '') === title ? state.currentTrack : null;
    const rec = cur ? ('_playingAudio' in cur ? cur._playingAudio : cur._audio) : null;
    const idParams = cur && cur.id ? `&id=${encodeURIComponent(cur.id)}&pid=${encodeURIComponent((rec && rec.id) || cur.id)}` : '';
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&online=${onlineParam}${dur ? `&duration=${dur}` : ''}&source=${lyricsSourcePref()}${idParams}`);
    const data = await res.json();

    if (outdated() || (state.currentTrack && (state.currentTrack.title || '') !== title)) return;

    if (!data.success || !data.lyrics) {
      if (el.lyricsStatus) el.lyricsStatus.textContent = '';
      if (el.lyricsContainer) {
        el.lyricsContainer.innerHTML = '';
        el.lyricsContainer.scrollTop = 0;
        el.lyricsContainer.style.opacity = '1';
      }
      setLyricsEmpty(true);
      if (options && options.engineName) {
        eclipseShowToast(Tm('No lyrics found from {0}', options.engineName), 'info');
      }
      return;
    }

    state.isCustomLyrics = !!data.isCustom;

    const parsed = parseLrcText(data.lyrics);

    if (parsed.length === 0) {
      if (el.lyricsStatus) el.lyricsStatus.textContent = '';
      if (el.lyricsContainer) {
        el.lyricsContainer.innerHTML = '';
        el.lyricsContainer.scrollTop = 0;
        el.lyricsContainer.style.opacity = '1';
      }
      setLyricsEmpty(true);
      if (options && options.engineName) {
        eclipseShowToast(Tm('No lyrics found from {0}', options.engineName), 'info');
      }
      return;
    }

    state.syncedLyricsBase = cloneSyncedLyrics(parsed);
    state._lyricsFor = { track: state.currentTrack, custom: !!data.isCustom, srcDur: Number(data.srcDur) || 0 };
    applyLyricsOffset();
    measureLyricsLeadIn(state.currentTrack);
    if (options && options.engineName) {
      // name the source that really answered: with LRCLIB picked, the others are asked too when it has nothing
      const realSrc = { lrclib: 'LRCLIB', synclrc: 'SyncLRC', zingmp3: 'Zing MP3', nhaccuatui: 'NhacCuaTui', genius: 'Genius', musixmatch: 'Musixmatch', netease: 'NetEase', kugou: 'KuGou', cache: T('this phone') }[data.source];
      eclipseShowToast(realSrc && realSrc !== options.engineName ? Tm('Lyrics found from {0} (really from {1})', options.engineName, realSrc) : Tm('Lyrics found from {0}', options.engineName), 'success');
    }
    const hasSyncTimes = parsed.some(p => p.time >= 0);
    if (el.lyricsStatus) I18N.text(el.lyricsStatus, data.isCustom ? (hasSyncTimes ? 'Your own synced lyrics' : 'Your own lyrics') : (hasSyncTimes ? 'Synced lyrics' : 'Plain lyrics'));
    if (state.trEnabled && state.trAuto) {
      state.trActive = true;
      fetchAndApplyTranslation();
    } else {
      state.trActive = false;
      state.currentTranslations = null;
    }
    if (state.romActive) fetchAndApplyRomanize();
    updateLyricsTranslationUI();
    renderLyricsView();
    setLyricsEmpty(false);
    if (el.lyricsContainer) {
      el.lyricsContainer.scrollTop = 0;
      el.lyricsContainer.style.opacity = '0';
      requestAnimationFrame(() => {
        el.lyricsContainer.style.transition = 'opacity 250ms cubic-bezier(0.2, 0, 0, 1)';
        el.lyricsContainer.style.opacity = '1';
      });
    }
    state.lastActiveLyricIdx = -1;
    state.forceLyricsScroll = true;
    state.forceSnapLyrics = true;
    if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
    if (!data.isCustom) fetchAndUpgradeWords(title, artist, token);
  } catch (e) {
    if (!outdated()) {
      if (el.lyricsStatus) el.lyricsStatus.textContent = '';
      if (el.lyricsContainer) {
        el.lyricsContainer.innerHTML = '';
        el.lyricsContainer.style.opacity = '1';
      }
      setLyricsEmpty(true);
      if (options && options.engineName) {
        eclipseShowToast(Tm('No lyrics found from {0}', options.engineName), 'info');
      }
    }
  }
}

function getLyricsWordStyle() { return localStorage.getItem('eclipse_lyrics_word_style') === 'words' ? 'words' : 'gradient'; }

function isGradientMode() { return state.lyricsMode === 'word' && getAdv('karaoke_words', true) && getLyricsWordStyle() === 'gradient'; }

function renderLyricsView() {
  if (!el.lyricsContainer) return;
  if (state.syncedLyrics.length === 0) return;
  el.lyricsContainer.innerHTML = '';

  state.syncedLyrics.forEach((line, index) => {
    const div = document.createElement('div');
    div.className = 'lyric-line';
    div.id = `lyric-line-${index}`;
    if (isRtlText(line.text)) div.classList.add('rtl');

    if (isGradientMode()) {
      const fill = document.createElement('span');
      fill.className = 'lyric-fill';
      fill.textContent = line.text.replace(/<[^>]+>/g, '').trim();
      div.classList.add('gradient-line');
      div.appendChild(fill);
    } else if (getAdv('karaoke_words', true) && state.lyricsMode === 'word') {
      div.innerHTML = lyricWordSpans(line);
    } else {
      div.textContent = line.text;
    }

    if (state.romActive && state.currentRomanized && state.currentRomanized[index] && state.currentRomanized[index] !== line.text) {
      const romDiv = document.createElement('div');
      romDiv.className = 'lyric-translation lyric-romaji';
      romDiv.dir = 'auto';
      romDiv.textContent = state.currentRomanized[index];
      div.appendChild(romDiv);
    }
    if (state.trActive && state.currentTranslations && state.currentTranslations[index]) {
      const trDiv = document.createElement('div');
      trDiv.className = 'lyric-translation';
      trDiv.dir = 'auto';
      trDiv.textContent = state.currentTranslations[index];
      div.appendChild(trDiv);
    }

    if (line.time >= 0) {
      div.addEventListener('click', () => {
        const seekTime = getLineStartTime(index);
        if (el.nativeAudio && seekTime >= 0) el.nativeAudio.currentTime = seekTime;
      });
    }
    el.lyricsContainer.appendChild(div);
  });
  updateLyricsPadding();
  state.lastActiveLyricIdx = -1;
  state.forceLyricsScroll = true;
  state.forceSnapLyrics = true;
  if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
}

function updateLyricsPadding() {
  const c = el.lyricsContainer;
  if (!c || !c.clientHeight) return;
  const pad = Math.round(c.clientHeight * 0.42);
  c.style.paddingTop = `${pad}px`;
  c.style.paddingBottom = `${pad}px`;
}

// translations and romanizations are one entry per line, so they belong to these exact lines: the same song
// with lyrics from another source, a fixed length or an edit has other lines, and the old ones fell out of step
function lyricsLinesKey(lines) {
  let h = 5381;
  const txt = (lines || []).map((l) => l.text).join('\n');
  for (let i = 0; i < txt.length; i++) h = ((h * 33) ^ txt.charCodeAt(i)) >>> 0;
  return `${(lines || []).length}:${h.toString(36)}`;
}

async function fetchAndApplyRomanize() {
if (!state.currentTrack || !state.syncedLyrics || state.syncedLyrics.length === 0) return;
const track = state.currentTrack;
const cacheKey = String((track.title || "") + "|" + (track.artist || "") + "|" + lyricsLinesKey(state.syncedLyrics)).toLowerCase();
if (lyricsRomanizeCache.has(cacheKey)) {
  state.currentRomanized = lyricsRomanizeCache.get(cacheKey);
  renderLyricsView();
  if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
  return;
}
const texts = state.syncedLyrics.map(l => l.text);
try {
  const res = await fetch("http://127.0.0.1:" + state.serverPort + "/api/romanize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texts })
  });
  const data = await res.json();
  // one entry per line asked, or it cannot be lined up
  if (data && data.success && Array.isArray(data.romanized) && data.romanized.length === texts.length) {
    lyricsRomanizeCache.set(cacheKey, data.romanized);
    capMap(lyricsRomanizeCache, 30);
    const curKey = String(((state.currentTrack && state.currentTrack.title) || "") + "|" + ((state.currentTrack && state.currentTrack.artist) || "") + "|" + lyricsLinesKey(state.syncedLyrics)).toLowerCase();
    if (curKey === cacheKey && state.romActive) {
      state.currentRomanized = data.romanized;
      renderLyricsView();
      if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
    }
  }
} catch (e) {
  console.error("Romanization error:", e);
}
}

async function fetchAndApplyTranslation() {
  if (!state.currentTrack || !state.syncedLyrics || state.syncedLyrics.length === 0) return;
  const track = state.currentTrack;
  const lang = state.trLang || 'en';
  const cacheKey = `${track.title || ''}|${track.artist || ''}|${lang}|${lyricsLinesKey(state.syncedLyrics)}`.toLowerCase();

  if (lyricsTranslationCache.has(cacheKey)) {
    state.currentTranslations = lyricsTranslationCache.get(cacheKey);
    renderLyricsView();
    if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
    return;
  }

  const texts = state.syncedLyrics.map(l => l.text);
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, targetLang: lang })
    });
    const data = await res.json();
    if (data && data.success && Array.isArray(data.translations) && data.translations.length === texts.length) {
      lyricsTranslationCache.set(cacheKey, data.translations);
      capMap(lyricsTranslationCache, 30);
      const curKey = `${(state.currentTrack && state.currentTrack.title) || ''}|${(state.currentTrack && state.currentTrack.artist) || ''}|${state.trLang || 'en'}|${lyricsLinesKey(state.syncedLyrics)}`.toLowerCase();
      if (curKey === cacheKey && state.trActive) {
        state.currentTranslations = data.translations;
        renderLyricsView();
        if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
      }
    }
  } catch (e) {
    console.error('Translation error:', e);
  }
}

function updateLyricsTranslationUI() {
  if (el.btnTrEnabled) el.btnTrEnabled.classList.toggle('active', !!state.trEnabled);
  if (el.selectTrLang) el.selectTrLang.value = state.trLang || 'en';
  const trLangMenu = document.getElementById('tr-lang-menu');
  const trLangLabel = document.getElementById('tr-lang-label');
  const curLang = state.trLang || 'en';
  if (trLangMenu) {
    trLangMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      const isSel = opt.dataset.value === curLang;
      opt.classList.toggle('selected', isSel);
      if (isSel && trLangLabel) trLangLabel.textContent = opt.textContent;
    });
  }
  if (trLangLabel && (!trLangMenu || !trLangMenu.querySelector('.m3-dropdown-option.selected'))) {
    const found = TRANSLATION_LANGUAGES.find(l => l.code === curLang);
    if (found) trLangLabel.textContent = `${found.flag} ${found.name} (${found.code})`;
  }
  if (el.btnTrAuto) el.btnTrAuto.classList.toggle('active', !!state.trAuto);
  if (el.btnTranslateLyrics) {
    el.btnTranslateLyrics.classList.toggle('hidden', !state.trEnabled);
    el.btnTranslateLyrics.classList.toggle('active', !!state.trActive);
  }
  if (el.btnRomanizeLyrics) {
    const hasCjk = state.syncedLyrics && state.syncedLyrics.some(l => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(l.text));
    el.btnRomanizeLyrics.classList.remove('hidden');
    el.btnRomanizeLyrics.classList.toggle('active', !!state.romActive);
  }
  const curProv = lyricsSourcePref();
  const pill = el.lyricsProviderPill || document.getElementById('lyrics-provider-pill');
  if (pill) {
    const provLabels = { custom: 'Custom', lrclib: 'LRCLIB', synclrc: 'SyncLRC', zingmp3: 'Zing MP3', nhaccuatui: 'NhacCuaTui', genius: 'Genius', musixmatch: 'Musixmatch', netease: 'NetEase', kugou: 'KuGou' };
    pill.textContent = provLabels[curProv] || curProv.toUpperCase();
  }
}

// A line lights at its own time, custom lyrics included. Custom lyrics used to light at the line before's time
// (a whole line early); the small 0.25s look-ahead for custom lyrics covers the lag of tapping along.
function getLineStartTime(idx) {
  const lines = state.syncedLyrics;
  if (idx < 0 || idx >= lines.length) return -1;
  const raw = lines[idx].time;
  return raw < 0 ? -1 : raw;
}

function getLineEndTime(idx) {
  const start = getLineStartTime(idx);
  const lines = state.syncedLyrics;
  for (let j = idx + 1; j < lines.length; j++) {
    const t = getLineStartTime(j);
    if (t >= 0) return t;
  }
  return start + 4.0;
}

function getLyricsEase() {
  const v = localStorage.getItem('eclipse_lyrics_ease');
  return LYRIC_EASINGS[v] ? v : 'inout';
}

function getLyricsSpeed() {
  const v = parseFloat(localStorage.getItem('eclipse_lyrics_speed'));
  return (v >= 0.5 && v <= 2.5) ? v : 1.0;
}

function applyLyricsEase() {
  const ease = LYRIC_EASINGS[getLyricsEase()] || LYRIC_EASINGS.inout;
  document.documentElement.style.setProperty('--lyric-ease', ease.css);
  const speed = getLyricsSpeed();
  document.documentElement.style.setProperty('--lyric-duration', `${(0.45 / speed).toFixed(2)}s`);
}

function getLyricsGradientTightness() {
  const v = parseInt(localStorage.getItem('eclipse_lyrics_gradient_tightness') || localStorage.getItem('eclipse_gradient_tight'), 10);
  return (v >= 0 && v <= 40) ? v : 2;
}

function applyLyricsGradientTightness() {
  const span = getLyricsGradientTightness();
  document.documentElement.style.setProperty('--lyric-gradient-span', `${span}%`);
  document.documentElement.style.setProperty('--lyric-gradient-full', `${100 + span}%`);
  document.documentElement.style.setProperty('--lyric-fw', `${span}%`);
}

function animateLyricsScroll(container, target) {
  cancelAnimationFrame(lyricsScrollRaf);
  const from = container.scrollTop;
  const delta = target - from;
  if (Math.abs(delta) < 1) return;
  const ease = (LYRIC_EASINGS[getLyricsEase()] || LYRIC_EASINGS.inout).fn;
  const speed = getLyricsSpeed();
  const duration = Math.max(120, Math.min(750, Math.max(420, Math.abs(delta) * 1.2)) / speed);
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    container.scrollTop = from + delta * ease(t);
    if (t < 1) lyricsScrollRaf = requestAnimationFrame(step);
  };
  lyricsScrollRaf = requestAnimationFrame(step);
}

function getCharBaseWeight(c) {
  if (PUNCT_OR_SPACE_REGEX.test(c)) return 0.4;
  if (CJK_REGEX.test(c)) return 3.0;
  if (MARK_REGEX.test(c)) return 3.0;
  const lower = c.toLowerCase();
  if (CYRILLIC_VOWELS.has(lower)) return 3.0;
  const base = c.normalize('NFD')[0].toLowerCase();
  if ('aeiouy'.includes(base) || LATIN_VOWEL_EXTRA.has(lower)) return 3.0;
  return 1.0;
}

function getLineGradientWeights(lineEl, idx, text) {
  if (gradientLineCache.lineEl === lineEl && gradientLineCache.lineIdx === idx && gradientLineCache.text === text) {
    return gradientLineCache;
  }
  const chars = Array.from(text);
  const N = chars.length;
  if (N === 0) {
    gradientLineCache = { lineEl, lineIdx: idx, text, N: 0, cumWeights: null, totalWeight: 0 };
    return gradientLineCache;
  }
  const outroStart = Math.floor(N * 0.8);
  const cumWeights = new Float64Array(N + 1);
  cumWeights[0] = 0;
  let total = 0;
  for (let i = 0; i < N; i++) {
    const baseW = getCharBaseWeight(chars[i]);
    const w = (i >= outroStart) ? baseW * 1.6 : baseW;
    total += w;
    cumWeights[i + 1] = total;
  }
  gradientLineCache = {
    lineEl,
    lineIdx: idx,
    text,
    N,
    cumWeights,
    totalWeight: total
  };
  return gradientLineCache;
}

function updateActiveGradient() {
  const lineEl = document.querySelector('.lyric-line.active.gradient-line');
  if (!lineEl || !el.nativeAudio) return;
  const fill = lineEl.firstElementChild;
  if (!fill) return;

  const idx = parseInt(lineEl.id.replace('lyric-line-', ''), 10);
  const start = getLineStartTime(idx);
  const dur = Math.max(0.5, getLineEndTime(idx) - start);
  const t = el.nativeAudio.currentTime + (state.isCustomLyrics ? 0.25 : 0);
  const tau = Math.min(1, Math.max(0, (t - start) / dur));

  const text = fill.textContent || '';
  const cache = getLineGradientWeights(lineEl, idx, text);
  const timed = lineTimedWords(state.syncedLyrics[idx]);
  const timedK = timed ? window.EclipseLyricsSources.timedProgress(timed, t) : null;

  let k = tau;
  if (timedK !== null) {
    k = timedK;
  } else if (cache.N > 0 && cache.totalWeight > 0) {
    if (tau <= 0) {
      k = 0;
    } else if (tau >= 1) {
      k = 1;
    } else {
      const tw = tau * cache.totalWeight;
      const cw = cache.cumWeights;
      const N = cache.N;
      let low = 0, high = N - 1;
      let i = 0;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (cw[mid + 1] <= tw) {
          low = mid + 1;
        } else if (cw[mid] > tw) {
          high = mid - 1;
        } else {
          i = mid;
          break;
        }
      }
      const charWeight = cw[i + 1] - cw[i];
      const pi = charWeight > 0 ? (tw - cw[i]) / charWeight : 0;
      k = Math.min(1, Math.max(0, (i + pi) / N));
    }
  }

  fill.style.setProperty('--k', k.toFixed(4));
}

function startGradientLoop() {
  if (gradientRaf) return;
  const tick = () => {
    gradientRaf = 0;
    if (!state.isPlaying || !state.isWindowVisible || !isGradientMode()) return;
    updateActiveGradient();
    gradientRaf = requestAnimationFrame(tick);
  };
  gradientRaf = requestAnimationFrame(tick);
}

function getLyricTargetScroll(activeEl, parent) {
  if (!activeEl || !parent) return 0;
  let top = 0;
  let curr = activeEl;
  let reachedParent = false;
  while (curr) {
    if (curr === parent) {
      reachedParent = true;
      break;
    }
    top += curr.offsetTop;
    curr = curr.offsetParent;
  }
  const parentH = parent.clientHeight;
  const lineH = activeEl.offsetHeight;
  if (!reachedParent) {
    const pR = parent.getBoundingClientRect(), lR = activeEl.getBoundingClientRect();
    if (pR.height > 0) {
      return Math.max(0, parent.scrollTop + (lR.top - pR.top) - (pR.height / 2) + (lR.height / 2));
    }
    return 0;
  }
  return Math.max(0, top - (parentH / 2) + (lineH / 2));
}

function updateSyncedLyricsHighlight(currentTime) {
  if (miniLyricsShown()) updateMiniLyricsHighlight(currentTime);
  if (state.syncedLyrics.length === 0 || !state.isWindowVisible) return;
  let activeIndex = -1;

  const validLines = [];
  for (let i = 0; i < state.syncedLyrics.length; i++) {
    const startTime = getLineStartTime(i);
    if (startTime >= 0) {
      validLines.push({ time: startTime, index: i });
    }
  }

  const lookAhead = state.isCustomLyrics ? 0.25 : 0.0;
  const matchTime = currentTime + lookAhead;

  for (let i = 0; i < validLines.length; i++) {
    const current = validLines[i];
    const next = validLines[i + 1];
    const nextTime = next ? next.time : Infinity;
    if (matchTime >= current.time && matchTime < nextTime) {
      activeIndex = current.index;
      break;
    }
  }

  if (activeIndex >= 0 && state.isPlaying) {
    const currentLineTime = getLineStartTime(activeIndex);
    const nextLineTime = getLineEndTime(activeIndex);
    const lineDur = Math.max(0.5, nextLineTime - currentLineTime);
    const progress = Math.min(Math.max((matchTime - currentLineTime) / lineDur, 0), 0.999);

    const cleanText = state.syncedLyrics[activeIndex].text.replace(/<[^>]+>/g, '').trim();
    const words = cleanText.split(/\s+/).filter(Boolean);
    const totalWords = words.length;
    const currentWordIndex = totalWords > 0 ? Math.floor(progress * totalWords) : 0;
    const activeWordText = totalWords > 0 ? words[currentWordIndex] : '';

    const stateKey = `${activeIndex}-${currentWordIndex}`;
    if (state.lastBroadcastStateKey !== stateKey) {
      state.lastBroadcastStateKey = stateKey;
      sendStateToServer(activeWordText, currentWordIndex, activeIndex);
    }
  }

  const parent = el.lyricsContainer;
  const hasLayout = !!(parent && parent.clientHeight >= 40);
  const lineChanged = state.lastActiveLyricIdx !== activeIndex || state.forceLyricsScroll;
  const shouldSnap = state.forceSnapLyrics;
  let targetY = null;
  if (hasLayout && (lineChanged || shouldSnap) && getAdv('lyrics_autoscroll', true)) {
    if (activeIndex >= 0) {
      const activeEl = document.getElementById(`lyric-line-${activeIndex}`);
      if (activeEl) {
        targetY = getLyricTargetScroll(activeEl, parent);
        state.forceLyricsScroll = false;
        state.forceSnapLyrics = false;
        state.lastActiveLyricIdx = activeIndex;
      }
    } else {
      targetY = 0;
      state.forceLyricsScroll = false;
      state.forceSnapLyrics = false;
      state.lastActiveLyricIdx = activeIndex;
    }
  } else if (hasLayout && !state.forceLyricsScroll) {
    state.lastActiveLyricIdx = activeIndex;
  }

  document.querySelectorAll('.lyric-line').forEach((lineEl, idx) => {
    if (lineChanged) lineEl.style.setProperty('--dist', activeIndex >= 0 ? Math.abs(idx - activeIndex) : 0);
    if (idx === activeIndex) {
      if (!lineEl.classList.contains('active')) lineEl.classList.add('active');

      if (isGradientMode()) {
        updateActiveGradient();
        startGradientLoop();
      } else if (getAdv('karaoke_words', true) && state.lyricsMode === 'word') {
        const currentLineTime = getLineStartTime(idx);
        const nextLineTime = getLineEndTime(idx);
        const lineDur = Math.max(0.5, nextLineTime - currentLineTime);
        const progress = Math.min(Math.max((matchTime - currentLineTime) / lineDur, 0), 0.999);

        const wordSpans = lineEl.querySelectorAll('.lyric-word');
        const totalWords = wordSpans.length;
        const timed = lineTimedWords(state.syncedLyrics[idx]);
        const currentWordIndex = timed && timed.length === totalWords ? timedWordIndex(timed, matchTime) : Math.floor(progress * totalWords);

        wordSpans.forEach((wSpan, wIdx) => {
          if (wIdx < currentWordIndex) {
            wSpan.className = 'lyric-word past-word';
          } else if (wIdx === currentWordIndex) {
            wSpan.className = 'lyric-word active-word';
          } else {
            wSpan.className = 'lyric-word';
          }
        });
      }
    } else {
      lineEl.classList.remove('active');
      if (lineEl.classList.contains('gradient-line')) {
        lineEl.firstElementChild && lineEl.firstElementChild.style.setProperty('--k', '0');
      }
      if (!isGradientMode() && getAdv('karaoke_words', true) && state.lyricsMode === 'word') {
        lineEl.querySelectorAll('.lyric-word').forEach(wSpan => {
          wSpan.className = idx < activeIndex ? 'lyric-word past-word' : 'lyric-word';
        });
      }
    }
  });
  if (targetY !== null && parent) {
    if (shouldSnap) {
      cancelAnimationFrame(lyricsScrollRaf);
      parent.scrollTop = targetY;
    } else {
      animateLyricsScroll(parent, targetY);
    }
  }
}

function updateLyricsModeButton() {
  if (!el.btnLyricsMode) return;
  const isWordEnabled = getAdv('karaoke_words', true);
  if (!isWordEnabled && state.lyricsMode === 'word') {
    state.lyricsMode = 'line';
  }
  I18N.text(el.btnLyricsMode.querySelector('span'), state.lyricsMode === 'word' ? 'Word' : 'Line');
}

function resetTvIdleTimer() {
  if (!state.isTvKaraokeOpen || !el.tvKaraoke) return;
  el.tvKaraoke.classList.remove('tv-idle');
  clearTimeout(tvIdleTimer);
  tvIdleTimer = setTimeout(() => {
    const tvkPanel = document.getElementById('tvk-panel');
    if (tvkPanel && tvkPanel.classList.contains('open')) return;
    if (state.isTvKaraokeOpen && el.tvKaraoke && state.isPlaying) {
      el.tvKaraoke.classList.add('tv-idle');
    }
  }, 5000);
}

function syncTvBanner() {
  const tvBg = el.tvBg || document.getElementById('tv-bg');
  if (!tvBg) return;

  let layerA = document.getElementById('tv-bg-layer-a');
  let layerB = document.getElementById('tv-bg-layer-b');
  if (!layerA || !layerB) {
    tvBg.innerHTML = '<div class="tv-bg-layer active" id="tv-bg-layer-a"></div><div class="tv-bg-layer" id="tv-bg-layer-b"></div>';
    layerA = document.getElementById('tv-bg-layer-a');
    layerB = document.getElementById('tv-bg-layer-b');
    activeTvLayerIdx = 0;
    activeTvBannerKey = '';
  }

  const banner = document.getElementById('right-panel-banner');
  let bannerType = 'none';
  let bannerSrc = '';

  if (banner && banner.style.display !== 'none' && banner.style.opacity !== '0') {
    const bannerImg = banner.querySelector('.banner-image');
    const video = banner.querySelector('video');
    const img = banner.querySelector('img');
    if (video && video.src) {
      bannerType = 'video';
      bannerSrc = video.src;
    } else if (img && img.src) {
      bannerType = 'img';
      bannerSrc = img.src;
    } else if (bannerImg && bannerImg.style.backgroundImage && bannerImg.style.backgroundImage !== 'none') {
      bannerType = 'bg';
      bannerSrc = bannerImg.style.backgroundImage;
    } else if (banner.style.backgroundImage && banner.style.backgroundImage !== 'none') {
      bannerType = 'bg';
      bannerSrc = banner.style.backgroundImage;
    }
  }

  // the song's own banner (Track art dialog), with its own blur / opacity / fade when it has them (Eclipse 43)
  const songArt = state.currentTrack ? getTrackArt(state.currentTrack) : {};
  applyTrackBannerFx(songArt);
  if (bannerType === 'none' && songArt.banner) {
    bannerType = /\.(mp4|webm)($|\?)/i.test(songArt.banner) ? 'video' : 'img';
    bannerSrc = songArt.banner;
  }

  // no banner (they're gone in Eclipse): use the custom background if there is one, else the cover
  const customBg = localStorage.getItem('eclipse_bg_url') || '';
  if (bannerType === 'none' && customBg) {
    bannerType = /\.(mp4|webm)($|\?)/i.test(customBg) ? 'video' : 'img';
    bannerSrc = customBg;
  }

  if (bannerType === 'none') {
    const thumb = getTrackThumbUrl(state.currentTrack);
    if (thumb) {
      bannerType = 'fallback';
      bannerSrc = thumb;
    }
  }
  setTvkAmbient(bannerType === 'fallback' || bannerType === 'none');

  const newKey = `${bannerType}:${bannerSrc}`;
  if (newKey === activeTvBannerKey) return;

  const layers = [layerA, layerB];
  const prevLayer = layers[activeTvLayerIdx];
  const nextIdx = 1 - activeTvLayerIdx;
  const nextLayer = layers[nextIdx];

  if (tvBannerTransitionTimer) {
    clearTimeout(tvBannerTransitionTimer);
    tvBannerTransitionTimer = null;
  }

  nextLayer.innerHTML = '';
  nextLayer.style.backgroundImage = '';
  nextLayer.classList.remove('fallback');

  let transitionDone = false;
  const activateNext = () => {
    if (transitionDone) return;
    transitionDone = true;
    nextLayer.classList.add('active');
    prevLayer.classList.remove('active');
    activeTvLayerIdx = nextIdx;
    activeTvBannerKey = newKey;

    tvBannerTransitionTimer = setTimeout(() => {
      prevLayer.innerHTML = '';
      prevLayer.style.backgroundImage = '';
      prevLayer.classList.remove('fallback');
      tvBannerTransitionTimer = null;
    }, 550);
  };

  if (bannerType === 'video') {
    const vid = document.createElement('video');
    vid.autoplay = true;
    vid.loop = true;
    vid.muted = true;
    vid.playsInline = true;
    vid.src = bannerSrc;
    vid.onloadeddata = () => {
      vid.play().catch(() => {});
      activateNext();
    };
    vid.onerror = () => activateNext();
    nextLayer.appendChild(vid);
  } else if (bannerType === 'img') {
    const img = document.createElement('img');
    img.onload = () => activateNext();
    img.onerror = () => activateNext();
    img.src = bannerSrc;
    nextLayer.appendChild(img);
  } else if (bannerType === 'bg') {
    nextLayer.style.backgroundImage = bannerSrc;
    activateNext();
  } else if (bannerType === 'fallback') {
    nextLayer.classList.add('fallback');
    const img = new Image();
    img.onload = () => {
      nextLayer.style.backgroundImage = `url("${bannerSrc}")`;
      activateNext();
    };
    img.onerror = () => {
      nextLayer.style.backgroundImage = `url("${bannerSrc}")`;
      activateNext();
    };
    img.src = bannerSrc;
  } else {
    activateNext();
  }
}

function syncTvLayout(forcedNoLyrics) {
  const tv = el.tvKaraoke || document.getElementById('tv-karaoke');
  if (!tv) return;
  const panel = el.rightPanel || document.getElementById('right-panel');
  const noLyrics = typeof forcedNoLyrics === 'boolean'
    ? forcedNoLyrics
    : (panel ? panel.classList.contains('lyrics-empty') : (!state.syncedLyrics || state.syncedLyrics.length === 0));
  const wasNoLyrics = tv.classList.contains('tv-nolyrics');
  tv.classList.toggle('tv-nolyrics', !!noLyrics);
  if (wasNoLyrics !== !!noLyrics && typeof resizeCanvases === 'function') {
    requestAnimationFrame(resizeCanvases);
  }
}

// "ARTIST | SONG | OFFICIAL MUSIC VIDEO" was cut off before the song's name: the fullscreen page shows the song and
// the artist. A name that would lose what makes it another version (remix, lofi, live...) stays as it is
function fullscreenNames(track) {
  const title = (track && track.title) || '';
  const artist = (track && track.artist) || '';
  const M = window.EclipseLyricsMatch;
  if (!title || !M || typeof M.parseForLyrics !== 'function') return { title, artist };
  let p = null;
  try { p = M.parseForLyrics(title, artist); } catch (e) {}
  const short = p && p.titles && p.titles[0];
  if (!short || short === title || p.alt) return { title, artist };
  const kinds = (s) => (s.toLowerCase().match(/remix|lo[\s-]?fi|live|cover|acoustic|karaoke|instrumental|beat|speed|slowed|sped|nightcore|version|ver\.|mashup|demo|edit|piano|reverb|8d/g) || []).length;
  if (kinds(title) > kinds(short)) return { title, artist };
  return { title: short, artist: (p.artists && p.artists[0]) || artist };
}

// lists use small covers (320 px, or 60 px from the music service): here one fills the screen
function bigCoverUrl(url) {
  return String(url || '')
    .replace(/^(https:\/\/i\.ytimg\.com\/vi\/[^/]+)\/(?:mq|hq|sd)?default\.jpg.*$/, '$1/hq720.jpg')
    .replace(/^(https:\/\/(?:yt3|lh3)\.[^=]+)=w\d+-h\d+/, '$1=w720-h720');
}

// a cover that did not load: the picture of the video, else no picture instead of a broken one
function fullscreenCoverFailed(img) {
  const t = state.currentTrack;
  const id = t && (t._playingAudio && t._playingAudio.id || t.id);
  const spare = [t && t.thumbnail, /^[\w-]{11}$/.test(String(id || '')) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''];
  const tried = img._tried || (img._tried = new Set());
  tried.add(img.src);
  const next = spare.find((u) => u && !tried.has(u));
  if (next) img.src = next; else img.style.display = 'none';
}

function updateTvKaraokeMeta() {
  const curTrack = state.currentTrack;
  const trackKey = curTrack ? `${curTrack.id || ''}:${curTrack.title || ''}:${curTrack.artist || ''}` : '';
  const isNew = trackKey !== lastTvMetaTrackKey;
  lastTvMetaTrackKey = trackKey;

  const names = fullscreenNames(curTrack);
  const titleText = names.title || 'No track';
  const artistText = names.artist;

  if (el.tvKaraokeTitle) {
    if (isNew && el.tvKaraokeTitle.textContent !== titleText) {
      el.tvKaraokeTitle.style.opacity = '0';
      el.tvKaraokeTitle.style.transform = 'translateY(6px)';
      setTimeout(() => {
        el.tvKaraokeTitle.textContent = titleText;
        el.tvKaraokeTitle.style.opacity = '1';
        el.tvKaraokeTitle.style.transform = 'none';
      }, 120);
    } else {
      el.tvKaraokeTitle.textContent = titleText;
    }
  }
  if (el.tvKaraokeArtist) {
    if (isNew && el.tvKaraokeArtist.textContent !== artistText) {
      el.tvKaraokeArtist.style.opacity = '0';
      el.tvKaraokeArtist.style.transform = 'translateY(6px)';
      setTimeout(() => {
        el.tvKaraokeArtist.textContent = artistText;
        el.tvKaraokeArtist.style.opacity = '1';
        el.tvKaraokeArtist.style.transform = 'none';
      }, 120);
    } else {
      el.tvKaraokeArtist.textContent = artistText;
    }
  }

  const coverEl = el.tvCover || document.getElementById('tv-cover');
  if (coverEl) {
    const thumb = getTrackThumbUrl(curTrack);
    if (thumb) {
      if (coverEl.dataset.currentThumb !== thumb) {
        coverEl.dataset.currentThumb = thumb;
        let shown = false;
        const show = (url) => {
          if (shown || coverEl.dataset.currentThumb !== thumb) return;
          shown = true;
          coverEl.style.opacity = '0';
          coverEl.style.transform = 'scale(0.96)';
          setTimeout(() => {
            if (coverEl.dataset.currentThumb !== thumb) return;
            coverEl._tried = null;
            coverEl.onerror = () => { if (coverEl.getAttribute('src')) fullscreenCoverFailed(coverEl); };
            // seen only once it is there: a slow or dead one showed the broken-picture sign
            coverEl.onload = () => { coverEl.style.opacity = '1'; coverEl.style.transform = 'scale(1)'; };
            coverEl.src = url;
            coverEl.style.display = 'block';
          }, 120);
        };
        const big = bigCoverUrl(thumb);
        const preImg = new Image();
        // YouTube answers a size it does not have with a grey 120 x 90 picture
        preImg.onload = () => show(preImg.naturalWidth > 120 ? big : thumb);
        preImg.onerror = () => show(thumb);
        preImg.src = big;
        // no answer: the picture of the video meanwhile (or the small one)
        setTimeout(() => show(/^[\w-]{11}$/.test(String(curTrack.id || '')) ? `https://i.ytimg.com/vi/${curTrack.id}/hqdefault.jpg` : thumb), 2500);
      }
    } else {
      coverEl.dataset.currentThumb = '';
      coverEl.style.display = 'none';
      coverEl.src = '';
    }
  }
  syncTvBanner();
  syncTvLayout();
}

async function updateTvkOutput() {
  const nameEl = document.getElementById('tvk-output-name');
  const batteryEl = document.getElementById('tvk-battery');
  const batteryPctEl = document.getElementById('tvk-battery-pct');
  const batteryLevelEl = document.getElementById('tvk-battery-level');
  const outputContainer = document.getElementById('tvk-output');
  if (!nameEl) return;

  let deviceName = '';
  let batteryLevel = null;

  if (window.electronAPI && typeof window.electronAPI.getAudioOutputInfo === 'function') {
    try {
      const info = await window.electronAPI.getAudioOutputInfo();
      if (info && info.name && info.name !== 'Default output') {
        deviceName = info.name;
      }
      if (info && typeof info.battery === 'number') {
        batteryLevel = info.battery;
      }
    } catch (e) {}
  }

  if (!deviceName) {
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/audio-output-info`);
      if (res.ok) {
        const info = await res.json();
        if (info && info.name && info.name !== 'Default output') {
          deviceName = info.name;
        }
        if (info && typeof info.battery === 'number') {
          batteryLevel = info.battery;
        }
      }
    } catch (e) {}
  }

  if (!deviceName && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioOutputs = devices.filter(d => d.kind === 'audiooutput');
      const audioEl = el.nativeAudio || document.getElementById('native-audio');
      const sinkId = (audioEl && audioEl.sinkId) ? audioEl.sinkId : '';

      let matched = null;
      if (sinkId) {
        matched = audioOutputs.find(d => d.deviceId === sinkId);
      }
      if (!matched) {
        matched = audioOutputs.find(d => d.deviceId === 'default') || audioOutputs[0];
      }

      let label = matched && matched.label ? matched.label.trim() : '';
      label = label.replace(/^Default\s*[-–—:]\s*/i, '').trim();
      if (label && label.toLowerCase() !== 'default') {
        deviceName = label;
      }
    } catch (e) {}
  }

  if (deviceName) nameEl.textContent = deviceName; else I18N.text(nameEl, 'Default output');
  if (outputContainer) { if (deviceName) outputContainer.title = deviceName; else I18N.attr(outputContainer, 'title', 'Default output'); outputContainer.classList.toggle('is-default', !deviceName); }

  if (batteryEl && batteryPctEl && batteryLevelEl) {
    if (batteryLevel !== null && !isNaN(batteryLevel) && batteryLevel >= 0) {
      const clampedPct = Math.max(0, Math.min(100, Math.round(batteryLevel)));
      batteryPctEl.textContent = `${clampedPct}%`;
      const fillH = Math.max(clampedPct > 0 ? 1 : 0, Math.min(12, Math.round(12 * (clampedPct / 100))));
      const fillY = 19 - fillH;
      batteryLevelEl.setAttribute('y', fillY);
      batteryLevelEl.setAttribute('height', fillH);
      batteryLevelEl.setAttribute('x', '8');
      batteryLevelEl.setAttribute('width', '8');
      batteryEl.classList.remove('hidden');
      batteryEl.classList.toggle('battery-low', clampedPct <= 20);
      I18N.attr(batteryEl, 'title', 'Battery level: {0}%', clampedPct);
    } else {
      batteryEl.classList.add('hidden');
    }
  }
}

function openTvKaraoke() {
  if (!el.tvKaraoke || !el.lyricsContainer) return;
  if (state.isTvKaraokeOpen) return;
  state.isTvKaraokeOpen = true;
  if (!animationFrameId) { hasDrawnPausedFrame = false; startVisualizers(); }

  lyricsContainerParent = el.lyricsContainer.parentElement;
  lyricsContainerSibling = el.lyricsContainer.nextSibling;

  if (el.tvKaraokeContent) {
    el.tvKaraokeContent.appendChild(el.lyricsContainer);
  }
  if (el.lyricsContainer) {
    el.lyricsContainer.style.paddingTop = '';
    el.lyricsContainer.style.paddingBottom = '';
    el.lyricsContainer.scrollTop = 0;
  }
  updateTvKaraokeMeta();
  syncTvBanner();
  syncTvLayout();
  el.tvKaraoke.classList.remove('hidden');
  document.body.classList.add('tvk-open'); // the moving background comes along (features/canvas-bg.js)
  syncTvkAmbientPlayback();
  applyTvk();
  syncTvkUI();
  resetTvIdleTimer();
  resizeCanvases();
  if (state.isPlaying) {
    if (audioEngine && audioEngine.setAnalyserEnabled) audioEngine.setAnalyserEnabled(true);
    startVisualizers();
  }

  cancelAnimationFrame(lyricsScrollRaf);
  renderLyricsView();
  const syncTvLyrics = () => {
    updateLyricsPadding();
    state.forceSnapLyrics = true;
    state.forceLyricsScroll = true;
    state.lastActiveLyricIdx = -1;
    if (el.nativeAudio) {
      const cur = el.nativeAudio.currentTime || 0;
      const dur = el.nativeAudio.duration || (state.currentTrack ? state.currentTrack.duration : 0);
      updateSyncedLyricsHighlight(cur);
      syncTvkProgress(cur, dur);
    }
  };
  syncTvLyrics();
  requestAnimationFrame(syncTvLyrics);
  setTimeout(syncTvLyrics, 50);
  setTimeout(syncTvLyrics, 150);
  const isTvPlaying = !!(state.isPlaying && el.nativeAudio && !el.nativeAudio.paused);
  updatePlayPauseButton(isTvPlaying, state.isBuffering);
  setPlayPauseState(isTvPlaying, false);
  updateTvkOutput();
  if (tvkOutputInterval) clearInterval(tvkOutputInterval);
  tvkOutputInterval = setInterval(updateTvkOutput, 8000);
}

function closeTvKaraoke() {
  if (!state.isTvKaraokeOpen || !el.tvKaraoke) return;
  state.isTvKaraokeOpen = false;
  clearTimeout(tvIdleTimer);
  if (tvkOutputInterval) {
    clearInterval(tvkOutputInterval);
    tvkOutputInterval = null;
  }
  const tvkPanel = document.getElementById('tvk-panel');
  if (tvkPanel) {
    tvkPanel.classList.remove('open');
    const btnSettings = document.getElementById('btn-tvk-settings');
    if (btnSettings) btnSettings.classList.remove('open');
  }
  el.tvKaraoke.classList.remove('tv-idle');
  el.tvKaraoke.classList.add('hidden');
  document.body.classList.remove('tvk-open');
  syncTvkAmbientPlayback();

  const targetParent = (lyricsContainerParent && lyricsContainerParent.isConnected)
    ? lyricsContainerParent
    : (document.querySelector('.lyrics-section') || (el.rightPanel && el.rightPanel.querySelector('.lyrics-section')));
  if (targetParent && el.lyricsContainer) {
    if (lyricsContainerSibling && lyricsContainerSibling.parentNode === targetParent) {
      targetParent.insertBefore(el.lyricsContainer, lyricsContainerSibling);
    } else {
      targetParent.appendChild(el.lyricsContainer);
    }
  }
  if (el.lyricsContainer) {
    el.lyricsContainer.style.paddingTop = '';
    el.lyricsContainer.style.paddingBottom = '';
    el.lyricsContainer.scrollTop = 0;
  }

  cancelAnimationFrame(lyricsScrollRaf);
  renderLyricsView();
  const syncSidebarLyrics = () => {
    updateLyricsPadding();
    state.forceSnapLyrics = true;
    state.forceLyricsScroll = true;
    state.lastActiveLyricIdx = -1;
    if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
  };
  syncSidebarLyrics();
  requestAnimationFrame(syncSidebarLyrics);
  setTimeout(syncSidebarLyrics, 50);
  setTimeout(syncSidebarLyrics, 150);
  setTimeout(syncSidebarLyrics, 300);
}

function getTvk() {
  try {
    const raw = localStorage.getItem('eclipse_tvk');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        font: parsed.font || TVK_DEFAULTS.font,
        align: ['left', 'center', 'right'].includes(parsed.align) ? parsed.align : TVK_DEFAULTS.align,
        size: Number(parsed.size) || TVK_DEFAULTS.size,
        weight: Number(parsed.weight) || TVK_DEFAULTS.weight,
        gap: (parsed.gap !== undefined && !isNaN(Number(parsed.gap))) ? Number(parsed.gap) : TVK_DEFAULTS.gap,
        anim: parsed.anim || TVK_DEFAULTS.anim,
        speed: Number(parsed.speed) || TVK_DEFAULTS.speed
      };
    }
  } catch (_) {}
  return { ...TVK_DEFAULTS };
}

function saveTvk(settings) {
  try {
    localStorage.setItem('eclipse_tvk', JSON.stringify(settings));
  } catch (_) {}
}

function updateTvkVisualizerSetting(enabled) {
  const on = enabled !== false && enabled !== 'false';
  localStorage.setItem('eclipse_tvk_visualizer', on ? 'true' : 'false');
  const tv = document.getElementById('tv-karaoke');
  if (tv) {
    tv.classList.toggle('no-tvk-visualizer', !on);
  }
  const btnTvkVis = document.getElementById('btn-tvk-visualizer');
  if (btnTvkVis) btnTvkVis.classList.toggle('active', on);
  const btnTvkVisSetting = document.getElementById('btn-tvk-visualizer-setting');
  if (btnTvkVisSetting) btnTvkVisSetting.classList.toggle('active', on);
  if (on && state.isPlaying) {
    if (audioEngine && audioEngine.setAnalyserEnabled) audioEngine.setAnalyserEnabled(true);
    startVisualizers();
  }
}

function updateTvkVisualizerLyricsSetting(enabled) {
  const on = enabled === true || enabled === 'true';
  localStorage.setItem('eclipse_tvk_visualizer_lyrics', on ? 'true' : 'false');
  const tv = document.getElementById('tv-karaoke');
  if (tv) {
    tv.classList.toggle('tvk-show-lyrics-visualizer', on);
  }
  const btnTvkVisLyrics = document.getElementById('btn-tvk-visualizer-lyrics');
  if (btnTvkVisLyrics) btnTvkVisLyrics.classList.toggle('active', on);
  const btnTvkVisLyricsSetting = document.getElementById('btn-tvk-visualizer-lyrics-setting');
  if (btnTvkVisLyricsSetting) btnTvkVisLyricsSetting.classList.toggle('active', on);
  if (on && state.isPlaying) {
    if (audioEngine && audioEngine.setAnalyserEnabled) audioEngine.setAnalyserEnabled(true);
    startVisualizers();
  }
}

function updateTvkVisualizerOpacity(opacityVal) {
  let val = parseInt(opacityVal, 10);
  if (isNaN(val)) val = 85;
  val = Math.max(10, Math.min(100, val));
  localStorage.setItem('eclipse_tvk_visualizer_opacity', val.toString());

  const norm = (val / 100).toFixed(2);
  const tv = document.getElementById('tv-karaoke');
  if (tv) {
    tv.style.setProperty('--tvk-vis-opacity', norm);
  }

  const sliderPanel = document.getElementById('tvk-vis-opacity');
  if (sliderPanel && parseInt(sliderPanel.value, 10) !== val) sliderPanel.value = val;
  const valPanel = document.getElementById('val-tvk-vis-opacity');
  if (valPanel) valPanel.textContent = `${val}%`;

  const sliderSetting = document.getElementById('slider-tvk-vis-opacity-setting');
  if (sliderSetting && parseInt(sliderSetting.value, 10) !== val) sliderSetting.value = val;
  const valSetting = document.getElementById('val-tvk-vis-opacity-setting');
  if (valSetting) valSetting.textContent = `${val}%`;
}

function applyTvk() {
  const tv = document.getElementById('tv-karaoke');
  if (!tv) return;
  const s = getTvk();
  const font = TVK_FONTS[s.font] || s.font || 'inherit';
  if (s.font === 'sf' || font.includes('SF Pro')) {
    ensureSfFontLoaded();
  }
  const align = ['left', 'center', 'right'].includes(s.align) ? s.align : 'center';
  const scale = (Number(s.size) || 100) / 100;
  const weight = Number(s.weight) || 700;
  const gap = (s.gap !== undefined && !isNaN(Number(s.gap))) ? Number(s.gap) : 16;
  const speed = Number(s.speed) || 900;
  const anim = ['smooth', 'slide', 'fade', 'pop', 'none'].includes(s.anim) ? s.anim : 'slide';

  tv.style.setProperty('--tvk-font', font);
  tv.style.setProperty('--tvk-scale', String(scale));
  tv.style.setProperty('--tvk-weight', String(weight));
  tv.style.setProperty('--tvk-gap', `${gap}px`);
  tv.style.setProperty('--tvk-speed', `${speed}ms`);
  tv.setAttribute('data-tvk-anim', anim);
  tv.setAttribute('data-tvk-align', align);

  const tvkVisOn = localStorage.getItem('eclipse_tvk_visualizer') !== 'false';
  tv.classList.toggle('no-tvk-visualizer', !tvkVisOn);
  const tvkVisLyricsOn = localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true';
  tv.classList.toggle('tvk-show-lyrics-visualizer', tvkVisLyricsOn);
  const visOpacity = parseInt(localStorage.getItem('eclipse_tvk_visualizer_opacity') || '85', 10);
  tv.style.setProperty('--tvk-vis-opacity', (Math.max(10, Math.min(100, visOpacity)) / 100).toFixed(2));
}

function syncTvkUI() {
  const s = getTvk();
  const selFont = document.getElementById('tvk-font');
  const sliderSize = document.getElementById('tvk-size');
  const sliderWeight = document.getElementById('tvk-weight');
  const sliderGap = document.getElementById('tvk-gap');
  const selAnim = document.getElementById('tvk-anim');
  const sliderSpeed = document.getElementById('tvk-speed');

  const valSize = document.getElementById('val-tvk-size');
  const valWeight = document.getElementById('val-tvk-weight');
  const valGap = document.getElementById('val-tvk-gap');
  const valSpeed = document.getElementById('val-tvk-speed');

  const fontVal = TVK_FONTS[s.font] || s.font;
  if (selFont) {
    selFont.value = fontVal;
    if (!selFont.value) selFont.value = s.font;
  }
  const fontLabel = document.getElementById('tvk-font-label');
  const fontMenu = document.getElementById('tvk-font-menu');
  if (fontMenu) {
    const options = fontMenu.querySelectorAll('.m3-dropdown-option');
    let matched = false;
    options.forEach(opt => {
      const isMatch = opt.dataset.value === s.font || opt.dataset.value === fontVal;
      opt.classList.toggle('selected', isMatch);
      if (isMatch) {
        if (fontLabel) fontLabel.textContent = opt.textContent;
        matched = true;
      }
    });
    if (!matched && fontLabel) I18N.text(fontLabel, 'Default');
  }

  const alignGroup = document.getElementById('tvk-align-group');
  if (alignGroup) {
    alignGroup.querySelectorAll('.tvk-pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === s.align);
    });
  }

  const animGroup = document.getElementById('tvk-anim-group');
  if (animGroup) {
    animGroup.querySelectorAll('.tvk-pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === s.anim);
    });
  }
  if (selAnim) selAnim.value = s.anim;

  if (sliderSize) sliderSize.value = s.size;
  if (sliderWeight) sliderWeight.value = s.weight;
  if (sliderGap) sliderGap.value = s.gap;
  if (sliderSpeed) sliderSpeed.value = s.speed;

  if (valSize) valSize.textContent = `${s.size}%`;
  if (valWeight) valWeight.textContent = `${s.weight}`;
  if (valGap) valGap.textContent = `${s.gap}px`;
  if (valSpeed) valSpeed.textContent = `${s.speed}ms`;

  const tvkVisOn = localStorage.getItem('eclipse_tvk_visualizer') !== 'false';
  const btnTvkVis = document.getElementById('btn-tvk-visualizer');
  if (btnTvkVis) btnTvkVis.classList.toggle('active', tvkVisOn);
  const btnTvkVisSetting = document.getElementById('btn-tvk-visualizer-setting');
  if (btnTvkVisSetting) btnTvkVisSetting.classList.toggle('active', tvkVisOn);

  const tvkVisLyricsOn = localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true';
  const btnTvkVisLyrics = document.getElementById('btn-tvk-visualizer-lyrics');
  if (btnTvkVisLyrics) btnTvkVisLyrics.classList.toggle('active', tvkVisLyricsOn);
  const btnTvkVisLyricsSetting = document.getElementById('btn-tvk-visualizer-lyrics-setting');
  if (btnTvkVisLyricsSetting) btnTvkVisLyricsSetting.classList.toggle('active', tvkVisLyricsOn);

  const visOpacity = parseInt(localStorage.getItem('eclipse_tvk_visualizer_opacity') || '85', 10);
  const sliderTvkVisOpacity = document.getElementById('tvk-vis-opacity');
  if (sliderTvkVisOpacity) sliderTvkVisOpacity.value = visOpacity;
  const valTvkVisOpacity = document.getElementById('val-tvk-vis-opacity');
  if (valTvkVisOpacity) valTvkVisOpacity.textContent = `${visOpacity}%`;

  const sliderTvkVisOpacitySetting = document.getElementById('slider-tvk-vis-opacity-setting');
  if (sliderTvkVisOpacitySetting) sliderTvkVisOpacitySetting.value = visOpacity;
  const valTvkVisOpacitySetting = document.getElementById('val-tvk-vis-opacity-setting');
  if (valTvkVisOpacitySetting) valTvkVisOpacitySetting.textContent = `${visOpacity}%`;
}

function initTvk() {
  applyTvk();
  syncTvkUI();

  const btnSettings = document.getElementById('btn-tvk-settings');
  const panel = document.getElementById('tvk-panel');
  const btnReset = document.getElementById('btn-tvk-reset');

  const selFont = document.getElementById('tvk-font');
  const fontDropdown = document.getElementById('tvk-font-dropdown');
  const fontTrigger = document.getElementById('tvk-font-trigger');
  const fontMenu = document.getElementById('tvk-font-menu');

  const alignGroup = document.getElementById('tvk-align-group');
  const animGroup = document.getElementById('tvk-anim-group');

  const sliderSize = document.getElementById('tvk-size');
  const sliderWeight = document.getElementById('tvk-weight');
  const sliderGap = document.getElementById('tvk-gap');
  const selAnim = document.getElementById('tvk-anim');
  const sliderSpeed = document.getElementById('tvk-speed');

  const valSize = document.getElementById('val-tvk-size');
  const valWeight = document.getElementById('val-tvk-weight');
  const valGap = document.getElementById('val-tvk-gap');
  const valSpeed = document.getElementById('val-tvk-speed');

  if (btnSettings && panel) {
    btnSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = panel.classList.contains('open');
      if (!isOpen) {
        panel.classList.add('open');
        btnSettings.classList.add('open');
        if (el.tvKaraoke) el.tvKaraoke.classList.remove('tv-idle');
        clearTimeout(tvIdleTimer);
      } else {
        panel.classList.remove('open');
        btnSettings.classList.remove('open');
        if (fontDropdown) fontDropdown.classList.remove('open');
        resetTvIdleTimer();
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (!panel || !panel.classList.contains('open')) return;
    if (!panel.contains(e.target) && (!btnSettings || !btnSettings.contains(e.target))) {
      panel.classList.remove('open');
      if (btnSettings) btnSettings.classList.remove('open');
      if (fontDropdown) fontDropdown.classList.remove('open');
      resetTvIdleTimer();
    }
  });

  if (fontTrigger && fontDropdown) {
    fontTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      fontDropdown.classList.toggle('open');
    });
  }

  if (fontMenu) {
    fontMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        if (selFont) selFont.value = val;
        const current = getTvk();
        current.font = val;
        saveTvk(current);
        applyTvk();
        syncTvkUI();
        if (fontDropdown) fontDropdown.classList.remove('open');
      });
    });
  }

  if (alignGroup) {
    alignGroup.querySelectorAll('.tvk-pill-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = btn.dataset.value;
        const current = getTvk();
        current.align = val;
        saveTvk(current);
        applyTvk();
        syncTvkUI();
      });
    });
  }

  if (animGroup) {
    animGroup.querySelectorAll('.tvk-pill-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = btn.dataset.value;
        if (selAnim) selAnim.value = val;
        const current = getTvk();
        current.anim = val;
        saveTvk(current);
        applyTvk();
        syncTvkUI();
      });
    });
  }

  const onTvkInput = () => {
    const current = getTvk();
    const tvk = {
      font: (selFont && selFont.value) || current.font || 'inherit',
      align: current.align || 'center',
      size: Number(sliderSize && sliderSize.value) || 100,
      weight: Number(sliderWeight && sliderWeight.value) || 700,
      gap: (sliderGap && sliderGap.value !== undefined) ? Number(sliderGap.value) : 16,
      anim: (selAnim && selAnim.value) || current.anim || 'smooth',
      speed: Number(sliderSpeed && sliderSpeed.value) || 350
    };
    saveTvk(tvk);
    applyTvk();
    if (valSize) valSize.textContent = `${tvk.size}%`;
    if (valWeight) valWeight.textContent = `${tvk.weight}`;
    if (valGap) valGap.textContent = `${tvk.gap}px`;
    if (valSpeed) valSpeed.textContent = `${tvk.speed}ms`;
  };

  [selFont, sliderSize, sliderWeight, sliderGap, selAnim, sliderSpeed].forEach(input => {
    if (!input) return;
    input.addEventListener('input', onTvkInput);
    input.addEventListener('change', onTvkInput);
  });

  const btnTvkVis = document.getElementById('btn-tvk-visualizer');
  if (btnTvkVis) {
    btnTvkVis.addEventListener('click', () => {
      const cur = localStorage.getItem('eclipse_tvk_visualizer') !== 'false';
      updateTvkVisualizerSetting(!cur);
    });
  }
  const btnTvkVisSetting = document.getElementById('btn-tvk-visualizer-setting');
  if (btnTvkVisSetting) {
    btnTvkVisSetting.addEventListener('click', () => {
      const cur = localStorage.getItem('eclipse_tvk_visualizer') !== 'false';
      updateTvkVisualizerSetting(!cur);
    });
  }

  const btnTvkVisLyrics = document.getElementById('btn-tvk-visualizer-lyrics');
  if (btnTvkVisLyrics) {
    btnTvkVisLyrics.addEventListener('click', () => {
      const cur = localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true';
      updateTvkVisualizerLyricsSetting(!cur);
    });
  }
  const btnTvkVisLyricsSetting = document.getElementById('btn-tvk-visualizer-lyrics-setting');
  if (btnTvkVisLyricsSetting) {
    btnTvkVisLyricsSetting.addEventListener('click', () => {
      const cur = localStorage.getItem('eclipse_tvk_visualizer_lyrics') === 'true';
      updateTvkVisualizerLyricsSetting(!cur);
    });
  }

  const sliderTvkVisOpacity = document.getElementById('tvk-vis-opacity');
  if (sliderTvkVisOpacity) {
    const onOpInput = (e) => {
      updateTvkVisualizerOpacity(e.target.value);
    };
    sliderTvkVisOpacity.addEventListener('input', onOpInput);
    sliderTvkVisOpacity.addEventListener('change', onOpInput);
  }
  const sliderTvkVisOpacitySetting = document.getElementById('slider-tvk-vis-opacity-setting');
  if (sliderTvkVisOpacitySetting) {
    const onOpInput = (e) => {
      updateTvkVisualizerOpacity(e.target.value);
    };
    sliderTvkVisOpacitySetting.addEventListener('input', onOpInput);
    sliderTvkVisOpacitySetting.addEventListener('change', onOpInput);
  }

  const sliderVizSmooth = document.getElementById('slider-viz-smooth');
  const valVizSmooth = document.getElementById('val-viz-smooth');
  if (sliderVizSmooth) {
    const saved = localStorage.getItem('eclipse_viz_smooth');
    if (saved !== null) sliderVizSmooth.value = saved;
    if (valVizSmooth) valVizSmooth.textContent = `${sliderVizSmooth.value}%`;
    const onSmoothInput = (e) => {
      const v = e.target.value;
      if (valVizSmooth) valVizSmooth.textContent = `${v}%`;
      localStorage.setItem('eclipse_viz_smooth', v);
    };
    sliderVizSmooth.addEventListener('input', onSmoothInput);
    sliderVizSmooth.addEventListener('change', onSmoothInput);
  }

  const sliderVizSens = document.getElementById('slider-viz-sens');
  const valVizSens = document.getElementById('val-viz-sens');
  if (sliderVizSens) {
    const saved = localStorage.getItem('eclipse_viz_sens');
    if (saved !== null) sliderVizSens.value = saved;
    if (valVizSens) valVizSens.textContent = `${sliderVizSens.value}%`;
    const onSensInput = (e) => {
      const v = e.target.value;
      if (valVizSens) valVizSens.textContent = `${v}%`;
      localStorage.setItem('eclipse_viz_sens', v);
    };
    sliderVizSens.addEventListener('input', onSensInput);
    sliderVizSens.addEventListener('change', onSensInput);
  }

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      saveTvk(TVK_DEFAULTS);
      updateTvkVisualizerSetting(true);
      updateTvkVisualizerLyricsSetting(false);
      updateTvkVisualizerOpacity(85);
      applyTvk();
      syncTvkUI();
    });
  }
}

function openCustomLyricsEditor() {
  if (!state.currentTrack) {
    eclipseShowToast(Tm('Play a track first to add lyrics'), 'info');
    return;
  }
  if (el.customLyricsTrackTitle) el.customLyricsTrackTitle.textContent = (state.currentTrack.title || T('untitled'));
  if (el.customLyricsTrackArtist) el.customLyricsTrackArtist.textContent = (state.currentTrack.artist || '');

  // the editor stays open across song changes: remember which song it is for
  customLyricsFor = { title: state.currentTrack.title || '', artist: state.currentTrack.artist || '', id: state.currentTrack.id || '' };
  if (state.syncedLyrics.length > 0) {
    // keep the timestamps, or fixing a typo in synced lyrics saved them unsynced
    if (el.customLyricsTextarea) el.customLyricsTextarea.value = state.syncedLyrics.map(l => (l.time >= 0 ? `${lrcStamp(l.time)}${l.text}` : l.text)).join('\n');
  } else {
    if (el.customLyricsTextarea) el.customLyricsTextarea.value = '';
  }
  if (el.customLyricsModal) {
    eclipseOpenModal(el.customLyricsModal);
    if (el.customLyricsTextarea) setTimeout(() => el.customLyricsTextarea.focus(), 100);
  }
}

function closeCustomLyricsEditor() {
  if (el.customLyricsModal) eclipseCloseModal(el.customLyricsModal);
}

async function saveCustomLyrics() {
  if (!customLyricsFor || !el.customLyricsTextarea) return;
  const text = el.customLyricsTextarea.value.trim();

  const { title, artist, id } = customLyricsFor;

  try {
    // kept by the video, not by its name: another video of that name keeps its own lyrics
    const res = await fetch(
      `http://127.0.0.1:${state.serverPort}/api/save-custom-lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&id=${encodeURIComponent(id || '')}`,
                            {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ lyrics: text })
                            }
    );
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Save failed');
    if (isCurrentSong({ title, artist }) && state.currentTrack) setLyricsOffset(state.currentTrack, 0);

    eclipseShowToast(text ? Tm('Lyrics saved successfully') : Tm('Lyrics removed'), 'info');
    closeCustomLyricsEditor();
    if (isCurrentSong({ title, artist })) loadSyncedLyrics(title, artist, state.loadToken);
  } catch (e) {
    eclipseShowToast(Tm('Failed to save lyrics: {0}', e.message), 'error');
  }
}

function updateSyncProgress() {
  const synced = syncState.lines.filter(l => l.time !== null).length;
  const total = syncState.lines.length;
  if (el.syncProgressText) I18N.text(el.syncProgressText, '{0} / {1} lines synced', synced, total);
}

function syncTvkProgress(cur, dur) {
  const slider = document.getElementById('tvk-seek-slider');
  const curEl = document.getElementById('tvk-time-current');
  const durEl = document.getElementById('tvk-time-duration');
  if (!dur || !Number.isFinite(dur)) dur = (state.currentTrack && Number(state.currentTrack.duration)) || 0;
  if (curEl && !tvkSeekDragging) { const t = formatDuration(cur || 0); if (curEl.textContent !== t) curEl.textContent = t; }
  if (durEl) { const d = formatDuration(dur || 0); if (durEl.textContent !== d) durEl.textContent = d; }
  if (slider && !tvkSeekDragging && dur > 0) {
    const v = String(Math.round(Math.max(0, Math.min(1, (cur || 0) / dur)) * 1000));
    if (slider.value !== v) slider.value = v;
  }
}

function paintTvkLayer(canvas, colors, seed) {
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const rgb = (c) => `${c[0]}, ${c[1]}, ${c[2]}`;
  const c0 = colors[0];
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, `rgb(${rgb(c0)})`);
  base.addColorStop(0.5, `rgb(${rgb(colors[1] || c0)})`);
  base.addColorStop(1, `rgb(${rgb(colors[2] || c0)})`);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const spots = [[0.12, 0.18], [0.85, 0.15], [0.22, 0.82], [0.82, 0.78], [0.48, 0.32], [0.55, 0.68], [0.18, 0.48], [0.88, 0.46], [0.36, 0.14], [0.66, 0.88]];
  for (let i = 0; i < 10; i++) {
    const [px, py] = spots[(i + seed) % spots.length];
    const col = colors[(i + seed) % colors.length] || c0;
    const r = (0.48 + (i % 3) * 0.12) * Math.max(w, h);
    const g = ctx.createRadialGradient(px * w, py * h, 0, px * w, py * h, r);
    g.addColorStop(0, `rgba(${rgb(col)}, 0.92)`);
    g.addColorStop(0.45, `rgba(${rgb(col)}, 0.48)`);
    g.addColorStop(1, `rgba(${rgb(col)}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(0, 0, w, h);
}

async function syncTvkAmbientBg() {
  const host = document.getElementById('tvk-ambient-bg');
  if (!host) return;
  if (!host.firstElementChild) host.innerHTML = '<canvas class="tvk-liquid-layer" width="96" height="54"></canvas><canvas class="tvk-liquid-layer tvk-liquid-layer-b" width="96" height="54"></canvas>';
  const thumb = state.currentTrack ? getTrackThumbUrl(state.currentTrack) : '';
  if (thumb === tvkAmbientCover) return;
  tvkAmbientCover = thumb;
  const colors = await extractCoverPalette(thumb);
  if (tvkAmbientCover !== thumb) return;
  const [a, b] = host.querySelectorAll('canvas');
  paintTvkLayer(a, colors, 0);
  paintTvkLayer(b, colors, 5);
}

function setTvkAmbient(on) {
  const tv = el.tvKaraoke || document.getElementById('tv-karaoke');
  if (!tv) return;
  tv.classList.toggle('tvk-ambient-on', !!on);
  if (window.EclipseCanvas) window.EclipseCanvas.sync();
  if (on) syncTvkAmbientBg();
}

// the drifting layers only move while fullscreen karaoke is on screen
function syncTvkAmbientPlayback() {
  const tv = el.tvKaraoke || document.getElementById('tv-karaoke');
  if (!tv) return;
  tv.classList.toggle('tvk-bg-paused', !state.isTvKaraokeOpen || tv.classList.contains('hidden') || document.hidden || isPhoneApp);
}

function miniLyricsShown() {
  return document.body.classList.contains('mini') && document.body.classList.contains('mini-lyrics-on');
}

function renderMiniLyrics() {
  const box = document.getElementById('mini-lyrics-container');
  if (!box) return;
  miniLyricsLastIdx = -2;
  const lines = state.syncedLyrics || [];
  if (!lines.length) { box.innerHTML = '<div class="mini-lyrics-empty" data-i18n>No lyrics</div>'; return; }
  box.innerHTML = '';
  const words = getAdv('karaoke_words', true) && state.lyricsMode === 'word';
  lines.forEach((line, index) => {
    const div = document.createElement('div');
    div.className = 'mini-lyric-line';
    div.id = `mini-lyric-line-${index}`;
    div.setAttribute('dir', 'auto');
    if (words) div.innerHTML = lyricWordSpans(line);
    else div.textContent = line.text || '';
    if (line.time >= 0) div.addEventListener('click', () => { const t = getLineStartTime(index); if (el.nativeAudio && t >= 0) el.nativeAudio.currentTime = t; });
    box.appendChild(div);
  });
  if (miniLyricsShown() && el.nativeAudio) updateMiniLyricsHighlight(el.nativeAudio.currentTime || 0);
}

function updateMiniLyricsHighlight(currentTime) {
  const lines = state.syncedLyrics || [];
  const box = document.getElementById('mini-lyrics-container');
  if (!box || !lines.length || !state.isWindowVisible || !miniLyricsShown()) return;
  const t = currentTime + (state.isCustomLyrics ? 0.25 : 0);
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    const start = getLineStartTime(i);
    if (start >= 0 && start <= t) active = i;
    else if (start > t) break;
  }
  if (active !== miniLyricsLastIdx) {
    const prev = box.querySelector('.mini-lyric-line.active');
    if (prev) {
      prev.classList.remove('active');
      prev.querySelectorAll('.lyric-word').forEach((w) => { w.className = 'lyric-word past-word'; });
    }
    const cur = active >= 0 ? document.getElementById(`mini-lyric-line-${active}`) : null;
    if (cur) {
      cur.classList.add('active');
      const top = box.scrollTop + cur.getBoundingClientRect().top - box.getBoundingClientRect().top;
      box.scrollTo({ top: Math.max(0, top - box.clientHeight / 2 + cur.clientHeight / 2), behavior: document.body.classList.contains('perf') ? 'auto' : 'smooth' });
    }
    miniLyricsLastIdx = active;
  }
  if (active < 0) return;
  const cur = document.getElementById(`mini-lyric-line-${active}`);
  const spans = cur ? cur.querySelectorAll('.lyric-word') : [];
  if (!spans.length) return;
  const timed = lineTimedWords(lines[active]);
  let idx;
  if (timed && timed.length === spans.length) idx = timedWordIndex(timed, t);
  else {
    const start = getLineStartTime(active);
    const p = Math.min(0.999, Math.max(0, (t - start) / Math.max(0.5, getLineEndTime(active) - start)));
    idx = Math.floor(p * spans.length);
  }
  spans.forEach((w, i) => { w.className = i < idx ? 'lyric-word past-word' : i === idx ? 'lyric-word active-word' : 'lyric-word'; });
}

// ---- lyrics source (LRCLIB or Genius first) and word timings for word-by-word karaoke ----
// A song's own saved lyrics are always read first, whatever the source, so "Custom" is no longer a source to
// pick: a phone left on it (by saving lyrics, or by cycling the source) goes back to LRCLIB.
function releaseStuckCustomSource() {
  try {
    // Custom is no source to pick, and Musixmatch was taken out (it refuses the app: placeholder tokens)
    if (/^(custom|musixmatch)$/.test(localStorage.getItem('eclipse_lyrics_source') || '')) localStorage.setItem('eclipse_lyrics_source', 'lrclib');
  } catch (e) {}
}

// the source picked for this song with the player's source button wins over the default in Settings
function lyricsSourcePref(track) {
  releaseStuckCustomSource();
  const t = track || (typeof state !== 'undefined' ? state.currentTrack : null);
  const mine = (typeof window !== 'undefined' && window.EclipseSongMemory) && t ? (typeof window !== 'undefined' && window.EclipseSongMemory).sourceFor(t) : undefined;
  if (mine && !/^(custom|musixmatch)$/.test(mine)) return mine;
  return localStorage.getItem('eclipse_lyrics_source') || 'lrclib';
}

// the words to show for a line, with their times when the line has them (null: no times)
function lineTimedWords(line) {
  if (!line || !Array.isArray(line.words) || !line.words.length || !window.EclipseLyricsSources) return null;
  if (line._timedFor !== line.words) {
    line._timed = window.EclipseLyricsSources.timedWords(line.text, line.words);
    line._timedFor = line.words;
  }
  return line._timed;
}

// the word being sung at time t: the first one that hasn't finished yet
function timedWordIndex(timed, t) {
  for (let i = 0; i < timed.length; i++) if (t < timed[i].end) return i;
  return timed.length;
}

function lyricWordSpans(line) {
  const timed = lineTimedWords(line);
  const words = timed ? timed.map((w) => w.text) : String(line.text || '').replace(/<[^>]+>/g, '').trim().split(/\s+/).filter(Boolean);
  return words.map((w, i) => {
    const sep = i === 0 || (CJK_WORD.test(w) && CJK_WORD.test(words[i - 1])) ? '' : ' ';
    return `${sep}<span class="lyric-word" data-word-idx="${i}">${escapeHtml(w)}</span>`;
  }).join('');
}

function lyricsOffsetKey(track) {
  if (!track || !track.id) return '';
  return `${track.platform || ''}:${track.id}`;
}

function cloneSyncedLyrics(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.map((l) => ({
    ...l,
    words: Array.isArray(l.words) ? l.words.map((w) => ({ ...w })) : l.words,
  }));
}

function getLyricsOffset(track) {
  const key = lyricsOffsetKey(track);
  if (!key) return 0;
  try {
    const map = JSON.parse(localStorage.getItem('eclipse_lyrics_offset') || '{}');
    // the same song opened from somewhere else (search, chart, another upload) keeps its offset
    const mine = (typeof window !== 'undefined' && window.EclipseSongMemory) ? (typeof window !== 'undefined' && window.EclipseSongMemory).offsetFor(track) : undefined;
    const v = Number(Object.prototype.hasOwnProperty.call(map, key) ? map[key] : mine);
    if (!Number.isFinite(v)) return 0;
    return Math.max(-10, Math.min(10, Math.round(v * 10) / 10));
  } catch (_) {
    return 0;
  }
}

function setLyricsOffset(track, sec) {
  const key = lyricsOffsetKey(track);
  if (!key) return 0;
  const clamped = Math.max(-10, Math.min(10, Math.round(sec * 10) / 10));
  try {
    const map = JSON.parse(localStorage.getItem('eclipse_lyrics_offset') || '{}');
    if (clamped === 0) delete map[key];
    else map[key] = clamped;
    localStorage.setItem('eclipse_lyrics_offset', JSON.stringify(map));
    if ((typeof window !== 'undefined' && window.EclipseSongMemory)) {
      (typeof window !== 'undefined' && window.EclipseSongMemory).rememberOffset(track, clamped);
      // lyrics lined up by hand stay where they are: the lead-in shift used now is kept with the offset
      const lead = typeof lyricsLeadInShift === 'function' ? lyricsLeadInShift(track, true) : 0;
      (typeof window !== 'undefined' && window.EclipseSongMemory).pinLead(track, clamped === 0 ? null : lead);
    }
  } catch (_) {}
  return clamped;
}

function updateLyricsOffsetUI() {
  const grp = document.getElementById('lyrics-offset-group');
  if (!grp) return;
  const hasSynced = Array.isArray(state.syncedLyrics) && state.syncedLyrics.some((l) => l.time >= 0);
  const isMob = document.documentElement.classList.contains('is-mobile');
  grp.style.display = hasSynced ? (isMob ? 'flex' : 'inline-flex') : 'none';
  const valBtn = document.getElementById('btn-lyrics-offset-reset');
  if (valBtn) {
    const off = getLyricsOffset(state.currentTrack);
    valBtn.textContent = `${off > 0 ? '+' : ''}${off.toFixed(1)}s`;
  }
}

// Some uploads (the official audio of "Bạc Phận": 4.8 s) start with seconds of silence the release the lyrics were
// timed to does not have, so the lyrics ran that far ahead of the music. The first ~256 KB of what plays are decoded
// (some tens of ms) to find where the sound starts.
const LEAD_IN_BYTES = 256 * 1024;
const leadInBySrc = new Map();

function leadInSilence(samples, sampleRate) {
  const win = Math.max(1, Math.round(sampleRate * 0.05));
  for (let i = 0; i + win <= samples.length; i += win) {
    let e = 0;
    for (let j = i; j < i + win; j++) e += samples[j] * samples[j];
    // -60 dB RMS: quieter than any intro, louder than the digital silence of padding
    if (e / win > 1e-6) return i / sampleRate;
  }
  return null;
}

async function readLeadInBytes(src, most = LEAD_IN_BYTES) {
  const res = await fetch(src, { headers: { Range: `bytes=0-${most - 1}` } });
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  while (size < most) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  try { reader.cancel(); } catch (_) {}
  const out = new Uint8Array(Math.min(size, most));
  let at = 0;
  for (const p of parts) { const n = Math.min(p.length, out.length - at); out.set(p.subarray(0, n), at); at += n; if (at >= out.length) break; }
  return packedAacHead(out).buffer;
}

// The songs an iPhone packs into .m4a (mobile/aac-mp4.js) keep their index at the end, so the first bytes alone can't
// be decoded. A box in front of the sound lists the sizes of the first frames: with it they become plain AAC again.
// Any other file comes back as it is.
function packedAacHead(b) {
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const tag = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (b.length < 64 || tag(4) !== 'ftyp') return b;
  const free = u32(0);
  if (free + 18 > b.length || tag(free + 4) !== 'free' || tag(free + 8) !== 'EAAC') return b;
  const [profile, rate, channels] = [b[free + 12], b[free + 13], b[free + 14]];
  const count = (b[free + 16] << 8) | b[free + 17];
  let at = free + u32(free) + 8; // the sound of the first mdat
  const parts = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const p = free + 18 + i * 2;
    const size = (b[p] << 8) | b[p + 1];
    if (at + size > b.length) break;
    const n = size + 7;
    const frame = new Uint8Array(n);
    frame.set([0xFF, 0xF1, (profile << 6) | (rate << 2) | (channels >> 2), ((channels & 3) << 6) | (n >> 11), (n >> 3) & 255, ((n & 7) << 5) | 0x1F, 0xFC]);
    frame.set(b.subarray(at, at + size), 7);
    parts.push(frame);
    total += n;
    at += size;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const f of parts) { out.set(f, o); o += f.length; }
  return out;
}

async function measureLyricsLeadIn(track) {
  const a = el.nativeAudio;
  const src = a && a.currentSrc;
  if (!track || !src || typeof OfflineAudioContext === 'undefined') return;
  let lead = leadInBySrc.get(src);
  if (lead === undefined) {
    lead = null;
    try {
      const buf = await readLeadInBytes(src);
      if (buf && buf.byteLength) {
        const decoded = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(buf);
        lead = leadInSilence(decoded.getChannelData(0), decoded.sampleRate);
      }
    } catch (_) { lead = null; }
    if (leadInBySrc.size > 50) leadInBySrc.clear();
    leadInBySrc.set(src, lead);
  }
  if (state.currentTrack !== track || !el.nativeAudio || el.nativeAudio.currentSrc !== src) return;
  if (state._leadInFor !== track || state._leadIn !== lead) {
    state._leadInFor = track;
    state._leadIn = lead;
    applyLyricsOffset();
  }
}

// the seconds the lyrics are moved for the silence at the start of what plays (0 when they already count it)
function lyricsLeadInShift(track, measuredOnly) {
  if (!measuredOnly && track && (typeof window !== 'undefined' && window.EclipseSongMemory)) {
    const info = state._lyricsFor && state._lyricsFor.track === track ? state._lyricsFor : null;
    const pin = (typeof window !== 'undefined' && window.EclipseSongMemory).leadPinFor(track);
    if (pin !== undefined && info && !info.custom) return pin;
  }
  if (!track || state._leadInFor !== track) return 0;
  const lead = Number(state._leadIn) || 0;
  const info = state._lyricsFor && state._lyricsFor.track === track ? state._lyricsFor : null;
  if (!info || info.custom) return 0;
  // A short silence is the song's own and its lyrics count it already: moved for nothing on every song checked
  // ("See Tình" 2.6 s, "Âm Thầm Bên Em" 1.6 s, "Thằng Điên" 0.9 s). Only a long one can be padding.
  if (lead < 3 || lead > 10) return 0;
  // and it makes the upload longer than the release the lyrics were timed to
  const dur = lyricsTrackDuration();
  if (info.srcDur > 0 && dur > 0 && dur - info.srcDur < lead / 2) return 0;
  return Math.round(lead * 10) / 10;
}

function applyLyricsOffset() {
  if (!Array.isArray(state.syncedLyricsBase)) return;
  const offset = getLyricsOffset(state.currentTrack) + (typeof lyricsLeadInShift === 'function' ? lyricsLeadInShift(state.currentTrack) : 0);
  state.syncedLyrics = state.syncedLyricsBase.map((l) => ({
    ...l,
    time: l.time < 0 ? -1 : l.time + offset,
    words: Array.isArray(l.words)
      ? l.words.map((w) => ({
          ...w,
          start: w.start < 0 ? -1 : w.start + offset,
          end: w.end < 0 ? -1 : w.end + offset,
        }))
      : l.words,
  }));
  updateLyricsOffsetUI();
  renderLyricsView();
  if (typeof renderMiniLyrics === 'function') renderMiniLyrics();
  if (el.nativeAudio) updateSyncedLyricsHighlight(el.nativeAudio.currentTime || 0);
  window.dispatchEvent(new Event('eclipse:lyrics'));
}
