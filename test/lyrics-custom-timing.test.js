'use strict';
// S4b: custom lyrics light at their own time, not at the line before's time
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
function extractFn(name) {
  const m = new RegExp(`^([ ]*)function ${name}\\(`, 'm').exec(appSrc);
  if (!m) throw new Error(`Function ${name} not found`);
  const end = appSrc.indexOf(`\n${m[1]}}\n`, m.index);
  return appSrc.slice(m.index, end + m[1].length + 2);
}
function load(lines, isCustom) {
  const ctx = { state: { syncedLyrics: lines, isCustomLyrics: isCustom } };
  vm.createContext(ctx);
  vm.runInContext(extractFn('getLineStartTime') + extractFn('getLineEndTime'), ctx);
  return ctx;
}
const LINES = () => [{ time: 6, text: 'a' }, { time: 10, text: 'b' }, { time: -1, text: '' }, { time: 20, text: 'c' }];

test('custom lines start at their own time', () => {
  const c = load(LINES(), true);
  assert.deepEqual([0, 1, 2, 3].map(i => c.getLineStartTime(i)), [6, 10, -1, 20]);
});

test('custom and fetched lyrics time the same', () => {
  const a = load(LINES(), true), b = load(LINES(), false);
  for (let i = 0; i < 4; i++) {
    assert.equal(a.getLineStartTime(i), b.getLineStartTime(i));
    assert.equal(a.getLineEndTime(i), b.getLineEndTime(i));
  }
});

test('a line ends where the next timed line starts', () => {
  const c = load(LINES(), true);
  assert.equal(c.getLineEndTime(0), 10);
  assert.equal(c.getLineEndTime(1), 20);
  assert.equal(c.getLineEndTime(3), 24);
});

test('the whole-line shift is gone', () => {
  assert.doesNotMatch(appSrc, /CUSTOM_SHIFT_LEAD_SECONDS/);
});
