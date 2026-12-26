// Under the search box: what was searched before and the songs that are hot now (modules/search-suggest.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');

function load(answers = {}) {
  const store = {};
  const asked = [];
  const ctx = {
    asked,
    store,
    console,
    setTimeout,
    clearTimeout,
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'Asia/Saigon' }) }) },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    safeJson: (k, d) => { try { return k in store ? JSON.parse(store[k]) : d; } catch (e) { return d; } },
    state: { serverPort: 1 },
    document: { getElementById: () => null },
    fetch: async (url) => {
      const p = url.replace('http://127.0.0.1:1', '');
      asked.push(p);
      if (!answers[p]) throw new Error('offline');
      return { json: async () => answers[p] };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read('src/renderer/modules/search-suggest.js') + '\nthis.hot = searchHot; this.typing = searchTyping;', ctx);
  return ctx;
}
const plain = (v) => JSON.parse(JSON.stringify(v));

test('words and songs are kept newest first, each once, at most 20', () => {
  const c = load();
  c.rememberSearch('  Sơn   Tùng ');
  c.rememberSearch({ id: 'abc', title: 'Lạc Trôi', artist: 'Sơn Tùng', platform: 'youtube', streamUrl: 'https://x', _audio: {} });
  c.rememberSearch('sơn tùng');
  assert.deepEqual(plain(c.recentSearches()), [{ q: 'sơn tùng' }, { track: { id: 'abc', title: 'Lạc Trôi', artist: 'Sơn Tùng', platform: 'youtube' } }]);
  for (let i = 0; i < 30; i++) c.rememberSearch(`word ${i}`);
  assert.equal(c.recentSearches().length, 20);
  assert.equal(c.recentSearches()[0].q, 'word 29');
  c.rememberSearch('   ');
  c.rememberSearch({ title: 'no id' });
  assert.equal(c.recentSearches()[0].q, 'word 29');
});

test('a chart song that got its video id later is still the same entry', () => {
  const c = load();
  c.rememberSearch({ id: 'am_1', title: 'Em', artist: 'Binz', platform: 'youtube', searchQuery: 'Binz - Em' });
  c.rememberSearch({ id: 'realvideo01', title: 'Em', artist: 'Binz', platform: 'youtube', searchQuery: 'Binz - Em' });
  assert.equal(c.recentSearches().length, 1);
});

test('damaged saved data is ignored', () => {
  const c = load();
  c.store.eclipse_search_recent = JSON.stringify([null, {}, { q: 5 }, { track: {} }, { q: 'ok' }]);
  assert.deepEqual(plain(c.recentSearches()), [{ q: 'ok' }]);
  c.store.eclipse_search_recent = '{broken';
  assert.equal(c.recentSearches().length, 0);
});

test('typing without accents finds the song, title or artist first', () => {
  const c = load();
  const e = { track: { title: 'Đom Đóm', artist: 'Jack - J97' } };
  assert.equal(c.searchEntryMatches(e, c.searchFold('dom dom')), true);
  assert.equal(c.searchEntryMatches(e, c.searchFold('jack - j97 đom')), true);
  assert.equal(c.searchEntryMatches(e, c.searchFold('lac troi')), false);
});

test('hot songs: Vietnam by language or clock, the worldwide list when the chart is silent, then kept', async () => {
  const c = load({ '/api/home-list?name=trending': { success: true, tracks: [{ id: 'a', title: 'A' }] } });
  assert.equal(c.searchHotRegion('vi', ''), 'vn');
  assert.equal(c.searchHotRegion('en', 'Asia/Ho_Chi_Minh'), 'vn');
  assert.equal(c.searchHotRegion('en', 'Europe/Paris'), '');
  await c.loadSearchHot();
  assert.deepEqual(c.asked, ['/api/trending?region=vn', '/api/home-list?name=trending']);
  assert.equal(c.hot.tracks.length, 1);
  await c.loadSearchHot();
  assert.equal(c.asked.length, 2);
  const off = load();
  await off.loadSearchHot();
  assert.equal(off.hot.failed, true);
  assert.equal(off.hot.loading, null);
});

