// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireSliderCornerRadius() {
  if (el.sliderCornerRadius) el.sliderCornerRadius.value = savedRadius;
  if (el.valCornerRadius) I18N.text(el.valCornerRadius, savedRadius === '16' ? Tm('Default') : Tm('{0}px', savedRadius));
}

const markImgLoaded = (e) => { const t = e.target; if (t.tagName === 'IMG' && t.matches(FADE_IMG_SEL)) t.classList.add('is-loaded'); };

const endScrub = (e, commit) => {
  if (!isDraggingScrubber || e.pointerId !== scrubberPointerId) return;
  isDraggingScrubber = false;
  scrubberPointerId = null;
  if (el.scrubberTrack) el.scrubberTrack.classList.remove('dragging');
  const targetTime = commit ? updateScrubberPositionFromEvent(e) : state.scrubberDragTargetTime;
  if (targetTime !== undefined && !isNaN(targetTime) && el.nativeAudio) {
    el.nativeAudio.currentTime = targetTime;
    updateMediaPositionState();
  }
  state.scrubberDragTargetTime = undefined;
};

function wireSliderScale2() {
  if (el.sliderScale) {
    el.sliderScale.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      state.uiScale = val;
      if (el.valScale) el.valScale.textContent = `${val}%`;
    });
    el.sliderScale.addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10);
      state.uiScale = val;
      if (el.valScale) el.valScale.textContent = `${val}%`;
      localStorage.setItem('devsize_ui_scale', val.toString());
      requestAnimationFrame(() => {
        applyScale(val);
        requestAnimationFrame(resizeCanvases);
      });
    });
  }
}

function wireSliderCornerRadius2() {
  if (el.sliderCornerRadius) {
    el.sliderCornerRadius.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (el.valCornerRadius) I18N.text(el.valCornerRadius, val === 16 ? Tm('Default') : Tm('{0}px', val));
      document.documentElement.style.setProperty('--md-shape-corner-l', `${val}px`);
      document.documentElement.style.setProperty('--md-shape-corner-m', `${Math.max(0, val - 4)}px`);
      localStorage.setItem('eclipse_corner_radius', val.toString());
    });
  }

  if (el.sliderUiAlpha) {
    el.sliderUiAlpha.addEventListener('input', (e) => {
      const val = Math.max(20, Math.min(100, parseInt(e.target.value, 10) || 100));
      if (el.valUiAlpha) el.valUiAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--ui-alpha', `${val}%`);
      localStorage.setItem('eclipse_ui_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.btnResetUiAlpha) {
    el.btnResetUiAlpha.addEventListener('click', () => {
      const val = 100;
      if (el.sliderUiAlpha) el.sliderUiAlpha.value = val;
      if (el.valUiAlpha) el.valUiAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--ui-alpha', `${val}%`);
      localStorage.setItem('eclipse_ui_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.sliderTextAlpha) {
    el.sliderTextAlpha.addEventListener('input', (e) => {
      const val = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 100));
      if (el.valTextAlpha) el.valTextAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--text-alpha', `${val}%`);
      localStorage.setItem('eclipse_text_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }

  if (el.btnResetTextAlpha) {
    el.btnResetTextAlpha.addEventListener('click', () => {
      const val = 100;
      if (el.sliderTextAlpha) el.sliderTextAlpha.value = val;
      if (el.valTextAlpha) el.valTextAlpha.textContent = `${val}%`;
      document.documentElement.style.setProperty('--text-alpha', `${val}%`);
      localStorage.setItem('eclipse_text_alpha', val.toString());
      refreshCachedThemeColors();
    });
  }
}

function wireDocumentElement2() {
  if (sliderBannerOpacity) {
    sliderBannerOpacity.value = savedBannerOpacity;
    if (valBannerOpacity) valBannerOpacity.textContent = `${savedBannerOpacity}%`;
    sliderBannerOpacity.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      document.documentElement.style.setProperty('--banner-opacity', `${v / 100}`);
      if (valBannerOpacity) valBannerOpacity.textContent = `${v}%`;
      localStorage.setItem('eclipse_banner_opacity', v.toString());
    });
  }
}

function wireDocumentElement3() {
  if (sliderBannerFade) {
    sliderBannerFade.value = savedBannerFade;
    if (valBannerFade) valBannerFade.textContent = `${savedBannerFade}%`;
    sliderBannerFade.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      document.documentElement.style.setProperty('--banner-fade-base', `${v}%`);
      document.documentElement.style.setProperty('--banner-fade-end', `${v}%`);
      const rightBanner = document.getElementById('right-panel-banner');
      if (rightBanner) {
        rightBanner.style.setProperty('--banner-fade-base', `${v}%`);
        rightBanner.style.setProperty('--banner-fade-end', `${v}%`);
      }
      if (valBannerFade) valBannerFade.textContent = `${v}%`;
      localStorage.setItem('eclipse_banner_fade', v.toString());
    });
  }
}

function wireSliderMeshBrightness() {
  if (sliderMeshBrightness) {
    sliderMeshBrightness.value = state.meshBrightness;
    if (valMeshBrightness) valMeshBrightness.textContent = `${state.meshBrightness}%`;
    sliderMeshBrightness.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (valMeshBrightness) valMeshBrightness.textContent = `${v}%`;
    });
    sliderMeshBrightness.addEventListener('change', (e) => {
      const v = parseInt(e.target.value, 10);
      state.meshBrightness = v;
      if (valMeshBrightness) valMeshBrightness.textContent = `${v}%`;
      localStorage.setItem('eclipse_mesh_brightness', v.toString());
      updateThemeFromState();
    });
  }
}

// text-only changes (the playbar clock, counters) can't add a slider or a switch: skip the document scan for them
const addsElements = (muts) => muts.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1));

