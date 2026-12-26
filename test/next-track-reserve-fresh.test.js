'use strict';
// A normal-queue reserve() settles without awaiting: its in-flight promise must not stay behind, or every later
// reserve() answers the first song ever planned (the next song was never fetched ahead after a new queue).
const test = require('node:test');
const assert = require('node:assert/strict');
const { NextTrackCoordinator } = require('../src/renderer/audio/next-track-coordinator.js');

test('reserve() plans from the current queue after the queue is replaced', async () => {
  const st = { queue: [{ id: 'a' }, { id: 'b' }], queueIndex: 0 };
  const c = new NextTrackCoordinator({ getState: () => st });
  assert.equal((await c.reserve()).track.id, 'b');
  st.queue = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
  st.queueIndex = 0;
  assert.equal((await c.reserve()).track.id, 'y');
  st.queueIndex = 1;
  assert.equal((await c.reserve()).track.id, 'z');
});

test('two reserve() calls at once share one plan', async () => {
  const st = { queue: [{ id: 'a' }, { id: 'b' }], queueIndex: 0 };
  const c = new NextTrackCoordinator({ getState: () => st });
  const [p, q] = await Promise.all([c.reserve(), c.reserve()]);
  assert.equal(p, q);
});
