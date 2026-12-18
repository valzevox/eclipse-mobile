// Canvas: a short moving video (or a large cover) behind Now Playing, looked up on iTunes by title + artist.
// Ported from eclipse-pc/src/server/server.js (fetchCanvasForTrack). Phone differences: the cache is capped
// (oldest out, 200 songs), and among the matching music videos the first one WITH a .m4v/.mp4 preview wins,
// because iTunes often lists the same video twice and the first entry has no previewUrl. Never throws:
// any failure answers { success: true, canvasUrl: null|cover, isVideo: false }. test/canvas-bg.test.js runs it.
'use strict';

const https = require('https');

function upgradeArtwork(url) {
  if (!url || typeof url !== 'string') return null;
  return url.replace(/\/\d+x\d+bb\.(jpg|png)(\?.*)?$/i, '/1000x1000bb.jpg$2');
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMatch(item, reqTitle, reqArtist) {
  if (!item || typeof item !== 'object') return false;
  const cand = normalizeText(item.trackName || item.collectionName || '');
  const target = normalizeText(reqTitle);
  if (!cand || !target) return false;
  if (!(cand === target || cand.includes(target) || target.includes(cand))) {
    const words = target.split(' ').filter((t) => t.length > 1);
    const have = new Set(cand.split(' ').filter((t) => t.length > 1));
    if (!words.length) return false;
    if (words.filter((t) => have.has(t)).length / words.length < 0.7) return false;
  }
  const artist = normalizeText(reqArtist);
  if (artist && artist !== 'unknown' && artist !== 'various artists') {
    const candArtist = normalizeText(item.artistName || '');
    if (!candArtist) return false;
    if (!(candArtist === artist || candArtist.includes(artist) || artist.includes(candArtist))) {
      const words = artist.split(' ').filter((t) => t.length > 1);
      const have = new Set(candArtist.split(' ').filter((t) => t.length > 1));
      if (!words.length || !words.some((t) => have.has(t))) return false;
    }
  }
  return true;
}

const isVideoPreview = (u) => typeof u === 'string' && /^https:\/\//i.test(u) && /\.(m4v|mp4)(\?.*)?$/i.test(u);

// What YouTube adds to titles and channel names, which makes iTunes find nothing:
// "Dynamite (Official MV)", "Song [Lyric Video]", "Song ft. X", "Song | Album", "The Weeknd - Topic", "SomeoneVEVO".
// one part of a title, without its tags ("(Official MV)", "[Lyric Video]", "feat. X", "- Official Audio")
function cleanSegment(title) {
  return String(title || '')
    .replace(/\s*[([][^)\]]*\b(official|mv|m\/v|video|audio|lyrics?|visuali[sz]er|live|performance|4k|hd|hq|remaster(ed)?)\b[^)\]]*[)\]]/gi, ' ')
    .replace(/\s*[([]\s*(feat|ft)\.?\s[^)\]]*[)\]]/gi, ' ')
    // release variants: "Seven - Explicit Ver.", "(Clean)", "- Radio Edit", "(Chill Version)"
    .replace(/\s*[([][^)\]]*\b(explicit|clean|radio edit|ver\.?|version|edit)\b[^)\]]*[)\]]/gi, ' ')
    .replace(/\s+-\s+[^-|]*\b(explicit|clean|radio edit|ver\.?|version)\b[^-|]*$/i, ' ')
    .replace(/\s+(feat|ft)\.?\s.*$/i, ' ')
    .replace(/\s+-\s+(official|lyrics?|audio|video).*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TAG_WORDS = new Set(['official', 'music', 'video', 'mv', 'm', 'v', 'lyric', 'lyrics', 'audio', 'hd', '4k', 'visualizer', 'full', 'ver', 'version', 'performance', 'vietsub', 'live', 'color', 'coded']);
const NOT_NAME_WORDS = new Set(['official', 'vevo', 'music', 'channel', 'tv', 'entertainment', 'records', 'the']);

function artistWordsOf(artist) {
  return normalizeText(searchArtist(artist)).split(' ').filter((w) => w && !NOT_NAME_WORDS.has(w));
}

// The song's own name in a YouTube title. Uploads put it in any "|" part: "LẠC TRÔI | OFFICIAL MUSIC VIDEO | SƠN TÙNG
// M-TP", "SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MV", "BẠC PHẬN | ICM x JACK | OFFICIAL MV". Taking only what
// came before the first "|" left "SƠN TÙNG M-TP", which matched every one of his videos (all four songs got SUPERCAR).
// Parts that are only tags, or only the artist (the channel's words, or names joined with x / ft / & that include it),
// are left out; when nothing is left the parts stay.
function titleSegments(title, artist) {
  const parts = String(title || '').split(/\s*[|｜]\s*/).map(cleanSegment).filter(Boolean);
  const words = artistWordsOf(artist);
  const tagOnly = (p) => normalizeText(p).split(' ').every((w) => !w || TAG_WORDS.has(w));
  const artistLike = (p) => {
    const w = normalizeText(p).split(' ').filter(Boolean);
    if (!words.length || !w.length) return false;
    if (w.every((x) => words.includes(x) || ['x', 'ft', 'feat', 'and'].includes(x))) return true;
    return /\s(x|ft\.?|feat\.?)\s|&|,/i.test(p) && w.some((x) => words.includes(x));
  };
  // a tag glued to the end of the name ("CHÚNG TA CỦA HIỆN TẠI AUDIO") is not part of it
  const trimTags = (p) => {
    const w = p.split(/\s+/);
    while (w.length > 1 && TAG_WORDS.has(normalizeText(w[w.length - 1]))) w.pop();
    return w.join(' ');
  };
  const named = parts.filter((p) => !tagOnly(p)).map(trimTags);
  const song = named.filter((p) => !artistLike(p));
  return song.length ? song : named;
}

function searchTitle(title, artist = '') {
  return titleSegments(title, artist).join(' ').replace(/\s+/g, ' ').trim();
}

function searchArtist(artist) {
  let a = String(artist || '').replace(/\s*-\s*topic$/i, '').replace(/\s+official$/i, '').trim();
  // "BillieEilishVEVO" -> "Billie Eilish" (only VEVO names are glued; "McCartney" elsewhere stays as it is)
  if (/vevo$/i.test(a)) a = a.replace(/vevo$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  return a.trim();
}

// null = no answer (network, timeout, broken JSON); { rateLimited: true } = iTunes said "too many requests"
function fetchItunesJson(url) {
  return new Promise((resolve) => {
    let req;
    try {
      req = https.get(url, { headers: { 'User-Agent': 'Eclipse-Music-Player' }, timeout: 4000 }, (resp) => {
        if (resp.statusCode === 403 || resp.statusCode === 429) { resp.resume(); return resolve({ rateLimited: true }); }
        if (resp.statusCode !== 200) { resp.resume(); return resolve(null); }
        let raw = '';
        resp.setEncoding('utf8');
        resp.on('data', (c) => { raw += c; });
        resp.on('end', () => {
          try { resolve(JSON.parse(raw)); } catch (_) { resolve(/rate limit/i.test(raw) ? { rateLimited: true } : null); }
        });
        resp.on('error', () => resolve(null));
      });
    } catch (_) { return resolve(null); }
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

// Only a real answer is kept. A failed or refused search (iTunes allows ~20 a minute) is NOT cached, or the song
// would stay without its canvas until the app restarts; after a refusal iTunes is left alone for a minute.
function createCanvasLookup({ fetchJson = fetchItunesJson, max = 200, now = Date.now, restMs = 60000 } = {}) {
  const cache = new Map();
  let restUntil = 0;
  const remember = (k, v) => {
    if (cache.has(k)) cache.delete(k);
    cache.set(k, v);
    while (cache.size > max) cache.delete(cache.keys().next().value);
    return v;
  };

  async function ask(url) {
    if (now() < restUntil) return { failed: true };
    let j = null;
    try { j = await fetchJson(url); } catch (_) { j = null; }
    if (j && j.rateLimited) { restUntil = now() + restMs; return { failed: true }; }
    if (!j || !Array.isArray(j.results)) return { failed: true };
    return { results: j.results };
  }

  async function lookup(title, artist, videoId) {
    title = String(title || '').trim();
    artist = String(artist || '').trim();
    const vid = typeof videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : '';
    const key = `${title.toLowerCase()}:${artist.toLowerCase()}:${vid}`;
    if (cache.has(key)) return remember(key, cache.get(key));
    const thumb = vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null;
    const fallback = { success: true, canvasUrl: thumb, isVideo: false };
    const t = searchTitle(title, artist) || title;
    const a = searchArtist(artist);
    if (!t) return fallback;

    const term = encodeURIComponent(`${t} ${a}`.trim());
    const mv = await ask(`https://itunes.apple.com/search?term=${term}&entity=musicVideo&limit=8`);
    if (mv.failed) return fallback;
    const matches = mv.results.filter((r) => isMatch(r, t, a));
    const withVideo = matches.find((r) => isVideoPreview(r.previewUrl));
    if (withVideo) return remember(key, { success: true, canvasUrl: withVideo.previewUrl, isVideo: true });
    let cover = null;
    const art = matches.find((r) => r.artworkUrl100);
    if (art) cover = upgradeArtwork(art.artworkUrl100);
    if (!cover) {
      const songs = await ask(`https://itunes.apple.com/search?term=${term}&entity=song&limit=5`);
      if (songs.failed) return fallback;
      const s = songs.results.find((r) => r.artworkUrl100 && isMatch(r, t, a));
      if (s) cover = upgradeArtwork(s.artworkUrl100);
    }
    return remember(key, { success: true, canvasUrl: cover || thumb || null, isVideo: false });
  }

  return { lookup, size: () => cache.size };
}

module.exports = { createCanvasLookup, isMatch, normalizeText, upgradeArtwork, isVideoPreview, searchTitle, searchArtist, titleSegments, cleanSegment };
