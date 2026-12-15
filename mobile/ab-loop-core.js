// Pure A-B loop and track bookmark helpers (no DOM/storage/Capacitor).
const MIN_LOOP = 0.5; // seconds: shorter than that is a slip of the finger
const END_GAP = 0.3; // B stays this far from the end, or the song is over before it gets there

function shouldLoopBack(input) {
  if (!input || typeof input !== 'object') return null;
  const { currentTime, a, b, enabled } = input;
  if (!enabled) return null;
  if (!Number.isFinite(currentTime) || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (b <= a || a < 0) return null;
  return currentTime >= b ? a : null;
}

const validRange = (a, b) => Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b - a >= MIN_LOOP;

// moves one end of the loop; the other end is dropped when the two no longer make a loop
function setPoint(range, point, time, duration) {
  const cur = range || {};
  let t = Number(time);
  if (!Number.isFinite(t)) return { a: cur.a ?? null, b: cur.b ?? null };
  t = Math.max(0, t);
  if (point === 'b' && Number.isFinite(duration) && duration > END_GAP) t = Math.min(t, duration - END_GAP);
  const next = { a: cur.a ?? null, b: cur.b ?? null, [point]: t };
  const other = point === 'a' ? 'b' : 'a';
  if (next[other] !== null && !validRange(next.a, next.b)) next[other] = null;
  return next;
}

// milliseconds until B, for a timer that is more exact than timeupdate (4 times a second); null: not close yet
function msUntilB(currentTime, b, rate) {
  const left = (b - currentTime) / (rate > 0 ? rate : 1);
  return left > 0 && left <= 0.6 ? Math.round(left * 1000) : null;
}

function addBookmark(list, time, label) {
  const base = Array.isArray(list) ? list.slice() : [];
  const t = Number(time);
  if (!Number.isFinite(t) || t < 0) return base;
  if (base.some((item) => Math.abs(item.time - t) < 0.5)) return base;
  base.push({ time: t, label: label ? String(label) : '' });
  base.sort((x, y) => x.time - y.time);
  return base;
}

function removeBookmark(list, time) {
  return (Array.isArray(list) ? list : []).filter((item) => item.time !== time);
}

module.exports = {
  MIN_LOOP,
  shouldLoopBack,
  validRange,
  setPoint,
  msUntilB,
  addBookmark,
  removeBookmark,
};
