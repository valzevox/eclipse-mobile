// ytm-auth: mobile sign-in / playlist import without a working youtubei.js session (cookie dropped,
// POST browse 401) must still read the account and playlists from the cookie-carrying GET pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'youtubei.js') {
    return { Innertube: { create: async () => ({
      session: { logged_in: false },
      account: { getInfo: async () => { throw new Error('loggedOut'); } },
      getLibrary: async () => { throw new Error('Page contents not found'); },
      music: { getLibrary: async () => { throw new Error('Page contents not found'); } },
      getPlaylist: async () => { throw new Error('Page contents not found'); },
    }) } };
  }
  return origLoad.call(this, request, ...rest);
};
const YtmAuthManager = require('../ytm-auth');
Module._load = origLoad;

const COOKIE = 'SID=s1; HSID=h; SSID=ss; APISID=a; SAPISID=sap123; __Secure-3PAPISID=sap123';
const page = (data, loggedIn = true) => `<html><script>ytcfg.set({"LOGGED_IN":${loggedIn},"DATASYNC_ID":"gaia42||"});</script>`
  + `<script>window.foo = "ytInitialData";</script><script nonce="x">var ytInitialData = ${JSON.stringify(data)};</script></html>`;
const feed = { contents: { items: [
  { lockupViewModel: { contentId: 'PLprivate1', contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST', metadata: { lockupMetadataViewModel: { title: { content: 'Riêng tư </script> mix' } } } } },
  { gridPlaylistRenderer: { playlistId: 'PLunlisted2', title: { runs: [{ text: 'Unlisted' }] } } },
] } };
const plPage = { contents: [{ playlistVideoRenderer: { videoId: 'vid1', title: { runs: [{ text: 'Song 1' }] }, shortBylineText: { runs: [{ text: 'Artist' }] }, lengthSeconds: '200' } }] };

function setup(routes) {
  const calls = [];
  globalThis.EclipseNative = { fetchWithCookie: async (opts) => {
    calls.push(opts);
    for (const [re, fn] of routes) if (re.test(opts.url)) return fn(opts);
    return { status: 404, body: '' };
  } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytm-'));
  return { mgr: new YtmAuthManager(dir), calls };
}

const routes = (loggedIn = true) => [
  [/getAccountSwitcherEndpoint/, () => ({ status: 200, body: `)]}'\n${JSON.stringify({ data: { actions: [{ accountItem: { isSelected: true, accountName: { simpleText: 'Nam Trần' }, channelHandle: { simpleText: '@nam' }, accountPhoto: { thumbnails: [{ url: 'https://a/p.jpg' }] } } }] } })}` })],
  [/youtubei\/v1\//, () => ({ status: 401, body: '{"error":{"code":401,"status":"UNAUTHENTICATED"}}' })],
  [/feed\/playlists/, () => ({ status: 200, body: page(feed, loggedIn) })],
  [/playlist\?list=/, () => ({ status: 200, body: page(plPage) })],
];

test('sign-in reads the account name from the account switcher instead of "YouTube User"', async () => {
  const { mgr, calls } = setup(routes());
  await mgr.init();
  const acc = await mgr.addAccountFromCookie(COOKIE);
  assert.equal(acc.name, 'Nam Trần');
  assert.equal(acc.handle, '@nam');
  assert.equal(acc.id, 'user_gaia42');
  assert.ok(calls.every((c) => c.headers.Cookie === COOKIE));
});

test('a newly signed-in account becomes the active one', async () => {
  const { mgr } = setup(routes());
  await mgr.init();
  mgr.accounts.push({ id: 'old', name: 'Old', cookie: 'SAPISID=old', isDefault: true });
  await mgr.addAccountFromCookie(COOKIE);
  assert.equal(mgr.getActiveAccount().name, 'Nam Trần');
  assert.equal(mgr.accounts.filter((a) => a.isDefault).length, 1);
});

test('library falls back to /feed/playlists after a 401 and imports private/unlisted playlists with tracks', async () => {
  const { mgr } = setup(routes());
  await mgr.init();
  await mgr.addAccountFromCookie(COOKIE);
  const lib = await mgr.getUserLibrary();
  assert.equal(lib.success, true);
  assert.deepEqual(lib.playlists.map((p) => p.id), ['PLprivate1', 'PLunlisted2']);
  assert.equal(lib.playlists[0].title, 'Riêng tư </script> mix');
  assert.equal(lib.playlists[0].tracks[0].id, 'vid1');
  assert.equal(lib.playlists[0].tracks[0].duration, 200);
});

test('an expired cookie is reported instead of "no playlists"', async () => {
  const r = routes(false);
  r[0] = [/getAccountSwitcherEndpoint/, () => ({ status: 200, body: ')]}\'\n{}' })];
  const { mgr } = setup(r);
  await mgr.init();
  await assert.rejects(mgr.addAccountFromCookie(COOKIE), /không hợp lệ/);
  mgr.accounts.push({ id: 'x', name: 'X', cookie: COOKIE, isDefault: true });
  const lib = await mgr.getUserLibrary();
  assert.equal(lib.success, false);
});

test('SAPISIDHASH header carries the 1P/3P variants', () => {
  const { mgr } = setup([]);
  const h = mgr._buildSapisidAuthHeader(COOKIE + '; __Secure-1PAPISID=p1');
  assert.match(h, /^SAPISIDHASH \d+_[0-9a-f]{40} SAPISID1PHASH \d+_[0-9a-f]{40} SAPISID3PHASH \d+_[0-9a-f]{40}$/);
});

test('_extractJsonAfter skips non-assignment mentions and decodes the \\x7b string form', () => {
  const { mgr } = setup([]);
  assert.deepEqual(mgr._extractJsonAfter('x = "ytInitialData"; var ytInitialData = {"a":"}"};', 'ytInitialData'), { a: '}' });
  assert.deepEqual(mgr._extractJsonAfter("initialData.push({data: '\\x7b\\x22a\\x22:1\\x7d'}); ytInitialData = '\\x7b\\x22b\\x22:2\\x7d';", 'ytInitialData'), { b: 2 });
});

test('lists YouTube fills by itself (mixes, Liked, Watch later, albums) are not synced, own playlists are', async () => {
  const { mgr } = setup(routes());
  await mgr.init();
  await mgr.addAccountFromCookie(COOKIE);
  mgr.getActiveClient = async () => ({
    getLibrary: async () => ({ playlists: ['LL', 'WL', 'PLmine'].map((id) => ({ id, title: id })) }),
    music: { getLibrary: async () => ({ playlists: ['LM', 'SE', 'RDTMAK5uy_supermix', 'RDCLAK5uy_top', 'OLAK5uy_album', 'PLmine2'].map((id) => ({ id, title: id })) }) },
  });
  mgr._getPlaylistTracks = async () => [{ id: 'v1', title: 't' }];
  const lib = await mgr.getUserLibrary();
  assert.equal(lib.success, true);
  assert.deepEqual(lib.playlists.map((p) => p.id), ['PLmine', 'PLmine2']);
});

test('the app sync skips those lists too', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app.js'), 'utf8');
  const i = src.indexOf('function syncYoutubePlaylists(');
  const body = src.slice(i, src.indexOf('window.eclipseSyncYoutubePlaylists', i));
  assert.match(body, /if \(isAutoList\(pl\.id\)\) continue;/);
});

const row = (id) => ({ playlistVideoRenderer: { videoId: id, title: { runs: [{ text: id }] }, shortBylineText: { runs: [{ text: 'A' }] }, lengthSeconds: '200' } });
const suggestion = (id) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { title: { content: id } } } } });

