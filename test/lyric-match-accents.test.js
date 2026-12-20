// Names written without Vietnamese accents ("SON TUNG M-TP | SUPERCAR") must still find the official audio
// ("SUPERCAR" by "Sơn Tùng M-TP"), or the music video plays with its intro and the lyrics run ahead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
const grab = (name) => {
  const i = src.indexOf(`function ${name}(`);
  let d = 0, k = src.indexOf('{', src.indexOf(')', i));
  for (let j = k; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) return src.slice(i, j + 1); }
  throw new Error(name);
};
const ctx = {};
vm.createContext(ctx);
vm.runInContext(['normalizeLyricMeta', 'cleanLeadArtistForMatch', 'isStrictLyricMatch'].map(grab).join('\n') + '\nthis.m = isStrictLyricMatch;', ctx);

test('an artist written without accents matches the accented one', () => {
  assert.equal(ctx.m('SUPERCAR', 'SON TUNG M-TP', 'SUPERCAR', 'Sơn Tùng M-TP'), true);
  assert.equal(ctx.m('CHUNG TA CUA HIEN TAI', 'Son Tung M-TP', 'Chúng Ta Của Hiện Tại', 'Sơn Tùng M-TP'), true);
  assert.equal(ctx.m('HOA TRONG DA', 'JACK - J97', 'Hoa Trong Đá', 'Jack - J97'), true);
});

test('two accented names that differ are still different songs', () => {
  assert.equal(ctx.m('Hóa', 'Jack', 'Hòa', 'Jack'), false);
  assert.equal(ctx.m('Lạc Trôi', 'Sơn Tùng M-TP', 'Lạc Trời', 'Sơn Tùng M-TP'), false);
});

test('another artist is still refused', () => {
  assert.equal(ctx.m('SUPERCAR', 'SON TUNG M-TP', 'SUPERCAR', 'Đen Vâu'), false);
});

test('a "(feat. ...)" note in brackets does not make it another song (Hãy Trao Cho Anh)', () => {
  assert.equal(ctx.m('HÃY TRAO CHO ANH', 'SƠN TÙNG M-TP', 'Hãy Trao Cho Anh (feat. Snoop Dogg)', 'Sơn Tùng M-TP'), true);
  assert.equal(ctx.m('Waiting For You', 'MONO', 'Waiting For You [Official Audio]', 'MONO'), true);
  assert.equal(ctx.m('Hãy Trao Cho Anh', 'Sơn Tùng M-TP', 'Nơi Này Có Anh (feat. X)', 'Sơn Tùng M-TP'), false);
});

test('old and new tone placement are the same name (Thuỳ / Thùy, HOÀ / Hòa)', () => {
  assert.equal(ctx.m('Để Mị Nói Cho Mà Nghe', 'Hoàng Thuỳ Linh', 'Để Mị Nói Cho Mà Nghe', 'Hoàng Thùy Linh'), true);
  assert.equal(ctx.m('BẮC BLING', 'HOÀ MINZY', 'Bắc Bling', 'Hòa Minzy'), true);
  assert.equal(ctx.m('Lạc Trôi', 'Sơn Tùng M-TP', 'Lạc Trời', 'Sơn Tùng M-TP'), false);
});
