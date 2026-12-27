// Songs an earlier install of Eclipse saved in Music/Eclipse. They stay on the phone when the app is taken off, but
// Android 11+ hides them from the new install until it may read music (MediaControlsPlugin.savedSongs). Moving to the
// Universal build needs such a reinstall. Asked for from Settings > Storage and after a backup was restored, never at
// the first start: most people have no such songs. The list of downloads is read at start, so Eclipse starts again.
(function (root) {
  // pure: what the row in Settings shows
  function rowState(st) {
    if (!st || !st.needed) return { show: false };
    return st.allowed ? { show: true, button: 'Allowed', done: true } : { show: true, button: 'Find', done: false };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { rowState };
    return;
  }

  const ASK_AFTER = 'eclipse_after_restore';
  const status = (ask) => {
    const n = root.EclipseNative;
    return n && n.savedSongs ? n.savedSongs(ask) : Promise.resolve(null);
  };

  async function paint() {
    const row = document.getElementById('saved-songs-item');
    const btn = document.getElementById('btn-saved-songs');
    if (!row || !btn) return;
    const r = rowState(await status(false));
    row.style.display = r.show ? '' : 'none';
    if (!r.show) return;
    root.EclipseI18n.text(btn, r.button);
    btn.disabled = r.done;
  }

  async function find() {
    const { Tm } = root.EclipseI18n;
    const core = root.EclipseCore;
    const st = await status(true);
    if (!st) return;
    if (!st.allowed) {
      core.toast(Tm("Allow Music and audio for Eclipse in the phone's settings, then press Find again"), 'info');
      return;
    }
    core.toast(Tm('Eclipse restarts to find your songs'), 'success');
    setTimeout(() => location.reload(), 900);
  }

  async function afterRestore() {
    let restored = false;
    try { restored = sessionStorage.getItem(ASK_AFTER) === '1'; sessionStorage.removeItem(ASK_AFTER); } catch (e) {}
    if (!restored) return;
    const st = await status(false);
    const { T, Tm } = root.EclipseI18n;
    if (st && st.needed && !st.allowed && root.confirm(T('Did Eclipse save songs on this phone before you installed it again? It can find them if you let it read music.'))) { find(); return; }
    root.EclipseCore.toast(Tm('Backup restored. Sign in to your music accounts again'), 'success');
  }

  function hook() {
    const btn = document.getElementById('btn-saved-songs');
    if (btn) btn.addEventListener('click', find);
    paint();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); }); // back from the phone's settings
    setTimeout(afterRestore, 1500);
  }

  root.EclipseSavedSongs = { restored: () => { try { sessionStorage.setItem(ASK_AFTER, '1'); } catch (e) {} } };
  if (root.EclipseCore) hook();
  else root.addEventListener('eclipse:ready', hook, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
