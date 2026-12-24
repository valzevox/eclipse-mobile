// Gives cached memory back (drawn pictures, unused script objects, decoder leftovers; about 25-40 MB) once nobody needs
// it: 8 s after the app went out of sight (music goes on, and a small app is closed later by the phone), and 3 s after a
// video was let go. Newer Androids no longer ask apps to do so. Run by test/free-memory.test.js.
'use strict';

const HIDDEN_MS = 8000;
const VIDEO_MS = 3000;
const GAP_MS = 60000; // in sight: drawing everything again costs a little, so not on every tap

function createFreeMemory({ trim, hidden, busy, now = Date.now, later = setTimeout, cancel = clearTimeout }) {
  let timer = 0;
  let last = -Infinity;
  const plan = (ms, ok) => {
    cancel(timer);
    timer = later(() => { timer = 0; if (ok()) { last = now(); trim(); } }, ms);
  };
  return {
    seen() { if (hidden()) plan(HIDDEN_MS, hidden); else { cancel(timer); timer = 0; } },
    videoGone() { if (!hidden()) plan(VIDEO_MS, () => !busy() && now() - last >= GAP_MS); },
  };
}

module.exports = { createFreeMemory };
