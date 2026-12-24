// The videos of a song: its music video, visualizer or lyric video (they carry the song's own sound, so the page plays
// them without sound behind the song) and its other recordings (live, dance practice, cover: played as a song of their own).
// The page gets links only and downloads the picture itself, straight from YouTube (see canvas-mv.js for why).
// Pure parts are run by test/video-versions.test.js.
'use strict';

const { normalizeText, searchTitle, searchArtist } = require('./canvas-lookup');
const { leadArtistWords, songParts, pickMv } = require('./canvas-mv');

// never offered: not the song, or not worth a picture
const NOT_THIS = /\b(remix|karaoke|instrumental|reaction|react|8d|slowed|reverb|nightcore|sped up|speed up|mashup|fancam|shorts|tutorial|guitar|piano|beat|behind|making|teaser|trailer|preview|hau truong|mv che|parody|lofi|lo fi|loop|1 hour|playlist|mix)\b/g;
// somebody else's version ("GUCXIBI ver."); on the artist's own channel it is still theirs
const VERSION = /\b(ver|version)\b/g;
const KINDS = [
  ['cover', /\b(cover|covered|hat lai)\b/g],
  ['dance', /\b(dance practice|dance version|dance ver|choreography|dance performance)\b/g],
  ['live', /\b(live|stage|concert|showcase|festival|awards?|performance|acoustic|liveshow|unplugged)\b/g],
  ['lyric', /\b(lyrics?|loi bai hat)\b/g],
  ['visualizer', /\bvisuali[sz]er\b/g],
];
const SAME_SOUND = ['mv', 'visualizer', 'lyric', 'upload'];
// a song that is itself another release: the plain video has other sound, so it is offered but never started by itself
const OTHER_RELEASE = /\b(live|remix|cover|acoustic|lo ?fi|sped up|slowed|piano|instrumental|karaoke|mashup)\b/;
// NFKC: titles written in fancy letters ("𝙨𝙡𝙤𝙬𝙚𝙙")
const plain = (s) => normalizeText(String(s || '').normalize('NFKC').replace(/[()[\]<>‹›【】]/g, ' '));

// Songs written in two scripts ("紅蓮華 - Gurenge"): either name is enough. Letters without the spaces, so that
// "KICKBACK" is "KICK BACK"; never for short names, which sit inside other words.
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
function songNames(title, artist, words) {
  const sides = String(title || '').split(/\s+[-–—/]\s+/);
  if (sides.length === 2 && CJK.test(sides[0]) !== CJK.test(sides[1])) {
    const names = sides.map(plain).filter((x) => x && !words.every((w) => x.split(' ').includes(w)));
    if (names.length === 2) return names.map((x) => [x]);
  }
  const parts = songParts(title, artist, words);
  return parts.length ? [parts] : [];
}
const glued = (s) => s.replace(/ /g, '');
const hasName = (text, part) => text.includes(part) || (glued(part).length >= 7 && glued(text).includes(glued(part)));
const SAYS_MV = /\b(mv|m v|music video|music clip|official video|official mv)\b/;

// the word of `re` in the video's title that the song's own name does not have
const extraWord = (re, video, song) => (video.match(re) || []).some((w) => !` ${song} `.includes(` ${w} `));

