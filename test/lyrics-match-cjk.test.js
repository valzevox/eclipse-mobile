'use strict';
// S5: Korean, Japanese and Chinese titles find the right song and artist
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseForLyrics, pickBest, norm } = require('../src/shared/lyrics-match');

test('K-pop and J-pop video titles become song + artist', () => {
  const cases = [
    [['[MV] IU(아이유) _ Love wins all', '1theK (원더케이)'], 'Love wins all', ['IU', '아이유']],
    [["BTS (방탄소년단) 'Dynamite' Official MV", 'HYBE LABELS'], 'Dynamite', ['BTS', '방탄소년단']],
    [["NewJeans (뉴진스) 'Ditto' Official MV (side A)", 'HYBE LABELS'], 'Ditto', ['NewJeans', '뉴진스']],
    [["aespa 에스파 'Supernova' MV", 'SMTOWN'], 'Supernova', ['aespa', '에스파']],
    [['YOASOBI「アイドル」 Official Music Video', 'Ayase / YOASOBI'], 'アイドル', ['YOASOBI']],
    [['[MV] 아이유 - 밤편지', '1theK (원더케이)'], '밤편지', ['아이유']],
    [['[MV] DAVICHI(다비치) - This Love(이 사랑) I Descendants of the Sun OST Part.7(태양의 후예 OST Part.7)', 'MUSIC&NEW 뮤직앤뉴'], 'This Love(이 사랑)', ['DAVICHI', '다비치']],
  ];
  for (const [[title, artist], wantTitle, wantArtists] of cases) {
    const p = parseForLyrics(title, artist);
    assert.equal(p.titles[0], wantTitle, title);
    for (const a of wantArtists) assert.ok(p.artists.includes(a), `${title}: ${p.artists.join(' / ')}`);
  }
});

test('label and show channels are never taken as the artist', () => {
  for (const ch of ['1theK (원더케이)', 'HYBE LABELS', 'SMTOWN', 'JYP Entertainment', 'Stone Music Entertainment', 'Mnet K-POP']) {
    const p = parseForLyrics("IVE 아이브 'LOVE DIVE' MV", ch);
    assert.ok(!p.artists.some((a) => norm(a) === norm(ch.replace(/\s*\(.*\)/, ''))), `${ch}: ${p.artists.join(' / ')}`);
    assert.equal(p.artists[0], 'IVE 아이브');
  }
});

test('Japanese voiced kana stay whole when compared', () => {
  assert.equal(norm('ガンダム'), 'ガンダム');
  assert.notEqual(norm('が'), norm('か'));
  assert.equal(norm('ｶﾞﾝﾀﾞﾑ'), 'ガンダム');
  assert.equal(norm('Sóng Gió'), 'song gio');
});

test('CJK titles without spaces match by their characters', () => {
  const want = { titles: ['밤편지'], artists: ['아이유'] };
  const right = { trackName: '밤편지', artistName: '아이유 (IU)', duration: 253, syncedLyrics: '[00:01.00] x' };
  const wrong = { trackName: '밤양갱', artistName: '비비 (BIBI)', duration: 253, syncedLyrics: '[00:01.00] y' };
  assert.equal(pickBest([wrong, right], want, 253), right);
  assert.equal(pickBest([wrong], want, 253), null);
  const jp = { titles: ['アイドル'], artists: ['YOASOBI'] };
  assert.ok(pickBest([{ trackName: 'アイドル', artistName: 'YOASOBI', duration: 213, syncedLyrics: '[00:01.00] z' }], jp, 213));
});

test('a drama OST note after " I " is dropped and the Korean title in brackets is tried too', () => {
  const p = parseForLyrics('[MV] DAVICHI(다비치) - This Love(이 사랑) I Descendants of the Sun OST Part.7(태양의 후예 OST Part.7)', 'MUSIC&NEW 뮤직앤뉴');
  assert.ok(p.titles.includes('This Love'));
  assert.ok(p.titles.includes('이 사랑'));
  assert.ok(!p.titles.some((t) => /OST|Descendants/.test(t)), p.titles.join(' / '));
  assert.ok(!p.artists.some((a) => /MUSIC/i.test(a)), p.artists.join(' / '));
});

