// iOS layout behaviour on top of app.js: mini player <-> now-playing sheet, swipe to dismiss,
// and the progress line on the mini player.

// Background playback: iOS suspends Web Audio when the app is backgrounded or the screen locks,
// but keeps a plain <audio> element playing (and on the lock screen). So on iPhone the engine never
// routes the element through an AudioContext. Speed/pitch still work (they're element properties);
// EQ, reverb, distortion and the visualizer need the graph and are off. app.js builds the engine on
// DOMContentLoaded, which hasn't fired yet when this script runs.
(() => {
  // desktop's default text scale (1.25x) is sized for a monitor; phones start at 1.0x unless the user picked one
  if (!localStorage.getItem('eclipse_font_scale')) localStorage.setItem('eclipse_font_scale', '80');
  const Engine = window.EclipseAudioEngine;
  if (!Engine) return;
  Engine.prototype.init = function (audioElement) { this.__element = audioElement || this.__element; };
  // iOS ignores element.volume (hardware buttons own it); mute still works
  Engine.prototype._applyMasterVolume = function () {
    if (this.__element) this.__element.muted = !!this.isMuted || this.volume === 0;
  };
})();

(() => {
  const panel = document.getElementById('right-panel');
  const playbar = document.getElementById('playbar');
  const lyricsBtn = document.getElementById('btn-toggle-lyrics-panel');
  const audio = document.querySelector('audio');
  if (!panel || !playbar || !lyricsBtn) return;

  // app.js owns the drawer state; mirror it onto <body> so the player bar can restyle itself
  const sync = () => document.body.classList.toggle('np-open', !panel.classList.contains('hidden'));
  new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
  sync();

  const openSheet = () => { if (panel.classList.contains('hidden')) lyricsBtn.click(); };
  window.EclipseMobileUI = Object.assign(window.EclipseMobileUI || {}, { openSheet });
  const closeSheet = () => { if (!panel.classList.contains('hidden')) document.getElementById('btn-close-right-panel').click(); };

  // tapping the mini player (but not its buttons) opens the sheet
  playbar.addEventListener('click', (e) => {
    if (document.body.classList.contains('np-open')) return;
    if (e.target.closest('button, input, .scrubber-track-container')) return;
    openSheet();
  });

  // swipe down on the sheet's top area to close it
  let startY = null;
  panel.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    const lyrics = document.getElementById('lyrics-container');
    // a finger on a seek bar or slider is seeking, not closing the sheet (#21)
    if (e.target.closest('input[type="range"], .scrubber-track-container, [role="slider"]')) { startY = null; return; }
    startY = (lyrics && lyrics.contains(e.target) && lyrics.scrollTop > 0) ? null : t.clientY;
  }, { passive: true });
  // one transform write per frame, and no CSS transition while the finger drags (it lagged behind)
  let dragY = 0, dragRaf = 0;
  panel.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    dragY = Math.max(0, e.touches[0].clientY - startY);
    if (dragY > 0 && !panel.classList.contains('is-dragging')) panel.classList.add('is-dragging');
    if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; if (startY !== null) panel.style.transform = dragY > 0 ? `translateY(${dragY}px)` : ''; });
  }, { passive: true });
  const endPanelDrag = (e) => {
    if (startY === null) return;
    // a touch the system took over (a notification, a call, a gesture) ends with touchcancel: the sheet must not
    // stay half moved with the drag class on
    const dy = e.type === 'touchcancel' ? 0 : e.changedTouches[0].clientY - startY;
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    panel.classList.remove('is-dragging');
    panel.style.transform = '';
    startY = null;
    if (dy > 110) closeSheet();
  };
  panel.addEventListener('touchend', endPanelDrag);
  panel.addEventListener('touchcancel', endPanelDrag);

  // Picked images and videos (background, banner, song covers) are saved as file URLs, and those change when
  // iOS moves the app container (every update or reinstall). Rebuild each saved one from its file name, then
  // delete picks nothing uses any more (every pick is a new copy). Only the background was repaired before,
  // and picking a song cover made even that repair forget the background.
  const fixPickedMedia = async () => {
    const api = window.electronAPI;
    if (!api.fileUrl) return;
    const nameOf = (u) => { const m = typeof u === 'string' && !u.startsWith('blob:') && u.match(/\/backgrounds\/(bg_[\w.-]+)$/); return m ? m[1] : null; };
    const keep = new Set();
    const fresh = async (u) => {
      const name = nameOf(u);
      if (!name) return u;
      const url = await api.fileUrl(`/data/backgrounds/${name}`);
      if (url) keep.add(name);
      return url || u;
    };
    let bgChanged = false;
    for (const key of ['eclipse_bg_url', 'eclipse_banner_media', 'eclipse_app_icon']) {
      const cur = localStorage.getItem(key);
      if (!cur) continue;
      const next = await fresh(cur);
      if (next !== cur) { localStorage.setItem(key, next); if (key === 'eclipse_bg_url') bgChanged = true; }
    }
    let artOk = true;
    try {
      const art = JSON.parse(localStorage.getItem('eclipse_track_art') || '{}');
      let dirty = false;
      for (const v of Object.values(art)) {
        for (const f of ['cover', 'banner']) {
          if (!v || !v[f]) continue;
          const next = await fresh(v[f]);
          if (next !== v[f]) { v[f] = next; dirty = true; }
        }
      }
      if (dirty) localStorage.setItem('eclipse_track_art', JSON.stringify(art));
    } catch (e) { artOk = false; }
    localStorage.removeItem('eclipse_bg_vpath');
    if (bgChanged) window.EclipseCore.refreshBackground();
    if (artOk && api.pruneMedia) api.pruneMedia(keep);
  };
  if (window.EclipseCore) fixPickedMedia(); else window.addEventListener('eclipse:ready', fixPickedMedia, { once: true });

  // phones default to word-by-word karaoke (the Line/Word button still switches)
  const preferWordLyrics = () => {
    const st = window.EclipseCore && window.EclipseCore.state;
    const btn = document.getElementById('btn-lyrics-mode');
    if (st && btn && st.lyricsMode === 'line' && localStorage.getItem('eclipse_adv_karaoke_words') !== 'false') btn.click();
  };
  if (window.EclipseCore) preferWordLyrics(); else window.addEventListener('eclipse:ready', preferWordLyrics, { once: true });

  // lyrics tools (edit / sync / translate / fullscreen) move up next to the Line/Word button,
  // so the lyrics get that row back; same buttons, so their handlers keep working
  const tools = panel.querySelector('.lyrics-header-actions');
  const topRow = panel.querySelector('.right-panel-header-actions');
  if (tools && topRow) { topRow.prepend(tools); tools.classList.add('np-tools-moved'); }

  // like button next to the title in Now Playing (the player bar's heart is hidden on phones);
  // it presses the real one and mirrors its state
  const realFav = document.getElementById('btn-toggle-fav');
  const favIcon = document.getElementById('fav-icon');
  const titleRow = panel.querySelector('.right-panel-title-row');
  if (realFav && favIcon && titleRow) {
    const like = document.createElement('button');
    like.id = 'np-like';
    like.type = 'button';
    like.setAttribute('data-i18n-attr', 'aria-label');
    like.setAttribute('aria-label', 'Like');
    like.innerHTML = favIcon.outerHTML.replace('id="fav-icon"', '');
    const mirror = () => { const on = favIcon.getAttribute('fill') === 'currentColor'; like.classList.toggle('on', on); like.querySelector('svg').setAttribute('fill', on ? 'currentColor' : 'none'); };
    like.addEventListener('click', () => {
      realFav.click();
      like.classList.remove('pop'); void like.offsetWidth; like.classList.add('pop');
      if (navigator.vibrate) navigator.vibrate(12);
    });
    new MutationObserver(mirror).observe(favIcon, { attributes: true, attributeFilter: ['fill'] });
    titleRow.appendChild(like);
    mirror();
  }

  // slowly drifting colour glow behind Now Playing (cover colours, plain gradients: cheap to draw)
  const ambient = document.createElement('div');
  ambient.className = 'np-ambient';
  ambient.innerHTML = '<i></i><i></i><i></i>';
  panel.prepend(ambient);

  // swipe the cover left/right to skip, with the cover following your finger
  const cover = document.getElementById('cover-container');
  if (cover) {
    let x0 = null, y0 = null, dx = 0, horizontal = null;
    cover.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horizontal = null; cover.style.transition = 'none'; }, { passive: true });
    cover.addEventListener('touchmove', (e) => {
      if (x0 === null) return;
      dx = e.touches[0].clientX - x0;
      const dy = e.touches[0].clientY - y0;
      if (horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) horizontal = Math.abs(dx) > Math.abs(dy);
      if (horizontal) cover.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    }, { passive: true });
    cover.addEventListener('touchend', () => {
      if (x0 === null) return;
      x0 = null;
      cover.style.transition = 'transform .32s cubic-bezier(.2,.8,.2,1), opacity .32s';
      if (horizontal && Math.abs(dx) > 70) {
        const dir = dx < 0 ? -1 : 1;
        cover.style.transform = `translateX(${dir * window.innerWidth}px) rotate(${dir * 12}deg)`;
        cover.style.opacity = '0';
        if (navigator.vibrate) navigator.vibrate(10);
        setTimeout(() => {
          if (dir < 0) document.getElementById('btn-next').click(); else document.getElementById('btn-prev').click();
          cover.style.transition = 'none';
          cover.style.transform = `translateX(${-dir * 60}px)`;
          requestAnimationFrame(() => { cover.style.transition = 'transform .38s cubic-bezier(.2,.8,.2,1), opacity .38s'; cover.style.transform = ''; cover.style.opacity = ''; });
        }, 220);
      } else {
        cover.style.transform = '';
      }
    });
  }

  // mini player progress line
  if (audio) {
    const tick = () => {
      if (document.hidden) return;
      const p = audio.duration ? audio.currentTime / audio.duration : 0;
      playbar.style.setProperty('--mini-progress', String(Math.max(0, Math.min(1, p))));
    };
    audio.addEventListener('timeupdate', tick);
    audio.addEventListener('emptied', tick);
    document.addEventListener('visibilitychange', tick);
  }

  // ponytail: dynamic cover-color ambient mesh (--np-c1, --np-c2), cover swap morph & haptics
  const syncCoverSwapAndAmbient = () => {
    [cover, document.getElementById('playbar-artwork-wrapper')].forEach((el) => {
      if (!el) return;
      el.classList.remove('cover-swap');
      void el.offsetWidth;
      el.classList.add('cover-swap');
    });
    const img = document.getElementById('right-panel-cover');
    if (!img) return;
    const sample = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 4; c.height = 4;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 4, 4);
        const d = ctx.getImageData(0, 0, 4, 4).data;
        panel.style.setProperty('--np-c1', `rgb(${d[0]}, ${d[1]}, ${d[2]})`);
        panel.style.setProperty('--np-c2', `rgb(${d[40]}, ${d[41]}, ${d[42]})`);
      } catch (e) {}
    };
    if (img.complete && img.naturalWidth) sample();
    else img.addEventListener('load', sample, { once: true });
  };
  window.addEventListener('eclipse:track', syncCoverSwapAndAmbient);

  document.addEventListener('pointerdown', (e) => {
    if (!navigator.vibrate) return;
    if (e.target.closest('#btn-play-pause, #btn-next, #btn-prev, .artist-play-btn, .nav-item')) {
      navigator.vibrate(8);
    }
  }, { passive: true });

  // phone-only settings: the song storage limit (Storage → Offline songs) and sharing the error log (About)
  const storageGroup = document.querySelector('.settings-section[data-cat="storage"] .m3-group[data-group="offline"]') || document.querySelector('.settings-section[data-cat="storage"] .m3-group');
  const aboutGroup = document.querySelector('.settings-section[data-cat="about"] .m3-group');
  if (storageGroup) {
    const limits = [['1024', '1 GB'], ['2048', '2 GB'], ['5120', '5 GB'], ['10240', '10 GB']];
    const current = localStorage.getItem('eclipse_cache_limit_mb') || '2048';
    const limitRow = document.createElement('div');
    limitRow.className = 'setting-item';
    limitRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Song storage limit</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Songs you play are kept for offline use. Over this limit, the ones played longest ago are removed.</span>
        </div>
      </div>
      <div class="theme-mode-toggle" style="margin-top: 10px;">
        ${limits.map(([v, l]) => `<button class="fps-cap-btn${v === current ? ' active' : ''}" data-limit="${v}">${l}</button>`).join('')}
      </div>`;
    limitRow.querySelectorAll('[data-limit]').forEach((b) => b.addEventListener('click', () => {
      localStorage.setItem('eclipse_cache_limit_mb', b.dataset.limit);
      limitRow.querySelectorAll('[data-limit]').forEach((x) => x.classList.toggle('active', x === b));
      // a lower limit applies now, not only after the next download
      if (window.EclipseCache) window.EclipseCache.enforceLimit();
    }));
    const logRow = document.createElement('div');
    logRow.className = 'setting-item';
    logRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Share error log</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>If something breaks, send this so it can be fixed.</span>
        </div>
        <button class="btn-pill-primary" type="button" data-i18n>Share</button>
      </div>`;
    logRow.querySelector('button').addEventListener('click', async () => {
      const res = await window.electronAPI.shareText('Eclipse error log', window.EclipseLog ? window.EclipseLog.text() : 'no log');
      if (res === 'copied' && window.EclipseCore) window.EclipseCore.toast((window.EclipseI18n || { T: (x) => x, Tm: (x) => x }).Tm('Log copied to clipboard'), 'info');
    });
    storageGroup.append(limitRow);
    if (aboutGroup) aboutGroup.insertBefore(logRow, aboutGroup.lastElementChild); else storageGroup.append(logRow);
  }

  // the desktop placeholder doesn't fit beside the source buttons on a phone
  const searchInput = document.getElementById('search-input');
  if (searchInput) { searchInput.setAttribute('data-i18n-attr', 'placeholder'); searchInput.placeholder = 'Search songs, artists…'; }

  // iPhone: lyrics on the lock screen and in the Dynamic Island (mobile/live-activity.js)
  const trRow = document.getElementById('btn-tr-enabled') && document.getElementById('btn-tr-enabled').closest('.setting-item');
  // the phone's own playback rows go to Tracks → Playback
  const playbackGroup = document.querySelector('.m3-group[data-group="playback"]');
  const addPlaybackRow = (row) => { if (playbackGroup) playbackGroup.append(row); else trRow.parentElement.insertBefore(row, trRow); };
  if (playbackGroup || trRow) {
    const prefOn = localStorage.getItem('eclipse_prefer_official_audio') !== '0';
    const row = document.createElement('div');
    row.className = 'setting-item';
    row.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Play the official audio for music videos</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Lyrics match better. Live, cover and remix videos play as they are.</span>
        </div>
        <button class="effect-switch-btn${prefOn ? ' active' : ''}" type="button" aria-label="Play the official audio for music videos" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const sw = row.querySelector('button');
    sw.addEventListener('click', () => {
      const on = !sw.classList.contains('active');
      sw.classList.toggle('active', on);
      localStorage.setItem('eclipse_prefer_official_audio', on ? '1' : '0');
    });
    addPlaybackRow(row);
    const sbOn = localStorage.getItem('eclipse_sponsorblock') === '1';
    const sbRow = document.createElement('div');
    sbRow.className = 'setting-item';
    sbRow.dataset.setting = 'sponsorblock';
    sbRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-no-i18n>SponsorBlock</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Automatically skip sponsor and non-music segments on YouTube tracks.</span>
        </div>
        <button class="effect-switch-btn${sbOn ? ' active' : ''}" type="button" aria-label="SponsorBlock" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const sbSw = sbRow.querySelector('button');
    sbSw.addEventListener('click', () => {
      const on = !sbSw.classList.contains('active');
      sbSw.classList.toggle('active', on);
      localStorage.setItem('eclipse_sponsorblock', on ? '1' : '0');
    });
    addPlaybackRow(sbRow);

    const rgOn = localStorage.getItem('eclipse_replaygain') === '1';
    const rgRow = document.createElement('div');
    rgRow.className = 'setting-item';
    rgRow.dataset.setting = 'replaygain';
    rgRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Loudness normalization (ReplayGain)</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Balance volume levels across tracks automatically.</span>
        </div>
        <button class="effect-switch-btn${rgOn ? ' active' : ''}" type="button" aria-label="Loudness normalization" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const rgSw = rgRow.querySelector('button');
    rgSw.addEventListener('click', () => {
      const on = !rgSw.classList.contains('active');
      rgSw.classList.toggle('active', on);
      localStorage.setItem('eclipse_replaygain', on ? '1' : '0');
    });
    addPlaybackRow(rgRow);
    if (!window.Capacitor || window.Capacitor.getPlatform?.() !== 'ios') {
      const slOn = localStorage.getItem('eclipse_status_lyrics') === '1';
      const slRow = document.createElement('div');
      slRow.className = 'setting-item';
      slRow.dataset.setting = 'status-lyrics';
      slRow.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name" data-i18n>Status bar lyrics</span>
            <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Show the current synced lyric line in the Android status bar.</span>
          </div>
          <button class="effect-switch-btn${slOn ? ' active' : ''}" type="button" aria-label="Status bar lyrics" data-i18n-attr="aria-label"><span class="thumb"></span></button>
        </div>`;
      const slSw = slRow.querySelector('button');
      slSw.addEventListener('click', () => {
        const on = !slSw.classList.contains('active');
        slSw.classList.toggle('active', on);
        localStorage.setItem('eclipse_status_lyrics', on ? '1' : '0');
        window.dispatchEvent(new Event('eclipse:lyrics'));
      });
      addPlaybackRow(slRow);
      const ovOn = localStorage.getItem('eclipse_di_overlay') === 'on';
      const ovRow = document.createElement('div');
      ovRow.className = 'setting-item';
      ovRow.dataset.setting = 'di-overlay';
      ovRow.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name" data-i18n>Camera island overlay</span>
            <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Show a floating mini island near the camera cutout (Android 15 and below, requires overlay permission).</span>
          </div>
          <button class="effect-switch-btn${ovOn ? ' active' : ''}" type="button" aria-label="Camera island overlay" data-i18n-attr="aria-label"><span class="thumb"></span></button>
        </div>`;
      const ovSw = ovRow.querySelector('button');
      ovSw.addEventListener('click', () => {
        const on = !ovSw.classList.contains('active');
        ovSw.classList.toggle('active', on);
        localStorage.setItem('eclipse_di_overlay', on ? 'on' : 'off');
        if (on && window.Capacitor?.Plugins?.MurielMedia?.requestOverlayPermission) {
          window.Capacitor.Plugins.MurielMedia.getOverlayInfo?.().then((info) => {
            if (info && !info.hasPermission) window.Capacitor.Plugins.MurielMedia.requestOverlayPermission();
          }).catch(() => {});
        }
      });
      addPlaybackRow(ovRow);
      const erRow = document.createElement('div');
      erRow.className = 'setting-item';
      erRow.dataset.setting = 'exit-report';
      erRow.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name" data-i18n>Crash &amp; exit report</span>
            <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Copy recent abnormal app exit reasons (Android 11+).</span>
          </div>
          <button class="effect-switch-btn" type="button" aria-label="Copy crash report" data-i18n-attr="aria-label"><span class="thumb"></span></button>
        </div>`;
      erRow.querySelector('button').addEventListener('click', () => {
        const text = (JSON.parse(localStorage.getItem('eclipse_exit_reports') || '[]')).join('\n') || 'No abnormal exits recorded.';
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
        if (window.EclipseCore && typeof window.EclipseCore.toast === 'function') window.EclipseCore.toast('Copied exit report');
      });
      addPlaybackRow(erRow);
      const hrOn = localStorage.getItem('eclipse_high_refresh') !== '0';
      const hrRow = document.createElement('div');
      hrRow.className = 'setting-item';
      hrRow.dataset.setting = 'high-refresh';
      hrRow.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name" data-i18n>High refresh rate (90/120 Hz)</span>
            <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Prefer the highest display refresh rate supported by your screen.</span>
          </div>
          <button class="effect-switch-btn${hrOn ? ' active' : ''}" type="button" aria-label="High refresh rate" data-i18n-attr="aria-label"><span class="thumb"></span></button>
        </div>`;
      const hrSw = hrRow.querySelector('button');
      hrSw.addEventListener('click', () => {
        const on = !hrSw.classList.contains('active');
        hrSw.classList.toggle('active', on);
        localStorage.setItem('eclipse_high_refresh', on ? '1' : '0');
        window.Capacitor?.Plugins?.MurielMedia?.setHighRefreshRate?.({ enabled: on }).catch(() => {});
      });
      addPlaybackRow(hrRow);
    }
    const isIos = window.Capacitor?.getPlatform?.() === 'ios';
    const glOn = isIos ? localStorage.getItem('eclipse_gapless') === '1' : localStorage.getItem('eclipse_gapless') !== '0';
    const glRow = document.createElement('div');
    glRow.className = 'setting-item';
    glRow.dataset.setting = 'gapless';
    glRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Gapless playback</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Preload the next track before the current one ends to minimize silence.</span>
        </div>
        <button class="effect-switch-btn${glOn ? ' active' : ''}" type="button" aria-label="Gapless playback" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const glSw = glRow.querySelector('button');
    glSw.addEventListener('click', () => {
      const on = !glSw.classList.contains('active');
      glSw.classList.toggle('active', on);
      localStorage.setItem('eclipse_gapless', on ? '1' : '0');
    });
    addPlaybackRow(glRow);
    if (!isIos) {
      const cfOn = Number(localStorage.getItem('eclipse_crossfade_sec') || 0) > 0;
      const cfRow = document.createElement('div');
      cfRow.className = 'setting-item';
      cfRow.dataset.setting = 'crossfade-mobile';
      cfRow.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name" data-i18n>Crossfade (4s)</span>
            <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Smoothly fade out the end of each track on Android.</span>
          </div>
          <button class="effect-switch-btn${cfOn ? ' active' : ''}" type="button" aria-label="Crossfade" data-i18n-attr="aria-label"><span class="thumb"></span></button>
        </div>`;
      const cfSw = cfRow.querySelector('button');
      cfSw.addEventListener('click', () => {
        const on = !cfSw.classList.contains('active');
        cfSw.classList.toggle('active', on);
        localStorage.setItem('eclipse_crossfade_sec', on ? '4' : '0');
      });
      addPlaybackRow(cfRow);
    }
  }
  if (window.EclipseLiveActivity && trRow) {
    const la = window.EclipseLiveActivity;
    const row = document.createElement('div');
    row.className = 'setting-item';
    row.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Lock screen &amp; Dynamic Island</span>
          <span class="la-hint" style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>The song, its progress and the line being sung. Long-press the Dynamic Island for play, skip and shuffle (iOS 17).</span>
        </div>
        <button class="effect-switch-btn${la.enabled() ? ' active' : ''}" type="button" aria-label="Lock screen and Dynamic Island" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const sw = row.querySelector('button');
    sw.addEventListener('click', () => {
      const on = !sw.classList.contains('active');
      sw.classList.toggle('active', on);
      la.setEnabled(on);
    });
    la.available().then((ok) => {
      if (!ok) row.querySelector('.la-hint').textContent = 'Turn on Live Activities for Eclipse in the iPhone Settings app first (needs iOS 16.2 or newer).';
    });
    addPlaybackRow(row);
    const cmOn = localStorage.getItem('eclipse_di_compact_mode') === 'lyric';
    const cmRow = document.createElement('div');
    cmRow.className = 'setting-item';
    cmRow.dataset.setting = 'di-compact-mode';
    cmRow.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Compact island: lyric line</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Show the current lyric line on the right side of the compact Dynamic Island instead of the waveform.</span>
        </div>
        <button class="effect-switch-btn${cmOn ? ' active' : ''}" type="button" aria-label="Compact island: lyric line" data-i18n-attr="aria-label"><span class="thumb"></span></button>
      </div>`;
    const cmSw = cmRow.querySelector('button');
    cmSw.addEventListener('click', () => {
      const on = !cmSw.classList.contains('active');
      cmSw.classList.toggle('active', on);
      localStorage.setItem('eclipse_di_compact_mode', on ? 'lyric' : 'wave');
    });
    addPlaybackRow(cmRow);
  }

  // Android: let Eclipse off battery optimization so the phone doesn't stop it in the background (media-controls.js)
  if (window.EclipseBackground && trRow) {
    const bg = window.EclipseBackground;
    const row = document.createElement('div');
    row.className = 'setting-item';
    row.innerHTML = `
      <div class="setting-item-top" style="align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span class="setting-name" data-i18n>Play in the background</span>
          <span style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);" data-i18n>Some phones stop apps to save battery, even while music plays. Allow Eclipse to keep running.</span>
        </div>
        <button class="btn-pill-primary" type="button" data-i18n>Allow</button>
      </div>`;
    const btn = row.querySelector('button');
    const refresh = () => bg.allowed().then((ok) => { btn.textContent = ok ? 'Allowed' : 'Allow'; btn.disabled = ok; });
    btn.addEventListener('click', () => bg.allow().then(refresh));
    // some phones send you to the battery list in Settings instead of asking
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    refresh();
    addPlaybackRow(row);
  }

  const normalizeMiniPlayerStyle = (v) => (v === 'island' || v === 'both' ? v : 'bar');
  const applyMiniPlayerStyle = (style) => {
    const norm = normalizeMiniPlayerStyle(style);
    try { localStorage.setItem('eclipse_mini_player_style', norm); } catch {}
    document.documentElement.classList.toggle('emi-style-island', norm === 'island');
    window.dispatchEvent(new CustomEvent('eclipse:mini-style', { detail: { style: norm } }));
    return norm;
  };
  applyMiniPlayerStyle((() => { try { return localStorage.getItem('eclipse_mini_player_style'); } catch { return null; } })());

  if (trRow && trRow.parentNode) {
    const mpRow = document.createElement('div');
    mpRow.className = 'setting-item';
    mpRow.id = 'emi-style-setting';
    mpRow.innerHTML =
      '<div class="setting-item-top" style="flex-direction:column;align-items:stretch;gap:8px;">' +
        '<span class="setting-name" data-i18n>In-app mini player</span>' +
        '<div class="emi-style-btns">' +
          '<button class="emi-style-opt" type="button" data-mini-style="bar" data-i18n>Bottom bar</button>' +
          '<button class="emi-style-opt" type="button" data-mini-style="island" data-i18n>Top island</button>' +
          '<button class="emi-style-opt" type="button" data-mini-style="both" data-i18n>Both</button>' +
        '</div>' +
      '</div>';
    const syncStyleBtns = (cur) => {
      mpRow.querySelectorAll('.emi-style-opt').forEach((b) => {
        const on = b.getAttribute('data-mini-style') === cur;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    mpRow.querySelectorAll('.emi-style-opt').forEach((b) => {
      b.addEventListener('click', () => {
        const next = applyMiniPlayerStyle(b.getAttribute('data-mini-style'));
        syncStyleBtns(next);
      });
    });
    syncStyleBtns(normalizeMiniPlayerStyle((() => { try { return localStorage.getItem('eclipse_mini_player_style'); } catch { return null; } })()));
    addPlaybackRow(mpRow);
  }

  // Android: the song in the island at the top of the screen, as an Android 16 live update (media-controls.js).
  // vivo's Origin Island and OPPO's Fluid Cloud only take music apps on their maker's list; a live update they take
  // from any app. Xiaomi's Super Island and Samsung's Now Bar show the playback notification already: no row there.
  if (window.EclipseIsland && trRow) {
    const isl = window.EclipseIsland;
    isl.status().then((s) => {
      if (!s.vendor || s.vendor === 'xiaomi' || s.vendor === 'samsung' || (!s.supported && s.vendor !== 'vivo')) return;
      const name = { vivo: 'Origin Island (Android 16)', oplus: 'Fluid Cloud (Android 16)' }[s.vendor] || 'System Island (Android 16)';
      const about = {
        vivo: 'The song in the Origin Island at the top of the screen. vivo’s music capsule only takes apps on vivo’s list, so Eclipse shows there as a live update.',
        oplus: 'The song in Fluid Cloud at the top of the screen, as a live update.',
      }[s.vendor] || 'The song as a live update in the status bar.';
      const row = document.createElement('div');
      row.className = 'setting-item';
      row.innerHTML = `
        <div class="setting-item-top" style="align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span class="setting-name">${name}</span>
            <span class="island-hint" style="font-size: calc(12px * var(--font-scale, 1)); color: var(--md-sys-color-outline);"></span>
            <button class="btn-pill-primary island-fix" type="button" style="align-self: flex-start; margin-top: 6px; display: none;"></button>
          </div>
          <button class="effect-switch-btn" type="button" aria-label="${name}"><span class="thumb"></span></button>
        </div>`;
      const hint = row.querySelector('.island-hint');
      const fix = row.querySelector('.island-fix');
      const sw = row.querySelector('.effect-switch-btn');
      const show = (st) => {
        if (!st.supported) {
          // OriginOS 5 and older: no live updates yet
          hint.textContent = 'Needs OriginOS 6 (Android 16). vivo’s own music capsule only takes apps on vivo’s list.';
          sw.style.display = 'none';
          return;
        }
        const on = isl.enabled(st);
        sw.classList.toggle('active', on);
        let need = '';
        if (on && !st.notifications) { need = ' Allow Eclipse’s notifications for it.'; fix.textContent = 'Allow'; }
        else if (on && !st.promoted) {
          need = st.vendor === 'oplus' ? ' Turn on “Show Live Updates on Live Alerts” for Eclipse in the phone’s settings.'
            : ' Live updates are turned off for Eclipse in the phone’s settings.';
          fix.textContent = 'Settings';
        }
        hint.textContent = about + need;
        fix.style.display = need ? '' : 'none';
      };
      const refresh = () => isl.status().then(show);
      sw.addEventListener('click', () => {
        const on = !sw.classList.contains('active');
        isl.setEnabled(on);
        // turning it on asks for what's missing right away
        (on ? isl.allow() : isl.status()).then(show);
      });
      fix.addEventListener('click', () => isl.allow().then(show));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); isl.refresh(); } });
      show(s);
      addPlaybackRow(row);
    });
  }

  // settings that only make sense on desktop
  ['btn-hw-accel', 'btn-tray-on-close', 'btn-media-keys'].forEach((id) => {
    const row = document.getElementById(id) && document.getElementById(id).closest('.setting-item');
    if (row) row.style.display = 'none';
  });
})();

