// "All" in the search bar: every source's results become one song list.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { mergeSearchResults, versionsOf } = require('../src/server/search-merge');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
const t = (title, artist, duration, platform = 'youtube') => ({ id: `id${++n}`, title, artist, duration, platform, url: `https://x/${n}` });
const titles = (list) => list.map((x) => x.title);

test('the same song from several sources is one row, first, and keeps the song entry', () => {
  const cases = [
    ['lạc trôi', t('Lạc Trôi', 'Sơn Tùng M-TP', 233), t('LẠC TRÔI | OFFICIAL MUSIC VIDEO | SƠN TÙNG M-TP', 'Sơn Tùng M-TP Official', 273), t('Lạc Trôi - Sơn Tùng M-TP', 'nhac hay', 233, 'soundcloud')],
    ['blinding lights', t('Blinding Lights', 'The Weeknd', 202), t('The Weeknd - Blinding Lights (Official Audio)', 'The Weeknd', 204), t('Blinding Lights', 'The Weeknd', 201, 'soundcloud')],
    ['아이유 좋은 날', t('Good day (좋은 날)', 'IU', 236), t('아이유(IU) - 좋은 날 [가사/Lyrics]', '웅키', 236), t('IU - 좋은 날', 'kpop', 236, 'soundcloud')],
    ['yoasobi idol', t('アイドル', 'YOASOBI', 214), t('YOASOBI「アイドル」 Official Music Video', 'YOASOBI and Echoes', 226), t('YOASOBI - アイドル', 'anime', 214, 'soundcloud')],
  ];
  for (const [query, song, video, sc] of cases) {
    const list = mergeSearchResults(query, { ytmusic: [song], youtube: [video], soundcloud: [sc] });
    assert.strictEqual(list.length, 1, `${query}: ${titles(list)}`);
    assert.strictEqual(list[0].id, song.id);
    assert.deepStrictEqual(list[0].sources, ['ytmusic', 'youtube', 'soundcloud']);
  }
});

test('simplified and traditional Chinese are the same song', () => {
  const list = mergeSearchResults('童话 光良', {
    ytmusic: [t('童話', '光良', 245), t('童话', '沉一郡', 265)],
    youtube: [t('童话 光良 (歌词版)', 'GM Lyric', 245), t('[Karaoke] 童話 - 光良（伴奏版）', 'Karaoke', 244)],
  });
  assert.deepStrictEqual([list[0].title, list[0].artist, list[0].sources.length], ['童話', '光良', 2]);
  // typed in pinyin: the lyric video has the typed words, the song itself only has characters
  const pinyin = mergeSearchResults('yue liang dai biao wo de xin', {
    ytmusic: [t('月亮代表我的心', '鄧麗君', 209)],
    youtube: [t('Yue liang dai biao wo de xin 月亮代表我的心 -  Teresa Teng 邓丽君 (Lyric + Pinyin)', 'Pandarin', 206)],
  });
  assert.deepStrictEqual([pinyin.length, pinyin[0].artist], [1, '鄧麗君']);
});

test('other recordings and other artists stay apart', () => {
  const list = mergeSearchResults('blinding lights', {
    ytmusic: [t('Blinding Lights', 'The Weeknd', 202), t('Blinding Lights', 'Sloane', 190)],
    youtube: [t('The Weeknd - Blinding Lights (Karaoke Version)', 'Sing King', 205), t('The Weeknd - Blinding Lights (Remix)', 'The Weeknd', 210), t('The Weeknd - Save Your Tears', 'The Weeknd', 215)],
  });
  assert.strictEqual(list.length, 5);
  assert.deepStrictEqual([list[0].artist, list[0].title], ['The Weeknd', 'Blinding Lights']);
});

