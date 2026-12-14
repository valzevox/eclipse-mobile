'use strict';
// S6: an artist matches by more than a shared first word; SyncLRC answers are checked
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
function extractFn(name) {
  const i = src.indexOf(`\nfunction ${name}(`);
  if (i < 0) throw new Error(`Function ${name} not found`);
  const end = src.indexOf('\n}\n', i);
  return src.slice(i, end + 3);
}
const ctx = {};
vm.createContext(ctx);
vm.runInContext(['normalizeLyricMeta', 'cleanLeadArtistForMatch', 'isStrictLyricMatch'].map(extractFn).join('\n'), ctx);
const m = (...a) => ctx.isStrictLyricMatch(...a);

test('the same first word alone is not the same artist', () => {
  assert.equal(m('Love Story', 'Taylor Swift', 'Love Story', 'Taylor Momsen'), false);
  assert.equal(m('Goodbye', 'Park Hyo Shin', 'Goodbye', 'Park Bom'), false);
});

test('real matches still pass', () => {
  assert.equal(m('Sóng Gió', 'ICM', 'Sóng Gió', 'K-ICM, Jack'), true);
  assert.equal(m('Goodbye', 'Park Hyo Shin', 'Goodbye', 'Park Hyo Shin'), true);
  assert.equal(m('Goodbye', 'Park Hyo Shin', 'Goodbye', 'Park Hyo-shin'), true);
});

test('SyncLRC: a named answer must be the song asked for, and the title alone is tried only when rare', () => {
  const i = src.indexOf('\nfunction fetchSyncLrc(');
  const body = src.slice(i, src.indexOf('\nfunction parseKaraokeToWords', i));
  assert.match(body, /if \(gotT && !isStrictLyricMatch\(t, a \|\| gotA, gotT, gotA\)\) return resPair\(null\);/);
  assert.match(body, /if \(!result && a && require\('\.\.\/shared\/lyrics-match'\)\.specific\(t\)\)/);
  const { specific } = require('../src/shared/lyrics-match');
  assert.equal(specific('Goodbye'), false);
  assert.equal(specific('Goodbye (안녕)'), false);
  assert.equal(specific('Someone Like You Tonight'), true);
});

test('two shared words are not enough when the names have more that differ', () => {
  assert.equal(m('Goodbye', 'Park Hyo Shin', 'Goodbye', 'Park Shin Hye'), false);
  assert.equal(m('Sóng Gió', 'ICM x JACK', 'Sóng Gió', 'K-ICM, Jack'), true);
});

test('a title listed in two scripts ("Thời Không Sai Lệch 错位时空") matches either half, not a remix or another song', () => {
  assert.equal(m('Thời Không Sai Lệch', 'Ngải Thần', 'thời không sai lệch 错位时空', 'ngải thần'), true);
  assert.equal(m('错位时空', 'Ngải Thần', 'thời không sai lệch 错位时空', 'ngải thần'), true);
  assert.equal(m('Thời Không Sai Lệch', 'Ngải Thần', 'thời không sai lệch 错位时空 remix', 'ngải thần'), false);
  assert.equal(m('Thời Không Sai Lệch', 'Ngải Thần', 'thời không sai lệch 错位时空', 'huyền thương xuan shang'), false);
  assert.equal(m('Ngải Thần', 'Thời Không Sai Lệch', 'thời không sai lệch 错位时空', 'ngải thần'), false);
});
