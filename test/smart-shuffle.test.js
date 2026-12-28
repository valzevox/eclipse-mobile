// Shuffle: the rules (audio/smart-shuffle.js) and the player code that uses them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../src/renderer/audio/smart-shuffle');
const { readAppSource } = require('./helpers/app-source');

const src = readAppSource().replace(/\r\n/g, '\n');
const fn = (name) => { const m = new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm').exec(src); assert.ok(m, name); return m[0]; };
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const song = (artist, more) => ({ artists: [artist], ...more });

// how often each of two songs comes first
function first(songs, mode, n = 4000) {
  const rnd = random(11); const hits = songs.map(() => 0);
  for (let i = 0; i < n; i++) hits[S.pick(songs, { mode, rnd, now: 1e12 })]++;
  return hits.map((h) => h / n);
}

test('songs heard lately, played a lot or skipped come later', () => {
  assert.ok(first([song('a', { lastAt: 1e12 - 3600000 }), song('b')], 'smart')[0] < 0.2);
  assert.ok(first([song('a', { skips: 3 }), song('b')], 'smart')[0] < 0.3);
  assert.ok(first([song('a', { plays: 12 }), song('b')], 'smart')[0] < 0.4);
  assert.ok(first([song('a', { plays: 3 }), song('b')], 'fresh')[0] < 0.1);
  assert.ok(first([song('a', { liked: true }), song('b')], 'favorites')[0] > 0.75);
  const even = first([song('a', { plays: 12, skips: 5, lastAt: 1e12 }), song('b')], 'random')[0];
  assert.ok(even > 0.45 && even < 0.55, String(even));
});

test('an unknown style is smart, an empty list picks nothing', () => {
  assert.equal(S.style('x'), 'smart');
  assert.equal(S.style('random'), 'random');
  assert.equal(S.pick([]), -1);
});

test('skips fade with time, are forgiven, and stay few', () => {
  const day = 86400000;
  let s = S.addSkip({}, 'k', 0);
  assert.equal(S.skipsOf(s, 'k', 0), 1);
  assert.equal(S.skipsOf(s, 'k', 45 * day), 0.5);
  s = S.addSkip(s, 'k', 0);
  assert.equal(S.skipsOf(S.forgive(s, 'k', 0), 'k', 0), 1);
  assert.deepEqual(S.forgive(S.forgive(s, 'k', 0), 'k', 0), {});
  for (let i = 0; i < 450; i++) s = S.addSkip(s, 'n' + i, i + 1);
  assert.equal(Object.keys(s).length, 400);
  assert.ok(s.n449 && !s.k);
  assert.deepEqual([0, 5, 29, 31].map((p) => S.isSkip(p, 200)), [false, true, true, false]);
});

// the real player functions on a queue
function player(artists, { mode = 'smart', repeat = 'off', blocked = [] } = {}) {
  const queue = artists.map((artist, i) => ({ id: 's' + i, platform: 'youtube', title: 't' + i, artist }));
  const store = new Map([['eclipse_shuffle_style', mode]]);
  const audio = { currentTime: 100, duration: 200 };
  const ctx = {
    offlineNextSong: () => null, window: { EclipseShuffle: S }, state: { queue, queueIndex: 0, repeatMode: repeat, isShuffle: true, favorites: [], history: [], playHistory: [], currentTrack: queue[0], _isNaturalEnding: true },
    el: { nativeAudio: audio }, shuffleBag: { queue: null, played: new Set(), next: [], planned: null, plannedAfter: null },
    localStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) }, isBlocked: (t) => blocked.includes(t.id),
    splitArtists: (a) => String(a || '').toLowerCase().split(' & '), getTrackCanonicalId: (t) => `${t.platform}:${t.id}`, Math: Object.assign(Object.create(Math), { random: random(artists.length * 7 + 3) }),
  };
  ctx.Math.max = Math.max; ctx.Math.min = Math.min; ctx.Math.pow = Math.pow; ctx.Math.round = Math.round;
  vm.createContext(ctx);
  vm.runInContext(['pickShuffleIndex', 'planShuffleNext', 'shufflePlan', 'shuffleStyle', 'shuffleSkips', 'shuffleFacts', 'chooseShuffleTrack', 'noteShuffleSkip', 'queueFinished', 'queueAtEnd'].map(fn).join('\n'), ctx);
  ctx.store = store;
  ctx.next = () => { const was = queue[ctx.state.queueIndex]; ctx.state.queueIndex = ctx.pickShuffleIndex(); ctx.state.playHistory.push(was); ctx.state.currentTrack = queue[ctx.state.queueIndex]; return ctx.state.currentTrack; };
  return ctx;
}

