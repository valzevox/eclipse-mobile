// Settings: every page of the list exists, every row belongs to one page. Audio: what a tile says.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const R = path.join(__dirname, '..', 'src', 'renderer');
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const page = (cat) => { const a = html.search(new RegExp(`<div class="settings-section"[^>]*data-cat="${cat}"`)); const b = html.indexOf('<div class="settings-section"', a + 10); return html.slice(a, b < 0 ? undefined : b); };

test('the list and the pages go together, in the order asked for', () => {
  const nav = html.slice(html.indexOf('id="settings-nav"'), html.indexOf('</nav>', html.indexOf('id="settings-nav"')));
  const cats = [...nav.matchAll(/data-cat="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(cats, ['integrations', 'tracks', 'lyrics', 'video', 'theme', 'interface', 'storage', 'performance', 'advanced', 'plugins', 'about']);
  for (const c of cats) assert.equal(html.split(`<div class="settings-section" data-cat="${c}"`).length + html.split(`id="settings-section-${c}" data-cat="${c}"`).length, 3, c);
});

test('rows stand on the page their name promises', () => {
  for (const [cat, ids] of Object.entries({
    video: ['btn-canvas-bg', 'btn-canvas-wifi'], tracks: ['shuffle-style-dropdown'], theme: ['btn-holiday-theme'], interface: ['btn-no-hand-cursor'],
  })) for (const id of ids) assert.ok(page(cat).includes(`id="${id}"`), `${id} on ${cat}`);
  assert.equal(new Set([...html.matchAll(/data-group="([\w-]+)"/g)].map((m) => m[1])).size, [...html.matchAll(/data-group="([\w-]+)"/g)].length, 'a group twice');
});

test('a tile tells what is on', () => {
  const src = fs.readFileSync(path.join(R, 'modules', 'audio-page.js'), 'utf8').replace(/\r\n/g, '\n');
  const tile = new Function(`${/function audioTileState[\s\S]*?\n\}/.exec(src)[0]}; return audioTileState;`)();
  const off = { hq: false, normalize: false, speed: 1, pitch: 0, fx: 'No effect', eq: false, sleep: false, part: false, forever: false, times: 1 };
  for (const n of ['enhance', 'effects', 'eq', 'sleep', 'loop']) assert.deepEqual(tile(n, off), ['Off'], n);
  assert.deepEqual(tile('tempo', off), ['Normal']);
  assert.deepEqual(tile('tempo', { ...off, speed: 1.25 }), ['1.25x']);
  assert.deepEqual(tile('tempo', { ...off, pitch: 2 }), ['+{0} st', 2]);
  assert.deepEqual(tile('tempo', { ...off, pitch: -3 }), ['{0} st', -3]);
  assert.deepEqual(tile('enhance', { ...off, hq: true, normalize: true }), ['{0} on', 2]);
  assert.deepEqual(tile('effects', { ...off, fx: '' }), ['On']);
  assert.deepEqual(tile('loop', { ...off, times: 3 }), ['{0} times', 3]);
  assert.deepEqual(tile('loop', { ...off, forever: true, part: true }), ['One part']);
});
