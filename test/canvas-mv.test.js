// Canvas fallback from the YouTube music video (src/server/canvas-mv.js), offline with fakes, plus the page's
// rule for asking (features/canvas-bg.js askMv) and the wiring in server.js and mobile/extract.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createCanvasMv, leadArtistWords, pickMv, middleSegments, buildPlaylist } = require('../src/server/canvas-mv');
const C = require('../src/renderer/features/canvas-bg');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

// what a YouTube search for "Lạc Trôi Sơn Tùng M-TP official mv" answered (2026-12-18)
const LAC_TROI = [
  { id: 'aaaaaaaaaa1', title: 'Lạc Trôi | Sơn Tùng MTP ‹ Lyric Video ›', channel: 'Sunshine Gr', duration: 231 },
  { id: 'aaaaaaaaaa2', title: 'LẠC TRÔI (TRIPLE D REMIX) | 360 DEGREE MV |  SƠN TÙNG M-TP', channel: 'Sơn Tùng M-TP Official', duration: 260 },
  { id: 'Llw9Q6akRo4', title: 'LẠC TRÔI | OFFICIAL MUSIC VIDEO | SƠN TÙNG M-TP', channel: 'Sơn Tùng M-TP Official', duration: 273 },
  { id: 'aaaaaaaaaa3', title: 'SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg | Official MV', channel: 'Sơn Tùng M-TP Official', duration: 263 },
];

test('picks the official music video, not the lyric video, the remix or another song', () => {
  assert.equal(pickMv(LAC_TROI, 'Lạc Trôi', 'Sơn Tùng M-TP'), 'Llw9Q6akRo4');
  assert.equal(pickMv(LAC_TROI, 'Lạc Trôi (Official MV)', 'Sơn Tùng M-TP - Topic'), 'Llw9Q6akRo4');
  assert.equal(pickMv(LAC_TROI, 'Chạy Ngay Đi', 'Sơn Tùng M-TP'), null);
  assert.equal(pickMv([{ id: 'bbbbbbbbbb1', title: 'Song (Official MV)', channel: 'X', duration: 30 }], 'Song', 'X'), null, 'too short');
});

test('a song that is itself a remix may take the remix video', () => {
  const r = [{ id: 'cccccccccc1', title: 'Song Remix (Official MV)', channel: 'A', duration: 200 }];
  assert.equal(pickMv(r, 'Song (DJ Remix)', 'A'), null, 'brackets are left out of the title: "song" alone does not allow a remix');
  assert.equal(pickMv(r, 'Song Remix', 'A'), 'cccccccccc1');
});

const PLAYLIST = ['#EXTM3U', '#EXT-X-TARGETDURATION:7', ...Array.from({ length: 10 }, (_, i) => [`#EXTINF:${i === 9 ? 3 : 7}.0,`, `https://g/seg${i}.ts`]).flat(), '#EXT-X-ENDLIST'].join('\n');

test('two segments from the one where 40% of the video falls (26.4 s of 66 s: seg3 is 21-28 s)', () => {
  const s = middleSegments(PLAYLIST, 'https://g/index.m3u8');
  assert.deepEqual(s.map((x) => x.url), ['https://g/seg3.ts', 'https://g/seg4.ts']);
  assert.deepEqual(s.map((x) => x.dur), [7, 7]);
  assert.deepEqual(middleSegments('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:7,\na.ts\n#EXTINF:7,\nb.ts', ''), [], 'encrypted');
  assert.deepEqual(middleSegments('#EXTM3U\n#EXTINF:7,\na.ts', ''), [], 'too short');
});