function classify(r, title, artist, duration = 0) {
  if (!r || !/^[\w-]{11}$/.test(String(r.id || ''))) return null;
  const words = leadArtistWords(artist);
  const names = songNames(title, artist, words);
  if (!names.length) return null;
  const channelName = String(r.channel || '');
  if (/\s-\s*topic$/i.test(channelName)) return null; // YouTube's own audio tracks: a still cover
  const full = plain(r.title);
  const name = normalizeText(r.title);
  const parts = names.find((n) => n.every((p) => hasName(full, p) || hasName(name, p)));
  if (!parts) return null;
  const song = plain(title);
  if (extraWord(NOT_THIS, full, song)) return null;
  const channel = normalizeText(channelName).split(' ');
  let own = words.length > 0 && words.every((w) => channel.includes(w)) && !/\b(fc|fan|fans|fanpage|fanclub|archive)\b/.test(channel.join(' '));
  const dur = Number(r.duration) || 0;
  const inTitle = full.split(' ');
  if (words.length && !own && !words.every((w) => inTitle.includes(w) || channel.includes(w))) {
    // the artist written in the other script ("優里" for "Yuuri"): an official upload of the same length is theirs
    const theirs = parts.some((p) => CJK.test(p) && glued(p).length >= 3) && channel.includes('official') && SAYS_MV.test(full) && duration > 0 && Math.abs(dur - duration) <= 15;
    if (!theirs) return null;
    own = true;
  }
  if (dur && (dur < 60 || dur > 1200)) return null;
  const hit = KINDS.find(([, re]) => extraWord(re, full, song));
  if (hit) return { kind: hit[0], own };
  if (!own && extraWord(VERSION, full, song)) return null;
  if (own && (SAYS_MV.test(full) || !(names.length === 1 && name === parts.join(' ')))) return dur <= 600 || SAYS_MV.test(full) ? { kind: 'mv', own } : null;
  if (SAYS_MV.test(full) && dur <= 600) return { kind: 'mv', own };
  if (pickMv([r], title, artist)) return { kind: 'mv', own };
  // somebody's upload of the song, as long as this recording: may be the only video with its sound (the page compares
  // them), never started for its name alone
  return words.length && dur && duration > 0 && Math.abs(dur - duration) <= 4 && words.every((w) => inTitle.includes(w)) && !/\baudio\b/.test(full) ? { kind: 'upload', own } : null;
}

// the video the song was opened from, when its own title says it has a picture ("NGƯỜI TÌNH ÁNH TRĂNG Visualizer"); a
// title without such a word may as well be YouTube's still cover
function ownVideo({ title, artist, duration, id }) {
  if (!/^[\w-]{11}$/.test(String(id || ''))) return null;
  const t = plain(title);
  if (/\baudio\b/.test(t)) return null;
  const hit = KINDS.find(([, re]) => extraWord(re, t, ''));
  const kind = hit ? hit[0] : /\b(mv|m v|music video|official video)\b/.test(t) ? 'mv' : '';
  return kind ? { id, title, channel: artist || '', duration: Number(duration) || 0, kind, own: true, sameSound: true, order: -1 } : null;
}

// { list, auto }: at most `max` videos, the kinds with the song's own sound first; auto = the one to start by itself
function listVersions(results, { title, artist, duration, id } = {}, max = 14) {
  const mine = ownVideo({ title, artist, duration, id });
  const seen = new Set(mine ? [id] : []);
  const list = mine ? [mine] : [];
  (results || []).forEach((r, order) => {
    if (!r || seen.has(r.id)) return;
    seen.add(r.id);
    const c = classify(r, title, artist, Number(duration) || 0);
    if (!c) return;
    list.push({ id: r.id, title: r.title, channel: r.channel || '', duration: Number(r.duration) || 0, kind: c.kind, own: c.own, sameSound: SAME_SOUND.includes(c.kind), order });
  });
  const best = pickMv(results || [], title, artist);
  const kinds = ['mv', 'visualizer', 'lyric', 'upload', 'live', 'dance', 'cover'];
  const rank = (v) => kinds.indexOf(v.kind) * 100 - (v.id === best ? 50 : 0) - (v === mine ? 900 : v.id === id ? 25 : 0) - (v.own ? 10 : 0);
  list.sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  const near = (v) => !(duration > 0) || !v.duration || Math.abs(v.duration - duration) <= 20;
  // "Old Town Road (Remix)": the video of that very release is as long as it
  const auto = mine || (OTHER_RELEASE.test(plain(title)) ? list.find((v) => v.kind === 'mv' && v.own && duration > 0 && Math.abs(v.duration - duration) <= 2)
    : list.find((v) => v.kind === 'mv') || list.find((v) => (v.kind === 'visualizer' || v.kind === 'lyric') && v.own && near(v)) || list.find((v) => v.sameSound && v.kind !== 'upload' && near(v)));
  return { list: list.slice(0, max).map(({ order, ...v }) => v), auto: auto ? auto.id : null };
}