const batterySaverWanted = () => localStorage.getItem('eclipse_battery_saver') !== '0';

function wireBtnOpenCssEditor() {
  if (btnOpenCssEditor) btnOpenCssEditor.addEventListener('click', openCssEditor);
}

function normalizeForMatch(s) {
  return String(s || '').toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(feat|ft|remaster(ed)?|remix|version|official|audio|video|lyrics?)\b.*$/g, ' ')
    .split('').map((c) => (appCYR[c] !== undefined ? appCYR[c] : c)).join('')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// the artist has to match as well as the title, covers / live / sped-up uploads lose (#18; track-match.js)
const appPickBestMatch = (sp, results) => window.trackMatch.pickBestMatch(sp, results);

function wireQuerySelectorAll3() {
  document.querySelectorAll('.quality-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.quality-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedQuality = chip.dataset.quality;
    });
  });
}

const isImageFile = (u) => /\.(png|jpe?g|webp|gif)($|\?)/i.test(u);

function wireHideTitlebar() {
  // ---- hide the titlebar (desktop): it slides down when the pointer touches the top edge ----
  (function setupHideTitlebar() {
    const btn = document.getElementById('btn-hide-titlebar');
    const titlebar = document.getElementById('titlebar');
    if (!titlebar) return;
    const zone = document.createElement('div');
    zone.id = 'titlebar-reveal-zone';
    document.body.appendChild(zone);
    let hideTimer = null;
    const peek = (on) => {
      clearTimeout(hideTimer);
      if (on) document.body.classList.add('titlebar-peek');
      else hideTimer = setTimeout(() => document.body.classList.remove('titlebar-peek'), 350);
    };
    zone.addEventListener('mouseenter', () => peek(true));
    zone.addEventListener('mouseleave', () => peek(false));
    titlebar.addEventListener('mouseenter', () => peek(true));
    titlebar.addEventListener('mouseleave', () => peek(false));
    const apply = (on) => {
      document.body.classList.toggle('hide-titlebar', on && !isPhoneApp);
      if (!on) document.body.classList.remove('titlebar-peek');
      if (btn) btn.classList.toggle('active', on);
    };
    apply(localStorage.getItem('eclipse_hide_titlebar') === '1');
    if (btn) btn.addEventListener('click', () => {
      const next = !btn.classList.contains('active');
      localStorage.setItem('eclipse_hide_titlebar', next ? '1' : '0');
      apply(next);
    });
  })();
}
