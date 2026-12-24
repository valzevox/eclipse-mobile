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
  assert.deepEqual(await M.lookup('Lạc Trôi', 'Sơn Tùng M-TP'), { success: false, playlistUrl: null });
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
  // no answer this time (YouTube refused): success:false, so the page asks again later
  assert.deepEqual(await thrown.lookup('Lạc Trôi', 'Sơn Tùng M-TP'), { success: false, playlistUrl: null });
  // a real "no music video" answer stays success:true
  assert.deepEqual(await none.lookup('Chạy Ngay Đi', 'Sơn Tùng M-TP'), { success: true, playlistUrl: null });
});

test('the page asks only when the clip would play: sheet open, Wi-Fi, enough memory, no iTunes video', () => {
  const ok = { move: true, fits: true, network: true, hls: true, hasVideo: false, mv: 'wanted' };
  assert.equal(C.askMv(ok), true);
  for (const k of ['move', 'fits', 'network', 'hls']) assert.equal(C.askMv({ ...ok, [k]: false }), false, k);
  assert.equal(C.askMv({ ...ok, hasVideo: true }), false);
  assert.equal(C.askMv({ ...ok, mv: 'asking' }), false);
  assert.equal(C.askMv({ ...ok, mv: 'no' }), false);
});

test('wired in: server routes, the phone YouTube client, hls.js that keeps the looping clip', () => {
  const server = read('src', 'server', 'server.js');
  for (const r of ['/api/canvas-mv', '/api/canvas-mv/playlist']) assert.ok(server.includes(`pathname === '${r}'`), r);
  assert.ok(!server.includes("'/api/canvas-mv/seg'"), 'no binary from the in-app server: its responses are text on phones');
  assert.match(server, /youtubeVideoHls\(id, height\)/);
  assert.match(read('mobile', 'extract.js'), /module\.exports = \{ youtubeVideoHls,/);
  const page = read('src', 'renderer', 'features', 'canvas-bg.js');
  assert.match(page, /enableWorker: false/);
  assert.match(page, /maxBufferSize: 24 \* 1000 \* 1000, backBufferLength: 30/); // 0 = each round of the loop downloaded again
  assert.match(page, /'cellular'\) \? 480 : 1080/);
  assert.match(page, /hls\.destroy\(\)/);
  assert.match(page, /loader: root\.EclipseFetchLoader\.makeFetchLoader\(\)/, 'hls.js XHR gets status 0 under CapacitorHttp: fetch is used');
});

// real YouTube search, 2026-12-18 (title as the app had it from a YouTube upload)
const HAI_MUOI_HAI = [
  { id: 'rThHfQhaLUs', title: "hai mươi hai - hứa kim tuyền x amee (from album 'Colours') (lyrics video)", channel: 'Hứa Kim Tuyền', duration: 245 },
  { id: 'n2iFnPaAsnU', title: "hai mươi hai (22) - amee x hứa kim tuyền (from album 'Colours')", channel: 'Hứa Kim Tuyền', duration: 426 },
  { id: 'br7NVnnOKqw', title: 'Hai Mươi Hai (22) - AMEE ft. Hứa Kim Tuyền x Quanvrox 「Lo - Fi Ver.」/ Official Lyric Video', channel: 'Quanvrox Music', duration: 271 },
  { id: 'vgwTnGhLD8c', title: 'hai mươi hai ( 22 ) - Amee I Lyrics', channel: "Dale's music", duration: 235 },
  { id: 'byXweSvPOIg', title: 'từ 1 sẽ thành 2 - KAI ĐINH x AMEE | OFFICIAL MV', channel: 'Kai Dinh Official', duration: 255 },
];

test('"song - artist x artist" titles match the music video that lists the artists the other way round', () => {
  const M = require('../src/server/canvas-mv');
  assert.equal(M.songPart("hai mươi hai - hứa kim tuyền x amee (from album 'Colours') (lyrics video)", M.leadArtistWords('Hứa Kim Tuyền')), 'hai muoi hai');
  assert.equal(M.songPart('Sơn Tùng M-TP - Lạc Trôi', M.leadArtistWords('Sơn Tùng M-TP')), 'lac troi');
  // no artist on either side: the whole title is kept
  assert.deepEqual(M.songParts('Như Một Người Rưng - Chủ Tịch Mai x Giám Đốc Hà | Official M/V', 'OSAD Official and Hà An Huy Official', M.leadArtistWords('OSAD Official and Hà An Huy Official')), ['nhu mot nguoi rung chu tich mai x giam doc ha']);
  assert.equal(M.pickMv(HAI_MUOI_HAI, "hai mươi hai - hứa kim tuyền x amee (from album 'Colours') (lyrics video)", 'Hứa Kim Tuyền'), 'n2iFnPaAsnU');
});

