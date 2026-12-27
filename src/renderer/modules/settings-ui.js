// modules/settings-ui.js
// Settings screen: categories, search, sliders, switches, cache/storage/folders, tools, sleep timer.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function vizSettings() {
  const smooth = Math.min(0.95, Math.max(0, (parseInt(localStorage.getItem('eclipse_viz_smooth') || '70', 10)) / 100));
  const sens = Math.min(3, Math.max(0.3, (parseInt(localStorage.getItem('eclipse_viz_sens') || '100', 10)) / 100));
  return { smooth, sens };
}

function syncVisualSettingsUI() {
  const v = state.vfx;
  const vfxList = [
    { id: 'vfx-pulse', key: 'bassPulse' },
    { id: 'vfx-vinyl', key: 'vinylSpin' },
    { id: 'vfx-spotlight', key: 'lyricsSpotlight' }
  ];

  vfxList.forEach(item => {
    const card = document.getElementById(`card-${item.id}`);
    const badge = document.getElementById(`badge-${item.id}`);
    const btn = document.getElementById(`toggle-${item.id}`);
    const isEnabled = v[item.key];

    if (card) card.classList.toggle('enabled', !!isEnabled);
    if (badge) I18N.text(badge, isEnabled ? 'on' : 'off');
    if (btn) {
      btn.classList.toggle('active', !!isEnabled);
      
    }
  });
}

function syncSettingsSlidersToState() {
  const s = effectiveAudioSettings();
  // the engine dropdown is plain markup that always said hqmusic-3, whatever engine was saved or reset to
  const engine = state.hqSettings && state.hqSettings.engine;
  if (engine) {
    if (el.hqEngineSelect) el.hqEngineSelect.value = engine;
    const opts = document.querySelectorAll('#hq-engine-menu .m3-dropdown-option');
    opts.forEach(o => o.classList.toggle('selected', o.dataset.value === engine));
    const picked = [...opts].find(o => o.dataset.value === engine);
    const label = document.getElementById('hq-engine-label');
    if (picked && label) label.textContent = picked.textContent;
  }
  if (el.sliderSpeed) el.sliderSpeed.value = s.speed;
  if (el.valSpeed) el.valSpeed.textContent = `${s.speed.toFixed(2)}x`;

  if (el.sliderSpeedPitch) el.sliderSpeedPitch.value = s.speedPitch;
  if (el.valSpeedPitch) el.valSpeedPitch.textContent = `${s.speedPitch.toFixed(2)}x`;

  if (el.sliderPitch) el.sliderPitch.value = s.pitch;
  if (el.valPitch) I18N.text(el.valPitch, s.pitch > 0 ? Tm('+{0} st', s.pitch) : Tm('{0} st', s.pitch));

  if (el.sliderReverb) el.sliderReverb.value = s.reverb;
  if (el.valReverb) el.valReverb.textContent = `${s.reverb}%`;

  if (el.sliderDistortion) el.sliderDistortion.value = s.distortion;
  if (el.valDistortion) el.valDistortion.textContent = `${s.distortion}%`;

  if (el.sliderGain) el.sliderGain.value = Math.round(s.volume * 100);
  if (el.valGain) el.valGain.textContent = `${Math.round(s.volume * 100)}%`;

  if (el.sliderEcho) el.sliderEcho.value = s.echo;
  if (el.valEcho) el.valEcho.textContent = `${s.echo}%`;

  syncFxPanel(s);

  const eq = s.eq || { low: 0, mid: 0, high: 0 };
  if (el.sliderEqLow) el.sliderEqLow.value = eq.low;
  if (el.valEqLow) el.valEqLow.textContent = `${eq.low > 0 ? '+' : ''}${eq.low} dB`;
  if (el.sliderEqMid) el.sliderEqMid.value = eq.mid;
  if (el.valEqMid) el.valEqMid.textContent = `${eq.mid > 0 ? '+' : ''}${eq.mid} dB`;
  if (el.sliderEqHigh) el.sliderEqHigh.value = eq.high;
  if (el.valEqHigh) el.valEqHigh.textContent = `${eq.high > 0 ? '+' : ''}${eq.high} dB`;

  const bands = s.eqBands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (el.eqBands) {
    const inputs = el.eqBands.querySelectorAll('.eq-band-range');
    const valLabels = el.eqBands.querySelectorAll('.eq-band-val');
    inputs.forEach((input, i) => {
      const v = bands[i] !== undefined ? bands[i] : 0;
      input.value = v;
      if (valLabels[i]) valLabels[i].textContent = `${v > 0 ? '+' : ''}${v} dB`;
    });
  }

  if (state.hqSettings) {
    if (el.sliderHqVocal) { el.sliderHqVocal.value = state.hqSettings.vocal; if (el.valHqVocal) el.valHqVocal.textContent = `${state.hqSettings.vocal > 0 ? '+' : ''}${state.hqSettings.vocal}%`; }
    if (el.sliderHqAir) { el.sliderHqAir.value = state.hqSettings.air; if (el.valHqAir) el.valHqAir.textContent = `${state.hqSettings.air > 0 ? '+' : ''}${state.hqSettings.air}%`; }
    if (el.sliderHqBass) { el.sliderHqBass.value = state.hqSettings.bass; if (el.valHqBass) el.valHqBass.textContent = `${state.hqSettings.bass > 0 ? '+' : ''}${state.hqSettings.bass}%`; }
    if (el.hqPresetChips) el.hqPresetChips.forEach(c => c.classList.toggle('active', c.dataset.preset === state.hqSettings.preset));
  }
}

