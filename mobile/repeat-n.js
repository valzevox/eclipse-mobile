// Repeat-N-times runtime controller using repeat-n-core.
const { createRepeatNCounter } = require('./repeat-n-core');

module.exports = function repeatN() {
  if (typeof window === 'undefined') return;
  let counter = null;

  window.EclipseRepeatN = {
    set: (n) => { counter = Number(n) > 1 ? createRepeatNCounter(n) : null; },
    clear: () => { counter = null; },
    remaining: () => (counter ? counter.remaining() : 0),
    shouldRepeatOnEnd: () => (counter ? counter.onTrackEnd() : false),
  };

  window.addEventListener('eclipse:track', () => { counter = null; });
};
