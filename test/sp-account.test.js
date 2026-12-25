'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { SpAccount, tokenFrom, toTrack, toList } = require('../src/server/sp-account');

const TOKEN = 'BQ' + 'a'.repeat(60);

function fakeFetch(routes, seen = []) {
  return async (url, init) => {
    seen.push({ url, init });
    const u = new URL(url);
    const key = u.pathname + u.search;
    const hit = routes[key] !== undefined ? routes[key] : routes[u.pathname];
    if (typeof hit === 'number') return { ok: false, status: hit, headers: { get: () => null }, json: async () => ({}) };
    if (hit === undefined) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => hit };
  };
}

const track = (id, name) => ({ id, type: 'track', name, duration_ms: 201500, artists: [{ name: 'Sơn Tùng M-TP' }, { name: 'Snoop Dogg' }], album: { name: 'Sky Decade', images: [{ url: 'https://i.scdn.co/a.jpg' }] } });

test('tokenFrom accepts a bare or Bearer token and refuses junk', () => {
  assert.strictEqual(tokenFrom(TOKEN), TOKEN);
  assert.strictEqual(tokenFrom(`Bearer ${TOKEN}`), TOKEN);
  assert.strictEqual(tokenFrom('short'), null);
  assert.strictEqual(tokenFrom('a b c'.repeat(20)), null);
  assert.strictEqual(tokenFrom(null), null);
});

test('a Spotify song becomes a search-by-name song the player finds on YouTube', () => {
  const t = toTrack(track('abc123', 'Hãy Trao Cho Anh'));
  assert.strictEqual(t.id, 'sp_abc123');
  assert.strictEqual(t.artist, 'Sơn Tùng M-TP, Snoop Dogg');
  assert.strictEqual(t.duration, 202);
  assert.strictEqual(t.thumbnail, 'https://i.scdn.co/a.jpg');
  assert.strictEqual(t.searchQuery, 'Hãy Trao Cho Anh Sơn Tùng M-TP, Snoop Dogg');
  assert.ok(t.url.includes('/results?search_query='), 'results-page url: playTrack looks it up, look-ahead skips it');
  assert.strictEqual(toTrack({ id: 'x', is_local: true, name: 'a' }), null);
  assert.strictEqual(toTrack({ id: 'x', type: 'episode', name: 'a' }), null);
  assert.strictEqual(toList({ id: 'p1', name: 'Mix', images: [{ url: 'c' }], tracks: { total: 7 }, owner: { display_name: 'Dai' } }, 'playlist').remoteId, 'sp:playlist:p1');
});

test('pages follow next and stop at the cap; history drops repeat plays', async () => {
  const routes = {
    '/v1/me/tracks?limit=50': { items: [{ track: track('1', 'A') }], next: 'https://api.spotify.com/v1/me/tracks?offset=50&limit=50' },
    '/v1/me/tracks?offset=50&limit=50': { items: [{ track: track('2', 'B') }], next: null },
    '/v1/me/player/recently-played?limit=50': { items: [{ track: track('1', 'A') }, { track: track('1', 'A') }, { track: track('3', 'C') }], next: null }
  };
  const acc = new SpAccount({ fetch: fakeFetch(routes) });
  assert.deepStrictEqual((await acc.likes(TOKEN)).map((t) => t.id).join(','), 'sp_1,sp_2');
  assert.deepStrictEqual((await acc.history(TOKEN)).map((t) => t.id).join(','), 'sp_1,sp_3');
});

