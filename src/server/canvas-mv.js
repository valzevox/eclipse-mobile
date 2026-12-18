// Canvas fallback when iTunes has no music video (most Vietnamese songs): ~13 s from the middle of the song's
// YouTube music video, picture only, 240p: two MPEG-TS segments (~60-190 KB each) of the smallest H.264
// rendition (mobile/extract.js youtubeVideoHls), listed in a tiny HLS playlist that the page plays with the hls.js
// it already has. The page downloads the segments itself, straight from googlevideo through its fetch (native
// networking: no CORS). The server cannot hand them over: on phones its responses are text (mobile/shims/http.js
// decodes every chunk with TextDecoder), which broke the binary. Links expire after ~6 h: a clip is kept 1 h.
// Only the page asks for it (Wi-Fi, more than 3 GB, sheet open: features/canvas-bg.js); never throws.
// Pure parts (pickMv, middleSegments, buildPlaylist) are run by test/canvas-mv.test.js.
'use strict';

const { normalizeText, searchTitle, searchArtist } = require('./canvas-lookup');

const NOT_THE_MV = /\b(remix|lyrics?|karaoke|cover|live|acoustic|instrumental|reaction|audio|visuali[sz]er|360|8d|slowed|reverb|nightcore|sped up|tiktok|piano|guitar|tutorial|dance practice|behind|making|teaser|trailer|mashup|fancam|shorts)\b/;
const LOOKS_LIKE_MV = /\b(mv|m v|music video|official video|official mv)\b/;
const NOT_A_NAME = new Set(['official', 'vevo', 'music', 'channel', 'tv', 'entertainment', 'records', 'the']);

// the lead artist's name words ("Đen, Phương Anh Đào" -> ["den"], "Sơn Tùng M-TP" -> ["son", "tung", "m", "tp"])
function leadArtistWords(artist) {
  const lead = String(searchArtist(artist)).split(/\s*(?:,|&|\bx\b|\bft\.?|\bfeat\.?|\bwith\b)\s*/i)[0];
  return normalizeText(lead).split(' ').filter((w) => w && !NOT_A_NAME.has(w));
}

// the music video among YouTube search results (checked against 50 songs, 2026-12-18):
//  - the song's title in it and none of the other versions (lyric, live, cover, remix, making-of...), unless the song
//    itself is one ("Song Remix");
//  - something that says it is the official one: the lead artist's channel ("Đen Vâu Official" for "Đen, ...") or
//    "MV" / "Music Video" / "Official Video" in the title, brackets included ("Lối Nhỏ ft. ... (M/V)"). A TV-show
//    performance or a fan upload without those is not taken: then the cover drifts;
//  - 1.5-10 minutes, or up to 20 for an official MV on the artist's channel (some carry a short film: 891 s);
//  then the artist's channel and the MV words first, search order last.
function pickMv(results, title, artist) {
  const t = normalizeText(searchTitle(title));
  const words = leadArtistWords(artist);
  if (!t || !Array.isArray(results)) return null;
  const allowed = (s) => { const m = s.match(NOT_THE_MV); return !m || t.includes(m[1]); };
  const scored = [];
  for (const r of results) {
    if (!r || typeof r.id !== 'string' || !/^[\w-]{11}$/.test(r.id)) continue;
    const name = normalizeText(r.title);                                   // brackets left out
    const full = normalizeText(String(r.title).replace(/[()[\]<>‹›]/g, ' ')); // brackets kept
    if (!name.includes(t) && !full.includes(t)) continue;
    if (!allowed(full)) continue;
    const channel = normalizeText(r.channel || r.uploader || '').split(' ').filter((w) => w && !NOT_A_NAME.has(w));
    const ownChannel = words.length > 0 && channel.length > 0 && (words.every((w) => channel.includes(w)) || channel.every((w) => words.includes(w)));
    const saysMv = LOOKS_LIKE_MV.test(full);
    if (!ownChannel && !saysMv) continue;
    const dur = Number(r.duration) || 0;
    if (dur && (dur < 90 || dur > (ownChannel && saysMv ? 1200 : 600))) continue;
    const score = (ownChannel ? 2 : 0) + (saysMv ? 2 : 0) + (words.length && words.every((w) => full.includes(w)) ? 1 : 0);
    scored.push({ id: r.id, score, order: scored.length });
  }
  scored.sort((x, y) => y.score - x.score || x.order - y.order);
  return scored.length ? scored[0].id : null;
}

