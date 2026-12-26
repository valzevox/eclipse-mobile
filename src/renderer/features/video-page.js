// What the user sees of Song | MV (features/video-mode.js): the switch in Now Playing and on the fullscreen page, the
// places the picture sits in, the video page (controls, other versions, up next) and the small window over the app.
(function (root) {
  'use strict';
  const V = root.EclipseVideo;
  const s = V.state;
  const T = (x) => (root.EclipseI18n && root.EclipseI18n.T ? root.EclipseI18n.T(x) : x);
  const Tf = (x, ...a) => (root.EclipseI18n && root.EclipseI18n.Tf ? root.EclipseI18n.Tf(x, ...a) : x.replace(/\{(\d)\}/g, (m, i) => a[i]));
  const core = () => root.EclipseCore;
  const $ = (id) => document.getElementById(id);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clock = (sec) => { const n = Math.max(0, Math.floor(sec || 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  const svg = (d, fill) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    full: svg('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    prev: svg('<path d="M19 20 9 12l10-8zM5 19V5"/>', true),
    next: svg('<path d="m5 4 10 8-10 8zM19 5v14"/>', true),
    play: svg('<path d="m8 5 11 7-11 7z"/>', true),
    pause: svg('<path d="M7 5h3v14H7zM14 5h3v14h-3z"/>', true),
    back: svg('<path d="M19 12H5M12 19l-7-7 7-7"/>'),
    mini: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="6" height="5" rx="1" fill="currentColor"/>'),
    close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    words: svg('<path d="M4 6h16M4 12h10M4 18h13"/>'),
  };
  const KINDS = { mv: 'Music video', visualizer: 'Visualizer video', lyric: 'Lyric video', upload: 'Other upload', live: 'Live', dance: 'Dance', cover: 'Cover', video: 'This recording' };
  let page = null;
  let hideTimer = 0;
  let drawn = '';

  const pillHtml = `<div class="mv-pill" role="group"><button type="button" data-mv="song" data-i18n>${esc('Song')}</button><button type="button" data-mv="video">MV</button></div>`;
  function addPill(host, before) {
    if (!host) return;
    host.insertAdjacentHTML('beforeend', pillHtml);
    const pill = host.lastElementChild;
    if (before) host.insertBefore(pill, before);
    pill.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mv]');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.mv === 'song') V.stop(); else if (!s.want) V.start(); else if (s.showing && !page.classList.contains('open')) openPage();
    });
  }

  function build() {
    addPill(document.querySelector('.drawer-tabs'), $('btn-close-right-panel'));
    addPill(document.querySelector('#tv-karaoke .tv-top'), $('btn-tvk-settings'));
    const art = $('right-panel-artwork-box');
    if (art) art.insertAdjacentHTML('beforebegin', '<div class="mv-place" id="mv-in-sheet"><div class="mv-sizes" id="mv-sizes"></div><button type="button" class="mv-size" id="btn-mv-size"></button></div>');
    const tv = $('tv-karaoke');
    if (tv) {
      const place = document.createElement('div');
      place.id = 'mv-in-tv';
      tv.insertBefore(place, tv.querySelector('.tv-top'));
      const words = document.createElement('button');
      words.type = 'button';
      words.id = 'btn-mv-words';
      words.className = 'tv-karaoke-close';
      words.innerHTML = ICON.words;
      tv.querySelector('.tv-top').insertBefore(words, $('btn-tvk-settings'));
      words.addEventListener('click', () => { V_words(!document.body.classList.contains('mv-no-words')); });
      // the size of the picture: beside the words button, the picture itself is under the words when held sideways
      words.insertAdjacentHTML('beforebegin', '<button type="button" class="mv-size" id="btn-mv-size-tv"></button><div class="mv-sizes" id="mv-sizes-tv"></div>');
      tv.addEventListener('click', (e) => {
        const box = $('mv-sizes-tv');
        const pick = box.contains(e.target) && e.target.closest('[data-do]');
        const open = !!box.innerHTML;
        box.innerHTML = e.target.closest('#btn-mv-size-tv') && !open ? sizeChips() : '';
        if (pick) act(pick.dataset.do);
      });
    }
    page = document.createElement('section');
    page.id = 'video-page';
    page.innerHTML = `
      <div class="vp-screen" id="vp-screen"><div class="vp-poster" id="vp-poster"></div><div class="vp-spin"></div>
        <div class="vp-controls">
          <div class="vp-row vp-top"><button type="button" id="vp-back">${ICON.back}</button><span class="vp-full-title"></span><button type="button" id="vp-down">${ICON.mini}</button><button type="button" id="vp-full">${ICON.full}</button></div>
          <div class="vp-row vp-mid"><button type="button" id="vp-prev">${ICON.prev}</button><button type="button" id="vp-play"></button><button type="button" id="vp-next">${ICON.next}</button></div>
          <div class="vp-row vp-seek"><span id="vp-now">0:00</span><input type="range" id="vp-range" min="0" max="1000" value="0"><span id="vp-end">0:00</span></div>
        </div>
        <div class="vp-peek" id="vp-peek"><i></i><b></b></div><div class="vp-jump" id="vp-jump"></div>
      </div>
      <div class="vp-body"><h2 id="vp-title"></h2><p id="vp-artist"></p><div class="vp-tools" id="vp-tools"></div><div id="vp-lists"></div></div>`;
    document.body.appendChild(page);
    addPill(page.querySelector('.vp-tools'));
    page.querySelector('.vp-tools').insertAdjacentHTML('beforeend', '<div class="vp-chips" id="vp-chips"></div>');
    const mini = document.createElement('div');
    mini.id = 'mv-mini';
    mini.innerHTML = `<button type="button" id="mv-mini-x">${ICON.close}</button>`;
    document.body.appendChild(mini);
    const pip = document.createElement('div');
    pip.id = 'mv-pip';
    document.body.appendChild(pip);
    wirePage();
    wireMini(mini);
    $('mv-in-sheet').addEventListener('click', (e) => {
      const pick = e.target.closest('[data-do]');
      const box = $('mv-sizes');
      if (e.target.closest('#btn-mv-size')) { box.innerHTML = box.innerHTML ? '' : sizeChips(); return; }
      const open = !!box.innerHTML;
      box.innerHTML = '';
      if (pick) act(pick.dataset.do); else if (!open) openPage(); // a tap beside the open list only closes it
    });
    for (const [id, name] of [['vp-back', 'Back to Now Playing'], ['vp-down', 'Small window'], ['vp-full', 'Fullscreen'], ['mv-mini-x', 'Close'], ['btn-mv-size', 'Video quality'], ['btn-mv-size-tv', 'Video quality']]) if ($(id)) root.EclipseI18n.attr($(id), 'aria-label', name);
    V_words(V.read('eclipse_video_words') === '0');
  }
  function V_words(off) {
    document.body.classList.toggle('mv-no-words', off);
    try { localStorage.setItem('eclipse_video_words', off ? '0' : '1'); } catch (e) {}
    const b = $('btn-mv-words');
    if (b) { b.setAttribute('aria-pressed', String(!off)); root.EclipseI18n.attr(b, 'aria-label', 'Lyrics over the video'); }
  }

  // the picture goes to the topmost page
  V.setHost((on) => {
    if (!page) return null;
    const body = document.body.classList;
    const isPage = page.classList.contains('open');
    const mini = on && !isPage && !body.contains('tvk-open') && !body.contains('np-open');
    body.toggle('mv-mini-on', mini);
    return pipNow ? $('mv-pip') : isPage ? $('vp-screen') : body.contains('tvk-open') ? $('mv-in-tv') : body.contains('np-open') ? $('mv-in-sheet') : $('mv-mini');
  });

  // ---------- outside the app (Android's picture-in-picture: the whole app gets small, so only the video is drawn) ----------
  let pipNow = false;
  let pipSent = null;
  V.pip = (small) => {
    pipNow = !!small;
    document.body.classList.toggle('mv-pip-on', pipNow);
    V.place();
  };
  function tellPip() {
    const n = root.EclipseNative;
    if (!n || !n.videoPip) return;
    const on = s.showing && V.pipOn() && !core().audio.paused;
    if (on === pipSent) return;
    pipSent = on;
    n.videoPip(on);
  }

  // ---------- the video page ----------
  function openPage() {
    if (!page || page.classList.contains('open')) return;
    page.classList.add('open');
    document.body.classList.add('vp-open');
    drawn = '';
    V.place();
    draw();
    V.look();
    showControls();
  }
  function closePage() {
    if (!page || !page.classList.contains('open')) return false;
    page.classList.remove('open', 'full', 'fill');
    page.style.transform = '';
    document.body.classList.remove('vp-open');
    V.place();
    return true;
  }
  // back to Now Playing, also when the page was opened from the small window
  function toNowPlaying() {
    closePage();
    const body = document.body.classList;
    if (!body.contains('np-open') && !body.contains('tvk-open') && root.EclipseMobileUI) root.EclipseMobileUI.openSheet();
  }
  // down to the small window, whatever was under the page
  function shrink() {
    closePage();
    if (document.body.classList.contains('tvk-open')) $('btn-close-tv-karaoke').click();
    if (document.body.classList.contains('np-open')) $('btn-close-right-panel').click();
  }
  function showControls(keep) {
    page.classList.add('controls');
    clearTimeout(hideTimer);
    if (!keep) hideTimer = setTimeout(() => { if (s.showing && !core().audio.paused) page.classList.remove('controls'); }, 3500);
  }

  function chip(id, label, on) { return `<button type="button" class="vp-chip${on ? ' on' : ''}" data-do="${id}">${esc(label)}</button>`; }
  function row(v, now) {
    return `<button type="button" class="vp-item${now ? ' now' : ''}" data-video="${esc(v.id)}"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg"><span><b>${esc(v.title)}</b><small>${esc(T(KINDS[v.kind] || 'Music video'))}${v.duration ? ` · ${clock(v.duration)}` : ''} · ${esc(v.channel)}</small></span></button>`;
  }

  function draw() {
    tellPip();
    const want = s.want;
    document.querySelectorAll('.mv-pill').forEach((p) => {
      p.hidden = !V.available() || !V.canHave(s.track);
      p.classList.toggle('wait', want && !s.showing && (s.asking || s.loading));
      p.querySelectorAll('button').forEach((b) => {
        const on = (b.dataset.mv === 'video') === want;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    });
    for (const id of ['btn-mv-size', 'btn-mv-size-tv']) if ($(id)) $(id).textContent = s.height ? `${s.height}p` : '';
    if (!s.showing && $('mv-sizes')) $('mv-sizes').innerHTML = '';
    if (!page || !page.classList.contains('open')) return;
    const t = s.track || {};
    page.classList.toggle('wait', want && !s.showing && (s.asking || s.loading));
    $('vp-poster').style.backgroundImage = `url("${String(s.id ? `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` : core().thumb(t) || '').replace(/"/g, '%22')}")`;
    $('vp-title').textContent = page.querySelector('.vp-full-title').textContent = t.title || '';
    $('vp-artist').textContent = t.artist || '';
    const q = core().state;
    const next = q.isShuffle ? [] : q.queue.slice(q.queueIndex + 1, q.queueIndex + 6);
    const sign = JSON.stringify([s.id, s.list.length, s.asking, s.asked, s.height, s.heights, s.shift, s.matched, want, next.map((x) => x.id), V.read(V.KEY.height), root.EclipseI18n && root.EclipseI18n.lang]);
    if (sign === drawn) return;
    drawn = sign;
    const chips = [];
    if (s.id) {
      const auto = !(Number(V.read(V.KEY.height)) > 0);
      chips.push(chip('quality', auto ? `${T('Auto')} · ${s.height}p` : `${s.height}p`));
      if (s.matched !== 'same') chips.push(chip('earlier', '−0.5s'), chip('zero', `${s.shift > 0 ? '+' : ''}${s.shift.toFixed(1)}s`, !!s.shift), chip('later', '+0.5s'));
      const v = s.list.find((x) => x.id === s.id);
      if (v && v.kind === 'mv' && !(t.exactSound) && s.matched !== 'same') chips.push(chip('own', T("Play the video's own sound")));
    }
    $('vp-chips').innerHTML = chips.join('');
    let html = '';
    if (s.list.length) html += `<h3>${esc(T('Versions'))}</h3><p class="vp-note">${esc(T('Wrong video? Choose another one. Live versions and covers play with their own sound.'))}</p>${s.list.map((v) => row(v, v.id === s.id)).join('')}`;
    else if (s.asking) html += `<p class="vp-note">${esc(T('Looking for videos…'))}</p>`;
    else if (s.asked) html += `<p class="vp-note">${esc(T('No video for this song'))}</p>`;
    if (next.length) html += `<h3>${esc(T('Up next'))}</h3>${next.map((x, i) => `<button type="button" class="vp-item song" data-next="${q.queueIndex + 1 + i}"><img loading="lazy" alt="" src="${esc(core().thumb(x))}"><span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span></button>`).join('')}`;
    $('vp-lists').innerHTML = html;
  }

  root.addEventListener('eclipse:i18n', () => draw());

  function drawTime() {
    if (!page || !page.classList.contains('open')) return;
    const a = core().audio;
    const len = a.duration > 0 && isFinite(a.duration) ? a.duration : (s.track && s.track.duration) || 0;
    if (!seeking) {
      $('vp-now').textContent = clock(a.currentTime);
      $('vp-range').value = len ? Math.round((a.currentTime / len) * 1000) : 0;
      $('vp-range').style.setProperty('--at', `${len ? (a.currentTime / len) * 100 : 0}%`);
    }
    $('vp-end').textContent = clock(len);
    const icon = a.paused ? 'play' : 'pause';
    const b = $('vp-play');
    if (b.dataset.icon !== icon) { b.dataset.icon = icon; b.innerHTML = ICON[icon]; root.EclipseI18n.attr(b, 'aria-label', icon === 'play' ? 'Play' : 'Pause'); }
    if (a.paused) showControls(true);
  }

  let seeking = false;
  // the preview picture while the finger is on the seek bar
  function peek(songAt, share) {
    const box = $('vp-peek');
    const b = s.storyboard;
    box.querySelector('b').textContent = clock(songAt);
    const pic = box.querySelector('i');
    if (b && s.id) {
      const at = Math.max(0, songAt + root.EclipseMvSync.offsetAt(s.map, songAt) + s.shift);
      const n = Math.min(b.count - 1, Math.floor((at * 1000) / b.ms));
      const per = b.cols * b.rows;
      pic.style.cssText = `display:block;width:${b.w}px;height:${b.h}px;background-image:url("${b.url.replace('$M', Math.floor(n / per)).replace(/"/g, '%22')}");background-position:-${(n % b.cols) * b.w}px -${Math.floor((n % per) / b.cols) * b.h}px`;
    } else pic.style.cssText = 'display:none';
    box.style.left = `${Math.min(80, Math.max(20, share * 100))}%`;
  }

  function wirePage() {
    const range = $('vp-range');
    const songAt = () => { const a = core().audio; return (range.value / 1000) * (a.duration > 0 && isFinite(a.duration) ? a.duration : (s.track && s.track.duration) || 0); };
    range.addEventListener('input', () => { seeking = true; page.classList.add('peeking'); showControls(true); peek(songAt(), range.value / 1000); $('vp-now').textContent = clock(songAt()); range.style.setProperty('--at', `${range.value / 10}%`); });
    range.addEventListener('change', () => { seeking = false; page.classList.remove('peeking'); core().seek(songAt()); showControls(); });
    $('vp-back').addEventListener('click', () => { if (page.classList.contains('full')) page.classList.remove('full'); else toNowPlaying(); });
    $('vp-down').addEventListener('click', shrink);
    $('vp-full').addEventListener('click', () => { page.classList.toggle('full'); showControls(); });
    $('vp-play').addEventListener('click', () => { core().togglePlay(); showControls(); });
    $('vp-prev').addEventListener('click', () => core().prev());
    $('vp-next').addEventListener('click', () => core().next());
    page.querySelector('.vp-body').addEventListener('click', (e) => {
      const v = e.target.closest('[data-video]');
      const n = e.target.closest('[data-next]');
      const c = e.target.closest('[data-do]');
      if (v) V.choose(v.dataset.video);
      else if (n) { const q = core().state.queue; const i = Number(n.dataset.next); if (q[i]) core().playTrack(q[i], q, i); }
      else if (c) act(c.dataset.do);
    });
    wireTouch($('vp-screen'));
  }
  function sizeChips() {
    const now = V.read(V.KEY.height) || 'auto';
    return ['auto', ...s.heights.filter((h) => h >= 240)].map((h) => chip(`h:${h}`, h === 'auto' ? T('Auto') : `${h}p`, String(h) === String(now))).join('');
  }
  function act(what) {
    if (what === 'quality') {
      $('vp-chips').innerHTML = sizeChips();
      drawn = '';
    } else if (what.startsWith('h:')) V.setHeight(what.slice(2));
    else if (what === 'earlier') V.nudge(-0.5);
    else if (what === 'later') V.nudge(0.5);
    else if (what === 'zero') V.nudge(0);
    else if (what === 'own') { const v = s.list.find((x) => x.id === s.id); if (v) V.playAsSong(v); }
  }

  // tap: controls; twice on a side: 10 s back or on; pinch: fill the screen; pull down: the small window
  function wireTouch(box) {
    const down = new Map();
    let start = null;
    let apart = 0;
    let lastTap = 0;
    let tapTimer = 0;
    const dist = () => { const [a, b] = [...down.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    // the turned page (.full while the phone is upright) has its own left and right
    const turned = () => page.classList.contains('full') && innerHeight > innerWidth;
    box.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input')) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 1) start = { x: e.clientX, y: e.clientY, at: Date.now(), moved: false };
      if (down.size === 2) { apart = dist(); if (start) start.moved = true; }
    });
    box.addEventListener('pointermove', (e) => {
      if (!down.has(e.pointerId)) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 2) {
        const d = dist();
        if (d > apart * 1.2) page.classList.add('fill'); else if (d < apart / 1.2) page.classList.remove('fill');
        return;
      }
      if (!start) return;
      const dy = e.clientY - start.y;
      if (Math.hypot(e.clientX - start.x, dy) > 12) start.moved = true;
      if (!page.classList.contains('full') && dy > 12) page.style.transform = `translateY(${dy}px)`;
    });
    const up = (e) => {
      if (!down.delete(e.pointerId) || down.size) return;
      const from = start;
      start = null;
      page.style.transform = '';
      if (!from) return;
      const dy = e.clientY - from.y;
      if (e.type === 'pointerup' && !page.classList.contains('full') && dy > 90 && dy > Math.abs(e.clientX - from.x)) { shrink(); return; }
      if (from.moved || e.type !== 'pointerup') return;
      const share = turned() ? e.clientY / innerHeight : e.clientX / innerWidth;
      if (Date.now() - lastTap < 300) {
        clearTimeout(tapTimer);
        const side = share < 0.4 ? -10 : share > 0.6 ? 10 : 0;
        if (side) { const a = core().audio; core().seek(a.currentTime + side); jump(side); lastTap = Date.now(); }
        return;
      }
      lastTap = Date.now();
      tapTimer = setTimeout(() => { if (page.classList.contains('controls')) page.classList.remove('controls'); else showControls(); }, 300);
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  }
  let jumpTimer = 0;
  function jump(sec) {
    const j = $('vp-jump');
    j.textContent = sec < 0 ? '−10 s' : '+10 s';
    j.className = `vp-jump show ${sec < 0 ? 'left' : 'right'}`;
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(() => { j.className = 'vp-jump'; }, 600);
  }

  // ---------- the small window ----------
  function wireMini(mini) {
    let from = null;
    let pos = { x: 0, y: 0 };
    $('mv-mini-x').addEventListener('click', (e) => { e.stopPropagation(); V.stop(); });
    mini.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      from = { x: e.clientX, y: e.clientY, moved: false, box: mini.getBoundingClientRect(), pos: { ...pos } };
      mini.setPointerCapture(e.pointerId);
    });
    mini.addEventListener('pointermove', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (Math.hypot(dx, dy) > 8) from.moved = true;
      if (!from.moved) return;
      const b = from.box;
      pos = { x: from.pos.x + Math.max(8 - b.left, Math.min(innerWidth - 8 - b.right, dx)), y: from.pos.y + Math.max(60 - b.top, Math.min(innerHeight - 90 - b.bottom, dy)) };
      mini.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    });
    mini.addEventListener('pointerup', () => { const f = from; from = null; if (f && !f.moved) openPage(); });
    mini.addEventListener('pointercancel', () => { from = null; });
    root.addEventListener('resize', () => { pos = { x: 0, y: 0 }; mini.style.transform = ''; });
  }

  // ---------- settings ----------
  function wireSettings() {
    const flip = (id, get, set) => {
      const b = $(id);
      if (!b) return;
      const show = () => { b.classList.toggle('active', get()); b.setAttribute('aria-pressed', String(get())); };
      b.addEventListener('click', () => { set(!get()); show(); });
      show();
    };
    flip('btn-video-on', V.isOn, V.setOn);
    flip('btn-video-wifi', V.wifiOnly, V.setWifiOnly);
    flip('btn-video-pip', V.pipOn, (on) => { try { localStorage.setItem(V.KEY.pip, on ? '1' : '0'); } catch (e) {} tellPip(); });
    const row = $('setting-video-pip');
    if (row) row.hidden = !(root.EclipseNative && root.EclipseNative.videoPip);
    if (typeof wireSettingDropdown === 'function') wireSettingDropdown('video-quality', V.KEY.height, 'auto', (v) => V.setHeight(v));
  }

  V.openPage = openPage;
  // Android's Back: true when there was something of the video to close
  V.back = () => { if (!page || !page.classList.contains('open')) return false; if (page.classList.contains('full')) { page.classList.remove('full'); return true; } return closePage(); };

  function init() {
    build();
    wireSettings();
    root.addEventListener('eclipse:video', draw);
    root.addEventListener('eclipse:queue', draw);
    const a = core().audio;
    ['timeupdate', 'play', 'pause', 'durationchange'].forEach((n) => a.addEventListener(n, drawTime));
    ['play', 'pause'].forEach((n) => a.addEventListener(n, tellPip));
    a.addEventListener('play', () => { if (page.classList.contains('open')) showControls(); });
    let was = '';
    new MutationObserver(() => {
      const c = document.body.classList;
      const now = `${c.contains('np-open')}${c.contains('tvk-open')}`;
      if (now !== was) { was = now; V.place(); V.lookAhead(); }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    draw();
  }
  if (root.EclipseCore) init(); else root.addEventListener('eclipse:ready', init, { once: true });
})(window);
