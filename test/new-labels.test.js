// The "New" labels (features/new-labels.js): gone for good once their feature was touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const N = require('../src/renderer/features/new-labels');
const P = require('../src/renderer/features/profiles-core');

const root = path.join(__dirname, '..', 'src', 'renderer');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : /\.(js|html)$/.test(d.name) ? [path.join(dir, d.name)] : []));

// a small page: every node knows its parent, whether it is an area and which label it is
function node(parent, { area = false, label = null } = {}) {
  const n = { parentElement: parent, area, label, kids: [] };
  n.closest = () => { for (let x = n; x; x = x.parentElement) if (x.area) return x; return null; };
  n.getAttribute = () => n.label;
  n.querySelectorAll = () => n.kids.flatMap((k) => [...(k.label ? [k] : []), ...k.querySelectorAll()]);
  if (parent) parent.kids.push(n);
  return n;
}

test('a tap uses up the label of its own row and of the section around it, not of the other rows', () => {
  const page = node(null);
  const section = node(page, { area: true });
  node(section, { label: 'sync' });
  const rowA = node(section, { area: true });
  node(rowA, { label: 'automix' });
  const buttonA = node(rowA);
  const rowB = node(section, { area: true });
  node(rowB, { label: 'canvas' });
  assert.deepEqual(N.touched(buttonA), ['automix', 'sync']);
  assert.deepEqual(N.touched(rowB), ['canvas', 'sync']);
  assert.deepEqual(N.touched(node(page)), []);
  assert.deepEqual(N.touched(null), []);
});

test('what was seen survives a broken value and only makes rules for plain names', () => {
  assert.deepEqual(N.readSeen(null), []);
  assert.deepEqual(N.readSeen('{oops'), []);
  assert.deepEqual(N.readSeen('["automix","automix",3,"x\\"]{}"]'), ['automix']);
  assert.equal(N.rules([]), '');
  assert.equal(N.rules(['automix', 'sync']), '[data-new="automix"],[data-new="sync"]{display:none!important}');
});

test('every New label in the app names its feature', () => {
  const names = [];
  for (const f of files(root)) {
    for (const [tag] of fs.readFileSync(f, 'utf8').matchAll(/<(?:span|i) class=\\?"(?:badge-new|eclipse-new-badge|sync-badge)\\?"[^>]*>/g)) {
      const name = /data-new=\\?"([a-z0-9-]+)\\?"/.exec(tag);
      assert.ok(name, `${path.basename(f)}: ${tag}`);
      names.push(name[1]);
    }
  }
  assert.ok(names.length > 15);
  // the import tile and the row in Settings are the same feature
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(twice, ['facebook']);
});

test('the script is loaded, and what was seen belongs to the device, not to a profile', () => {
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<script src="features\/new-labels\.js">/);
  assert.equal(P.isDevice('eclipse_new_seen'), true);
});
