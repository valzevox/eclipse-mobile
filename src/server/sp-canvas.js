'use strict';

// The short looping video Spotify shows behind a song (its "Canvas"), for the Now Playing background. It is asked
// between iTunes (canvas-lookup.js) and the YouTube music video (canvas-mv.js), and only when the open profile has a
// Spotify web session (sp-web-client.js gives the token). Two steps:
//   1. the song's Spotify id: taken from an sp_ track, else found with the web player's search (searchDesktop,
//      persisted-query hash read from the web player's own scripts) and accepted only when title and artist match;
//   2. the canvas: POST spclient canvaz-cache/v0/canvases (protobuf), answer = a canvaz.scdn.co mp4 or nothing.
// Never throws to the caller: any failure is "no canvas" (fail-soft), with `failed: true` when it was the network or
// Spotify, so the page can try again later. Pure apart from the injected fetch and client.

const fs = require('fs');
const { findQueryHash, extractChunkUrls } = require('./sp-web-client');
const { songReadings } = require('./canvas-lookup');
const { toSimplified } = require('../shared/hanzi');

const CANVAS_ENDPOINT = 'https://spclient.wg.spotify.com/canvaz-cache/v0/canvases';
const PATHFINDER_ENDPOINT = 'https://api-partner.spotify.com/pathfinder/v1/query';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// ---------- protobuf, just what this needs ----------
function varint(n) {
  const out = [];
  let v = n >>> 0;
  while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
  out.push(v);
  return out;
}

function field(no, bytes) {
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
}

// EntityCanvazRequest { repeated Entity entities = 1 }  Entity { string entity_uri = 1 }
function encodeCanvasRequest(uris) {
  return Uint8Array.from([].concat(uris).flatMap((uri) => field(1, field(1, [...Buffer.from(uri, 'utf8')]))));
}

// reads one message into { fieldNo: [values] } (length-delimited values stay bytes, varints become numbers)
function readMessage(buf) {
  const out = {};
  let i = 0;
  const rv = () => { let shift = 0; let v = 0; let b; do { b = buf[i++]; v += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80 && i < buf.length); return v; };
  while (i < buf.length) {
    const key = rv();
    const no = Math.floor(key / 8);
    const type = key & 7;
    let val;
    if (type === 0) val = rv();
    else if (type === 2) { const len = rv(); val = buf.subarray(i, i + len); i += len; }
    else if (type === 1) { i += 8; continue; }
    else if (type === 5) { i += 4; continue; }
    else break;
    (out[no] = out[no] || []).push(val);
  }
  return out;
}

// EntityCanvazResponse { repeated Canvaz canvases = 1 }  Canvaz { url = 2, type = 4 (0 image, 1 video, 2 video looping, 3 looping), entity_uri = 5 }
function decodeCanvasResponse(bytes) {
  const top = readMessage(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  return (top[1] || []).map((m) => {
    const c = readMessage(m);
    const str = (k) => (c[k] && c[k][0] ? Buffer.from(c[k][0]).toString('utf8') : '');
    return { url: str(2), type: c[4] ? c[4][0] : 0, uri: str(5) };
  }).filter((c) => /^https:\/\/[a-z0-9.-]*scdn\.co\//.test(c.url));
}

// ---------- matching a song to Spotify ----------
// NFC again after the accents are gone, or Korean letters stay in pieces and are dropped below
const norm = (s) => toSimplified(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')).replace(/đ/gi, 'd').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(official|music|video|mv|audio|lyrics?|visualizer|feat\.?|ft\.?)\b/g, ' ')
  .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, ' ').trim();

// the song name without "Artist - " / " | OFFICIAL MV" noise, for the search and the match
function songName(title, artist) {
  let t = String(title || '');
  const parts = t.split('|').map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) {
    const a = norm(artist);
    const keep = parts.filter((p) => norm(p) && !/^(official|mv|music video|lyric|audio)/i.test(norm(p)) && !(a && norm(p).includes(a)));
    t = keep[0] || parts[0];
  }
  const dash = t.split(/\s[-–]\s/);
  if (dash.length === 2 && artist && norm(dash[0]).includes(norm(artist).split(' ')[0])) t = dash[1];
  return t.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+/g, ' ').trim();
}