test('a lone I inside a real title is left alone', () => {
  assert.equal(parseForLyrics('Adele - I Drink Wine', 'Adele').titles[0], 'I Drink Wine');
  assert.equal(parseForLyrics('Coldplay - Fix You', 'Coldplay').titles[0], 'Fix You');
});

test('an "M/V" tag or a 「Lyrics」 note does not decide which side is the artist', () => {
  const b = parseForLyrics('BIGBANG - HARU HARU(하루하루) M/V', 'YG ENTERTAINMENT');
  assert.equal(b.titles[1], 'HARU HARU');
  assert.ok(b.titles.includes('하루하루'));
  assert.equal(b.artists[0], 'BIGBANG');
  const h = parseForLyrics('Hotaru - Fujita Maiko 「Rom+Hiragana+Kanji+Lyrics」', 'Cu Ben');
  assert.equal(h.titles[0], 'Hotaru');
  assert.equal(h.artists[0], 'Fujita Maiko');
});

test('an uploader channel that is neither side also tries the other order', () => {
  const h = parseForLyrics('Hotaru - Fujita Maiko 「Rom+Hiragana+Kanji+Lyrics」', 'Cu Ben');
  assert.ok(h.titles.includes('Fujita Maiko'));
  assert.ok(h.artists.includes('Hotaru'));
});

test('a song whose name has a tag word in it keeps it', () => {
  assert.equal(parseForLyrics('Video Games', 'Lana Del Rey').titles[0], 'Video Games');
  assert.equal(parseForLyrics('Adele - Hello (Official Music Video)', 'Adele').titles[0], 'Hello');
});

test('a leading [Vietsub/ Hangeul] tag and a trailing OST note are dropped', () => {
  for (const t of ['[Vietsub/ Hangeul] Goodbye (안녕) - Park Hyo Shin (박효신)', '[Vietsub/ Hangeul] Goodbye (안녕) - Park Hyo Shin (박효신) | Hotel Del Luna OST Part.13']) {
    const p = parseForLyrics(t, 'Chanh');
    assert.ok(p.titles.includes('Goodbye'), p.titles.join(' / '));
    assert.ok(p.artists.includes('Park Hyo Shin'), p.artists.join(' / '));
    assert.ok(!p.titles.some((x) => /vietsub|hangeul|OST/i.test(x)), p.titles.join(' / '));
  }
});

test('an uploader title in either order also gives the other order to look up', () => {
  const p = parseForLyrics('[Han|Rom|Eng] IU - Blueming', 'Chanh');
  assert.deepEqual(p.alt, ['Blueming', 'IU']);
});

test('a short common title by another artist is not taken, even at the same length', () => {
  const want = parseForLyrics('[Vietsub/ Hangeul] Goodbye (안녕) - Park Hyo Shin (박효신)', 'Chanh');
  const spanish = { trackName: 'Goodbye', artistName: 'Someone Else', duration: 241, syncedLyrics: '[00:10.00] He perdido tanto tiempo' };
  const right = { trackName: 'Goodbye', artistName: 'Park Hyo Shin', duration: 241, syncedLyrics: '[00:10.00] x' };
  assert.equal(pickBest([spanish], want, 241), null);
  assert.equal(pickBest([spanish, right], want, 241), right);
});

test('a wanted artist that is really the song title does not let another song in', () => {
  const want = parseForLyrics('[Vietsub/ Hangeul] Goodbye (안녕) - Park Hyo Shin (박효신)', 'Chanh');
  const byGoodbye = { trackName: 'Goodbye', artistName: 'Goodbye Kitty', duration: 200, syncedLyrics: '[00:10.00] He perdido tanto tiempo' };
  assert.equal(pickBest([byGoodbye], want, 0), null);
  // the other order still works: title Blueming by IU
  const alt = parseForLyrics('[Han|Rom|Eng] IU - Blueming', 'Chanh');
  assert.ok(pickBest([{ trackName: 'Blueming', artistName: 'IU', duration: 217, syncedLyrics: '[00:01.00] x' }], alt, 0));
});

