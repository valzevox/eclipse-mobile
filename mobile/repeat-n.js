// Repeat-N-times runtime controller using repeat-n-core. The player asks shouldRepeatOnEnd() once each time a
// song ends (takeSongRepeat in modules/loop-ui.js); remaining() counts the play going on.
const { createRepeatNCounter } = require('./repeat-n-core');

module.exports = function repeatN() {
  if (typeof window === 'undefined') return;
  let counter = null;
  let total = 0;
  let song = '';
  const changed = () => window.dispatchEvent(new Event('eclipse:loop'));
  const clear = () => {
    if (!counter) return;
    counter = null;
    total = 0;
    changed();
  };

  window.EclipseRepeatN = {
    set: (n) => {
      const v = Math.min(99, Math.floor(Number(n) || 0));
      counter = v > 1 ? createRepeatNCounter(v) : null;
      total = counter ? v : 0;
      changed();
    },
    clear,
    total: () => total,
    remaining: () => (counter ? counter.remaining() : 0),
    shouldRepeatOnEnd: () => {
      if (!counter) return false;
      const again = counter.onTrackEnd();
      if (again) changed(); else clear();
      return again;
    },
  };

  // also sent when the same song gets a new title or cover: only another song ends the count
  window.addEventListener('eclipse:track', (e) => {
    const t = e.detail || {};
    const key = `${t.platform || ''}:${t.id || t.url || t.title || ''}`;
    if (key !== song) { song = key; clear(); }
  });
};
