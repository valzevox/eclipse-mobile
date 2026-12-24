const test = require('node:test');
const assert = require('node:assert/strict');
const { listVersions, parseStoryboard, pickRendition, createVideoVersions } = require('../src/server/video-versions');

const v = (id, title, channel, duration) => ({ id: id.padEnd(11, '_'), title, channel, duration });
const HTCA = [
  v('teaser', 'SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg | Official Teaser', 'Sơn Tùng M-TP Official', 62),
  v('lyric', 'SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg-Lyrics', 'Hyper Music', 252),
  v('mv', 'SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg | Official MV', 'Sơn Tùng M-TP Official', 263),
  v('live', 'Hãy Trao Cho Anh - Sơn Tùng M-TP Live | Sky Tour', 'Nguyên Original', 248),
  v('remix', 'Hãy Trao Cho Anh (Remix) - Sơn Tùng M-TP', 'DJ', 240),
  v('slow', '𝙃𝙖̃𝙮 𝙏𝙧𝙖𝙤 𝘾𝙝𝙤 𝘼𝙣𝙝 - Sơn Tùng M-TP 𝙨𝙡𝙤𝙬𝙚𝙙', 'x', 280),
  v('other', 'SƠN TÙNG M-TP | LẠC TRÔI | Official MV', 'Sơn Tùng M-TP Official', 256),
];
const SONG = { title: 'Hãy Trao Cho Anh (feat. Snoop Dogg)', artist: 'Sơn Tùng M-TP', duration: 245, id: 'song_______' };

test('the versions of a song: the MV first and started by itself, live with its own sound, no remix or teaser', () => {
  const r = listVersions(HTCA, SONG);
  assert.equal(r.auto, 'mv'.padEnd(11, '_'));
  assert.deepEqual(r.list.map((x) => [x.id.replace(/_+$/, ''), x.kind, x.sameSound]), [['mv', 'mv', true], ['lyric', 'lyric', true], ['live', 'live', false]]);
});

test('a song that is itself a live version starts no video; a fan channel is not the artist', () => {
  const list = [v('mv', 'Adele - Someone Like You (Official Music Video)', 'Adele', 285)];
  assert.equal(listVersions(list, { title: 'Someone Like You (Live)', artist: 'Adele' }).auto, null);
  const fan = listVersions([v('a', 'Hoàng Thùy Linh - See Tình | Lazada Super Show', 'FC Hoàng Thùy Linh Hà Nội', 178)], { title: 'See Tình', artist: 'Hoàng Thùy Linh' });
  assert.ok(!fan.list.some((x) => x.own));
});

test('an upload whose own title says it has a picture is its own video', () => {
  const r = listVersions([], { title: 'NGƯỜI TÌNH ÁNH TRĂNG Visualizer', artist: 'fishy', id: 'HHv3sqc9HtQ', duration: 200 });
  assert.equal(r.auto, 'HHv3sqc9HtQ');
});

test('sizes and preview pictures', () => {
  const list = [{ height: 1080 }, { height: 144 }, { height: 480 }];
  assert.equal(pickRendition(list, 720).height, 480);
  assert.equal(pickRendition(list, 100).height, 144);
  assert.equal(pickRendition([], 480), null);
  const b = parseStoryboard('https://i.ytimg.com/sb/x/storyboard3_L$L/$N.jpg?sqp=1|48#27#100#10#10#0#default#a|160#90#120#5#5#2000#M$M#s/1');
  assert.deepEqual([b.w, b.h, b.cols, b.ms, b.url], [160, 90, 5, 2000, 'https://i.ytimg.com/sb/x/storyboard3_L1/M$M.jpg?sqp=1&sigh=s%2F1']);
  assert.equal(parseStoryboard('https://elsewhere.com/x|1#1'), null);
});

test('no answer is never remembered as "no video"', async () => {
  let up = false;
  const vv = createVideoVersions({ search: async () => { if (!up) throw new Error('offline'); return HTCA; }, info: async () => ({ renditions: [], duration: 1 }) });
  assert.equal((await vv.versions(SONG)).success, false);
  up = true;
  assert.equal((await vv.versions(SONG)).auto, 'mv'.padEnd(11, '_'));
  assert.equal((await vv.stream({ id: 'bad' })).success, false);
});

test('Japanese songs: two scripts, glued words, the artist named by the channel only', () => {
  const auto = (list, title, artist, duration) => String(listVersions(list, { title, artist, duration }).auto || '').replace(/_+$/, '');
  assert.equal(auto([v('clip', 'LiSA『紅蓮華』-MUSiC CLiP-（テレビアニメ「鬼滅の刃」 オープニングテーマ）', 'LiSA Official YouTube', 236)], '紅蓮華 - Gurenge', 'LiSA', 238), 'clip');
  assert.equal(auto([v('mv', '【第75回NHK紅白歌合戦 歌唱曲】踊り子 / Vaundy：MUSIC VIDEO', 'Vaundy', 246)], '踊り子 - odoriko', 'Vaundy', 231), 'mv');
  assert.equal(auto([v('mv', '米津玄師 Kenshi Yonezu - KICKBACK', 'Kenshi Yonezu 米津玄師', 228)], 'KICK BACK', 'Kenshi Yonezu', 194), 'mv');
  const dry = [v('cover', '【imase】Dried Flower（MV）', 'imase', 186), v('kara', '【カラオケ】ドライフラワー / 優里', 'カラオケ歌っちゃ王', 289), v('mv', '優里『ドライフラワー』Official Music Video -ディレクターズカットver.-', '優里 Official YouTube Channel', 288)];
  assert.equal(auto(dry, 'ドライフラワー - Dried Flower', 'Yuuri', 287), 'mv');
  assert.equal(auto([v('mv', 'Jack | Hoa Hải Đường | Official Music Video', 'J97', 253)], 'Hoa Hải Đường', 'Jack - J97', 230), 'mv');
  assert.equal(auto([v('mv', 'Lil Nas X - Old Town Road (Official Video) ft. Billy Ray Cyrus', 'Lil Nas X', 158)], 'Old Town Road (Remix) (feat. Billy Ray Cyrus)', 'Lil Nas X', 158), 'mv');
});

test('somebody else\'s upload of this very recording is listed, not started for its name', () => {
  const r = listVersions([v('up', 'Khánh Ly - Diễm Xưa', 'Radial by The Orchard', 211), v('long', 'Khánh Ly - Diễm Xưa', 'ai đó', 299)], { title: 'Diễm Xưa (1974)', artist: 'Khánh Ly', duration: 210 });
  assert.deepEqual(r.list.map((x) => [x.kind, x.sameSound]), [['upload', true]]);
  assert.equal(r.auto, null);
});
