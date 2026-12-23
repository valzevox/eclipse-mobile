'use strict';
// Rows with covers that never loaded used to stay in memory for good (mobile/lazy-images.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createLazyImages } = require('../mobile/lazy-images.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '');
const img = (src, o = {}) => ({
  nodeType: 1, tagName: 'IMG', isConnected: false, complete: false, attrs: { src }, ...o,
  getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
  removeAttribute(k) { delete this.attrs[k]; if (k === 'src') delete this.__eclipseSrc; },
  set src(v) { this.attrs.src = v; },
});
const row = (...pics) => ({ nodeType: 1, tagName: 'DIV', querySelectorAll: () => pics });

function setup() {
  const timers = [];
  const lazy = createLazyImages({ setTimer: (f) => timers.push(f) });
  return { lazy, timers, run: () => timers.splice(0).forEach((f) => f()) };
}

test('a cover still waiting to load lets go of its row once the row is gone', () => {
  const { lazy, timers, run } = setup();
  const waiting = img('a.jpg');
  const loaded = img('b.jpg', { complete: true });
  lazy.removed(row(waiting, loaded));
  lazy.removed(row(img('c.jpg')));
  assert.equal(timers.length, 1);
  run();
  assert.equal(waiting.getAttribute('src'), null);
  assert.equal(loaded.getAttribute('src'), 'b.jpg');
});

test('a row that was only moved keeps its covers, one that comes back later gets them back', () => {
  const { lazy, run } = setup();
  const moved = img('a.jpg');
  lazy.removed(row(moved));
  moved.isConnected = true;
  run();
  assert.equal(moved.getAttribute('src'), 'a.jpg');

  const back = img('blob:real', { __eclipseSrc: 'http://127.0.0.1/api/local-cover' });
  lazy.removed(back);
  run();
  assert.equal(back.getAttribute('src'), null);
  lazy.added(row(back));
  assert.equal(back.getAttribute('src'), 'http://127.0.0.1/api/local-cover');
});

test('text nodes are ignored and the page watcher uses it', () => {
  const { lazy, timers } = setup();
  lazy.removed({ nodeType: 3 });
  lazy.added({ nodeType: 3 });
  assert.equal(timers.length, 0);
  assert.match(read('mobile/bridge.js'), /m\.removedNodes\.forEach\(lazyImages\.removed\); m\.addedNodes\.forEach\(lazyImages\.added\)/);
});

test('page animations do not hold their end, closed dialogs hold no layers', () => {
  const css = read('src/renderer/styles.css');
  assert.doesNotMatch(css, /animation: m3ContainerOpen [^;]*\bboth\b/);
  assert.match(css, /\.modal-backdrop:not\(\.visible\)[^{]*\{\s*will-change: auto;/);
});
