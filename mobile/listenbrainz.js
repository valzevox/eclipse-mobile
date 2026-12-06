// ListenBrainz scrobbler using listenbrainz-core.
const { buildListenPayload } = require('./listenbrainz-core');

const KEY_TOKEN = 'eclipse_listenbrainz_token';

async function submit(token, payload) {
  if (!token || !payload) return;
  try {
    await fetch('https://api.listenbrainz.org/1/submit-listens', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {}
}

module.exports = function listenbrainz() {
  if (typeof window === 'undefined') return;
  let scrobbledId = '';

  window.EclipseListenBrainz = {
    setToken: (t) => {
      try { localStorage.setItem(KEY_TOKEN, String(t || '').trim()); } catch {}
    },
    getToken: () => {
      try { return localStorage.getItem(KEY_TOKEN) || ''; } catch { return ''; }
    },
    scrobbleNow: (track) => submit(window.EclipseListenBrainz.getToken(), buildListenPayload('playing_now', track)),
    scrobbleTrack: (track) => submit(window.EclipseListenBrainz.getToken(), buildListenPayload('single', track)),
  };

  window.addEventListener('eclipse:track', () => {
    scrobbledId = '';
    const t = window.EclipseCore && window.EclipseCore.state && window.EclipseCore.state.currentTrack;
    const tok = window.EclipseListenBrainz.getToken();
    if (tok && t) submit(tok, buildListenPayload('playing_now', t));
  });

  const attachAudio = () => {
    const a = window.EclipseCore && window.EclipseCore.audio;
    if (a && !a.__lbAttached) {
      a.__lbAttached = true;
      a.addEventListener('timeupdate', () => {
        const tok = window.EclipseListenBrainz.getToken();
        const t = window.EclipseCore && window.EclipseCore.state && window.EclipseCore.state.currentTrack;
        if (!tok || !t || !t.id || scrobbledId === t.id) return;
        const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
        if (dur >= 30 && (a.currentTime >= Math.min(240, dur * 0.5))) {
          scrobbledId = t.id;
          submit(tok, buildListenPayload('single', t));
        }
      });
    }
  };
  window.addEventListener('eclipse:track', attachAudio);
  attachAudio();
};
