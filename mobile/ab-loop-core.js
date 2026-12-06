// Pure A-B loop and track bookmark helpers (no DOM/storage/Capacitor).
function shouldLoopBack(input) {
  if (!input || typeof input !== 'object') return null;
  const { currentTime, a, b, enabled } = input;
  if (!enabled) return null;
  if (!Number.isFinite(currentTime) || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (b <= a || a < 0) return null;
  return currentTime >= b ? a : null;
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

module.exports = {
  shouldLoopBack,
  addBookmark,
};