function sameSong(want, cand) {
  const a = norm(want.title);
  const b = norm(cand.title);
  if (!a || !b) return false;
  // whole words: "Hoa" or "Stay" is not the start of "Hoa Hải Đường" / "Staying"
  const starts = (long, short) => short.length >= 4 && long.startsWith(short + ' ');
  const titleOk = a === b || starts(b, a) || starts(a, b);
  if (!titleOk) return false;
  const wa = norm(String(want.artist || '').replace(/\b(official|vevo|topic|channel|music)\b/gi, ' '));
  if (!wa) return true;
  const words = (x) => x.split(' ').filter((w) => w.length > 1);
  const has = (hay, needle) => (' ' + hay + ' ').includes(' ' + needle + ' ');
  // an artist on the Spotify song is named in the wanted artist (whole words), or the other way round
  // ("Jack" next to a channel's name is still "Jack - J97": each wanted name counts on its own)
  const names = [wa, ...String(want.artist).split(/,|&/).map(norm).filter((n) => n.length > 2)];
  return cand.artists.some((x) => { const n = norm(x); return n && (words(n).length || n.length > 2) && (has(wa, n) || names.some((w) => has(n, w))); });
}

class SpCanvas {
  // opts = { fetch(url, init), client: ExternalWebClient, cacheSize }
  constructor(opts) {
    this.fetch = opts.fetch;
    this.fetchBytes = opts.fetchBytes || opts.fetch; // for the clip lookup, whose answer is not text (mobile/fetch-bytes.js)
    this.client = opts.client;
    this.prepare = opts.prepare || (async () => {}); // (spDc) before a token is asked for: the phone's cookie jar
    this.onLive = opts.onLive || (async () => {});   // (spDc) Spotify accepted the sign-in
    this.restMs = opts.restMs || 10 * 60 * 1000;
    this.rest = null; // { spDc, until }: Spotify refused this sign-in, do not ask for every song
    this.cache = new Map(); // key -> { url } | { url: null }
    this.cacheSize = opts.cacheSize || 200;
    this.searchHash = null;
    // the search hash is found by reading the web player's scripts (several MB of text): kept on disk per web player
    // build, so that happens once per Spotify release, not on every app start
    this.hashFile = opts.hashFile || null;
  }

