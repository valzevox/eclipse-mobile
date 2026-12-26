const test = require('node:test');
const assert = require('node:assert/strict');
const { ScAccount, tokenFrom, toTrack } = require('../src/server/sc-account');

const TOKEN = '2-123456-987654321-AbCdEfGhIjKlMn';

function fakeFetch(routes, calls) {
  return async (url, init) => {
    calls.push({ url, auth: init && init.headers && init.headers.Authorization });
    const u = new URL(url);
    const key = u.pathname + (u.searchParams.get('page') ? `#${u.searchParams.get('page')}` : '');
    const r = routes[key];
    if (typeof r === 'function') return r(u);
    if (!r) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => r };
  };
}

test('tokenFrom reads a bare token, a cookie header and an OAuth header', () => {
  assert.equal(tokenFrom(TOKEN), TOKEN);
  assert.equal(tokenFrom(`sc_anonymous_id=abc; oauth_token=${TOKEN}; foo=bar`), TOKEN);
  assert.equal(tokenFrom(`Authorization: OAuth ${TOKEN}`), TOKEN);
  assert.equal(tokenFrom('short'), null);
  assert.equal(tokenFrom('has spaces in it but long enough'), null);
  assert.equal(tokenFrom(null), null);
});

test('toTrack maps a SoundCloud track to the app shape with a big cover', () => {
  const t = toTrack({ id: 5, kind: 'track', title: 'Song', duration: 185400, artwork_url: 'https://i1.sndcdn.com/a-large.jpg', permalink_url: 'https://soundcloud.com/u/song', user: { username: 'Ann' } });
  assert.deepEqual(t, { id: '5', title: 'Song', artist: 'Ann', duration: 185, thumbnail: 'https://i1.sndcdn.com/a-t500x500.jpg', url: 'https://soundcloud.com/u/song', platform: 'soundcloud', isCached: false });
  assert.equal(toTrack({ id: 6, kind: 'playlist' }), null);
});

test('library follows next_href, sends the token and the client_id, and sorts lists', async () => {
  const calls = [];
  const routes = {
    '/me': { id: 42, username: 'minh', avatar_url: 'https://i1.sndcdn.com/av-large.jpg' },
    '/users/42/track_likes': { collection: [{ track: { id: 1, title: 'A', user: { username: 'x' } } }], next_href: 'https://api-v2.soundcloud.com/users/42/track_likes?page=2&limit=50' },
    '/users/42/track_likes#2': { collection: [{ track: { id: 2, title: 'B', user: { username: 'y' } } }], next_href: null },
    '/users/42/playlists_without_albums': { collection: [{ id: 9, title: 'Chill', track_count: 12, user: { username: 'minh' } }] },
    '/users/42/albums': { collection: [{ playlist: { id: 10, title: 'LP', track_count: 8, user: { username: 'band' } } }] },
    '/me/play-history/tracks': { collection: [{ played_at: 1, track: { id: 3, title: 'C', user: { username: 'z' } } }] }
  };
  const acc = new ScAccount({ fetch: fakeFetch(routes, calls), clientId: async () => 'CID123' });
  const lib = await acc.library(TOKEN);
  assert.equal(lib.me.id, '42');
  assert.deepEqual(lib.likes.map((t) => t.title), ['A', 'B']);
  assert.deepEqual(lib.history.map((t) => t.title), ['C']);
  assert.equal(lib.playlists[0].remoteId, 'sc:playlist:9');
  assert.equal(lib.playlists[0].count, 12);
  assert.equal(lib.albums[0].remoteId, 'sc:album:10');
  assert.ok(calls.every((c) => c.auth === `OAuth ${TOKEN}`));
  assert.ok(calls.every((c) => new URL(c.url).searchParams.get('client_id') === 'CID123'));
});

test('a 401 retries once with a fresh client_id, the second 401 means the sign-in ended', async () => {
  let resets = 0;
  const acc = new ScAccount({ fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }), clientId: async () => 'C', resetClientId: () => { resets++; } });
  await assert.rejects(acc.me(TOKEN), (e) => e.code === 'AUTH');
  assert.equal(resets, 1);
});

test('next_href pointing elsewhere is refused', async () => {
  const routes = { '/users/1/track_likes': { collection: [], next_href: 'https://evil.example/steal' } };
  const acc = new ScAccount({ fetch: fakeFetch(routes, []), clientId: async () => 'C' });
  await assert.rejects(acc.likes(TOKEN, '1'), /Unexpected SoundCloud address/);
});

test('listTracks fills in songs that came without data, in order', async () => {
  const routes = {
    '/playlists/9': { id: 9, title: 'Chill', is_album: false, tracks: [{ id: 1, title: 'A', user: { username: 'x' } }, { id: 2 }, { id: 3 }] },
    '/tracks': () => ({ ok: true, status: 200, json: async () => [{ id: 3, title: 'C', user: { username: 'z' } }, { id: 2, title: 'B', user: { username: 'y' } }] })
  };
  const acc = new ScAccount({ fetch: fakeFetch(routes, []), clientId: async () => 'C' });
  const list = await acc.listTracks(TOKEN, '9');
  assert.deepEqual(list.tracks.map((t) => t.title), ['A', 'B', 'C']);
  assert.equal(list.kind, 'playlist');
});

test('server keeps the token protected and encrypted', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');
  assert.match(src, /startsWith\('\/api\/sc-account\/'\)/);
  assert.match(src, /encrypt: \(plain\) => ytmAuth\._encryptData\(plain\)/);
  assert.match(src, /sc-accounts\.enc/);
  // every /api/ route needs the server token except the two public ones
  assert.match(src, /const PUBLIC_ROUTES = new Set\(\['\/api\/spotify-callback', '\/api\/lyrics-stream'\]\)/);
});

