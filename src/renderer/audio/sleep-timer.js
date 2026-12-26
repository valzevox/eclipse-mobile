// Sleep timer rules: after some minutes, at a clock time, after N songs, at the end of the song or of the queue.
// No DOM and no player here: modules/settings-ui.js and app.js wire it up, test/sleep-timer.test.js runs this.
(function () {
  const MAX_MINUTES = 720;
  const MAX_SONGS = 99;
  const FADES = [0, 5, 15, 30];
  const DEFAULT_FADE = 5;

  const whole = (v, max) => {
    const n = /^\s*\d+\s*$/.test(String(v)) ? Number(v) : 0;
    return n >= 1 && n <= max ? n : 0;
  };

  // the next time the clock shows "HH:MM" (today, or tomorrow when that has passed); 0 when it isn't a time
  function clockTime(text, now) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return 0;
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  // '30' | 'songs:3' | 'at:23:30' | 'end' | 'queue' -> a timer; anything else (and 'off') -> null
  function create(value, now = Date.now()) {
    const v = String(value == null ? '' : value);
    if (v === 'end' || v === 'queue') return { mode: v, value: v };
    if (v.startsWith('songs:')) {
      const n = whole(v.slice(6), MAX_SONGS);
      return n ? { mode: 'songs', value: v, left: n } : null;
    }
    if (v.startsWith('at:')) {
      const endsAt = clockTime(v.slice(3), now);
      return endsAt ? { mode: 'time', value: v, endsAt } : null;
    }
    const minutes = whole(v, MAX_MINUTES);
    return minutes ? { mode: 'time', value: String(minutes), minutes, endsAt: now + minutes * 60000 } : null;
  }

  // "+5 min" on a running countdown
  const extend = (timer, minutes) => (timer && timer.mode === 'time'
    ? { mode: 'time', value: '', endsAt: timer.endsAt + minutes * 60000 } : timer);

  const due = (timer, now = Date.now()) => !!timer && timer.mode === 'time' && now >= timer.endsAt;

  // is the song playing now the last one before the music stops?
  function stopsAfterSong(timer, queueAtEnd) {
    if (!timer) return false;
    if (timer.mode === 'end') return true;
    if (timer.mode === 'songs') return timer.left <= 1;
    return timer.mode === 'queue' && !!queueAtEnd;
  }

  // a song played to its end and another one follows
  const afterSong = (timer) => (timer && timer.mode === 'songs' ? { ...timer, left: timer.left - 1 } : timer);

  // "4:05", "1:04:05"
  function countdown(timer, now = Date.now()) {
    const s = Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
    const two = (n) => String(n).padStart(2, '0');
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
  }

  const fadeSeconds = (saved) => (saved != null && saved !== '' && FADES.includes(Number(saved)) ? Number(saved) : DEFAULT_FADE);

  const api = { create, extend, due, stopsAfterSong, afterSong, countdown, fadeSeconds, clockTime, MAX_MINUTES, MAX_SONGS };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipseSleepTimer = api;
})();
