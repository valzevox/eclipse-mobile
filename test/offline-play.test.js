'use strict';
// Music goes on without a connection (modules/offline-play.js): songs of the queue that are on the phone first, then
// other saved songs; while there is a connection the next songs are fetched ahead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const song = (id, extra = {}) => ({ id, title: `T-${id}`, artist: `A-${id}`, platform: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, ...extra });

function load({ queue, index = 0, phone = [], saved = [], shuffle = false, conn = { type: 'wifi' }, reach = true, memory = {} } = {}) {
  const played = [];
  const asked = [];
  const toasts = [];
  const cached = new Set(phone);
  const net = { reach };
  const same = (a, b) => !!a && !!b && a.id === b.id;
  const ctx = {
    console, Promise, Set, Map, Date, JSON, Math, String, Array, Object, Number, encodeURIComponent, clearTimeout, Error,
    setTimeout: (f, ms) => setTimeout(f, ms >= 4000 ? 40 : 0),
    state: { queue, queueIndex: index, currentTrack: queue[index], isShuffle: shuffle, isPlaying: true, loadToken: 1, playHistory: [], serverPort: 1, localTracks: [song('loc', { platform: 'local' })].slice(1), platform: 'youtube' },
    localStorage: { getItem: (k) => (k === 'eclipse_audio_match' ? JSON.stringify(memory) : null) },
    navigator: { onLine: true, connection: conn },
    document: { body: { classList: { contains: () => false } } },
    window: { addEventListener() {}, EclipseShuffle: { pick: () => 0 } },
    el: {}, isPhoneApp: true, advancing: false, skipOnFailToken: -1,
    shuffleBag: { queue: null, played: new Set(), next: [] },
    queueAtEnd: () => ctx.state.queueIndex >= ctx.state.queue.length - 1,
    planShuffleNext: () => null, isBlocked: (t) => !!t.blocked, isSameTrack: same, getTrackCanonicalId: (t) => t.id,
    splitArtists: (a) => [a], shuffleFacts: (x) => x, shuffleStyle: () => 'smart',
    hubSongPool: () => [], hubCached: async () => saved, hubDownloaded: async () => [],
    queueEntryFor: (t) => (queue.includes(t) ? { ...t } : t), recordPlayedIndex() {}, updateQueueBadge() {}, updatePlayPauseButton() {},
    setTrackLoading(on) { ctx.state.trackLoading = on; }, eclipseShowToast: (m) => toasts.push(m), Tm: (s) => s,
    playTrack(t) { played.push(t.id); ctx.state.currentTrack = t; ctx.state.loadToken++; assert.equal(ctx.advancing, true); },
    canPrecacheTrack: (t) => t.platform !== 'local', resolveChartTrack: async () => true, precacheTarget: async (t) => t,
    precacheNetworkAllows: (c) => !c || c.type === 'wifi', precacheQuery: (t) => `id=${t.id}&quality=128`,
    fetch: async (url, o) => {
      if (/generate_204/.test(url)) { if (!net.reach) throw new Error('no route'); return { status: 204 }; }
      if (/downloaded-status/.test(url)) return { json: async () => ({ success: true, downloaded: JSON.parse(o.body).tracks.map((t) => cached.has(t.id)) }) };
      if (/check-cache/.test(url)) return { json: async () => ({ cached: cached.has(new URL(url).searchParams.get('id')) }) };
      if (/api\/prefetch/.test(url)) { asked.push(url.split('?')[1]); cached.add(new URL(url).searchParams.get('id')); return {}; }
      return { json: async () => [] };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(read('src/renderer/modules/offline-play.js'), ctx);
  return { ctx, played, asked, toasts, net, run: (s) => vm.runInContext(s, ctx) };
}
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));

test('with a connection Next is left alone', () => {
  const { ctx } = load({ queue: [song('a'), song('b')] });
  assert.equal(ctx.playNextOffline(), false);
});

test('connection lost: songs of the queue on the phone, then saved ones; the passed-over songs stay ahead', async () => {
  const { ctx, played, toasts } = load({ queue: [song('a'), song('b'), song('c'), song('d')], phone: ['a', 'c', 'x', 'y'], saved: [song('x'), song('y')] });
  ctx.setOffline(true);
  await settle();
  assert.equal(ctx.playNextOffline(), true);
  assert.deepEqual(played, ['c'], 'planned ahead: starts at once');
  assert.deepEqual(ctx.state.queue.map((t) => t.id), ['a', 'c', 'b', 'd']);
  assert.equal(toasts.length, 0);
  for (let i = 0; i < 2; i++) { ctx.playNextOffline(); await settle(); }
  assert.deepEqual(played, ['c', 'x', 'y']);
  assert.deepEqual(ctx.state.queue.map((t) => t.id), ['a', 'c', 'x', 'y', 'b', 'd']);
  assert.equal(ctx.state.queueIndex, 3);
  assert.equal(toasts.length, 1, 'said once');
});

