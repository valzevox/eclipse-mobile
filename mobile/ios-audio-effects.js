// Syncs UI 10-band EQ and Bass Boost sliders to native iOS (EclipseAudioEffects) and Android (NativeAudio).
module.exports = function iosAudioEffects() {
  if (typeof window === 'undefined') return;
  const cap = window.Capacitor;
  const platform = cap && cap.getPlatform?.();
  const iosPlugin = platform === 'ios' ? cap.Plugins?.EclipseAudioEffects : null;
  const androidPlugin = platform === 'android' ? cap.Plugins?.NativeAudio : null;
  if (!iosPlugin && !androidPlugin) return;

  function readBands() {
    const inputs = document.querySelectorAll('#eq-bands .eq-band-range');
    return Array.from(inputs).map((el) => parseFloat(el.value) || 0);
  }

  function syncAll() {
    const gains = readBands();
    const bassEl = document.getElementById('slider-hq-bass');
    const bassVal = bassEl ? (parseFloat(bassEl.value) || 0) : 0;
    const anyEq = gains.some((g) => Math.abs(g) > 0.05);
    const anyBass = bassVal > 0.05;

    if (iosPlugin) {
      if (gains.length) iosPlugin.setBands({ gains }).catch(() => {});
      if (bassEl) iosPlugin.setBassBoost({ gainDb: bassVal }).catch(() => {});
      if (anyEq || anyBass) iosPlugin.setEnabled({ enabled: true }).catch(() => {});
    }
    if (androidPlugin && typeof androidPlugin.setEq === 'function') {
      const bassStrength = Math.round(Math.max(0, Math.min(12, bassVal)) / 12 * 1000);
      androidPlugin.setEq({ enabled: anyEq || anyBass, bands: gains, bassStrength }).catch(() => {});
    }
  }

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.classList?.contains('eq-band-range') || t.id === 'slider-hq-bass') syncAll();
  });

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#btn-reset-eq-bands')) {
      if (iosPlugin) iosPlugin.reset().catch(() => {});
      if (androidPlugin && typeof androidPlugin.setEq === 'function') {
        androidPlugin.setEq({ enabled: false, bands: [], bassStrength: 0 }).catch(() => {});
      }
    }
  });

  if (iosPlugin) {
    let lastSrc = '';
    const attachAudio = () => {
      const a = window.EclipseCore && window.EclipseCore.audio;
      if (!a || a.__iosEqHooked) return;
      a.__iosEqHooked = true;
      a.addEventListener('play', () => {
        if (!a.src) return;
        a.muted = true;
        if (a.src !== lastSrc) {
          lastSrc = a.src;
          iosPlugin.playUrl({ url: a.src }).catch(() => { a.muted = false; });
        } else {
          iosPlugin.resume().catch(() => { a.muted = false; });
        }
        syncAll();
      });
      a.addEventListener('pause', () => {
        iosPlugin.pause().catch(() => {});
      });
    };
    window.addEventListener('eclipse:track', attachAudio);
    attachAudio();
  }
};
