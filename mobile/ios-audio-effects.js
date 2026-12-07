// 10-band EQ + Bass Boost for mobile (Android WebView & iOS WKWebView) via Web Audio API.
module.exports = function mobileAudioEffects() {
  if (typeof window === 'undefined') return;
  if (window.Capacitor?.getPlatform?.() === 'ios') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  let ctx = null;
  let filters = [];
  let bassFilter = null;
  let compressor = null;
  let gainNode = null;
  const wired = new WeakSet();

  function ensureGraph(audioEl) {
    if (!ctx) {
      ctx = new AC();
      filters = FREQS.map((f) => {
        const b = ctx.createBiquadFilter();
        b.type = 'peaking';
        b.frequency.value = f;
        b.Q.value = 1.4;
        b.gain.value = 0;
        return b;
      });
      bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowshelf';
      bassFilter.frequency.value = 80;
      bassFilter.gain.value = 0;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;
      gainNode = ctx.createGain();
      gainNode.gain.value = 1;
      for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
      filters[filters.length - 1].connect(bassFilter);
      bassFilter.connect(compressor);
      compressor.connect(gainNode);
      gainNode.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (audioEl && !wired.has(audioEl)) {
      wired.add(audioEl);
      try {
        const src = ctx.createMediaElementSource(audioEl);
        src.connect(filters[0]);
      } catch (_) {}
    }
  }

  function syncAll() {
    if (!filters.length) return;
    const inputs = document.querySelectorAll('#eq-bands .eq-band-range');
    inputs.forEach((el, i) => {
      if (filters[i]) filters[i].gain.value = Math.max(-12, Math.min(12, parseFloat(el.value) || 0));
    });
    const bassEl = document.getElementById('slider-hq-bass');
    if (bassFilter && bassEl) {
      bassFilter.gain.value = Math.max(-12, Math.min(12, parseFloat(bassEl.value) || 0));
    }
    if (gainNode && compressor) {
      const rgOn = localStorage.getItem('eclipse_replaygain') === '1';
      compressor.ratio.value = rgOn ? 4 : 1;
      const t = window.EclipseCore && window.EclipseCore.state && window.EclipseCore.state.currentTrack;
      const db = rgOn && t && typeof t.loudnessDb === 'number' ? Math.max(-12, Math.min(6, -14 - t.loudnessDb)) : 0;
      gainNode.gain.value = rgOn ? Math.pow(10, db / 20) : 1;
    }
  }

  document.addEventListener('play', (e) => {
    const a = e.target;
    if (!a || a.tagName !== 'AUDIO') return;
    ensureGraph(a);
    syncAll();
  }, true);

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.classList?.contains('eq-band-range') || t.id === 'slider-hq-bass') syncAll();
    else if (t.id === 'slider-eq-virtualizer') {
      const val = Math.max(0, Math.min(100, parseInt(t.value, 10) || 0));
      const lbl = document.getElementById('val-eq-virtualizer');
      if (lbl) lbl.textContent = val + '%';
      localStorage.setItem('eclipse_virtualizer', String(val));
      const na = window.Capacitor?.Plugins?.NativeAudio;
      if (na && typeof na.setVirtualizer === 'function') {
        na.setVirtualizer({ enabled: val > 0, strength: val * 10 }).catch(() => {});
      }
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.id === 'select-eq-reverb') {
      const preset = Math.max(0, Math.min(6, parseInt(t.value, 10) || 0));
      localStorage.setItem('eclipse_reverb', String(preset));
      const na = window.Capacitor?.Plugins?.NativeAudio;
      if (na && typeof na.setReverbPreset === 'function') {
        na.setReverbPreset({ preset }).catch(() => {});
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#btn-reset-eq-bands, #btn-reset-audio')) {
      filters.forEach((f) => { f.gain.value = 0; });
      if (bassFilter) bassFilter.gain.value = 0;
      const vEl = document.getElementById('slider-eq-virtualizer');
      const vLbl = document.getElementById('val-eq-virtualizer');
      if (vEl) vEl.value = '0';
      if (vLbl) vLbl.textContent = '0%';
      localStorage.setItem('eclipse_virtualizer', '0');
      const na = window.Capacitor?.Plugins?.NativeAudio;
      if (na && typeof na.setVirtualizer === 'function') {
        na.setVirtualizer({ enabled: false, strength: 0 }).catch(() => {});
      }
      const rEl = document.getElementById('select-eq-reverb');
      if (rEl) rEl.value = '0';
      localStorage.setItem('eclipse_reverb', '0');
      if (na && typeof na.setReverbPreset === 'function') {
        na.setReverbPreset({ preset: 0 }).catch(() => {});
      }
    }
  });
};
