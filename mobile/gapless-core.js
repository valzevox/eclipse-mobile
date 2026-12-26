// Pure gapless preload & handover decision logic (no DOM/storage/Capacitor).
const PRELOAD_WINDOW_SEC = 20;

function shouldPreloadNext(input) {
  if (!input || typeof input !== 'object') return false;
  const { currentTime, duration, enabled, preloadedId, nextTrackId } = input;
  if (!enabled || !nextTrackId || nextTrackId === preloadedId) return false;
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return false;
  const remaining = duration - currentTime;
  return remaining <= PRELOAD_WINDOW_SEC && remaining > 0.5;
}

function canHandover(input) {
  if (!input || typeof input !== 'object') return false;
  const { preloadedId, nextTrackId, readyState } = input;
  return Boolean(nextTrackId && preloadedId === nextTrackId && Number(readyState) >= 2);
}

module.exports = {
  PRELOAD_WINDOW_SEC,
  shouldPreloadNext,
  canHandover,
};
