// Smart Playlists for the page (modules/smart-playlists.js); the rules are in smart-playlist-core.
const { build, cleanSmart, PRESETS } = require('./smart-playlist-core');

module.exports = function smartPlaylist() {
  if (typeof window === 'undefined') return;
  window.EclipseSmartPlaylists = {
    PRESETS,
    clean: cleanSmart,
    build: (tracks, smart) => build(tracks, smart, Date.now()),
  };
};
