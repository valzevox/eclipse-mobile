// A-B loop, bookmarks and "play this song N times": the Loop tab of the Audio panel, the marks on the progress
// bar and the pill in the player. The rules live in mobile/ab-loop*.js and mobile/repeat-n*.js.

const loopTime = (sec) => {
  const s = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};

function loopActive() {
  return !!(window.EclipseABLoop && window.EclipseABLoop.active());
}

// this song plays again when it ends; asking changes nothing (the count wins over the repeat button)
function songRepeats() {
  const left = window.EclipseRepeatN ? window.EclipseRepeatN.remaining() : 0;
  return left > 0 ? left > 1 : state.isRepeat;
}

// the same at the moment the song ends: one play fewer is left
function takeSongRepeat() {
  const N = window.EclipseRepeatN;
  return N && N.remaining() > 0 ? N.shouldRepeatOnEnd() : state.isRepeat;
}

// times: 0 is off
function setSongRepeats(times) {
  if (!window.EclipseRepeatN) return false;
  const n = Math.floor(Number(times) || 0);
  if (n < 0 || n === 1 || n > 99) return false;
  if (n && !state.currentTrack) { eclipseShowToast(Tm('Play a song first'), 'info'); return false; }
  if (n && state.isRepeat) setRepeatMode('off'); // "forever" and "N times" can't both be right
  window.EclipseRepeatN.set(n);
  if (n) eclipseShowToast(Tm('This song plays {0} times', n), 'success');
  return true;
}

function updateLoopUI() {
  const L = window.EclipseABLoop;
  const N = window.EclipseRepeatN;
  if (!L || !N) return;
  const { a, b, enabled } = L.state();
  const left = N.remaining();
  const dur = el.nativeAudio ? el.nativeAudio.duration : NaN;

  // progress bar
  const track = el.scrubberTrack;
  if (track) {
    let band = document.getElementById('loop-band');
    if (!band) {
      band = document.createElement('div');
      band.id = 'loop-band';
      band.className = 'loop-band';
      band.innerHTML = '<i>A</i><i>B</i>';
      track.appendChild(band);
    }
    const shown = a !== null && dur > 0;
    band.hidden = !shown;
    if (shown) {
      band.style.left = `${Math.min(100, (a / dur) * 100)}%`;
      band.style.width = `${b !== null ? Math.max(0, ((b - a) / dur) * 100) : 0}%`;
      band.classList.toggle('open', b === null);
      band.classList.toggle('off', b !== null && !enabled);
    }
  }

  // the pill over the controls
  const pill = document.getElementById('loop-pill');
  if (pill) {
    const parts = [];
    if (enabled) parts.push(`A–B ${loopTime(a)} – ${loopTime(b)}`);
    if (left > 0) parts.push(`×${left}`);
    pill.hidden = !parts.length;
    pill.querySelector('span').textContent = parts.join('  ·  ');
  }

  // the Loop tab
  const panel = document.querySelector('.audio-panel[data-audio-panel="loop"]');
  if (!panel) return;
  const set = (id, text) => { const n = document.getElementById(id); if (n) n.textContent = text; };
  set('loop-a-time', a === null ? '–' : loopTime(a));
  set('loop-b-time', b === null ? '–' : loopTime(b));
  panel.querySelectorAll('[data-loop-nudge]').forEach((btn) => { btn.disabled = (btn.dataset.loopNudge[0] === 'a' ? a : b) === null; });
  const toggle = document.getElementById('toggle-ab-loop');
  if (toggle) {
    toggle.classList.toggle('active', enabled);
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.disabled = a === null || b === null;
  }
  const clearBtn = document.getElementById('btn-loop-clear');
  if (clearBtn) clearBtn.hidden = a === null && b === null;
  const total = N.total();
  set('repeat-n-status', left ? Tf('Plays left: {0}', left) : T('Off'));
  panel.querySelectorAll('[data-repeat-n]').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.repeatN) === total));

  const list = document.getElementById('bookmark-list');
  if (!list) return;
  const marks = state.currentTrack ? L.getBookmarks(getTrackCanonicalId(state.currentTrack)) : [];
  list.innerHTML = '';
  for (const m of marks) {
    const row = document.createElement('div');
    row.className = 'bookmark-row';
    row.innerHTML = `<button class="btn-outline-pill bookmark-go" type="button"><b></b><span></span></button>
      <button class="btn-icon-pill bookmark-del" type="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`;
    row.querySelector('b').textContent = loopTime(m.time);
    row.querySelector('span').textContent = m.label || '';
    row.querySelector('.bookmark-go').addEventListener('click', () => {
      if (loopActive() && (m.time < a || m.time >= b)) L.setEnabled(false); // or it would jump straight back to A
      el.nativeAudio.currentTime = m.time;
    });
    const del = row.querySelector('.bookmark-del');
    del.setAttribute('aria-label', T('Remove bookmark'));
    del.addEventListener('click', () => L.removeBookmark(getTrackCanonicalId(state.currentTrack), m.time));
    list.appendChild(row);
  }
}

