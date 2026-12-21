// RAM on phones (2026-12-17): the in-app server's caches must not grow for as long as the app stays open, and the
// gapless preloader must not keep a second song decoded in a hidden <audio> nobody plays from.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
const classes = server.match(/class CappedMap extends Map \{[\s\S]*?\n\}\nclass CappedSet extends Set \{[\s\S]*?\n\}\n/)[0];
const ctx = {};
vm.runInNewContext(`${classes}; this.CappedMap = CappedMap; this.CappedSet = CappedSet;`, ctx);

test('a capped cache forgets its oldest entry, and a rewritten key counts as new', () => {
  const m = new ctx.CappedMap(3);
  m.set('a', 1).set('b', 2).set('c', 3);
  m.set('a', 10); // a is now the newest
  m.set('d', 4);
  assert.deepEqual([...m.keys()], ['c', 'a', 'd']);
  assert.equal(m.get('a'), 10);
  const s = new ctx.CappedSet(2);
  s.add(1); s.add(2); s.add(3);
  assert.deepEqual([...s], [2, 3]);
});

test('the caches written on every song, page or lyric line are capped', () => {
  for (const [name, max] of [['artistCache', 30], ['ytArtistCache', 2000], ['ytmRadioCache', 50], ['lastfmSimilarCache', 100],
    ['imageCoverMisses', 500], ['wordsCache', 100], ['romanizeCache', 3000]]) {
    assert.match(server, new RegExp(`const ${name} = new CappedMap\\(${max}\\);`), name);
  }
  assert.match(server, /const localCoverQueued = new CappedSet\(1000\);/);
});

test('gapless prepares the next song without a hidden second <audio>', () => {
  const gapless = fs.readFileSync(path.join(root, 'mobile', 'gapless.js'), 'utf8');
  assert.doesNotMatch(gapless, /createElement\(['"]audio['"]\)|new Audio\(/);
  assert.match(gapless, /\/api\/stream-info\?id=/);
});
