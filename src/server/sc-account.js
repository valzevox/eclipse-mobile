'use strict';

// A signed-in SoundCloud account: the user's liked songs, playlists, saved albums and recent plays.
// The sign-in itself happens in a login window on soundcloud.com; it leaves an `oauth_token` cookie,
// which api-v2 accepts as `Authorization: OAuth <token>`. Requests still carry the web client's public
// client_id (read from soundcloud.com, it rotates now and then). Only reads, nothing is ever written back.
// Pure apart from the injected fetch: opts = { fetch(url, init) -> Response, clientId() -> Promise<string>, resetClientId() }

const API = 'https://api-v2.soundcloud.com';
const MAX_ITEMS = 500;
const MAX_PAGES = 30;

// What a pasted value or the cookie jar holds -> the bare token (null if none)
function tokenFrom(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  const cookie = s.match(/(?:^|[;\s])oauth_token=([^;\s]+)/);
  if (cookie) s = cookie[1];
  const header = s.match(/^(?:Authorization:\s*)?OAuth\s+(\S+)$/i);
  if (header) s = header[1];
  try { s = decodeURIComponent(s); } catch (_) {}
  s = s.replace(/^["']|["']$/g, '');
  return /^[A-Za-z0-9._\-]{16,4096}$/.test(s) ? s : null;
}

function bigArt(url) {
  return typeof url === 'string' && url ? url.replace('-large.', '-t500x500.') : '';
}

function toTrack(t) {
  if (!t || !t.id || t.kind && t.kind !== 'track') return null;
  return {
    id: String(t.id),
    title: t.title || 'untitled',
    artist: (t.user && (t.user.username || t.user.full_name)) || 'unknown artist',
    duration: Math.round((t.full_duration || t.duration || 0) / 1000),
    thumbnail: bigArt(t.artwork_url || (t.user && t.user.avatar_url)),
    url: t.permalink_url || '',
    platform: 'soundcloud',
    isCached: false
  };
}

function toList(p, kind) {
  if (!p || !p.id) return null;
  const first = Array.isArray(p.tracks) ? p.tracks.find((t) => t && t.artwork_url) : null;
  return {
    remoteId: `sc:${kind}:${p.id}`,
    id: String(p.id),
    kind,
    name: p.title || 'Untitled',
    owner: (p.user && p.user.username) || '',
    cover: bigArt(p.artwork_url || (first && first.artwork_url) || (p.user && p.user.avatar_url)),
    count: Number.isFinite(p.track_count) ? p.track_count : (Array.isArray(p.tracks) ? p.tracks.length : 0),
    url: p.permalink_url || ''
  };
}

// a likes / history entry is either the track itself or { track } (history: { track, played_at })
function entryTrack(e) {
  if (!e) return null;
  if (e.track) return e.track;
  if (e.kind === 'track' || e.title) return e;
  return null;
}

// an album/playlist-like entry may be { playlist } in some collections
function entryList(e) {
  if (!e) return null;
  return e.playlist || e.system_playlist || e;
}

class ScAccount {
  constructor(opts) {
    this.opts = opts;
  }

  async _get(pathOrUrl, token) {
    for (const fresh of [false, true]) {
      if (fresh && this.opts.resetClientId) this.opts.resetClientId();
      const cid = await this.opts.clientId();
      const base = /^https:\/\//.test(pathOrUrl) ? pathOrUrl : API + pathOrUrl;
      // next_href already holds its own query; client_id is added once
      const u = new URL(base);
      if (u.hostname !== 'api-v2.soundcloud.com') throw new Error('Unexpected SoundCloud address');
      u.searchParams.set('client_id', cid);
      const headers = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' };
      if (token) headers.Authorization = `OAuth ${token}`;
      const r = await this.opts.fetch(u.href, { headers });
      if (r.status === 401) {
        // a rotated client_id answers 401 too: only the second 401 means the sign-in ended
        if (!fresh) continue;
        const err = new Error('SoundCloud sign-in expired'); err.code = 'AUTH'; throw err;
      }
      if (r.status === 403 && !fresh) continue;
      if (!r.ok) throw new Error(`SoundCloud answered ${r.status}`);
      return r.json();
    }
    throw new Error('SoundCloud refused the request');
  }

  // SoundCloud's public trending list (the old /charts API is gone, 404): the "Trending by genre" system
  // playlist gives only track ids, filled in with /tracks?ids= (max 50 a call). No sign-in needed.
  async charts(genre = 'all-genres', token = '') {
    const g = /^[a-z0-9-]{1,40}$/.test(genre) ? genre : 'all-genres';
    const pl = await this._get(`/system-playlists/soundcloud:system-playlists:trending-by-genre:${g}`, token);
    const ids = (pl.tracks || []).map((t) => t && t.id).filter(Boolean).slice(0, 50);
    if (!ids.length) return [];
    const full = await this._get(`/tracks?ids=${ids.join(',')}`, token);
    const byId = new Map((Array.isArray(full) ? full : full.collection || []).map((t) => [t.id, t]));
    return ids.map((id) => byId.get(id)).filter(Boolean).map(toTrack).filter(Boolean);
  }

  async _pages(firstPath, token, pick, max = MAX_ITEMS) {
    const out = [];
    let next = firstPath;
    for (let page = 0; next && page < MAX_PAGES && out.length < max; page++) {
      const body = await this._get(next, token);
      const items = Array.isArray(body) ? body : (body && Array.isArray(body.collection) ? body.collection : []);
      for (const it of items) {
        const v = pick(it);
        if (v) out.push(v);
        if (out.length >= max) break;
      }
      next = body && typeof body.next_href === 'string' && body.next_href ? body.next_href : null;
    }
    return out;
  }

  async me(token) {
    const m = await this._get('/me', token);
    if (!m || !m.id) throw new Error('SoundCloud did not say who is signed in');
    return { id: String(m.id), name: m.username || m.full_name || 'SoundCloud', avatar: bigArt(m.avatar_url), url: m.permalink_url || '' };
  }

  likes(token, userId) {
    return this._pages(`/users/${encodeURIComponent(userId)}/track_likes?limit=50&linked_partitioning=1`, token, (e) => toTrack(entryTrack(e)));
  }

  history(token) {
    return this._pages('/me/play-history/tracks?limit=50&linked_partitioning=1', token, (e) => toTrack(entryTrack(e)), 100);
  }

  playlists(token, userId) {
    return this._pages(`/users/${encodeURIComponent(userId)}/playlists_without_albums?limit=50&linked_partitioning=1`, token, (e) => toList(entryList(e), 'playlist'), 200);
  }

  albums(token, userId) {
    return this._pages(`/users/${encodeURIComponent(userId)}/albums?limit=50&linked_partitioning=1`, token, (e) => toList(entryList(e), 'album'), 200);
  }

  // the songs of one playlist or album, in order; long sets only carry full data for the first few
  async listTracks(token, id) {
    const p = await this._get(`/playlists/${encodeURIComponent(id)}?representation=full`, token);
    const list = Array.isArray(p && p.tracks) ? p.tracks.slice(0, 5000) : [];
    const full = new Map(list.filter((t) => t && t.title).map((t) => [String(t.id), t]));
    const missing = list.filter((t) => t && !t.title).map((t) => String(t.id));
    for (let i = 0; i < missing.length; i += 50) {
      const items = await this._get(`/tracks?ids=${missing.slice(i, i + 50).join(',')}`, token).catch(() => []);
      if (Array.isArray(items)) items.forEach((t) => full.set(String(t.id), t));
    }
    const tracks = list.map((t) => t && full.get(String(t.id))).map(toTrack).filter(Boolean);
    return { ...toList(p, p && p.is_album ? 'album' : 'playlist'), tracks };
  }

  // everything the picker shows: lists without their songs, liked songs and recent plays with theirs
  async library(token) {
    const me = await this.me(token);
    const [playlists, albums, likes, history] = await Promise.all([
      this.playlists(token, me.id).catch(() => []),
      this.albums(token, me.id).catch(() => []),
      this.likes(token, me.id).catch((e) => { if (e.code === 'AUTH') throw e; return []; }),
      this.history(token).catch(() => [])
    ]);
    return { me, playlists, albums, likes, history };
  }
}

module.exports = { ScAccount, tokenFrom, toTrack, toList };
