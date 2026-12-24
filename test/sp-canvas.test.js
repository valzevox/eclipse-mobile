'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { SpCanvas, encodeCanvasRequest, decodeCanvasResponse, songName, sameSong } = require('../src/server/sp-canvas');

const fld = (no, bytes) => [((no << 3) | 2), bytes.length, ...bytes];
const str = (s) => [...Buffer.from(s)];

test('request is EntityCanvazRequest { entities { entity_uri } }', () => {
  const uri = 'spotify:track:2HRqTpkrJO5ggZyyK6NPWz';
  assert.deepStrictEqual([...encodeCanvasRequest(uri)], fld(1, fld(1, str(uri))));
});

test('response: the video url of each canvas, other hosts dropped', () => {
  const canvas = [...fld(2, str('https://canvaz.scdn.co/upload/a.cnvs.mp4')), 0x20, 1, ...fld(5, str('spotify:track:x'))];
  const evil = fld(2, str('https://evil.example/a.mp4'));
  const out = decodeCanvasResponse(Uint8Array.from([...fld(1, canvas), ...fld(1, evil)]));
  assert.deepStrictEqual(out, [{ url: 'https://canvaz.scdn.co/upload/a.cnvs.mp4', type: 1, uri: 'spotify:track:x' }]);
});

test('YouTube-style titles become the song name; only the same song matches', () => {
  assert.strictEqual(songName('SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MV', 'Sơn Tùng M-TP Official'), 'CHÚNG TA CỦA HIỆN TẠI');
  assert.strictEqual(songName('Đen - Bài Này Chill Phết (Official MV)', 'Đen'), 'Bài Này Chill Phết');
  assert.ok(sameSong({ title: 'Chúng Ta Của Hiện Tại', artist: 'Sơn Tùng M-TP' }, { title: 'Chúng Ta Của Hiện Tại', artists: ['Sơn Tùng M-TP'] }));
  assert.ok(!sameSong({ title: 'Lạc Trôi', artist: 'Sơn Tùng M-TP' }, { title: 'Lạc Trôi', artists: ['Hương Ly'] }), 'a cover by someone else is not it');
  assert.ok(!sameSong({ title: 'Hoa Hải Đường', artist: 'Jack' }, { title: 'Hoa Trong Đá', artists: ['Jack'] }));
});

