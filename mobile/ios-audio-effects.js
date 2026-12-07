// Syncs UI EQ, Bass Boost, Spatial Virtualizer, and Reverb controls to native Android/iOS plugins without Web Audio DSP crackling.
module.exports = function mobileAudioEffects() {
  if (typeof window === 'undefined') return;
  const cap = window.Capacitor;
  const platform = cap && cap.getPlatform?.();
  if (platform === 'ios') {
    document.documentElement.classList.add('is-ios');
    return;
  }
  const androidPlugin = platform === 'android' ? cap.Plugins?.NativeAudio : null;
  const iosPlugin = null;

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
      if (gains.length && typeof iosPlugin.setBands === 'function') iosPlugin.setBands({ gains }).catch(() => {});
      if (bassEl && typeof iosPlugin.setBassBoost === 'function') iosPlugin.setBassBoost({ gainDb: bassVal }).catch(() => {});
      if (typeof iosPlugin.setEnabled === 'function') iosPlugin.setEnabled({ enabled: anyEq || anyBass }).catch(() => {});
    }
    if (!androidPlugin || typeof androidPlugin.setEq !== 'function') return;
    const bassStrength = Math.round(Math.max(0, Math.min(12, bassVal)) / 12 * 1000);
    androidPlugin.setEq({ enabled: anyEq || anyBass, bands: gains, bassStrength }).catch(() => {});
  }

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.classList?.contains('eq-band-range') || t.id === 'slider-hq-bass') syncAll();
    else if (t.id === 'slider-eq-virtualizer') {
      const val = Math.max(0, Math.min(100, parseInt(t.value, 10) || 0));
      const lbl = document.getElementById('val-eq-virtualizer');
      if (lbl) lbl.textContent = val + '%';
      localStorage.setItem('eclipse_virtualizer', String(val));
      if (androidPlugin && typeof androidPlugin.setVirtualizer === 'function') {
        androidPlugin.setVirtualizer({ enabled: val > 0, strength: val * 10 }).catch(() => {});
      }
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.id === 'select-eq-reverb') {
      const preset = Math.max(0, Math.min(6, parseInt(t.value, 10) || 0));
      localStorage.setItem('eclipse_reverb', String(preset));
      if (androidPlugin && typeof androidPlugin.setReverbPreset === 'function') {
        androidPlugin.setReverbPreset({ preset }).catch(() => {});
      }
      if (iosPlugin && typeof iosPlugin.setReverbPreset === 'function') {
        iosPlugin.setReverbPreset({ preset }).catch(() => {});
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#btn-reset-eq-bands, #btn-reset-audio')) {
      if (androidPlugin && typeof androidPlugin.setEq === 'function') {
        androidPlugin.setEq({ enabled: false, bands: [], bassStrength: 0 }).catch(() => {});
      }
      const vEl = document.getElementById('slider-eq-virtualizer');
      const vLbl = document.getElementById('val-eq-virtualizer');
      if (vEl) vEl.value = '0';
      if (vLbl) vLbl.textContent = '0%';
      localStorage.setItem('eclipse_virtualizer', '0');
      if (androidPlugin && typeof androidPlugin.setVirtualizer === 'function') {
        androidPlugin.setVirtualizer({ enabled: false, strength: 0 }).catch(() => {});
      }
      const rEl = document.getElementById('select-eq-reverb');
      if (rEl) rEl.value = '0';
      localStorage.setItem('eclipse_reverb', '0');
      if (androidPlugin && typeof androidPlugin.setReverbPreset === 'function') {
        androidPlugin.setReverbPreset({ preset: 0 }).catch(() => {});
      }
      if (iosPlugin && typeof iosPlugin.reset === 'function') {
        iosPlugin.reset().catch(() => {});
      }
    }
  });

  if (iosPlugin) {
    let lastSrc = '';
    document.addEventListener('play', (e) => {
      const a = e.target;
      if (!a || a.tagName !== 'AUDIO' || !a.src) return;
      a.muted = true;
      if (a.src !== lastSrc) {
        lastSrc = a.src;
        iosPlugin.playUrl({ url: a.src }).catch(() => { a.muted = false; });
      } else {
        iosPlugin.resume().catch(() => { a.muted = false; });
      }
      syncAll();
    }, true);
    document.addEventListener('pause', (e) => {
      const a = e.target;
      if (!a || a.tagName !== 'AUDIO') return;
      iosPlugin.pause().catch(() => {});
    }, true);
    document.addEventListener('seeked', (e) => {
      const a = e.target;
      if (!a || a.tagName !== 'AUDIO') return;
      iosPlugin.seek({ time: a.currentTime || 0 }).catch(() => {});
    }, true);
  }
};
