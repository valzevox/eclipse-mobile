// Repeat a part of the song (A-B loop) or the whole song: the Repeat tab of the Audio panel, the marks on the
// progress bar and the pill in the player. Bookmarks saved before are still listed, new ones are no longer made. The rules live in mobile/ab-loop*.js and mobile/repeat-n*.js.

const loopTime = (sec) => {
  const s = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};

const loopSeconds = (sec) => `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;

// the one button: where the part starts, then where it ends, then stop
function loopStep({ a, b }) {
  if (a === null) return 'start';
  return b === null ? 'end' : 'stop';
}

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

// times: 0 is off, 'forever' is the player's own repeat-one
function setSongRepeats(times) {
  if (!window.EclipseRepeatN) return false;
  if (times === 'forever') { setRepeatMode('one'); return true; }
  const n = Math.floor(Number(times) || 0);
  if (n < 0 || n === 1 || n > 99) return false;
  if (n && !state.currentTrack) { eclipseShowToast(Tm('Play a song first'), 'info'); return false; }
  if (state.isRepeat) setRepeatMode('off'); // "forever" and "N times" can't both be right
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
    if (enabled) parts.push(`${loopSeconds(a)} → ${loopSeconds(b)}`);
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
  const step = loopStep({ a, b });
  const main = document.getElementById('btn-loop-main');
  if (main) main.textContent = T({ start: 'Start the part here', end: 'End the part here', stop: 'Stop repeating' }[step]);
  const cancel = document.getElementById('btn-loop-cancel');
  if (cancel) cancel.hidden = step !== 'end';
  const range = document.getElementById('btn-loop-range');
  const fine = document.getElementById('loop-fine');
  if (range && fine) {
    range.hidden = step === 'start';
    range.disabled = step !== 'stop';
    if (step !== 'stop') fine.hidden = true;
    range.setAttribute('aria-expanded', String(!fine.hidden));
    range.textContent = a === null ? '' : `${loopSeconds(a)} → ${b === null ? '…' : loopSeconds(b)}`;
  }
  const chosen = state.isRepeat ? 'forever' : String(N.total());
  panel.querySelectorAll('[data-repeat-n]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.repeatN === chosen);
    btn.setAttribute('aria-pressed', String(btn.dataset.repeatN === chosen));
  });

  const list = document.getElementById('bookmark-list');
  if (!list) return;
  const marks = state.currentTrack ? L.getBookmarks(getTrackCanonicalId(state.currentTrack)) : [];
  const section = document.getElementById('bookmark-section');
  if (section) section.hidden = !marks.length;
  list.innerHTML = '';
  for (const m of marks) {
    const row = document.createElement('div');
    row.className = 'bookmark-row';
    row.innerHTML = `<button class="btn-outline-pill bookmark-go" type="button"><b></b><span></span></button>
      <button class="btn-icon-pill bookmark-del" type="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`;
    row.querySelector('b').textContent = loopTime(m.time);
    row.querySelector('span').textContent = m.label || '';
    row.querySelector('.bookmark-go').addEventListener('click', () => {
      if (loopActive() && (m.time < a || m.time >= b)) L.clear(); // or it would jump straight back to the start of the part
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
  const main = document.getElementById('btn-loop-main');
  if (main) main.addEventListener('click', () => {
    const step = loopStep(L.state());
    if (step === 'stop') { L.clear(); return; }
    const t = now();
    if (t === null) return;
    if (audioEngine && audioEngine.isLiveStream(el.nativeAudio)) { eclipseShowToast(Tm("Live streams can't be looped"), 'info'); return; }
    if (step === 'start') { L.setA(t); return; }
    if (t - L.state().a < 1) { eclipseShowToast(Tm('Let the part play first, then press again where it ends'), 'info'); return; }
    L.setB(t);
  });
  const cancel = document.getElementById('btn-loop-cancel');
  if (cancel) cancel.addEventListener('click', () => L.clear());
  const range = document.getElementById('btn-loop-range');
  if (range) range.addEventListener('click', () => {
    const fine = document.getElementById('loop-fine');
    fine.hidden = !fine.hidden;
    range.setAttribute('aria-expanded', String(!fine.hidden));
  });
  panel.querySelectorAll('[data-loop-nudge]').forEach((btn) => btn.addEventListener('click', () => {
    const point = btn.dataset.loopNudge[0];
    const t = L.state()[point] + Number(btn.dataset.loopNudge.slice(1));
    const other = L.state()[point === 'a' ? 'b' : 'a'];
    if (other !== null && (point === 'a' ? other - t : t - other) < 0.5) return; // never past the other end
    if (point === 'a') L.setA(t); else L.setB(t);
  }));
  panel.querySelectorAll('[data-repeat-n]').forEach((btn) => btn.addEventListener('click', () => setSongRepeats(btn.dataset.repeatN)));
  const pill = document.getElementById('loop-pill');
  if (pill) pill.addEventListener('click', () => openAudioTab('loop'));
  window.addEventListener('eclipse:loop', updateLoopUI);
  window.addEventListener('eclipse:i18n', updateLoopUI);
  el.nativeAudio.addEventListener('durationchange', updateLoopUI);
  updateLoopUI();
}
