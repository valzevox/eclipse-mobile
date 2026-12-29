'use strict';
// More places to get lyrics from, asked by fetchLyrics in server.js next to the older ones:
// - QQ Music: line by line, strong on Chinese songs
// - YouTube Music: the lyrics it shows for that very video
// - Better Lyrics: word by word (TTML)
// Each answers { syncedLyrics, plainLyrics, duration, unverified? } or null, never an error.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 7000;

async function askJson(url, options = {}) {
  try {
    const r = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return r && r.ok ? await r.json() : null;
  } catch (_) {
    return null;
  }
}

const stamp = (sec) => {
  const cs = Math.max(0, Math.round(sec * 100));
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};

const unescapeXml = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// "27.395", "1:03.046", "1:02:03.5", "12.5s" -> seconds
function ttmlTime(v) {
  const m = /^\s*(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)s?\s*$/.exec(String(v || ''));
  if (!m) return NaN;
  const [h, min] = m[2] !== undefined ? [Number(m[1]), Number(m[2])] : [0, Number(m[1] || 0)];
  return h * 3600 + min * 60 + Number(m[3]);
}

// TTML -> LRC. A line with word times becomes "[00:27.39]<00:27.39>I <00:27.55>been". Background vocals
// (spans inside a span with a role) and translations are left out.
function ttmlToLrc(ttml) {
  const out = [];
  const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? m[1] : ''; };
  const body = /<body\b[^>]*>/.exec(ttml || '');
  if (!body) return { lrc: '', duration: 0 };
  for (const p of String(ttml).matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const at = ttmlTime(attr(` ${p[1]}`, 'begin'));
    if (!Number.isFinite(at)) continue;
    const words = [];
    let depth = 0; // spans open; muted: how deep the one that is left out sits
    let muted = 0;
    let time = NaN;
    let gap = true;
    for (const piece of p[2].match(/<[^>]*>|[^<]+/g) || []) {
      if (piece.startsWith('</span')) {
        if (muted === depth) muted = 0;
        depth--;
        time = NaN;
      } else if (piece.startsWith('<span')) {
        depth++;
        if (!muted && attr(piece, 'ttm:role')) muted = depth;
        time = ttmlTime(attr(piece, 'begin'));
      } else if (!piece.startsWith('<') && !muted) {
        const text = unescapeXml(piece);
        // syllables of one word stand in spans without a space between them
        for (const bit of text.split(/(\s+)/)) {
          if (!bit) continue;
          if (/^\s+$/.test(bit)) { gap = true; continue; }
          if (gap || !words.length) words.push({ text: bit, time });
          else words[words.length - 1].text += bit;
          gap = false;
        }
      }
    }
    if (!words.length) continue;
    const timed = words.every((w) => Number.isFinite(w.time));
    out.push({ at, text: `[${stamp(at)}]${words.map((w) => (timed ? `<${stamp(w.time)}>` : '') + w.text).join(' ')}` });
  }
  out.sort((a, b) => a.at - b.at);
  return { lrc: out.map((l) => l.text).join('\n'), duration: ttmlTime(attr(body[0], 'dur')) || 0 };
}

async function betterLyrics(title, artist, duration) {
  if (!title || !artist) return null;
  const q = new URLSearchParams({ s: title, a: artist });
  if (duration > 10) q.set('d', String(Math.round(duration)));
  const j = await askJson(`https://lyrics-api.boidu.dev/getLyrics?${q}`, { headers: { 'User-Agent': UA } });
  const { lrc, duration: length } = ttmlToLrc(j && j.ttml);
  // The answer does not name its song. It finds nothing for a wrong artist, so with the right length too it is the song;
  // without a length to compare it stays unverified.
  return lrc ? { syncedLyrics: lrc, plainLyrics: '', duration: length, unverified: !(duration > 0 && length > 0 && Math.abs(length - duration) <= 5) } : null;
}

// QQ answers with lyrics only to a request from its own site. fetch() may not set Referer on phones (the WebView drops it
// without a word), so there the native plugin asks (mobile/bridge.js).
async function askQq(url) {
  if (typeof globalThis.__eclipseOpenPage !== 'function') return askJson(url, { headers: QQ });
  try {
    const r = await globalThis.__eclipseOpenPage(url, QQ, TIMEOUT_MS);
    return r && r.status === 200 ? JSON.parse(r.text) : null;
  } catch (_) {
    return null;
  }
}

