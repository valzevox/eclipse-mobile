const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'modules', 'accounts.js'), 'utf8');
function load() {
  const store = {};
  const ctx = { ...require('./helpers/i18n-stub'), localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }, Date, JSON, Math, Set, console };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx;
}

test('recent collections: newest first, no doubles, capped at 8', () => {
  const c = load();
  let list = [];
  for (let i = 0; i < 10; i++) list = c.pushRecentCollection(list, { type: 'playlist', id: `p${i}` });
  list = c.pushRecentCollection(list, { type: 'playlist', id: 'p5' });
  assert.equal(list.length, 8);
  assert.equal(list[0].id, 'p5');
  assert.equal(list.filter((e) => e.id === 'p5').length, 1);
});

test('albums are kept with their songs; mixes and empty albums are not', () => {
  const c = load();
  c.noteRecentAlbum({ id: 'a1', title: 'LP', cover: 'c.jpg' }, [{ title: 'S1', artist: 'X', durationMs: 1000 }]);
  c.noteRecentAlbum({ id: 'mix', type: 'Daily Mix' }, [{ title: 'S' }]);
  c.noteRecentAlbum({ id: 'a2' }, []);
  const list = c.readRecentCollections();
  assert.equal(list.length, 1);
  assert.equal(list[0].album.title, 'LP');
  assert.equal(list[0].tracks[0].title, 'S1');
});

test('resolve drops playlists that were deleted or emptied', () => {
  const c = load();
  const list = [{ type: 'playlist', id: 'gone' }, { type: 'playlist', id: 'empty' }, { type: 'playlist', id: 'ok' }, { type: 'album', album: { id: 'a', title: 'LP' }, tracks: [{ title: 'x' }] }];
  const out = c.resolveRecentCollections(list, [{ id: 'empty', tracks: [] }, { id: 'ok', name: 'Mine', tracks: [{ title: 't' }] }]);
  assert.equal(out.map((x) => x.name).join(','), 'Mine,LP');
});

test('recent songs are unique and capped', () => {
  const c = load();
  const h = [{ id: '1' }, { id: '1' }, { id: '2' }, { id: '3' }];
  assert.equal(c.uniqueRecentSongs(h, 2).map((t) => t.id).join(','), '1,2');
});

test('the app records opened playlists and albums and draws the row on Home', () => {
  const read = (...p) => fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', ...p), 'utf8');
  assert.match(read('modules', 'library.js'), /if \(opening\) noteRecentPlaylist\(playlistId\)/);
  assert.match(read('modules', 'library.js'), /if \(!isMix\) noteRecentAlbum\(album, tracks\)/);
  assert.match(read('index.html'), /id="section-quick-resume"/);
  assert.match(read('index.html'), /<script src="modules\/accounts\.js"><\/script>/);
  assert.match(read('app.js'), /wireAccountsEntry\(\);/);
});