test('covers and karaoke come after the song, unless they were asked for', () => {
  const results = () => ({ youtube: [t('Bạc Phận Karaoke Beat Gốc', 'Karaoke VN', 257), t('Bạc Phận', 'ICM', 257)] });
  assert.strictEqual(mergeSearchResults('bạc phận', results())[0].title, 'Bạc Phận');
  assert.strictEqual(mergeSearchResults('bạc phận karaoke', results())[0].title, 'Bạc Phận Karaoke Beat Gốc');
  assert.deepStrictEqual(versionsOf('夜に駆ける 歌ってみた'), ['cover']);
});

test('live streams, clips and hour-long mixes are left out unless a mix was asked for', () => {
  const results = { ytmusic: [], youtube: [t('Lofi radio', 'x', 0), t('Teaser', 'x', 20), t('Nhạc trẻ playlist', 'x', 7200), t('Nhạc trẻ', 'x', 200)] };
  assert.deepStrictEqual(titles(mergeSearchResults('nhạc trẻ', results)), ['Nhạc trẻ']);
  assert.ok(titles(mergeSearchResults('nhạc trẻ playlist', results)).includes('Nhạc trẻ playlist'));
  assert.deepStrictEqual(mergeSearchResults('x', {}), []);
});

// ---- asking the sources ----
const server = read('src/server/server.js');
function load(sources) {
  const body = server.slice(server.indexOf('const SEARCH_SOURCES ='), server.indexOf("async function handleSearch(req, res, query, platform = 'youtube'"));
  const ctx = {
    Date, Promise, setTimeout: (f, ms) => setTimeout(f, ms === 2500 ? 40 : ms), clearTimeout, searchCache: new Map(), mergeSearchResults, asked: [], prefetched: [], logger: { log() {} }, safeJsonParse: (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } },
    prefetchTrack: async (u) => { ctx.prefetched.push(u); },
    cacheSearchResult: (k, v, ttl) => { ctx.searchCache.set(k, v); ctx.ttl = ttl; },
    handleSearch: async (req, res, q, platform, limit, prefetch) => {
      ctx.asked.push(platform);
      assert.strictEqual(prefetch, false);
      const out = await sources[platform]();
      res.writeHead(out ? 200 : 500, {});
      res.end(JSON.stringify(out ? { success: true, tracks: out } : { success: false, error: 'Failed to fetch' }));
    },
  };
  vm.createContext(ctx);
  vm.runInContext(body, ctx);
  ctx.search = async (q, wait) => { let status; let out; await ctx.handleSearchAll({ writeHead(s) { status = s; }, end(b) { out = JSON.parse(b); } }, q, 40, wait); return { status, ...out }; };
  return ctx;
}

test('a dead source is skipped and left alone for a while; a slow one is not waited for', async () => {
  const ctx = load({ ytmusic: async () => [t('Lemon', 'Kenshi Yonezu', 257)], youtube: () => new Promise(() => {}), soundcloud: async () => null });
  const r = await ctx.search('lemon');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.sources, ['ytmusic']);
  assert.strictEqual(ctx.ttl, 30000); // YouTube was still working
  await ctx.search('lemon 2');
  assert.deepStrictEqual(ctx.asked, ['ytmusic', 'youtube', 'soundcloud', 'ytmusic', 'youtube']);
  await ctx.search('lemon');
  assert.strictEqual(ctx.asked.length, 5); // remembered
});

test('the slow source is added when the page asks to wait for it', async () => {
  const ctx = load({ ytmusic: async () => [t('Lemon', 'Kenshi Yonezu', 257)], youtube: () => new Promise((r) => setTimeout(() => r([t('Flamingo', 'Kenshi Yonezu', 200)]), 90)), soundcloud: async () => [] });
  const first = await ctx.search('lemon');
  assert.deepStrictEqual([first.pending, first.tracks.length], [true, 1]);
  const full = await ctx.search('lemon', true);
  assert.deepStrictEqual([full.pending, full.tracks.length], [undefined, 2]);
  assert.strictEqual((await ctx.search('lemon')).tracks.length, 2);
});

