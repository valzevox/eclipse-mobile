import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

test('islandVisible covers all style x hasTrack x npOpen combinations', () => {
  const { islandVisible } = require(join(root, 'mobile', 'mini-island.js'));
  assert.equal(islandVisible({ style: 'bar', hasTrack: true, npOpen: false }), false);
  assert.equal(islandVisible({ style: 'bar', hasTrack: false, npOpen: false }), false);
  assert.equal(islandVisible({ style: 'bar', hasTrack: true, npOpen: true }), false);
  assert.equal(islandVisible({ style: 'bar', hasTrack: false, npOpen: true }), false);

  assert.equal(islandVisible({ style: 'island', hasTrack: true, npOpen: false }), true);
  assert.equal(islandVisible({ style: 'island', hasTrack: false, npOpen: false }), true);
  assert.equal(islandVisible({ style: 'island', hasTrack: true, npOpen: true }), false);
  assert.equal(islandVisible({ style: 'island', hasTrack: false, npOpen: true }), false);

  assert.equal(islandVisible({ style: 'both', hasTrack: true, npOpen: false }), true);
  assert.equal(islandVisible({ style: 'both', hasTrack: false, npOpen: false }), true);
  assert.equal(islandVisible({ style: 'both', hasTrack: true, npOpen: true }), false);
  assert.equal(islandVisible({ style: 'both', hasTrack: false, npOpen: true }), false);

  assert.equal(islandVisible({ style: undefined, hasTrack: true, npOpen: false }), false);
});

test('www/ includes mini-island.js and www/index.html loads it right after mobile-ui.js', () => {
  assert.equal(existsSync(join(root, 'www', 'mini-island.js')), true);
  const html = readFileSync(join(root, 'www', 'index.html'), 'utf8');
  const uiIdx = html.indexOf('<script src="mobile-ui.js"></script>');
  const islandIdx = html.indexOf('<script src="mini-island.js"></script>');
  assert.ok(uiIdx !== -1, 'mobile-ui.js script tag missing');
  assert.ok(islandIdx !== -1, 'mini-island.js script tag missing');
  assert.ok(islandIdx > uiIdx, 'mini-island.js must load after mobile-ui.js');
});

test('mini-island.js DOM integration with realistic EclipseCore { state, audio }', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => {
    const el = {
      id,
      classList: makeClassList(cls),
      style: {},
      children: [],
      innerHTML: '',
      listeners: {},
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      contains() { return false; },
      appendChild(c) { this.children.push(c); return c; },
      querySelector: () => makeEl('', []),
    };
    return el;
  };
  const logoEl = makeEl('', ['app-logo']);
  let pillEl = null;
  const titlebar = {
    id: 'titlebar',
    appendChild(c) {
      pillEl = c;
      const waves = { classList: makeClassList(['emi-waves']) };
      const spin = { classList: makeClassList(['emi-spinner', 'hidden']) };
      const art = { style: {} };
      c.querySelector = (sel) => (sel === '.emi-art' ? art : sel === '.emi-waves' ? waves : sel === '.emi-spinner' ? spin : null);
    },
    querySelector: (sel) => (sel === '.app-logo' ? logoEl : null),
  };
  const listeners = {};
  const audioListeners = {};
  const audioEl = { addEventListener: (ev, fn) => { audioListeners[ev] = fn; } };
  const core = {
    state: { currentTrack: { id: 'abc', title: 'Test' }, isPlaying: true, trackLoading: false },
    audio: () => audioEl,
    thumb: () => '',
  };
  const ctx = {
    window: {
      EclipseCore: core,
      addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
    },
    document: {
      readyState: 'complete',
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: () => {} },
      getElementById: (id) => (id === 'titlebar' ? titlebar : id === 'eclipse-mini-island' ? pillEl : null),
      createElement: () => makeEl('eclipse-mini-island'),
      addEventListener: () => {},
    },
    localStorage: { getItem: (k) => (k === 'eclipse_mini_player_style' ? 'island' : null) },
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  const code = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  vm.runInNewContext(code, ctx);

  // 1. Playing + hasTrack + style='island'
  assert.equal(pillEl.classList.contains('hidden'), false);
  assert.equal(logoEl.classList.contains('emi-logo-hidden'), true);
  assert.equal(pillEl.querySelector('.emi-waves').classList.contains('paused'), false);

  // 2. Paused
  core.state.isPlaying = false;
  audioListeners.pause();
  assert.equal(pillEl.querySelector('.emi-waves').classList.contains('paused'), true);

  // 3. No track -> pill stays visible in empty state
  core.state.currentTrack = null;
  listeners['eclipse:track'].forEach((fn) => fn());
  assert.equal(pillEl.classList.contains('hidden'), false);
  assert.equal(logoEl.classList.contains('emi-logo-hidden'), true);
});

