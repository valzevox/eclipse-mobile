'use strict';
// SyncLRC: one request at a time, and left alone for a while after a 429/503 or a dropped connection
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { StringDecoder } = require('node:string_decoder');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
const pick = (start, end) => { const i = src.indexOf(start); return src.slice(i, src.indexOf(end, i)); };
const block = pick('let syncLrcCooldownUntil = 0;', '\nfunction parseKaraokeToWords');

function load(answers) {
  const calls = [];
  let active = 0, maxActive = 0;
  const https = {
    get(url, opts, cb) {
      calls.push(url);
      active++; maxActive = Math.max(maxActive, active);
      const req = new EventEmitter();
      req.destroy = () => {};
      const a = answers.shift() || { status: 404, body: '' };
      setTimeout(() => {
        const res = new EventEmitter();
        res.statusCode = a.status; res.headers = a.headers || {};
        cb(res);
        res.emit('data', Buffer.from(a.body || ''));
        active--;
        res.emit('end');
      }, 5);
      return req;
    },
  };
  const ctx = {
    https, StringDecoder, setTimeout, Date, Promise, require: (id) => (id === '../shared/lyrics-match' ? require('../src/shared/lyrics-match') : require(id)),
    sanitizeForLyrics: (t, a) => ({ cleanTitle: t, cleanArtist: a }),
    isStrictLyricMatch: () => true,
  };
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  return { ctx, calls, max: () => maxActive };
}

test('a 429 stops further SyncLRC requests for the cool-down', async () => {
  const { ctx, calls } = load([{ status: 429, headers: { 'retry-after': '30' } }]);
  assert.equal(await ctx.fetchSyncLrc('Someone Like You Tonight', 'Adele', 285), null);
  const n = calls.length;
  assert.equal(await ctx.fetchSyncLrc('Another Song Title Here', 'Adele', 200), null);
  assert.equal(calls.length, n, calls.join('\n'));
});

test('requests go one at a time, even when many songs ask at once', async () => {
  const ok = { status: 200, body: JSON.stringify({ synced: '[00:01.00] a' }) };
  const { ctx, max } = load([ok, ok, ok, ok]);
  await Promise.all([ctx.fetchSyncLrc('A', 'x', 0), ctx.fetchSyncLrc('B', 'y', 0), ctx.fetchSyncLrc('C', 'z', 0)]);
  assert.equal(max(), 1);
});

test('the other order of title and artist is not asked again inside SyncLRC', async () => {
  const { ctx, calls } = load([{ status: 404 }, { status: 404 }, { status: 404 }]);
  await ctx.fetchSyncLrc('Goodbye', 'Park Hyo Shin', 0);
  assert.ok(!calls.some((u) => /track=Park%20Hyo%20Shin&artist=Goodbye/.test(u)), calls.join('\n'));
});
