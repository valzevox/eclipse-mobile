// Effects on phones (audio/phone-audio.js) on the real engine, with a pretend Web Audio that remembers its wires.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { patch } = require('../src/renderer/audio/phone-audio');

const root = path.join(__dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'src/renderer/audio/audio.js'), 'utf8');

function setup({ graph = true, canRun = true, normalize = false } = {}) {
  const made = [];
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = (kind) => {
    const n = { kind, out: new Set(), connect(t) { n.out.add(t); }, disconnect() { n.out.clear(); } };
    for (const k of ['gain', 'frequency', 'Q', 'delayTime', 'threshold', 'knee', 'ratio', 'attack', 'release', 'positionX', 'positionY', 'positionZ']) n[k] = param();
    return n;
  };
  class Ctx {
    constructor() { this.state = 'suspended'; this.sampleRate = 100; this.currentTime = 0; this.destination = node('out'); this.sources = []; made.push(this); }
    async resume() { if (canRun) this.state = 'running'; }
    async close() { this.state = 'closed'; }
    async suspend() { this.state = 'suspended'; }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    createMediaElementSource(el) { assert.equal(this.state, 'running', 'routed into a sleeping context: silent'); const n = node('source'); n.el = el; this.sources.push(n); return n; }
  }
  for (const k of ['Gain', 'DynamicsCompressor', 'BiquadFilter', 'WaveShaper', 'Delay', 'Convolver', 'Analyser', 'Panner']) Ctx.prototype['create' + k] = () => node(k);
  const win = {};
  vm.runInNewContext(engineSrc, { window: win, console, setTimeout: () => 0, clearTimeout() {}, Float32Array, Math });
  const opts = { normalize };
  patch(win.EclipseAudioEngine, { graph, normalizing: () => opts.normalize, AudioContext: Ctx, resumeMs: 5 });
  const e = new win.EclipseAudioEngine();
  const audio = { paused: false, muted: false, addEventListener() {} };
  const reaches = (from, to, seen = new Set()) => from === to || (!seen.has(from) && (seen.add(from), [...from.out].some((n) => reaches(n, to, seen))));
  return { e, audio, made, opts, reaches, settle: () => new Promise((r) => setTimeout(r, 15)) };
}

test('no effect: the plain element plays, no graph at all', async () => {
  const p = setup();
  p.e.init(p.audio); p.e.setAudioSettings({ reverb: 0, speed: 1.2 });
  await p.settle();
  assert.equal(p.made.length, 0);
});

test('each effect routes the song through the engine, with its nodes in the path', async () => {
  for (const [set, via] of [
    [(e) => e.setAudioSettings({ eq: { low: 4, mid: 0, high: 0 } }), 'eqLow'],
    [(e) => e.setAudioSettings({ eqBands: [0, 0, 5, 0, 0, 0, 0, 0, 0, 0] }), 'eqLow'],
    [(e) => e.setAudioSettings({ reverb: 40 }), 'convolverNode'],
    [(e) => e.setAudioSettings({ echo: 30 }), 'delayNode'],
    [(e) => e.setAudioSettings({ distortion: 30 }), 'distortionNode'],
    [(e) => e.setHqEnabled(true), 'hqBass'],
  ]) {
    const p = setup();
    p.e.init(p.audio); set(p.e);
    await p.settle();
    const { mediaSource, ctx } = p.e;
    assert.ok(p.reaches(mediaSource, p.e[via]), via);
    assert.ok(p.reaches(p.e[via], ctx.destination), via);
    assert.ok(!p.reaches(mediaSource, p.e.spatialPanner));
  }
});

test('effects off again: straight past the graph, and back on later with the same source', async () => {
  const p = setup();
  p.e.init(p.audio); p.e.setAudioSettings({ echo: 30 });
  await p.settle();
  p.e.setAudioSettings({ echo: 0 });
  p.e.setAudioSettings({ echo: 10 }); // through 0 and back: the wiring is left alone
  p.e.setAudioSettings({ echo: 0 });
  assert.ok(!p.e.mediaSource.out.has(p.e.fadeGain));
  await new Promise((r) => setTimeout(r, 340));
  assert.deepEqual([...p.e.mediaSource.out], [p.e.fadeGain]);
  assert.ok(p.reaches(p.e.mediaSource, p.e.ctx.destination));
  p.e.flushEffects();
  assert.deepEqual([...p.e.mediaSource.out], [p.e.fadeGain]);
  p.e.setAudioSettings({ echo: 20 });
  assert.ok(p.e.mediaSource.out.has(p.e.fadeGain)); // not right after the last change
  await new Promise((r) => setTimeout(r, 160));
  assert.ok(p.reaches(p.e.mediaSource, p.e.delayNode));
  assert.ok(!p.e.mediaSource.out.has(p.e.fadeGain));
  await p.settle();
  assert.equal(p.made.length, 1);
  assert.equal(p.e.ctx.sources.length, 1);
});

test('normalize volume alone turns the graph on and is measured', async () => {
  const p = setup({ normalize: true });
  p.e.init(p.audio);
  await p.settle();
  assert.ok(p.reaches(p.e.mediaSource, p.e.levelAnalyser));
});

test('a context that does not start leaves the song alone, and it is tried again', async () => {
  const p = setup({ canRun: false });
  p.e.init(p.audio); p.e.setAudioSettings({ reverb: 40 });
  await p.settle();
  assert.equal(p.e.graphInitialized, false);
  assert.equal(p.e.ctx, null);
  assert.equal(p.made[0].state, 'closed');
  p.e.resumeAudioContext();
  assert.equal(p.made.length, 2);
});

test('iPhone: never a graph, its tabs are hidden, mute works', async () => {
  const p = setup({ graph: false });
  p.e.init(p.audio); p.e.setHqEnabled(true); p.e.setVolume(1, true);
  await p.settle();
  assert.equal(p.made.length, 0);
  assert.equal(p.audio.muted, true);
  const css = fs.readFileSync(path.join(root, 'mobile/mobile.css'), 'utf8');
  for (const tab of ['enhance', 'effects', 'eq']) {
    assert.ok(css.includes(`html.is-ios .audio-tab[data-audio-tab="${tab}"]`));
    assert.ok(!css.includes(`html.is-mobile .audio-tab[data-audio-tab="${tab}"]`));
  }
});

test('the crossfade tail gets the same effects', async () => {
  const p = setup();
  const tail = {};
  p.e.init(p.audio); p.e.attachTail(tail);
  assert.equal(tail._fxSource, undefined);
  p.e.setAudioSettings({ reverb: 40 });
  await p.settle();
  p.e.attachTail(tail);
  assert.ok(p.reaches(tail._fxSource, p.e.convolverNode));
});

test('the system equalizer (every app on the phone) is not used', () => {
  assert.ok(!/setEq|setVirtualizer|setReverbPreset/.test(fs.readFileSync(path.join(root, 'mobile/ios-audio-effects.js'), 'utf8')));
});
