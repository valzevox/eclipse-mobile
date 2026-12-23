// modules/home-lists.js
// Lists opened from Home (mood chips, the big cards, charts and playlists of a connected account): they open on
// the album page with all their songs, instead of starting one song or typing words into the search box.
// Loaded as a classic script before app.js; shares the page's global scope with it.

// Home is on screen (and can be tapped) a moment before app.js has finished starting: a list opened then came up
// empty. Wait for it; of several taps meanwhile only the last one opens.
let songListTap = 0;
async function appStarted() {
  for (let i = 0; i < 300 && !window.EclipseCore; i++) await new Promise((r) => setTimeout(r, 50));
}

// load() -> an array of songs; it may throw an Error with words for the user
async function openSongList({ id, title, cover, load }) {
  const tap = ++songListTap;
  await appStarted();
  if (tap !== songListTap) return undefined;
  return openAlbum({ id: `list:${id}`, title, type: 'Playlist', artist: '', cover: cover || '', ready: true, load });
}

async function openHomeList(name, title) {
  return openSongList({
    id: name,
    title,
    load: async () => {
      const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/home-list?name=${encodeURIComponent(name)}`);
      const data = await res.json();
      if (!data || !data.success) throw new Error((data && data.error) || 'Could not load this list');
      return data.tracks;
    }
  });
}

const songCover = (t) => (t && (t.thumbnail || t.coverUrl)) || '';

// four different covers make the grid; fewer = the first one alone
function songListCovers(tracks) {
  const covers = [...new Set((tracks || []).map(songCover).filter(Boolean))].slice(0, 4);
  return covers.length >= 4 ? { cover: covers[0], gridCovers: covers } : { cover: covers[0] || '', gridCovers: null };
}
