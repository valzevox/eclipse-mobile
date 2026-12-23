// What the search box offers while typing: finished search words and a few songs, read from the music service's
// own suggestions (pure: the caller makes the request).
const ytmArtist = require('./ytm-artist');

const MAX_WORDS = 8;
const MAX_SONGS = 3;

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

// the words that are asked for; '' = nothing to ask (a pasted link is no search word)
function suggestQuery(raw) {
  const q = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  return /^https?:\/\//i.test(q) ? '' : q;
}

function parseSuggestions(json) {
  const rows = ((json && json.contents) || []).flatMap((s) => (s && s.searchSuggestionsSectionRenderer && s.searchSuggestionsSectionRenderer.contents) || []);
  // "sơn tùng" and "son tung" are one suggestion; the one with accents is shown
  const words = new Map();
  for (const r of rows) {
    const runs = r.searchSuggestionRenderer && r.searchSuggestionRenderer.suggestion && r.searchSuggestionRenderer.suggestion.runs;
    const text = (runs || []).map((x) => x.text || '').join('').trim();
    const key = fold(text);
    if (!key) continue;
    if (!words.has(key) || (words.get(key).toLowerCase() === key && text.toLowerCase() !== key)) words.set(key, text);
  }
  const songs = new Map();
  for (const t of ytmArtist.parseSongRows(json)) {
    const key = fold(`${t.title}|${t.artist}`);
    if (t.title && !songs.has(key)) songs.set(key, t);
  }
  return { words: [...words.values()].slice(0, MAX_WORDS), songs: [...songs.values()].slice(0, MAX_SONGS) };
}

// about one answer in twenty comes without its words (same letters, a moment later: all there), so it is asked again
async function askSuggestions(request) {
  const first = parseSuggestions(await request());
  if (first.words.length) return first;
  const second = await request().then(parseSuggestions).catch(() => first);
  return second.words.length || second.songs.length ? second : first;
}

module.exports = { suggestQuery, parseSuggestions, askSuggestions };
