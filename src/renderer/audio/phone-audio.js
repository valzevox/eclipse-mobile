// The audio engine (audio.js) on phones. A phone plays through a plain <audio> element: iOS stops Web Audio in the
// background, and an idle graph costs battery. On Android the sound goes through the engine's graph, like on the
// computer, but only from the moment an effect is on (EQ, reverb, echo, distortion, High Quality, Normalize volume).
// Once routed, an element can't be taken back out, so with every effect off again the graph is bypassed.
// The element's own volume still works in front of the graph: crossfade, sleep timer and mute keep using it.
// mobile/mobile-ui.js calls patch() before the engine is built. test/phone-audio.test.js runs this.
(function () {
  const IDLE_HIDDEN_MS = 60000; // paused in the background: the context rests after a minute

  // `graph`: this phone may use Web Audio (Android). `normalizing`: is "Normalize volume" on?
  function patch(Engine, { graph = false, normalizing = () => false, AudioContext: AC = null, resumeMs = 2500 } = {}) {
    const proto = Engine.prototype;
    const { init, _updateRouting, setHqEnabled, applySettings, resumeAudioContext, suspendAudioContextDebounced } = proto;

    proto.usesEffects = function () {
      const s = this.audioSettings;
      return !!this.hqEnabled || this._isEqActive() || (s.reverb || 0) > 0 || (s.echo || 0) > 0 || (s.distortion || 0) > 0 || !!normalizing();
    };

    proto.init = function (audioElement) {
      this.__element = audioElement || this.__element;
      this._engage();
    };

    // the context has to run before the element is routed into it: routed into one that sleeps, it would be silent
    proto._engage = async function () {
      if (!graph || this.graphInitialized || this._engaging || !this.__element || !this.usesEffects()) return;
      const Ctx = AC || window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this._engaging = true;
      let ctx = null;
      try {
        ctx = new Ctx({ latencyHint: 'playback' });
        if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, resumeMs))]);
        if (ctx.state !== 'running' || !this.usesEffects()) { ctx.close().catch(() => {}); return; } // asked again with the next play or change
        this.ctx = ctx;
        init.call(this, this.__element);
        if (!this.graphInitialized) { this.ctx = null; ctx.close().catch(() => {}); return; }
        // the 3D panner colours the sound and costs the most of all nodes
        if (this.spatialPanner) {
          this.analyserNode.disconnect();
          this.spatialPanner.disconnect();
          this.analyserNode.connect(this.fadeGain);
        }
        this.masterGain.gain.value = 1;
      } catch (e) {
        console.warn('[AudioEngine] effects are not available:', e);
      } finally { this._engaging = false; }
    };

    proto._updateRouting = function () {
      if (!this.graphInitialized || !this.mediaSource) return;
      if (this.usesEffects()) { _updateRouting.call(this); return; }
      if (this._routingState === 'bypass') return;
      this._routingState = 'bypass';
      this.mediaSource.disconnect();
      this.mediaSource.connect(this.fadeGain);
    };

    proto.setHqEnabled = function (on) { setHqEnabled.call(this, on); this._engage(); };
    proto.applySettings = function (audioElement) { applySettings.call(this, audioElement); this._engage(); };
    proto.resumeAudioContext = function () { this._engage(); return resumeAudioContext.call(this); };
    proto.suspendAudioContextDebounced = function (ms) {
      suspendAudioContextDebounced.call(this, typeof document !== 'undefined' && document.hidden ? IDLE_HIDDEN_MS : ms);
    };

    // the old song's last seconds in a crossfade play in a second element: same effects, or the tone would jump
    proto.attachTail = function (audioElement) {
      if (!this.graphInitialized || !this.usesEffects() || this.ctx.state !== 'running') return;
      try {
        const source = this.ctx.createMediaElementSource(audioElement);
        source.connect(this.hqEnabled ? this.hqInput : this.stdInput);
        audioElement._fxSource = source;
      } catch (e) {}
    };

    // the hardware buttons set the volume (iOS ignores element.volume); mute still works
    proto._applyMasterVolume = function () {
      if (this.__element) this.__element.muted = !!this.isMuted || this.volume === 0;
    };
    // no visualizers on phones: they would draw all the time
    proto.getAnalyserNode = () => null;
  }

  const api = { patch, IDLE_HIDDEN_MS };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipsePhoneAudio = api;
})();
