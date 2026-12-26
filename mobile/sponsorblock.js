// SponsorBlock integration for Eclipse Mobile: skips sponsor/selfpromo/music_offtopic segments on YouTube tracks.
const { DEFAULT_CATEGORIES, parseSegments, segmentToSkip } = require('./sponsorblock-core');

const KEY_ENABLED = 'eclipse_sponsorblock';
const CACHE = new Map();

async function sha256HexPrefix4(text) {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(buf);
  return Array.from(bytes.slice(0, 2)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchSegments(videoId, categories) {
  if (!videoId) return [];
  if (CACHE.has(videoId)) return CACHE.get(videoId);
  const cats = encodeURIComponent(JSON.stringify(categories));
  try {
    const prefix = await sha256HexPrefix4(videoId);
    const url = prefix
      ? `https://sponsor.ajay.app/api/skipSegments/${prefix}?categories=${cats}`
      : `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`;
    const res = await fetch(url);
    if (!res.ok) {
      if (CACHE.size >= 100) CACHE.delete(CACHE.keys().next().value);
      CACHE.set(videoId, []);
      return [];
    }
    const data = await res.json();
    let raw = [];
    if (prefix && Array.isArray(data)) {
      const match = data.find((entry) => entry && entry.videoID === videoId);
      raw = match && Array.isArray(match.segments) ? match.segments : [];
    } else if (Array.isArray(data)) {
      raw = data;
    }
    const parsed = parseSegments(raw, categories);
    if (CACHE.size >= 100) CACHE.delete(CACHE.keys().next().value);
    CACHE.set(videoId, parsed);
    return parsed;
  } catch {
    return [];
  }
}

module.exports = function sponsorblock() {
  if (typeof window === 'undefined') return;
  const core = () => window.EclipseCore;
  let currentId = '';
  let segments = [];
  let skipped = new Set();

  async function onTrack() {
    const c = core();
    const t = c && c.state && c.state.currentTrack;
    const vid = t && (t.platform === 'youtube' || !t.platform) ? (t.id || '') : '';
    if (!vid || vid === currentId) return;
    currentId = vid;
    segments = [];
    skipped = new Set();
    if (localStorage.getItem(KEY_ENABLED) !== '1') return;
    segments = await fetchSegments(vid, DEFAULT_CATEGORIES);
  }

  function onTimeUpdate() {
    if (localStorage.getItem(KEY_ENABLED) !== '1') return;
    const c = core();
    const a = c && c.audio;
    if (!a || !segments.length) return;
    const hit = segmentToSkip(a.currentTime, segments, skipped);
    if (!hit) return;
    skipped.add(hit.uuid);
    if (typeof c.seek === 'function') c.seek(hit.end);
    else a.currentTime = hit.end;
    if (typeof c.toast === 'function') c.toast(window.EclipseI18n ? window.EclipseI18n.Tm('Skipped sponsor segment') : 'Skipped sponsor segment');
  }

  window.addEventListener('eclipse:track', onTrack);
  const attachAudio = () => {
    const a = core() && core().audio;
    if (a && !a.__sbAttached) {
      a.__sbAttached = true;
      a.addEventListener('timeupdate', onTimeUpdate);
    }
  };
  window.addEventListener('eclipse:track', attachAudio);
  attachAudio();
};
