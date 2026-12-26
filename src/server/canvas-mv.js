// Canvas fallback when iTunes has no music video (most Vietnamese songs): ~13 s from the middle of the song's
// YouTube music video, picture only: two MPEG-TS segments of the H.264
// rendition the page asks for, 1080p on Wi-Fi (mobile/extract.js youtubeVideoHls), listed in a tiny HLS playlist that the page plays with the hls.js
// it already has. The page downloads the segments itself, straight from googlevideo through its fetch (native
// networking: no CORS). The server cannot hand them over: on phones its responses are text (mobile/shims/http.js
// decodes every chunk with TextDecoder), which broke the binary. Links expire after ~6 h: a clip is kept 1 h.
// Only the page asks for it (Wi-Fi, more than 3 GB, sheet open: features/canvas-bg.js); never throws.
// Pure parts (pickMv, middleSegments, buildPlaylist) are run by test/canvas-mv.test.js.
'use strict';

const { normalizeText, searchTitle, searchArtist, titleSegments } = require('./canvas-lookup');

const NOT_THE_MV = /\b(remix|lyrics?|karaoke|cover|live|acoustic|instrumental|reaction|audio|visuali[sz]er|360|8d|slowed|reverb|nightcore|sped up|tiktok|piano|guitar|tutorial|dance practice|behind|making|teaser|trailer|mashup|fancam|shorts|hau truong|mv che|loi bai hat|beat|awards?|stage|concert|showcase|festival|performance)\b/; // Vietnamese: behind the scenes, parody, lyrics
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
// YouTube uploads name a song "song - artist x artist" ("hai mươi hai - hứa kim tuyền x amee (lyrics video)") while the
// music video may list the artists the other way round ("hai mươi hai (22) - amee x hứa kim tuyền"): when one side of
// " - " is the lead artist, only the other side is the song's title.
function songPart(title, words) {
  const clean = String(title || '').trim();
  const sides = clean.split(/\s+[-–—]\s+/);
  if (sides.length === 2 && words.length) {
    const [a, b] = sides.map((x) => normalizeText(x).split(' '));
    if (words.every((w) => b.includes(w)) && a.join('').length >= 2) return normalizeText(sides[0]);
    if (words.every((w) => a.includes(w)) && b.join('').length >= 2) return normalizeText(sides[1]);
  }
  return normalizeText(clean);
}

// every part of the song's name must be in the video's title ("Jack | Hoa Hải Đường" does not match "JACK - J97 |
// HOA TRONG ĐÁ" any more)
function songParts(title, artist, words) {
  return titleSegments(title, artist).map((p) => songPart(p, words)).filter(Boolean);
}