function wireLoopPanel() {
  const L = window.EclipseABLoop;
  const panel = document.querySelector('.audio-panel[data-audio-panel="loop"]');
  if (!L || !panel) return;
  const now = () => {
    if (state.currentTrack && el.nativeAudio && el.nativeAudio.duration > 0) return el.nativeAudio.currentTime;
    eclipseShowToast(Tm('Play a song first'), 'info');
    return null;
  };
  panel.querySelectorAll('[data-loop-set]').forEach((btn) => btn.addEventListener('click', () => {
    const t = now();
    if (t === null) return;
    if (audioEngine && audioEngine.isLiveStream(el.nativeAudio)) { eclipseShowToast(Tm("Live streams can't be looped"), 'info'); return; }
    if (btn.dataset.loopSet === 'a') L.setA(t);
    else if (L.state().a === null) { L.setA(0); L.setB(t); } // B alone: from the start of the song
    else L.setB(t);
  }));
  panel.querySelectorAll('[data-loop-nudge]').forEach((btn) => btn.addEventListener('click', () => {
    const point = btn.dataset.loopNudge[0];
    const t = L.state()[point] + Number(btn.dataset.loopNudge.slice(1));
    const other = L.state()[point === 'a' ? 'b' : 'a'];
    if (other !== null && (point === 'a' ? other - t : t - other) < 0.5) return; // never past the other end
    if (point === 'a') L.setA(t); else L.setB(t);
  }));
  const toggle = document.getElementById('toggle-ab-loop');
  if (toggle) toggle.addEventListener('click', () => L.setEnabled(!L.state().enabled));
  const clearBtn = document.getElementById('btn-loop-clear');
  if (clearBtn) clearBtn.addEventListener('click', () => L.clear());
  panel.querySelectorAll('[data-repeat-n]').forEach((btn) => btn.addEventListener('click', () => setSongRepeats(btn.dataset.repeatN)));
  const times = document.getElementById('repeat-n-form');
  if (times) times.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = times.querySelector('input');
    if (setSongRepeats(input.value)) input.blur();
  });
  const marks = document.getElementById('bookmark-form');
  if (marks) marks.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = now();
    if (t === null) return;
    const input = marks.querySelector('input');
    const id = getTrackCanonicalId(state.currentTrack);
    const before = L.getBookmarks(id).length;
    if (L.addBookmark(id, Math.round(t * 10) / 10, input.value.trim().slice(0, 40)).length === before) {
      eclipseShowToast(Tm('There is already a bookmark here'), 'info');
      return;
    }
    input.value = '';
    input.blur();
  });
  const pill = document.getElementById('loop-pill');
  if (pill) pill.addEventListener('click', () => openAudioTab('loop'));
  window.addEventListener('eclipse:loop', updateLoopUI);
  window.addEventListener('eclipse:i18n', updateLoopUI);
  el.nativeAudio.addEventListener('durationchange', updateLoopUI);
  updateLoopUI();
}
