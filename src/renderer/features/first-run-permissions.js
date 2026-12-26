// First run on Android: ask for the permissions up front, one row each with the reason (user request 2026-12-22).
// The desktop has welcome.html; on phones Capacitor opens index.html straight away, so this is an overlay there.
// Shown once on a fresh install (no eclipse_perm_intro_done, and no eclipse_bg_asked: phones that already ran the
// app have that key). Skip is always possible; the updater and the first song still ask later for what is missing.
(function (root) {
  const DONE = 'eclipse_perm_intro_done';

  // pure: should the step show?
  function shouldShowPermIntro(env) {
    const e = env || {};
    if (e.platform !== 'android') return false;
    return !e.done && !e.ranBefore;
  }

  // pure: rows for what each permission answered (true = allowed, false = not yet, null = unknown / not needed)
  function permRows(st) {
    const s = st || {};
    return [
      { key: 'notify', title: 'Notifications', reason: 'Shows the music controls and the progress of app updates.', allowed: s.notify },
      { key: 'install', title: 'Install unknown apps', reason: 'Lets Eclipse install its own updates.', allowed: s.install },
      { key: 'background', title: 'Play in the background', reason: 'Keeps the music on when the screen is off or another app is open.', allowed: s.background },
      // only on phones whose own island does not take Eclipse (mobile/own-island.js); null elsewhere
      { key: 'island', title: 'Display over other apps', reason: 'Shows the song in an island at the top of the screen while you use other apps.', allowed: s.island },
    ].filter((r) => r.key !== 'island' || typeof s.island === 'boolean');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { shouldShowPermIntro, permRows, DONE };
    return;
  }

  const platform = () => (root.Capacitor && root.Capacitor.getPlatform ? root.Capacitor.getPlatform() : 'web');

  async function readStatus() {
    const out = { notify: null, install: null, background: null, island: null };
    try { const s = root.EclipseIsland && await root.EclipseIsland.status(); if (s && typeof s.notifications === 'boolean') out.notify = s.notifications; } catch (_) {}
    try { const u = root.EclipseNative && root.EclipseNative.updater && await root.EclipseNative.updater.status(); if (u) out.install = !!u.canInstall; } catch (_) {}
    try { if (root.EclipseBackground) out.background = await root.EclipseBackground.allowed(); } catch (_) {}
    try { if (root.EclipseIsland && root.EclipseIsland.wantsOwn && await root.EclipseIsland.wantsOwn()) out.island = await root.EclipseIsland.overlay.allowed(); } catch (_) {}
    return out;
  }

  async function ask(key) {
    if (key === 'notify' && root.EclipseIsland) {
      localStorage.setItem('eclipse_island_asked', '1');
      await root.EclipseIsland.allow({ settings: false });
    } else if (key === 'install' && root.EclipseNative && root.EclipseNative.updater) {
      await root.EclipseNative.updater.openPermission();
    } else if (key === 'background' && root.EclipseBackground) {
      localStorage.setItem('eclipse_bg_asked', '1');
      await root.EclipseBackground.allow();
    } else if (key === 'island' && root.EclipseIsland) {
      root.EclipseIsland.overlay.setEnabled(true);
      root.dispatchEvent(new Event('eclipse:overlay'));
      await root.EclipseIsland.overlay.allow();
    }
  }

  const css = `
#eclipse-perm-intro{position:fixed;inset:0;z-index:999997;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.72);padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom))}
#eclipse-perm-intro .pi-card{width:100%;max-width:460px;background:#121214;background:color-mix(in srgb,#121214 88%,transparent);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.08);border-radius:28px;padding:22px;color:#fff;box-shadow:0 0 40px rgba(168,85,247,.18)}
#eclipse-perm-intro h3{margin:0 0 4px;font-size:20px;font-weight:700}
#eclipse-perm-intro .pi-sub{margin:0 0 14px;font-size:13px;opacity:.7}
#eclipse-perm-intro .pi-row{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,.08)}
#eclipse-perm-intro .pi-txt{flex:1;min-width:0}
#eclipse-perm-intro .pi-t{font-weight:600;font-size:14px}
#eclipse-perm-intro .pi-r{font-size:12px;opacity:.65;margin-top:2px}
#eclipse-perm-intro button{min-height:44px;min-width:44px;border:none;border-radius:999px;font-weight:700;font-size:13px;cursor:pointer}
#eclipse-perm-intro .pi-allow{padding:0 18px;background:#a855f7;color:#fff;box-shadow:0 0 12px rgba(168,85,247,.45)}
#eclipse-perm-intro .pi-ok{padding:0 14px;background:rgba(30,215,96,.14);color:#4ade80;pointer-events:none}
#eclipse-perm-intro .pi-foot{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}
#eclipse-perm-intro .pi-skip{padding:0 20px;background:rgba(255,255,255,.08);color:#d4d4d8}
#eclipse-perm-intro .pi-done{padding:0 22px;background:#a855f7;color:#fff}`;

  let box = null;

  async function paint() {
    if (!box) return;
    const st = await readStatus();
    const rows = permRows(st).filter((r) => r.allowed !== null);
    const list = box.querySelector('.pi-list');
    list.innerHTML = rows.map((r) => `<div class="pi-row" data-key="${r.key}"><div class="pi-txt"><div class="pi-t" data-i18n>${r.title}</div><div class="pi-r" data-i18n>${r.reason}</div></div>${
      r.allowed ? '<button type="button" class="pi-ok" tabindex="-1" data-i18n>Allowed</button>' : '<button type="button" class="pi-allow" data-i18n>Allow</button>'}</div>`).join('');
    const allOk = rows.every((r) => r.allowed);
    box.querySelector('.pi-done').style.display = allOk ? '' : 'none';
    window.EclipseI18n.text(box.querySelector('.pi-skip'), allOk ? 'Close' : 'Skip');
  }

  function close() {
    localStorage.setItem(DONE, '1');
    document.removeEventListener('visibilitychange', onBack);
    if (box) box.remove();
    box = null;
  }

  // back from the phone's Settings: rows update
  function onBack() { if (!document.hidden) setTimeout(paint, 300); }

  function open() {
    if (!document.getElementById('eclipse-perm-intro-css')) {
      const st = document.createElement('style');
      st.id = 'eclipse-perm-intro-css';
      st.textContent = css;
      document.head.appendChild(st);
    }
    box = document.createElement('div');
    box.id = 'eclipse-perm-intro';
    box.innerHTML = '<div class="pi-card"><h3 data-i18n>Allow a few things</h3><p class="pi-sub" data-i18n>So Eclipse works at its best. You can change this in Settings at any time.</p><div class="pi-list"></div><div class="pi-foot"><button type="button" class="pi-skip" data-i18n>Skip</button><button type="button" class="pi-done" style="display:none" data-i18n>Done</button></div></div>';
    document.body.appendChild(box);
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('pi-skip') || b.classList.contains('pi-done')) { close(); return; }
      if (b.classList.contains('pi-allow')) {
        try { await ask(b.closest('.pi-row').dataset.key); } catch (_) {}
        paint();
      }
    });
    document.addEventListener('visibilitychange', onBack);
    paint();
  }

  function start() {
    const env = { platform: platform(), done: !!localStorage.getItem(DONE), ranBefore: !!localStorage.getItem('eclipse_bg_asked') };
    if (!shouldShowPermIntro(env)) return;
    // after the splash, and after the native bridge is up
    const t0 = Date.now();
    (function wait() {
      if ((document.getElementById('splash') || !root.EclipseNative || !root.EclipseNative.updater) && Date.now() - t0 < 15000) { setTimeout(wait, 400); return; }
      if (root.EclipseNative && root.EclipseNative.updater) open();
    })();
  }

  root.EclipsePermIntro = { open, close };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
