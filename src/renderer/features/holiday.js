// Christmas theme: a winter sky, string lights and falling snow behind the app. On by itself in the season
// (December 1 - January 6) until switched off in Settings -> Theme; the first time it says so, with "Turn off".
// Snow is the only thing that moves all the time, so it is the only thing that can cost battery: one canvas at
// one device pixel, 30 frames a second, fewer flakes on small phones, and none while nobody can see it, in
// Performance mode, with Reduce motion, or when the battery is almost empty. A phone that can't keep up gets fewer
// flakes, then none. The top part has no DOM: test/holiday.test.js runs it.
(function (root) {
  'use strict';
  const KEY = 'eclipse_holiday'; // 'on' | 'off'; nothing saved = on in the season
  const SEEN = 'eclipse_holiday_seen'; // the season the popup was shown for
  const FRAME_MS = 33;
  const POPUP_MS = 10000;

  // the year the season began in (January still belongs to last December), 0 outside it
  function season(date) {
    const m = date.getMonth();
    const d = date.getDate();
    if (m === 11) return date.getFullYear();
    return m === 0 && d <= 6 ? date.getFullYear() - 1 : 0;
  }

  const isOn = (saved, date) => (saved === 'on' || saved === 'off' ? saved === 'on' : season(date) > 0);
  // what the switch saves: in the season "on" is what happens anyway, so nothing is kept and it ends with the season
  const savedFor = (on, date) => (on ? (season(date) ? null : 'on') : 'off');
  const shouldAnnounce = (saved, seen, date) => !!season(date) && isOn(saved, date) && String(seen || '') !== String(season(date));

  function flakeCount(env) {
    const small = (env.cores && env.cores <= 4) || (env.memory && env.memory <= 3);
    return small ? 22 : 45;
  }

  // frames that came late (average over a few seconds) -> how many flakes to go on with
  function adapt(count, averageMs) {
    if (averageMs <= FRAME_MS * 1.8) return count;
    return count > 12 ? Math.floor(count / 2) : 0;
  }

  const snowing = (s) => !!s.on && !s.hidden && !s.covered && !s.perf && !s.reduced && !s.lowBattery;

  function makeFlake(w, h, rnd, anywhere) {
    const depth = rnd(); // 0 far and slow, 1 near and fast
    return { x: rnd() * w, y: anywhere ? rnd() * h : -8, r: 1 + depth * 2.4, v: 14 + depth * 30, sway: 6 + rnd() * 14, phase: rnd() * 6.28, a: 0.35 + depth * 0.5 };
  }

  function moveFlake(f, dt, w, h, rnd) {
    f.y += f.v * dt;
    f.phase += dt * 0.8;
    return f.y > h + 8 ? makeFlake(w, h, rnd, false) : f;
  }

  const core = { season, isOn, savedFor, shouldAnnounce, flakeCount, adapt, snowing, makeFlake, moveFlake, FRAME_MS, POPUP_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document === 'undefined') return;

  // ---------- in the app ----------
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const reducedQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let layer = null;
  let canvas = null;
  let flakes = [];
  let count = flakeCount({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });
  let timer = 0;
  let run = 0; // which start of the snow a pending frame belongs to
  let startedAt = 0;
  let last = 0;
  let slow = { frames: 0, ms: 0 };
  let lowBattery = false;
  const active = () => isOn(read(KEY), new Date());

  // string lights: a wire that hangs in bows, with a bulb every few steps
  function lightsSvg() {
    const colours = ['#ff5a5f', '#ffd166', '#5ee08a', '#6cb8ff', '#ff7ac6'];
    let wire = 'M0 3';
    let bulbs = '';
    for (let i = 0; i < 4; i++) {
      const x = i * 100;
      wire += ` Q${x + 50} 15 ${x + 100} 3`;
      [15, 38, 62, 85].forEach((dx, n) => {
        const t = dx / 100;
        const y = 2 * t * (1 - t) * 15 + (1 - 2 * t * (1 - t)) * 3;
        const c = colours[(i * 4 + n) % colours.length];
        bulbs += `<g class="holiday-bulb b${(i + n) % 3}" transform="translate(${x + dx} ${y.toFixed(1)}) scale(.8)"><circle cy="6" r="8" fill="${c}" opacity=".22"/><rect x="-1.6" y="-.5" width="3.2" height="3" rx="1" fill="#6b7280"/><ellipse cy="6" rx="2.8" ry="4" fill="${c}"/></g>`;
      });
    }
    return `<svg class="holiday-lights" viewBox="0 0 400 22" preserveAspectRatio="xMidYMin meet"><path d="${wire}" fill="none" stroke="#4b5563" stroke-width="1.2"/>${bulbs}</svg>`;
  }

  // snowy hills with fir trees along the bottom
  function hillsSvg() {
    const fir = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><path d="M0-62 15-36H8l14 22H11l15 22h-52l15-22h-11l14-22h-7z"/><rect x="-3" y="8" width="6" height="9"/></g>`;
    return `<svg class="holiday-hills" viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice"><path class="far" d="M0 92Q90 48 190 86T400 70V150H0z"/>${fir(48, 78, 0.62, 'var(--holiday-fir-far)')}${fir(82, 72, 0.8, 'var(--holiday-fir-far)')}${fir(318, 76, 0.72, 'var(--holiday-fir-far)')}${fir(350, 72, 0.95, 'var(--holiday-fir)')}${fir(22, 100, 1, 'var(--holiday-fir)')}<path class="near" d="M0 116Q110 84 220 116T400 104V150H0z"/></svg>`;
  }

  function build() {
    layer = document.createElement('div');
    layer.id = 'holiday-bg';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = `<div class="holiday-sky"></div>${hillsSvg()}<canvas class="holiday-snow"></canvas>${lightsSvg()}`;
    const after = document.getElementById('cover-bg');
    if (after) after.after(layer); else document.body.prepend(layer);
    canvas = layer.querySelector('canvas');
  }

  function stopSnow() {
    clearTimeout(timer);
    run++;
    timer = 0;
    last = 0;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }

  function frame() {
    const now = performance.now();
    const w = root.innerWidth;
    const h = root.innerHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // the app is busy while it starts, and one long stall says nothing about the snow
    if (last && now - startedAt > 8000 && now - last < 500) {
      slow.frames++;
      slow.ms += now - last;
      if (slow.frames >= 120) {
        count = adapt(count, slow.ms / slow.frames);
        slow = { frames: 0, ms: 0 };
        if (!count) { stopSnow(); return; }
      }
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    while (flakes.length < count) flakes.push(makeFlake(w, h, Math.random, true));
    flakes.length = count;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.fillStyle = document.body.classList.contains('theme-light') ? '#8fb0dc' : '#ffffff';
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i] = moveFlake(flakes[i], dt, w, h, Math.random);
      g.globalAlpha = f.a;
      g.beginPath();
      g.arc(f.x + Math.sin(f.phase) * f.sway, f.y, f.r, 0, 6.3);
      g.fill();
    }
    g.globalAlpha = 1;
    const mine = run;
    timer = setTimeout(() => requestAnimationFrame(function next() {
      if (mine !== run) return;
      if (performance.now() - last < FRAME_MS - 6) requestAnimationFrame(next); else frame();
    }), Math.max(0, FRAME_MS - 12 - (performance.now() - now)));
  }

  function sync() {
    const on = active();
    if (on && !layer) build();
    if (!on && layer) { stopSnow(); layer.remove(); layer = canvas = null; flakes = []; }
    document.body.classList.toggle('holiday-on', on);
    const btn = document.getElementById('btn-holiday-theme');
    if (btn) { btn.classList.toggle('active', on); btn.setAttribute('aria-pressed', String(on)); }
    const body = document.body.classList;
    const reduced = document.documentElement.classList.contains('force-reduced-motion') || !!(reducedQuery && reducedQuery.matches);
    if (layer) layer.classList.toggle('still', reduced || body.contains('perf'));
    const fall = count > 0 && snowing({ on, hidden: document.hidden, covered: body.contains('np-open'), perf: body.contains('perf'), reduced, lowBattery });
    if (fall && !timer) { slow = { frames: 0, ms: 0 }; startedAt = performance.now(); frame(); } else if (!fall && timer) stopSnow();
  }

  function set(on) {
    write(KEY, savedFor(on, new Date()));
    if (on) count = count || 12; // asked for again on a phone that had to stop: a light snowfall
    sync();
  }

  const covered = () => document.hidden || !!document.getElementById('splash') || !!document.querySelector('.modal-backdrop.visible, #eclipse-update-modal');

  // "Christmas theme is on" [Turn off]; gone after a few seconds
  function popup() {
    const box = document.getElementById('toast-container');
    if (!box || document.querySelector('.holiday-toast')) return;
    const t = document.createElement('div');
    t.className = 'eclipse-toast info holiday-toast';
    t.setAttribute('role', 'status');
    t.innerHTML = `<span class="toast-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/></svg></span>
      <span class="toast-text" data-i18n>The Christmas theme is on</span>
      <button type="button" class="holiday-toast-off" data-i18n>Turn off</button><span class="holiday-toast-time"></span>`;
    let gone = false;
    const close = () => { if (gone) return; gone = true; clearInterval(clock); t.classList.add('leaving'); setTimeout(() => t.remove(), 220); };
    t.style.setProperty('--holiday-popup', `${POPUP_MS}ms`);
    t.querySelector('button').addEventListener('click', (e) => {
      e.stopPropagation();
      set(false);
      close();
      const say = root.EclipseCore && root.EclipseCore.toast;
      if (typeof say === 'function') say(root.EclipseI18n ? root.EclipseI18n.Tm('You can turn it on again in Settings, Theme') : 'You can turn it on again in Settings, Theme');
    });
    t.addEventListener('click', close);
    box.appendChild(t);
    // the seconds only count while the popup can be seen
    let left = POPUP_MS;
    let at = performance.now();
    const clock = setInterval(() => {
      const now = performance.now();
      const wait = covered();
      t.classList.toggle('waiting', wait);
      if (!wait) left -= Math.min(500, now - at);
      at = now;
      if (left <= 0) close();
    }, 200);
  }

  // after an update "What's new" opens first, and the splash covers a start: wait until the popup can be seen
  function announce() {
    if (!shouldAnnounce(read(KEY), read(SEEN), new Date())) return;
    if (covered()) { setTimeout(announce, 1000); return; }
    write(SEEN, String(season(new Date())));
    popup();
  }

  const btn = document.getElementById('btn-holiday-theme');
  if (btn) btn.addEventListener('click', () => set(!active()));
  const watch = new MutationObserver(sync);
  watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener('change', sync);
  if (typeof navigator.getBattery === 'function') {
    navigator.getBattery().then((b) => {
      const look = () => { lowBattery = !b.charging && b.level <= 0.15; sync(); };
      look();
      b.addEventListener('levelchange', look);
      b.addEventListener('chargingchange', look);
    }).catch(() => {});
  }
  sync();
  setTimeout(announce, 3500);
  root.EclipseHoliday = { set, active, flakes: () => (timer ? flakes.length : 0) };
})(typeof window !== 'undefined' ? window : globalThis);
