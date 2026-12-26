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

// ---------- keeping the sign-in alive ----------
// Since late 2026 the oauth_token cookie is a JWT that ends after one hour. The web player gets a new one with the
// oauth_refresh_token cookie, and that one works ONCE: the answer carries the next. So a refresh runs once per account
// at a time, and its answer is saved before it is used.
const TOKEN_URL = 'https://secure.soundcloud.com/oauth/token';
const EARLY_MS = 5 * 60 * 1000;

function claimsOf(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return {}; // an old token ("2-123-..."): no end written in it
  try {
    const c = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return c && typeof c === 'object' ? c : {};
  } catch (_) { return {}; }
}

function refreshFrom(raw) {
  let s = typeof raw === 'string' ? raw.trim() : '';
  try { s = decodeURIComponent(s); } catch (_) {}
  return /^[^\s;,"]{16,4096}$/.test(s) ? s : '';
}

const signedOut = () => Object.assign(new Error('SoundCloud sign-in expired'), { code: 'AUTH' });

class ScTokens {
  // opts = { fetch, clientId(), find(id) -> saved account, save(id, patch), now }
  constructor(opts) {
    this.opts = { now: Date.now, ...opts };
    this.jobs = new Map(); // account id -> the refresh under way
  }

  // what is saved of a token: "until" is counted on this phone's clock, which may be wrong
  issue(token, refresh) {
    const c = claimsOf(token);
    const life = Number(c.exp) - Number(c.iat);
    return { token, refresh: refresh || undefined, until: life > 0 ? this.opts.now() + life * 1000 : undefined };
  }

  // a token that works, renewed when it is about to end or when SoundCloud refused it (refused = that token)
  async token(id, refused) {
    const acc = this.opts.find(id);
    if (!acc) throw signedOut();
    const ending = acc.until && acc.until - this.opts.now() < EARLY_MS;
    if (acc.token !== refused && !(ending && acc.refresh)) return acc.token;
    if (!acc.refresh) throw signedOut();
    if (!this.jobs.has(id)) this.jobs.set(id, this._renew(id, acc).finally(() => this.jobs.delete(id)));
    return this.jobs.get(id);
  }

  async _renew(id, acc) {
    const body = new URLSearchParams({ client_id: claimsOf(acc.token).client_id || await this.opts.clientId(), grant_type: 'refresh_token', refresh_token: acc.refresh }).toString();
    const r = await this.opts.fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body });
    // only a plain "no" ends the sign-in; anything else (busy, blocked, no network) is tried again next time
    if (r.status === 400 || r.status === 401) throw signedOut();
    if (!r.ok) throw new Error(`SoundCloud answered ${r.status}`);
    const j = await r.json();
    const token = tokenFrom(j && j.access_token);
    if (!token) throw new Error('SoundCloud gave no new sign-in');
    await this.opts.save(id, this.issue(token, refreshFrom(j.refresh_token) || acc.refresh));
    return token;
  }

  // runs fn(token); a token refused although it looked fine is renewed once
  async run(id, fn) {
    const token = await this.token(id);
    let out;
    try {
      out = await fn(token);
    } catch (e) {
      if (!e || e.code !== 'AUTH') throw e;
      out = await fn(await this.token(id, token));
    }
    const acc = this.opts.find(id);
    if (acc && acc.expired) await this.opts.save(id, { expired: undefined });
    return out;
  }
}

module.exports = { ScAccount, ScTokens, tokenFrom, refreshFrom, claimsOf, toTrack, toList };
