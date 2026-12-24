// When Eclipse's own island (IslandOverlay.java) is on the screen. It is asked for in Settings and works on every
// maker's phone and every Android version from 8: islands made by the phone take only the apps they like.
// Sideways it hides itself (IslandOverlay).
function decideOverlay(input) {
  const s = input && typeof input === 'object' ? input : {};
  const sdk = typeof s.sdk === 'number' ? s.sdk : 0;
  if (sdk < 26) return { show: false, reason: 'unsupported-sdk' };
  if (s.setting !== 'on') return { show: false, reason: 'off' };
  if (!s.hasPermission) return { show: false, reason: 'no-permission' };
  if (s.appForeground) return { show: false, reason: 'app-foreground' };
  const pausedForMs = typeof s.pausedForMs === 'number' ? s.pausedForMs : 0;
  if (!s.playing && pausedForMs > 60000) return { show: false, reason: 'paused-too-long' };
  return { show: true, reason: s.playing ? 'ok' : 'ok-paused' };
}

module.exports = { decideOverlay };