test('every song once, the planned one is the one that plays, no artist twice in a row', () => {
  const artists = [...Array(8).fill('A'), ...Array(5).fill('B'), ...Array(4).fill('C & A'), ...Array(7).fill('D')];
  for (const mode of ['smart', 'fresh', 'favorites']) {
    const p = player(artists, { mode });
    const order = [p.state.queue[0]];
    while (!p.queueFinished()) {
      const planned = p.planShuffleNext();
      const t = p.next();
      assert.equal(t, planned);
      order.push(t);
    }
    assert.equal(new Set(order).size, artists.length);
    const same = order.filter((t, i) => i && S.shares(t.artist.toLowerCase().split(' & '), order[i - 1].artist.toLowerCase().split(' & '))).length;
    assert.equal(same, 0, mode); // even though A sings in half of the songs
  }
});

test('an artist with half of the songs never ends up alone at the end', () => {
  for (let extra = 0; extra < 6; extra++) {
    const p = player([...Array(10).fill('A'), ...Array(10 + extra).fill(0).map((_, i) => 'x' + i)]);
    let last = 'A'; let pairs = 0;
    while (!p.queueFinished()) { const a = p.next().artist; if (a === last) pairs++; last = a; }
    assert.equal(pairs, 0);
  }
});

test('a song picked by hand: a plan with the same artist is dropped', () => {
  const p = player(['A', 'B', 'B', 'C']);
  p.shuffleBag.planned = p.state.queue[1]; p.shuffleBag.plannedAfter = p.state.queue[0];
  assert.equal(p.planShuffleNext(), p.state.queue[1]);
  p.state.queueIndex = 2;
  assert.notEqual(p.planShuffleNext().artist, 'B');
});

test('Play next goes first; blocked songs are skipped and do not keep the queue from ending', () => {
  const p = player(['A', 'B', 'C', 'D'], { blocked: ['s3'] });
  p.shuffleBag.next.push(p.state.queue[2]);
  assert.equal(p.planShuffleNext().id, 's2');
  assert.equal(p.next().id, 's2');
  assert.equal(p.next().id, 's1');
  assert.equal(p.queueFinished(), true);
  p.state.isShuffle = false; p.state.queueIndex = 2;
  assert.equal(p.queueFinished(), true);
});

test('repeat all starts a new round, and one or two songs work', () => {
  const p = player(['A', 'B', 'C'], { repeat: 'all' });
  const seen = []; for (let i = 0; i < 9; i++) seen.push(p.next().id);
  assert.equal(seen.filter((id, i) => i && id === seen[i - 1]).length, 0);
  assert.equal(player(['A']).planShuffleNext(), null);
  assert.equal(player(['A']).pickShuffleIndex(), 0);
  assert.equal(player(['A', 'A']).next().id, 's1');
});

test('Next soon after the start counts as a skip, the end of the song forgives it', () => {
  const p = player(['A', 'B']);
  p.state._isNaturalEnding = false; p.el.nativeAudio.currentTime = 8;
  p.noteShuffleSkip();
  assert.equal(JSON.parse(p.store.get('eclipse_shuffle_skips'))['youtube:s0'][0], 1);
  p.el.nativeAudio.currentTime = 120;
  p.noteShuffleSkip();
  assert.equal(JSON.parse(p.store.get('eclipse_shuffle_skips'))['youtube:s0'][0], 1);
  p.state._isNaturalEnding = true;
  p.noteShuffleSkip();
  assert.equal(p.store.get('eclipse_shuffle_skips'), '{}');
});

test('the styles on the page are the ones shuffle knows', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  const menu = html.slice(html.indexOf('id="shuffle-style-menu"'), html.indexOf('Song radio'));
  assert.deepEqual([...menu.matchAll(/data-value="(\w+)"/g)].map((m) => m[1]), S.STYLES);
});