function pickMv(results, title, artist) {
  const words = leadArtistWords(artist);
  const parts = songParts(title, artist, words);
  const t = parts.join(' ');
  if (!t || !Array.isArray(results)) return null;
  const credits = normalizeText(`${title} ${artist}`.replace(/[()[\]]/g, ' ')).split(' ').filter((w) => w && !NOT_A_NAME.has(w));
  // every other-version word in the video's title must be in the song's own name ("Song Remix" may take a remix video);
  // only the first one was checked, so "... AUDIO | LYRICS VIDEO" passed on "audio"
  const notMv = new RegExp(NOT_THE_MV.source, 'g');
  const allowed = (s) => (s.match(notMv) || []).every((m) => t.split(' ').includes(m) || t.includes(` ${m} `) || t === m);
  const scored = [];
  for (const r of results) {
    if (!r || typeof r.id !== 'string' || !/^[\w-]{11}$/.test(r.id)) continue;
    const name = normalizeText(r.title);                                   // brackets left out
    const full = normalizeText(String(r.title).replace(/[()[\]<>‹›]/g, ' ')); // brackets kept
    if (!parts.every((p) => name.includes(p) || full.includes(p))) continue;
    if (!allowed(full)) continue;
    // "Artist - Topic" channels hold YouTube's own audio tracks, never a music video
    if (/\s-\s*topic$/i.test(String(r.channel || r.uploader || ''))) continue;
    const channel = normalizeText(r.channel || r.uploader || '').split(' ').filter((w) => w && !NOT_A_NAME.has(w));
    // a part of the name that is this video's channel is the artist, not the song ("SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN
    // TẠI" played from a re-upload by another channel, where "SƠN TÙNG M-TP" did not look like the artist)
    const chan = channel.join(' ');
    const songPartsHere = parts.length > 1 && parts.includes(chan) ? parts.filter((p) => p !== chan) : parts;
    const songWordsHere = songPartsHere.join(' ').split(' ');
    // the lead artist's channel, or the channel of another artist the song credits ("AMEE x Hứa Kim Tuyền": the MV is
    // on Hứa Kim Tuyền's channel), never a channel named only by words of the song's own title
    const credited = channel.length > 0 && channel.every((w) => credits.includes(w)) && !channel.every((w) => songWordsHere.includes(w));
    // the uploader is credited in the video's own title next to the lead artist ("HAI MƯƠI HAI" by AMEE: the MV is
    // "hai mươi hai (22) - amee x hứa kim tuyền" on Hứa Kim Tuyền's channel)
    // ...in the same credit as the lead artist, joined by x / ft / & / "," ("EXIT SIGN - HIEUTHUHAI | GENfest Presents ..."
    // is a festival's channel, not a credited artist)
    const creditPart = String(r.title).split(/\s+[-–—]\s+|\s*[|｜]\s*/).find((p) => {
      const pw = normalizeText(p.replace(/[()[\]]/g, ' ')).split(' ');
      return words.length > 0 && words.every((w) => pw.includes(w)) && /\s(x|ft\.?|feat\.?)\s|&|,/i.test(p);
    });
    const creditWords = creditPart ? normalizeText(creditPart.replace(/[()[\]]/g, ' ')).split(' ') : [];
    const creditedInVideo = channel.length > 0 && channel.every((w) => creditWords.includes(w)) && !channel.every((w) => songWordsHere.includes(w));
    const ownChannel = credited || creditedInVideo || (words.length > 0 && channel.length > 0 && (words.every((w) => channel.includes(w)) || channel.every((w) => words.includes(w))));
    const saysMv = LOOKS_LIKE_MV.test(full);
    // nothing but the song's name ("Hai Thằng Bịp"): YouTube's own audio track of an artist's "- Topic" channel, whose
    // name the phone's search gives without "- Topic"; a music video names the artist or says MV
    if (!saysMv && name === t) continue;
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
const NONE = Object.freeze({ none: true }); // a real answer: no music video for this song

function createCanvasMv({ search, videoHls, fetchText, maxIds = 200, maxClips = 20, clipMs = 60 * 60 * 1000, now = Date.now }) {
  const ids = new Map();   // song key -> MV id or '' (no MV); real answers only
  const clips = new Map(); // song key -> { id, segs: [{ url, dur }], at } (two links, ~3 KB)
  const inFlight = new Map();
  const cap = (m, k, v, max) => { m.delete(k); m.set(k, v); while (m.size > max) m.delete(m.keys().next().value); };

  async function load(key, title, artist, height) {
    const song = `${title.toLowerCase()}|${artist.toLowerCase()}`;
    let id = ids.get(song);
    if (id === undefined) {
      let results = await search(`${searchTitle(title, artist)} ${searchArtist(artist)} official mv`.trim());
      // YouTube sometimes answers nothing at all with "official mv" added ("Hoa Hải Đường Jack"): ask without it
      if (Array.isArray(results) && !results.length) results = await search(`${searchTitle(title, artist)} ${searchArtist(artist)}`.trim());
      if (!Array.isArray(results)) return null; // search failed: ask again next time
      id = pickMv(results, title, artist) || '';
      cap(ids, song, id, maxIds);
    }
    if (!id) return NONE;
    const v = await videoHls(id, height);
    const segs = middleSegments(await fetchText(v.url, v.headers), v.url);
    if (!segs.length) return NONE;
    const clip = { id, segs, at: now() };
    cap(clips, key, clip, maxClips);
    return clip;
  }

  // { success, playlistUrl|null, videoId }; success:false = no answer this time (search or YouTube failed), the page
  // asks again later; success:true with no playlist = this song has no music video
  async function lookup(title, artist, height = 1080) {
    title = String(title || '').trim();
    artist = String(artist || '').trim();
    if (!title) return { success: true, playlistUrl: null };
    const key = `${title.toLowerCase()}|${artist.toLowerCase()}|${height}`;
    let clip = clips.get(key);
    if (clip && now() - clip.at > clipMs) { clips.delete(key); clip = null; }
    if (!clip) {
      if (!inFlight.has(key)) inFlight.set(key, load(key, title, artist, height).catch(() => null).finally(() => inFlight.delete(key)));
      clip = await inFlight.get(key);
    }
    if (!clip) return { success: false, playlistUrl: null };
    if (clip === NONE) return { success: true, playlistUrl: null };
    return { success: true, playlistUrl: `/api/canvas-mv/playlist?k=${encodeURIComponent(key)}`, videoId: clip.id };
  }

  const playlist = (key) => { const c = clips.get(key); return c && now() - c.at <= clipMs ? buildPlaylist(c.segs) : null; };
  return { lookup, playlist, sizes: () => ({ ids: ids.size, clips: clips.size }) };
}

module.exports = {
  songPart,
  songParts, createCanvasMv, leadArtistWords, pickMv, middleSegments, buildPlaylist };