function tweenSettings(from, to, ms, apply) {
  if (activeTweenRaf) cancelAnimationFrame(activeTweenRaf);
  const t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / ms), e = k * k * (3 - 2 * k);
    const cur = {};
    for (const key in to) {
      if (typeof to[key] === 'number') cur[key] = from[key] + (to[key] - from[key]) * e;
      else if (Array.isArray(to[key])) {
        cur[key] = to[key].map((v, idx) => (from[key]?.[idx] ?? 0) + (v - (from[key]?.[idx] ?? 0)) * e);
      } else if (typeof to[key] === 'object' && to[key] !== null) {
        cur[key] = { ...from[key] };
        for (const subKey in to[key]) cur[key][subKey] = (from[key]?.[subKey] ?? 0) + (to[key][subKey] - (from[key]?.[subKey] ?? 0)) * e;
      } else cur[key] = to[key];
    }
    apply(cur);
    if (k < 1) activeTweenRaf = requestAnimationFrame(step);
    else activeTweenRaf = null;
  })(t0);
}

// Settings > Tracks: what is blocked, a tap unblocks it
function renderBlockedSettings() {
  const box = document.getElementById('blocked-items-list');
  if (!box) return;
  const { artists, songs } = getBlocks();
  box.textContent = '';
  if (!artists.length && !songs.length) {
    const none = document.createElement('span');
    none.className = 'blocked-empty';
    I18N.text(none, 'Nothing blocked. Block an artist or a song from its menu or the artist page.');
    box.appendChild(none);
    return;
  }
  const pill = (label, kind, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'blocked-item-pill';
    I18N.attr(b, 'title', 'Unblock');
    const name = document.createElement('span');
    name.className = 'blocked-item-name';
    name.textContent = label;
    const tag = document.createElement('span');
    tag.className = 'blocked-item-kind';
    I18N.text(tag, kind);
    b.append(name, tag);
    b.insertAdjacentHTML('beforeend', '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>');
    b.addEventListener('click', run);
    box.appendChild(b);
  };
  artists.forEach((a) => pill(a, 'Artist', () => toggleBlockArtist(a)));
  songs.forEach((t) => pill(t.artist ? `${t.title} · ${t.artist}` : t.title, 'Song', () => toggleBlockSong(t)));
}

function syncSortDropdown(kind) {
  const d = sortDropdowns && sortDropdowns[kind];
  if (!d) return;
  d.menu.querySelectorAll('.m3-dropdown-option').forEach((opt) => {
    const on = opt.dataset.value === d.select.value;
    opt.classList.toggle('selected', on);
    opt.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on && d.label) d.label.textContent = opt.textContent;
  });
}

function setupSortDropdown(kind, selectEl) {
  const dropdown = document.getElementById(`${kind}-sort-dropdown`);
  const trigger = document.getElementById(`${kind}-sort-trigger`);
  const menu = document.getElementById(`${kind}-sort-menu`);
  if (!dropdown || !trigger || !menu || !selectEl) return;
  sortDropdowns[kind] = { dropdown, menu, select: selectEl, label: document.getElementById(`${kind}-sort-label`) };
  if (sortDropdowns[kind].label) sortDropdowns[kind].label.setAttribute('data-i18n', '');
  menu.innerHTML = '';
  [...selectEl.options].forEach((o) => {
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'm3-dropdown-option';
    opt.setAttribute('role', 'option');
    opt.dataset.value = o.value;
    opt.setAttribute('data-i18n', '');
    opt.textContent = o.textContent;
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.classList.remove('open');
      if (selectEl.value !== o.value) {
        selectEl.value = o.value;
        selectEl.dispatchEvent(new Event('change'));
      }
      syncSortDropdown(kind);
    });
    menu.appendChild(opt);
  });
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    Object.values(sortDropdowns).forEach((d) => { if (d.dropdown !== dropdown) d.dropdown.classList.remove('open'); });
    dropdown.classList.toggle('open');
  });
  document.addEventListener('click', () => dropdown.classList.remove('open'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dropdown.classList.remove('open'); });
  syncSortDropdown(kind);
}

function watchSliderValue(input, onChange) {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); onChange(); } });
  input.addEventListener('input', onChange);
}