test('the playlist served to the page lists the two googlevideo links and ends', () => {
  const p = buildPlaylist([{ url: 'https://g/seg3.ts', dur: 6.84 }, { url: 'https://g/seg4.ts', dur: 6.76 }]);
  assert.match(p, /#EXT-X-TARGETDURATION:7/);
  assert.match(p, /#EXTINF:6\.840,\nhttps:\/\/g\/seg3\.ts\n#EXTINF:6\.760,\nhttps:\/\/g\/seg4\.ts/);
  assert.match(p, /#EXT-X-ENDLIST/);
});

// real YouTube answers that picked the wrong video before (2026-12-18)
const CHUNG_TA = [
  { id: 'psZ1g9fMfeo', title: 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MUSIC VIDEO', channel: 'Sơn Tùng M-TP Official', duration: 891 },
  { id: 'Z8pMSslQpKM', title: 'CHÚNG TA CỦA HIỆN TẠI | SƠN TÙNG M-TP | AUDIO', channel: 'NTM', duration: 303 },
  { id: 'chPTKVI4WoY', title: 'Chúng ta của hiện tại #M-TP| Lời nhắn “Thương em...”| Gặp nhau là “duyên phận”|', channel: '2004 Official ♪', duration: 139 },
  { id: 'PzA5pYZyOqM', title: 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | MAKING MV', channel: 'Sơn Tùng M-TP Official', duration: 1221 },
];
const LOI_NHO = [
  { id: 'KKc_RMln5UY', title: 'Đen - Lối Nhỏ ft. Phương Anh Đào (M/V)', channel: 'Đen Vâu Official', duration: 297 },
  { id: '38vEcpkTE5Y', title: 'Đen - Lối Nhỏ Ft Phương Anh Đào ( M/V ) - Dimer Media [ COVER ĐEN MỚI NHẤT ]', channel: 'Dimer Team', duration: 240 },
  { id: 'WhiVkOtMFzE', title: 'Đen - Lối Nhỏ ft. Phương Anh Đào MV mới nhất', channel: 'Music Hay', duration: 246 },
];
const ANH_SAO = [
  { id: '9vaLkYElidg', title: 'Ánh Sao Và Bầu Trời - T.R.I x Cá | [Official Audio]', channel: 'T.R.I', duration: 258 },
  { id: 'MOYRrs_Mv20', title: '[XHTDRLX3] Ánh Sao Và Bầu Trời - Noo Phước Thịnh thổi làn gió mới vào bản HIT của T.R.I x Cá', channel: 'FOREST STUDIO', duration: 247 },
  { id: 'qlfzaj34Ras', title: 'ÁNH SAO VÀ BẦU TRỜI - T.R.I x CÁ | [LIVE]', channel: 'T.R.I', duration: 245 },
];

test('the official MV with a short film (891 s) on the artist channel beats a fan upload and the making-of', () => {
  assert.equal(pickMv(CHUNG_TA, 'Chúng Ta Của Hiện Tại', 'Sơn Tùng M-TP'), 'psZ1g9fMfeo');
});

test('"(M/V)" in brackets counts, and the lead artist channel matches ("Đen Vâu Official" for "Đen, Phương Anh Đào")', () => {
  assert.deepEqual(leadArtistWords('Đen, Phương Anh Đào'), ['den']);
  assert.deepEqual(leadArtistWords('Sơn Tùng M-TP - Topic'), ['son', 'tung', 'm', 'tp']);
  assert.equal(pickMv(LOI_NHO, 'Lối Nhỏ', 'Đen, Phương Anh Đào'), 'KKc_RMln5UY');
});

test('a song with only audio, live and TV-show videos gets no clip (the cover drifts)', () => {
  assert.equal(pickMv(ANH_SAO, 'Ánh Sao Và Bầu Trời', 'T.R.I'), null);
});

test('when "official mv" finds nothing, the search is asked again without it', async () => {
  const qs = [];
  const M = createCanvasMv({
    search: async (q) => { qs.push(q); return /official mv$/.test(q) ? [] : [{ id: 'Bhg-Gw953b0', title: 'Jack | Hoa Hải Đường | Official Music Video', channel: 'J97', duration: 253 }]; },
    videoHls: async (id) => ({ url: `https://g/${id}/index.m3u8`, headers: {} }),
    fetchText: async () => PLAYLIST,
  });
  assert.equal((await M.lookup('Hoa Hải Đường', 'Jack')).videoId, 'Bhg-Gw953b0');
  assert.deepEqual(qs, ['Hoa Hải Đường Jack official mv', 'Hoa Hải Đường Jack']);
});

function fakes(over = {}) {
  const calls = { search: 0, hls: 0 };
  return {
    calls,
    opts: {
      search: async () => { calls.search++; return LAC_TROI; },
      videoHls: async (id) => { calls.hls++; return { url: `https://g/${id}/index.m3u8`, headers: {} }; },
      fetchText: async () => PLAYLIST,
      ...over,
    },
  };
}

test('finds the MV once and serves its middle two segments; the clip is kept an hour', async () => {
  let t = 0;
  const f = fakes();
  const M = createCanvasMv({ ...f.opts, now: () => t });
  const r = await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP');
  assert.equal(r.videoId, 'Llw9Q6akRo4');
  const k = decodeURIComponent(r.playlistUrl.split('k=')[1]);
  assert.match(M.playlist(k), /https:\/\/g\/seg3\.ts[\s\S]*https:\/\/g\/seg4\.ts/);
  await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP');
  assert.deepEqual(f.calls, { search: 1, hls: 1 });
  t = 61 * 60 * 1000;
  assert.equal(M.playlist(k), null, 'links expire: an old clip is not served');
  await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP');
  assert.deepEqual(f.calls, { search: 1, hls: 2 }, 'the MV id is remembered, the links are asked again');
});

test('clips are capped (oldest out)', async () => {
  const f = fakes({ search: async (q) => [{ id: 'ddddddddd' + q.length.toString().padStart(2, '0'), title: q.replace(/ official mv$/, '').split(' ')[0] + ' Official MV', channel: '', duration: 200 }] });
  const M = createCanvasMv({ ...f.opts, maxClips: 3 });
  for (const t of ['One', 'Twoo', 'Three', 'Fourrr']) await M.lookup(t, '');
  assert.equal(M.sizes().clips, 3);
});

test('a failed search or download is not remembered; a song with no MV is', async () => {
  let fail = true;
  const f = fakes({ search: async () => (fail ? null : LAC_TROI) });
  const M = createCanvasMv(f.opts);
  assert.equal((await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP')).playlistUrl, null);
  assert.equal(M.sizes().ids, 0);
  fail = false;
  assert.ok((await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP')).playlistUrl);
  const enc = createCanvasMv(fakes({ fetchText: async () => '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:7,\na.ts\n#EXTINF:7,\nb.ts' }).opts);
  assert.equal((await enc.lookup('Lạc Trôi', 'Sơn Tùng M-TP')).playlistUrl, null);
  const g = fakes();
  const none = createCanvasMv(g.opts);
  await none.lookup('Chạy Ngay Đi', 'Sơn Tùng M-TP');
  await none.lookup('Chạy Ngay Đi', 'Sơn Tùng M-TP');
  assert.equal(g.calls.search, 1);
  const thrown = createCanvasMv(fakes({ videoHls: async () => { throw new Error('LOGIN_REQUIRED'); } }).opts);
  assert.deepEqual(await thrown.lookup('Lạc Trôi', 'Sơn Tùng M-TP'), { success: true, playlistUrl: null });
});

test('the page asks only when the clip would play: sheet open, Wi-Fi, enough memory, no iTunes video', () => {
  const ok = { move: true, fits: true, network: true, hls: true, hasVideo: false, mv: 'wanted' };
  assert.equal(C.askMv(ok), true);
  for (const k of ['move', 'fits', 'network', 'hls']) assert.equal(C.askMv({ ...ok, [k]: false }), false, k);
  assert.equal(C.askMv({ ...ok, hasVideo: true }), false);
  assert.equal(C.askMv({ ...ok, mv: 'asking' }), false);
  assert.equal(C.askMv({ ...ok, mv: 'no' }), false);
});

test('wired in: server routes, the phone YouTube client, hls.js with small buffers', () => {
  const server = read('src', 'server', 'server.js');
  for (const r of ['/api/canvas-mv', '/api/canvas-mv/playlist']) assert.ok(server.includes(`pathname === '${r}'`), r);
  assert.ok(!server.includes("'/api/canvas-mv/seg'"), 'no binary from the in-app server: its responses are text on phones');
  assert.match(server, /youtubeVideoHls\(id\)/);
  assert.match(read('mobile', 'extract.js'), /module\.exports = \{ youtubeVideoHls,/);
  const page = read('src', 'renderer', 'features', 'canvas-bg.js');
  assert.match(page, /enableWorker: false/);
  assert.match(page, /maxBufferSize: 4 \* 1000 \* 1000/);
  assert.match(page, /hls\.destroy\(\)/);
  assert.match(page, /loader: makeFetchLoader\(\)/, 'hls.js XHR gets status 0 under CapacitorHttp: fetch is used');
});