test('Như Một Người Rưng: the official M/V for every way the app names it', () => {
  const M = require('../src/server/canvas-mv');
  const R = [
    { id: 'hGu7BVQy5G0', title: 'Như Một Người Rưng - Chủ Tịch Mai x Giám Đốc Hà | Official M/V', channel: 'OSAD Official and Hà An Huy Official', duration: 180 },
    { id: 'Azxg4VMJzPs', title: 'Như Một Người Rưng - OSAD, Hà An Huy (Color Coded Lyrics)', channel: 'DEUN', duration: 174 },
    { id: 'RyNsBuqeUVQ', title: 'Như Một Người Rưng - Chủ Tịch Mai x Giám Đốc Hà (Duzme Remix) / Audio Lyrics', channel: 'Duzme Music', duration: 284 },
  ];
  for (const [t, a] of [['Như Một Người Rưng - Chủ Tịch Mai x Giám Đốc Hà | Official M/V', 'OSAD Official and Hà An Huy Official'], ['Như Một Người Rưng', 'OSAD & Hà An Huy'], ['Như Một Người Rưng', 'OSAD, Hà An Huy'], ['Như Một Người Rưng (Chủ Tịch Mai x Giám Đốc Hà)', 'OSAD & Hà An Huy']]) {
    assert.equal(M.pickMv(R, t, a), 'hGu7BVQy5G0', `${t} / ${a}`);
  }
});

test('the page recovers: a failed video falls back to the music video, a lookup with no answer is asked again', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/renderer/features/canvas-bg.js'), 'utf8');
  assert.match(src, /addEventListener\('error', \(\) => \{ if \(video\.getAttribute\('src'\) \|\| hls\) videoFailed\(\); \}\)/);
  assert.match(src, /if \(info && info\.fatal\) videoFailed\(\)/);
  assert.match(src, /mv = kind === 'file' \|\| kind === 'hls' \? 'wanted' : mv/);
  assert.match(src, /else if \(!j \|\| j\.success === false\) retryLater\(/);
  assert.match(src, /const MAX_FAILS = 2;/);
  assert.match(src, /fails = 0;\s*\n\s*clearTimeout\(retryTimer\);/);
});

test('"ARTIST | SONG | OFFICIAL MV" titles: the song part is matched, not the artist (they all got SUPERCAR)', () => {
  const M = require('../src/server/canvas-mv');
  const L = require('../src/server/canvas-lookup');
  const SUPERCAR = { id: 'KIvToUOc2Tc', title: 'SON TUNG M-TP | SUPERCAR | OFFICIAL MUSIC VIDEO', channel: 'Sơn Tùng M-TP Official', duration: 260 };
  const songs = [
    ['SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MUSIC VIDEO', 'psBzjDFlu8I', 'chung ta cua hien tai'],
    ['SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg | Official MV', 'knW7-x7Y7RE', 'hay trao cho anh'],
    ['SƠN TÙNG M-TP | CÓ CHẮC YÊU LÀ ĐÂY | OFFICIAL MUSIC VIDEO', '5ZU7OWWNkD8', 'co chac yeu la day'],
    ['SƠN TÙNG M-TP | MUỘN RỒI MÀ SAO CÒN | OFFICIAL MUSIC VIDEO', 'xypzmu5mMPY', 'muon roi ma sao con'],
  ];
  for (const [title, id, song] of songs) {
    assert.deepEqual(L.titleSegments(title, 'Sơn Tùng M-TP Official').map(L.normalizeText), [song], title);
    const own = { id, title, channel: 'Sơn Tùng M-TP Official', duration: 300 };
    assert.equal(M.pickMv([SUPERCAR, own], title, 'Sơn Tùng M-TP Official'), id, title);
    assert.equal(M.pickMv([SUPERCAR], title, 'Sơn Tùng M-TP Official'), null, 'never another song');
  }
  // the song first, then the artist(s)
  assert.deepEqual(L.titleSegments('LẠC TRÔI | OFFICIAL MUSIC VIDEO | SƠN TÙNG M-TP', 'Sơn Tùng M-TP Official'), ['LẠC TRÔI']);
  assert.deepEqual(L.titleSegments('BẠC PHẬN | ICM x JACK | OFFICIAL MV', 'ICM Entertainment'), ['BẠC PHẬN']);
  // an artist not named like the channel stays a required part: "Hoa Trong Đá" is not "Hoa Hải Đường"
  const HOA = { id: 'Bhg-Gw953b0', title: 'Jack | Hoa Hải Đường | Official Music Video', channel: 'J97', duration: 280 };
  const OTHER = { id: 'FNbT75NoaAI', title: 'JACK - J97 | HOA TRONG ĐÁ | Official Music Video - Album TAM', channel: 'J97', duration: 280 };
  assert.equal(M.pickMv([OTHER, HOA], 'Jack | Hoa Hải Đường | Official Music Video', 'J97'), 'Bhg-Gw953b0');
  assert.equal(M.pickMv([OTHER], 'Jack | Hoa Hải Đường | Official Music Video', 'J97'), null);
  // and the iTunes search no longer asks for "SƠN TÙNG M-TP Sơn Tùng M-TP"
  assert.equal(L.searchTitle('SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official'), 'CHÚNG TA CỦA HIỆN TẠI');
});

