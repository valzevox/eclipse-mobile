'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLanes } = require('../mobile/fetch-lanes');
const tick = () => new Promise((r) => setTimeout(r, 5));

test('suggestions go a few at a time, anything the user asked for goes at once', async () => {
  const lane = createLanes(2);
  let now = 0;
  let most = 0;
  const open = [];
  const slow = () => { now++; most = Math.max(most, now); return new Promise((r) => open.push(() => { now--; r('ok'); })); };
  const all = Array.from({ length: 6 }, (_, i) => lane(`https://api.deezer.com/artist/${i}`, slow));
  assert.equal(await lane('https://www.youtube.com/results', async () => 'search'), 'search');
  while (open.length) { open.shift()(); await tick(); }
  assert.deepEqual(await Promise.all(all), Array(6).fill('ok'));
  assert.equal(most, 2);
});

test('a failed request gives its place back, one given up while waiting is never sent', async () => {
  const lane = createLanes(1);
  const gone = new AbortController();
  let sent = 0;
  const bad = lane('https://ws.audioscrobbler.com/2.0/', async () => { throw new Error('no'); });
  const dropped = lane('https://ws.audioscrobbler.com/2.0/', async () => { sent++; }, gone.signal);
  gone.abort();
  const last = lane('https://ws.audioscrobbler.com/2.0/', async () => 'ok');
  await assert.rejects(bad, /no/);
  await assert.rejects(dropped);
  assert.equal(await last, 'ok');
  assert.equal(sent, 0);
});
