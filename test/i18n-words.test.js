// The words of Eclipse written by hand (ui/i18n-words.js) and how ui/i18n.js uses them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const W = require('../src/renderer/ui/i18n-words.js');
const I = require('../src/renderer/ui/i18n.js');

const R = path.join(__dirname, '..', 'src', 'renderer');
const read = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const slots = (s) => (s.match(/\{\d\}/g) || []).sort().join('');

test('every row is whole, listed once, and keeps the slots of the English', () => {
  for (const [name, cols] of [['VI', 2], ['CJK', 5], ['SAY', 2]]) {
    const seen = new Set();
    for (const row of W.rows[name]) {
      assert.equal(row.length, cols, `${name}: ${row}`);
      assert.ok(!seen.has(row[0]), `${name} twice: ${row[0]}`);
      seen.add(row[0]);
      for (const w of row) { assert.ok(w.trim(), row[0]); assert.equal(slots(w), slots(row[0]), row[0]); }
    }
  }
});

test('Eclipse and its features keep their names in every hand-written language', () => {
  for (const [code, list] of Object.entries(W.words)) {
    for (const [en, tr] of Object.entries(list)) {
      if (code === 'vi' && en.length > 40) continue; // a whole sentence may leave the name out
      for (const name of ['Eclipse', 'Encore', 'My Wave', 'Last.fm']) if (en.includes(name)) assert.ok(tr.includes(name), `${code}: ${en} -> ${tr}`);
    }
  }
});

test('short words that came back wrong are right', () => {
  assert.equal(I.fixedFor('vi', 'Party'), 'Tiệc tùng');
  assert.equal(I.fixedFor('vi', 'Import'), 'Nhập');
  assert.equal(I.fixedFor('zh-CN', 'Library'), '音乐库');
  assert.equal(I.fixedFor('zh-TW', 'Library'), '音樂庫');
  assert.equal(I.fixedFor('zh', 'Song'), '歌曲');
  assert.equal(I.fixedFor('ja', 'Play'), '再生');
  assert.equal(I.fixedFor('ko', 'Export'), '내보내기');
  assert.equal(I.fixedFor('de', 'Party'), undefined);
  assert.equal(I.fixedFor('de', 'My Wave'), 'My Wave');
});

test('other languages: a plainer phrase is sent, names never are', () => {
  assert.equal(I.outgoing('Party'), 'Dance party');
  assert.equal(I.outgoing('Welcome to Eclipse!'), 'Welcome to {9}!');
  assert.equal(I.outgoing('Allow Eclipse on the Last.fm page'), 'Allow {9} on the {8} page');
  assert.equal(I.outgoing('Play next song'), 'Play next song');
  assert.equal(I.incoming('Welcome to Eclipse!', '欢迎来到{9}！', 'zh-CN'), '欢迎来到Eclipse！');
  assert.equal(I.incoming('Welcome to Eclipse!', '欢迎来到日食！', 'zh-CN'), null, 'an answer that lost the name is not used');
  assert.equal(I.incoming('Party', 'fiesta de baile', 'es'), 'Fiesta de baile', 'a label starts with a capital like the English one');
  assert.equal(I.incoming('Language', 'dil', 'tr'), 'Dil');
  assert.equal(I.incoming('Interface', 'interfaz', 'es'), 'Interfaz');
  assert.equal(I.incoming('Playlists', 'iPhone lists', 'es'), 'iPhone lists');
});

test('a filled-in translation is recognised again, also when the slots changed places', () => {
  assert.deepEqual(I.shape('{1} / {0}'), { form: '{0} / {1}', order: [1, 0], args: ['{1}', '{0}'] });
  assert.equal(I.shape('下载 MP3').form, I.shape('下载 MP{0}').form);
});

test('the word list loads before the translator', () => {
  const html = read('index.html');
  const a = html.indexOf('<script src="ui/i18n-words.js"></script>');
  assert.ok(a > 0 && a < html.indexOf('<script src="ui/i18n.js"></script>'));
});

test('labels that used to stay in the old language follow it', () => {
  const html = read('index.html');
  for (const id of ['playlists-sort-label', 'favorites-sort-label', 'albums-sort-label', 'artists-sort-label', 'playlist-sort-label', 'icon-pack-label', 'engine-api-label', 'word-source-label']) {
    assert.match(html, new RegExp(`id="${id}" data-i18n>`), id);
  }
  const js = read('modules/settings-ui.js');
  assert.match(js, /I18N\.text\(title, SETTINGS_CATS\[cat\]/);
  assert.match(js, /I18N\.text\(head, SETTINGS_CATS/);
  const names = /const SETTINGS_CATS = (\{.*\});/.exec(read('modules/player.js'));
  const cats = new Function(`return ${names[1]}`)();
  for (const m of html.matchAll(/settings-nav-btn[^>]*data-cat="([\w-]+)"/g)) assert.ok(cats[m[1]], m[1]);
  const home = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'mobile-ui.js'), 'utf8');
  assert.equal((home.match(/class="hero-(?:tag|title|subtitle)" data-i18n>/g) || []).length, 9);
});

// The build writes every non-English letter as \\uXXXX: a raw template would show those codes on the page.
test('the built word list says the same as the source', () => {
  const src = read('ui/i18n-words.js');
  assert.doesNotMatch(src, /String\.raw/);
  const built = require('esbuild').transformSync(src, { minifyWhitespace: true, charset: 'ascii', legalComments: 'none' }).code;
  const mod = { exports: {} };
  new Function('module', 'exports', 'window', built)(mod, mod.exports, undefined);
  assert.deepEqual(mod.exports.rows, W.rows);
  for (const list of Object.values(W.rows)) for (const row of list) assert.doesNotMatch(row.join(' '), /\\/);
});