test('sp_ tracks skip the search; failures are "none, try later" and never throw', async () => {
  const calls = [];
  const sc = new SpCanvas({
    client: { connect: async () => ({ accessToken: 'x', clientToken: 'y', clientVersion: '1' }) },
    fetch: async (u, init) => { calls.push(u); return { ok: true, arrayBuffer: async () => Uint8Array.from(fld(1, [...fld(2, str('https://canvaz.scdn.co/v.mp4')), 0x20, 3])).buffer }; }
  });
  const r = await sc.lookup({ spDc: 'c', id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' });
  assert.strictEqual(r.url, 'https://canvaz.scdn.co/v.mp4');
  assert.strictEqual(calls.length, 1, 'no search for a track that already has its id');
  await sc.lookup({ spDc: 'c', id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' });
  assert.strictEqual(calls.length, 1, 'cached');
  const bad = new SpCanvas({ client: { connect: async () => { throw new Error('offline'); } }, fetch: async () => ({}) });
  assert.deepStrictEqual(await bad.lookup({ spDc: 'c', id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' }), { url: null, failed: true });
  assert.deepStrictEqual(await bad.lookup({ id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' }), { url: null }, 'no Spotify sign-in: nothing asked');
});

// runs the page script with a fake server: answers = { itunes, spotify, youtube } (urls or null)
async function askedFor(answers, { breakItunes = false, itFails = 0, itBusy = false, spFails = 0, spReason } = {}) {
  const vm = require('vm');
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/features/canvas-bg.js'), 'utf8');
  const calls = [];
  const on = {};
  const node = () => ({ style: {}, dataset: {}, attrs: {}, l: {}, classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); }, toggle(c, v) { if (v) this.s.add(c); else this.s.delete(c); } }, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return k === 'src' ? this.src : this.attrs[k]; }, removeAttribute(k) { if (k === 'src') delete this.src; }, addEventListener(k, f) { this.l[k] = f; }, appendChild() {}, insertBefore() {}, play: async () => {}, pause() {}, load() {} });
  const made = [];
  const panel = node();
  const body = node();
  body.classList.add('np-open');
  const track = { id: 'x', title: 'Song', artist: 'Singer', platform: 'youtube', thumbnail: 'https://t/x.jpg' };
  class Hls { static isSupported() { return true; } on() {} loadSource() {} attachMedia() {} destroy() {} }
  Hls.Events = { ERROR: 'e' };
  const toasts = [];
  const window = { eclipseShowToast: (m) => toasts.push(m), Hls, EclipseFetchLoader: require('../src/renderer/mv/fetch-loader.js'), addEventListener: (k, f) => { on[k] = f; }, EclipseCore: { base: () => 'http://s', state: { currentTrack: track } } };
  const reply = (o) => ({ ok: true, json: async () => o });
  const fetch = async (u) => {
    const p = new URL(u).pathname;
    calls.push(p);
    if (p === '/api/canvas' && itFails-- > 0) return reply({ success: true, isVideo: false, canvasUrl: null, failed: true, ...(itBusy ? { busy: true } : {}) });
    if (p === '/api/canvas') return reply({ success: true, isVideo: !!answers.itunes, canvasUrl: answers.itunes || null });
    if (p === '/api/canvas-sp' && spFails-- > 0) return reply({ success: false, url: null });
    if (p === '/api/canvas-sp' && spReason) return reply({ success: true, url: null, reason: spReason });
    if (p === '/api/canvas-sp') return reply({ success: true, url: answers.spotify || null });
    return reply({ success: true, playlistUrl: answers.youtube || null });
  };
  vm.runInNewContext(src, { window, fetch, navigator: {}, localStorage: { getItem: () => null, setItem() {} }, setTimeout: (f, ms) => setTimeout(f, ms === 2000 ? 1 : ms), clearTimeout, performance,
    MutationObserver: class { observe() {} }, document: { body, documentElement: node(), hidden: false, addEventListener() {}, getElementById: (id) => (id === 'right-panel' ? panel : null), createElement: () => { const n = node(); made.push(n); return n; } } });
  const settle = async () => { for (let n = -1; n !== calls.length;) { n = calls.length; await new Promise((r) => setTimeout(r, 60)); } }; // until nothing more is asked
  await settle();
  if (breakItunes) { made.find((n) => n.l.error).l.error(); await settle(); }
  return { calls, from: window.EclipseCanvas.state().videoFrom, ...(toasts.length ? { toasts: toasts.length } : {}) };
}

test('page asks iTunes first, then Spotify, and the YouTube music video last', async () => {
  assert.deepStrictEqual(await askedFor({ itunes: 'https://i/a.m4v', spotify: 'https://s/a.mp4', youtube: '/p' }), { calls: ['/api/canvas'], from: 'itunes' });
  assert.deepStrictEqual(await askedFor({ spotify: 'https://s/a.mp4', youtube: '/p' }), { calls: ['/api/canvas', '/api/canvas-sp'], from: 'spotify' });
  assert.deepStrictEqual(await askedFor({ youtube: '/p' }), { calls: ['/api/canvas', '/api/canvas-sp', '/api/canvas-mv'], from: 'youtube' });
});

test('an iTunes video that cannot play hands over to Spotify, then to YouTube', async () => {
  assert.deepStrictEqual(await askedFor({ itunes: 'https://i/a.m4v', spotify: 'https://s/a.mp4', youtube: '/p' }, { breakItunes: true }), { calls: ['/api/canvas', '/api/canvas-sp'], from: 'spotify' });
  assert.deepStrictEqual(await askedFor({ itunes: 'https://i/a.m4v', youtube: '/p' }, { breakItunes: true }), { calls: ['/api/canvas', '/api/canvas-sp', '/api/canvas-mv'], from: 'youtube' });
});

test('artist is matched by whole names: "Son" is not inside "Jason"', () => {
  assert.ok(!sameSong({ title: 'Stay', artist: 'Sơn Tùng M-TP' }, { title: 'Stay', artists: ['Jason Derulo'] }));
  assert.ok(sameSong({ title: 'Seven', artist: 'Jung Kook, Latto' }, { title: 'Seven (feat. Latto)', artists: ['Jung Kook', 'Latto'] }));
  assert.ok(sameSong({ title: 'Bạc Phận', artist: 'Jack, K-ICM' }, { title: 'Bạc Phận', artists: ['K-ICM', 'Jack - J97'] }));
  assert.ok(sameSong({ title: 'Lạc Trôi', artist: 'Sơn Tùng M-TP Official' }, { title: 'Lạc Trôi', artists: ['Sơn Tùng M-TP'] }));
});

test('a failed search-hash scan is shared by songs asked at once and rests afterwards', async () => {
  let scans = 0;
  const sc = new SpCanvas({ client: { _fetchWebPlayerBootstrap: async () => { scans++; return { bundleUrl: 'x' }; } }, fetch: async () => ({ ok: true, text: async () => '' }) });
  await Promise.allSettled([sc._searchHash(), sc._searchHash(), sc._searchHash()]);
  await sc._searchHash().catch(() => {});
  assert.strictEqual(scans, 1);
});

test('no answer from Spotify is asked again before YouTube gets its turn', async () => {
  const sp = '/api/canvas-sp';
  assert.deepStrictEqual(await askedFor({ spotify: 'https://s/a.mp4', youtube: '/p' }, { spFails: 2 }), { calls: ['/api/canvas', sp, sp, sp], from: 'spotify' });
  assert.deepStrictEqual(await askedFor({ spotify: 'https://s/a.mp4', youtube: '/p' }, { spFails: 9 }), { calls: ['/api/canvas', sp, sp, sp, '/api/canvas-mv'], from: 'youtube' });
});

test('an ended Spotify sign-in is said once, then YouTube', async () => {
  assert.deepStrictEqual(await askedFor({ youtube: '/p' }, { spReason: 'expired' }), { calls: ['/api/canvas', '/api/canvas-sp', '/api/canvas-mv'], from: 'youtube', toasts: 1 });
});

test('one refused token is not an ended sign-in; two are, and Spotify then rests', async () => {
  const id = 'sp_2HRqTpkrJO5ggZyyK6NPWz';
  const no = () => { throw Object.assign(new Error('guest'), { code: 'EXPIRED' }); };
  const make = (refusals) => {
    const log = { connects: 0, jar: 0, live: 0 };
    const sc = new SpCanvas({
      prepare: async () => { log.jar++; }, onLive: async () => { log.live++; },
      client: { connect: async () => { if (log.connects++ < refusals) no(); return { accessToken: 'x', clientToken: 'y' }; } },
      fetch: async () => ({ ok: true, arrayBuffer: async () => Uint8Array.from(fld(1, [...fld(2, str('https://canvaz.scdn.co/v.mp4')), 0x20, 3])).buffer })
    });
    return { sc, log };
  };
  const a = make(1);
  assert.strictEqual((await a.sc.lookup({ spDc: 'c', id })).url, 'https://canvaz.scdn.co/v.mp4');
  assert.deepStrictEqual(a.log, { connects: 2, jar: 2, live: 1 });
  const b = make(99);
  assert.deepStrictEqual(await b.sc.lookup({ spDc: 'c', id }), { url: null, expired: true });
  assert.deepStrictEqual(await b.sc.lookup({ spDc: 'c', id }), { url: null, expired: true });
  assert.strictEqual(b.log.connects, 2, 'resting: not asked for every song');
  await b.sc.lookup({ spDc: 'new', id });
  assert.strictEqual(b.log.connects, 4, 'a new sign-in is asked at once');
});

test('the saved "expired" mark does not keep Spotify out, and goes once the sign-in works', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8').replace(/\r\n/g, '\n');
  const handler = src.slice(src.indexOf('async function handleSpCanvas('), src.indexOf('async function handleSpCanvas(') + 900).split('\n}\n')[0];
  assert.ok(!/spSession\.expired/.test(handler));
  const fn = src.slice(src.indexOf('async function spSignInWorks(')).split('\n}\n')[0] + '\n}';
  const acc = { id: 'a', expired: true };
  let saves = 0;
  const run = new Function('spCanvas', 'spStore', 'let spSession = { id: "a", expired: true };' + fn + '; return spSignInWorks(spSession).then(() => spSession);');
  return run({ rest: 1 }, { get: () => acc, save: () => { saves++; }, active: () => acc }).then((s) => {
    assert.strictEqual(saves, 1);
    assert.ok(!s.expired);
  });
});

test('no answer from iTunes is asked again before Spotify gets its turn, but not while iTunes refuses', async () => {
  const it = '/api/canvas';
  const all = { itunes: 'https://i/a.m4v', spotify: 'https://s/a.mp4', youtube: '/p' };
  assert.deepStrictEqual(await askedFor(all, { itFails: 1 }), { calls: [it, it], from: 'itunes' });
  assert.deepStrictEqual(await askedFor(all, { itFails: 9 }), { calls: [it, it, '/api/canvas-sp'], from: 'spotify' });
  assert.deepStrictEqual(await askedFor(all, { itFails: 9, itBusy: true }), { calls: [it, '/api/canvas-sp'], from: 'spotify' });
});

// a client whose search knows `songs` = [[id letter, title, artists, clip?]] and answers with all of them
function spotifyWith(songs) {
  const uri = (c) => 'spotify:track:' + c.repeat(22);
  const sc = new SpCanvas({
    client: { connect: async () => ({ accessToken: 'x', clientToken: 'y', clientVersion: '1' }) },
    fetch: async (u, init) => {
      if (/pathfinder/.test(u)) return { ok: true, json: async () => ({ data: { searchV2: { tracksV2: { items: songs.map(([c, name, artists]) => ({ item: { data: { uri: uri(c), name, artists: { items: artists.map((n) => ({ profile: { name: n } })) } } } })) } } } }) };
      const asked = Buffer.from(init.body).toString('latin1');
      const got = songs.filter(([c, , , clip]) => clip && asked.includes(uri(c)));
      return { ok: true, arrayBuffer: async () => Uint8Array.from(got.flatMap(([c]) => fld(1, [...fld(2, str(`https://canvaz.scdn.co/${c}.mp4`)), 0x20, 3, ...fld(5, str(uri(c)))]))).buffer };
    }
  });
  sc.searchHash = 'h';
  return async (title, artist) => (await sc.lookup({ spDc: 'c', id: 'x', title, artist })).url;
}

test('the same song gets the same Spotify clip whatever upload it is played from', async () => {
  const find = spotifyWith([['a', 'Hoa Trong Đá', ['Jack - J97'], true], ['b', 'Hoa Hải Đường', ['Jack - J97'], true], ['c', 'Waiting For You', ['MONO', 'Onionn.'], true], ['d', 'Ditto', ['NewJeans'], true]]);
  const url = (c) => `https://canvaz.scdn.co/${c}.mp4`;
  for (const [t, a] of [['Hoa Hải Đường', 'Jack - J97'], ['Jack | Hoa Hải Đường | Official Music Video | J97', 'J97'], ['Hoa Hải Đường - Jack | Lyrics MV #hoahảiđường', 'NTL MUSIC']]) assert.strictEqual(await find(t, a), url('b'), t);
  for (const [t, a] of [['Waiting For You', 'MONO & Onionn.'], ['MONO - Waiting For You (Official Music Video)', 'Mono Official'], ['MONO - Waiting For You (Album 22 - Track No.10)', 'Mono Official']]) assert.strictEqual(await find(t, a), url('c'), t);
  assert.strictEqual(await find("NewJeans (뉴진스) 'Ditto' Official MV (side A)", 'HYBE LABELS'), url('d'));
  assert.strictEqual(await find('Waiting For You', 'Someone Else'), null, 'another singer: not this song');
  assert.strictEqual(await find('Hoa', 'Jack - J97'), null, 'half a name is not the song');
});

test('a song listed twice on Spotify: the release that has the clip is used', async () => {
  const find = spotifyWith([['a', 'Blinding Lights', ['The Weeknd'], false], ['b', 'Blinding Lights', ['The Weeknd'], true]]);
  assert.strictEqual(await find('Blinding Lights', 'The Weeknd'), 'https://canvaz.scdn.co/b.mp4');
});

test('Korean and Chinese names match on Spotify too', () => {
  assert.ok(sameSong({ title: '좋은 날', artist: '아이유' }, { title: '좋은 날', artists: ['아이유'] }));
  assert.ok(sameSong({ title: '告白氣球', artist: '周杰倫' }, { title: '告白气球', artists: ['周杰伦'] }));
  assert.ok(sameSong({ title: '光年之外', artist: 'G.E.M. 鄧紫棋' }, { title: '光年之外', artists: ['G.E.M.'] }));
});

// A real answer is over 127 bytes, so its length takes a byte that is no UTF-8. iPhone's text answer was then empty, which
// read as "no clip", and every background came from YouTube.
test('the clip lookup gets its bytes whole, on iPhone too', async () => {
  const { createFetchBytes } = require('../mobile/fetch-bytes');
  const long = (no, bytes) => [((no << 3) | 2), (bytes.length & 0x7f) | 0x80, bytes.length >> 7, ...bytes];
  const uri = 'spotify:track:2HRqTpkrJO5ggZyyK6NPWz';
  const clip = 'https://canvaz.scdn.co/upload/artist/2HRqTpkrJO5ggZyyK6NPWz/video/' + 'a'.repeat(32) + '.cnvs.mp4';
  const answer = Uint8Array.from(long(1, [...fld(2, str(clip)), 0x20, 1, ...fld(5, str(uri))]));
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(answer), 'not text');
  let sent = null;
  // the iPhone side: text answers that are not UTF-8 have no data, array buffers come as base64
  const iphone = async (o) => { sent = o; return { status: 200, headers: {}, data: o.responseType === 'arraybuffer' ? Buffer.from(answer).toString('base64') : undefined }; };
  const make = (fetchBytes) => new SpCanvas({ client: { connect: async () => ({ accessToken: 'x', clientToken: 'y' }) }, fetch: async () => { throw new Error('not for the clip lookup'); }, fetchBytes });
  assert.strictEqual((await make(createFetchBytes(iphone)).lookup({ spDc: 'c', id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' })).url, clip);
  assert.deepStrictEqual([sent.dataType, ...Buffer.from(sent.data)], ['text', ...encodeCanvasRequest(uri)]);
  await createFetchBytes(iphone)('https://x', { method: 'POST', body: Uint8Array.from([1, 200]) });
  assert.deepStrictEqual([sent.dataType, ...Buffer.from(sent.data, 'base64')], ['file', 1, 200]);
  const refused = make(createFetchBytes(async () => ({ status: 503, data: 'busy' })));
  assert.deepStrictEqual(await refused.lookup({ spDc: 'c', id: 'sp_2HRqTpkrJO5ggZyyK6NPWz' }), { url: null, failed: true });
  assert.match(fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8'), /__eclipseFetchBytes \|\| fetch/);
});