test('Vietnamese behind-the-scenes, parody and lyric uploads are not the MV (Hoa Hải Đường got "Hậu trường MV")', () => {
  const M = require('../src/server/canvas-mv');
  // real YouTube search, 2026-12-18
  const R = [
    { id: 'm6GRedjXJLI', title: 'Hậu trường MV Hoa Hải Đường | Jack - J97', channel: 'J97', duration: 494 },
    { id: 'Goiciv4lwSE', title: 'Jack | Hoa Hải Đường | MV CHẾ', channel: 'MT fusion', duration: 161 },
    { id: 'EwAyY8FTXUU', title: 'Jack | Hoa Hải Đường | Official Teaser', channel: 'J97', duration: 32 },
    { id: 'Bhg-Gw953b0', title: 'Jack | Hoa Hải Đường | Official Music Video', channel: 'J97', duration: 253 },
  ];
  assert.equal(M.pickMv(R, 'Jack | Hoa Hải Đường | Official Music Video', 'J97'), 'Bhg-Gw953b0');
  assert.equal(M.pickMv(R.slice(0, 3), 'Jack | Hoa Hải Đường | Official Music Video', 'J97'), null);
});

test('award shows, "- Topic" audio tracks and release variants (YT Music titles, 2026-12-18)', () => {
  const M = require('../src/server/canvas-mv');
  const L = require('../src/server/canvas-lookup');
  const SHY = [
    { id: 'zGCAGWdXHPM', title: 'NewJeans (뉴진스) 2023 Billboard Music Awards (Super Shy+OMG)', channel: 'NewJeans', duration: 300 },
    { id: 'ArmDp-zijuc', title: "NewJeans (뉴진스) 'Super Shy' Official MV", channel: 'HYBE LABELS', duration: 200 },
  ];
  assert.equal(M.pickMv(SHY, 'Super Shy', 'NewJeans'), 'ArmDp-zijuc');
  assert.equal(M.pickMv([{ id: '0atwXS2fStI', title: 'Hai Thằng Bịp', channel: 'Mason Nguyen - Topic', duration: 200 }], 'Hai Thằng Bịp (feat. 24k.Right & Hipz)', 'Mason Nguyen'), null);
  assert.equal(L.searchTitle('Seven - Explicit Ver. (feat. Latto)', 'Jung Kook'), 'Seven');
  assert.equal(L.searchTitle('Cupid (Twin Version)', 'FIFTY FIFTY'), 'Cupid');
  assert.equal(M.pickMv([{ id: 'QU9c0053UAU', title: "정국 (Jung Kook) 'Seven (feat. Latto)' Official MV", channel: 'HYBE LABELS', duration: 230 }], 'Seven - Explicit Ver. (feat. Latto)', 'Jung Kook'), 'QU9c0053UAU');
});

test('the channel of a credited artist counts: "Hai Mươi Hai (22) - AMEE x Hứa Kim Tuyền" by AMEE, MV on Hứa Kim Tuyền\'s channel', () => {
  const M = require('../src/server/canvas-mv');
  assert.equal(M.pickMv(HAI_MUOI_HAI, 'Hai Mươi Hai (22) - AMEE x Hứa Kim Tuyền', 'AMEE'), 'n2iFnPaAsnU');
  // a channel named like the song itself is not an artist's channel
  assert.equal(M.pickMv([{ id: 'aaaaaaaaaaa', title: 'Lạc Trôi', channel: 'Lạc Trôi', duration: 250 }], 'Lạc Trôi', 'Sơn Tùng M-TP'), null);
});