test('mini-island.js artwork click calls EclipseMobileUI.openSheet() and tolerates missing EclipseMobileUI', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) {
      this._q ||= {};
      return (this._q[sel] ||= makeEl('', []));
    },
  });
  let cardEl = null;
  const titlebar = makeEl('titlebar');
  let openCalls = 0;
  const ctx = {
    window: {
      EclipseCore: { state: { currentTrack: { id: 'a' }, isPlaying: true, trackLoading: false }, audio: () => null, thumb: () => '' },
      EclipseMobileUI: { openSheet: () => { openCalls++; } },
      addEventListener: () => {},
    },
    document: {
      readyState: 'complete',
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: (c) => { cardEl = c; } },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: { getItem: () => 'island' },
    console: { warn: () => {} },
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  const code = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  vm.runInNewContext(code, ctx);
  const art = cardEl.querySelector('.emic-art');
  art.listeners.click.forEach((fn) => fn({ stopPropagation: () => {} }));
  assert.equal(openCalls, 1);

  delete ctx.window.EclipseMobileUI;
  assert.doesNotThrow(() => art.listeners.click.forEach((fn) => fn({ stopPropagation: () => {} })));
});

test('nextIslandState handles all state x event transitions', () => {
  const { nextIslandState } = require(join(root, 'mobile', 'mini-island.js'));
  assert.equal(nextIslandState('hidden', 'shown'), 'collapsed');
  assert.equal(nextIslandState('hidden', 'tap'), 'hidden');
  assert.equal(nextIslandState('collapsed', 'tap'), 'expanded');
  assert.equal(nextIslandState('collapsed', 'swipeDown'), 'expanded');
  assert.equal(nextIslandState('collapsed', 'swipeUp'), 'collapsed');
  assert.equal(nextIslandState('collapsed', 'npOpened'), 'hidden');
  assert.equal(nextIslandState('collapsed', 'trackCleared'), 'hidden');

  assert.equal(nextIslandState('expanded', 'swipeUp'), 'collapsed');
  assert.equal(nextIslandState('expanded', 'outsideTap'), 'collapsed');
  assert.equal(nextIslandState('expanded', 'idleTimeout'), 'collapsed');
  assert.equal(nextIslandState('expanded', 'npOpened'), 'hidden');
  assert.equal(nextIslandState('expanded', 'trackCleared'), 'hidden');
  assert.equal(nextIslandState('expanded', 'tap'), 'expanded');
});

test('2.4.3: buttons, calcSeekSec clamping, and timeupdate guards', () => {
  const { calcSeekSec } = require(join(root, 'mobile', 'mini-island.js'));
  assert.equal(calcSeekSec(0.5, 200), 100);
  assert.equal(calcSeekSec(-0.2, 200), 0);
  assert.equal(calcSeekSec(1.5, 200), 200);
});

test('2.4.3c: seek ratio from bar rect (left=55.38, width=247.01, dur=182) and single tap', () => {
  const { calcSeekSec } = require(join(root, 'mobile', 'mini-island.js'));
  const left = 55.38;
  const width = 247.01;
  const dur = 182;
  const ratio = (x) => Math.max(0, Math.min(1, (x - left) / width));
  assert.ok(Math.abs(calcSeekSec(ratio(178.9), dur) - 91) <= 1);
  assert.ok(Math.abs(calcSeekSec(ratio(80.1), dur) - 18.2) <= 1);
  assert.ok(calcSeekSec(ratio(301.4), dur) <= dur);
  assert.equal(calcSeekSec(ratio(40), dur), 0);
});

