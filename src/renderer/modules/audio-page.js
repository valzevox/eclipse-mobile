// modules/audio-page.js
// Audio on phones held upright: first a page of tiles (what there is and what is on), a tap opens that part on a page
// of its own with the whole sheet for it. The tiles are the tabs of the wider layouts, styled in mobile/mobile.css.
// Loaded as a classic script before app.js; shares the page's global scope with it.

const AUDIO_PAGES = { enhance: 'Enhancer', tempo: 'Speed & Pitch', effects: 'Audio FX', eq: 'Equalizer', sleep: 'Sleep', loop: 'Repeat' };

// what a tile says under its name: English and its values, for I18N (pure)
function audioTileState(name, s) {
  const on = (x) => [x ? 'On' : 'Off'];
  if (name === 'enhance') return s.hq && s.normalize ? ['{0} on', 2] : s.hq ? ['High Quality'] : s.normalize ? ['Normalize volume'] : ['Off'];
  if (name === 'tempo') return s.speed !== 1 ? [`${s.speed.toFixed(2)}x`] : s.pitch ? [`${s.pitch > 0 ? '+' : ''}{0} st`, s.pitch] : ['Normal'];
  if (name === 'effects') return s.fx === 'No effect' ? ['Off'] : [s.fx || 'On'];
  if (name === 'eq') return on(s.eq);
  if (name === 'sleep') return on(s.sleep);
  if (name === 'loop') return s.part ? ['One part'] : s.forever ? ['Forever'] : s.times > 1 ? ['{0} times', s.times] : ['Off'];
  return [''];
}

function audioPageFacts() {
  const a = effectiveAudioSettings() || {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const fx = FX_PRESETS.find((p) => fxPresetMatches(p, a));
  const L = window.EclipseABLoop;
  const N = window.EclipseRepeatN;
  const loop = L ? L.state() : {};
  return {
    hq: !!state.hqEnabled,
    normalize: !!toggleNormalize && toggleNormalize.classList.contains('active'),
    speed: num(a.speed, 1) * num(a.speedPitch, 1),
    pitch: num(a.pitch, 0),
    fx: fx ? fx.name : '',
    eq: [...Object.values(a.eq || {}), ...(a.eqBands || [])].some((v) => Math.abs(num(v, 0)) > 0.01),
    sleep: !!state.sleepTimer,
    part: loop.a != null && loop.b != null,
    forever: !!state.isRepeat,
    times: N ? N.total() : 1,
  };
}

function syncAudioTiles() {
  const facts = audioPageFacts();
  document.querySelectorAll('.audio-tab').forEach((tab) => {
    const label = tab.querySelector('.audio-tab-state');
    if (!label) return;
    const [text, ...values] = audioTileState(tab.dataset.audioTab, facts);
    I18N.text(label, text, ...values);
    tab.classList.toggle('is-on', !/^(Off|Normal)$/.test(text));
  });
}

function showAudioTiles() {
  if (!el.audioSettingsModal) return;
  el.audioSettingsModal.classList.add('audio-at-tiles');
  I18N.text(document.getElementById('audio-page-title'), 'Audio');
  syncAudioTiles();
}

function showAudioPage(name) {
  if (!el.audioSettingsModal) return;
  el.audioSettingsModal.classList.remove('audio-at-tiles');
  // sideways the tabs stay beside the page, so the title stays "Audio" there (mobile.css shows one of the two)
  I18N.text(document.getElementById('audio-page-title'), AUDIO_PAGES[name] || 'Audio');
}

// Back on a phone: from a part to the tiles first. True when there was something to go back from.
function audioPageBack() {
  const m = el.audioSettingsModal;
  const back = document.getElementById('btn-audio-back');
  if (!m || !m.classList.contains('visible') || m.classList.contains('audio-at-tiles') || !back || !back.offsetParent) return false;
  showAudioTiles();
  return true;
}

function wireAudioPage() {
  const back = document.getElementById('btn-audio-back');
  if (back) back.addEventListener('click', showAudioTiles);
  document.querySelectorAll('.audio-tab').forEach((tab) => tab.addEventListener('click', () => showAudioPage(tab.dataset.audioTab)));
}
