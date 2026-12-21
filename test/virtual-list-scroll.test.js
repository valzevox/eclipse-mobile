// Long track lists keep a window of rows on the page. Moving the window must change only the rows at its ends:
// wiping and rebuilding every row made phones stutter, and now and then stopped a drag (feedback 2026-12-17).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'modules', 'player.js'), 'utf8').replace(/\r\n/g, '\n');
const body = src.match(/function virtualSliceEdit\([\s\S]*?\n}\n/)[0];
const ctx = {};
vm.runInNewContext(`${body}; this.edit = virtualSliceEdit;`, ctx);
const edit = ctx.edit;

// plays the edit on a list of row indexes, the way renderChunk does on the page
function apply(rows, prevStart, prevEnd, start, end) {
  const e = edit(prevStart, prevEnd, start, end, rows.length);
  const range = ([a, b]) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
  if (e.full) return { rows: range([start, end]), e };
  let out = rows.slice(e.dropFront, rows.length - e.dropBack);
  out = [...range(e.addFront), ...out, ...range(e.addBack)];
  return { rows: out, e };
}

test('scrolling down drops rows above and adds rows below, keeping the rest', () => {
  const { rows, e } = apply(Array.from({ length: 45 }, (_, i) => i), 0, 45, 5, 50);
  assert.equal(e.full, false);
  assert.deepEqual(rows, Array.from({ length: 45 }, (_, i) => i + 5));
  assert.equal(e.dropFront, 5);
  assert.deepEqual(e.addBack, [45, 50]);
  assert.deepEqual(e.addFront, [5, 5]);
});

test('scrolling up adds rows above and drops rows below', () => {
  const start = Array.from({ length: 45 }, (_, i) => i + 20);
  const { rows, e } = apply(start, 20, 65, 10, 55);
  assert.equal(e.full, false);
  assert.deepEqual(rows, Array.from({ length: 45 }, (_, i) => i + 10));
});

test('a growing or shrinking window at the end of the list stays in order', () => {
  assert.deepEqual(apply([0, 1, 2, 3, 4], 0, 5, 0, 10).rows, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(apply([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0, 10, 0, 5).rows, [0, 1, 2, 3, 4]);
});

test('a jump far away, the first draw, or rows that no longer match start over', () => {
  assert.equal(edit(0, 45, 300, 345, 45).full, true);
  assert.equal(edit(-1, -1, 0, 45, 0).full, true);
  assert.equal(edit(0, 45, 5, 50, 1).full, true); // an empty hint or another render replaced the rows
});

test('renderChunk no longer clears every row on each move, and the list does not anchor the scroll', () => {
  const chunk = src.slice(src.indexOf('function renderChunk()'), src.indexOf('container._vScrollHandler = '));
  assert.match(chunk, /virtualSliceEdit\(/);
  assert.match(chunk, /if \(edit\.full\) \{\s*container\.innerHTML = '';/);
  assert.equal(chunk.split("container.innerHTML = ''").length - 1, 1);
  const css = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'mobile.css'), 'utf8');
  assert.match(css, /\.tracks-list\s*\{\s*overflow-anchor:\s*none;/);
});
