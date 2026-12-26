// Home's mood chips and big cards typed a word into the hidden search box, and a connected account's charts started
// one song without showing the list. Every one of them must open a page with its songs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { HOME_LISTS, mergeLists, buildHomeList } = require('../src/server/home-lists');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const songs = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `${prefix} ${i}` }));

test('a chart gives its first 50 songs in chart order', async () => {
  const list = await buildHomeList('trending', async () => songs('g', 100));
  assert.equal(list.title, 'Global Hot 50');
  assert.deepEqual(list.tracks.map((t) => t.id), songs('g', 50).map((t) => t.id));
});

test('a mood takes a song of each playlist in turn, each song once', () => {
  assert.deepEqual(mergeLists([[{ id: 'a' }, { id: 'b' }], [{ id: 'a' }, { id: 'c' }, { id: 'd' }]]).map((t) => t.id), ['a', 'b', 'c', 'd']);
});

test('one playlist failing leaves the other; all failing is an error; an unknown name is no list', async () => {
  const [first] = HOME_LISTS.workout.playlists;
  const list = await buildHomeList('workout', async (id) => { if (id === first) throw new Error('gone'); return songs('w', 60); });
  assert.equal(list.tracks.length, 50);
  await assert.rejects(buildHomeList('workout', async () => { throw new Error('offline'); }), /offline/);
  assert.equal(await buildHomeList('constructor', async () => songs('x', 5)), null);
});

test('every chip and card on Home names a list the server has', () => {
  const ui = read('mobile/mobile-ui.js');
  const names = [...ui.matchAll(/data-mood="(\w+)"/g)].map((m) => m[1]).filter((n) => n !== 'all').concat([...ui.matchAll(/data-list="(\w+)"/g)].map((m) => m[1]));
  assert.equal(names.length, 8);
  for (const n of names) assert.ok(HOME_LISTS[n], n);
  const carousel = ui.slice(ui.indexOf('function injectHomeHeroCarousel'), ui.indexOf('window.injectHomeHeroCarousel'));
  assert.doesNotMatch(carousel, /search-input/);
  assert.match(read('src/server/server.js'), /pathname === '\/api\/home-list'/);
});

test('an account chart opens as a list and plays nothing by itself', async () => {
  const acc = read('src/renderer/modules/accounts.js');
  const from = acc.indexOf('function openSourceSlide(');
  const opened = [];
  let answer = { success: true, tracks: songs('s', 50) };
  const ctx = { ...require('./helpers/i18n-stub'), window: { EclipseCore: {} }, setTimeout, opened, openAlbum: (a) => opened.push(a), accountsApi: async () => answer, sourceLibrary: async () => ({ likes: songs('l', 3) }), playTrack: () => { throw new Error('must not play'); } };
  vm.createContext(ctx);
  vm.runInContext(read('src/renderer/modules/home-lists.js') + acc.slice(from, acc.indexOf('\n}\n', from) + 3), ctx);
  await ctx.openSourceSlide('soundcloud', { title: 'Trending Pop', chart: 'pop' }, {});
  assert.equal(opened[0].ready, true);
  assert.equal((await opened[0].load()).length, 50);
  await ctx.openSourceSlide('spotify', { title: 'Liked songs', likes: true }, {});
  assert.equal((await opened[1].load()).length, 3);
  answer = { success: false, error: 'Connect first' };
  await assert.rejects(opened[0].load(), /Connect first/);
});

test('taps before the app has started wait for it, and only the last one opens', async () => {
  const opened = [];
  const ctx = { window: {}, setTimeout, openAlbum: (a) => opened.push(a.title) };
  vm.createContext(ctx);
  vm.runInContext(read('src/renderer/modules/home-lists.js'), ctx);
  const taps = [ctx.openHomeList('relax', 'Relax'), ctx.openHomeList('party', 'Party')];
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(opened.length, 0);
  ctx.window.EclipseCore = {};
  await Promise.all(taps);
  assert.deepEqual(opened, ['Party']);
});
