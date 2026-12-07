// Return YouTube Dislike integration for Eclipse Mobile Now Playing.
const { formatCount, parseVotes } = require('./ryd-core');

const CACHE = new Map();

async function fetchVotes(videoId) {
  if (!videoId) return null;
  if (CACHE.has(videoId)) return CACHE.get(videoId);
  try {
    const res = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`);
    if (!res.ok) return null;
    const parsed = parseVotes(await res.json());
    if (parsed) {
      if (CACHE.size >= 100) CACHE.delete(CACHE.keys().next().value);
      CACHE.set(videoId, parsed);
    }
    return parsed;
  } catch {
    return null;
  }
}

function renderBadge(votes) {
  let el = document.querySelector('[data-ryd-badge]');
  if (!votes) {
    if (el) el.style.display = 'none';
    return;
  }
  if (!el) {
    const meta = document.getElementById('np-like')?.closest('.np-meta') || document.querySelector('#now-playing-view .np-meta, .np-meta');
    const host = meta || document.getElementById('np-like')?.parentElement?.parentElement || document.querySelector('#now-playing-view');
    if (!host) return;
    el = document.createElement('div');
    el.dataset.rydBadge = '1';
    el.style.cssText = 'display:block;width:100%;font-size:11px;opacity:0.72;margin-top:4px;letter-spacing:0.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    host.appendChild(el);
  }
  el.style.display = '';
  el.textContent = `\uD83D\uDC4D ${formatCount(votes.likes)} \u00B7 \uD83D\uDC4E ${formatCount(votes.dislikes)}`;
}

module.exports = function ryd() {
  if (typeof window === 'undefined') return;
  let currentId = '';
  async function onTrack() {
    const c = window.EclipseCore;
    const t = c && c.state && c.state.currentTrack;
    const vid = t && (t.platform === 'youtube' || !t.platform) ? (t.id || '') : '';
    if (!vid) {
      currentId = '';
      renderBadge(null);
      return;
    }
    if (vid === currentId) return;
    currentId = vid;
    renderBadge(null);
    const votes = await fetchVotes(vid);
    if (currentId === vid) renderBadge(votes);
  }
  window.addEventListener('eclipse:track', onTrack);
};
