'use strict';

// A signed-in Spotify account (Accounts page): liked songs, playlists, saved albums and recent plays.
// The sign-in happens in a login window on accounts.spotify.com; the web player then sends its own access
// token, which the window reads and hands over. That token reads the Web API (api.spotify.com/v1) for about
// an hour; after that the user connects again. No developer Client ID. Only reads, nothing is written back.
// Spotify songs have no stream here: each becomes a search-by-name song (like the Trending chart), found
// on YouTube when it is played. Pure apart from the injected fetch: opts = { fetch(url, init) -> Response }

const API = 'https://api.spotify.com/v1';
const MAX_ITEMS = 500;
const MAX_PAGES = 30;

function tokenFrom(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^(?:Authorization:\s*)?Bearer\s+/i, '');
  return /^[A-Za-z0-9._\-]{40,4096}$/.test(s) ? s : null;
}

function bestImage(images) {
  return Array.isArray(images) && images.length ? (images[0] && images[0].url) || '' : '';
}

function toTrack(t) {
  if (!t || !t.id || t.is_local || (t.type && t.type !== 'track')) return null;
  const artist = (Array.isArray(t.artists) ? t.artists.map((a) => a && a.name).filter(Boolean) : []).join(', ') || 'unknown artist';
  const title = t.name || 'untitled';
  const q = `${title} ${artist}`;
  return {
    id: `sp_${t.id}`,
    title,
    artist,
    album: (t.album && t.album.name) || '',
    duration: Math.round((t.duration_ms || 0) / 1000),
    thumbnail: bestImage(t.album && t.album.images),
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    searchQuery: q,
    platform: 'youtube',
    isCached: false
  };
}

function toList(p, kind) {
  if (!p || !p.id) return null;
  const count = p.tracks && Number.isFinite(p.tracks.total) ? p.tracks.total : (Number.isFinite(p.total_tracks) ? p.total_tracks : 0);
  const owner = kind === 'album'
    ? (Array.isArray(p.artists) ? p.artists.map((a) => a && a.name).filter(Boolean).join(', ') : '')
    : ((p.owner && (p.owner.display_name || p.owner.id)) || '');
  return { remoteId: `sp:${kind}:${p.id}`, id: String(p.id), kind, name: p.name || 'Untitled', owner, cover: bestImage(p.images), count };
}

class SpAccount {
  constructor(opts) {
    this.opts = opts;
  }

  async _get(pathOrUrl, token) {
    const u = new URL(/^https:\/\//.test(pathOrUrl) ? pathOrUrl : API + pathOrUrl);
    if (u.hostname !== 'api.spotify.com') throw new Error('Unexpected Spotify address');
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await this.opts.fetch(u.href, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
      if (r.status === 401) { const err = new Error('Spotify sign-in expired'); err.code = 'AUTH'; throw err; }
      if (r.status === 429 && attempt === 0) {
        const wait = Math.min(5, Number(r.headers && r.headers.get && r.headers.get('retry-after')) || 1);
        await new Promise((ok) => setTimeout(ok, wait * 1000));
        continue;
      }
      if (!r.ok) throw new Error(`Spotify answered ${r.status}`);
      return r.json();
    }
    throw new Error('Spotify is busy, try again in a moment');
  }

  async _pages(firstPath, token, pick, max = MAX_ITEMS) {
    const out = [];
    let next = firstPath;
    for (let page = 0; next && page < MAX_PAGES && out.length < max; page++) {
      const body = await this._get(next, token);
      for (const it of (body && Array.isArray(body.items) ? body.items : [])) {
        const v = pick(it);
        if (v) out.push(v);
        if (out.length >= max) break;
      }
      next = body && typeof body.next === 'string' && body.next ? body.next : null;
    }
    return out;
  }

  async me(token) {
    const m = await this._get('/me', token);
    if (!m || !m.id) throw new Error('Spotify did not say who is signed in');
    return { id: String(m.id), name: m.display_name || m.id, avatar: bestImage(m.images) };
  }

  likes(token) {
    return this._pages('/me/tracks?limit=50', token, (e) => toTrack(e && e.track));
  }

  history(token) {
    // the same song can be played many times in a row: keep its first (latest) play only
    const seen = new Set();
    return this._pages('/me/player/recently-played?limit=50', token, (e) => {
      const t = toTrack(e && e.track);
      if (!t || seen.has(t.id)) return null;
      seen.add(t.id);
      return t;
    }, 50);
  }

  playlists(token) {
    return this._pages('/me/playlists?limit=50', token, (p) => toList(p, 'playlist'), 200);
  }

  albums(token) {
    return this._pages('/me/albums?limit=50', token, (e) => toList(e && e.album, 'album'), 200);
  }

  async listTracks(token, kind, id) {
    if (kind === 'album') {
      const a = await this._get(`/albums/${encodeURIComponent(id)}`, token);
      const first = (a && a.tracks && Array.isArray(a.tracks.items)) ? a.tracks.items : [];
      let rest = [];
      if (a && a.tracks && a.tracks.next) rest = await this._pages(a.tracks.next, token, (t) => t);
      const tracks = first.concat(rest).map((t) => toTrack({ ...t, album: { name: a.name, images: a.images } })).filter(Boolean);
      return { ...toList(a, 'album'), tracks };
    }
    const p = await this._get(`/playlists/${encodeURIComponent(id)}?fields=id,name,images,owner(display_name,id),tracks.total`, token);
    const tracks = await this._pages(`/playlists/${encodeURIComponent(id)}/tracks?limit=100`, token, (e) => toTrack(e && (e.track || e.item)), 5000);
    return { ...toList(p, 'playlist'), tracks };
  }

  async library(token) {
    const me = await this.me(token);
    const [playlists, albums, likes, history] = await Promise.all([
      this.playlists(token).catch((e) => { if (e.code === 'AUTH') throw e; return []; }),
      this.albums(token).catch(() => []),
      this.likes(token).catch(() => []),
      this.history(token).catch(() => [])
    ]);
    return { me, playlists, albums, likes, history };
  }
}

module.exports = { SpAccount, tokenFrom, toTrack, toList };
