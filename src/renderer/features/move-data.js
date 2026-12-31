// Moving to a version that Android won't put over this one (another signing key): the old app has to go first, and
// Android deletes its data with it. So everything a person made goes into one file in Download/Eclipse, which stays,
// and the new install offers to read it. All profiles, their settings and the switches of the device; never sign-ins
// (they would lie readable in a shared folder) and not the songs kept inside the app.
// The update page (ui/update-notifier.js) drives save / website / uninstall; what is let back in is backup-core.js.
(function (root) {
  // switches of the device worth keeping; everything else in DEVICE describes the old install
  const DEVICE_KEYS = ['eclipse_perf_mode', 'eclipse_battery_saver', 'eclipse_fps_cap', 'eclipse_cache_limit_mb', 'eclipse_stream_timeout', 'eclipse_new_seen'];
  const ASKED = 'eclipse_move_asked';
  const KIND = 'eclipse-move';
  const validId = (id) => id === 'default' || /^[a-z0-9]{4,16}$/.test(String(id || ''));

  // pure: profiles [{ id, name, color, emoji, entries: [[key, value]] }] -> the file
  function makeBundle(B, { profiles, active, device, appVersion, isDevice }) {
    return {
      app: 'Eclipse', kind: KIND, version: 1, appVersion: String(appVersion || ''), exportedAt: new Date().toISOString(), active,
      device: Object.fromEntries(DEVICE_KEYS.filter((k) => typeof device[k] === 'string').map((k) => [k, device[k]])),
      profiles: profiles.map((p) => ({ id: p.id, name: p.name, color: p.color, emoji: p.emoji, data: B.makeBackup(p.entries, { isDevice }).data })),
    };
  }

  // pure: the file (parsed) -> what is written back; every profile goes through the same checks as a backup
  function readBundle(B, obj, { isDevice } = {}) {
    if (!obj || obj.kind !== KIND || !Array.isArray(obj.profiles)) throw new Error("That file isn't an Eclipse backup");
    const profiles = [];
    for (const p of obj.profiles.slice(0, 50)) {
      if (!p || !validId(p.id) || profiles.some((q) => q.id === p.id)) continue;
      const r = B.readBackup({ kind: 'eclipse-backup', data: p.data }, { isDevice });
      profiles.push({ id: p.id, name: p.name, color: p.color, emoji: p.emoji, entries: r.entries, counts: r.counts });
    }
    if (!profiles.length) throw new Error('That backup has nothing Eclipse can restore');
    const device = {};
    for (const k of DEVICE_KEYS) { const v = obj.device && obj.device[k]; if (typeof v === 'string' && v.length < 20000) device[k] = v; }
    const sum = (k) => profiles.reduce((n, p) => n + p.counts[k], 0);
    return { profiles, device, active: profiles.some((p) => p.id === obj.active) ? obj.active : profiles[0].id, counts: { playlists: sum('playlists'), favorites: sum('favorites') } };
  }

  if (typeof module === 'object' && module.exports) { module.exports = { makeBundle, readBundle, DEVICE_KEYS, KIND }; return; }

  const P = () => root.EclipseProfiles;
  const isDevice = (k) => P().isDevice(k);

  // -> { path } once the file is really there; throws when it could not be saved
  async function save() {
    const build = root.ECLIPSE_BUILD || {};
    // what is still on its way to the storage (the queue, Encore) is written first
    try { root.dispatchEvent(new Event('pagehide')); } catch (e) {}
    const device = {};
    for (const k of DEVICE_KEYS) { const v = localStorage.getItem(k); if (v !== null) device[k] = v; }
    const text = JSON.stringify(makeBundle(root.EclipseBackup, { profiles: P().exportAll(), active: P().id, device, appVersion: build.version, isDevice }));
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const name = `eclipse-data-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.json`;
    const n = root.EclipseNative;
    if (n && n.saveData) {
      try { return { path: (await n.saveData(name, text)).path }; } catch (e) { console.warn('saveData', e); }
    }
    // Android 9 and older without the storage permission: the person picks the place
    const r = await root.electronAPI.saveTextFile({ defaultName: name, content: text, kind: 'backup' });
    if (!r || !r.success) throw new Error("Couldn't save the backup");
    return { path: name };
  }

  function restore(obj) {
    const { T, Tf, Tm } = root.EclipseI18n;
    const core = root.EclipseCore;
    const got = readBundle(root.EclipseBackup, obj, { isDevice });
    if (!root.confirm([Tf('Bring back {0} playlists and {1} favorites?', got.counts.playlists, got.counts.favorites), T('Eclipse restarts afterwards.')].join('\n\n'))) return false;
    try { if (core.state && core.state.isPlaying) core.togglePlay(); if (core.audio) core.audio.pause(); } catch (e) {}
    try { if (core.state) core.state._queueRestored = false; } catch (e) {}
    try { if (root.EclipseSync && root.EclipseSync.stop) root.EclipseSync.stop(); } catch (e) {}
    const apply = () => {
      const ok = P().restoreAll(got, (k) => root.EclipseBackup.keepOnRestore(k, isDevice));
      for (const [k, v] of Object.entries(got.device)) { try { localStorage.setItem(k, v); } catch (e) {} }
      try { localStorage.setItem(ASKED, '1'); } catch (e) {}
      return ok;
    };
    if (apply()) core.toast(Tm('Backup restored. Restarting…'), 'success');
    else core.toast(Tm("The storage is full: part of the backup couldn't be restored"), 'error');
    if (root.EclipseSavedSongs) root.EclipseSavedSongs.restored();
    root.addEventListener('pagehide', apply); // the queue and Encore save on the way out; the backup wins
    setTimeout(() => location.reload(), 900);
    return true;
  }

  // ---------- the first start of a new install ----------
  const busy = () => document.hidden || !!document.querySelector('#splash, #eclipse-perm-intro, #eclipse-update-modal, .modal-backdrop.visible');
  const empty = () => ['devsize_playlists', 'devsize_favorites', 'devsize_history'].every((k) => { try { return !JSON.parse(localStorage.getItem(k) || '[]').length; } catch (e) { return true; } });

  function offer() {
    const box = document.createElement('div');
    box.id = 'eclipse-move-offer';
    box.setAttribute('role', 'dialog');
    box.innerHTML = '<div class="move-title" data-i18n>Had Eclipse on this phone before?</div>'
      + '<div class="move-text" data-i18n>Choose the eclipse-data file in Download/Eclipse, or a backup you saved, to get your playlists, favorites, history and settings back.</div>'
      + '<div class="upd-buttons"><button type="button" class="move-no" data-i18n>No, start new</button><button type="button" class="move-yes" data-i18n>Get my data back</button></div>';
    const done = () => { try { localStorage.setItem(ASKED, '1'); } catch (e) {} box.remove(); };
    box.querySelector('.move-no').addEventListener('click', done);
    // stays until a file was read: a cancelled file picker must not lose the offer
    box.querySelector('.move-yes').addEventListener('click', () => root.EclipsePickBackup());
    document.body.appendChild(box);
  }

  function start() {
    if (!root.Capacitor || root.Capacitor.getPlatform() !== 'android') return; // an iPhone update keeps the data
    try {
      if (localStorage.getItem(ASKED)) return;
      if (P().list().length > 1 || !empty()) { localStorage.setItem(ASKED, '1'); return; }
    } catch (e) { return; }
    const timer = setInterval(() => { if (busy()) return; clearInterval(timer); if (empty()) offer(); }, 1500);
  }

  root.EclipseMoveData = { KIND, save, restore };
  if (root.EclipseCore) start();
  else root.addEventListener('eclipse:ready', start, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
