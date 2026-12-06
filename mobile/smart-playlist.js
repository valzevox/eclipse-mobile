// Smart Playlists runtime API backed by localStorage and smart-playlist-core.
const { evaluateSmartPlaylist } = require('./smart-playlist-core');

const KEY_SAVED = 'eclipse_smart_playlists';

module.exports = function smartPlaylist() {
  if (typeof window === 'undefined') return;
  window.EclipseSmartPlaylists = {
    evaluate: (tracks, rules) => evaluateSmartPlaylist(tracks, rules, Date.now()),
    list: () => {
      try { return JSON.parse(localStorage.getItem(KEY_SAVED) || '[]'); } catch { return []; }
    },
    save: (playlists) => {
      try { localStorage.setItem(KEY_SAVED, JSON.stringify(Array.isArray(playlists) ? playlists : [])); } catch {}
    },
  };
};
