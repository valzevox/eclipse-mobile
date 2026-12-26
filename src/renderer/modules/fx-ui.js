// Audio > Audio FX: ready-made mixes of reverb, distortion and echo, for the chips above the three sliders.
// The chips stand in index.html in this order (so they are translated with the page).
const FX_PRESETS = [
  { name: 'No effect', reverb: 0, distortion: 0, echo: 0 },
  { name: 'Small room', reverb: 28, distortion: 0, echo: 0 },
  { name: 'Concert hall', reverb: 45, distortion: 0, echo: 8 },
  { name: 'Live stage', reverb: 22, distortion: 0, echo: 26 },
  { name: 'Cave', reverb: 70, distortion: 0, echo: 35 },
  { name: 'Lo-fi', reverb: 10, distortion: 30, echo: 0 },
];

function fxPresetMatches(p, s) {
  return ['reverb', 'distortion', 'echo'].every((k) => (Number(s && s[k]) || 0) === p[k]);
}

function applyFxPreset(p) {
  initAudioContext();
  for (const k of ['reverb', 'distortion', 'echo']) state.audioSettings[k] = p[k];
  state.activePresetId = null;
  applyAudioSettings();
  syncSettingsSlidersToState();
  renderPresets();
}

// marks the chip that fits the sliders and lights up the cards of effects that are on
function syncFxPanel(s) {
  const wrap = document.getElementById('fx-preset-chips');
  if (!wrap) return;
  if (!wrap.dataset.wired) {
    wrap.dataset.wired = '1';
    [...wrap.children].forEach((chip, i) => chip.addEventListener('click', () => applyFxPreset(FX_PRESETS[i])));
  }
  [...wrap.children].forEach((chip, i) => {
    const on = fxPresetMatches(FX_PRESETS[i], s);
    chip.classList.toggle('active', on);
    chip.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('.fx-card').forEach((c) => c.classList.toggle('is-on', (Number(s[c.dataset.fx]) || 0) > 0));
}
