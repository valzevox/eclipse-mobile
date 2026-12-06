// Android-only time-based equal-power crossfade fade-out/in controller.
const { DEFAULT_SEC, clampCrossfadeSec, crossfadeGains } = require('./crossfade-core');

const KEY_SEC = 'eclipse_crossfade_sec';

module.exports = function crossfade() {
  if (typeof window === 'undefined') return;
  if (window.Capacitor?.getPlatform?.() === 'ios') return;

  const getSec = () => clampCrossfadeSec(localStorage.getItem(KEY_SEC) || 0);

  function onTimeUpdate() {
    const sec = getSec();
    const a = window.EclipseCore && window.EclipseCore.audio;
    if (!a || sec <= 0 || !Number.isFinite(a.duration) || a.duration <= sec) return;
    const remaining = a.duration - a.currentTime;
    if (remaining <= sec && remaining >= 0) {
      const progress = 1 - (remaining / sec);
      const { outGain } = crossfadeGains(progress);
      a.volume = Math.max(0, Math.min(1, outGain));
    }
  }

  function attachAudio() {
    const a = window.EclipseCore && window.EclipseCore.audio;
    if (a) {
      a.volume = 1;
      if (!a.__crossfadeAttached) {
        a.__crossfadeAttached = true;
        a.addEventListener('timeupdate', onTimeUpdate);
      }
    }
  }

  window.EclipseCrossfade = {
    getSeconds: getSec,
    defaultSeconds: DEFAULT_SEC,
  };

  window.addEventListener('eclipse:track', attachAudio);
  attachAudio();
};
