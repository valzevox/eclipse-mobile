// A-B loop & bookmark runtime controller using ab-loop-core.
const { shouldLoopBack, addBookmark } = require('./ab-loop-core');

const KEY_BM = 'eclipse_bookmarks';

module.exports = function abLoop() {
  if (typeof window === 'undefined') return;
  let a = null;
  let b = null;
  let enabled = false;

  function onTimeUpdate() {
    const audio = window.EclipseCore && window.EclipseCore.audio;
    if (!audio) return;
    const target = shouldLoopBack({ currentTime: audio.currentTime, a, b, enabled });
    if (target !== null) {
      if (typeof window.EclipseCore.seek === 'function') window.EclipseCore.seek(target);
      else audio.currentTime = target;
    }
  }

  function attachAudio() {
    const audio = window.EclipseCore && window.EclipseCore.audio;
    if (audio && !audio.__abAttached) {
      audio.__abAttached = true;
      audio.addEventListener('timeupdate', onTimeUpdate);
    }
  }

  window.EclipseABLoop = {
    setA: (t) => { a = Number(t); },
    setB: (t) => { b = Number(t); },
    setEnabled: (on) => { enabled = Boolean(on); },
    clear: () => { a = null; b = null; enabled = false; },
    getBookmarks: (trackId) => {
      try {
        const all = JSON.parse(localStorage.getItem(KEY_BM) || '{}');
        return Array.isArray(all[trackId]) ? all[trackId] : [];
      } catch { return []; }
    },
    addBookmark: (trackId, time, label) => {
      try {
        const all = JSON.parse(localStorage.getItem(KEY_BM) || '{}');
        all[trackId] = addBookmark(all[trackId], time, label);
        localStorage.setItem(KEY_BM, JSON.stringify(all));
        return all[trackId];
      } catch { return []; }
    },
  };

  window.addEventListener('eclipse:track', () => {
    enabled = false;
    attachAudio();
  });
  attachAudio();
};