function enhanceSliders(root) {
  (root || document).querySelectorAll('input[type="range"]:not(.sl-done):not(#slider-theme-hue)').forEach((input) => {
    if (input.closest('.eq-slider-box') || input.closest('.eq-slider-wrap') || input.closest('.hue-seg') || input.classList.contains('eq-band-range')) return;
    input.classList.add('sl-done');
    const wrap = document.createElement('div');
    wrap.className = 'sl';
    wrap.innerHTML = '<div class="sl-active"></div><div class="sl-inactive"></div>';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const sync = () => {
      const min = input.min === '' ? 0 : parseFloat(input.min);
      const max = input.max === '' ? 100 : parseFloat(input.max);
      wrap.style.setProperty('--v', max > min ? (parseFloat(input.value) - min) / (max - min) : 0);
    };
    watchSliderValue(input, sync);
    sync();
  });
}

function showSettingsCategory(cat) {
  if (cat === 'appearance' || !cat) cat = 'interface';
  // a remembered category that no longer exists (a plugin's, a removed one): start at Interface
  if (!document.querySelector(`#view-settings .settings-section[data-cat="${cat}"]`)) cat = 'interface';
  settingsCat = cat;
  if (settingsSearchInput && settingsSearchInput.value) clearSettingsSearch(true);
  if (settingsView) settingsView.classList.remove('settings-at-list');
  document.querySelectorAll('#view-settings .settings-section').forEach(s => s.classList.toggle('cat-hidden', s.dataset.cat !== cat));
  document.querySelectorAll('#settings-nav .settings-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.cat === cat));
  const title = document.getElementById('settings-pane-title'); if (title) I18N.text(title, SETTINGS_CATS[cat] || settingsCatLabel(cat));
  syncSettingsGroupTitles();
  // after the frame's style work, so it doesn't force a second layout of the whole settings page
  const pane = document.querySelector('#view-settings .settings-pane'); if (pane) requestAnimationFrame(() => { if (pane.scrollTop) pane.scrollTop = 0; });
  settingsScrollTop();
  try { localStorage.setItem('eclipse_settings_cat', cat); } catch (e) {}
  if (cat === 'custom-themes' && typeof renderThemeCards === 'function') renderThemeCards();
  if (cat === 'plugins' && typeof reloadPluginsList === 'function') reloadPluginsList();
  refreshStacks();
}

// a group whose rows are all hidden here (desktop-only rows on a phone, Windows-only rows) hides its title too
function syncSettingsGroupTitles() {
  document.querySelectorAll('#view-settings .settings-group-title').forEach((t) => {
    const g = t.nextElementSibling;
    if (!g || !g.classList.contains('m3-group')) return;
    const any = [...g.children].some((r) => !r.classList.contains('gs-retired') && !r.classList.contains('hidden') && r.style.display !== 'none');
    t.classList.toggle('group-empty', !any);
    g.classList.toggle('group-empty', !any);
  });
}

// phones: back to the list of categories (the last one stays marked)
function showSettingsList() {
  if (settingsSearchInput && settingsSearchInput.value) clearSettingsSearch(true);
  if (settingsView) settingsView.classList.add('settings-at-list');
  settingsScrollTop();
}

// opening Settings: wide windows show the last category, phones the list
function enterSettings() {
  let last = 'interface'; try { last = localStorage.getItem('eclipse_settings_cat') || 'interface'; } catch (e) {}
  showSettingsCategory(last);
  if (settingsNarrow.matches) showSettingsList();
}

function shownText(el) {
  let out = '';
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && n.parentElement.closest(SEARCH_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  while (walk.nextNode()) out += ' ' + walk.currentNode.nodeValue;
  return searchNorm(out);
}

function clearSearchMarks() {
  document.querySelectorAll('#view-settings .ss-miss').forEach((n) => n.classList.remove('ss-miss'));
  document.querySelectorAll('#view-settings .settings-search-cat').forEach((n) => n.remove());
}

function runSettingsSearch() {
  const q = searchNorm(settingsSearchInput.value).trim();
  if (settingsSearchClear) settingsSearchClear.classList.toggle('hidden', !q);
  clearSearchMarks();
  if (!q) {
    settingsView.classList.remove('settings-searching');
    if (settingsSearchEmpty) settingsSearchEmpty.classList.add('hidden');
    document.querySelectorAll('#view-settings .settings-section').forEach(s => s.classList.toggle('cat-hidden', s.dataset.cat !== settingsCat));
    refreshStacks();
    return;
  }
  settingsView.classList.add('settings-searching');
  const words = q.split(' ').filter(Boolean);
  const hit = (t) => words.every((w) => t.includes(w));
  // results follow the order of the category list, each under its category's name
  const order = [...document.querySelectorAll('#settings-nav .settings-nav-btn')].map((b) => b.dataset.cat);
  const rank = (c) => { const i = order.indexOf(c); return i < 0 ? 99 : i; };
  const sections = [...document.querySelectorAll('#view-settings .settings-section')].sort((x, y) => rank(x.dataset.cat) - rank(y.dataset.cat));
  let total = 0;
  for (const sec of sections) {
    const label = settingsCatLabel(sec.dataset.cat);
    const rows = [...sec.querySelectorAll('.setting-item')].filter((r) => !r.parentElement.closest('.setting-item'));
    // a section without rows (Plugins, About) or whose own name matches is shown whole
    const whole = (!rows.length && hit(shownText(sec))) || (!!label && hit(searchNorm(label)));
    const matched = whole ? [] : rows.filter((r) => rowShown(r) && hit(shownText(r)));
    const count = whole ? 1 : matched.length;
    sec.style.order = String(rank(sec.dataset.cat));
    sec.classList.toggle('cat-hidden', !count);
    if (!count) continue;
    total += count;
    if (!whole) {
      const keep = new Set(matched);
      const prune = (el) => {
        for (const c of el.children) {
          if (keep.has(c)) continue;
          if (matched.some((r) => c.contains(r))) prune(c); else c.classList.add('ss-miss');
        }
      };
      prune(sec);
    }
    const head = document.createElement('div');
    head.className = 'settings-search-cat';
    I18N.text(head, SETTINGS_CATS[sec.dataset.cat] || label);
    sec.insertBefore(head, sec.firstChild);
  }
  if (settingsSearchEmpty) settingsSearchEmpty.classList.toggle('hidden', total > 0);
  refreshStacks();
}

function clearSettingsSearch(silent) {
  if (!settingsSearchInput) return;
  settingsSearchInput.value = '';
  if (silent) {
    clearSearchMarks();
    settingsView.classList.remove('settings-searching');
    if (settingsSearchClear) settingsSearchClear.classList.add('hidden');
    if (settingsSearchEmpty) settingsSearchEmpty.classList.add('hidden');
  } else runSettingsSearch();
}

function addSliderTicks(input) {
  const item = input.closest('.setting-item') || input.parentElement;
  const hints = item ? item.querySelector('.setting-hints') : null;
  const spans = hints ? [...hints.querySelectorAll('span')].map(s => s.textContent) : [];
  const min = +input.min, max = +input.max, step = +input.step || 1;
  const def = +input.getAttribute('value');
  const labels = {};
  if (spans.length === 3) { labels[def > min && def < max ? def : (min + max) / 2] = spans[1]; labels[min] = spans[0]; labels[max] = spans[2]; } // Crossfade starts at its minimum: "6s" took the place of "Off"
  else if (spans.length === 2) { labels[min] = spans[0]; labels[max] = spans[1]; }
  const wrap = document.createElement('div'); wrap.className = 'slider-ticks';
  for (let v = min; v <= max; v += step) {
    const t = document.createElement('i'); t.style.setProperty('--p', (v - min) / (max - min));
    if (labels[v] != null) { t.className = 'major'; const s = document.createElement('span'); s.textContent = labels[v]; s.dataset.i18n = ''; t.appendChild(s); }
    wrap.appendChild(t);
  }
  const host = input.closest('.sl') || input;
  host.insertAdjacentElement('afterend', wrap);
  if (hints) hints.remove();
}

function decorateSwitches() {
  document.querySelectorAll('.effect-switch-btn .thumb:not(.has-icon)').forEach((t) => {
    t.classList.add('has-icon');
    t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="sw-icon"/></svg>';
  });
}

function checkCompactLayout() {
  // the tiny desktop mini-player window; phones get their own layout instead
  const isMini = window.innerWidth <= 520 && !(window.electronAPI && window.electronAPI.isMobile);
  document.body.classList.toggle('mini', isMini);
}

async function toggleMiniWindow() {
  if (window.electronAPI && window.electronAPI.toggleMiniWindow) {
    const isNowMini = await window.electronAPI.toggleMiniWindow();
    // lyrics under the mini player (Eclipse 43): the window opens tall enough for them
    if (isNowMini && localStorage.getItem('eclipse_mini_lyrics') === '1' && window.electronAPI.setMiniLyrics) {
      try { await window.electronAPI.setMiniLyrics(true); } catch (e) {}
    }
  }
}

function isTextInput(target) {
  if (!target) return false;
  const tag = (target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target.isContentEditable;
}

// which of `tracks` are already in the Downloads folder (the offline cache doesn't count): an array of booleans
async function downloadedInFolder(tracks) {
  const out = [];
  for (let i = 0; i < tracks.length; i += 500) {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/downloaded-status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filesOnly: true, tracks: tracks.slice(i, i + 500).map((t) => ({ title: t.title || '', artist: t.artist || '', id: String(t.id || '') })) }),
    });
    const data = await res.json();
    if (!data || !data.success || !Array.isArray(data.downloaded)) throw new Error('downloaded-status failed');
    out.push(...data.downloaded.map(Boolean));
  }
  return out;
}

