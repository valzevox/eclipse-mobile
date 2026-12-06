// Durable IndexedDB state store with one-time localStorage migration and fallback.
const { MIGRATE_KEYS, collectLegacyKeys, createDebouncedWriter } = require('./state-store-core');

const DB_NAME = 'eclipse_durable_v1';
const STORE_NAME = 'kv';
const MIGRATED_FLAG = 'eclipse_idb_migrated_v1';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb open failed'));
  });
}

module.exports = function stateStore() {
  if (typeof window === 'undefined') return;
  let dbPromise = null;
  const getDb = () => (dbPromise || (dbPromise = openDb().catch(() => null)));

  async function idbPut(key, val) {
    const db = await getDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }

  async function idbGet(key) {
    const db = await getDb();
    if (!db) return localStorage.getItem(key);
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result !== undefined ? req.result : localStorage.getItem(key));
        req.onerror = () => resolve(localStorage.getItem(key));
      } catch { resolve(localStorage.getItem(key)); }
    });
  }

  const writer = createDebouncedWriter((k, v) => {
    try { localStorage.setItem(k, v); } catch {}
    idbPut(k, v);
  }, 250);

  window.EclipseStateStore = {
    get: idbGet,
    set: (k, v) => writer.schedule(k, v),
    flush: () => writer.flush(),
  };

  if (localStorage.getItem(MIGRATED_FLAG) !== '1') {
    const legacy = collectLegacyKeys(localStorage, MIGRATE_KEYS, '');
    Promise.all(Object.entries(legacy).map(([k, v]) => idbPut(k, v))).then(() => {
      try { localStorage.setItem(MIGRATED_FLAG, '1'); } catch {}
    }).catch(() => {});
  }
};