test('a real title ending in Video, Audio or Lyrics keeps that word', () => {
  assert.equal(parseForLyrics('Lost in the Video', 'X').titles[0], 'Lost in the Video');
  assert.equal(parseForLyrics('Song Official Music Video', 'X').titles[0], 'Song');
});

test('"SONG - ARTIST | OFFICIAL MUSIC VIDEO | VALENTINE 2023" from a label channel tries both orders, never the note', () => {
  const p = parseForLyrics('GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023', 'WDM Entertainment');
  assert.ok(!p.titles.some((t) => /valentine/i.test(t)), p.titles.join(' / '));
  assert.ok(!p.artists.some((a) => /WDM/i.test(a)), p.artists.join(' / '));
  const pairs = [[p.titles[0], p.artists[0]], p.alt];
  assert.ok(pairs.some((x) => x && x[0] === 'GIÓ' && x[1] === 'JANK'), JSON.stringify(pairs));
});

test('a part shaped "Artist - Song" next to a real second name is not chosen over it', () => {
  const p = parseForLyrics('JACK - J97 | LIỄU THANH YÊN | Live performance', 'X');
  assert.ok(!(p.titles[0] === 'J97' && p.artists[0] === 'JACK'), JSON.stringify(p));
});

test('a [Vietsub] title "Song - Artist | 原名 - 歌手" is read song first, both orders still tried', () => {
  const { parseForLyrics } = require('../src/shared/lyrics-match');
  for (const t of ['[Vietsub] Thời Không Sai Lệch - Ngải Thần | 错位时空 - 艾辰', '[Vietsub] Thời Không Sai Lệch - Ngải Thần | 错位时空']) {
    const r = parseForLyrics(t, 'Moah - Nhạc Trung Channel');
    assert.equal(r.titles[0], 'Thời Không Sai Lệch', t);
    assert.equal(r.artists[0], 'Ngải Thần', t);
    assert.ok(r.titles.includes('错位时空'), t);
    assert.deepEqual(r.alt, ['Ngải Thần', 'Thời Không Sai Lệch']);
  }
});

test('Chinese uploads: 《》 and 【】 title marks, notes like 【动态歌词】, a notes-only channel, pinyin in brackets', () => {
  const { parseForLyrics } = require('../src/shared/lyrics-match');
  const p = (t, a) => parseForLyrics(t, a);
  let r = p('艾辰《错位时空》【动态歌词】', 'Lyrics Channel');
  assert.equal(r.titles[0], '错位时空'); assert.equal(r.artists[0], '艾辰');
  r = p('《错位时空》- 艾辰', 'X');
  assert.equal(r.titles[0], '错位时空'); assert.equal(r.artists[0], '艾辰');
  r = p('周杰伦 Jay Chou【说好的幸福呢】-Official Music Video', '周杰倫 Jay Chou');
  assert.equal(r.titles[0], '说好的幸福呢'); assert.ok(r.artists.includes('周杰伦'));
  r = p('【抖音】艾辰 - 错位时空 (动态歌词/Pinyin Lyrics)', '动态歌词');
  assert.ok(r.titles.includes('错位时空')); assert.ok(r.artists.includes('艾辰'));
  assert.ok(r.alt, 'both orders are tried when nothing tells');
  r = p('错位时空 (Cuò Wèi Shí Kōng) - 艾辰 Ai Chen [Pinyin/Vietsub]', 'X');
  assert.equal(r.titles[0], '错位时空');
  // a real bracket stays
  assert.equal(p('错位时空 (Remix) - 艾辰', '某频道').titles.includes('错位时空 (Remix)'), true);
});