// two segments after ~40% of the video (past the intro, usually in the chorus): [{ url, dur }]
function middleSegments(m3u, base, count = 2) {
  const lines = String(m3u || '').split('\n').map((l) => l.trim());
  const segs = [];
  let dur = 0;
  for (const l of lines) {
    if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || 0;
    else if (l && !l.startsWith('#')) { segs.push({ url: base ? new URL(l, base).href : l, dur }); dur = 0; }
  }
  if (lines.some((l) => l.startsWith('#EXT-X-KEY') && !/METHOD=NONE/.test(l)) || segs.length < count) return [];
  const total = segs.reduce((n, s) => n + s.dur, 0);
  let at = 0;
  let i = 0;
  while (i < segs.length - count && at + segs[i].dur < total * 0.4) { at += segs[i].dur; i++; }
  return segs.slice(i, i + count);
}

function buildPlaylist(segs) {
  const target = Math.ceil(Math.max(...segs.map((s) => s.dur), 1));
  return ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-PLAYLIST-TYPE:VOD', `#EXT-X-TARGETDURATION:${target}`, '#EXT-X-MEDIA-SEQUENCE:0',
    ...segs.flatMap((s) => [`#EXTINF:${s.dur.toFixed(3)},`, s.url]),
    '#EXT-X-ENDLIST', ''].join('\n');
}

// search(query) -> [{ id, title, channel, duration }]; videoHls(id) -> { url, headers }; fetchText(url, headers)
function createCanvasMv({ search, videoHls, fetchText, maxIds = 200, maxClips = 20, clipMs = 60 * 60 * 1000, now = Date.now }) {
  const ids = new Map();   // song key -> MV id or '' (no MV); real answers only
  const clips = new Map(); // song key -> { id, segs: [{ url, dur }], at } (two links, ~3 KB)
  const inFlight = new Map();
  const cap = (m, k, v, max) => { m.delete(k); m.set(k, v); while (m.size > max) m.delete(m.keys().next().value); };

  async function load(key, title, artist) {
    let id = ids.get(key);
    if (id === undefined) {
      let results = await search(`${searchTitle(title)} ${searchArtist(artist)} official mv`.trim());
      // YouTube sometimes answers nothing at all with "official mv" added ("Hoa Hải Đường Jack"): ask without it
      if (Array.isArray(results) && !results.length) results = await search(`${searchTitle(title)} ${searchArtist(artist)}`.trim());
      if (!Array.isArray(results)) return null; // search failed: ask again next time
      id = pickMv(results, title, artist) || '';
      cap(ids, key, id, maxIds);
    }
    if (!id) return null;
    const v = await videoHls(id);
    const segs = middleSegments(await fetchText(v.url, v.headers), v.url);
    if (!segs.length) return null;
    const clip = { id, segs, at: now() };
    cap(clips, key, clip, maxClips);
    return clip;
  }

  // { success, playlistUrl|null, videoId }
  async function lookup(title, artist) {
    title = String(title || '').trim();
    artist = String(artist || '').trim();
    if (!title) return { success: true, playlistUrl: null };
    const key = `${title.toLowerCase()}|${artist.toLowerCase()}`;
    let clip = clips.get(key);
    if (clip && now() - clip.at > clipMs) { clips.delete(key); clip = null; }
    if (!clip) {
      if (!inFlight.has(key)) inFlight.set(key, load(key, title, artist).catch(() => null).finally(() => inFlight.delete(key)));
      clip = await inFlight.get(key);
    }
    if (!clip) return { success: true, playlistUrl: null };
    return { success: true, playlistUrl: `/api/canvas-mv/playlist?k=${encodeURIComponent(key)}`, videoId: clip.id };
  }

  const playlist = (key) => { const c = clips.get(key); return c && now() - c.at <= clipMs ? buildPlaylist(c.segs) : null; };
  return { lookup, playlist, sizes: () => ({ ids: ids.size, clips: clips.size }) };
}

module.exports = { createCanvasMv, leadArtistWords, pickMv, middleSegments, buildPlaylist };
