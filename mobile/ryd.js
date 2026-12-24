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

const icon = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const LIKE = icon('<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>');
const DISLIKE = icon('<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>');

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
    el.className = 'np-votes'; // mobile.css
    el.setAttribute('role', 'img');
    el.setAttribute('data-no-i18n', '');
    host.appendChild(el);
  }
  el.style.display = '';
  const likes = formatCount(votes.likes), dislikes = formatCount(votes.dislikes);
  el.setAttribute('aria-label', `${likes} likes, ${dislikes} dislikes`);
  el.innerHTML = `<span>${LIKE}${likes}</span><i></i><span>${DISLIKE}${dislikes}</span>`;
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
  // the song brought back at start-up is on screen without that event
  const later = () => setTimeout(onTrack, 2500);
  if (window.EclipseCore) later(); else window.addEventListener('eclipse:ready', later, { once: true });
};
