// Tet (Lunar New Year) theme: a warm red sky, lanterns, apricot and peach branches and falling blossoms behind the
// app. On by itself in the season (40 days before Tet until the 15th day of the new year) until switched off in
// Settings -> Theme; it says so when the app starts, with "Turn off".
// The blossoms are the only thing that moves all the time, so they are the only thing that can cost battery: one
// canvas at one device pixel, 30 frames a second, fewer on small phones, and none while nobody can see them, in
// Performance mode, with Reduce motion, or when the battery is almost empty. A phone that can't keep up gets fewer,
// then none. The top part has no DOM: test/holiday.test.js runs it.
(function (root) {
  'use strict';
  const KEY = 'eclipse_tet'; // 'on' | 'off'; nothing saved = on in the season
  let announced = false; // the popup shows once per app start, every start while the theme is on
  const FRAME_MS = 33;
  const POPUP_MS = 10000;
  const DAYS_BEFORE = 40;
  const DAYS_AFTER = 14; // the 15th day of the first month
  // First day of the year in Vietnam, [month, day]. A table, because the phone's own Chinese calendar is a day off
  // in some years (2027) and Vietnam and China do not always begin on the same day (2030).
  const TET = { 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 2], 2031: [1, 23], 2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8], 2036: [1, 28], 2037: [2, 15], 2038: [2, 4], 2039: [1, 24], 2040: [2, 12] };

  // the lunar year the season belongs to (December already belongs to the coming one), 0 outside it
  function season(date) {
    const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    for (const year of [date.getFullYear(), date.getFullYear() + 1]) {
      const tet = TET[year];
      if (!tet) continue;
      const days = (today - Date.UTC(year, tet[0] - 1, tet[1])) / 864e5;
      if (days >= -DAYS_BEFORE && days <= DAYS_AFTER) return year;
    }
    return 0;
  }

  const isOn = (saved, date) => (saved === 'on' || saved === 'off' ? saved === 'on' : season(date) > 0);
  // what the switch saves: in the season "on" is what happens anyway, so nothing is kept and it ends with the season
  const savedFor = (on, date) => (on ? (season(date) ? null : 'on') : 'off');
  const shouldAnnounce = (saved, shown, date) => !!season(date) && isOn(saved, date) && !shown;

  function petalCount(env) {
    const small = (env.cores && env.cores <= 4) || (env.memory && env.memory <= 3);
    return small ? 22 : 45;
  }

  // frames that came late (average over a few seconds) -> how many blossoms to go on with
  function adapt(count, averageMs) {
    if (averageMs <= FRAME_MS * 1.8) return count;
    return count > 12 ? Math.floor(count / 2) : 0;
  }

  const falling = (s) => !!s.on && !s.hidden && !s.covered && !s.perf && !s.reduced && !s.lowBattery;

  function makePetal(w, h, rnd, anywhere) {
    const depth = rnd(); // 0 far and slow, 1 near and fast
    // kind: 0 apricot petal, 1 peach petal, 2 whole apricot blossom, 3 whole peach blossom
    const kind = (rnd() < 0.5 ? 0 : 1) + (rnd() < 0.22 ? 2 : 0);
    return { x: rnd() * w, y: anywhere ? rnd() * h : -14, size: (kind > 1 ? 11 : 7) + depth * 5, v: 14 + depth * 24, sway: 10 + rnd() * 18, phase: rnd() * 6.28, turn: rnd() * 6.28, spin: rnd() * 1.6 - 0.8, a: 0.4 + depth * 0.45, kind };
  }

  function movePetal(p, dt, w, h, rnd) {
    p.y += p.v * dt;
    p.phase += dt * 0.9;
    p.turn += p.spin * dt;
    return p.y > h + 14 ? makePetal(w, h, rnd, false) : p;
  }

  const core = { season, isOn, savedFor, shouldAnnounce, petalCount, adapt, falling, makePetal, movePetal, TET, FRAME_MS, POPUP_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document === 'undefined') return;

  // ---------- in the app ----------
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const reducedQuery = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let layer = null;
  let canvas = null;
  let petals = [];
  let sprites = null;
  let count = petalCount({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });
  let timer = 0;
  let run = 0; // which start of the blossoms a pending frame belongs to
  let startedAt = 0;
  let last = 0;
  let slow = { frames: 0, ms: 0 };
  let lowBattery = false;
  const active = () => isOn(read(KEY), new Date());

  // five petals around (0, 0), about 10 units wide
  function blossom(x, y, scale, petal, heart) {
    const leaves = [0, 72, 144, 216, 288].map((r) => `<ellipse cy="-3.1" rx="2.3" ry="2.9" transform="rotate(${r})"/>`).join('');
    return `<g transform="translate(${x} ${y}) rotate(${(x * 7) % 72}) scale(${scale})" fill="${petal}">${leaves}<circle r="1.5" fill="${heart}"/></g>`;
  }

  // lanterns on a cord that hangs in bows
  function lanternsSvg() {
    let cord = 'M0 3';
    let lamps = '';
    for (let i = 0; i < 8; i++) {
      const x = i * 100;
      cord += ` Q${x + 50} 13 ${x + 100} 3`;
      [22, 50, 78].forEach((dx, n) => {
        const t = dx / 100;
        const y = 2 * t * (1 - t) * 13 + (1 - 2 * t * (1 - t)) * 3;
        const c = (i * 3 + n) % 2 ? '#f0b429' : '#e5382c';
        const rib = (i * 3 + n) % 2 ? '#b7791f' : '#a3201a';
        lamps += `<g transform="translate(${x + dx} ${y.toFixed(1)}) scale(.86)"><g class="holiday-lantern b${(i + n) % 3}"><circle cy="7" r="10" fill="${c}" opacity=".2"/><rect x="-2" y="1" width="4" height="1.6" rx=".6" fill="#f6c945"/><ellipse cy="7" rx="5.4" ry="4.6" fill="${c}"/><path d="M0 2.4v9.2M-2.6 3q-2 4 0 8M2.6 3q2 4 0 8" fill="none" stroke="${rib}" stroke-width=".6"/><rect x="-2" y="11.4" width="4" height="1.4" rx=".6" fill="#f6c945"/><path d="M-1 12.8v4M0 12.8v5M1 12.8v4" stroke="#f6c945" stroke-width=".6"/></g></g>`;
      });
    }
    return `<svg class="holiday-lights" viewBox="0 0 800 26" preserveAspectRatio="xMidYMin meet"><path d="${cord}" fill="none" stroke="#8a5a2b" stroke-width="1"/>${lamps}</svg>`;
  }

  // a branch that grows in from the right edge; the left one is the same, mirrored in CSS
  function branchSvg(side, petal, heart) {
    const flowers = [[136, 30, 1.7], [112, 46, 1.35], [94, 40, 1.8], [72, 62, 1.5], [50, 58, 1.2], [28, 76, 1.6], [104, 74, 1.5], [88, 98, 1.25], [76, 118, 1.6], [128, 62, 1.1]];
    const buds = [[60, 47], [14, 82], [66, 130], [120, 32], [40, 80], [98, 88]];
    return `<svg class="holiday-branch ${side}" viewBox="0 0 150 150"><g fill="none" stroke="var(--holiday-wood)" stroke-linecap="round"><path d="M154 22Q120 36 96 44T14 82" stroke-width="3.4"/><path d="M126 34Q108 62 98 84T66 130" stroke-width="2.4"/><path d="M82 50Q70 44 60 47M50 62Q44 70 40 80" stroke-width="1.6"/></g>${flowers.map((f) => blossom(f[0], f[1], f[2], petal, heart)).join('')}<g fill="${petal}">${buds.map((b) => `<circle cx="${b[0]}" cy="${b[1]}" r="2.6"/>`).join('')}</g></svg>`;
  }

  // hills with kumquat trees in pots and a pair of square rice cakes along the bottom
  function hillsSvg() {
    const fruit = [[-4, -56], [9, -50], [-17, -45], [-5, -40], [19, -36], [6, -33], [-24, -29], [-11, -25], [24, -21], [11, -18], [-19, -13], [-2, -12]];
    const tree = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><g fill="var(--holiday-leaf)"><circle cy="-46" r="18"/><circle cx="-15" cy="-34" r="16"/><circle cx="15" cy="-34" r="16"/><circle cx="-17" cy="-18" r="16"/><circle cx="17" cy="-18" r="16"/><circle cy="-20" r="18"/></g><g fill="var(--holiday-fruit)">${fruit.map((f) => `<circle cx="${f[0]}" cy="${f[1]}" r="3.4"/>`).join('')}</g><rect x="-1.8" y="-4" width="3.6" height="12" fill="var(--holiday-wood)"/><path d="M-13 7h26l-4 17H-9z" fill="var(--holiday-pot)"/></g>`;
    const cake = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-13" y="-22" width="26" height="22" rx="2.5" fill="var(--holiday-leaf)"/><path d="M-4.5-22v22M4.5-22v22M-13-14.6h26M-13-7.4h26" stroke="var(--holiday-tie)" stroke-width="1.6"/></g>`;
    return `<svg class="holiday-hills" viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice"><path class="far" d="M0 92Q90 48 190 86T400 70V150H0z"/><path class="near" d="M0 116Q110 84 220 116T400 104V150H0z"/>${tree(52, 88, 1.05)}${tree(346, 88, 1.25)}${cake(104, 112, 1)}${cake(128, 116, 0.86)}</svg>`;
  }

  function build() {
    layer = document.createElement('div');
    layer.id = 'holiday-bg';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = `<div class="holiday-sky"></div>${hillsSvg()}${branchSvg('left', '#ff9db5', '#c2185b')}${branchSvg('right', '#ffcf33', '#c65d00')}<canvas class="holiday-petals"></canvas>${lanternsSvg()}`;
    const after = document.getElementById('cover-bg');
    if (after) after.after(layer); else document.body.prepend(layer);
    canvas = layer.querySelector('canvas');
  }

  // each kind is drawn once; a frame only places the four small pictures
  function drawSprites() {
    return [['#ffd54a', ''], ['#ffa3ba', ''], ['#ffd54a', '#c65d00'], ['#ffa3ba', '#c2185b']].map(([petal, heart]) => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d');
      g.translate(16, 16);
      g.fillStyle = petal;
      for (let i = 0; i < (heart ? 5 : 1); i++) {
        g.beginPath();
        if (heart) g.ellipse(0, -8.5, 6, 7.5, 0, 0, 6.3); else g.ellipse(0, 0, 9, 14, 0, 0, 6.3);
        g.fill();
        g.rotate(Math.PI * 0.4);
      }
      if (heart) { g.fillStyle = heart; g.beginPath(); g.arc(0, 0, 3.6, 0, 6.3); g.fill(); }
      return c;
    });
  }

  function stopPetals() {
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
    // the app is busy while it starts, and one long stall says nothing about the blossoms
    if (last && now - startedAt > 8000 && now - last < 500) {
      slow.frames++;
      slow.ms += now - last;
      if (slow.frames >= 120) {
        count = adapt(count, slow.ms / slow.frames);
        slow = { frames: 0, ms: 0 };
        if (!count) { stopPetals(); return; }
      }
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (!sprites) sprites = drawSprites();
    while (petals.length < count) petals.push(makePetal(w, h, Math.random, true));
    petals.length = count;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i] = movePetal(petals[i], dt, w, h, Math.random);
      g.globalAlpha = p.a;
      g.translate(p.x + Math.sin(p.phase) * p.sway, p.y);
      g.rotate(p.turn);
      g.scale(p.kind > 1 ? 1 : 0.45 + 0.55 * Math.abs(Math.cos(p.phase)), 1); // a petal tumbles, a blossom turns
      g.drawImage(sprites[p.kind], -p.size / 2, -p.size / 2, p.size, p.size);
      g.setTransform(1, 0, 0, 1, 0, 0);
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
    if (!on && layer) { stopPetals(); layer.remove(); layer = canvas = null; petals = []; }
    document.body.classList.toggle('holiday-on', on);
    const btn = document.getElementById('btn-holiday-theme');
    if (btn) { btn.classList.toggle('active', on); btn.setAttribute('aria-pressed', String(on)); }
    const body = document.body.classList;
    const reduced = document.documentElement.classList.contains('force-reduced-motion') || !!(reducedQuery && reducedQuery.matches);
    if (layer) layer.classList.toggle('still', reduced || body.contains('perf'));
    const fall = count > 0 && falling({ on, hidden: document.hidden, covered: body.contains('np-open'), perf: body.contains('perf'), reduced, lowBattery });
    if (fall && !timer) { slow = { frames: 0, ms: 0 }; startedAt = performance.now(); frame(); } else if (!fall && timer) stopPetals();
  }

  function set(on) {
    write(KEY, savedFor(on, new Date()));
    if (on) count = count || 12; // asked for again on a phone that had to stop: a few blossoms
    sync();
  }

  const covered = () => document.hidden || !!document.getElementById('splash') || !!document.querySelector('.modal-backdrop.visible, #eclipse-update-modal, #eclipse-perm-intro, #eclipse-move-offer');

  // "Lunar New Year theme is on" [Turn off]; gone after a few seconds
  function popup() {
    const box = document.getElementById('toast-container');
    if (!box || document.querySelector('.holiday-toast')) return;
    const t = document.createElement('div');
    t.className = 'eclipse-toast info holiday-toast';
    t.setAttribute('role', 'status');
    t.innerHTML = `<span class="toast-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M12 10C8.5 6.5 9.5 3 12 3s3.5 3.5 0 7M13.9 11.400c1.200-4.800 4.9-5 5.700-2.600s-1.800 4.400-5.700 2.600M13.200 13.600c4.9.4 5.300 4 3.200 5.5s-4.800-.7-3.200-5.5M10.800 13.600c1.600 4.800-1.100 7-3.200 5.5s-1.700-5.100 3.200-5.5M10.100 11.400c-3.9 1.800-6.5-.2-5.700-2.600s4.5-2.200 5.700 2.600"/></svg></span>
      <span class="toast-text" data-i18n>The Lunar New Year theme is on</span>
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
    if (!shouldAnnounce(read(KEY), announced, new Date())) return;
    if (covered()) { setTimeout(announce, 1000); return; }
    announced = true;
    popup();
  }

  write('eclipse_holiday', null); // the winter theme that was here before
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
  root.EclipseHoliday = { set, active, petals: () => (timer ? petals.length : 0) };
})(typeof window !== 'undefined' ? window : globalThis);
