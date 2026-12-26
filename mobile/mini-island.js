(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EclipseMiniIsland = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STYLE_KEY = 'eclipse_mini_player_style';

  const NON_TEXT_INPUT_TYPES = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'file', 'color']);

  function isTextInputFocused(el) {
    if (!el || !el.tagName) return false;
    const tag = String(el.tagName).toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const type = String(el.type || 'text').toLowerCase();
      return !NON_TEXT_INPUT_TYPES.has(type);
    }
    return Boolean(el.isContentEditable || (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true'));
  }

  function islandVisible({ style, npOpen, keyboardOpen }) {
    return (style === 'island' || style === 'both') && !npOpen && !keyboardOpen;
  }

  function nextIslandState(state, event) {
    if (event === 'npOpened' || event === 'trackCleared') return 'hidden';
    if (state === 'hidden') {
      return event === 'shown' ? 'collapsed' : 'hidden';
    }
    if (state === 'collapsed') {
      if (event === 'tap' || event === 'swipeDown') return 'expanded';
      return 'collapsed';
    }
    if (state === 'expanded') {
      if (event === 'swipeUp' || event === 'outsideTap' || event === 'idleTimeout') return 'collapsed';
      return 'expanded';
    }
    return state;
  }

  function calcSeekSec(ratio, duration) {
    const dur = Math.max(0, Number(duration) || 0);
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    return r * dur;
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function getStyle() {
    try {
      return (typeof localStorage !== 'undefined' && localStorage.getItem(STYLE_KEY)) || 'bar';
    } catch (_) {
      return 'bar';
    }
  }

  function init() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (!document.documentElement.classList.contains('is-mobile')) return;
    const titlebar = document.getElementById('titlebar');
    if (!titlebar || document.getElementById('eclipse-mini-island')) return;

    const pill = document.createElement('div');
    pill.id = 'eclipse-mini-island';
    pill.className = 'eclipse-mini-island hidden';
    pill.innerHTML =
      '<div class="emi-art"></div>' +
      '<div class="emi-waves"><span></span><span></span><span></span><span></span><span></span></div>' +
      '<div class="emi-spinner hidden"></div>';
    titlebar.appendChild(pill);

    const backdrop = document.createElement('div');
    backdrop.id = 'eclipse-mini-island-backdrop';
    backdrop.className = 'eclipse-mini-island-backdrop hidden';
    document.body.appendChild(backdrop);

    const card = document.createElement('div');
    card.id = 'eclipse-mini-island-card';
    card.className = 'eclipse-mini-island-card hidden';
    card.innerHTML =
      '<div class="emic-top">' +
        '<div class="emic-art" role="button" data-i18n-attr="aria-label" aria-label="Open Now Playing"></div>' +
        '<div class="emic-meta">' +
          '<div class="emic-title-wrap"><span class="emic-title"></span></div>' +
          '<div class="emic-artist"></div>' +
        '</div>' +
      '</div>' +
      '<div class="emic-controls">' +
        '<button class="emic-btn" type="button" data-act="prev" data-i18n-attr="aria-label" aria-label="Previous">\u23EE</button>' +
        '<button class="emic-btn primary" type="button" data-act="play" data-i18n-attr="aria-label" aria-label="Play/Pause">\u23F8</button>' +
        '<button class="emic-btn" type="button" data-act="next" data-i18n-attr="aria-label" aria-label="Next">\u23ED</button>' +
      '</div>' +
      '<div class="emic-progress">' +
        '<span class="emic-cur">0:00</span>' +
        '<div class="emic-bar"><div class="emic-bar-fill"></div></div>' +
        '<span class="emic-dur">0:00</span>' +
      '</div>';
    document.body.appendChild(card);

    const artEl = pill.querySelector('.emi-art');
    const wavesEl = pill.querySelector('.emi-waves');
    const spinEl = pill.querySelector('.emi-spinner');
    const logoEl = titlebar.querySelector('.app-logo');

    const cArtEl = card.querySelector('.emic-art');
    const cTitleEl = card.querySelector('.emic-title');
    const cArtistEl = card.querySelector('.emic-artist');
    const cPlayBtn = card.querySelector('[data-act="play"]');
    const cCurEl = card.querySelector('.emic-cur');
    const cDurEl = card.querySelector('.emic-dur');
    const cBarEl = card.querySelector('.emic-bar');
    const cFillEl = card.querySelector('.emic-bar-fill');

    let islandState = 'hidden';
    let idleTimer = null;
    let audioBound = false;
    let draggingSeek = false;
    let timeRaf = 0;

    const clearIdle = () => {
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    };
    const armIdle = () => {
      clearIdle();
      if (islandState === 'expanded') {
        idleTimer = setTimeout(() => dispatch('idleTimeout'), 5000);
      }
    };

    const renderState = () => {
      const isHidden = islandState === 'hidden';
      const isExpanded = islandState === 'expanded';
      pill.classList.toggle('hidden', isHidden);
      backdrop.classList.toggle('hidden', !isExpanded);
      card.classList.toggle('hidden', !isExpanded);
      card.classList.toggle('open', isExpanded);
      if (logoEl) logoEl.classList.toggle('emi-logo-hidden', !isHidden);
      if (isExpanded) armIdle();
      else clearIdle();
    };

    const syncData = () => {
      const core = window.EclipseCore;
      const st = core && core.state;
      const track = st ? st.currentTrack : null;
      const loading = st ? Boolean(st.trackLoading) : false;
      const playing = st ? Boolean(st.isPlaying) : false;
      const thumb = (track && core && typeof core.thumb === 'function') ? core.thumb(track) : '';

      artEl.style.backgroundImage = thumb ? `url("${thumb}")` : '';
      cArtEl.style.backgroundImage = thumb ? `url("${thumb}")` : '';
      artEl.textContent = thumb ? '' : '\u266B';
      cArtEl.textContent = thumb ? '' : '\u266B';

      spinEl.classList.toggle('hidden', !loading);
      wavesEl.classList.toggle('hidden', loading);
      wavesEl.classList.toggle('paused', !playing);

      const own = (n, words) => { const i18n = window.EclipseI18n; if (i18n) i18n.text(n, words); else n.textContent = words; };
      if (track && track.title) cTitleEl.textContent = track.title; else own(cTitleEl, 'No track playing');
      if (track && track.artist) cArtistEl.textContent = track.artist; else own(cArtistEl, 'Select a track to listen');
      cPlayBtn.textContent = playing ? '\u23F8' : '\u25B6';
      if (cBarEl && cBarEl.parentElement) {
        cBarEl.parentElement.style.opacity = track ? '' : '0.4';
        cBarEl.parentElement.style.pointerEvents = track ? '' : 'none';
      }

      const audio = core && typeof core.audio === 'function' ? core.audio() : (core && core.audio);
      const cur = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const dur = (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Number(track && (track.durationSec || track.duration)) || 0);
      cCurEl.textContent = fmtTime(cur);
      cDurEl.textContent = fmtTime(dur);
      cFillEl.style.width = dur > 0 ? `${Math.min(100, (cur / dur) * 100)}%` : '0%';
    };

    const dispatch = (event) => {
      const next = nextIslandState(islandState, event);
      if (next === islandState) return;
      islandState = next;
      renderState();
      if (islandState !== 'hidden') syncData();
    };

    const sync = () => {
      const core = window.EclipseCore;
      const st = core && core.state;
      const track = st ? st.currentTrack : null;
      const hasTrack = Boolean(track);
      const npOpen = document.body.classList.contains('np-open');
      const keyboardOpen = isTextInputFocused(document.activeElement);
      const visible = islandVisible({ style: getStyle(), hasTrack, npOpen, keyboardOpen });

      if (!visible) {
        dispatch(npOpen ? 'npOpened' : 'trackCleared');
        return;
      }
      if (islandState === 'hidden') dispatch('shown');
      else syncData();
    };

    // Pill tap & swipeDown
    let pStartY = 0;
    let pMoved = false;
    pill.addEventListener('pointerdown', (e) => { pStartY = e.clientY; pMoved = false; });
    pill.addEventListener('pointermove', (e) => {
      if (Math.abs(e.clientY - pStartY) >= 24) {
        pMoved = true;
        if (e.clientY - pStartY >= 24) dispatch('swipeDown');
      }
    });
    pill.addEventListener('click', () => { if (!pMoved) dispatch('tap'); });

    // Card swipeUp + rAF drag + idle reset
    let cStartY = 0;
    let cRaf = 0;
    card.addEventListener('pointerdown', (e) => {
      cStartY = e.clientY;
      armIdle();
    });
    card.addEventListener('pointermove', (e) => {
      const dy = e.clientY - cStartY;
      if (dy < 0) {
        if (cRaf) cancelAnimationFrame(cRaf);
        cRaf = requestAnimationFrame(() => {
          card.style.transform = `translate(-50%, ${Math.max(-40, dy)}px)`;
        });
      }
      if (dy <= -24) {
        card.style.transform = '';
        dispatch('swipeUp');
      }
    });
    card.addEventListener('pointerup', () => {
      if (cRaf) cancelAnimationFrame(cRaf);
      card.style.transform = '';
      armIdle();
    });

    // Artwork tap -> open Now Playing
    let warnedMissingOpenSheet = false;
    cArtEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.EclipseMobileUI && typeof window.EclipseMobileUI.openSheet === 'function') {
        window.EclipseMobileUI.openSheet();
      } else if (!warnedMissingOpenSheet) {
        warnedMissingOpenSheet = true;
        console.warn('[mini-island] EclipseMobileUI.openSheet unavailable');
      }
    });

    // 3 playback buttons -> EclipseCore
    const cPrevBtn = card.querySelector('[data-act="prev"]');
    const cNextBtn = card.querySelector('[data-act="next"]');
    if (cPrevBtn) cPrevBtn.addEventListener('click', (e) => { e.stopPropagation(); armIdle(); window.EclipseCore?.prev?.(); });
    if (cPlayBtn) cPlayBtn.addEventListener('click', (e) => { e.stopPropagation(); armIdle(); window.EclipseCore?.togglePlay?.(); });
    if (cNextBtn) cNextBtn.addEventListener('click', (e) => { e.stopPropagation(); armIdle(); window.EclipseCore?.next?.(); });

    // Seekbar drag & tap -> EclipseCore.seek(sec)
    if (cBarEl) {
      let seekRatio = 0;
      const ratioFromEv = (e) => {
        const cx = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : e.clientX;
        const r = cBarEl.getBoundingClientRect();
        return r.width > 0 ? Math.max(0, Math.min(1, (cx - r.left) / r.width)) : 0;
      };
      const getDur = () => {
        const core = window.EclipseCore;
        const audio = core && typeof core.audio === 'function' ? core.audio() : (core && core.audio);
        const st = core && core.state;
        const tr = st ? st.currentTrack : null;
        return (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (Number(tr && (tr.durationSec || tr.duration)) || 0);
      };
      cBarEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (typeof cBarEl.setPointerCapture === 'function' && e.pointerId != null) {
          try { cBarEl.setPointerCapture(e.pointerId); } catch {}
        }
        draggingSeek = true;
        clearIdle();
        seekRatio = ratioFromEv(e);
        const dur = getDur();
        cCurEl.textContent = fmtTime(calcSeekSec(seekRatio, dur));
        cFillEl.style.width = `${seekRatio * 100}%`;
      });
      cBarEl.addEventListener('pointermove', (e) => {
        if (!draggingSeek) return;
        e.stopPropagation();
        seekRatio = ratioFromEv(e);
        const dur = getDur();
        cCurEl.textContent = fmtTime(calcSeekSec(seekRatio, dur));
        cFillEl.style.width = `${seekRatio * 100}%`;
      });
      const finishSeek = (e) => {
        if (!draggingSeek) return;
        e.stopPropagation();
        draggingSeek = false;
        if (typeof cBarEl.releasePointerCapture === 'function' && e.pointerId != null) {
          try { cBarEl.releasePointerCapture(e.pointerId); } catch {}
        }
        armIdle();
        const dur = getDur();
        window.EclipseCore?.seek?.(calcSeekSec(seekRatio, dur));
      };
      cBarEl.addEventListener('pointerup', finishSeek);
      cBarEl.addEventListener('pointercancel', finishSeek);
    }

    // Backdrop & outside tap -> collapse without passing click through
    const swallowOutside = (e) => {
      e.preventDefault();
      e.stopPropagation();
      dispatch('outsideTap');
    };
    backdrop.addEventListener('pointerdown', swallowOutside);
    backdrop.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    document.addEventListener('pointerdown', (e) => {
      if (islandState === 'expanded' && !card.contains(e.target) && !pill.contains(e.target) && e.target !== backdrop) {
        dispatch('outsideTap');
      }
    });

    const bindAudio = () => {
      if (audioBound) return;
      const core = window.EclipseCore;
      const audio = core && typeof core.audio === 'function' ? core.audio() : (core && core.audio);
      if (!audio) return;
      audioBound = true;
      audio.addEventListener('play', sync);
      audio.addEventListener('pause', sync);
      audio.addEventListener('playing', sync);
      audio.addEventListener('timeupdate', () => {
        if (islandState !== 'expanded' || draggingSeek) return;
        if (timeRaf) return;
        timeRaf = requestAnimationFrame(() => {
          timeRaf = 0;
          if (islandState === 'expanded' && !draggingSeek) syncData();
        });
      });
    };

    const hook = () => {
      bindAudio();
      window.addEventListener('eclipse:track', () => { bindAudio(); sync(); });
      window.addEventListener('eclipse:loading', sync);
      sync();
    };

    if (window.EclipseCore) hook();
    else window.addEventListener('eclipse:ready', hook, { once: true });

    if (typeof MutationObserver === 'function') {
      new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('storage', (e) => { if (!e || e.key === STYLE_KEY) sync(); });
    window.addEventListener('eclipse:mini-style', sync);
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', () => { setTimeout(sync, 0); });
    window.addEventListener('orientationchange', sync);
    window.addEventListener('resize', sync);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }

  return { islandVisible, nextIslandState, calcSeekSec, isTextInputFocused };
}));