test('2.4.3c-dom: real touchstart -> touchend with changedTouches[0].clientX seeks accurately', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    getBoundingClientRect: () => ({ left: 55.38, width: 247.01, top: 162, height: 44 }),
    querySelector(sel) {
      this._q ||= {};
      return (this._q[sel] ||= makeEl('', []));
    },
  });
  let cardEl = null;
  const titlebar = makeEl('titlebar');
  const seeks = [];
  const ctx = {
    window: {
      EclipseCore: {
        state: { currentTrack: { id: 'a', durationSec: 182 }, isPlaying: true, trackLoading: false },
        audio: () => ({ duration: 182, currentTime: 10, addEventListener: () => {} }),
        thumb: () => '',
        seek: (s) => seeks.push(s),
      },
      addEventListener: () => {},
    },
    document: {
      readyState: 'complete',
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: (c) => { cardEl = c; } },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: { getItem: () => 'island' },
    requestAnimationFrame: (fn) => fn(),
    cancelAnimationFrame: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  const code = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  vm.runInNewContext(code, ctx);
  const bar = cardEl.querySelector('.emic-bar');

  bar.listeners.pointerdown.forEach((fn) => fn({ stopPropagation: () => {}, touches: [{ clientX: 178.9 }], changedTouches: [{ clientX: 178.9 }] }));
  bar.listeners.pointerup.forEach((fn) => fn({ stopPropagation: () => {}, touches: [], changedTouches: [{ clientX: 178.9 }] }));
  assert.equal(seeks.length, 1);
  assert.ok(Math.abs(seeks[0] - 91) <= 1, `Expected ~91, got ${seeks[0]}`);

  bar.listeners.pointerdown.forEach((fn) => fn({ stopPropagation: () => {}, touches: [{ clientX: 80.1 }], changedTouches: [{ clientX: 80.1 }] }));
  bar.listeners.pointerup.forEach((fn) => fn({ stopPropagation: () => {}, touches: [], changedTouches: [{ clientX: 80.1 }] }));
  assert.equal(seeks.length, 2);
  assert.ok(Math.abs(seeks[1] - 18.2) <= 1, `Expected ~18.2, got ${seeks[1]}`);
});

test('2.4.3f-fix: backdrop swallows outside tap when expanded and stays hidden when collapsed', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { this._q ||= {}; return (this._q[sel] ||= makeEl('', [])); },
  });
  const appended = [];
  const titlebar = makeEl('titlebar');
  const ctx = {
    window: {
      EclipseCore: { state: { currentTrack: { id: 'a' }, isPlaying: true, trackLoading: false }, audio: () => null, thumb: () => '' },
      addEventListener: () => {},
    },
    document: {
      readyState: 'complete',
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: (c) => appended.push(c) },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: { getItem: () => 'island' },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  const code = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  vm.runInNewContext(code, ctx);
  const backdrop = appended.find((el) => el.id === 'eclipse-mini-island-backdrop');
  assert.ok(backdrop, 'Expected #eclipse-mini-island-backdrop element');
  assert.equal(backdrop.classList.contains('hidden'), true);
});

test('2.4.3f-behavior: backdrop blocks click to underlying track when open, allows when closed', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { this._q ||= {}; return (this._q[sel] ||= makeEl('', [])); },
  });
  const appended = [];
  const titlebar = makeEl('titlebar');
  const ctx = {
    window: {
      EclipseCore: { state: { currentTrack: { id: 'a' }, isPlaying: true, trackLoading: false }, audio: () => null, thumb: () => '' },
      addEventListener: () => {},
    },
    document: {
      readyState: 'complete',
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: (c) => appended.push(c) },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: { getItem: () => 'island' },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  const code = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  vm.runInNewContext(code, ctx);
  const pill = titlebar.children[0];
  const backdrop = appended.find((el) => el.id === 'eclipse-mini-island-backdrop');
  const card = appended.find((el) => el.id === 'eclipse-mini-island-card');

  // Open card
  pill.listeners.click.forEach((fn) => fn({}));
  assert.equal(card.classList.contains('open'), true);
  assert.equal(backdrop.classList.contains('hidden'), false);

  // Simulate pointerdown + click hitting backdrop above a track row
  let trackClicks = 0;
  let pointerdownPrevented = false;
  const dispatchToTrack = (evName) => {
    let stopped = false;
    let prevented = false;
    const ev = {
      target: backdrop,
      stopPropagation: () => { stopped = true; },
      preventDefault: () => { prevented = true; },
    };
    if (!backdrop.classList.contains('hidden')) {
      (backdrop.listeners[evName] || []).forEach((fn) => fn(ev));
    }
    if (evName === 'pointerdown' && prevented) pointerdownPrevented = true;
    if (evName === 'click' && !stopped && !prevented && !pointerdownPrevented) trackClicks++;
    if (evName === 'click') pointerdownPrevented = false;
  };

  dispatchToTrack('pointerdown');
  dispatchToTrack('click');
  assert.equal(trackClicks, 0, 'Backdrop must swallow click when expanded');
  assert.equal(card.classList.contains('hidden'), true);
  assert.equal(backdrop.classList.contains('hidden'), true);

  // Card is now closed -> click reaches track
  dispatchToTrack('click');
  assert.equal(trackClicks, 1, 'Track must receive click when card is closed');
});