test('the recording that is on the phone is the one played', async () => {
  const b = song('b');
  const c = song('c');
  const { ctx } = load({ queue: [song('a'), b, c], phone: ['official', 'c'], memory: { b: { id: 'official', url: 'u', duration: 9, at: 1 }, c: { id: 'gone', at: 1 } } });
  const there = await ctx.songsOnPhone([b, c]);
  there.forEach(ctx.usePhoneFile);
  assert.equal(b._audio.id, 'official');
  assert.equal(c._audio, null);
  assert.ok(c._audioMissAt > 0, 'not looked up without a connection');
});

test('nothing saved: says so and stops', async () => {
  const { ctx, played, toasts } = load({ queue: [song('a'), song('b')] });
  ctx.setOffline(true);
  await settle();
  ctx.playNextOffline();
  await settle();
  assert.deepEqual(played, []);
  assert.equal(ctx.state.trackLoading, false);
  assert.equal(toasts.length, 1);
});

test('shuffle: a song not heard yet, the queue keeps its order', async () => {
  const q = [song('a'), song('b'), song('c')];
  const { ctx, played } = load({ queue: q, shuffle: true, phone: ['a', 'b', 'c'] });
  ctx.setOffline(true);
  await settle();
  ctx.playNextOffline();
  await settle();
  ctx.playNextOffline();
  await settle();
  assert.deepEqual(played, ['b', 'c']);
  assert.deepEqual(ctx.state.queue.map((t) => t.id), ['a', 'b', 'c']);
});

test('Wi-Fi without internet counts as no connection, and it is noticed when it comes back', async () => {
  const { ctx, net, run } = load({ queue: [song('a')], reach: false });
  assert.equal(await ctx.probeConnection(), false);
  assert.equal(run('offlineNow()'), true);
  net.reach = true;
  assert.equal(await ctx.probeConnection(), true);
  assert.equal(run('offlineNow()'), false);
});

test('five songs ahead on Wi-Fi, two on mobile data; only the very next one at full quality', async () => {
  const q = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((x) => song(x));
  const wifi = load({ queue: q });
  await wifi.ctx.fetchAhead();
  assert.deepEqual(wifi.asked, ['id=b', 'id=c&quality=128', 'id=d&quality=128', 'id=e&quality=128', 'id=f&quality=128']);
  const mobile = load({ queue: q, conn: { type: 'cellular' } });
  await mobile.ctx.fetchAhead();
  assert.equal(mobile.asked.length, 2);
  const long = load({ queue: [song('a'), song('b', { duration: 7200 }), song('c', { duration: 7200 }), song('d', { duration: 200 })] });
  await long.ctx.fetchAhead();
  assert.deepEqual(long.asked, ['id=b', 'id=d&quality=128'], 'an hour-long mix is no reserve');
  // it is here already as a reserve copy: the better one is asked for on Wi-Fi only
  const again = load({ queue: q.slice(0, 2), phone: ['b'] });
  await again.ctx.fetchAhead();
  assert.deepEqual(again.asked, ['id=b&better=1']);
});

test('wired: Next, failures and the player events ask this module', () => {
  const player = read('src/renderer/modules/player.js');
  assert.match(player, /if \(playNextOffline\(\)\) return;/);
  assert.match(player, /if \(offlineNow\(\) && failStreak < 5\)/);
  assert.match(read('src/renderer/app.js'), /\n {4}wireOffline\(\);/);
});

// queueFinished() and mixNextTrack() as they are in the app
function withApp(l) {
  const pick = (f, name) => new RegExp('^function ' + name + '\\(.*?^}', 'ms').exec(read(f))[0];
  l.run(pick('src/renderer/modules/player.js', 'queueFinished') + pick('src/renderer/modules/automix-ui.js', 'mixNextTrack'));
  return l;
}

test('the last song of the queue without a connection: saved songs follow instead of silence, repeat off', async () => {
  const { ctx, played } = withApp(load({ queue: [song('a'), song('b')], index: 1, phone: ['a', 'b', 'x'], saved: [song('x')] }));
  ctx.state.repeatMode = 'off';
  assert.equal(ctx.queueFinished(), true, 'with a connection the queue ends as before');
  ctx.setOffline(true);
  await settle();
  assert.equal(ctx.queueFinished(), false);
  ctx.playNextOffline();
  assert.deepEqual(played, ['x'], 'not the queue once more');
  ctx.setOffline(false);
  assert.equal(ctx.queueFinished(), true, 'connection back: the queue ends again');
});

test('nothing saved: the queue ends without a connection too', async () => {
  const { ctx } = withApp(load({ queue: [song('a')], phone: ['a'] }));
  ctx.state.repeatMode = 'off';
  ctx.setOffline(true);
  await settle();
  assert.equal(ctx.queueFinished(), true);
});

test('AutoMix prepares for the song that will really play', async () => {
  const { ctx, played } = withApp(load({ queue: [song('a'), song('b'), song('c')], phone: ['c', 'x'], saved: [song('x')] }));
  assert.equal(ctx.mixNextTrack().id, 'b');
  ctx.setOffline(true);
  assert.equal(ctx.mixNextTrack(), null, 'not known yet');
  await settle();
  for (const id of ['c', 'x']) {
    const next = ctx.mixNextTrack();
    assert.equal(next.id, id);
    ctx.playNextOffline();
    assert.equal(ctx.state.currentTrack, next, 'the very object AutoMix measured');
    await ctx.planOffline();
  }
  assert.deepEqual(played, ['c', 'x']);
});
