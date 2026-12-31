// Profiles: several people on one device, each with their own playlists, favorites, history, Encore stats,
// queue, look, sound and lyrics settings, and their own Sync group. All of that lives in localStorage, so a
// profile is simply its own set of keys there: the first profile keeps the plain keys it always had (nothing to
// migrate), every other profile stores its keys as "eclipse_p:<id>:<key>". Loaded before every other script, this
// file makes localStorage show only the open profile, so the rest of the app never has to know. The few keys in
// DEVICE belong to the device and are shared by every profile. Switching profiles reloads the page.
// No DOM: profiles.js draws Settings → Profiles and the switcher, test/profiles-core.test.js runs this in Node.
(function (root) {
  const LIST = 'eclipse_profiles'; // [{ id, name, color, emoji, created }]
  const ACTIVE = 'eclipse_profile_active';
  const PREFIX = 'eclipse_p:';
  const FIRST = 'default'; // the profile with the plain keys

  // shared by every profile on this device. Hardware acceleration and the music and download folders aren't in
  // localStorage at all (main.js keeps them), and neither are the song cache, downloads and lyrics.
  const DEVICE = new Set([
    LIST, ACTIVE,
    // the window, the tray and the keyboard belong to the computer
    'eclipse_tray_on_close', 'eclipse_global_media_keys', 'eclipse_win_global_media_keys', 'eclipse_hide_titlebar',
    // what this device can handle
    'eclipse_perf_mode', 'eclipse_battery_saver', 'eclipse_fps_cap', 'eclipse_cache_limit_mb', 'eclipse_stream_timeout', 'eclipse_audio_output_device',
    // asked, shown or done once per device
    'eclipse_update_found', 'eclipse_update_last', 'eclipse_update_snooze', 'eclipse_welcome_done', 'eclipse_move_asked', 'eclipse_bg_asked', 'eclipse_holiday_seen', 'eclipse_new_seen',
    'eclipse_scale_rebased_v2', 'eclipse_debug_log',
    // installation-specific state, exit diagnostics, and durable storage migration markers
    'eclipse_exit_reports', 'eclipse_installed_flavor', 'eclipse_installed_asset_pattern',
    'eclipse_durable_v1', 'eclipse_idb_migrated_v1',
    // a copy of the open language's translations for a quick start (i18n.js); which language is per profile
    'eclipse_i18n_snap',
  ]);
  // how a song sounds, worked out once per device; logins the in-app server keeps for every profile (bridge.js)
  const DEVICE_PREFIXES = ['eclipse_audio_analysis_', 'eclipse_secret_'];
  const isDevice = (k) => DEVICE.has(k) || DEVICE_PREFIXES.some((p) => k.startsWith(p));

  const COLORS = ['#D0BCFF', '#A8C7FA', '#7FD8C0', '#C5E1A5', '#FDD663', '#FFB59A', '#F4A7C6', '#B8C4D0'];

  // ---------- keys ----------
  const nsOf = (id) => (id === FIRST ? '' : `${PREFIX}${id}:`);
  // where profile `id` keeps `key`
  const rawKey = (id, key) => (isDevice(key) ? key : nsOf(id) + key);
  // the key profile `id` sees for a stored key, or null when it belongs to another profile
  function ownKey(id, raw) {
    if (raw.startsWith(PREFIX)) {
      const ns = nsOf(id);
      if (!ns || !raw.startsWith(ns)) return null;
      const key = raw.slice(ns.length);
      return isDevice(key) ? null : key;
    }
    return id === FIRST || isDevice(raw) ? raw : null;
  }
  // the stored keys that are profile `id`'s own (not the device's)
  const ownRawKeys = (store, id) => store.keys().filter((r) => (id === FIRST ? !r.startsWith(PREFIX) && !isDevice(r) : r.startsWith(nsOf(id))));

  // localStorage as profile `id` sees it. `store` is the real storage: { get, set, remove, keys } (a Map in tests).
  function view(store, id) {
    const keys = () => { const out = []; for (const r of store.keys()) { const k = ownKey(id, r); if (k !== null) out.push(k); } return out; };
    return {
      getItem: (k) => store.get(rawKey(id, k)),
      setItem: (k, v) => store.set(rawKey(id, k), v),
      removeItem: (k) => store.remove(rawKey(id, k)),
      key: (i) => { const ks = keys(); i = Number(i) >>> 0; return i < ks.length ? ks[i] : null; },
      get length() { return keys().length; },
      keys,
      // this profile's own keys; the device's and the other profiles' stay
      clear: () => { for (const r of ownRawKeys(store, id)) store.remove(r); },
    };
  }

  // ---------- the profiles on this device ----------
  const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
  const cleanName = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 24);
  const cleanEmoji = (s) => String(s == null ? '' : s).trim().slice(0, 16);
  const cleanColor = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c).toUpperCase() : '');
  const firstProfile = () => ({ id: FIRST, name: 'Me', color: COLORS[0], emoji: '', created: 0 });
  const validId = (id) => id === FIRST || /^[a-z0-9]{4,16}$/.test(String(id || ''));

  function list(store) {
    const saved = parse(store.get(LIST));
    const out = [];
    for (const p of Array.isArray(saved) ? saved : []) {
      if (!p || !validId(p.id) || out.some((q) => q.id === p.id)) continue;
      // anything else stored with a profile (an account it is signed in to, one day) is kept as it is
      out.push({ ...p, name: cleanName(p.name) || 'Profile', color: cleanColor(p.color) || COLORS[out.length % COLORS.length], emoji: cleanEmoji(p.emoji), created: Number(p.created) || 0 });
    }
    // nobody has opened Profiles yet: the plain keys are the one profile there is
    if (!out.length) out.push(firstProfile());
    // a profile whose things are stored but that isn't listed (the list was lost) comes back instead of staying hidden
    for (const r of store.keys()) {
      if (!r.startsWith(PREFIX)) continue;
      const id = r.slice(PREFIX.length, r.indexOf(':', PREFIX.length));
      if (validId(id) && id !== FIRST && !out.some((p) => p.id === id)) out.push({ id, name: `Profile ${out.length + 1}`, color: COLORS[out.length % COLORS.length], emoji: '', created: 0 });
    }
    return out;
  }
  const save = (store, profiles) => store.set(LIST, JSON.stringify(profiles));

  // the profile to open: the one picked last, or the first one
  function activeId(store) {
    const id = store.get(ACTIVE);
    const profiles = list(store);
    return profiles.some((p) => p.id === id) ? id : profiles[0].id;
  }

  const randomId = () => {
    const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
    const bytes = c ? [...c.getRandomValues(new Uint8Array(8))] : Array.from({ length: 8 }, () => Math.floor(Math.random() * 256));
    return bytes.map((b) => (b % 36).toString(36)).join('');
  };

  // a new, empty profile: default settings, nothing in it
  function create(store, opts = {}) {
    const profiles = list(store);
    let id = randomId();
    while (id === FIRST || profiles.some((p) => p.id === id) || store.keys().some((r) => r.startsWith(nsOf(id)))) id = randomId();
    const used = new Set(profiles.map((p) => p.color));
    const p = {
      id,
      name: cleanName(opts.name) || `Profile ${profiles.length + 1}`,
      color: cleanColor(opts.color) || COLORS.find((c) => !used.has(c)) || COLORS[profiles.length % COLORS.length],
      emoji: cleanEmoji(opts.emoji),
      created: Date.now(),
    };
    if (opts.ytAccountId) p.ytAccountId = String(opts.ytAccountId).slice(0, 64);
    save(store, [...profiles, p]);
    return p;
  }

  // name, color and emoji; the id never changes
  function update(store, id, patch = {}) {
    const profiles = list(store);
    const p = profiles.find((q) => q.id === id);
    if (!p) return null;
    if ('name' in patch && cleanName(patch.name)) p.name = cleanName(patch.name);
    if ('color' in patch && cleanColor(patch.color)) p.color = cleanColor(patch.color);
    if ('emoji' in patch) p.emoji = cleanEmoji(patch.emoji);
    // the YouTube account this profile is signed in to (app.js); '' unlinks it
    if ('ytAccountId' in patch) { const a = String(patch.ytAccountId || '').slice(0, 64); if (a) p.ytAccountId = a; else delete p.ytAccountId; }
    save(store, profiles);
    return p;
  }

  // deletes the profile and everything in it. The open profile can't be deleted (so one always stays).
  function remove(store, id, openId) {
    const profiles = list(store);
    if (id === openId || !profiles.some((p) => p.id === id) || profiles.length < 2) return false;
    for (const r of ownRawKeys(store, id)) store.remove(r);
    save(store, profiles.filter((p) => p.id !== id));
    if (store.get(ACTIVE) === id) store.set(ACTIVE, openId);
    return true;
  }

  // got: { profiles: [{ id, name, color, emoji, entries }], active }. Profiles that are only here stay.
  // -> false when something did not fit into the storage
  function restoreAll(store, got, keep) {
    let ok = true;
    const put = (k, v) => { try { store.set(k, v); } catch (e) { ok = false; } };
    const back = got.profiles.filter((p) => validId(p.id));
    for (const p of back) {
      for (const r of ownRawKeys(store, p.id)) { const k = ownKey(p.id, r); if (!keep(k) && !(k in p.entries)) store.remove(r); }
      for (const [k, v] of Object.entries(p.entries)) if (!isDevice(k)) put(rawKey(p.id, k), v);
    }
    const old = list(store).filter((p) => !back.some((q) => q.id === p.id));
    put(LIST, JSON.stringify([...back.map((p, i) => ({ id: p.id, name: cleanName(p.name) || `Profile ${i + 1}`, color: cleanColor(p.color) || COLORS[i % COLORS.length], emoji: cleanEmoji(p.emoji), created: 0 })), ...old]));
    if (back.some((p) => p.id === got.active)) put(ACTIVE, got.active);
    return ok;
  }

  // the profile the next start opens
  function setActive(store, id) {
    const profiles = list(store);
    if (!profiles.some((p) => p.id === id)) return false;
    save(store, profiles);
    store.set(ACTIVE, id);
    return true;
  }

  // ---------- in the app ----------
  // Puts the open profile between the app and localStorage: Storage.prototype for getItem/setItem/removeItem/key/
  // clear/length, and window.localStorage itself for Object.keys(localStorage), localStorage.foo and `for in`.
  // Later patches of Storage.prototype (app.js for a full storage, sync.js to notice changes) wrap these, so they
  // see the keys as the app writes them.
  function install(win) {
    if (win.EclipseProfiles) return win.EclipseProfiles;
    let ls;
    try { ls = win.localStorage; } catch (e) { return null; } // storage switched off: nothing to keep apart
    const P = win.Storage && win.Storage.prototype;
    const lengthOf = P && Object.getOwnPropertyDescriptor(P, 'length');
    if (!ls || !P || !lengthOf || !lengthOf.get) return null;
    const native = { getItem: P.getItem, setItem: P.setItem, removeItem: P.removeItem, key: P.key, clear: P.clear, length: lengthOf.get };
    const store = {
      get: (k) => native.getItem.call(ls, k),
      set: (k, v) => native.setItem.call(ls, k, v),
      remove: (k) => native.removeItem.call(ls, k),
      keys: () => { const out = []; for (let i = 0, n = native.length.call(ls); i < n; i++) out.push(native.key.call(ls, i)); return out; },
    };
    // fixed for the life of the page: what is saved on the way out (the queue, Encore) still lands in this profile
  // Auto-migrate legacy Eclipse keys to Eclipse namespace on first boot (transparent copy)
  function autoMigrateMurielKeys(store) {
    try {
      const keys = store.keys ? store.keys() : [];
      const mapping = [
        ['eclipse_profiles', 'eclipse_profiles'],
        ['eclipse_profile_active', 'eclipse_profile_active'],
        ['eclipse_sync_group', 'eclipse_sync_group'],
        ['eclipse_sync_device', 'eclipse_sync_device'],
        ['eclipse_lastfm_enabled', 'eclipse_lastfm_enabled'],
        ['eclipse_listens_v1', 'eclipse_listens_v1']
      ];
      mapping.forEach(([oldKey, newKey]) => {
        const val = store.get(oldKey);
        if (val != null && store.get(newKey) == null) {
          store.set(newKey, val);
        }
      });
    } catch (e) {}
  }
    autoMigrateMurielKeys(store);
    const id = activeId(store);
    const v = view(store, id);
    let proxy = null;
    const ours = (s) => s === ls || (s != null && s === proxy);
    P.getItem = function getItem(k) { return ours(this) ? v.getItem(String(k)) : native.getItem.apply(this, arguments); };
    P.setItem = function setItem(k, val) { return ours(this) ? v.setItem(String(k), String(val)) : native.setItem.apply(this, arguments); };
    P.removeItem = function removeItem(k) { return ours(this) ? v.removeItem(String(k)) : native.removeItem.apply(this, arguments); };
    P.key = function key(i) { return ours(this) ? v.key(i) : native.key.apply(this, arguments); };
    P.clear = function clear() { return ours(this) ? v.clear() : native.clear.apply(this, arguments); };
    Object.defineProperty(P, 'length', { configurable: true, enumerable: true, get() { return ours(this) ? v.length : native.length.call(this); } });

    try {
      const item = (k) => typeof k === 'string' && !(k in P);
      proxy = new Proxy(Object.create(P), {
        get: (t, k) => { if (!item(k)) return Reflect.get(P, k, proxy); const val = v.getItem(k); return val === null ? undefined : val; },
        set: (t, k, val) => { if (typeof k === 'string') v.setItem(k, String(val)); return true; },
        has: (t, k) => (item(k) ? v.getItem(k) !== null : k in P),
        deleteProperty: (t, k) => { if (typeof k === 'string') v.removeItem(k); return true; },
        ownKeys: () => v.keys(),
        getOwnPropertyDescriptor: (t, k) => {
          const val = item(k) ? v.getItem(k) : null;
          return val === null ? undefined : { value: val, writable: true, enumerable: true, configurable: true };
        },
        defineProperty: (t, k, d) => { if (typeof k === 'string' && 'value' in d) v.setItem(k, String(d.value)); return true; },
      });
      Object.defineProperty(win, 'localStorage', { configurable: true, enumerable: true, get: () => proxy });
      if (win.localStorage !== proxy) proxy = null;
    } catch (e) { proxy = null; } // getItem & co. above still keep the profiles apart

    const api = {
      id,
      current: () => list(store).find((p) => p.id === id) || firstProfile(),
      list: () => list(store),
      create: (opts) => create(store, opts),
      update: (pid, patch) => update(store, pid, patch),
      remove: (pid) => remove(store, pid, id),
      // opens with the next load; profiles.js stops the music and reloads
      open: (pid) => setActive(store, pid),
      // one key of any profile, without opening it (song counts in Settings, the phone's song cache)
      peek: (pid, key) => store.get(rawKey(pid, key)),
      isDevice,
      COLORS,
      // every profile with its own keys, and back again (move-data.js). `keep(key)`: what a restore leaves alone.
      exportAll: () => list(store).map((q) => ({ ...q, entries: ownRawKeys(store, q.id).map((r) => [ownKey(q.id, r), store.get(r)]) })),
      restoreAll: (got, keep) => restoreAll(store, got, keep),
    };
    win.EclipseProfiles = api;
    win.EclipseProfiles = api;
    return api;
  }

  const api = { PREFIX, FIRST, LIST, ACTIVE, DEVICE, COLORS, isDevice, rawKey, ownKey, view, list, activeId, create, update, remove, setActive, restoreAll, install };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else install(root);
})(typeof window !== 'undefined' ? window : globalThis);
