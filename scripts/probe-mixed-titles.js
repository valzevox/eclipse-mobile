// scripts/probe-mixed-titles.js — Quick check for mixed-script / Vietsub / Pinyin / Romaji title parsing
const path = require('path');
const LyricsMatch = require(path.join(__dirname, '..', 'src', 'shared', 'lyrics-match.js'));

const cases = [
  {
    title: '[Vietsub+Pinyin] Phi điểu và ve sầu 飞鸟和蝉 - Nhậm Nhiên',
    artist: "Laura's",
    expectTitle: '飞鸟和蝉',
    expectArtist: 'Nhậm Nhiên'
  },
  {
    title: '[Pinyin] 错位时空 (Thời Không Sai Lệch) - Ngải Thần',
    artist: 'Nhạc Hoa',
    expectTitle: '错位时空',
    expectArtist: 'Ngải Thần'
  },
  {
    title: '[Romaji+Vietsub] Lemon 米津玄師',
    artist: 'Kenshi Yonezu',
    expectTitle: 'Lemon',
    expectArtist: 'Kenshi Yonezu'
  },
  {
    title: '[MV] DAVICHI(다비치) - This Love(이 사랑) l Descendants of the Sun OST Part.7',
    artist: 'MUSIC&NEW 뮤직앤뉴',
    expectTitle: 'This Love',
    expectArtist: 'DAVICHI'
  },
  {
    title: '[Vietsub] Thời Không Sai Lệch - Ngải Thần | 错位时空 - 艾辰',
    artist: 'Moah - Nhạc Trung Channel',
    expectTitle: '错位时空',
    expectArtist: '艾辰'
  },
  {
    title: 'BIGBANG - HARU HARU(하루하루) M/V',
    artist: 'BIGBANG',
    expectTitle: 'HARU HARU',
    expectArtist: 'BIGBANG'
  }
];

let failed = 0;
for (const c of cases) {
  const res = LyricsMatch.parseForLyrics(c.title, c.artist);
  const okTitle = res.titles.some((t) => t.toLowerCase() === c.expectTitle.toLowerCase());
  const okArtist = res.artists.some((a) => a.toLowerCase() === c.expectArtist.toLowerCase());
  const status = okTitle && okArtist ? 'OK' : 'FAIL';
  if (status === 'FAIL') failed++;
  console.log(`${status} | ${c.title}`);
  console.log(`     titles:  ${JSON.stringify(res.titles)}`);
  console.log(`     artists: ${JSON.stringify(res.artists)}`);
}
process.exit(failed ? 1 : 0);
