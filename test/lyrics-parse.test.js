'use strict';
// S3: the LRC text the server returns is read fully: several times on one line, info tags, [offset:]
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
function extractFn(name, src) {
  const m = new RegExp(`^([ ]*)(?:async )?function ${name}\\(`, 'm').exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  const end = src.indexOf(`\n${m[1]}}\n`, m.index);
  return src.slice(m.index, end + m[1].length + 2);
}
const ctx = { window: { EclipseLyricsSources: require('../lyrics-sources') } };
vm.createContext(ctx);
vm.runInContext(extractFn('parseLrcText', appSrc), ctx);
const parse = (s) => JSON.parse(JSON.stringify(ctx.parseLrcText(s)));
const times = (r) => r.map((l) => l.time);
const texts = (r) => r.map((l) => l.text);

test('a line with several times is shown at each of them, in time order', () => {
  const r = parse('[00:10.00]Verse\n[00:20.00][01:20.00]Chorus\n[00:40.00]Bridge');
  assert.deepEqual(times(r), [10, 20, 40, 80]);
  assert.deepEqual(texts(r), ['Verse', 'Chorus', 'Bridge', 'Chorus']);
});

test('info tags are not shown as lyrics', () => {
  const r = parse('[ti:Song Title]\n[ar:Artist]\n[al:Album]\n[by:someone]\n[length: 04:12]\n[re:tool]\n[ve:1.0]\n[00:05.00]First line');
  assert.deepEqual(texts(r), ['First line']);
});

test('[offset:] is applied: positive shows the lines earlier, never before 0', () => {
  const r = parse('[offset:+500]\n[00:00.20]Zero\n[00:10.00]Ten');
  assert.deepEqual(times(r), [0, 9.5]);
  const n = parse('[offset:-1000]\n[00:10.00]Ten');
  assert.deepEqual(times(n), [11]);
});

test('[offset:] moves word times too', () => {
  const r = parse('[offset:1000]\n[00:10.00]<00:10.00>Hello <00:10.50>world');
  assert.deepEqual(r[0].words.map((w) => w.start), [9, 9.5]);
  assert.equal(r[0].text, 'Hello world');
});

test('Windows line endings and minutes over 99 are read', () => {
  const r = parse('[00:01.00]One\r\n[100:00.00]Long');
  assert.deepEqual(times(r), [1, 6000]);
  assert.deepEqual(texts(r), ['One', 'Long']);
});

test('plain lyrics stay plain, in their order', () => {
  const r = parse('Line one\n\nLine two');
  assert.deepEqual(times(r), [-1, -1]);
  assert.deepEqual(texts(r), ['Line one', 'Line two']);
});

test('timed lines with no text are skipped, a single time keeps its word timing', () => {
  const r = parse('[00:01.00]\n[00:02.00]<00:02.00>A <00:02.40>B');
  assert.equal(r.length, 1);
  assert.equal(r[0].words.length, 2);
});

test('loadSyncedLyrics uses parseLrcText', () => {
  assert.match(extractFn('loadSyncedLyrics', appSrc), /const parsed = parseLrcText\(data\.lyrics\);/);
});

test('credits at the top ("作词 : 周仁") are not shown as sung lines; a colon later in the lyrics stays', () => {
  const r = parse('[00:00.00]作词 : 周仁\n[00:01.00]作曲 : 张博文\n[00:02.00]编曲：某人\n[00:15.00]填不满半排观众的电影\n[00:30.00]曲: 这句其实是歌词');
  assert.deepEqual(texts(r), ['填不满半排观众的电影', '曲: 这句其实是歌词']);
  // only credits: nothing is dropped
  assert.equal(parse('[00:00.00]作词 : 周仁').length, 1);
});
