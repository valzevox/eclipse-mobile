'use strict';
// Lists on the phone sometimes stopped scrolling: after a row was moved (hold + drag), the "dragging" flag stayed
// on, and the touchmove guard then blocked scrolling for touches that began on a button or between rows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function extract(name) {
  const i = src.indexOf(`function ${name}(`);
  let d = 0, j = src.indexOf(') {', i) + 2;
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
}

function fakeEl(tag, props = {}) {
  const l = {};
  const el = {
    tag, listeners: l, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    offsetTop: 0, offsetHeight: 64, parentElement: null,
    addEventListener(t, fn) { (l[t] = l[t] || []).push(fn); },
    removeEventListener(t, fn) { l[t] = (l[t] || []).filter((f) => f !== fn); },
    fire(t, e) { (l[t] || []).forEach((fn) => fn(e)); },
    closest(sel) { return props.closest ? props.closest(sel) : null; },
    querySelectorAll() { return props.rows ? props.rows() : []; },
    querySelector() { return null; },
    setPointerCapture() {}, hasPointerCapture() { return false }, releasePointerCapture() {},
    after() {}, before() {}, getBoundingClientRect() { return { top: -1000, bottom: 5000 }; },
    ...props.extra,
  };
  return el;
}

test('after a row is moved, a touch that starts on a button or between rows scrolls the list', async () => {
  const win = fakeEl('window');
  const rows = [];
  const container = fakeEl('div', { rows: () => rows, closest: () => null });
  for (let i = 0; i < 3; i++) {
    const r = fakeEl('row', { closest: (sel) => (/button/.test(sel) ? null : r) });
    r.parentElement = container; r.offsetTop = i * 64; r.dataset.trackIndex = String(i);
    rows.push(r);
  }
  const button = fakeEl('button', { closest: (sel) => (/button/.test(sel) ? button : rows[0]) });
  const ctx = { window: win, TOUCH_HOLD_MS: 10, setTimeout, clearTimeout, setInterval, clearInterval, Number, Math, Array, String };
  vm.createContext(ctx);
  vm.runInContext(extract('initListReordering'), ctx);
  ctx.initListReordering({ container, itemSelector: '.track-row', setOrder() {} });

  // hold row 0, drag it down, release
  container.fire('pointerdown', { button: 0, target: rows[0], clientX: 0, clientY: 10, pointerId: 1, pointerType: 'touch' });
  await new Promise((r) => setTimeout(r, 30));
  win.fire('pointermove', { clientX: 0, clientY: 90, pointerId: 1 });
  let blocked = false;
  container.fire('touchmove', { preventDefault() { blocked = true; } });
  assert.equal(blocked, true, 'while a row is held the list does not scroll');
  win.fire('pointerup', { clientX: 0, clientY: 90, pointerId: 1, type: 'pointerup' });
  await new Promise((r) => setTimeout(r, 300));

  // next touch starts on a button inside a row (the reorder ignores it): the list must scroll
  container.fire('pointerdown', { button: 0, target: button, clientX: 0, clientY: 10, pointerId: 2, pointerType: 'touch' });
  blocked = false;
  container.fire('touchmove', { preventDefault() { blocked = true; } });
  assert.equal(blocked, false, 'scrolling is not blocked after the drag ended');
});

test('long lists use the measured row height, not a fixed 64px', () => {
  const body = extract('renderTracks');
  assert.match(body, /container\._rowH = step;/);
  assert.match(body, /let itemHeight = container\._rowH \|\| 64;/);
});

test('the Now Playing sheet also ends its drag on touchcancel', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'mobile-ui.js'), 'utf8');
  assert.match(ui, /panel\.addEventListener\('touchcancel', endPanelDrag\)/);
});