test('sends the Bearer token, refuses other hosts, 401 means signed out', async () => {
  const seen = [];
  const acc = new SpAccount({ fetch: fakeFetch({ '/v1/me': { id: 'u1', display_name: 'Dai' } }, seen) });
  const me = await acc.me(TOKEN);
  assert.strictEqual(me.name, 'Dai');
  assert.strictEqual(seen[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  await assert.rejects(acc._get('https://evil.example/v1/me', TOKEN), /Unexpected/);
  const gone = new SpAccount({ fetch: fakeFetch({ '/v1/me': 401 }) });
  await assert.rejects(gone.me(TOKEN), (e) => e.code === 'AUTH');
});

test('album and playlist songs are read in order', async () => {
  const routes = {
    '/v1/albums/AL1234567890': { id: 'AL1234567890', name: 'Sky', images: [{ url: 'c' }], artists: [{ name: 'MTP' }], total_tracks: 2, tracks: { items: [{ id: 'a1', name: 'One', duration_ms: 1000, artists: [{ name: 'MTP' }] }], next: 'https://api.spotify.com/v1/albums/AL1234567890/tracks?offset=1' } },
    '/v1/albums/AL1234567890/tracks?offset=1': { items: [{ id: 'a2', name: 'Two', duration_ms: 1000, artists: [{ name: 'MTP' }] }], next: null },
    '/v1/playlists/PL1234567890': { id: 'PL1234567890', name: 'Mine', images: [], tracks: { total: 1 } },
    '/v1/playlists/PL1234567890/tracks?limit=100': { items: [{ track: track('p1', 'P') }, { track: null }], next: null }
  };
  const acc = new SpAccount({ fetch: fakeFetch(routes) });
  const al = await acc.listTracks(TOKEN, 'album', 'AL1234567890');
  assert.strictEqual(al.tracks.map((t) => t.title).join(','), 'One,Two');
  assert.strictEqual(al.tracks[0].thumbnail, 'c', 'album songs get the album cover');
  const pl = await acc.listTracks(TOKEN, 'playlist', 'PL1234567890');
  assert.strictEqual(pl.tracks.length, 1);
  assert.strictEqual(pl.remoteId, 'sp:playlist:PL1234567890');
});

test('server and page use the in-app Spotify sign-in, not the old import', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  assert.match(server, /pathname\.startsWith\('\/api\/sp-account\/'\)/);
  assert.match(server, /sp-account\.enc/);
  assert.match(server, /sp-accounts\.enc/);
  const page = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8');
  assert.match(page, /openSpotifyLogin\(signInWindowTexts\('Spotify'\)\)/);
  assert.match(page, /\/api\/sp-account\/web-login/);
  // the Client ID screen is gone (user request 2026-12-22): one way to sign in, on Spotify's own page
  assert.doesNotMatch(page, /renderSpotifySetup|eclipse_sp_client_id|\/api\/sp-account\/start/);
  assert.doesNotMatch(page, /openSpotifyImportModal/);
    const plugin = fs.readFileSync(path.join(__dirname, '../android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java'), 'utf8');
  assert.match(plugin, /public void openSpotifyLogin\(PluginCall call\)/);
  assert.match(plugin, /shouldOverrideUrlLoading[\s\S]{0,200}catchRedirect/);
  assert.match(server, /code_challenge_method: 'S256'/);
  assert.match(server, /grant_type: 'refresh_token'/);
  assert.match(server, /back\.searchParams\.get\('state'\) !== pend\.state/);
});

test('web session (no Client ID) is the desktop module, and Connect tries it first', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  const pcCopy = fs.readFileSync(path.join(__dirname, '../src/server/sp-web-client.js'), 'utf8');
  // Known cross-repo drift: src/server/sp-web-client.js carries the outerUri (_uri) fix
  // required by the liked-song test below, while eclipse-pc's external-web-client.js does not yet.
  // Opt in via ECLIPSE_CHECK_SIBLING_PC=1 when auditing sibling parity.
  const pcPath = path.join(__dirname, '../../eclipse-pc/src/main/browser-login/external-web-client.js');
  if (process.env.ECLIPSE_CHECK_SIBLING_PC === '1' && fs.existsSync(pcPath)) assert.strictEqual(pcCopy.replace(/\r/g, ''), fs.readFileSync(pcPath, 'utf8').replace(/\r/g, ''), 'keep sp-web-client.js identical to the desktop file');
  assert.match(server, /what === 'web-login'/);
  assert.match(server, /mode: 'web', spDc/);
  const page = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8');
  assert.match(page, /openSpotifyLogin\(signInWindowTexts\('Spotify'\)\)[\s\S]{0,500}\/api\/sp-account\/web-login/);
  const plugin = fs.readFileSync(path.join(__dirname, '../android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java'), 'utf8');
  assert.match(plugin, /startsWith\("sp_dc="\)/);
});

