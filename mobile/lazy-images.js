// A cover with loading="lazy" that never came into view is "still loading" for the browser, and a picture that is
// still loading is never let go: every list or Home row that left the page stayed in memory, with all its songs and
// listeners (measured on MuMu 2026-12-23: +13 MB for 4 lists opened and closed, without end).
// So a picture that has been off the page for a while and has not loaded loses its address; if the row comes back,
// so does the address.
const WAIT_MS = 1500;

function createLazyImages({ setTimer = setTimeout, waitMs = WAIT_MS } = {}) {
  const parked = new WeakMap(); // <img> -> the address it had
  let gone = new Set();
  let timer = 0;

  const pictures = (n) => (n && n.nodeType === 1 ? (n.tagName === 'IMG' ? [n] : n.querySelectorAll('img')) : []);

  function sweep() {
    timer = 0;
    const list = gone;
    gone = new Set();
    for (const img of list) {
      if (img.isConnected || img.complete) continue;
      const src = img.__eclipseSrc !== undefined ? img.__eclipseSrc : img.getAttribute('src');
      if (!src) continue;
      parked.set(img, src);
      img.removeAttribute('src');
    }
  }

  function removed(node) {
    for (const img of pictures(node)) if (!img.complete) gone.add(img);
    if (gone.size && !timer) timer = setTimer(sweep, waitMs);
  }

  function added(node) {
    for (const img of pictures(node)) {
      const src = parked.get(img);
      if (src === undefined) continue;
      parked.delete(img);
      if (!img.getAttribute('src') && img.__eclipseSrc === undefined) img.src = src;
    }
  }

  return { removed, added, sweep };
}

module.exports = { createLazyImages, WAIT_MS };
