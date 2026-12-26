// A-B loop & bookmark runtime controller using ab-loop-core. The panel is modules/loop-ui.js; it follows
// the 'eclipse:loop' event. The points belong to one song and go away with it; bookmarks are kept.
const { shouldLoopBack, validRange, setPoint, msUntilB, addBookmark, removeBookmark } = require('./ab-loop-core');

const KEY_BM = 'eclipse_bookmarks';

module.exports = function abLoop() {
  if (typeof window === 'undefined') return;
  let range = { a: null, b: null };
  let enabled = false;
  let song = '';
  let timer = null;

  const audioEl = () => window.EclipseCore && window.EclipseCore.audio;
  const changed = () => window.dispatchEvent(new Event('eclipse:loop'));
  const on = () => enabled && validRange(range.a, range.b);

  function stopTimer() { clearTimeout(timer); timer = null; }

  function check() {
    const audio = audioEl();
    if (!audio || !on()) return;
    const target = shouldLoopBack({ currentTime: audio.currentTime, a: range.a, b: range.b, enabled: true });
    if (target !== null) {
      stopTimer();
      audio.currentTime = target;
      return;
    }
    if (timer || audio.paused) return;
    const ms = msUntilB(audio.currentTime, range.b, audio.playbackRate);
    if (ms !== null) timer = setTimeout(() => { timer = null; if (!audio.paused) check(); }, ms);
  }

  function attachAudio() {
    const audio = audioEl();
    if (audio && !audio.__abAttached) {
      audio.__abAttached = true;
      audio.addEventListener('timeupdate', check);
      audio.addEventListener('pause', stopTimer);
    }
  }

  function move(point, t) {
    const audio = audioEl();
    range = setPoint(range, point, t, audio ? audio.duration : NaN);
    enabled = validRange(range.a, range.b); // both ends are there: it starts right away
    stopTimer();
    attachAudio();
    changed();
  }

  const all = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY_BM) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  };
  function keep(trackId, list) {
    if (!trackId) return [];
    const map = all();
    if (list.length) map[trackId] = list; else delete map[trackId];
    try { localStorage.setItem(KEY_BM, JSON.stringify(map)); } catch {}
    changed();
    return list;
  }

  function clear() {
    if (range.a === null && range.b === null && !enabled) return;
    range = { a: null, b: null };
    enabled = false;
    stopTimer();
    changed();
  }

  window.EclipseABLoop = {
    setA: (t) => move('a', t),
    setB: (t) => move('b', t),
    setEnabled: (v) => { enabled = Boolean(v) && validRange(range.a, range.b); stopTimer(); changed(); },
    clear,
    active: on,
    state: () => ({ a: range.a, b: range.b, enabled: on() }),
    getBookmarks: (trackId) => { const l = all()[trackId]; return Array.isArray(l) ? l : []; },
    addBookmark: (trackId, time, label) => keep(trackId, addBookmark(all()[trackId], time, label)),
    removeBookmark: (trackId, time) => keep(trackId, removeBookmark(all()[trackId], time)),
  };

  // also sent when the same song gets a new title or cover: only another song ends the loop
  window.addEventListener('eclipse:track', (e) => {
    const t = e.detail || {};
    const key = `${t.platform || ''}:${t.id || t.url || t.title || ''}`;
    attachAudio();
    if (key === song) return;
    song = key;
    clear();
    changed(); // the bookmarks of the new song
  });
  attachAudio();
};