test('it is wired: Enter and opened results are remembered, searching and Back close it, the server takes a country', () => {
  assert.match(read('src/renderer/app.js'), /wireSearchClearBtn\(\);\n\s*wireSearchSuggest\(\);/);
  assert.match(read('src/renderer/modules/core/search.js'), /rememberSearch\(val\); performSearch\(val\)/);
  assert.match(read('src/renderer/modules/library.js'), /if \(context === 'search'\) rememberSearch\(track\);\n\s*playTrack\(/);
  assert.match(read('src/renderer/modules/player.js'), /async function performSearch[\s\S]{0,120}closeSearchSuggest\(\)/);
  assert.match(read('mobile/bridge.js'), /window\.closeSearchSuggest\(\)\) return/);
  assert.match(read('src/server/server.js'), /trendingCache\.get\(region\)/);
});

// ---- while typing ----
const { suggestQuery, parseSuggestions, askSuggestions } = require('../src/server/search-suggest');
const word = (...parts) => ({ searchSuggestionRenderer: { suggestion: { runs: parts.map((text) => ({ text })) } } });
const answer = (...contents) => ({ contents: contents.map((c) => ({ searchSuggestionsSectionRenderer: { contents: c } })) });
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f()); };

test('the answer gives each word once, with its accents, and the songs among the rows', () => {
  const song = { musicResponsiveListItemRenderer: { playlistItemData: { videoId: 'SVabK4a2w-Y' }, flexColumns: [
    { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Bạc Phận' }] } } },
    { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Song' }, { text: ' • ' }, { text: 'ICM & Jack' }] } } }] } };
  const artist = { musicResponsiveListItemRenderer: { flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Jack' }] } } }] } };
  const out = parseSuggestions(answer([word('bac p', 'han'), word('bạc p', 'hận'), word('bạc phận remix')], [artist, song, song]));
  assert.deepEqual(out.words, ['bạc phận', 'bạc phận remix']);
  assert.deepEqual(out.songs.map((t) => [t.id, t.title]), [['SVabK4a2w-Y', 'Bạc Phận']]);
  assert.deepEqual(parseSuggestions({}), { words: [], songs: [] });
  assert.equal(suggestQuery('  son   t '), 'son t');
  assert.equal(suggestQuery('https://youtu.be/x'), '');
});

test('an answer without words is asked for once more, not for ever', async () => {
  let n = 0;
  const out = await askSuggestions(async () => (++n === 1 ? answer([]) : answer([word('baby shark')])));
  assert.deepEqual([n, out.words], [2, ['baby shark']]);
  n = 0;
  assert.deepEqual((await askSuggestions(async () => { n++; return {}; })).words, []);
  assert.equal(n, 2);
});

test('typing fast asks once, for the last letters, and keeps what still fits meanwhile', async () => {
  const c = load({ '/api/search-suggest?q=son%20t': { success: true, words: ['sơn tùng', 'sơn thạch'], songs: [] } });
  let drawn = 0;
  c.renderSearchSuggest = () => { drawn++; };
  for (const t of ['s', 'so', 'son', 'son t']) c.typedSuggestions(t);
  await until(() => drawn === 1);
  assert.deepEqual(c.asked, ['/api/search-suggest?q=son%20t']);
  assert.equal(c.typedSuggestions('son t').words.length, 2);
  assert.deepEqual(plain(c.typedSuggestions('son tu').words), ['sơn tùng']);
  c.clearTimeout(c.typing.timer);
});

test('a slow answer for old letters is not shown; a failed one may be asked again', async () => {
  const c = load({ '/api/search-suggest?q=a': { success: true, words: ['abba'], songs: [] } });
  let drawn = 0;
  c.renderSearchSuggest = () => { drawn++; };
  c.typing.asked = 'b';
  await c.askSuggestions('a', 'a');
  assert.equal(drawn, 0);
  await c.askSuggestions('b', 'b');
  assert.equal(c.typing.asked, '');
  assert.equal(c.typing.answers.has('b'), false);
});

test('the typed letters are found at the start of a suggestion, accents or not', () => {
  const c = load();
  assert.equal(c.typedPrefixLength('sơn tùng m-tp', 'son t'), 5);
  assert.equal(c.typedPrefixLength('Đom Đóm', 'dom d'), 5);
  assert.equal(c.typedPrefixLength('lạc trôi', 'son'), 0);
  assert.match(read('src/server/server.js'), /pathname === '\/api\/search-suggest'/);
});
