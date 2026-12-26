'use strict';

// One song list out of several sources' search results ("All" in the search bar): the same song found more than once
// becomes one row, real songs go before covers, karaoke, reactions and hour-long mixes. Pure: no network.
const { matchNorm, splitArtists } = require('../renderer/library/track-match');
const { toSimplified } = require('../shared/hanzi');

// how much a place in each source's list is worth: YouTube Music lists songs, the others any upload
const SOURCE_WEIGHT = { ytmusic: 1, youtube: 0.8, soundcloud: 0.6 };

// words that make it another recording than the plain song; a search that has the word gets no penalty for it
const VERSIONS = [
  ['karaoke', /\b(karaoke|instrumental|beat goc|beat chuan|backing track|no guide melody|off vocal|inst)\b|カラオケ|노래방|伴奏/],
  ['cover', /\b(cover|covered by|remake|tribute|made famous by|originally performed)\b|歌ってみた|弾いてみた|叩いてみた|커버|翻唱|原曲歌手/],
  ['remix', /\b(remix|mashup|bootleg|vinahouse|nonstop|flip|dj)\b|リミックス|리믹스/],
  ['tempo', /\b(sped up|speed up|slowed|nightcore|reverb|8d|bass boosted|lofi|lo fi|tabata)\b/],
  ['live', /\b(live|concert|sky tour|fancam|stage|performance|showcase|fullcam)\b|ライブ|ライヴ|现场|演唱会|라이브|직캠|방송/],
  ['acoustic', /\b(acoustic|piano|guitar|orchestra|orchestral|unplugged|music box)\b|ピアノ|어쿠스틱/],
  ['clip', /\b(reaction|react|tutorial|lesson|teaser|trailer|behind the scenes|making of|dance practice|choreography|shorts?|preview|explained|parody|che)\b|안무|티저|メイキング|予告/],
  ['mix', /\b(playlist|greatest hits|full album|best songs|tuyen tap|lien khuc|compilation|all songs?|\d+ hours?( long)?|\d+ gio)\b|メドレー|모음|合集/],
  ['translated', /\b(spanish version|english (cover|version|ver)|japanese (version|ver)|korean (version|ver)|chinese (version|ver)|loi viet|nhac hoa)\b/],
];
const PENALTY = { karaoke: 0.55, cover: 0.5, remix: 0.35, tempo: 0.45, live: 0.25, acoustic: 0.25, clip: 0.6, mix: 0.8, translated: 0.35 };

// bits of an upload's title that say nothing about which song it is
const NOISE = /\b(official|music|video|audio|lyrics?|visuali[sz]er|hd|hq|uhd|4k|8k|1080p|mv|m v|remastered|remaster|explicit|clean|color coded|han rom eng|kan rom eng|rom|eng|vietsub|engsub|sub|pinyin|full|ver|version|ost|prod|360 degree)\b|动态歌词|歌词版?|가사|公式|官方|无损(音质|音乐)?|高清|完整版|中[日英]?字幕/g;

// one spelling for comparing: no accents, đ = d, simplified Chinese
const fold = (s) => toSimplified(String(s || '').normalize('NFKC')).replace(/[đĐ]/g, 'd');
const norm = (s) => matchNorm(fold(s));
const compact = (s) => norm(s).replace(/ /g, '');
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

function versionsOf(text) {
  const n = norm(text);
  return VERSIONS.filter(([, re]) => re.test(n)).map(([name]) => name);
}

const artistNames = (artist) => splitArtists(fold(artist).replace(/\band\b/gi, ','))
  .map((a) => squeeze(a.replace(/\b(official|channel|music|vevo)\b/g, ' ')).replace(/ /g, '')).filter((a) => a.length > 1);

// Every reading of a title that could be the song's name: "SƠN TÙNG M-TP | LẠC TRÔI | OFFICIAL MV" -> {sontungmtp, lactroi},
// "Good day (좋은 날)" -> {goodday좋은날, goodday, 좋은날}
function titleNames(title, artists) {
  const raw = String(title || '').normalize('NFKC');
  const parts = [raw, raw.replace(/[([【［「『《〈][^)\]】］」』》〉]*[)\]】］」』》〉]/g, ' ')];
  for (const m of raw.matchAll(/[([【［「『《〈"“]([^)\]】］」』》〉"”]+)[)\]】］」』》〉"”]/g)) parts.push(m[1]);
  for (const p of raw.split(/\s[-–—_:]\s|[|｜/]|[「」『』《》【】()[\]]/)) parts.push(p);
  const names = new Set();
  for (const p of parts) {
    const plain = squeeze(norm(p.replace(/\b(feat|ft)\b\.?.*$/i, ' ')).replace(NOISE, ' '));
    const c = plain.replace(/ /g, '');
    if (c.length > 1 && !artists.some((a) => c === a)) names.add(c);
    // "Sơn Tùng MTP Lạc Trôi": the artist's name in front of or behind the song's
    for (const a of artists) {
      if (a.length > 2 && c.length > a.length + 1 && (c.startsWith(a) || c.endsWith(a))) names.add(c.startsWith(a) ? c.slice(a.length) : c.slice(0, -a.length));
    }
  }
  return names;
}

function describe(track) {
  const artists = artistNames(track.artist);
  return {
    artists,
    // as it is listed: without brackets and noise
    name: compact(String(track.title || '').normalize('NFKC').replace(/[([][^)\]]*[)\]]/g, ' ')) || compact(track.title),
    names: titleNames(track.title, artists),
    // Chinese and Japanese words standing on their own: "童话 光良", "Yue liang ... 月亮代表我的心 - Teresa Teng"
    runs: new Set(norm(track.title).replace(NOISE, ' ').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}/gu) || []),
    text: compact(`${track.title} ${track.artist}`),
    words: new Set(norm(`${track.title} ${track.artist}`).split(' ')),
    versions: versionsOf(track.title).join(),
    duration: Number(track.duration) || 0,
  };
}

