// Eclipse's words outside the page (notification buttons, channels, the island, the quick-settings tile: Words.java)
// follow the language picked in the app.
const WORDS = ['Previous', 'Next', 'Play', 'Pause', 'Play or pause', 'Playback', "The song that's playing, with play, pause and skip",
  'Now playing in the island', 'App updates', 'Download progress and install of new Eclipse versions', 'Downloading Eclipse v{0}',
  'Checking the file…', 'Eclipse v{0} is ready', 'Tap to install the update', 'Eclipse update failed', 'Open Eclipse to try again'];

// only what is translated by now, or all of it back to English
function nativeWords(i18n) {
  const out = {};
  for (const w of WORDS) {
    const t = i18n.T(w);
    if (i18n.lang === 'en' || t !== w) out[w] = t;
  }
  return out;
}

function wireNativeWords(plugin, onSent) {
  const i18n = window.EclipseI18n;
  if (!i18n) return;
  let last = '';
  let timer = null;
  const send = () => {
    const words = nativeWords(i18n);
    const now = JSON.stringify(words);
    if (now === last || now === '{}') return;
    last = now;
    plugin.setWords({ words }).then(onSent).catch(() => {});
  };
  // several batches of words arrive one after another
  const later = () => { clearTimeout(timer); timer = setTimeout(send, 600); };
  window.addEventListener('eclipse:i18n', later);
  later();
}

module.exports = { WORDS, nativeWords, wireNativeWords };
