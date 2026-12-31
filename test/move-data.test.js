// An update signed with another key: everything into one file that outlives the app, and back again.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..', 'src', 'renderer');
const M = require(path.join(R, 'features', 'move-data.js'));
const B = require(path.join(R, 'features', 'backup-core.js'));
const P = require(path.join(R, 'features', 'profiles-core.js'));

const song = { id: 'dQw4w9WgXcQ', title: 'Song', platform: 'youtube' };
const fakeWindow = (seed) => {
  const m = new Map(Object.entries(seed));
  class Storage {
    getItem(k) { return m.has(k) ? m.get(k) : null; }
    setItem(k, v) { m.set(k, String(v)); }
    removeItem(k) { m.delete(k); }
    key(i) { return [...m.keys()][i] ?? null; }
    clear() { m.clear(); }
    get length() { return m.size; }
  }
  const win = { Storage, localStorage: new Storage() };
  return { api: P.install(win), m };
};

const old = {
  eclipse_profiles: JSON.stringify([{ id: 'default', name: 'Me', color: '#D0BCFF' }, { id: 'abcd1234', name: 'Kid', color: '#A8C7FA' }]),
  eclipse_profile_active: 'abcd1234',
  devsize_playlists: JSON.stringify([{ id: 'p1', name: 'Mine', tracks: [song] }]),
  devsize_favorites: JSON.stringify([song]),
  eclipse_volume: '0.5',
  eclipse_perf_mode: '1',
  eclipse_secret_x: 'login',
  eclipse_listenbrainz_token: 'token',
  'eclipse_p:abcd1234:devsize_playlists': JSON.stringify([{ id: 'p2', name: 'Kids', tracks: [song, { ...song, id: 'aaaaaaaaaaa' }] }]),
  'eclipse_p:abcd1234:eclipse_listenbrainz_token': 'token2',
};
const bundleOf = ({ api, m }) => M.makeBundle(B, { profiles: api.exportAll(), active: api.id, device: { eclipse_perf_mode: m.get('eclipse_perf_mode'), eclipse_secret_x: 'login' }, appVersion: '1.3.1', isDevice: api.isDevice });

test('all profiles, their settings and the device switches come back; sign-ins are not in the file', () => {
  const text = JSON.stringify(bundleOf(fakeWindow(old)));
  assert.doesNotMatch(text, /login|token/);
  const fresh = fakeWindow({ eclipse_secret_x: 'new login', eclipse_ui_lang: 'en' });
  const got = M.readBundle(B, JSON.parse(text), { isDevice: fresh.api.isDevice });
  assert.deepEqual(got.counts, { playlists: 2, favorites: 1 });
  assert.equal(got.device.eclipse_perf_mode, '1');
  assert.equal(fresh.api.restoreAll(got, (k) => B.keepOnRestore(k, fresh.api.isDevice)), true);
  assert.equal(JSON.parse(fresh.m.get('devsize_playlists'))[0].name, 'Mine');
  assert.equal(JSON.parse(fresh.m.get('eclipse_p:abcd1234:devsize_playlists'))[0].tracks.length, 2);
  assert.equal(fresh.m.get('eclipse_profile_active'), 'abcd1234');
  assert.equal(fresh.m.get('eclipse_volume'), '0.5');
  assert.equal(fresh.m.get('eclipse_secret_x'), 'new login');
  assert.deepEqual(fresh.api.list().map((p) => p.name), ['Me', 'Kid']);
});

test('restoring twice gives the same, and a profile made since stays', () => {
  const got = M.readBundle(B, bundleOf(fakeWindow(old)), { isDevice: P.isDevice });
  const w = fakeWindow({});
  w.api.create({ name: 'New' });
  for (let i = 0; i < 2; i++) w.api.restoreAll(got, (k) => B.keepOnRestore(k, P.isDevice));
  assert.deepEqual(w.api.list().map((p) => p.name), ['Me', 'Kid', 'New']);
});

test('a full storage is reported, a foreign or broken file is refused', () => {
  const got = M.readBundle(B, bundleOf(fakeWindow(old)), { isDevice: P.isDevice });
  const w = fakeWindow({});
  w.m.set = () => { throw new Error('quota'); };
  assert.equal(w.api.restoreAll(got, () => false), false);
  for (const bad of [null, {}, { kind: M.KIND }, { kind: M.KIND, profiles: [] }, { kind: M.KIND, profiles: [{ id: '../x', data: {} }] }]) assert.throws(() => M.readBundle(B, bad, {}));
});

test('the old app is only removed after the file was written, and only when the update could not go over it', () => {
  const u = fs.readFileSync(path.join(R, 'ui', 'update-notifier.js'), 'utf8');
  assert.match(u, /if \(needsReinstall\(st\.error\)\) \{\s*startMove\(\);/);
  const remove = u.slice(u.indexOf('async function removeOld'), u.indexOf('function paintNative'));
  assert.ok(remove.indexOf('EclipseMoveData.save()') < remove.indexOf('askUninstall()'));
  assert.match(remove, /catch \(e\) \{ move = \{ step: 'save', path: '', failed: true \}; paintMove\(\); return; \}/);
  assert.equal(u.split('askUninstall').length, 2);
  // a file of an earlier install is never deleted: only the uri this install remembered
  const java = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/io/github/cloverscripts/muriel/DataMove.java'), 'utf8');
  assert.deepEqual([...java.matchAll(/cr\.delete\(([^,]+),/g)].map((m) => m[1]), ['uri', 'Uri.parse(before)']);
});