function getCachedTrackAnalysis(trackId) {
  if (!trackId) return null;
  const cleanId = String(trackId).replace(/[^a-zA-Z0-9_-]/g, '_');
  if (analysisCache.has(cleanId)) return analysisCache.get(cleanId);
  try {
    const stored = localStorage.getItem(`eclipse_audio_analysis_${cleanId}`);
    if (stored) {
      const parsed = JSON.parse(stored);
      analysisCache.set(cleanId, parsed);
      capMap(analysisCache, 300);
      return parsed;
    }
  } catch (e) {}
  return null;
}

function setCachedTrackAnalysis(trackId, analysis) {
  if (!trackId || !analysis) return;
  const cleanId = String(trackId).replace(/[^a-zA-Z0-9_-]/g, '_');
  analysisCache.set(cleanId, analysis);
  capMap(analysisCache, 300);
  try {
    localStorage.setItem(`eclipse_audio_analysis_${cleanId}`, JSON.stringify(analysis));
    fetch(`http://127.0.0.1:${state.serverPort}/api/track-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: cleanId, analysis })
    }).catch(() => {});
  } catch (e) {}
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function animateValue(obj, start, end, duration) {
  let startTimestamp = null;
  const step = (timestamp) => {
    if (!startTimestamp) startTimestamp = timestamp;
    const progress = Math.min((timestamp - startTimestamp) / duration, 1);
    obj.textContent = formatBytes(Math.floor(progress * (end - start) + start));
    if (progress < 1) {
      window.requestAnimationFrame(step);
    }
  };
  window.requestAnimationFrame(step);
}

function readCacheColors() {
  const rootStyle = getComputedStyle(document.documentElement);
  return {
    primary: rootStyle.getPropertyValue('--md-sys-color-primary').trim() || '#6750A4',
    dim: rootStyle.getPropertyValue('--md-sys-color-surface-container-highest-solid').trim() || '#E6E0E9',
    warn: '#F9A825',
    error: rootStyle.getPropertyValue('--md-sys-color-error').trim() || '#B3261E'
  };
}

function setCacheBarTarget(bar, bytes, duration) {
  bar.from = bar.current;
  bar.to = bytes;
  bar.t0 = performance.now();
  bar.dur = duration;
}

function drawCacheBar(canvas, bytes, phase) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const lineW = 6;
  const pad = lineW / 2;
  const centerY = h / 2;
  const usable = Math.max(1, w - lineW);

  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(pad, centerY);
  ctx.lineTo(w - pad, centerY);
  ctx.strokeStyle = cacheColors.dim;
  ctx.stroke();

  if (bytes <= 0) return;
  const frac = Math.min(1, Math.max(0, bytes / CACHE_BAR_MAX_BYTES));
  const fillW = Math.max(frac * usable, CACHE_BAR_MIN_VISIBLE_PX);
  const endX = pad + fillW;

  const grad = ctx.createLinearGradient(pad, 0, w - pad, 0);
  grad.addColorStop(0, cacheColors.primary);
  grad.addColorStop(CACHE_BAR_SAFE_STOP, cacheColors.primary);
  grad.addColorStop((CACHE_BAR_SAFE_STOP + CACHE_BAR_DANGER_STOP) / 2, cacheColors.warn);
  grad.addColorStop(CACHE_BAR_DANGER_STOP, cacheColors.error);
  grad.addColorStop(1, cacheColors.error);

  const amplitude = 4;
  const freq = 0.12;
  ctx.beginPath();
  for (let x = pad; x <= endX; x++) {
    const distFromEnd = endX - x;
    const damping = Math.min(1, distFromEnd / 14);
    const distFromStart = x - pad;
    const startDamping = Math.min(1, distFromStart / 14);
    const snakeWave = Math.sin(x * freq - phase) + 0.4 * Math.sin(x * freq * 0.5 - phase * 1.5);
    const y = centerY + snakeWave * (amplitude * damping * startDamping);
    if (x === pad) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = grad;
  ctx.stroke();
}

function closeCacheModal() {
  if (!cacheModal) return;
  cacheModal.classList.remove('visible');
  setTimeout(() => {
    if (cacheModal.classList.contains('visible')) return;
    cacheModal.classList.add('hidden');
    if (cacheRafId) {
      cancelAnimationFrame(cacheRafId);
      cacheRafId = 0;
    }
    if (cacheModalCard) cacheModalCard.classList.remove('cleaning', 'finishing', 'done');
    if (btnConfirmClearCache) btnConfirmClearCache.disabled = false;
    if (btnCancelCache) btnCancelCache.disabled = false;
  }, 200);
}

async function updateOfflineStorageUI() {
  const elSize = document.getElementById('offline-library-size');
  if (!elSize) return;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/offline-library`);
    const data = await res.json();
    if (data && data.success) {
      I18N.text(elSize, data.count === 1 ? Tm('{0} track ({1})', data.count, formatBytes(data.totalBytes)) : Tm('{0} tracks ({1})', data.count, formatBytes(data.totalBytes)));
    } else {
      I18N.text(elSize, '0 tracks (0 B)');
    }
  } catch (e) {
    I18N.text(elSize, 'Unavailable');
  }
}

