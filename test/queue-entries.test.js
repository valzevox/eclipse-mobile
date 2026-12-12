'use strict';
// N2: queue entries are told apart by the entry itself (with its own key and time added), not by the video id
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
function extractFn(name) {
  const m = new RegExp(`^[ ]*function ${name}\\(`, 'm').exec(appSrc);
  if (!m) throw new Error(`Function ${name} not found`);
  let depth = 0;
  for (let i = appSrc.indexOf('{', m.index); i < appSrc.length; i++) {
    if (appSrc[i] === '{') depth++;
    else if (appSrc[i] === '}' && --depth === 0) return appSrc.slice(m.index, i + 1);
  }
  throw new Error(`Unclosed ${name}`);
}
function load(queue, queueIndex = 0) {
  const ctx = { state: { queue, queueIndex, platform: 'yt' }, Date };
  vm.createContext(ctx);
  vm.runInContext(['getTrackCanonicalId', 'isSameTrack', 'queueEntryFor', 'queueIndexOf'].map(extractFn).join('\n') + '\nvar queueKeySeq = 0;', ctx);
  return ctx;
}
const song = (id) => ({ id, title: `T${id}`, artist: 'A' });

test('a song not yet in the queue goes in as itself', () => {
  const a = song('aaaaaaaaaaa');
  const c = load([song('bbbbbbbbbbb')]);
  assert.equal(c.queueEntryFor(a), a);
});

test('a song already in the queue goes in again as its own entry, with a key and a time added', () => {
  const a = song('aaaaaaaaaaa');
  const c = load([a]);
  const e1 = c.queueEntryFor(a);
  c.state.queue.push(e1);
  const e2 = c.queueEntryFor(a);
  assert.notEqual(e1, a);
  assert.equal(e1.id, a.id);
  assert.ok(e1._qk && e2._qk && e1._qk !== e2._qk);
  assert.ok(e1.queuedAt > 0);
});

test('the entry itself is found, not the first copy with that id', () => {
  const a = song('aaaaaaaaaaa');
  const c = load([a, song('bbbbbbbbbbb')]);
  const copy = c.queueEntryFor(a);
  c.state.queue.push(copy);
  assert.equal(c.queueIndexOf(copy), 2);
  assert.equal(c.queueIndexOf(a), 0);
});

test('a song object not in the queue finds the copy nearest to where playback is', () => {
  const c = load([song('aaaaaaaaaaa'), song('bbbbbbbbbbb'), song('aaaaaaaaaaa'), song('ccccccccccc')], 3);
  assert.equal(c.queueIndexOf(song('aaaaaaaaaaa')), 2);
  assert.equal(c.queueIndexOf(song('aaaaaaaaaaa'), 0), 0);
  assert.equal(c.queueIndexOf(song('zzzzzzzzzzz')), -1);
});

test('the app uses them where the first copy used to be taken', () => {
  assert.match(appSrc, /state\.queueIndex = queueIndexOf\(track, startIndex\);/);
  assert.match(appSrc, /const existingIndex = queueIndexOf\(track\);/);
  assert.match(appSrc, /const prevIdx = queueIndexOf\(prev, state\.queueIndex - 1\);/);
  assert.match(appSrc, /state\.queue\.push\(queueEntryFor\(track\)\);/);
  assert.match(appSrc, /const entry = queueEntryFor\(track\);\n\s+state\.queue\.splice\(state\.queueIndex \+ 1, 0, entry\);/);
  assert.match(appSrc, /if \(isMatch && idx === state\.queueIndex\) row\.classList\.add\('playing'\);/);
});
