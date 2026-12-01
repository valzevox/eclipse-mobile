// JavaScript / ytm-mv.js / Node.js / Music Video Resolver (Official YouTube Data API v3 + Fallback)
// Part of Eclipse Music Player — MIT License

const { Innertube } = require('youtubei.js/web');
const mvMappingStore = require('./mv-mapping-store');
const mvHls = require('./mv-hls');

const CONFIDENCE_THRESHOLD = 0.50;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_DATA_API_BASE = 'https://www.googleapis.com/youtube/v3';
const DEFAULT_REGION = 'VN';
const DEFAULT_LANGUAGE = 'vi';
const POSITIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const STREAM_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_CACHE_ENTRIES = 200;
const API_TIMEOUT_MS = 8000;

const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const QUALITY_HEIGHT_MAP = {
  auto: Infinity,
  '1080p': 1080,
  '720p': 720,
  '480p': 480,
  '360p': 360
};
const STANDARD_QUALITY_BUCKETS = [
  { label: '1080p', height: 1080 },
  { label: '720p', height: 720 },
  { label: '480p', height: 480 },
  { label: '360p', height: 360 }
];

const discoveryCache = new Map();
const inflightLookups = new Map();
const streamCache = new Map();
const inflightStreamLookups = new Map();
const streamLookupVersionByVid = new Map();
const storyboardCache = new Map();
const inflightStoryboardLookups = new Map();
const storyboardLookupVersionByVid = new Map();

let innertubePromise = null;
async function getInnertube() {
  if (!innertubePromise) {
    innertubePromise = Innertube.create({
      gl: DEFAULT_REGION,
      hl: DEFAULT_LANGUAGE,
      fetch: (...args) => (typeof globalThis.__eclipseFetch === 'function'
        ? globalThis.__eclipseFetch(...args)
        : globalThis.fetch(...args)),
    });
  }
  return await innertubePromise;
}

function getYouTubeDataApiKey(opts = {}) {
  const raw = opts.apiKey ?? process.env.ECLIPSE_YT_DATA_API_KEY ?? process.env.YOUTUBE_DATA_API_KEY ?? '';
  return String(raw).trim();
}

function redactApiKey(input, apiKey = '') {
  let text = String(input || '');
  if (apiKey) {
    text = text.split(apiKey).join('[REDACTED]');
  }
  text = text.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return text;
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[「【『［\[\(][^」】』］\]\)]*(?:vietsub|engsub|romaji|hiragana|kanji|lyrics?|karaoke|sub\b|audio|official)[^」】』］\]\)]*[」】』］\]\)]/gi, ' ')
    .replace(/\((?:official\s*(?:music\s*)?video|mv|m\/v|hd|4k|explicit|clean)[^)]*\)/gi, ' ')
    .replace(/\[(?:official\s*(?:music\s*)?video|mv|m\/v|hd|4k)[^\]]*\]/gi, ' ')
    .replace(/[「【『［].*?[」】』］]/gu, ' ')
    .replace(/\b(?:feat\.?|ft\.?|featuring)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a, b) {
  const ta = new Set(normalizeText(a).split(' ').filter(Boolean));
  const tb = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const t of ta) {
    if (tb.has(t)) hits++;
  }
  return hits / Math.max(ta.size, tb.size);
}

function parseIsoDurationSec(iso) {
  if (typeof iso !== 'string') return null;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
}

function parseDurationSec(raw) {
  if (Number.isFinite(raw)) return raw;
  if (raw && Number.isFinite(raw.seconds)) return raw.seconds;
  const text = typeof raw === 'string' ? raw : raw?.text;
  if (!text || typeof text !== 'string') return null;
  if (/^PT/i.test(text.trim())) return parseIsoDurationSec(text);
  const parts = text.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function buildEmbedUrl(videoId) {
  return `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=1&playsinline=1&rel=0&modestbranding=1`;
}

function buildCacheKey({ title, artist, customQuery, regionCode, language }) {
  return `${normalizeText(artist)}::${normalizeText(title)}::${normalizeText(customQuery)}::${String(regionCode || DEFAULT_REGION).toUpperCase()}::${String(language || DEFAULT_LANGUAGE).toLowerCase()}`;
}

function getCachedDiscovery(key, now = Date.now()) {
  const entry = discoveryCache.get(key);
  if (!entry) return null;
  if (now > entry.expiresAt) {
    discoveryCache.delete(key);
    return null;
  }
  discoveryCache.delete(key);
  discoveryCache.set(key, entry);
  return entry.value;
}

function setCachedDiscovery(key, value, ttlMs, now = Date.now()) {
  if (!key) return;
  if (discoveryCache.has(key)) {
    discoveryCache.delete(key);
  } else if (discoveryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = discoveryCache.keys().next().value;
    if (oldestKey !== undefined) discoveryCache.delete(oldestKey);
  }
  discoveryCache.set(key, {
    value,
    expiresAt: now + ttlMs
  });
}

function clearCache() {
  discoveryCache.clear();
  inflightLookups.clear();
  streamCache.clear();
  inflightStreamLookups.clear();
  streamLookupVersionByVid.clear();
  storyboardCache.clear();
  inflightStoryboardLookups.clear();
  storyboardLookupVersionByVid.clear();
}

const ENABLE_YTM_COUNTERPART = false; // next không trả counterpart cho ATV songId (đã thử gl VN/US, RDAMVM) — Phase 1f

function extractArtistInfo(item) {
  if (!item || typeof item !== 'object') return '';
  if (item.author?.name) return String(item.author.name).trim();
  if (item.author?.text) return String(item.author.text).trim();
  if (Array.isArray(item.authors) && item.authors.length > 0) {
    const names = item.authors.map((a) => a?.name || a?.text || '').filter(Boolean);
    if (names.length > 0) return names.join(', ');
  }
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    const names = item.artists.map((a) => a?.name || a?.text || '').filter(Boolean);
    if (names.length > 0) return names.join(', ');
  }
  if (item.channelTitle) return String(item.channelTitle).trim();
  if (item.artist) return String(item.artist).trim();
  const sub = item.subtitle?.text || item.subtitle?.toString?.() || item.flex_columns?.[1]?.title?.text || '';
  if (sub) {
    const cleaned = String(sub)
      .replace(/^Video\s*[•·]\s*/i, '')
      .split(/[•·]/)[0]
      .replace(/\b\d[\d.,]*\s*[KMB]?\s*views?\b/gi, '')
      .replace(/\b\d+:\d+(?::\d+)?\b/g, '')
      .trim();
    if (cleaned) return cleaned;
  }
  return '';
}