async function updateMusicFolderUI() {
  const elPath = document.getElementById('music-folder-path');
  if (!elPath) return;
  try {
    if (window.electronAPI && window.electronAPI.getDataDir) {
      const info = await window.electronAPI.getDataDir();
      if (info && info.dir) {
        I18N.text(elPath, info.isCustom ? Tm('{0}', info.dir) : Tm('{0} (default)', info.dir));
        return;
      }
    }
  } catch (e) {
    console.warn('getDataDir failed', e);
  }
  I18N.text(elPath, 'Unavailable');
}

async function updateDownloadFolderUI() {
  const elPath = document.getElementById('download-folder-path');
  const btnReset = document.getElementById('btn-reset-download-folder');
  if (elPath) {
    try {
      if (window.electronAPI && window.electronAPI.getDownloadDir) {
        const info = await window.electronAPI.getDownloadDir();
        if (info && info.dir) {
          I18N.text(elPath, info.isCustom ? Tm('{0}', info.dir) : Tm('{0} (default)', info.dir));
          if (btnReset) btnReset.classList.toggle('hidden', !info.isCustom);
          return;
        }
      }
    } catch (e) {
      console.warn('getDownloadDir failed', e);
    }
    I18N.text(elPath, 'Unavailable');
  }
  if (btnReset) btnReset.classList.add('hidden');
}

