const VENDORS_WITH_OWN_ISLAND = ['vivo', 'oplus', 'xiaomi'];

function decideOverlay(input) {
  const s = input && typeof input === 'object' ? input : {};
  const sdk = typeof s.sdk === 'number' ? s.sdk : 0;
  if (sdk < 28) return { show: false, reason: 'unsupported-sdk', locked: true };
  if (sdk >= 36) return { show: false, reason: 'android16', locked: true };
  const vendor = typeof s.vendor === 'string' ? s.vendor.trim().toLowerCase() : '';
  if (VENDORS_WITH_OWN_ISLAND.includes(vendor)) return { show: false, reason: 'vendor-island', locked: true };
  const setting = s.setting === 'on' ? 'on' : 'off';
  if (setting !== 'on') return { show: false, reason: 'off', locked: false };
  if (!s.hasPermission) return { show: false, reason: 'no-permission', locked: false };
  if (!s.hasCutout) return { show: false, reason: 'no-cutout', locked: false };
  if (s.landscape) return { show: false, reason: 'landscape', locked: false };
  if (s.appForeground) return { show: false, reason: 'app-foreground', locked: false };
  const pausedForMs = typeof s.pausedForMs === 'number' ? s.pausedForMs : 0;
  if (!s.playing && pausedForMs > 60000) return { show: false, reason: 'paused-too-long', locked: false };
  if (!s.playing) return { show: true, reason: 'ok-paused', locked: false };
  return { show: true, reason: 'ok', locked: false };
}

module.exports = { VENDORS_WITH_OWN_ISLAND, decideOverlay };