test('when nothing answers it says so, and the next search asks every source again', async () => {
  const ctx = load({ ytmusic: async () => null, youtube: async () => null, soundcloud: async () => null });
  assert.strictEqual((await ctx.search('a')).status, 502);
  assert.strictEqual((await ctx.search('a')).success, false);
  assert.strictEqual(ctx.asked.length, 6);
});

test('typed words nobody is called are not shown as an artist', async () => {
  const src = read('src/renderer/modules/artist.js');
  const at = src.indexOf('async function fetchArtistCardForSearch(');
  const show = async (artist, tracks) => {
    const box = { innerHTML: '', querySelector: () => null };
    const ctx = { state: { searchToken: 1 }, document: { getElementById: () => box }, encodeURIComponent, console, normalizeImportText: (s) => String(s || '').toLowerCase(), escapeHtml: (s) => s, fetch: async () => ({ json: async () => ({ success: true, artist }) }) };
    vm.createContext(ctx);
    vm.runInContext(src.slice(at, src.indexOf('\n}\n', at) + 2), ctx);
    await ctx.fetchArtistCardForSearch(artist.name, 1, tracks);
    return box.innerHTML !== '';
  };
  const video = 'https://i.ytimg.com/vi/2HyhHqWEDCE/hq720.jpg';
  assert.strictEqual(await show({ name: 'sơn tùng chạy ngay đi', avatar: video, fans: 0 }, [{ artist: 'Sơn Tùng M-TP' }]), false);
  assert.strictEqual(await show({ name: '月亮代表我的心', avatar: 'https://cdn/x.jpg', fans: 0 }, [{ artist: '鄧麗君' }]), false);
  assert.strictEqual(await show({ name: 'yoasobi', avatar: 'https://cdn/x.jpg', fans: 9 }, []), true);
  assert.strictEqual(await show({ name: 'small band', avatar: video, fans: 0 }, [{ artist: 'Small Band' }]), true);
});

test('"All" is the default and never becomes a track platform', () => {
  const player = read('src/renderer/modules/player.js');
  const fn = player.slice(player.indexOf('function setPlatform('), player.indexOf('\n}\n', player.indexOf('function setPlatform(')) + 2);
  const ctx = { state: {}, el: {}, saved: {}, localStorage: { setItem: (k, v) => { ctx.saved[k] = v; } }, document: { getElementById: () => null }, T: (s) => s };
  vm.createContext(ctx);
  vm.runInContext(fn, ctx);
  ctx.setPlatform('all', false);
  assert.deepStrictEqual([ctx.state.platform, ctx.state.searchAll, ctx.saved.eclipse_platform], ['youtube', true, 'all']);
  ctx.setPlatform('soundcloud', false);
  assert.deepStrictEqual([ctx.state.platform, ctx.state.searchAll], ['soundcloud', false]);
  assert.match(read('src/renderer/index.html'), /class="platform-btn active" data-platform="all"/);
});

test('two singers with the same song name: the typed singer goes first, whatever source has the other one', () => {
  const list = mergeSearchResults('Bống Bống Bang Bang 365', {
    ytmusic: [t('Bống Bống Bang Bang', 'Bào Ngư', 235), t('Bang Bang', 'Vishal', 320)],
    youtube: [t('365DABAND - BỐNG BỐNG BANG BANG | OFFICIAL MV', 'Ngo Thanh Van Official', 273), t('Bống Bống Bang Bang - Bé Bào Ngư', 'Bào Ngư', 234)],
    soundcloud: [],
  });
  assert.match(list[0].title, /365DABAND/);
  // no singer typed: the song entry stays first
  const plain = mergeSearchResults('Bống Bống Bang Bang', { ytmusic: [t('Bống Bống Bang Bang', 'Bào Ngư', 235)], youtube: [t('365DABAND - BỐNG BỐNG BANG BANG | OFFICIAL MV', 'Ngo Thanh Van Official', 273)], soundcloud: [] });
  assert.equal(plain[0].artist, 'Bào Ngư');
});
