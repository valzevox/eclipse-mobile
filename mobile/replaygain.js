// ReplayGain runtime controller using replaygain-core and NativeAudio.setEq.
const { loudnessDbToGainMb } = require('./replaygain-core');

const KEY_ENABLED = 'eclipse_replaygain';

module.exports = function replaygain() {
  if (typeof window === 'undefined') return;
  window.EclipseReplayGain = { computeGainMb: loudnessDbToGainMb };

  window.addEventListener('eclipse:track', () => {
    if (localStorage.getItem(KEY_ENABLED) === '0') return;
    const t = window.EclipseCore && window.EclipseCore.state && window.EclipseCore.state.currentTrack;
    const gainMb = loudnessDbToGainMb(t && t.loudnessDb);
    if (window.Capacitor?.Plugins?.NativeAudio?.setEq) {
      window.Capacitor.Plugins.NativeAudio.setEq({ enabled: true, loudnessGainMb: gainMb }).catch(() => {});
    }
  });
};
