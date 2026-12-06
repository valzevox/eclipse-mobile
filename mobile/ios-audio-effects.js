// Syncs UI 10-band EQ and Bass Boost sliders to native iOS AVAudioUnitEQ via EclipseAudioEffects plugin.
module.exports = function iosAudioEffects() {
  if (typeof window === 'undefined') return;
  const cap = window.Capacitor;
  if (!cap || cap.getPlatform?.() !== 'ios') return;
  const plugin = cap.Plugins && cap.Plugins.EclipseAudioEffects;
  if (!plugin) return;

  function syncBands() {
    const inputs = document.querySelectorAll('#eq-bands .eq-band-range');
    if (!inputs.length) return;
    const gains = Array.from(inputs).map((el) => parseFloat(el.value) || 0);
    const anyActive = gains.some((g) => Math.abs(g) > 0.05);
    plugin.setBands({ gains }).catch(() => {});
    if (anyActive) plugin.setEnabled({ enabled: true }).catch(() => {});
  }

  function syncBass() {
    const el = document.getElementById('slider-hq-bass');
    if (!el) return;
    const gainDb = parseFloat(el.value) || 0;
    plugin.setBassBoost({ gainDb }).catch(() => {});
    if (gainDb > 0.05) plugin.setEnabled({ enabled: true }).catch(() => {});
  }

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.classList?.contains('eq-band-range')) syncBands();
    else if (t.id === 'slider-hq-bass') syncBass();
  });

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#btn-reset-eq-bands')) {
      plugin.reset().catch(() => {});
    }
  });
};
