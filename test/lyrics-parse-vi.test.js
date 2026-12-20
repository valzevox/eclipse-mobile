const test = require('node:test');
const assert = require('node:assert/strict');
const { parseForLyrics } = require('../src/shared/lyrics-match.js');

const CASES = [
  ['LAVIEM - Quang Hùng MasterD, Pháp Kiều, HURRYKNG, WEAN | Anh Trai "Say Hi" Performance', 'Vie Channel - MUSIC', ['LAVIEM'], ['Quang Hùng MasterD']],
  ['JACK - J97 | LIỄU THANH YÊN | Live performance show', 'J97', ['LIỄU THANH YÊN'], ['J97']],
  ['SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', 'ICM Entertainment', ['SÓNG GIÓ'], ['ICM', 'JACK']],
  ['BẮC BLING (BẮC NINH) | OFFICIAL MV | HOÀ MINZY x NS XUÂN HINH x MASEW x TUẤN CRY', 'Hòa Minzy', ['BẮC BLING (BẮC NINH)', 'BẮC BLING'], ['HOÀ MINZY']],
  ['MẤT KẾT NỐI | DƯƠNG DOMIC | EP Dữ Liệu Quý (Official Visualizer)', 'Dương Domic', ['MẤT KẾT NỐI'], ['DƯƠNG DOMIC']],
  ['CHÚNG TA CỦA TƯƠNG LAI | SƠN TÙNG M-TP | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official', ['CHÚNG TA CỦA TƯƠNG LAI'], ['SƠN TÙNG M-TP']],
  ['Dracula (with JENNIE)', 'Tame Impala', ['Dracula'], ['Tame Impala']],
  ['Calvin Harris - How Deep Is Your Love (Official Video)', 'CalvinHarrisVEVO', ['How Deep Is Your Love'], ['Calvin Harris']],
  ['HIEUTHUHAI - NOLOVENOLIFE | Official Music Video', 'HIEUTHUHAI', ['NOLOVENOLIFE'], ['HIEUTHUHAI']],
  ['SƠN TÙNG M-TP | CHÚNG TA CỦA TƯƠNG LAI | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official', ['CHÚNG TA CỦA TƯƠNG LAI'], ['SƠN TÙNG M-TP']],
  ['Đen - Bài Này Chill Phết ft. MIN (M/V)', 'Đen Vâu Official', ['Bài Này Chill Phết'], ['Đen']],
  ['MONO - Waiting For You (Album 22 - Track No.10)', 'MONO', ['Waiting For You'], ['MONO']],
  ['Jack - J97 - Hoa Trong Đá - Lyric Video - Fanmade', 'Mưa.', ['Hoa Trong Đá', 'Jack'], ['Jack - J97', 'Jack', 'J97', 'J97 - Hoa Trong Đá', 'Mưa.']],
  ["Quang Hùng MasterD - 'LAVIEM' (ft.Pháp Kiều, CoolKid, CAPTAIN BOY, DANNY CHUNG) / TINH HÀ SAY HI", 'Quang Hùng MasterD', ['LAVIEM'], ['Quang Hùng MasterD']],
];

for (const [title, channel, expTitles, expArtists] of CASES) {
  test(`parseForLyrics: ${title.slice(0, 40)}`, () => {
    const res = parseForLyrics(title, channel);
    const t0 = (res.titles[0] || '').toLowerCase();
    assert.equal(expTitles.some((x) => x.toLowerCase() === t0), true, `Expected titles[0] in ${JSON.stringify(expTitles)}, got ${JSON.stringify(res.titles[0])}`);
    const joined = res.artists.join(' | ').toLowerCase();
    for (const a of expArtists) {
      assert.equal(joined.includes(a.toLowerCase()), true, `Expected artists to include "${a}", got ${JSON.stringify(res.artists)}`);
    }
  });
}

test('more title shapes: song after "Artist -" with a note, 【song】 before a 《film》, "Artist / Song"', () => {
  const { parseForLyrics: p } = require('../src/shared/lyrics-match.js');
  assert.equal(p('JACK - HỒNG NHAN [OFFICIAL MV] | G5R', 'G5R').titles[0], 'HỒNG NHAN');
  assert.equal(p('G.E.M.【光年之外 LIGHT YEARS AWAY 】MV (電影《太空潛航者 Passengers》中國區主題曲) [HD] 鄧紫棋', 'GEM').titles.includes('光年之外'), true);
  const x = p('薛之謙 / 演員【歌詞】', 'x');
  assert.equal(x.titles[0], '演員');
  assert.equal(x.artists[0], '薛之謙');
});
