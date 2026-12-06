const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MIGRATE_KEYS,
  collectLegacyKeys,
  createDebouncedWriter,
} = require('../mobile/state-store-core');

test('collectLegacyKeys reads only non-null prefixed keys', () => {
  const store = new Map([
    ['p1_eclipse_queue', '[1,2]'],
    ['p1_eclipse_history', '["a"]'],
  ]);
  const mockStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null) };
  const out = collectLegacyKeys(mockStorage, MIGRATE_KEYS, 'p1_');
  assert.deepEqual(out, {
    p1_eclipse_queue: '[1,2]',
    p1_eclipse_history: '["a"]',
  });
});

test('createDebouncedWriter coalesces rapid writes and flushes', async () => {
  const writes = [];
  const w = createDebouncedWriter((k, v) => writes.push([k, v]), 20);
  w.schedule('k1', 'v1');
  w.schedule('k1', 'v2');
  assert.equal(writes.length, 0);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(writes, [['k1', 'v2']]);

  w.schedule('k2', 'v3');
  w.flush();
  assert.deepEqual(writes, [['k1', 'v2'], ['k2', 'v3']]);
});