test('YT Music titles: a credited uploader in the video title counts, a bare audio track does not (2026-12-18)', () => {
  const M = require('../src/server/canvas-mv');
  assert.equal(M.pickMv(HAI_MUOI_HAI, 'HAI MƯƠI HAI', 'AMEE'), 'n2iFnPaAsnU');
  // the phone's search names the "- Topic" channel without "- Topic"
  const BIP = [
    { id: '0atwXS2fStI', title: 'Hai Thằng Bịp', channel: 'Mason Nguyễn', duration: 178 },
    { id: 'g7BJrg7xNjA', title: 'Mason Nguyễn ft. 24K.Right (prod. by Hipz) - HAI THẰNG BỊP (Lyrics)', channel: 'PushinP Lyrics', duration: 178 },
  ];
  assert.equal(M.pickMv(BIP, 'Hai Thằng Bịp (feat. 24k.Right & Hipz)', 'Mason Nguyen'), null);
});

test('a festival channel named in the title is not a credited artist (Exit Sign got the GENfest stage)', () => {
  const M = require('../src/server/canvas-mv');
  const R = [{ id: 'iFNTUO6-Pbw', title: 'EXIT SIGN - HIEUTHUHAI | GENfest Presents MBILLION 2025 | @HIEUTHUHAIOFFICIAL', channel: 'GENfest', duration: 297 }];
  assert.equal(M.pickMv(R, 'HIEUTHUHAI - Exit Sign (prod. by Kewtiie) ft. marzuz [Official Lyric Video]', 'HIEUTHUHAI'), null);
  assert.equal(M.pickMv(R, 'Exit Sign', 'HIEUTHUHAI & marzuz'), null);
  assert.equal(M.pickMv(HAI_MUOI_HAI, 'HAI MƯƠI HAI', 'AMEE'), 'n2iFnPaAsnU');
});

test('a lyric re-upload playing is not taken as the MV ("CHÚNG TA CỦA HIỆN TẠI AUDIO | LYRICS VIDEO")', () => {
  const M = require('../src/server/canvas-mv');
  const L = require('../src/server/canvas-lookup');
  const title = 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI AUDIO | LYRICS VIDEO';
  assert.deepEqual(L.titleSegments(title, 'Chill Chill'), ['SƠN TÙNG M-TP', 'CHÚNG TA CỦA HIỆN TẠI']);
  const R = [
    { id: '6Dm4CjOlsgg', title, channel: 'Chill Chill', duration: 300 },
    { id: 'psZ1g9fMfeo', title: 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | OFFICIAL MUSIC VIDEO', channel: 'Sơn Tùng M-TP Official', duration: 891 },
  ];
  assert.equal(M.pickMv(R, title, 'Chill Chill'), 'psZ1g9fMfeo');
  // a song that is itself a remix still takes the remix video
  assert.equal(M.pickMv([{ id: 'bbbbbbbbbbb', title: 'Song Remix (Official MV)', channel: 'A', duration: 200 }], 'Song Remix', 'A'), 'bbbbbbbbbbb');
});

test('the size the page asks for reaches YouTube, and each size is a clip of its own', async () => {
  const asked = [];
  const mv = require('../src/server/canvas-mv').createCanvasMv({
    search: async () => [{ id: 'aaaaaaaaaaa', title: 'Lạc Trôi | Official Music Video', channel: 'Sơn Tùng M-TP Official', duration: 273 }],
    videoHls: async (id, height) => { asked.push(height); return { url: `https://g/${id}/${height}.m3u8`, headers: {} }; },
    fetchText: async () => '#EXTM3U\n#EXTINF:6,\na.ts\n#EXTINF:6,\nb.ts\n#EXTINF:6,\nc.ts\n',
  });
  const big = await mv.lookup('Lạc Trôi', 'Sơn Tùng M-TP');
  const small = await mv.lookup('Lạc Trôi', 'Sơn Tùng M-TP', 480);
  await mv.lookup('Lạc Trôi', 'Sơn Tùng M-TP');
  assert.deepEqual(asked, [1080, 480]);
  assert.notEqual(big.playlistUrl, small.playlistUrl);
});
