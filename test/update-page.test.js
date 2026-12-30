'use strict';
// The update page shows the whole description of a release, not only the short notes of latest.json.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const src = read('src', 'renderer', 'ui', 'update-notifier.js');
const cut = (re) => { const m = re.exec(src); assert.ok(m, String(re)); return m[0]; };
const render = new Function(cut(/function renderMarkdown\(md\) \{[\s\S]*?\n {2}\}\n/) + 'return renderMarkdown')();
const makeFetch = (fetch) => new Function('REPO', 'fetch', cut(/const fullNotes = \{\};[\s\S]*?\n {2}\}\n/) + 'return fetchFullNotes')('o/r', fetch);

test('nothing of the description is left out', () => {
  const html = render('# T\n## A\ntext\n1. one\n2. two\n- dot ([`abc1234`](https://x.y/c))\n\n| File | SHA |\n|---|---|\n| `a.apk` | `ff00` |\n\n<details>\n<summary>Build (2)</summary>\n\n- inside\n\n</details>\n```\ncode <b>\n```');
  for (const want of ['<h2>T</h2>', '<h3>A</h3>', '<p>text</p>', '>1.</span>', '>2.</span>', 'abc1234', 'a.apk', 'ff00', '<h4>Build (2)</h4>', 'inside', 'code &lt;b&gt;']) assert.ok(html.includes(want), want);
  assert.doesNotMatch(html, /details|summary|\|---|SHA/);
});

test('markup in a description stays text', () => {
  assert.doesNotMatch(render('<summary><img src=x onerror=alert(1)></summary>\n| <script> | b |\n|---|---|\n| <script>1</script> | c |'), /<img|<script/);
});

test('the full description is asked for once per version, and a failure keeps the short notes', async () => {
  const asked = [];
  const get = makeFetch(async (u) => { asked.push(u); return { ok: true, json: async () => ({ body: ' all of it ' }) }; });
  assert.equal(await get('1.3.0'), 'all of it');
  assert.equal(await get('1.3.0'), 'all of it');
  assert.deepEqual(asked, ['https://api.github.com/repos/o/r/releases/tags/v1.3.0']);
  assert.equal(await get('../x'), '');
  assert.equal(await makeFetch(async () => ({ ok: false }))('1.3.0'), '');
  assert.equal(await makeFetch(async () => { throw new Error('offline'); })('1.3.0'), '');
});

test('the page fills the screen and only the description scrolls', () => {
  const css = read('mobile', 'mobile.css');
  assert.match(css, /\.upd-notes \{ flex: 1; min-height: 0; overflow-y: auto;/);
  assert.doesNotMatch(src, /max-height:48vh/);
  assert.match(css, /\.upd-buttons button \{[^}]*min-height: 48px/);
  assert.match(read('mobile', 'bridge.js'), /getElementById\('eclipse-update-modal'\)/);
});