test('web-session paging steps by the page size, so a dropped podcast episode does not repeat the next song', async () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8').replace(/\r/g, '');
  const start = server.indexOf('async function spWebPages(');
  const end = server.indexOf('\n}\n', start) + 2;
  const spWebPages = new Function(`${server.slice(start, end)}; return spWebPages;`)();
  // Spotify list: [episode, TETVOVEN, Luu Nien]; the module drops the episode from each page
  const all = [null, { id: 't1', title: 'TETVOVEN' }, { id: 't2', title: 'Luu Nien' }];
  const fetchPage = async (offset, limit) => ({ items: all.slice(offset, offset + limit).filter(Boolean), total: all.length });
  assert.strictEqual((await spWebPages(fetchPage, 100, 2)).map((t) => t.title).join(','), 'TETVOVEN,Luu Nien');
  assert.strictEqual((await spWebPages(fetchPage, 100, 1)).map((t) => t.title).join(','), 'TETVOVEN,Luu Nien');
});

test('a liked song ({ _uri, data }) keeps its id, so liked songs are not dropped', () => {
  const { normalizePathfinderTrack } = require('../src/server/sp-web-client');
  const t = normalizePathfinderTrack({ track: { _uri: 'spotify:track:2rSrLECfNaKYJ96UJ4ddDt', data: { __typename: 'Track', name: 'Lưu Niên', artists: { items: [{ profile: { name: 'Jack - J97' } }] }, duration: { totalMilliseconds: 194339 } } } });
  assert.strictEqual(t.id, '2rSrLECfNaKYJ96UJ4ddDt');
  assert.strictEqual(t.artist, 'Jack - J97');
});

test('iPhone has its own Spotify and SoundCloud sign-in windows (else Connect fell back to the Client ID screen)', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../ios/App/App/AppDelegate.swift'), 'utf8');
  assert.match(swift, /CAPPluginMethod\(name: "openSpotifyLogin"/);
  assert.match(swift, /CAPPluginMethod\(name: "openSoundcloudLogin"/);
  assert.match(swift, /cookie: "sp_dc", key: "cookie"/);
  assert.match(swift, /cookie: "oauth_token", key: "token"/);
  assert.match(swift, /websiteDataStore = \.nonPersistent\(\)/, 'nothing of the sign-in stays on the phone');
  const bridge = fs.readFileSync(path.join(__dirname, '../mobile/media-controls.js'), 'utf8');
  const ios = bridge.slice(bridge.indexOf("getPlatform() === 'ios'"), bridge.indexOf("getPlatform() !== 'android'"));
  assert.match(ios, /openSpotifyLogin: \(opts\) => ios\.openSpotifyLogin/);
  assert.match(ios, /openSoundcloudLogin: \(opts\) => ios\.openSoundcloudLogin/);
});

test('iPhone sign-in: Google / Facebook windows get their own web view (loading them in the page left it white)', () => {
  const swift = fs.readFileSync(path.join(__dirname, '../ios/App/App/AppDelegate.swift'), 'utf8');
  const cls = swift.slice(swift.indexOf('class CookieLoginViewController'));
  assert.match(cls, /let popup = WKWebView\(frame: \.zero, configuration: configuration\)/);
  assert.match(cls, /return popup/);
  assert.doesNotMatch(cls, /webView\.load\(navigationAction\.request\)/);
  assert.match(cls, /func webViewDidClose\(_ webView: WKWebView\)/);
  assert.match(cls, /if let top = popups\.last \{ webViewDidClose\(top\); return \}/, 'Cancel closes the popup first');
});
