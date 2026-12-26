'use strict';
// S5 follow-up: with the official audio on, the lyrics go by the length of what really plays
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');
function extractFn(name) {
  const m = new RegExp(`^([ ]*)function ${name}\\(`, 'm').exec(appSrc);
  if (!m) throw new Error(`Function ${name} not found`);
  const end = appSrc.indexOf(`\n${m[1]}}\n`, m.index);
  return appSrc.slice(m.index, end + m[1].length + 2);
}
function load(state) {
  const ctx = { state, el: { nativeAudio: { currentSrc: 'x', duration: NaN } } };
  vm.createContext(ctx);
  vm.runInContext(extractFn('lyricsTrackDuration'), ctx);
  return ctx;
}

test('the music video plays though an official audio was found: its length is used', () => {
  const t = { id: 'mv', duration: 350, _playingAudio: { id: 'a', duration: 252 } };
  const c = load({ currentTrack: t, _mediaDur: 350.4, _mediaDurFor: t });
  assert.equal(c.lyricsTrackDuration(), 350);
});

test('the official audio plays: its length is used', () => {
  const t = { id: 'mv', duration: 350, _playingAudio: { id: 'a', duration: 252 } };
  const c = load({ currentTrack: t, _mediaDur: 251.8, _mediaDurFor: t });
  assert.equal(c.lyricsTrackDuration(), 252);
});

test('before the media has told its length, the expected one is used', () => {
  const t = { id: 'mv', duration: 350, _playingAudio: { id: 'a', duration: 252 } };
  assert.equal(load({ currentTrack: t }).lyricsTrackDuration(), 252);
});

test('a length told for the previous song is not used for this one', () => {
  const prev = { id: 'p', duration: 200 };
  const t = { id: 'mv', duration: 350, _playingAudio: { id: 'a', duration: 252 } };
  assert.equal(load({ currentTrack: t, _mediaDur: 200, _mediaDurFor: prev }).lyricsTrackDuration(), 252);
});

test('the durationchange handler records what plays for the current song', () => {
  const i = appSrc.lastIndexOf("el.nativeAudio.addEventListener('durationchange'");
  const body = appSrc.slice(i, i + 2200);
  assert.match(body, /state\._mediaDur = seconds;/);
  assert.match(body, /else useLength\(audio\.duration\);/);
  assert.match(body, /state\._mediaDurFor = state\.currentTrack;/);
});