  _remember(key, val) {
    this.cache.set(key, val);
    while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value);
  }

  // one scan at a time (songs change fast), and a scan that found nothing rests 30 min: without that every song
  // would read the web player's scripts again (several MB of text each time)
  _searchHash() {
    if (this.searchHash) return Promise.resolve(this.searchHash);
    if (this._hashFailedAt && Date.now() - this._hashFailedAt < 30 * 60 * 1000) return Promise.reject(new Error('search unavailable'));
    if (!this._hashJob) {
      this._hashJob = this._scanSearchHash()
        .catch((e) => { this._hashFailedAt = Date.now(); throw e; })
        .finally(() => { this._hashJob = null; });
    }
    return this._hashJob;
  }

  async _scanSearchHash() {
    const boot = await this.client._fetchWebPlayerBootstrap();
    if (this.hashFile) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.hashFile, 'utf8'));
        if (saved && saved.bundle === boot.bundleUrl && /^[0-9a-f]{64}$/i.test(saved.hash)) { this.searchHash = saved.hash; return saved.hash; }
      } catch (_) {}
    }
    const get = async (u) => { try { const r = await this.fetch(u, { headers: { 'User-Agent': UA } }); return r.ok ? await r.text() : ''; } catch (_) { return ''; } };
    const main = await get(boot.bundleUrl);
    let hash = findQueryHash(main, 'searchDesktop');
    if (!hash) {
      const chunks = extractChunkUrls(main);
      for (let i = 0; i < chunks.length && !hash; i += 6) {
        const texts = await Promise.all(chunks.slice(i, i + 6).map(get));
        for (const t of texts) { hash = hash || findQueryHash(t, 'searchDesktop'); }
      }
    }
    if (!hash) throw new Error('search unavailable');
    this.searchHash = hash;
    if (this.hashFile) { try { fs.writeFileSync(this.hashFile, JSON.stringify({ bundle: boot.bundleUrl, hash })); } catch (_) {} }
    return hash;
  }

  // The Spotify ids of this song, best first: one song often has several (single, album), and only one of them may
  // carry the clip. Found by the title as read, then by all its words; every result is held against every reading.
  async _find(session, title, artist) {
    const readings = [...songReadings(title, artist), { title: songName(title, artist), artist: String(artist || '') }];
    const words = (s) => s.replace(/\s+/g, ' ').trim();
    const last = readings[readings.length - 1];
    const terms = [readings[0], last].map((r) => words(`${r.title} ${r.artist.split(/,|&| x | ft\.? /i)[0]}`));
    terms.push(words(`${last.title.replace(/\s[-–|]\s/g, ' ')}`));
    const parts = readings.find((r, i) => i > 0 && r.artist.includes(','));
    if (parts) terms.push(words(`${parts.title} ${parts.artist.replace(/,/g, ' ')}`));
    for (const term of [...new Set(terms.filter(Boolean))].slice(0, 3)) {
      const found = await this._search(session, term);
      for (const want of readings) {
        const same = found.filter((c) => sameSong(want, c));
        if (!same.length) continue;
        const exact = same.filter((c) => norm(c.title) === norm(want.title));
        return [...new Set((exact.length ? exact : same.slice(0, 1)).map((c) => c.uri))].slice(0, 5);
      }
    }
    return [];
  }

  async _search(session, searchTerm) {
    const hash = await this._searchHash();
    const variables = { searchTerm, offset: 0, limit: 10, numberOfTopResults: 5, includeAudiobooks: false, includeArtistHasConcertsField: false, includePreReleases: false, includeLocalConcertsField: false, includeAuthors: false };
    const u = new URL(PATHFINDER_ENDPOINT);
    u.searchParams.set('operationName', 'searchDesktop');
    u.searchParams.set('variables', JSON.stringify(variables));
    u.searchParams.set('extensions', JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } }));
    const r = await this.fetch(u.toString(), { method: 'POST', headers: { 'User-Agent': UA, Authorization: `Bearer ${session.accessToken}`, 'Client-Token': session.clientToken, 'Spotify-App-Version': session.clientVersion, 'Content-Length': '0' } });
    if (!r.ok) throw Object.assign(new Error(`search ${r.status}`), { status: r.status });
    const j = await r.json();
    const items = (((j.data || {}).searchV2 || {}).tracksV2 || {}).items || [];
    return items.map((it) => {
      const d = (it.item && it.item.data) || {};
      return { uri: d.uri, title: d.name, artists: (((d.artists || {}).items) || []).map((a) => (a.profile || {}).name) };
    }).filter((c) => /^spotify:track:[A-Za-z0-9]{22}$/.test(c.uri || ''));
  }

  // One refusal is not proof that the sign-in ended: a request that left without the cookie gets a guest token, which
  // looks the same. So it is asked twice, with the cookie put back in between, before the sign-in counts as expired.
  async _connect(spDc) {
    const refused = (e) => !!e && (e.code === 'EXPIRED' || e.code === 'SIGNED_OUT');
    let session;
    try {
      await this.prepare(spDc);
      session = await this.client.connect(spDc);
    } catch (e) {
      if (!refused(e)) throw e;
      await this.prepare(spDc);
      try {
        session = await this.client.connect(spDc, { forceRefresh: true });
      } catch (e2) {
        if (refused(e2)) this.rest = { spDc, until: Date.now() + this.restMs };
        throw e2;
      }
    }
    this.rest = null;
    await this.onLive(spDc);
    return session;
  }

  // { url, uri } | { url: null } | { url: null, failed: true } (try again) | { url: null, expired: true } (sign in again)
  async lookup({ spDc, id, title, artist }) {
    const spId = /^sp_([A-Za-z0-9]{22})$/.exec(String(id || ''));
    const key = spId ? spId[1] : `${norm(title)}|${norm(artist)}`;
    if (!spDc || !key || key === '|') return { url: null };
    if (this.cache.has(key)) return this.cache.get(key);
    if (this.rest && this.rest.spDc === spDc && Date.now() < this.rest.until) return { url: null, expired: true };
    try {
      const session = await this._connect(spDc);
      const uris = spId ? [`spotify:track:${spId[1]}`] : await this._find(session, title, artist);
      if (!uris.length) { const none = { url: null }; this._remember(key, none); return none; }
      const r = await this.fetchBytes(CANVAS_ENDPOINT, { method: 'POST', headers: { 'User-Agent': UA, Authorization: `Bearer ${session.accessToken}`, 'Client-Token': session.clientToken, 'Content-Type': 'application/x-protobuf', Accept: 'application/protobuf' }, body: encodeCanvasRequest(uris) });
      if (!r.ok) throw Object.assign(new Error(`canvas ${r.status}`), { status: r.status });
      const list = decodeCanvasResponse(new Uint8Array(await r.arrayBuffer()));
      const videos = list.filter((c) => c.type !== 0 && /\.mp4(\?|$)/.test(c.url));
      const video = uris.map((u) => videos.find((c) => c.uri === u)).find(Boolean) || videos[0];
      const out = video ? { url: video.url, uri: video.uri || uris[0] } : { url: null };
      this._remember(key, out);
      return out;
    } catch (e) {
      if (e && (e.code === 'EXPIRED' || e.code === 'SIGNED_OUT')) return { url: null, expired: true };
      // a token Spotify no longer takes: the next try gets a new one
      if (e && e.status === 401 && this.client.clearCache) this.client.clearCache(spDc);
      return { url: null, failed: true };
    }
  }
}

module.exports = { SpCanvas, encodeCanvasRequest, decodeCanvasResponse, songName, sameSong };