const QQ = { 'User-Agent': UA, Referer: 'https://y.qq.com/' };
const QQ_CREDIT = /^(?:词|曲|作词|作曲|编曲|制作人|混音|母带|和声|吉他|贝斯|鼓|录音|监制|出品|发行|Lyrics by|Composed by|Arranged by|Produced by|Written by)\s*[:：]/i;

function cleanQqLyric(raw, title) {
  const lines = unescapeXml(raw).split(/\r?\n/).filter((l) => /^\[\d{2,3}:\d{2}/.test(l));
  return lines.filter((l, i) => {
    const text = l.replace(/^(?:\[[^\]]*\])+/, '').trim();
    // credits, also in English with the wide colon: "Drums\uff1aDavid Stewart"
    if (QQ_CREDIT.test(text) || (i < 25 && /^[^\uff1a]{1,40}\uff1a/.test(text))) return false;
    // the first line names the song: "告白气球 - 周杰伦 (Jay Chou)"
    return !(i === 0 && / - /.test(text) && text.toLowerCase().startsWith(String(title).toLowerCase().slice(0, 4)));
  }).join('\n').trim();
}

async function qqMusic(title, artist, isSame) {
  if (!title) return null;
  const found = await askQq(`https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&key=${encodeURIComponent(`${title} ${artist || ''}`.trim())}`);
  const songs = (found && found.data && found.data.song && found.data.song.itemlist) || [];
  for (const s of songs.filter((x) => x && x.mid && isSame(title, artist, x.name, x.singer)).slice(0, 2)) {
    const j = await askQq(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(s.mid)}&format=json&nobase64=1`);
    const lrc = cleanQqLyric(j && j.lyric, s.name);
    if (lrc.split('\n').length > 3) return { syncedLyrics: lrc, plainLyrics: '', duration: 0 };
  }
  return null;
}

function findKey(node, key) {
  if (!node || typeof node !== 'object') return undefined;
  if (node[key] !== undefined) return node[key];
  for (const v of Object.values(node)) { const hit = findKey(v, key); if (hit !== undefined) return hit; }
  return undefined;
}

async function ytMusic(videoId) {
  if (!/^[\w-]{11}$/.test(videoId || '')) return null;
  const ask = (endpoint, client, body) => askJson(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', 'User-Agent': UA },
    body: JSON.stringify({ context: { client: { hl: 'en', gl: 'US', ...client } }, ...body }),
  });
  const next = await ask('next', { clientName: 'WEB_REMIX', clientVersion: '1.20240401.01.00' }, { videoId, isAudioOnly: true });
  const page = /"(MPLYt[\w-]+)"/.exec(JSON.stringify(next || ''));
  if (!page) return null;
  const j = await ask('browse', { clientName: 'ANDROID_MUSIC', clientVersion: '7.21.50' }, { browseId: page[1] });
  const lines = findKey(j, 'timedLyricsData');
  if (Array.isArray(lines) && lines.length) {
    const rows = lines.map((l) => ({ text: String((l && l.lyricLine) || '').trim(), at: Number(l && l.cueRange && l.cueRange.startTimeMilliseconds) / 1000 }));
    const plain = rows.map((r) => r.text).join('\n').trim();
    const timed = rows.every((r) => Number.isFinite(r.at));
    return plain ? { syncedLyrics: timed ? rows.map((r) => `[${stamp(r.at)}]${r.text === '\u266a' ? '' : r.text}`).join('\n') : '', plainLyrics: plain, duration: 0 } : null;
  }
  const shelf = findKey(j, 'musicDescriptionShelfRenderer');
  const plain = shelf && shelf.description && Array.isArray(shelf.description.runs) ? shelf.description.runs.map((r) => r.text).join('').trim() : '';
  return plain ? { syncedLyrics: '', plainLyrics: plain, duration: 0 } : null;
}

module.exports = { betterLyrics, qqMusic, ytMusic, ttmlToLrc, ttmlTime, cleanQqLyric };
