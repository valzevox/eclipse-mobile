// Pure equal-power crossfade math (no DOM/storage/Capacitor).
const MIN_SEC = 3;
const MAX_SEC = 8;
const DEFAULT_SEC = 4;

function clampCrossfadeSec(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_SEC, Math.max(MIN_SEC, n));
}

function crossfadeGains(progress) {
  const p = Math.min(1, Math.max(0, Number(progress) || 0));
  const angle = p * (Math.PI / 2);
  return {
    outGain: Math.cos(angle),
    inGain: Math.sin(angle),
  };
}

module.exports = {
  MIN_SEC,
  MAX_SEC,
  DEFAULT_SEC,
  clampCrossfadeSec,
  crossfadeGains,
};