test('SoundCloud Connect never asks to paste a token (the iPhone showed that prompt)', () => {
  const page = require('fs').readFileSync(require('path').join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8');
  assert.doesNotMatch(page, /window\.prompt\(/);
  assert.match(page, /nat\.openSoundcloudLogin\(texts\)/);
});

// ---------- staying signed in: the token ends after an hour, the refresh token works once ----------
const { ScTokens, refreshFrom } = require('../src/server/sc-account');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (n, exp = 3600) => `${b64({ alg: 'x' })}.${b64({ iat: 0, exp, client_id: 'WEB', n })}.signature`;

function session(acc, answer) {
  const s = { now: 0, accs: { 1: acc }, asked: [], saved: [] };
  s.tokens = new ScTokens({
    now: () => s.now, clientId: async () => 'SCRAPED',
    find: (id) => s.accs[id] || null,
    save: (id, patch) => { s.saved.push(patch); Object.assign(s.accs[id], patch); },
    fetch: async (url, init) => {
      const q = Object.fromEntries(new URLSearchParams(init.body));
      s.asked.push({ url, method: init.method, ...q });
      return answer(s.asked.length, q);
    }
  });
  Object.assign(acc, s.tokens.issue(acc.token, acc.refresh));
  return s;
}
const gives = (n) => ({ ok: true, status: 200, json: async () => ({ access_token: jwt(n), refresh_token: `refresh-number-${n}-xxxx` }) });
const REFRESH = 'refresh-number-0-xxxx';

test('a fresh token is used as it is; near its end it is renewed once for everyone, and the next refresh token kept', async () => {
  const s = session({ token: jwt(0), refresh: REFRESH }, gives);
  assert.equal(await s.tokens.token('1'), jwt(0));
  assert.equal(s.asked.length, 0);
  s.now = 56 * 60e3;
  const all = await Promise.all([s.tokens.token('1'), s.tokens.token('1'), s.tokens.token('1')]);
  assert.deepEqual(new Set(all), new Set([jwt(1)]));
  assert.deepEqual(s.asked, [{ url: 'https://secure.soundcloud.com/oauth/token', method: 'POST', client_id: 'WEB', grant_type: 'refresh_token', refresh_token: REFRESH }]);
  assert.equal(s.accs[1].refresh, 'refresh-number-1-xxxx');
  s.now += 56 * 60e3;
  assert.equal(await s.tokens.token('1'), jwt(2));
  assert.equal(s.asked[1].refresh_token, 'refresh-number-1-xxxx');
});

test('a wrong clock on the phone does not renew before every request', async () => {
  const s = session({ token: jwt(0), refresh: REFRESH }, gives);
  s.now = 9e12;
  await s.tokens.token('1');
  await s.tokens.token('1');
  assert.equal(s.asked.length, 1);
});

test('a refused token is renewed and the request asked again; the "expired" mark goes', async () => {
  const s = session({ token: jwt(0), refresh: REFRESH, expired: true }, gives);
  const used = [];
  const out = await s.tokens.run('1', async (t) => { used.push(t); if (t === jwt(0)) throw Object.assign(new Error('x'), { code: 'AUTH' }); return 'songs'; });
  assert.equal(out, 'songs');
  assert.deepEqual(used, [jwt(0), jwt(1)]);
  assert.equal(s.accs[1].expired, undefined);
});

test('only a plain "no" ends the sign-in: a busy server or no network keeps the refresh token', async () => {
  for (const [answer, code] of [[() => ({ ok: false, status: 400 }), 'AUTH'], [() => ({ ok: false, status: 401 }), 'AUTH'], [() => ({ ok: false, status: 503 }), undefined], [() => ({ ok: false, status: 403 }), undefined], [() => { throw new Error('offline'); }, undefined]]) {
    const s = session({ token: jwt(0), refresh: REFRESH }, answer);
    s.now = 2 * 3600e3;
    await assert.rejects(s.tokens.token('1'), (e) => e.code === code);
    assert.equal(s.accs[1].refresh, REFRESH);
    assert.equal(s.saved.length, 0);
  }
});

test('an account saved before this has no refresh token: SoundCloud decides, then "sign in again"', async () => {
  const s = session({ token: jwt(0) }, gives);
  s.now = 2 * 3600e3;
  assert.equal(await s.tokens.token('1'), jwt(0));
  await assert.rejects(s.tokens.run('1', async () => { throw Object.assign(new Error('x'), { code: 'AUTH' }); }), (e) => e.code === 'AUTH');
  assert.equal(s.asked.length, 0);
  assert.equal(s.tokens.issue(TOKEN, '').until, undefined, 'an old token has no end');
  assert.equal(refreshFrom('a b'), '');
});

test('both sign-in windows hand the refresh token over, and the page passes it on', () => {
  const read = (p) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');
  assert.match(read('android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java'), /startsWith\("oauth_refresh_token="\)[\s\S]{0,700}ret\.put\("refresh", refresh\)/);
  const swift = read('ios/App/App/AppDelegate.swift');
  assert.match(swift, /also: "oauth_refresh_token", cookie: "oauth_token"/);
  assert.match(swift, /result\["refresh"\] = second\?\.value/);
  assert.match(read('src/renderer/modules/accounts.js'), /JSON\.stringify\(\{ token, refresh: r\.refresh \|\| '' \}\)/);
  assert.match(read('src/server/server.js'), /scTokens\.issue\(token, scRefreshFrom\(payload\.refresh\)\)/);
});
