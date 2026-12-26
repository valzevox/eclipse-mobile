// Reads a public Facebook video or reel page (no login) and returns its sound: a direct link to the audio-only track,
// plus title, author, length and picture. Used by /api/facebook-import.
const PAGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// Facebook answers 400 to a request that doesn't look like a browser opening a page
const PAGE_HEADERS = {
  'User-Agent': PAGE_UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
};

// The link to open, or null. l.facebook.com is left out: it forwards to any outside site.
function parseFacebookLink(input) {
  let u;
  try { u = new URL(String(input || '').trim()); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!/^(?:(?:www|web|m|mbasic|touch)\.)?facebook\.com$/.test(host) && !/^(?:www\.)?fb\.watch$/.test(host)) return null;
  if (u.pathname === '/' && !u.search) return null;
  u.protocol = 'https:';
  if (host !== 'fb.watch' && host !== 'www.fb.watch') u.hostname = 'www.facebook.com';
  u.hash = '';
  return u.href;
}

function videoIdFromUrl(url) {
  let u;
  try { u = new URL(url); } catch (e) { return ''; }
  const v = u.searchParams.get('v') || '';
  if (/^\d{5,}$/.test(v)) return v;
  const m = u.pathname.match(/\/reel\/(\d{5,})/) || u.pathname.match(/\/videos\/(?:[^/]+\/)*(\d{5,})/);
  return m ? m[1] : '';
}

const codePoint = (n) => { try { return String.fromCodePoint(n); } catch (e) { return ''; } };
const decodeHtml = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => codePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (m, d) => codePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const unescapeJson = (s) => { try { return JSON.parse(`"${s}"`); } catch (e) { return ''; } };
const meta = (html, name) => decodeHtml((html.match(new RegExp(`<meta[^>]+property="${name}"[^>]+content="([^"]*)"`)) || [])[1]);
const cut = (s, n) => Array.from(s).slice(0, n).join('').trim();

// Only Facebook's own media servers: the link is handed to the player. The regional ones (video.fsgn5-21.fna.fbcdn.net)
// answer a page of another site with a redirect the WebView blocks (Cross-Origin-Resource-Policy: same-origin, shown
// as "Format error"); the central host it points to serves the same signed link directly.
function mediaUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !/\.fbcdn\.net$/i.test(u.hostname)) return '';
    u.hostname = u.hostname.replace(/^(video|scontent)[^.]*\..+\.fna\.fbcdn\.net$/i, '$1.xx.fbcdn.net');
    return u.href;
  } catch (e) { return ''; }
}

// the caption's first line without its trailing hashtags
function captionTitle(caption) {
  const line = String(caption || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/^(?:#\S+\s*)+$/.test(l)) || '';
  return cut(line.replace(/(?:\s*#[^\s#]+)+\s*$/, '').trim() || line, 200);
}

// Returns { id, title, artist, duration, thumbnail, streamUrl, url } or null when the page shows no video (private,
// deleted, login wall, a photo post).
function parseFacebookPage(html, pageUrl) {
  html = String(html || '');
  const wanted = videoIdFromUrl(meta(html, 'og:url')) || videoIdFromUrl(pageUrl);
  // A page can hold several videos (suggestions). Each one's player data ends with dash_mpd_debug.mpd?v=<id>,
  // the manifest right before it and the plain mp4 links right after it.
  const marks = [...html.matchAll(/"dash_manifest_url":"[^"]*dash_mpd_debug\.mpd\?v=(\d+)/g)];
  const at = wanted ? marks.findIndex((m) => m[1] === wanted) : (marks.length ? 0 : -1);
  if (at < 0) return null;
  const id = marks[at][1];
  const before = html.slice(at ? marks[at - 1].index : 0, marks[at].index);
  const after = html.slice(marks[at].index, at + 1 < marks.length ? marks[at + 1].index : marks[at].index + 20000);

  const rawManifest = [...before.matchAll(/"dash_manifest_xml_string":"((?:[^"\\]|\\.)*)"/g)].pop();
  const manifest = rawManifest ? unescapeJson(rawManifest[1]) : '';
  let best = null;
  for (const m of manifest.matchAll(/<Representation\b([^>]*)>([\s\S]*?)<\/Representation>/g)) {
    if (!/mimeType="audio\//.test(m[1])) continue;
    const url = mediaUrl(decodeHtml((m[2].match(/<BaseURL>([^<]+)<\/BaseURL>/) || [])[1]));
    const bandwidth = Number((m[1].match(/\bbandwidth="(\d+)"/) || [])[1]) || 0;
    if (url && (!best || bandwidth > best.bandwidth)) best = { url, bandwidth };
  }
  // no separate sound track: the small mp4 plays in an audio player too
  const plain = (key) => mediaUrl(unescapeJson((after.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`)) || [])[1] || ''));
  const streamUrl = (best && best.url) || plain('browser_native_sd_url') || plain('browser_native_hd_url');
  if (!streamUrl) return null;

  const dur = manifest.match(/mediaPresentationDuration="PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?"/);
  const ms = Number((html.match(new RegExp(`"id":"${id}","playable_duration_in_ms":(\\d+)`)) || [])[1]) || 0;
  const seconds = dur ? (Number(dur[1]) || 0) * 3600 + (Number(dur[2]) || 0) * 60 + (Number(dur[3]) || 0) : ms / 1000;

  // og:title reads "64K views · 1.4K reactions | caption | author"
  const parts = meta(html, 'og:title').split(/\s\|\s/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1 && /^[\d.,]+\s?[KMB]?\s+(?:views?|reactions?|comments?|shares?)\b/i.test(parts[0])) parts.shift();
  const owner = html.match(/"video_owner":\{"__typename":"[^"]*","id":"\d+",(?:"__isActor":"[^"]*",)?"name":"((?:[^"\\]|\\.)*)"/);
  const artist = (parts.length > 1 ? parts.pop() : '') || (owner ? unescapeJson(owner[1]) : '');
  return {
    id,
    title: captionTitle(meta(html, 'og:description')) || captionTitle(parts.join(' | ')) || 'Facebook Video',
    artist: cut(artist, 120) || 'Facebook',
    duration: Math.round(seconds) || 0,
    thumbnail: mediaUrl(meta(html, 'og:image')),
    streamUrl,
    url: `https://www.facebook.com/watch/?v=${id}`,
  };
}

module.exports = { parseFacebookLink, parseFacebookPage, videoIdFromUrl, PAGE_HEADERS };
