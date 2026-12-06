// 10-band EQ + Bass Boost for mobile (Android WebView & iOS WKWebView) via Web Audio API.
module.exports = function mobileAudioEffects() {
  if (typeof window === 'undefined') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  let ctx = null;
  let filters = [];
  let bassFilter = null;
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
      for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
      filters[filters.length - 1].connect(bassFilter);
      bassFilter.connect(ctx.destination);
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
  });

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#btn-reset-eq-bands, #btn-reset-audio')) {
      filters.forEach((f) => { f.gain.value = 0; });
      if (bassFilter) bassFilter.gain.value = 0;
    }
  });
};
