// Pure durable state migration and debounced-write helpers (no DOM/IndexedDB/Capacitor).
const MIGRATE_KEYS = ['eclipse_queue', 'eclipse_history', 'eclipse_playlists', 'eclipse_liked'];

function collectLegacyKeys(storage, keys, prefix) {
  const out = {};
  if (!storage || typeof storage.getItem !== 'function' || !Array.isArray(keys)) return out;
  const p = prefix ? String(prefix) : '';
  for (let i = 0; i < keys.length; i++) {
    const fullKey = `${p}${keys[i]}`;
    const val = storage.getItem(fullKey);
    if (val !== null && val !== undefined) out[fullKey] = val;
  }
  return out;
}

function createDebouncedWriter(writeFn, delayMs) {
  const pending = new Map();
  let timer = null;
  const delay = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 250;

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    for (const [k, v] of pending.entries()) {
      writeFn(k, v);
    }
    pending.clear();
  }

  function schedule(key, value) {
    pending.set(key, value);
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  return { schedule, flush };
}

module.exports = {
  MIGRATE_KEYS,
  collectLegacyKeys,
  createDebouncedWriter,
};