// YouTube's preview pictures for seeking: the level nearest to 160 px wide, or null
function parseStoryboard(spec) {
  const [base, ...levels] = String(spec || '').split('|');
  if (!/^https:\/\/i\d?\.ytimg\.com\//.test(base)) return null;
  const all = levels.map((l, i) => {
    const [w, h, count, cols, rows, ms, name, sig] = l.split('#');
    return { url: `${base.replace('$L', String(i)).replace('$N', name)}&sigh=${encodeURIComponent(sig || '')}`, w: +w, h: +h, count: +count, cols: +cols, rows: +rows, ms: +ms };
  }).filter((l) => l.w > 0 && l.h > 0 && l.ms > 0 && l.cols > 0 && l.rows > 0);
  return all.sort((a, b) => Math.abs(a.w - 160) - Math.abs(b.w - 160))[0] || null;
}

// the sharpest rendition that is not above `want`, else the smallest
function pickRendition(list, want) {
  const s = [...(list || [])].sort((a, b) => a.height - b.height);
  return s.filter((r) => r.height <= want).pop() || s[0] || null;
}

// search(query, n) -> [{ id, title, channel, duration }] or null; info(id) -> { renditions, audio, duration, storyboard }
function createVideoVersions({ search, info, maxSongs = 200, maxVideos = 20, keepMs = 60 * 60 * 1000, now = Date.now }) {
  const songs = new Map();
  const videos = new Map();
  const flying = new Map();
  const cap = (m, k, v, max) => { m.delete(k); m.set(k, v); while (m.size > max) m.delete(m.keys().next().value); };
  const once = (k, fn) => {
    if (!flying.has(k)) flying.set(k, fn().finally(() => flying.delete(k)));
    return flying.get(k);
  };

  // success:false = no answer this time (never remembered as "no video")
  async function versions({ title, artist, duration, id }) {
    title = String(title || '').trim();
    artist = String(artist || '').trim();
    if (!title) return { success: true, list: [], auto: null };
    const key = `${title.toLowerCase()}|${artist.toLowerCase()}`;
    let hit = songs.get(key);
    if (hit && now() - hit.at > (hit.results.length ? 24 : 1) * 60 * 60 * 1000) hit = null;
    if (!hit) {
      hit = await once(`s:${key}`, async () => {
        const q = `${searchTitle(title, artist)} ${searchArtist(artist)}`.trim();
        const answers = await Promise.all([search(`${q} official mv`, 8), search(q, 12), search(`${q} live`, 8)].map((p) => Promise.resolve(p).catch(() => null)));
        if (answers.every((a) => !Array.isArray(a))) return null;
        const v = { at: now(), results: answers.flatMap((a) => a || []) };
        // one of them failed: used now, asked again next time
        if (answers.every(Array.isArray)) cap(songs, key, v, maxSongs);
        return v;
      });
    }
    if (!hit) return { success: false, list: [], auto: null };
    return { success: true, ...listVersions(hit.results, { title, artist, duration: Number(duration) || 0, id }) };
  }

  async function stream({ id, height, fresh }) {
    if (!/^[\w-]{11}$/.test(String(id || ''))) return { success: false, error: 'bad id' };
    let v = videos.get(id);
    if (fresh || (v && now() - v.at > keepMs)) { videos.delete(id); v = null; }
    if (!v) {
      v = await once(`v:${id}`, async () => ({ at: now(), ...(await info(id)) }));
      cap(videos, id, v, maxVideos);
    }
    const r = pickRendition(v.renditions, Number(height) || 480);
    if (!r) return { success: false, error: 'no picture' };
    return { success: true, id, url: r.url, height: r.height, width: r.w, heights: v.renditions.map((x) => x.height).sort((a, b) => a - b), duration: v.duration, audio: v.audio || '', storyboard: parseStoryboard(v.storyboard) };
  }

  return { versions, stream, sizes: () => ({ songs: songs.size, videos: videos.size }) };
}

module.exports = { classify, listVersions, parseStoryboard, pickRendition, createVideoVersions };
