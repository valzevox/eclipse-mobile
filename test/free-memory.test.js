'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFreeMemory } = require('../mobile/free-memory');

function setup() {
  const s = { hidden: false, busy: false, t: 0, trims: 0, job: null };
  s.m = createFreeMemory({ trim: () => { s.trims++; }, hidden: () => s.hidden, busy: () => s.busy, now: () => s.t, later: (fn, ms) => { s.job = { fn, ms }; return 1; }, cancel: () => { s.job = null; } });
  s.run = () => { const j = s.job; s.job = null; if (j) { s.t += j.ms; j.fn(); } };
  return s;
}

test('out of sight for a while: memory is given back; back at once: not', () => {
  const s = setup();
  s.hidden = true; s.m.seen(); s.run();
  assert.equal(s.trims, 1);
  s.m.seen(); s.hidden = false; s.m.seen(); s.run();
  assert.equal(s.trims, 1);
});

test('after a video, once a minute at most and never while another one plays', () => {
  const s = setup();
  s.m.videoGone(); s.run();
  s.m.videoGone(); s.run();
  assert.equal(s.trims, 1);
  s.t += 60000; s.busy = true; s.m.videoGone(); s.run();
  assert.equal(s.trims, 1);
  s.busy = false; s.m.videoGone(); s.run();
  assert.equal(s.trims, 2);
});
