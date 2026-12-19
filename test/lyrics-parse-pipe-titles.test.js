const test = require('node:test');
const assert = require('node:assert');
const { parseForLyrics } = require('../src/shared/lyrics-match');

// "ARTIST | SONG ft. Guest | Official MV": the part with the guest is the song, not a list of artists
// (it used to give "SƠN TÙNG M-TP" as the title, and the lyrics of another of his songs)
test('a "| SONG ft. Guest |" part is the song', () => {
  const p = parseForLyrics('SƠN TÙNG M-TP | HÃY TRAO CHO ANH ft. Snoop Dogg | Official MV', 'Sơn Tùng M-TP Official');
  assert.strictEqual(p.titles[0], 'HÃY TRAO CHO ANH');
  assert.strictEqual(p.artists[0], 'SƠN TÙNG M-TP');
  const q = parseForLyrics('SON TUNG M-TP x TYGA | COME MY WAY | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official and Tyga');
  assert.strictEqual(q.titles[0], 'COME MY WAY');
});

// a small l or capital I standing in for "|" before the video note
test('"... l Official Video" is read as "| Official Video"', () => {
  for (const [t, song] of [
    ['HIEUTHUHAI - Không Thể Say (prod. by Kewtiie) l Official Video', 'Không Thể Say'],
    ['HIEUTHUHAI - Mong Năm Mới Trải Hoa (prod. by Kewtiie) I Official Music Video', 'Mong Năm Mới Trải Hoa'],
    ['HIEUTHUHAI x PHƯƠNG LY - Xoay Một Vòng (prod. by Kewtiie) l Official Music Video', 'Xoay Một Vòng'],
  ]) {
    const p = parseForLyrics(t, 'HIEUTHUHAI');
    assert.strictEqual(p.titles[0], song);
    assert.strictEqual(p.artists[0].startsWith('HIEUTHUHAI'), true);
  }
});