test('a playlist page: its own songs are read, the "Recommended" videos below them are not', () => {
  const { mgr } = setup([]);
  const pageData = { contents: { sectionListRenderer: { contents: [
    { itemSectionRenderer: { contents: [{ playlistVideoListRenderer: { contents: [row('own1'), row('own2'), { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'MORE_OWN' } } } }] } }] } },
    { itemSectionRenderer: { contents: [{ shelfRenderer: { title: { simpleText: 'Recommended' }, content: { items: [suggestion('sug1'), suggestion('sug2')] } } },
      { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'MORE_SUGGESTIONS' } } } }] } },
  ] } } };
  const out = [];
  mgr._collectTracksFrom(pageData, new Set(), out, '');
  assert.deepEqual(out.map((t) => t.id), ['own1', 'own2']);
  assert.equal(mgr._findContinuation(pageData), 'MORE_OWN');
});

test('a continuation that brings suggestions adds nothing and its token is not followed', () => {
  const { mgr } = setup([]);
  const own = { onResponseReceivedActions: [{ appendContinuationItemsAction: { targetId: 'pl-video-list', continuationItems: [row('own3'), suggestion('own4')] } }] };
  const sug = { onResponseReceivedActions: [{ appendContinuationItemsAction: { targetId: 'browse-feedrecommended', continuationItems: [suggestion('sug3'),
    { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'MORE_SUGGESTIONS' } } } }] } }] };
  const out = [];
  mgr._collectTracksFrom(own, new Set(), out, '');
  mgr._collectTracksFrom(sug, new Set(), out, '');
  assert.deepEqual(out.map((t) => t.id), ['own3', 'own4']);
  assert.equal(mgr._findContinuation(sug), null);
});

test('youtubei.js playlists: suggested items (other types) are skipped and an empty page ends the reading', async () => {
  const { mgr } = setup([]);
  let pages = 0;
  const page2 = { items: [{ type: 'CompactVideo', id: 'sugX', title: 'x' }], has_continuation: true, getContinuation: async () => { pages++; return page2; } };
  const page1 = { items: [{ type: 'PlaylistVideo', id: 'own1', title: { text: 'a' }, author: { name: 'A' }, duration: { seconds: 10 } }, { type: 'LockupView', id: 'sugY' }], has_continuation: true, getContinuation: async () => { pages++; return page2; } };
  const tracks = await mgr._getPlaylistTracks({ getPlaylist: async () => page1 }, { id: 'PLx' }, '');
  assert.deepEqual(tracks.map((t) => t.id), ['own1']);
  assert.equal(pages, 1);
});
