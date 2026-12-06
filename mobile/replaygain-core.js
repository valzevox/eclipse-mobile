// Pure ReplayGain / YouTube loudnessDb to LoudnessEnhancer millibel converter (no DOM/storage/Capacitor).
function loudnessDbToGainMb(loudnessDb, maxBoostMb = 1200) {
  if (loudnessDb === null || loudnessDb === undefined) return 0;
  const db = Number(loudnessDb);
  if (!Number.isFinite(db)) return 0;
  const mb = Math.round(-db * 100);
  return Math.max(-1500, Math.min(maxBoostMb, mb));
}

module.exports = { loudnessDbToGainMb };
