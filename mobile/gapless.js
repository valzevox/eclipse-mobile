// Gapless playback preloader for Eclipse Mobile using a secondary <audio> element.
const { shouldPreloadNext, canHandover } = require('./gapless-core');

const KEY_ENABLED = 'eclipse_gapless';

module.exports = function gapless() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const isIos = window.Capacitor?.getPlatform?.() === 'ios';
  const isEnabled = () => (isIos ? localStorage.getItem(KEY_ENABLED) === '1' : localStorage.getItem(KEY_ENABLED) !== '0');

  let standby = null;
  let preloadedId = '';
  let preloadingId = '';

  function ensureStandby() {
    if (!standby) {
      standby = document.createElement('audio');
      standby.preload = 'auto';
      standby.style.display = 'none';
    }
    return standby;
  }

  async function preloadNext(nextTrack) {
    const c = window.EclipseCore;
    if (!nextTrack || !nextTrack.id || !c || !c.state || !c.state.serverPort) return;
    preloadingId = nextTrack.id;
    try {
      const res = await fetch(`http://127.0.0.1:${c.state.serverPort}/api/stream-info?id=${encodeURIComponent(nextTrack.id)}`);
      if (!res.ok) return;
      const data = await res.json();
      const url = data && (data.url || data.streamUrl);
      if (!url || preloadingId !== nextTrack.id) return;
      const el = ensureStandby();
      el.src = url;
      el.load();
      preloadedId = nextTrack.id;
    } catch {}
  }

  function onTimeUpdate() {
    if (!isEnabled()) return;
    const c = window.EclipseCore;
    const a = c && c.audio;
    const q = c && c.state && Array.isArray(c.state.queue) ? c.state.queue : [];
    const idx = c && c.state ? Number(c.state.queueIndex) : -1;
    const nextTrack = idx >= 0 && idx + 1 < q.length ? q[idx + 1] : null;
    if (!a || !nextTrack || !nextTrack.id) return;
    if (nextTrack.id === preloadingId) return;
    if (shouldPreloadNext({
      currentTime: a.currentTime,
      duration: a.duration,
      enabled: true,
      preloadedId,
      nextTrackId: nextTrack.id,
    })) {
      preloadNext(nextTrack);
    }
  }

  window.EclipseGapless = {
    isReadyFor: (nextTrackId) => canHandover({
      preloadedId,
      nextTrackId,
      readyState: standby ? standby.readyState : 0,
    }),
    getStandbyUrl: () => (standby ? standby.src : ''),
  };

  const attachAudio = () => {
    const a = window.EclipseCore && window.EclipseCore.audio;
    if (a && !a.__gaplessAttached) {
      a.__gaplessAttached = true;
      a.addEventListener('timeupdate', onTimeUpdate);
    }
  };
  window.addEventListener('eclipse:track', () => {
    preloadedId = '';
    preloadingId = '';
    attachAudio();
  });
  attachAudio();
};