// b is another upload of song a
function sameSong(a, b) {
  if (a.versions !== b.versions) return false;
  if (a.duration && b.duration && Math.abs(a.duration - b.duration) > 75) return false;
  // "IU" and other two-letter names only count as a word of their own
  const names = (x, other) => other.artists.includes(x) || (x.length > 2 ? other.text.includes(x) : other.words.has(x));
  if (!a.artists.some((x) => names(x, b)) && !b.artists.some((x) => names(x, a))) return false;
  if (b.names.has(a.name) || a.names.has(b.name) || b.runs.has(a.name) || a.runs.has(b.name)) return true;
  // two long video titles that share the song's name (not just the artist's)
  return [...a.names].some((n) => b.names.has(n) && !a.artists.includes(n) && !b.artists.includes(n));
}

// 0..1: how much of what was typed is in the title and artist
function relevance(words, whole, text) {
  if (whole && text.includes(whole)) return 1;
  if (!words.length) return 0;
  return words.filter((w) => text.includes(w)).length / words.length;
}

// results: { ytmusic: [...], youtube: [...], soundcloud: [...] }, each best first
function mergeSearchResults(query, results, limit = 40) {
  const words = norm(query).split(' ').filter(Boolean);
  const whole = words.join('');
  const wanted = new Set(versionsOf(query));
  const groups = [];
  const ids = new Map();
  for (const source of ['ytmusic', 'youtube', 'soundcloud']) {
    (Array.isArray(results[source]) ? results[source] : []).forEach((track, place) => {
      if (!track || !track.id || !track.title) return;
      const length = Number(track.duration) || 0;
      // streams that are on air (no length), clips and hour-long mixes are not songs
      if (!wanted.has('mix') && (length > 1200 || (source !== 'ytmusic' && length < 45))) return;
      const value = SOURCE_WEIGHT[source] * (6 / (6 + place));
      const key = `${track.platform}:${track.id}`;
      const info = describe(track);
      const match = relevance(words, whole, info.text);
      const group = ids.get(key) || groups.find((g) => sameSong(g.info, info));
      if (group) {
        ids.set(key, group);
        // "아이유 좋은 날" is in the video's title while the song itself is listed under "IU"
        group.match = Math.max(group.match, match);
        group.places[source] = Math.max(group.places[source] || 0, value);
        return;
      }
      const fresh = { track: { ...track, source }, info, match, places: { [source]: value }, order: groups.length };
      ids.set(key, fresh);
      groups.push(fresh);
    });
  }
  for (const g of groups) {
    const off = g.info.versions ? g.info.versions.split(',').filter((v) => !wanted.has(v)) : [];
    const penalty = off.reduce((sum, v) => Math.max(sum, PENALTY[v]), 0);
    g.score = Object.values(g.places).reduce((a, b) => a + b, 0) + g.match - penalty;
  }
  // "Bống Bống Bang Bang 365": the same song name by two singers. The one with more of the typed words is meant, however
  // high the other one stands (YouTube Music only has the children's version).
  const rival = (g, b) => b.match > g.match && !b.info.versions && [...g.info.names].some((n) => b.info.names.has(n) && !b.info.artists.includes(n) && !g.info.artists.includes(n));
  for (const g of [...groups].sort((a, b) => b.match - a.match)) {
    const best = Math.max(-Infinity, ...groups.filter((b) => rival(g, b)).map((b) => b.score));
    if (best > -Infinity && g.score >= best) g.score = best - 0.01;
  }
  groups.sort((a, b) => b.score - a.score || a.order - b.order);
  return groups.slice(0, limit).map((g) => ({ ...g.track, sources: Object.keys(g.places) }));
}

module.exports = { mergeSearchResults, versionsOf };
