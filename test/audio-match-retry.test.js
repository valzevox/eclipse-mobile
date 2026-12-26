'use strict';
// A song saved with "no official audio" (from an older build, or a lookup that failed) is looked up again
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');
function extractFn(name) {
  const m = new RegExp(`^[ ]*(?:async )?function ${name}\\(`, 'm').exec(appSrc);
  let depth = 0;
  for (let i = appSrc.indexOf('{', m.index); i < appSrc.length; i++) {
    if (appSrc[i] === '{') depth++;
    else if (appSrc[i] === '}' && --depth === 0) return appSrc.slice(m.index, i + 1);
  }
}
function load(answer) {
  const store = {};
  const calls = [];
  const ctx = {
    state: { serverPort: 1, platform: 'youtube' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    AbortController, setTimeout, clearTimeout,
    fetch: async (u) => { calls.push(u); return { json: async () => answer }; },
  };
  vm.createContext(ctx);
  vm.runInContext(extractFn('resolveAudioMatch'), ctx);
  return { ctx, calls };
}
const FOUND = { match: { id: 'aud1', url: 'https://www.youtube.com/watch?v=aud1', duration: 278 } };

test('a track saved with "no official audio" and no time is looked up again', async () => {
  const { ctx, calls } = load(FOUND);
  const t = { id: 'mv1', platform: 'youtube', title: 'GIÓ - JANK', artist: 'WDM Entertainment', duration: 305, _audio: null };
  const r = await ctx.resolveAudioMatch(t);
  assert.equal(calls.length, 1);
  assert.equal(r && r.id, 'aud1');
});

test('a "not found" from the last half hour is not asked again', async () => {
  const { ctx, calls } = load(FOUND);
  const t = { id: 'mv1', platform: 'youtube', title: 'x', artist: 'y', duration: 305, _audio: null, _audioMissAt: Date.now() - 60000 };
  assert.equal(await ctx.resolveAudioMatch(t), null);
  assert.equal(calls.length, 0);
});

test('an older "not found" is asked again', async () => {
  const { ctx, calls } = load(FOUND);
  const t = { id: 'mv1', platform: 'youtube', title: 'x', artist: 'y', duration: 305, _audio: null, _audioMissAt: Date.now() - 31 * 60000 };
  const r = await ctx.resolveAudioMatch(t);
  assert.equal(calls.length, 1);
  assert.equal(r && r.id, 'aud1');
});

test('a fresh "not found" is stamped with its time', async () => {
  const { ctx } = load({ match: null, reason: 'not-found' });
  const t = { id: 'mv1', platform: 'youtube', title: 'x', artist: 'y', duration: 305 };
  assert.equal(await ctx.resolveAudioMatch(t), null);
  assert.equal(t._audio, null);
  assert.ok(t._audioMissAt > 0);
});

test('the lookup gets 10 seconds (two searches on a phone)', () => {
  assert.match(extractFn('resolveAudioMatch'), /setTimeout\(\(\) => ac\.abort\(\), 10000\)/);
});

test('a match remembered under the old rules is asked for again, and kept only when there is no answer', async () => {
  const was = { id: 'live1', url: 'u', duration: 224 };
  const track = () => ({ id: 'mv1', platform: 'youtube', title: 'x', artist: 'y', duration: 305, _audio: { ...was } });
  assert.equal((await load(FOUND).ctx.resolveAudioMatch(track())).id, 'aud1');
  assert.equal(await load({ match: null, reason: 'not-found' }).ctx.resolveAudioMatch(track()), null);
  assert.equal((await load({ match: null, reason: 'ytm-unavailable' }).ctx.resolveAudioMatch(track())).id, 'live1');
  const again = track();
  const { ctx, calls } = load(FOUND);
  await ctx.resolveAudioMatch(again); await ctx.resolveAudioMatch(again);
  assert.equal(calls.length, 1);
});
