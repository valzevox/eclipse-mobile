// Pure repeat-N-times track counter (no DOM/storage/Capacitor).
function createRepeatNCounter(targetCount) {
  let left = Math.max(0, Math.floor(Number(targetCount) || 0));
  return {
    remaining: () => left,
    onTrackEnd: () => {
      if (left > 1) {
        left -= 1;
        return true;
      }
      left = 0;
      return false;
    },
  };
}

module.exports = { createRepeatNCounter };