function updateToolsUI(data) {
  const statusText = document.getElementById('tools-status-text');
  const btnInstall = document.getElementById('btn-install-tools');
  if (!data) return;

  const prog = data.progress || {};
  const status = prog.status || 'idle';
  const tool = prog.tool || '';
  const pct = typeof prog.percent === 'number' ? prog.percent : 0;
  const errorMsg = prog.error || '';

  let ytdlpStatus = 'pending';
  let ffmpegStatus = 'pending';
  let activeTool = null;
  let activePercent = 0;

  if (status === 'done' || (data.ytDlp && data.ffmpeg)) {
    ytdlpStatus = 'done';
    ffmpegStatus = 'done';
  } else if (status === 'error') {
    if (tool === 'yt-dlp') {
      ytdlpStatus = 'error';
      ffmpegStatus = 'pending';
    } else if (tool === 'ffmpeg') {
      ytdlpStatus = 'done';
      ffmpegStatus = 'error';
    } else {
      ytdlpStatus = data.ytDlp ? 'done' : 'error';
      ffmpegStatus = data.ffmpeg ? 'done' : 'error';
    }
  } else if (status === 'downloading') {
    if (tool === 'yt-dlp') {
      ytdlpStatus = 'downloading';
      ffmpegStatus = 'pending';
      activeTool = 'yt-dlp';
      activePercent = pct;
    } else if (tool === 'ffmpeg') {
      ytdlpStatus = 'done';
      ffmpegStatus = 'downloading';
      activeTool = 'ffmpeg';
      activePercent = pct;
    }
  } else {
    ytdlpStatus = data.ytDlp ? 'done' : 'pending';
    ffmpegStatus = data.ffmpeg ? 'done' : 'pending';
  }

  const iconYt = document.getElementById('tools-icon-ytdlp');
  const iconFf = document.getElementById('tools-icon-ffmpeg');
  if (iconYt) iconYt.innerHTML = STATUS_ICONS[ytdlpStatus] || STATUS_ICONS.pending;
  if (iconFf) iconFf.innerHTML = STATUS_ICONS[ffmpegStatus] || STATUS_ICONS.pending;

  const pctYt = document.getElementById('tools-pct-ytdlp');
  const pctFf = document.getElementById('tools-pct-ffmpeg');
  if (pctYt) {
    I18N.text(pctYt, ytdlpStatus === 'downloading' ? Tm('{0}%', activePercent) : ytdlpStatus === 'done' ? Tm('Ready') : ytdlpStatus === 'error' ? Tm('Failed') : Tm(''));
  }
  if (pctFf) {
    I18N.text(pctFf, ffmpegStatus === 'downloading' ? Tm('{0}%', activePercent) : ffmpegStatus === 'done' ? Tm('Ready') : ffmpegStatus === 'error' ? Tm('Failed') : Tm(''));
  }

  const wrapYt = document.getElementById('tools-wavy-ytdlp');
  const wrapFf = document.getElementById('tools-wavy-ffmpeg');
  if (activeTool === 'yt-dlp') {
    if (wrapYt) {
      wrapYt.style.display = 'block';
      wrapYt.style.setProperty('--tools-progress', activePercent.toString());
      if (!toolsWavyYt && typeof createWavyProgress === 'function') toolsWavyYt = createWavyProgress(wrapYt);
      if (toolsWavyYt) toolsWavyYt.set(activePercent);
    }
    if (wrapFf) wrapFf.style.display = 'none';
  } else if (activeTool === 'ffmpeg') {
    if (wrapYt) wrapYt.style.display = 'none';
    if (wrapFf) {
      wrapFf.style.display = 'block';
      wrapFf.style.setProperty('--tools-progress', activePercent.toString());
      if (!toolsWavyFf && typeof createWavyProgress === 'function') toolsWavyFf = createWavyProgress(wrapFf);
      if (toolsWavyFf) toolsWavyFf.set(activePercent);
    }
  } else {
    if (wrapYt) wrapYt.style.display = 'none';
    if (wrapFf) wrapFf.style.display = 'none';
  }

  const errEl = document.getElementById('tools-error-msg');
  const btnDownload = document.getElementById('btn-confirm-install-tools');
  const btnRetry = document.getElementById('btn-retry-tools');
  const btnDismiss = document.getElementById('btn-dismiss-tools-modal');

  if (errEl) {
    if (status === 'error' && errorMsg) {
      errEl.textContent = errorMsg;
      errEl.style.display = 'block';
    } else {
      errEl.style.display = 'none';
    }
  }

  if (status === 'error') {
    if (btnRetry) btnRetry.style.display = 'inline-flex';
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnDismiss) I18N.text(btnDismiss, 'Close');
  } else if (status === 'downloading') {
    if (btnRetry) btnRetry.style.display = 'none';
    if (btnDownload) {
      btnDownload.style.display = 'inline-flex';
      btnDownload.disabled = true;
      I18N.text(btnDownload, 'Downloading...');
    }
    if (btnDismiss) I18N.text(btnDismiss, 'Not now');
  } else if (status === 'done' || (data.ytDlp && data.ffmpeg)) {
    if (btnRetry) btnRetry.style.display = 'none';
    if (btnDownload) btnDownload.style.display = 'none';
    if (btnDismiss) I18N.text(btnDismiss, 'Close');
  } else {
    if (btnRetry) btnRetry.style.display = 'none';
    if (btnDownload) {
      btnDownload.style.display = 'inline-flex';
      btnDownload.disabled = false;
      I18N.text(btnDownload, 'Download');
    }
    if (btnDismiss) I18N.text(btnDismiss, 'Not now');
  }

  if (statusText) {
    if (status === 'downloading') {
      I18N.text(statusText, 'Downloading {0} {1}%', tool || 'tools', pct);
      if (btnInstall) {
        btnInstall.classList.remove('hidden');
        btnInstall.disabled = true;
      }
    } else if (data.ytDlp && data.ffmpeg) {
      I18N.text(statusText, 'Installed');
      if (btnInstall) {
        btnInstall.classList.add('hidden');
        btnInstall.disabled = false;
      }
    } else {
      const missing = [];
      if (!data.ytDlp) missing.push('yt-dlp');
      if (!data.ffmpeg) missing.push('ffmpeg');
      I18N.text(statusText, 'Missing: {0}', missing.join(', '));
      if (btnInstall) {
        btnInstall.classList.remove('hidden');
        btnInstall.disabled = false;
      }
    }
  }
}

