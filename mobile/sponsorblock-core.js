// Pure SponsorBlock segment filtering and skip-decision logic (no DOM/storage/Capacitor).
const DEFAULT_CATEGORIES = ['sponsor', 'selfpromo', 'music_offtopic'];

function parseSegments(raw, categories) {
  if (!Array.isArray(raw)) return [];
  const allowed = Array.isArray(categories) && categories.length ? new Set(categories) : new Set(DEFAULT_CATEGORIES);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    if (!allowed.has(item.category)) continue;
    const seg = item.segment;
    if (!Array.isArray(seg) || seg.length < 2) continue;
    const start = Number(seg[0]);
    const end = Number(seg[1]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    out.push({
      UUID: String(item.UUID || `${start}-${end}-${item.category}`),
      category: item.category,
      segment: [start, end],
    });
  }
  return out;
}

function segmentToSkip(time, segments, skipped) {
  if (!Number.isFinite(time) || !Array.isArray(segments) || !segments.length) return null;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (!s || !Array.isArray(s.segment)) continue;
    const uuid = s.UUID;
    if (skipped && typeof skipped.has === 'function' && skipped.has(uuid)) continue;
    const start = s.segment[0];
    const end = s.segment[1];
    if (time >= start && time < end - 0.5) {
      return { uuid, category: s.category, start, end };
    }
  }
  return null;
}

module.exports = {
  DEFAULT_CATEGORIES,
  parseSegments,
  segmentToSkip,
};
