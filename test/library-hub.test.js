const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

function hub({ favorites = [], pool = [], cached = [], files = [] }) {
  const nodes = {};
  const node = (id) => (nodes[id] = nodes[id] || { id, textContent: '', remove() {} });
  const ctx = {
    ...require('./helpers/i18n-stub'),
    // the real hubSongPool() reads history and Encore plays (no stand-in: a stand-in hid that the pool function was gone)
    state: { favorites, history: pool.map((p) => p.track), currentView: 'favorites', serverPort: 1 }, el: {}, console, Set, Map,
    window: { EclipseEncore: { playsByTrack: () => new Map(pool.filter((p) => p.playCount).map((p) => [p.track.id, { track: p.track, plays: p.playCount, lastAt: p.lastPlayedAt }])) } },
    document: { getElementById: (id) => (/^auto-count-|library-auto-hub/.test(id) ? node(id) : null), querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({ json: async () => ({ success: true, tracks: cached }) }),
    safeArray: () => [], getTrackCanonicalId: (t) => `${t.platform}:${t.id}`,
    downloadedInFolder: async (l) => l.map((t) => files.includes(`${t.artist} - ${t.title}`)),
  };
  vm.createContext(ctx);
  vm.runInContext(`${read('src/renderer/modules/library-hub.js')}\n;globalThis.lists = hubLists;`, ctx);
  return { ctx, nodes };
}
const song = (id, n, plays = 0) => ({ track: { id, platform: 'youtube', title: n, artist: 'X' }, playCount: plays, lastPlayedAt: plays });

test('the cards count the real favorites, files, cache and plays', async () => {
  const { ctx, nodes } = hub({
    favorites: [{ id: 'a' }],
    pool: [song('a', 'A', 2), song('b', 'B', 9), song('c', 'C')],
    cached: [{ id: 'b', cleanId: 'b', title: 'b', lastPlayed: 1 }, { id: 'zz', cleanId: 'zz', title: 'zz' }, { id: 'd', cleanId: 'd', title: 'D', artist: 'X', duration: '200', lastPlayed: 5 }],
    files: ['X - C', 'X - D'],
  });
  await ctx.refreshLibraryHub();
  assert.equal(nodes['auto-count-liked'].textContent, '1 track');
  assert.deepEqual([...ctx.lists.top].map((t) => t.title), ['B', 'A']);
  assert.deepEqual([...ctx.lists.cached].map((t) => t.title), ['D', 'B'], 'newest first, files without a title left out');
  assert.equal(ctx.lists.cached[0].duration, 200);
  assert.deepEqual([...ctx.lists.downloaded].map((t) => t.title), ['C', 'D']);
  assert.equal(nodes['auto-count-cached'].textContent, '2 tracks');
});

test('nothing reads the globals the app never sets', () => {
  assert.doesNotMatch(read('mobile/mobile-ui.js'), /window\.(favorites|downloadedTracks|playHistory|renderTrackListHtml)\b/);
});