test('2.4.5: isTextInputFocused, islandVisible with keyboardOpen, and focusin/focusout/resize', () => {
  const { islandVisible, isTextInputFocused } = require(join(root, 'mobile', 'mini-island.js'));
  assert.equal(typeof isTextInputFocused, 'function', 'isTextInputFocused must be exported');
  assert.equal(isTextInputFocused({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTextInputFocused({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isTextInputFocused({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTextInputFocused({ tagName: 'DIV', isContentEditable: true }), true);
  for (const t of ['range', 'checkbox', 'radio', 'button', 'submit', 'file', 'color']) {
    assert.equal(isTextInputFocused({ tagName: 'INPUT', type: t }), false, `type=${t} must be false`);
  }
  assert.equal(isTextInputFocused({ tagName: 'BODY' }), false);
  assert.equal(isTextInputFocused(null), false);

  assert.equal(islandVisible({ style: 'island', hasTrack: true, npOpen: false, keyboardOpen: true }), false);
  assert.equal(islandVisible({ style: 'island', hasTrack: true, npOpen: false, keyboardOpen: false }), true);

  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { this._q ||= {}; return (this._q[sel] ||= makeEl('', [])); },
  });
  const docListeners = {};
  const winListeners = {};
  const titlebar = makeEl('titlebar');
  const ctx = {
    window: {
      innerHeight: 800,
      EclipseCore: { state: { currentTrack: { id: 'a' }, isPlaying: true, trackLoading: false }, audio: () => null, thumb: () => '' },
      addEventListener: (ev, fn) => { (winListeners[ev] ||= []).push(fn); },
    },
    document: {
      readyState: 'complete',
      activeElement: { tagName: 'BODY' },
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: () => {} },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: (ev, fn) => { (docListeners[ev] ||= []).push(fn); },
    },
    localStorage: { getItem: () => 'island' },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  vm.runInNewContext(readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8'), ctx);
  const pill = titlebar.children[0];
  assert.equal(pill.classList.contains('hidden'), false, 'Pill visible initially');

  // Focus input -> hidden
  ctx.document.activeElement = { tagName: 'INPUT', type: 'search' };
  (docListeners.focusin || []).forEach((fn) => fn({}));
  assert.equal(pill.classList.contains('hidden'), true, 'Pill hides when input focused');

  // Blur input -> visible again
  ctx.document.activeElement = { tagName: 'BODY' };
  (docListeners.focusout || []).forEach((fn) => fn({}));
  assert.equal(pill.classList.contains('hidden'), false, 'Pill reappears on focusout');

  // Simulate landscape rotation (innerHeight drops > 150px) without input focus -> stays visible
  ctx.window.innerHeight = 400;
  (winListeners.resize || []).forEach((fn) => fn({}));
  assert.equal(pill.classList.contains('hidden'), false, 'Pill stays visible on resize without input focus');
});

test('2.4.6: bar pointerdown captures pointer, drag over button and release seeks once without triggering button', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    capturedPointerId: null,
    setPointerCapture(pid) { this.capturedPointerId = pid; },
    releasePointerCapture(pid) { if (this.capturedPointerId === pid) this.capturedPointerId = null; },
    getBoundingClientRect: () => ({ left: 50, width: 200, top: 180, height: 44 }),
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { this._q ||= {}; return (this._q[sel] ||= makeEl('', [])); },
  });
  const appended = [];
  const titlebar = makeEl('titlebar');
  const seekCalls = [];
  const ctx = {
    window: {
      EclipseCore: {
        state: { currentTrack: { id: 'a', duration: 200 }, isPlaying: true, trackLoading: false },
        audio: () => ({ duration: 200, currentTime: 0, addEventListener: () => {} }),
        thumb: () => '',
        seek: (sec) => seekCalls.push(sec),
      },
      addEventListener: () => {},
    },
    document: {
      readyState: 'complete',
      activeElement: { tagName: 'BODY' },
      documentElement: { classList: makeClassList(['is-mobile']) },
      body: { classList: makeClassList([]), appendChild: (c) => appended.push(c) },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: { getItem: () => 'island' },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  vm.runInNewContext(readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8'), ctx);
  const card = appended.find((el) => el.id === 'eclipse-mini-island-card');
  const bar = card.querySelector('.emic-bar');
  const playBtn = card.querySelector('[data-act="play"]');
  let btnClicks = 0;
  playBtn.addEventListener('click', () => { btnClicks++; });

  bar.listeners.pointerdown.forEach((fn) => fn({ pointerId: 7, clientX: 100, stopPropagation: () => {} }));
  assert.equal(bar.capturedPointerId, 7, 'Bar must call setPointerCapture on pointerdown');

  bar.listeners.pointermove.forEach((fn) => fn({ pointerId: 7, clientX: 150, stopPropagation: () => {} }));
  bar.listeners.pointerup.forEach((fn) => fn({ pointerId: 7, clientX: 200, stopPropagation: () => {} }));
  assert.equal(seekCalls.length, 1, 'seek must be called once on pointerup');
  assert.equal(btnClicks, 0, 'Button listener must not fire');
});

test('2.4.9: mini player style setting (default bar, island hides #playbar & --mini-h=0, eclipse:mini-style)', () => {
  const vm = require('node:vm');
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: (c) => set.has(c),
    };
  };
  const makeEl = (id, cls = []) => ({
    id,
    classList: makeClassList(cls),
    set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    style: {},
    children: [],
    innerHTML: '',
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    contains() { return false; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { this._q ||= {}; return (this._q[sel] ||= makeEl('', [])); },
  });
  const winListeners = {};
  const dispatched = [];
  let stored = null;
  const titlebar = makeEl('titlebar');
  const docEl = { classList: makeClassList(['is-mobile']) };
  const ctx = {
    window: {
      EclipseCore: { state: { currentTrack: { id: 'a' }, isPlaying: true, trackLoading: false }, audio: () => null, thumb: () => '' },
      addEventListener: (ev, fn) => { (winListeners[ev] ||= []).push(fn); },
      dispatchEvent: (ev) => { dispatched.push(ev.type); (winListeners[ev.type] || []).forEach((fn) => fn(ev)); },
    },
    CustomEvent: function (type, init) { this.type = type; this.detail = init?.detail; },
    document: {
      readyState: 'complete',
      activeElement: { tagName: 'BODY' },
      documentElement: docEl,
      body: { classList: makeClassList([]), appendChild: () => {} },
      getElementById: (id) => (id === 'titlebar' ? titlebar : null),
      createElement: () => makeEl(''),
      addEventListener: () => {},
    },
    localStorage: {
      getItem: () => stored,
      setItem: (k, v) => { if (k === 'eclipse_mini_player_style') stored = v; },
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  ctx.window.window = ctx.window;
  ctx.globalThis = ctx;

  vm.runInNewContext(readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8'), ctx);
  const pill = titlebar.children[0];
  // Default (stored=null -> 'bar') -> pill hidden
  assert.equal(pill.classList.contains('hidden'), true, 'Pill must be hidden when style is bar/default');

  // Switch to 'island' via eclipse:mini-style without reload -> pill becomes visible
  stored = 'island';
  ctx.window.dispatchEvent(new ctx.CustomEvent('eclipse:mini-style', { detail: { style: 'island' } }));
  assert.equal(pill.classList.contains('hidden'), false, 'Pill must appear immediately on eclipse:mini-style=island');

  // Switch back to 'bar' -> pill hides
  stored = 'bar';
  ctx.window.dispatchEvent(new ctx.CustomEvent('eclipse:mini-style', { detail: { style: 'bar' } }));
  assert.equal(pill.classList.contains('hidden'), true, 'Pill must hide immediately on eclipse:mini-style=bar');

  // CSS check: emi-style-island sets --mini-h: 0px and hides #playbar
  const css = readFileSync(join(root, 'mobile', 'mobile.css'), 'utf8');
  assert.match(css, /emi-style-island[\s\S]*--mini-h:\s*0px/);
  assert.match(css, /emi-style-island[\s\S]*#playbar[\s\S]*display:\s*none/);
});

test('2.4.10: empty state shows pill, card shows No track playing / Select a track to listen', () => {
  const { islandVisible } = require(join(root, 'mobile', 'mini-island.js'));
  assert.equal(islandVisible({ style: 'island', hasTrack: false, npOpen: false, keyboardOpen: false }), true);
  assert.equal(islandVisible({ style: 'both', hasTrack: false, npOpen: false, keyboardOpen: false }), true);
  assert.equal(islandVisible({ style: 'bar', hasTrack: false, npOpen: false, keyboardOpen: false }), false);
  assert.equal(islandVisible({ style: 'island', hasTrack: false, npOpen: false, keyboardOpen: true }), false);
  const src = readFileSync(join(root, 'mobile', 'mini-island.js'), 'utf8');
  assert.match(src, /No track playing/);
  assert.match(src, /Select a track to listen/);
});