function parseViewCount(item) {
  const raw = item?.viewCount ?? item?.view_count?.text ?? item?.short_view_count?.text ?? item?.view_count ?? '';
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const str = String(raw || '').trim();
  if (!str) return null;
  const suffixMatch = str.match(/([\d.,]+)\s*([KMB])\b/i);
  if (suffixMatch) {
    const num = parseFloat(suffixMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(num)) return null;
    const mult = { K: 1e3, M: 1e6, B: 1e9 }[suffixMatch[2].toUpperCase()] || 1;
    return Math.round(num * mult);
  }
  const digits = str.replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

function scoreCandidateDetailed(candidate, track = {}) {
  const candTitleRaw = String(candidate.title?.toString?.() || candidate.title || '');
  const candTitleLower = candTitleRaw.toLowerCase();
  const candArtistRaw = extractArtistInfo(candidate);
  const trackTitle = String(track.title || '');
  const trackArtist = String(track.artist || '');
  const customQuery = String(track.customQuery || '');
  const trackTitleLower = trackTitle.toLowerCase();
  const intentTextLower = `${trackTitleLower} ${customQuery.toLowerCase()}`.trim();

  // Title similarity: hits / tokens of original title (up to +0.45)
  const titleTarget = trackTitle || customQuery;
  const targetTokens = normalizeText(titleTarget).split(' ').filter(Boolean);
  const candTokens = new Set(normalizeText(candTitleRaw).split(' ').filter(Boolean));
  const titleHits = targetTokens.filter((t) => candTokens.has(t)).length;
  const titleCoverage = targetTokens.length > 0 ? (titleHits / targetTokens.length) : 1;
  const titleSim = targetTokens.length > 0 ? titleCoverage : 0;
  const titleScore = titleSim * 0.45;

  // Artist / channel match (up to +0.25)
  const normTrackArtist = normalizeText(trackArtist);
  const channelOverlap = tokenOverlap(candArtistRaw, trackArtist);
  const artistSim = Math.max(
    channelOverlap,
    normTrackArtist && normalizeText(candTitleRaw).includes(normTrackArtist) ? 0.8 : 0
  );
  const artistScore = artistSim * 0.25;

  // Official channel / VEVO bonus (+0.15) + verified/official artist with channel overlap >= 0.6 (+0.10)
  const mvType = String(candidate.musicVideoType || candidate.music_video_type || '').toUpperCase();
  const isOmv = mvType === 'MUSIC_VIDEO_TYPE_OMV';
  const authorBadges = Array.isArray(candidate.author?.badges) ? candidate.author.badges : [];
  const hasOfficialBadge = authorBadges.some((b) => /verified|official/i.test(String(b?.label || b?.tooltip || b?.style || '')));
  const isOfficialChannel = Boolean(
    isOmv ||
    candidate.author?.is_verified ||
    candidate.author?.is_official_artist_channel ||
    hasOfficialBadge ||
    /vevo|official/i.test(candArtistRaw)
  );
  const officialChannelBonus = isOfficialChannel ? 0.15 : 0;
  const verifiedArtistBonus = (isOfficialChannel && channelOverlap >= 0.6) ? 0.10 : 0;

  // Official MV keyword bonus (+0.15) — OMV from YTM counts as confirmed MV
  const officialMvBonus = (isOmv || /\b(official\s*(music\s*)?video|official\s*mv|m\/v)\b/i.test(candTitleLower)) ? 0.15 : 0;

  // musicVideoType bonus/penalty (UGC -0.15)
  const mvTypeScore = mvType === 'MUSIC_VIDEO_TYPE_UGC' ? -0.15 : 0;

  // Duration proximity: longer by 0-90s or within +-15s -> +0.10; shorter >15s -> +0; diff >120s -> -0.20
  let durationScore = 0;
  const candDur = parseDurationSec(candidate.duration ?? candidate.durationSec);
  const trackDur = parseDurationSec(track.durationSec);
  if (Number.isFinite(candDur) && Number.isFinite(trackDur) && trackDur > 0) {
    const delta = candDur - trackDur;
    const absDiff = Math.abs(delta);
    if ((delta >= 0 && delta <= 90) || absDiff <= 15) {
      durationScore = 0.10;
    } else if (absDiff > 120) {
      durationScore = -0.20;
    }
  }

  // Negative penalties unless original track title or customQuery explicitly contains them
  const penalties = [
    [/\b(lyric\s*video|lyrics?)\b/i, 0.35],
    [/\b(official\s*audio|audio\s*only)\b/i, 0.35],
    [/\b(karaoke|instrumental)\b/i, 0.45],
    [/\bcover\b/i, 0.40],
    [/\blive\b/i, 0.25],
    [/\b(performs?|performance|vmas|awards|concert|show|tour|parody|nhại|chế)\b/i, 0.30],
    [/\b(behind\s*the\s*scenes|bts|making\s*of|vinahouse|vina\s*house|house|lofi|lo-fi|8d|nightcore|edm|ver\.|version)\b/i, 0.30],
    [/\b(sped\s*up|slowed|reverb)\b/i, 0.40],
    [/\bremix\b/i, 0.30],
    [/\b(reaction|teaser|trailer)\b/i, 0.45],
    [/\b(shorts?|fan\s*edit|fan\s*made|fmv|fancam|vertical)\b|#shorts\b/i, 0.45]
  ];
  let penaltyScore = 0;
  for (const [re, penalty] of penalties) {
    if (re.test(candTitleLower) && !re.test(intentTextLower)) {
      penaltyScore -= penalty;
    }
  }

  let score = titleScore + artistScore + officialChannelBonus + verifiedArtistBonus + officialMvBonus + mvTypeScore + durationScore + penaltyScore;

  // Never silently auto-select a weak title-only match when artist is known and mismatched
  if (normTrackArtist && artistSim < 0.2) {
    score = Math.min(score, 0.45);
  }

  const autoSelectable = !(penaltyScore < 0 || titleCoverage < 0.6);
  const rawScore = Number(score.toFixed(4));
  const finalScore = Math.max(0, Math.min(1, rawScore));
  const viewCount = parseViewCount(candidate);
  return {
    score: finalScore,
    rawScore,
    autoSelectable,
    titleCoverage: Number(titleCoverage.toFixed(4)),
    hasOfficialMvKeyword: officialMvBonus > 0,
    isVerifiedArtistMatch: isOfficialChannel && channelOverlap >= 0.6,
    viewCount,
    breakdown: {
      titleScore: Number(titleScore.toFixed(4)),
      artistScore: Number(artistScore.toFixed(4)),
      officialChannelBonus,
      verifiedArtistBonus,
      officialMvBonus,
      durationScore,
      penaltyScore: Number(penaltyScore.toFixed(4)),
      viewCount,
    },
  };
}

function scoreCandidate(candidate, track = {}) {
  return scoreCandidateDetailed(candidate, track).score;
}

function compareCandidates(a, b) {
  const rawA = Number.isFinite(a.rawScore) ? a.rawScore : (a.score || 0);
  const rawB = Number.isFinite(b.rawScore) ? b.rawScore : (b.score || 0);
  if (Math.abs(rawA - rawB) >= 0.05) {
    return rawB - rawA;
  }
  const kwA = a.hasOfficialMvKeyword ? 1 : 0;
  const kwB = b.hasOfficialMvKeyword ? 1 : 0;
  if (kwA !== kwB) return kwB - kwA;
  const vaA = a.isVerifiedArtistMatch ? 1 : 0;
  const vaB = b.isVerifiedArtistMatch ? 1 : 0;
  if (vaA !== vaB) return vaB - vaA;
  const vcA = Number.isFinite(a.viewCount) ? a.viewCount : -1;
  const vcB = Number.isFinite(b.viewCount) ? b.viewCount : -1;
  if (vcA !== vcB) return vcB - vcA;
  return rawB - rawA;
}

function normalizeCandidate(item, track) {
  const videoId = item.id || item.videoId;
  if (!videoId || !VIDEO_ID_RE.test(videoId)) return null;
  const title = item.title?.toString?.() || item.title || track.title || '';
  const artist = extractArtistInfo(item) || track.artist || '';
  const durationSec = parseDurationSec(item.duration ?? item.durationSec);
  const thumbnail = item.thumbnail?.[0]?.url || item.thumbnails?.[0]?.url || item.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const detailed = scoreCandidateDetailed(item, track);
  return {
    videoId,
    title,
    artist,
    durationSec,
    thumbnail,
    score: detailed.score,
    rawScore: detailed.rawScore,
    autoSelectable: detailed.autoSelectable,
    titleCoverage: detailed.titleCoverage,
    hasOfficialMvKeyword: detailed.hasOfficialMvKeyword,
    isVerifiedArtistMatch: detailed.isVerifiedArtistMatch,
    viewCount: detailed.viewCount,
    scoreBreakdown: detailed.breakdown,
  };
}

function buildQueryVariants(title, artist) {
  const normTitle = normalizeText(title);
  const normArtist = normalizeText(artist);
  const rawBase = `${artist} ${title}`.trim();
  const normBase = `${normArtist} ${normTitle}`.trim();
  const variants = [];
  if (rawBase) {
    variants.push(`${rawBase} official music video`);
    variants.push(`${rawBase} MV`);
    variants.push(`${rawBase} Music Video`);
    variants.push(`${rawBase} Official MV`);
    variants.push(`${rawBase} Karaoke`);
    variants.push(rawBase);
  }
  if (normBase && normBase !== rawBase.toLowerCase()) {
    variants.push(`${normBase} official music video`);
    variants.push(`${normBase} MV`);
    variants.push(`${normBase} official video`);
    variants.push(normBase);
  }
  return [...new Set(variants)];
}

function isVideoAllowedForEmbed(videoItem, regionCode) {
  const status = videoItem?.status || {};
  if (status.embeddable === false) return false;
  if (status.privacyStatus && status.privacyStatus !== 'public') return false;
  if (status.uploadStatus && ['rejected', 'deleted', 'failed'].includes(status.uploadStatus)) return false;
  if (videoItem?.syndicated === false || status.syndicated === false) return false;

  const restriction = videoItem?.contentDetails?.regionRestriction;
  if (restriction && regionCode) {
    const rc = String(regionCode).toUpperCase();
    if (Array.isArray(restriction.blocked) && restriction.blocked.includes(rc)) return false;
    if (Array.isArray(restriction.allowed) && !restriction.allowed.includes(rc)) return false;
  }
  return true;
}

async function fetchJsonWithTimeout(url, fetchImpl, apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    let json = null;
    try {
      json = await res.json();
    } catch (_) {
      json = null;
    }
    if (!res.ok) {
      const errMsg = redactApiKey(json?.error?.message || `HTTP ${res.status}`, apiKey);
      const err = new Error(errMsg);
      err.status = res.status;
      err.isQuota = res.status === 403 || res.status === 429;
      throw err;
    }
    return json || {};
  } catch (err) {
    if (err && err.message) {
      err.message = redactApiKey(err.message, apiKey);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaYouTubeDataApi({ title, artist, customQuery, durationSec, regionCode, language, apiKey, fetchImpl }) {
  const variants = customQuery ? [customQuery.trim()] : buildQueryVariants(title, artist);
  if (variants.length === 0) {
    return { ok: false, reason: 'EMPTY_QUERY', candidates: [] };
  }

  const collectedById = new Map();
  let sawAnySearchItems = false;

  for (let i = 0; i < variants.length; i++) {
    const q = variants[i];
    const searchParams = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      videoSyndicated: 'true',
      videoCategoryId: '10',
      maxResults: '10',
      q,
      key: apiKey
    });
    if (regionCode) searchParams.set('regionCode', String(regionCode).toUpperCase());
    if (language) searchParams.set('relevanceLanguage', String(language).toLowerCase());

    const searchUrl = `${YT_DATA_API_BASE}/search?${searchParams.toString()}`;
    const searchJson = await fetchJsonWithTimeout(searchUrl, fetchImpl, apiKey);
    const items = Array.isArray(searchJson.items) ? searchJson.items : [];
    if (items.length > 0) sawAnySearchItems = true;

    const ids = [];
    for (const item of items) {
      const vid = item?.id?.videoId || item?.id;
      if (typeof vid === 'string' && VIDEO_ID_RE.test(vid) && !collectedById.has(vid)) {
        ids.push(vid);
      }
    }

    if (ids.length > 0) {
      const videosParams = new URLSearchParams({
        part: 'snippet,contentDetails,status',
        id: ids.join(','),
        key: apiKey
      });
      const videosUrl = `${YT_DATA_API_BASE}/videos?${videosParams.toString()}`;
      const videosJson = await fetchJsonWithTimeout(videosUrl, fetchImpl, apiKey);
      const videoItems = Array.isArray(videosJson.items) ? videosJson.items : [];

      for (const v of videoItems) {
        const vid = v?.id;
        if (typeof vid !== 'string' || !VIDEO_ID_RE.test(vid)) continue;
        if (!isVideoAllowedForEmbed(v, regionCode)) continue;

        const snippet = v.snippet || {};
        const thumbs = snippet.thumbnails || {};
        const thumbUrl = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        const norm = normalizeCandidate({
          id: vid,
          title: snippet.title || '',
          channelTitle: snippet.channelTitle || '',
          duration: v.contentDetails?.duration || null,
          thumbnailUrl: thumbUrl
        }, { title, artist, customQuery, durationSec });

        if (norm) collectedById.set(vid, norm);
      }
    }

    // Stop early if we already have a confident match to conserve search.list quota
    const currentBest = [...collectedById.values()].sort((a, b) => b.score - a.score)[0];
    if (currentBest && currentBest.score >= CONFIDENCE_THRESHOLD) {
      break;
    }
  }

  const scored = [...collectedById.values()].sort((a, b) => b.score - a.score);
  if (scored.length === 0) {
    return {
      ok: false,
      reason: sawAnySearchItems ? 'NO_EMBEDDABLE_RESULTS' : 'NO_RESULTS',
      candidates: []
    };
  }

  return { ok: true, candidates: scored.slice(0, 5) };
}

function extractInnertubeItems(searchRes) {
  const items = [];
  if (!searchRes || typeof searchRes !== 'object') return items;
  if (Array.isArray(searchRes.results)) {
    items.push(...searchRes.results);
  }
  if (Array.isArray(searchRes.videos)) {
    items.push(...searchRes.videos);
  }
  for (const entry of (searchRes.contents || [])) {
    if (Array.isArray(entry?.contents)) {
      items.push(...entry.contents);
    } else if (entry && (entry.id || entry.videoId)) {
      items.push(entry);
    }
  }
  return items;
}

function buildInnertubeQueryVariants(title, artist, customQuery) {
  const q = String(customQuery || '').trim();
  if (q) return [q];
  const rawBase = `${artist} ${title}`.trim();
  const normTitle = normalizeText(title);
  const normArtist = normalizeText(artist);
  const normBase = `${normArtist} ${normTitle}`.trim();
  const variants = [
    `${artist} ${title} official music video`.trim(),
    `${artist} ${title} MV`.trim(),
    `${artist} ${title} Music Video`.trim(),
    `${artist} ${title} Official MV`.trim(),
    `${artist} ${title} Karaoke`.trim(),
    rawBase,
    normBase && normBase !== rawBase.toLowerCase() ? `${normBase} MV` : null,
    `${title} ${artist}`.trim()
  ].filter(Boolean);
  return [...new Set(variants)];
}

async function searchViaInnertube({ title, artist, customQuery, durationSec, innertube }) {
  const variants = buildInnertubeQueryVariants(title, artist, customQuery);
  if (variants.length === 0) {
    return { ok: false, reason: 'EMPTY_QUERY', candidates: [] };
  }
  const yt = innertube || await getInnertube();
  const mergedById = new Map();
  const mergeRawItem = (item) => {
    const vid = item?.id || item?.videoId;
    if (!vid || !VIDEO_ID_RE.test(vid)) return;
    const prev = mergedById.get(vid);
    if (!prev) {
      mergedById.set(vid, { ...item });
      return;
    }
    const prevTitle = String(prev.title?.toString?.() || prev.title || '');
    const nextTitle = String(item.title?.toString?.() || item.title || '');
    if (nextTitle.length > prevTitle.length) prev.title = item.title;
    if (!extractArtistInfo(prev) && extractArtistInfo(item)) {
      prev.author = item.author || prev.author;
      prev.authors = item.authors || prev.authors;
      prev.artists = item.artists || prev.artists;
      prev.channelTitle = item.channelTitle || prev.channelTitle;
      prev.subtitle = item.subtitle || prev.subtitle;
    }
    if (!prev.musicVideoType && (item.musicVideoType || item.music_video_type)) {
      prev.musicVideoType = item.musicVideoType || item.music_video_type;
    }
    if (!parseViewCount(prev) && parseViewCount(item)) {
      prev.viewCount = parseViewCount(item);
    }
    if (item.author?.is_verified || item.author?.is_official_artist_channel || (Array.isArray(item.author?.badges) && item.author.badges.length > 0)) {
      prev.author = { ...(prev.author || {}), ...(item.author || {}) };
    }
    if (!parseDurationSec(prev.duration ?? prev.durationSec) && parseDurationSec(item.duration ?? item.durationSec)) {
      prev.duration = item.duration ?? item.durationSec;
    }
  };

  let scored = [];
  for (const query of variants) {
    const searches = [];
    if (yt.music && typeof yt.music.search === 'function') {
      searches.push(yt.music.search(query, { type: 'video' }).catch(() => null));
    }
    if (typeof yt.search === 'function') {
      searches.push(yt.search(query, { type: 'video' }).catch(() => null));
    }
    const results = await Promise.all(searches);
    for (const searchRes of results) {
      for (const item of extractInnertubeItems(searchRes)) {
        mergeRawItem(item);
      }
    }
    scored = [...mergedById.values()]
      .map((item) => normalizeCandidate(item, { title, artist, customQuery, durationSec }))
      .filter(Boolean)
      .sort(compareCandidates);
    const bestSelectable = scored.find((c) => c.autoSelectable !== false);
    if (bestSelectable && bestSelectable.score >= 0.75) {
      break;
    }
  }

  return { ok: scored.length > 0, reason: scored.length > 0 ? null : 'NO_RESULTS', candidates: scored.slice(0, 5) };
}

const counterpartCache = new Map();

async function fetchYtmCounterpart(songId, fetchImpl) {
  if (!songId || !VIDEO_ID_RE.test(songId)) return null;
  if (counterpartCache.has(songId)) return counterpartCache.get(songId);
  const fx = fetchImpl || (typeof globalThis.__eclipseFetch === 'function' ? globalThis.__eclipseFetch : globalThis.fetch);
  if (typeof fx !== 'function') return null;
  try {
    const resp = await fx('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({
        videoId: songId,
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240724.01.00', hl: DEFAULT_LANGUAGE, gl: DEFAULT_REGION } },
      }),
    });
    if (!resp.ok) return null;
    const raw = await resp.json();
    const str = JSON.stringify(raw);
    const m = str.match(/"counterpartRenderer":\{"playlistPanelVideoRenderer":\{.*?"videoId":"([A-Za-z0-9_-]{11})"/);
    const t = str.match(/"counterpartRenderer":\{"playlistPanelVideoRenderer":\{.*?"musicVideoType":"(MUSIC_VIDEO_TYPE_[A-Z_]+)"/);
    const res = (m && t && t[1] === 'MUSIC_VIDEO_TYPE_OMV') ? { videoId: m[1], musicVideoType: t[1] } : null;
    counterpartCache.set(songId, res);
    return res;
  } catch (_) {
    return null;
  }
}

async function resolveMusicVideo(input, legacyTitle = '', legacyArtist = '') {
  const opts = (input && typeof input === 'object')
    ? input
    : { songId: input, title: legacyTitle, artist: legacyArtist };

  const songId = String(opts.songId || opts.id || '').trim();
  const title = String(opts.title || '').trim();
  const artist = String(opts.artist || '').trim();
  const customQuery = String(opts.customQuery || opts.q || '').trim();
  const durationSec = parseDurationSec(opts.durationSec);
  const forceRefresh = Boolean(opts.forceRefresh);
  const regionCode = String(opts.regionCode || DEFAULT_REGION).trim().toUpperCase();
  const language = String(opts.language || DEFAULT_LANGUAGE).trim().toLowerCase();
  const trustedVideoId = opts.trustedVideoId && VIDEO_ID_RE.test(opts.trustedVideoId) ? opts.trustedVideoId : null;

  // 1. Check persistent mapping store (manual override or valid auto mapping)
  let manualUnavailable = false;
  let unavailableVideoId = null;
  if (songId && !customQuery) {
    const stored = mvMappingStore.getMapping(songId);
    if (stored) {
      if (stored.userOverride && !stored.unavailable && VIDEO_ID_RE.test(stored.mvVideoId)) {
        return {
          found: true,
          videoId: stored.mvVideoId,
          title,
          artist,
          confidence: 1,
          offsetMs: stored.offsetMs || 0,
          source: 'manual',
          userOverride: true,
          embedUrl: buildEmbedUrl(stored.mvVideoId),
          candidates: []
        };
      }
      if (stored.userOverride && stored.unavailable) {
        manualUnavailable = true;
        unavailableVideoId = stored.mvVideoId;
      } else if (!forceRefresh && !stored.expired && VIDEO_ID_RE.test(stored.mvVideoId)) {
        return {
          found: true,
          videoId: stored.mvVideoId,
          title,
          artist,
          confidence: stored.confidence ?? CONFIDENCE_THRESHOLD,
          offsetMs: stored.offsetMs || 0,
          source: 'auto',
          userOverride: false,
          embedUrl: buildEmbedUrl(stored.mvVideoId),
          candidates: []
        };
      }
    }
  }

  // 2. Server-verified video asset (never from renderer isVideoAsset flag)
  if (trustedVideoId && !manualUnavailable && !customQuery) {
    const offsetMs = songId ? mvMappingStore.getOffsetForVideo(songId, trustedVideoId) : 0;
    return {
      found: true,
      videoId: trustedVideoId,
      title: title || 'Official Video',
      artist,
      confidence: 1,
      offsetMs,
      source: 'trusted_video',
      userOverride: false,
      embedUrl: buildEmbedUrl(trustedVideoId),
      candidates: []
    };
  }

  if (!title && !artist && !customQuery) {
    return {
      found: false,
      reason: 'EMPTY_QUERY',
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      bestScore: 0,
      candidates: []
    };
  }

  const apiKey = getYouTubeDataApiKey(opts);
  const useDataApi = Boolean(apiKey) && !opts.innertube;
  const cacheKey = buildCacheKey({ title, artist, customQuery, regionCode, language });

  // 3. Check bounded TTL discovery cache (unless forceRefresh)
  if (!forceRefresh && !opts.innertube) {
    const cached = getCachedDiscovery(cacheKey);
    if (cached) {
      if (manualUnavailable) {
        return {
          found: false,
          reason: 'MANUAL_UNAVAILABLE',
          unavailableVideoId,
          confidenceThreshold: CONFIDENCE_THRESHOLD,
          bestScore: cached.bestScore ?? 0,
          candidates: cached.candidates || [],
          cached: true
        };
      }
      if (cached.found && songId && VIDEO_ID_RE.test(cached.videoId)) {
        const saved = await mvMappingStore.saveAutoMapping(songId, {
          mvVideoId: cached.videoId,
          confidence: cached.confidence
        });
        return { ...cached, offsetMs: saved.offsetMs || 0, cached: true };
      }
      return { ...cached, cached: true };
    }
  }

  // 4. Deduplicate in-flight lookups for the same normalized track + region/language
  const runDiscovery = async () => {
    if (useDataApi) {
      const fetchImpl = opts.fetch || globalThis.fetch;
      try {
        return await searchViaYouTubeDataApi({
          title,
          artist,
          customQuery,
          durationSec,
          regionCode,
          language,
          apiKey,
          fetchImpl
        });
      } catch (err) {
        const safeMsg = redactApiKey(err?.message || 'YouTube Data API error', apiKey);
        return {
          ok: false,
          reason: err?.isQuota ? 'QUOTA_EXCEEDED' : 'API_ERROR',
          status: err?.status || null,
          error: safeMsg,
          candidates: []
        };
      }
    }
    return await searchViaInnertube({ title, artist, customQuery, durationSec, innertube: opts.innertube });
  };

  let discoveryPromise = !opts.innertube ? inflightLookups.get(cacheKey) : null;
  if (!discoveryPromise) {
    discoveryPromise = runDiscovery();
    if (!opts.innertube) {
      inflightLookups.set(cacheKey, discoveryPromise);
      discoveryPromise.finally(() => {
        if (inflightLookups.get(cacheKey) === discoveryPromise) {
          inflightLookups.delete(cacheKey);
        }
      });
    }
  }

  const discovery = await discoveryPromise;
  const top5 = discovery.candidates || [];
  const best = top5[0] || null;

  if (manualUnavailable) {
    return {
      found: false,
      reason: 'MANUAL_UNAVAILABLE',
      unavailableVideoId,
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      bestScore: best?.score ?? 0,
      candidates: top5
    };
  }

  if (!discovery.ok && discovery.reason && discovery.reason !== 'NO_RESULTS') {
    const errResult = {
      found: false,
      reason: discovery.reason,
      ...(discovery.status ? { status: discovery.status } : {}),
      ...(discovery.error ? { error: discovery.error } : {}),
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      bestScore: 0,
      candidates: []
    };
    if (!opts.innertube) {
      setCachedDiscovery(cacheKey, errResult, NEGATIVE_CACHE_TTL_MS);
    }
    return errResult;
  }

  if (!best || best.score < CONFIDENCE_THRESHOLD) {
    let canUseSongIdFallback = !customQuery && VIDEO_ID_RE.test(songId);
    if (canUseSongIdFallback && Number.isFinite(durationSec) && durationSec > 0 && best && Number.isFinite(best.durationSec) && best.durationSec > 0) {
      const durDiff = Math.abs(best.durationSec - durationSec);
      if (durDiff > 15) {
        canUseSongIdFallback = false;
      }
    }
    if (canUseSongIdFallback) {
      const fallbackResult = {
        found: true,
        videoId: songId,
        title: title || 'Video',
        artist,
        thumbnail: `https://i.ytimg.com/vi/${songId}/hqdefault.jpg`,
        confidence: CONFIDENCE_THRESHOLD,
        offsetMs: 0,
        source: 'song_id_fallback',
        userOverride: false,
        embedUrl: buildEmbedUrl(songId),
        candidates: top5
      };
      if (!opts.innertube) {
        setCachedDiscovery(cacheKey, fallbackResult, POSITIVE_CACHE_TTL_MS);
      }
      return fallbackResult;
    }
    const lowResult = {
      found: false,
      reason: top5.length === 0 ? (discovery.reason || 'NO_RESULTS') : 'LOW_CONFIDENCE',
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      bestScore: best?.score ?? 0,
      candidates: top5
    };
    if (!opts.innertube) {
      setCachedDiscovery(cacheKey, lowResult, NEGATIVE_CACHE_TTL_MS);
    }
    return lowResult;
  }

  let offsetMs = 0;
  if (songId && !customQuery) {
    const saved = await mvMappingStore.saveAutoMapping(songId, {
      mvVideoId: best.videoId,
      confidence: best.score
    });
    offsetMs = saved.offsetMs || 0;
  }

  const successResult = {
    found: true,
    videoId: best.videoId,
    title: best.title,
    artist: best.artist,
    thumbnail: best.thumbnail,
    confidence: best.score,
    offsetMs,
    source: 'auto',
    userOverride: false,
    embedUrl: buildEmbedUrl(best.videoId),
    candidates: top5
  };

  if (!opts.innertube) {
    setCachedDiscovery(cacheKey, successResult, POSITIVE_CACHE_TTL_MS);
  }

  return successResult;
}

function getCachedStreamFormats(videoId, now = Date.now()) {
  const entry = streamCache.get(videoId);
  if (!entry) return null;
  if (now > entry.expiresAt) {
    streamCache.delete(videoId);
    return null;
  }
  streamCache.delete(videoId);
  streamCache.set(videoId, entry);
  return entry.value;
}

function setCachedStreamFormats(videoId, value, ttlMs = STREAM_CACHE_TTL_MS, now = Date.now()) {
  if (!videoId) return;
  if (streamCache.has(videoId)) {
    streamCache.delete(videoId);
  } else if (streamCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = streamCache.keys().next().value;
    if (oldestKey !== undefined) streamCache.delete(oldestKey);
  }
  streamCache.set(videoId, { value, expiresAt: now + ttlMs });
}

function normalizeVideoFormat(f, isMuxed = false) {
  if (!f || typeof f !== 'object') return null;
  if (f.signatureCipher || f.cipher) return null;
  const url = typeof f.url === 'string' ? f.url.trim() : '';
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const mimeType = String(f.mimeType || f.mime_type || '').trim();
  if (!mimeType.toLowerCase().startsWith('video/')) return null;
  const height = Number(f.height);
  if (!Number.isFinite(height) || height <= 0) return null;
  const itag = Number(f.itag);
  const fps = Number(f.fps);
  const bitrate = Number(f.bitrate || f.averageBitrate || 0);
  const qualityLabel = String(f.qualityLabel || f.quality_label || `${height}p`).trim();
  return {
    url,
    mimeType,
    qualityLabel,
    height,
    itag: Number.isFinite(itag) ? itag : null,
    fps: Number.isFinite(fps) && fps > 0 ? fps : 30,
    bitrate: Number.isFinite(bitrate) ? bitrate : 0,
    isMuxed: Boolean(isMuxed)
  };
}

function extractUsableVideoFormats(playerData) {
  const sd = playerData?.streamingData || playerData?.streaming_data || {};
  const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats
    : Array.isArray(sd.adaptive_formats) ? sd.adaptive_formats : [];
  const muxed = Array.isArray(sd.formats) ? sd.formats : [];

  const out = [];
  for (const f of adaptive) {
    const norm = normalizeVideoFormat(f, false);
    if (norm) out.push(norm);
  }
  for (const f of muxed) {
    const norm = normalizeVideoFormat(f, true);
    if (norm) out.push(norm);
  }
  return out;
}

function pickBestFromPool(pool, maxHeight) {
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const withinCap = pool.filter((f) => f.height <= maxHeight);
  const candidates = withinCap.length > 0 ? withinCap : pool;
  const sorted = [...candidates].sort((a, b) => {
    if (withinCap.length > 0) {
      if (b.height !== a.height) return b.height - a.height;
    } else {
      if (a.height !== b.height) return a.height - b.height;
    }
    if (a.fps !== b.fps) return a.fps - b.fps;
    return b.bitrate - a.bitrate;
  });
  return sorted[0] || null;
}

function selectVideoFormat(formats, quality = '720p') {
  const qKey = String(quality || '720p').trim().toLowerCase();
  const maxHeight = Object.prototype.hasOwnProperty.call(QUALITY_HEIGHT_MAP, qKey)
    ? QUALITY_HEIGHT_MAP[qKey]
    : QUALITY_HEIGHT_MAP['720p'];

  const h264VideoOnly = formats.filter((f) =>
    !f.isMuxed &&
    /^video\/mp4/i.test(f.mimeType) &&
    /avc1/i.test(f.mimeType)
  );
  const vp9OrWebmVideoOnly = formats.filter((f) =>
    !f.isMuxed &&
    (/^video\/webm/i.test(f.mimeType) || /vp9|vp09/i.test(f.mimeType))
  );
  const otherVideoOnly = formats.filter((f) => !f.isMuxed);
  const muxedMp4 = formats.filter((f) => f.isMuxed && /^video\/mp4/i.test(f.mimeType));

  const selected =
    pickBestFromPool(h264VideoOnly, maxHeight) ||
    pickBestFromPool(vp9OrWebmVideoOnly, maxHeight) ||
    pickBestFromPool(otherVideoOnly, maxHeight) ||
    pickBestFromPool(muxedMp4, maxHeight) ||
    pickBestFromPool(formats, maxHeight);

  if (!selected) return null;

  const presentHeights = new Set(formats.map((f) => f.height));
  const availableQualities = ['auto'];
  for (const bucket of STANDARD_QUALITY_BUCKETS) {
    if (presentHeights.has(bucket.height)) {
      availableQualities.push(bucket.label);
    }
  }

  return {
    selected: {
      url: selected.url,
      mimeType: selected.mimeType,
      qualityLabel: selected.qualityLabel,
      height: selected.height,
      itag: selected.itag
    },
    availableQualities
  };
}

function hasAdaptiveVideoFormats(formats) {
  return Array.isArray(formats) && formats.some((f) => !f.isMuxed && f.height >= 360);
}

function mergeVideoFormats(primary, secondary) {
  const seen = new Set();
  const merged = [];
  for (const f of [...(primary || []), ...(secondary || [])]) {
    if (!f || !f.url) continue;
    const key = f.itag ? `itag:${f.itag}:${f.isMuxed ? 1 : 0}` : `url:${f.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(f);
  }
  return merged;
}



async function fetchPlayerFormatsViaInnertubeHttp(videoId, fetchImpl) {
  const clients = [
    {
      clientName: 'IOS',
      clientVersion: '19.45.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
      osName: 'iPhone',
      osVersion: '18.1.0.22B83',
      hl: 'en',
      gl: 'US'
    },
    {
      clientName: 'ANDROID',
      clientVersion: '19.44.38',
      userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip',
      osName: 'Android',
      osVersion: '14',
      androidSdkVersion: 34,
      hl: 'en',
      gl: 'US'
    },
    {
      clientName: 'VISIONOS',
      clientVersion: '1.02',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice17,1',
      userAgent: VISIONOS_UA,
      osName: 'visionOS',
      osVersion: '26.5.23O471',
      hl: 'en',
      gl: 'US'
    },
    {
      clientName: 'ANDROID_VR',
      clientVersion: '1.73.21',
      deviceMake: 'Pico',
      deviceModel: 'A8110',
      userAgent: 'com.google.android.apps.youtube.vr.pico/1.73.21 (Linux; U; Android 10; A8110 Build/QKQ1) gzip',
      osName: 'Android',
      osVersion: '10',
      androidSdkVersion: 29,
      hl: 'en',
      gl: 'US'
    }
  ];

  let lastErr = null;
  let bestFormats = [];
  for (const client of clients) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
    try {
      const res = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': client.userAgent,
          'X-Goog-Api-Format-Version': '2'
        },
        body: JSON.stringify({
          context: { client },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        lastErr = new Error(`InnerTube player HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (data?.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') {
        lastErr = new Error(`Playability ${data.playabilityStatus.status}`);
        continue;
      }
      const formats = extractUsableVideoFormats(data);
      if (formats.length > 0) {
        bestFormats = mergeVideoFormats(bestFormats, formats);
        if (hasAdaptiveVideoFormats(bestFormats)) {
          return bestFormats;
        }
      } else {
        lastErr = new Error('No direct video formats in player response');
      }
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  if (bestFormats.length > 0) return bestFormats;
  return [];
}

async function resolveMvVideoStreams(videoId, opts = {}) {
  const vid = String(videoId || '').trim();
  if (!VIDEO_ID_RE.test(vid)) {
    const err = new Error('Invalid videoId');
    err.code = 'INVALID_VIDEO_ID';
    err.status = 400;
    throw err;
  }

  const quality = opts.quality || 'auto';
  const forceRefresh = Boolean(opts.forceRefresh);
  const hlsMod = opts.mvHls || mvHls;

  const buildIframeFallback = (reason) => ({
    kind: 'iframe',
    videoId: vid,
    embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?enablejsapi=1&autoplay=1&mute=1&playsinline=1`,
    reason: reason || 'NO_HLS_MANIFEST',
  });

  const player = await hlsMod.getVisionPlayer(vid, { force: forceRefresh });
  const status = player?.playabilityStatus?.status;
  if (status !== 'OK' || !player?.hlsManifestUrl) {
    return buildIframeFallback(player?.playabilityStatus?.reason || status || 'NO_HLS_MANIFEST');
  }

  const variants = await hlsMod.listHlsVideoVariants(player.hlsManifestUrl, player.ua);
  if (!Array.isArray(variants) || variants.length === 0) {
    return buildIframeFallback('NO_HLS_VARIANTS');
  }

  const picked = hlsMod.pickVariant(variants, quality);
  if (!picked || !picked.variant) {
    return buildIframeFallback(picked?.reason || 'NO_COMPATIBLE_VARIANT');
  }

  const availableQualities = [...new Set(
    variants
      .map((v) => Number(v.height))
      .filter((h) => Number.isFinite(h) && h > 0)
  )]
    .sort((a, b) => b - a)
    .map((h) => `${h}p`);

  return {
    kind: 'hls',
    videoId: vid,
    masterUrl: player.hlsManifestUrl,
    variants,
    selected: {
      height: picked.variant.height,
      url: picked.variant.url,
      codecs: picked.variant.codecs,
      bandwidth: picked.variant.bandwidth,
    },
    availableQualities,
    fallback: Boolean(picked.fallback),
    expiresAt: player.expiresAt || 0,
  };
}

// ============================================================================
// P2-A: Storyboard Spec Parser & Frame Resolver (YouTube CDN)
// ============================================================================

const ALLOWED_STORYBOARD_HOSTS = new Set([
  'i.ytimg.com',
  'i1.ytimg.com',
  'i2.ytimg.com',
  'i3.ytimg.com',
  'i4.ytimg.com',
  'i9.ytimg.com',
  's.ytimg.com'
]);

function isTrustedStoryboardUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_STORYBOARD_HOSTS.has(host) || host.endsWith('.ytimg.com');
  } catch (_) {
    return false;
  }
}

function parseStoryboardSpec(specString) {
  if (typeof specString !== 'string' || !specString.trim()) return null;
  const parts = specString.trim().split('|');
  if (parts.length < 2) return null;

  const baseUrl = parts[0].trim();
  if (!isTrustedStoryboardUrl(baseUrl)) return null;

  const levels = [];
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i].trim();
    if (!seg) continue;
    const fields = seg.split('#');
    if (fields.length < 8) continue;

    const width = Number(fields[0]);
    const height = Number(fields[1]);
    const count = Number(fields[2]);
    const cols = Number(fields[3]);
    const rows = Number(fields[4]);
    const intervalMs = Number(fields[5]);
    const name = String(fields[6] || '').trim();
    const sigh = String(fields[7] || '').trim();

    if (
      !Number.isFinite(width) || width <= 0 ||
      !Number.isFinite(height) || height <= 0 ||
      !Number.isFinite(count) || count <= 0 ||
      !Number.isFinite(cols) || cols <= 0 ||
      !Number.isFinite(rows) || rows <= 0 ||
      !Number.isFinite(intervalMs) || intervalMs < 0 ||
      !name || !sigh
    ) {
      continue;
    }

    levels.push({
      levelIndex: i - 1,
      width,
      height,
      count,
      cols,
      rows,
      intervalMs,
      name,
      sigh
    });
  }

  if (levels.length === 0) return null;
  return { baseUrl, levels };
}

function resolveStoryboardFrame(parsedSpec, timeSec, durationSec = 0, preferredLevel = -1) {
  if (!parsedSpec || !Array.isArray(parsedSpec.levels) || parsedSpec.levels.length === 0) {
    return null;
  }

  // Select highest-resolution level by default unless preferredLevel is specified
  const levelIdx = (preferredLevel >= 0 && preferredLevel < parsedSpec.levels.length)
    ? preferredLevel
    : parsedSpec.levels.length - 1;
  const level = parsedSpec.levels[levelIdx];

  const dur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const clampedSec = dur > 0
    ? Math.max(0, Math.min(dur, Number(timeSec) || 0))
    : Math.max(0, Number(timeSec) || 0);

  const intervalSec = level.intervalMs > 0
    ? level.intervalMs / 1000
    : (dur > 0 && level.count > 1 ? dur / level.count : 2);

  let frameIndex = intervalSec > 0 ? Math.floor(clampedSec / intervalSec) : 0;
  frameIndex = Math.max(0, Math.min(level.count - 1, frameIndex));

  const perSheet = level.cols * level.rows;
  const sheetIndex = Math.floor(frameIndex / perSheet);
  const indexInSheet = frameIndex % perSheet;
  const row = Math.floor(indexInSheet / level.cols);
  const col = indexInSheet % level.cols;

  let sheetUrl = parsedSpec.baseUrl
    .replace('$L', String(level.levelIndex))
    .replace('$N', level.name)
    .replace('$M', String(sheetIndex));

  if (sheetUrl.includes('?')) {
    sheetUrl += `&sigh=${encodeURIComponent(level.sigh)}`;
  } else {
    sheetUrl += `?sigh=${encodeURIComponent(level.sigh)}`;
  }

  if (!isTrustedStoryboardUrl(sheetUrl)) return null;

  return {
    sheetUrl,
    sheetIndex,
    frameIndex,
    row,
    col,
    width: level.width,
    height: level.height,
    cols: level.cols,
    rows: level.rows,
    x: col * level.width,
    y: row * level.height,
    timeSec: clampedSec
  };
}

function getCachedStoryboard(videoId, now = Date.now()) {
  const entry = storyboardCache.get(videoId);
  if (!entry) return undefined;
  if (entry.expiresAt <= now) {
    storyboardCache.delete(videoId);
    return undefined;
  }
  storyboardCache.delete(videoId);
  storyboardCache.set(videoId, entry);
  return entry.value;
}

function setCachedStoryboard(videoId, value, ttlMs = STREAM_CACHE_TTL_MS, now = Date.now()) {
  if (!videoId) return;
  if (storyboardCache.has(videoId)) {
    storyboardCache.delete(videoId);
  } else if (storyboardCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = storyboardCache.keys().next().value;
    if (oldestKey !== undefined) storyboardCache.delete(oldestKey);
  }
  storyboardCache.set(videoId, { value, expiresAt: now + ttlMs });
}

async function resolveStoryboardSpec(videoId, opts = {}) {
  const vid = String(videoId || '').trim();
  if (!VIDEO_ID_RE.test(vid)) return null;

  const forceRefresh = Boolean(opts.forceRefresh);
  if (!forceRefresh) {
    const cached = getCachedStoryboard(vid);
    if (cached !== undefined) return cached;
  }

  const ver = (storyboardLookupVersionByVid.get(vid) || 0) + 1;
  storyboardLookupVersionByVid.set(vid, ver);
  if (forceRefresh) {
    inflightStoryboardLookups.delete(vid);
  }

  let pending = !forceRefresh ? inflightStoryboardLookups.get(vid) : null;
  if (!pending) {
    pending = (async () => {
      const fetchImpl = opts.fetch || globalThis.fetch;
      if (typeof fetchImpl !== 'function') return null;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
        try {
          const res = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
              'X-Goog-Api-Format-Version': '2'
            },
            body: JSON.stringify({
              context: {
                client: {
                  clientName: 'IOS',
                  clientVersion: '19.45.4',
                  hl: 'en',
                  gl: 'US'
                }
              },
              videoId: vid,
              contentCheckOk: true,
              racyCheckOk: true
            }),
            signal: controller.signal
          });
          if (!res || !res.ok) return null;
          const data = await res.json();
          const rawSpec = data?.storyboards?.playerStoryboardSpecRenderer?.spec;
          if (!rawSpec) return null;
          return parseStoryboardSpec(rawSpec);
        } finally {
          clearTimeout(timer);
        }
      } catch (_) {
        return null;
      }
    })();

    pending.catch(() => {});
    if (!forceRefresh) {
      inflightStoryboardLookups.set(vid, pending);
    }
    pending.finally(() => {
      if (!forceRefresh && inflightStoryboardLookups.get(vid) === pending) {
        inflightStoryboardLookups.delete(vid);
      }
    });
  }

  const result = await pending;
  if (storyboardLookupVersionByVid.get(vid) === ver) {
    setCachedStoryboard(vid, result, STREAM_CACHE_TTL_MS);
    return result;
  }
  const fresher = getCachedStoryboard(vid);
  return fresher !== undefined ? fresher : result;
}

module.exports = {
  CONFIDENCE_THRESHOLD,
  VIDEO_ID_RE,
  resolveMusicVideo,
  resolveMvVideoStreams,
  parseStoryboardSpec,
  resolveStoryboardFrame,
  resolveStoryboardSpec,
  isTrustedStoryboardUrl,
  scoreCandidate,
  scoreCandidateDetailed,
  extractArtistInfo,
  normalizeText,
  parseIsoDurationSec,
  redactApiKey,
  clearCache
};