// a write to the phone's storage failed (usually: storage full); say so instead of losing it silently
(() => {
  let last = 0;
  window.addEventListener('eclipse:storage-error', () => {
    if (Date.now() - last < 30000 || !window.EclipseCore || !window.EclipseCore.toast) return;
    last = Date.now();
    window.EclipseCore.toast((window.EclipseI18n || { T: (x) => x, Tm: (x) => x }).Tm('Could not save to storage. Is your phone full?'), 'error');
  });
})();


  /* -----------------------------------------------------------
     AUTO-PLAYLISTS & LIBRARY ONBOARDING HUB
     ----------------------------------------------------------- */
  let currentAutoType = 'favorites';

  function updateAutoPlaylistCounts() {
    try {
      // 1. Liked count
      const favList = window.favorites || [];
      const favEl = document.getElementById('auto-count-liked');
      if (favEl) favEl.textContent = favList.length + ' tracks';

      // 2. Downloaded count
      let downCount = 0;
      if (window.downloadedTracks && Array.isArray(window.downloadedTracks)) {
        downCount = window.downloadedTracks.length;
      } else if (window.downloadsMap && typeof window.downloadsMap === 'object') {
        downCount = Object.keys(window.downloadsMap).length;
      }
      const downEl = document.getElementById('auto-count-downloaded');
      if (downEl) downEl.textContent = downCount + ' tracks';

      // 3. Cached count
      const cachedList = getCachedTracksList();
      const cachedEl = document.getElementById('auto-count-cached');
      if (cachedEl) cachedEl.textContent = cachedList.length + ' tracks';

      // 4. Top 50 count
      const topList = getTop50TracksList();
      const topEl = document.getElementById('auto-count-top');
      if (topEl) topEl.textContent = topList.length + ' tracks';

      // Update empty state onboarding
      updateLibraryEmptyState();
    } catch (e) {
      console.warn('[AutoHub] Update counts error:', e);
    }
  }

  function getCachedTracksList() {
    try {
      const raw = localStorage.getItem('eclipse_cached_tracks');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function recordCachedTrack(track) {
    if (!track || !track.id) return;
    try {
      let list = getCachedTracksList();
      list = list.filter(t => t.id !== track.id);
      list.unshift({
        id: track.id,
        title: track.title || 'Unknown Title',
        artist: track.artist || 'Unknown Artist',
        cover: track.cover || '',
        duration: track.duration || 0,
        cachedAt: Date.now()
      });
      if (list.length > 100) list = list.slice(0, 100);
      localStorage.setItem('eclipse_cached_tracks', JSON.stringify(list));
      updateAutoPlaylistCounts();
    } catch (e) {
      console.warn('[AutoHub] Record cached error:', e);
    }
  }

  function getTop50TracksList() {
    try {
      const history = window.playHistory || [];
      const countMap = {};
      const trackMap = {};
      for (const item of history) {
        const id = item.id || (item.track && item.track.id);
        if (!id) continue;
        countMap[id] = (countMap[id] || 0) + 1;
        if (!trackMap[id]) trackMap[id] = item.track || item;
      }
      return Object.keys(countMap)
        .map(id => ({ track: trackMap[id], count: countMap[id] }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 50)
        .map(item => item.track);
    } catch {
      return [];
    }
  }

  function switchAutoPlaylistView(type) {
    currentAutoType = type;
    document.querySelectorAll('.auto-hub-card').forEach(card => {
      card.classList.toggle('active', card.dataset.autoType === type);
    });

    const titleEl = document.querySelector('#view-favorites .view-header h2');
    const listContainer = document.getElementById('favorites-tracks-list');
    if (!listContainer) return;

    if (type === 'favorites') {
      if (titleEl) titleEl.textContent = 'Liked Songs';
      if (typeof window.renderFavoritesView === 'function') {
        window.renderFavoritesView();
      }
    } else if (type === 'downloaded') {
      if (titleEl) titleEl.textContent = 'Downloaded';
      renderCustomTrackCollection(window.downloadedTracks || [], 'No downloaded tracks yet.');
    } else if (type === 'cached') {
      if (titleEl) titleEl.textContent = 'Cached Music';
      renderCustomTrackCollection(getCachedTracksList(), 'No cached music yet. Songs you stream will be cached here.');
    } else if (type === 'top') {
      if (titleEl) titleEl.textContent = 'Top 50 Most Played';
      renderCustomTrackCollection(getTop50TracksList(), 'Play more tracks to see your top listened songs here.');
    }
  }

  function renderCustomTrackCollection(tracks, emptyMsg) {
    const container = document.getElementById('favorites-tracks-list');
    if (!container) return;
    if (!tracks || tracks.length === 0) {
      container.innerHTML = '<div class="empty-hint">' + emptyMsg + '</div>';
      return;
    }
    if (typeof window.renderTrackListHtml === 'function') {
      container.innerHTML = window.renderTrackListHtml(tracks);
    } else {
      container.innerHTML = '<div class="empty-hint">' + tracks.length + ' tracks available.</div>';
    }
  }

  function updateLibraryEmptyState() {
    const favList = window.favorites || [];
    const downCount = (window.downloadedTracks || []).length;
    const cachedCount = getCachedTracksList().length;
    const isTotallyEmpty = (favList.length === 0 && downCount === 0 && cachedCount === 0);

    let onboardingEl = document.getElementById('library-onboarding-hub');
    const container = document.getElementById('view-favorites');
    if (!container) return;

    if (isTotallyEmpty) {
      if (!onboardingEl) {
        onboardingEl = document.createElement('div');
        onboardingEl.id = 'library-onboarding-hub';
        onboardingEl.className = 'library-onboarding-card';
        onboardingEl.innerHTML = `
          <div class="onboarding-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
            <span>Welcome to Eclipse</span>
          </div>
          <h3 class="onboarding-title">Your library is waiting</h3>
          <p class="onboarding-desc">Discover hot trending songs, import your existing playlists, or listen to songs on your device.</p>
          <div class="onboarding-actions">
            <button class="onboarding-btn primary" id="btn-onboarding-explore">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill="currentColor"></polygon>
              </svg>
              <span>Explore Trending Songs</span>
            </button>
            <button class="onboarding-btn secondary" id="btn-onboarding-local">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
              <span>Scan Local Files</span>
            </button>
          </div>
        `;
        const tracksList = document.getElementById('favorites-tracks-list');
        if (tracksList) {
          container.insertBefore(onboardingEl, tracksList);
        } else {
          container.appendChild(onboardingEl);
        }

        document.getElementById('btn-onboarding-explore')?.addEventListener('click', () => {
          if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
            window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
          }
          const navDiscover = document.getElementById('nav-discover');
          if (navDiscover) navDiscover.click();
        });

        document.getElementById('btn-onboarding-local')?.addEventListener('click', () => {
          if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
            window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
          }
          const navLocal = document.getElementById('nav-local');
          if (navLocal) navLocal.click();
        });
      }
    } else {
      if (onboardingEl) onboardingEl.remove();
    }
  }

  function initAutoPlaylists() {
    const hub = document.getElementById('library-auto-hub');
    if (!hub) return;
    hub.addEventListener('click', (e) => {
      const card = e.target.closest('.auto-hub-card');
      if (!card) return;
      const type = card.dataset.autoType;
      if (type) {
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
          window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
        }
        switchAutoPlaylistView(type);
      }
    });

    updateAutoPlaylistCounts();
  }

  window.initAutoPlaylists = initAutoPlaylists;
  window.updateAutoPlaylistCounts = updateAutoPlaylistCounts;
  window.recordCachedTrack = recordCachedTrack;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAutoPlaylists);
  } else {
    setTimeout(initAutoPlaylists, 200);
  }


  /* -----------------------------------------------------------
     HOME HERO CAROUSEL & MOOD CHIPS LOGIC
     ----------------------------------------------------------- */
  function injectHomeHeroCarousel() {
    const discoverView = document.getElementById('view-discover');
    if (!discoverView) return;
    if (document.getElementById('home-hero-carousel-wrap')) return;

    const wrap = document.createElement('div');
    wrap.id = 'home-hero-carousel-wrap';
    wrap.className = 'home-hero-carousel-wrap';

    wrap.innerHTML = `
      <!-- Mood Chips -->
      <div class="home-mood-chips-row" id="home-mood-chips">
        <div class="mood-chip active" data-mood="all">All</div>
        <div class="mood-chip" data-mood="relax">Relax</div>
        <div class="mood-chip" data-mood="workout">Workout</div>
        <div class="mood-chip" data-mood="focus">Focus</div>
        <div class="mood-chip" data-mood="energy">Energy</div>
        <div class="mood-chip" data-mood="party">Party</div>
      </div>

      <!-- Hero Carousel -->
      <div class="home-hero-carousel" id="home-hero-carousel">
        <div class="hero-slide-card" data-action="explore-trending">
          <img class="hero-slide-bg" src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80" alt="Trending">
          <div class="hero-slide-scrim"></div>
          <div class="hero-slide-content">
            <span class="hero-tag">Trending Now</span>
            <h3 class="hero-title">Global Hot 50</h3>
            <span class="hero-subtitle">The most played tracks worldwide today</span>
          </div>
        </div>

        <div class="hero-slide-card" data-action="explore-new">
          <img class="hero-slide-bg" src="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&auto=format&fit=crop&q=80" alt="New Releases">
          <div class="hero-slide-scrim"></div>
          <div class="hero-slide-content">
            <span class="hero-tag">Fresh Picks</span>
            <h3 class="hero-title">New Releases</h3>
            <span class="hero-subtitle">Latest singles, EPs & albums from top artists</span>
          </div>
        </div>

        <div class="hero-slide-card" data-action="explore-chill">
          <img class="hero-slide-bg" src="https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80" alt="Chill & Lo-Fi">
          <div class="hero-slide-scrim"></div>
          <div class="hero-slide-content">
            <span class="hero-tag">Chill Vibes</span>
            <h3 class="hero-title">Deep Focus & Lo-Fi</h3>
            <span class="hero-subtitle">Calm beats to keep you inspired and relaxed</span>
          </div>
        </div>
      </div>
    `;

    const firstChild = discoverView.firstElementChild;
    if (firstChild) {
      discoverView.insertBefore(wrap, firstChild.nextSibling);
    } else {
      discoverView.appendChild(wrap);
    }

    // Bind Mood chips
    const chips = wrap.querySelectorAll('.mood-chip');
    chips.forEach(chip => {
      chip.addEventListener('click', () => {
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
          window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
        }
        chips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const mood = chip.dataset.mood;
        const searchInput = document.getElementById('search-input');
        if (searchInput && mood !== 'all') {
          searchInput.value = mood + ' music';
          searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });

    // Bind Carousel click
    const slides = wrap.querySelectorAll('.hero-slide-card');
    slides.forEach(slide => {
      slide.addEventListener('click', () => {
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
          window.Capacitor.Plugins.Haptics.impact({ style: 'medium' }).catch(() => {});
        }
        const action = slide.dataset.action;
        const searchInput = document.getElementById('search-input');
        if (searchInput) {
          if (action === 'explore-trending') searchInput.value = 'trending';
          else if (action === 'explore-new') searchInput.value = 'new releases';
          else if (action === 'explore-chill') searchInput.value = 'lofi chill';
          searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });
  }

  window.injectHomeHeroCarousel = injectHomeHeroCarousel;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectHomeHeroCarousel);
  } else {
    setTimeout(injectHomeHeroCarousel, 300);
  }


  /* -----------------------------------------------------------
     PURE BLACK AMOLED TOGGLE IN SETTINGS
     ----------------------------------------------------------- */
  function injectPureBlackSetting() {
    const appearanceSection = document.querySelector('#view-settings .settings-section');
    if (!appearanceSection) return;
    if (document.getElementById('setting-row-amoled')) return;

    const row = document.createElement('div');
    row.id = 'setting-row-amoled';
    row.className = 'settings-row';
    row.innerHTML = `
      <div>
        <div style="font-weight:600; font-size:14px; color:#fff;">Pure Black (AMOLED)</div>
        <div style="font-size:12px; color:rgba(255,255,255,0.55); margin-top:2px;">Turn off background blur and use true #000000 black to save battery.</div>
      </div>
      <label class="switch" style="position:relative; display:inline-block; width:44px; height:24px;">
        <input type="checkbox" id="toggle-pure-black" style="opacity:0; width:0; height:0;">
        <span class="slider round" style="position:absolute; cursor:pointer; inset:0; background:#333; border-radius:24px; transition:.3s;"></span>
      </label>
    `;

    appearanceSection.appendChild(row);

    const toggle = document.getElementById('toggle-pure-black');
    const isAmoled = localStorage.getItem('eclipse_pure_black') === 'true';
    if (toggle) {
      toggle.checked = isAmoled;
      if (isAmoled) document.documentElement.classList.add('pure-black-mode');

      toggle.addEventListener('change', () => {
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
          window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
        }
        const enabled = toggle.checked;
        localStorage.setItem('eclipse_pure_black', enabled ? 'true' : 'false');
        document.documentElement.classList.toggle('pure-black-mode', enabled);
      });
    }
  }

  window.injectPureBlackSetting = injectPureBlackSetting;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectPureBlackSetting);
  } else {
    setTimeout(injectPureBlackSetting, 400);
  }


  // Auto-record streamed track to Cached Auto-Playlist via MediaSession
  try {
    if (typeof MediaSession !== 'undefined' && MediaSession.prototype) {
      const origMetadataDesc = Object.getOwnPropertyDescriptor(MediaSession.prototype, 'metadata');
      if (origMetadataDesc && origMetadataDesc.set) {
        const origSet = origMetadataDesc.set;
        Object.defineProperty(MediaSession.prototype, 'metadata', {
          set: function(val) {
            if (val && val.title && typeof window.recordCachedTrack === 'function') {
              window.recordCachedTrack({
                id: (val.title + '-' + (val.artist || '')).toLowerCase().replace(/[^a-z0-9]/g, '-'),
                title: val.title,
                artist: val.artist || 'Unknown Artist',
                cover: (val.artwork && val.artwork.length) ? val.artwork[0].src : ''
              });
            }
            return origSet.call(this, val);
          },
          configurable: true,
          enumerable: true
        });
      }
    }
  } catch (err) {
    console.warn('[AutoCache] MediaSession hook error:', err);
  }


  /* -----------------------------------------------------------
     LOCAL MUSIC TOOLBAR (PLAY ALL, SHUFFLE & FILTER < 30S)
     ----------------------------------------------------------- */
  function injectLocalToolbar() {
    const localView = document.getElementById('view-local');
    if (!localView) return;
    if (document.getElementById('local-folder-toolbar')) return;

    const toolbar = document.createElement('div');
    toolbar.id = 'local-folder-toolbar';
    toolbar.className = 'local-folder-toolbar';

    toolbar.innerHTML = `
      <div class="local-toolbar-actions">
        <button class="local-action-pill primary" id="btn-local-play-all">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          <span>Play All</span>
        </button>
        <button class="local-action-pill" id="btn-local-shuffle">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="16 3 21 3 21 8"></polyline>
            <line x1="4" y1="20" x2="21" y2="3"></line>
            <polyline points="21 16 21 21 16 21"></polyline>
            <line x1="15" y1="15" x2="21" y2="21"></line>
            <line x1="4" y1="4" x2="9" y2="9"></line>
          </svg>
          <span>Shuffle</span>
        </button>
      </div>

      <div class="local-filter-chip" id="chip-filter-short">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        <span>Hide &lt; 30s</span>
      </div>
    `;

    const searchBox = document.getElementById('local-search-box');
    if (searchBox) {
      localView.insertBefore(toolbar, searchBox.nextSibling);
    } else {
      localView.appendChild(toolbar);
    }

    // Bind Play All
    document.getElementById('btn-local-play-all')?.addEventListener('click', () => {
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
        window.Capacitor.Plugins.Haptics.impact({ style: 'medium' }).catch(() => {});
      }
      const firstTrack = document.querySelector('#local-tracks-list .track-item');
      if (firstTrack) firstTrack.click();
    });

    // Bind Shuffle
    document.getElementById('btn-local-shuffle')?.addEventListener('click', () => {
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
        window.Capacitor.Plugins.Haptics.impact({ style: 'medium' }).catch(() => {});
      }
      const tracks = document.querySelectorAll('#local-tracks-list .track-item');
      if (tracks.length > 0) {
        const randIdx = Math.floor(Math.random() * tracks.length);
        tracks[randIdx].click();
      }
    });

    // Bind Filter < 30s
    let hideShort = localStorage.getItem('eclipse_hide_short_tracks') === 'true';
    const filterChip = document.getElementById('chip-filter-short');
    if (filterChip) {
      if (hideShort) filterChip.classList.add('active');
      filterChip.addEventListener('click', () => {
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
          window.Capacitor.Plugins.Haptics.impact({ style: 'light' }).catch(() => {});
        }
        hideShort = !hideShort;
        filterChip.classList.toggle('active', hideShort);
        localStorage.setItem('eclipse_hide_short_tracks', hideShort ? 'true' : 'false');

        // Apply filter to DOM list
        const items = document.querySelectorAll('#local-tracks-list .track-item');
        items.forEach(item => {
          const durText = item.querySelector('.track-duration')?.textContent || '';
          if (hideShort && durText) {
            const parts = durText.split(':').map(Number);
            if (parts.length === 2) {
              const sec = parts[0] * 60 + parts[1];
              if (sec < 30) item.style.display = 'none';
              else item.style.display = '';
            }
          } else {
            item.style.display = '';
          }
        });
      });
    }
  }

  window.injectLocalToolbar = injectLocalToolbar;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectLocalToolbar);
  } else {
    setTimeout(injectLocalToolbar, 500);
  }