function pollToolsStatus() {
  if (toolsPollInterval) return;
  toolsPollInterval = setInterval(async () => {
    if (document.hidden || !state.isWindowVisible) return;
    try {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/tools-status`);
      const data = await res.json();
      updateToolsUI(data);
      if (data.progress && (data.progress.status === 'done' || data.progress.status === 'error')) {
        clearInterval(toolsPollInterval);
        toolsPollInterval = null;
        // on a fresh install the home page loaded before yt-dlp existed and is showing its retry button
        const retryHome = data.progress.status === 'done' && document.getElementById('btn-retry-vibe');
        if (retryHome) retryHome.click();
      }
    } catch (e) {}
  }, 1000);
}

function startToolsInstall() {
  const btnInstall = document.getElementById('btn-install-tools');
  if (btnInstall) btnInstall.disabled = true;

  const modal = document.getElementById('tools-install-modal');
  if (modal) eclipseOpenModal(modal);

  const errEl = document.getElementById('tools-error-msg');
  if (errEl) errEl.style.display = 'none';
  const btnRetry = document.getElementById('btn-retry-tools');
  if (btnRetry) btnRetry.style.display = 'none';
  const btnDownload = document.getElementById('btn-confirm-install-tools');
  if (btnDownload) {
    btnDownload.style.display = 'inline-flex';
    btnDownload.disabled = true;
    I18N.text(btnDownload, 'Downloading...');
  }

  fetch(`http://127.0.0.1:${state.serverPort}/api/tools-install`, { method: 'POST' }).catch(() => {});
  pollToolsStatus();
}

async function checkToolsStatus(promptUser = false) {
  if (!state.serverPort) return;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/tools-status`);
    const data = await res.json();
    updateToolsUI(data);

    if (data.progress && data.progress.status === 'downloading') {
      pollToolsStatus();
    } else if (promptUser && (!data.ytDlp || !data.ffmpeg)) {
      if (!sessionStorage.getItem('eclipse_tools_prompt_dismissed')) {
        const modal = document.getElementById('tools-install-modal');
        if (modal) eclipseOpenModal(modal);
      }
    }
  } catch (e) {}
}

// the clipboard: the desktop app's own (always allowed), else the page's, else the old select-and-copy
async function copyText(text) {
  const api = window.electronAPI || {};
  try { if (typeof api.copyText === 'function') { await api.copyText(text); return true; } } catch (e) {}
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

function updateSleepTimerUI() {
  if (!el.sleepTimerStatus) return;
  const t = state.sleepTimer;
  const status = el.sleepTimerStatus;
  const panel = status.closest('.audio-panel');
  status.classList.toggle('active', !!t);
  const text = !t ? 'Off'
    : t.mode === 'end' ? 'End of track'
      : t.mode === 'queue' ? 'End of queue'
        : t.mode === 'songs' ? `Songs left: ${t.left}`
          : window.EclipseSleepTimer.countdown(t);
  status.textContent = text;
  if (!panel) return;
  panel.querySelectorAll('[data-sleep]').forEach((btn) => btn.classList.toggle('active', !!t && btn.dataset.sleep === t.value));
  const fade = String(window.EclipseSleepTimer.fadeSeconds(localStorage.getItem('eclipse_sleep_fade')));
  panel.querySelectorAll('[data-sleep-fade]').forEach((btn) => btn.classList.toggle('active', btn.dataset.sleepFade === fade));
  const running = document.getElementById('sleep-timer-running');
  const more = document.getElementById('btn-sleep-more');
  if (running) running.hidden = !t;
  if (more) more.hidden = !t || t.mode !== 'time';
}

// also called on every timeupdate: a phone with the screen off slows timers down, the player's events keep coming
function sleepTimerTick() {
  if (!window.EclipseSleepTimer.due(state.sleepTimer)) return false;
  applySleepTimer(null);
  fadeOutAndPause();
  return true;
}

function applySleepTimer(timer) {
  if (sleepTimerInterval) { clearInterval(sleepTimerInterval); sleepTimerInterval = null; }
  if (sleepFade) sleepFade.stop();
  state.sleepTimer = timer;
  updateSleepTimerUI();
  if (!timer || timer.mode !== 'time') return;
  sleepTimerInterval = setInterval(() => { if (!sleepTimerTick() && !document.hidden) updateSleepTimerUI(); }, 1000);
}

// value: see audio/sleep-timer.js; false when it isn't one
function setSleepTimer(value) {
  if (value === 'off') { applySleepTimer(null); return true; }
  const timer = window.EclipseSleepTimer.create(value);
  if (!timer) return false;
  applySleepTimer(timer);
  eclipseShowToast(timer.mode === 'end' ? Tm('Sleep timer: end of track')
    : timer.mode === 'queue' ? Tm('Sleep timer: end of queue')
      : timer.mode === 'songs' ? Tm('Sleep timer: after {0} songs', timer.left)
        : timer.minutes ? Tm('Sleep timer: {0} min', timer.minutes)
          : Tm('Sleep timer: at {0}', timer.value.slice(3)));
  return true;
}

// the music stops when this song ends (or the timer ran out and it is fading already)
function sleepStopsHere() {
  return !!sleepFade || window.EclipseSleepTimer.stopsAfterSong(state.sleepTimer, queueAtEnd());
}

// a song played to its end and the next one follows
function countSleepSong() {
  if (!state.sleepTimer || state.sleepTimer.mode !== 'songs') return;
  state.sleepTimer = window.EclipseSleepTimer.afterSong(state.sleepTimer);
  updateSleepTimerUI();
}

function wireSleepTimer() {
  const panel = el.sleepTimerStatus && el.sleepTimerStatus.closest('.audio-panel');
  if (!panel) return;
  panel.querySelectorAll('[data-sleep]').forEach((btn) => btn.addEventListener('click', () => setSleepTimer(btn.dataset.sleep)));
  panel.querySelectorAll('[data-sleep-fade]').forEach((btn) => btn.addEventListener('click', () => {
    localStorage.setItem('eclipse_sleep_fade', btn.dataset.sleepFade);
    updateSleepTimerUI();
  }));
  panel.querySelectorAll('[data-sleep-form]').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = form.querySelector('input');
    const kind = form.dataset.sleepForm;
    if (setSleepTimer(kind === 'minutes' ? input.value : `${kind}:${input.value}`)) input.blur();
  }));
  const more = document.getElementById('btn-sleep-more');
  if (more) more.addEventListener('click', () => applySleepTimer(window.EclipseSleepTimer.extend(state.sleepTimer, 5)));
  updateSleepTimerUI();
}

// a Settings dropdown (trigger + menu of .m3-dropdown-option) that saves its value under `key`
function wireSettingDropdown(id, key, fallback, onPick) {
  const dd = document.getElementById(`${id}-dropdown`);
  const trigger = document.getElementById(`${id}-trigger`);
  const menu = document.getElementById(`${id}-menu`);
  const label = document.getElementById(`${id}-label`);
  if (!dd || !trigger || !menu) return;
  const show = (val) => {
    menu.querySelectorAll('.m3-dropdown-option').forEach((o) => {
      const sel = o.dataset.value === val;
      o.classList.toggle('selected', sel);
      if (sel && label) label.textContent = o.textContent;
    });
  };
  show(localStorage.getItem(key) || fallback);
  trigger.addEventListener('click', (e) => { e.stopPropagation(); dd.classList.toggle('open'); });
  menu.querySelectorAll('.m3-dropdown-option').forEach((o) => o.addEventListener('click', (e) => {
    e.stopPropagation();
    localStorage.setItem(key, o.dataset.value);
    show(o.dataset.value);
    dd.classList.remove('open');
    if (onPick) onPick(o.dataset.value);
  }));
  document.addEventListener('click', () => dd.classList.remove('open'));
}
