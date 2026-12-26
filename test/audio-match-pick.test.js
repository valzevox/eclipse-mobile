// The song picked for a music video is the recording heard in it: no concert edition, remix or cover (real search results)
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickOfficialAudio } = require('../src/server/audio-match-pick');

const song = (id, title, artist, duration, album = '') => ({ id, title, artist, duration, album });
const pick = (asked, channel, songs) => { const p = pickOfficialAudio(songs, { asked, named: asked + ' | ' + channel }); return p && p.id; };

test('concert edition, longer than the song', () => {
  const T = 'Hoàng Thuỳ Linh - Để Mị Nói Cho Mà Nghe (Let Mi tell) | Official Music Video';
  const live = song('live', 'Để Mị Nói Cho Mà Nghe (Vietnamese Concert Edition)', 'Hoàng Thùy Linh', 224, 'Vietnamese Concert');
  assert.equal(pick(T, 'Hoàng Thùy Linh', [live, song('ok', 'Để Mị Nói Cho Mà Nghe', 'Hoàng Thùy Linh', 205, 'HOÀNG')]), 'ok');
  assert.equal(pick(T, 'Hoàng Thùy Linh', [live]), null);
});
test('a live album says it where the title does not', () => {
  assert.equal(pick('Oasis - Wonderwall (Official Video)', 'Oasis', [
    song('live', 'Wonderwall', 'Oasis', 270, 'Familiar To Millions (Live)'), song('ok', 'Wonderwall', 'Oasis', 259, "(What's The Story) Morning Glory?")]), 'ok');
});
test("somebody else's recording", () => {
  assert.equal(pick('PSY - GANGNAM STYLE(강남스타일) M/V', 'officialpsy', [song('no', 'Gangnam Style', 'PSY-CO-BILLY', 221)]), null);
  assert.equal(pick('The Weeknd - Blinding Lights (Official Video)', 'The Weeknd', [song('no', 'Blinding Lights', 'The Retro Weeknd', 113), song('ok', 'Blinding Lights', 'The Weeknd', 202)]), 'ok');
  assert.equal(pick('Ed Sheeran - Shape of You (Official Music Video)', 'Ed Sheeran', [
    song('no', 'Shape of You', 'Boostereo, Audino, Nexeri, Johnny McDaid, Steve Mac, Ed Sheeran, Kandi Burruss', 140)]), null);
});
test('the names an artist goes by', () => {
  assert.equal(pick('BẠC PHẬN | ICM x JACK | OFFICIAL MV', 'ICM Entertainment', [song('ok', 'Bạc Phận', 'ICM & Jack', 257)]), 'ok');
  assert.equal(pick('Đức Phúc - Hơn Cả Yêu (Official Music Video)', 'ĐỨC PHÚC OFFICIAL', [song('ok', 'HON CA YEU', 'DUC PHUC', 257)]), 'ok');
  assert.equal(pick('LẠ LÙNG - VŨ | Official Music Video', 'Mây Saigon Official', [song('ok', 'Lạ Lùng', 'Vũ.', 262)]), 'ok');
  assert.equal(pick('Blank Space', 'TaylorSwiftVEVO', [song('ok', 'Blank Space', 'Taylor Swift', 232)]), 'ok');
});
test('another release of the song', () => {
  const T = 'Taylor Swift - Blank Space (Official Music Video)';
  assert.equal(pick(T, 'Taylor Swift', [song('tv', "Blank Space (Taylor's Version)", 'Taylor Swift', 232), song('ok', 'Blank Space', 'Taylor Swift', 231)]), 'ok');
  assert.equal(pick("Taylor Swift - Blank Space (Taylor's Version)", 'Taylor Swift', [song('old', 'Blank Space', 'Taylor Swift', 231), song('tv', "Blank Space (Taylor's Version)", 'Taylor Swift', 231)]), 'tv');
  assert.equal(pick('X - Song (Official MV)', 'X', [song('ok', 'Song (Album Version)', 'X', 231, 'Hits (Deluxe Edition)')]), 'ok');
});
test('a take nobody labelled stands alone, the original comes out again and again', () => {
  assert.equal(pick('X - Song (Official MV)', 'X', [song('odd', 'Song', 'X', 300), song('a', 'Song', 'X', 240, 'Song'), song('b', 'Song', 'X', 241, 'Hits')]), 'a');
  assert.equal(pick('X - Song (Official MV)', 'X', [song('a', 'Song', 'X', 240), song('odd', 'Song', 'X', 300)]), 'a');
});
test('Sóng Gió: the search result of 2026-12-25', () => {
  const T = 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO';
  const again = song('again', 'Sóng Gió', 'ICM', 275, 'ICM Collection (Version 2)');
  assert.equal(pick(T, 'ICM Entertainment', [again]), null);
  assert.equal(pick(T, 'ICM Entertainment', [{ ...again, album: 'ICM Collection' }, song('ok', 'Sóng Gió', 'ICM & Jack', 255, 'Sóng Gió')]), 'ok');
  assert.equal(pick(T, 'ICM Entertainment', [again, song('cover', 'Sóng Gió (Hương Ly Cover)', 'ICM & Hương Ly', 276), song('no', 'Sóng Gió', 'Thiên An & Mi Ngân', 255), song('ok', 'Sóng Gió (feat. K-ICM)', 'Jack', 254, 'Sóng Gió')]), 'ok');
});
test('names that only look like another release (real results)', () => {
  assert.equal(pick("Red Velvet 레드벨벳 'Psycho' MV", 'SMTOWN', [song('ok', 'Psycho', 'Red Velvet', 211, 'The ReVe Festival: Finale')]), 'ok');
  assert.equal(pick('Hoàng Thùy Linh - Kẻ Cắp Gặp Bà Già (Diamond Cut Diamond)| Official Music Video', 'Hoàng Thùy Linh', [song('ok', 'Kẻ Cắp Gặp Bà Già (feat. Binz)', 'Hoàng Thùy Linh', 232, 'Hoàng')]), 'ok');
  assert.equal(pick('[MV OFFICIAL] TRÓT YÊU - TRUNG QUÂN', 'TRUNG QUÂN', [song('ok', 'Trót Yêu', 'Trung Quân Idol', 288, 'Trót Yêu')]), 'ok');
  assert.equal(pick('Hương Tràm - Em Gái Mưa (Official MV)', 'Hương Tràm Official', [
    song('live', 'Em Gái Mưa', 'Hương Tràm', 387, 'Hương Tràm Live performances - The best collection (Live)'), song('ok', 'Em Gái Mưa', 'Mr. Siro & Hương Tràm', 324, 'Em Gái Mưa')]), 'ok');
});
test('a release named in Chinese, or with the name of the artist', () => {
  const T = 'G.E.M.【光年之外 LIGHT YEARS AWAY 】MV (電影《太空潛航者 Passengers》中文主題曲) [HD] 鄧紫棋';
  const again = song('again', '光年之外 (G.E.M.重生版) - Light Years Away (G.E.M. Version)', 'G.E.M.', 235, 'T.I.M.E.');
  assert.equal(pick(T, 'GEM鄧紫棋', [again]), null);
  assert.equal(pick(T, 'GEM鄧紫棋', [song('v', 'Light Years Away (G.E.M. Version)', 'G.E.M.', 235), song('ok', '光年之外', 'G.E.M.', 235, '光年之外')]), 'ok');
});
