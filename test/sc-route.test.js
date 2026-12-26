// Some internet providers reset the connections to the SoundCloud servers near the user; its servers in other
// regions answer. A request that got no answer must be asked again through the phone's own route, and only then.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { handles, createRoute } = require('../mobile/sc-route');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const API = 'https://api-v2.soundcloud.com/me';
const answer = (text, extra = {}) => ({ status: 200, headers: { 'Content-Type': 'application/json', 'Content-Length': '3', 'Content-Encoding': 'br' }, bodyBase64: Buffer.from(text).toString('base64'), url: API, ...extra });

function setup({ direct, native, now }) {
  const calls = { direct: [], native: [] };
  const f = createRoute({
    now,
    direct: async (u, o) => { calls.direct.push(u); return direct(u, o); },
    native: async (o) => { calls.native.push(o); return native(o); }
  });
  return { f, calls };
}
const reset = () => { throw new TypeError('Failed to fetch'); };

test('only SoundCloud, only https', () => {
  for (const u of ['https://soundcloud.com/x', API, 'https://cf-media.sndcdn.com/a', 'https://playback.media-streaming.soundcloud.cloud/a']) assert.ok(handles(u), u);
  for (const u of ['http://soundcloud.com/', 'https://notsoundcloud.com/', 'https://soundcloud.com.evil.org/', 'https://youtube.com/', 'nonsense']) assert.ok(!handles(u), u);
});

test('a network that does not block it never uses the route', async () => {
  const { f, calls } = setup({ direct: async () => new Response('ok'), native: reset });
  assert.equal(await (await f(API)).text(), 'ok');
  assert.equal(calls.native.length, 0);
});

test('an answer from the site, even an error, is an answer', async () => {
  const { f, calls } = setup({ direct: async () => new Response('no', { status: 401 }), native: reset });
  assert.equal((await f(API)).status, 401);
  assert.equal(calls.native.length, 0);
});

test('blocked: asked again through the route with the same headers, and the site stays there for a while', async () => {
  let t = 0;
  const { f, calls } = setup({ direct: reset, native: async () => answer('{"a":"é"}'), now: () => t });
  const r = await f(API, { headers: { Authorization: 'OAuth x' } });
  assert.deepEqual(await r.json(), { a: 'é' });
  assert.equal(r.url, API);
  assert.equal(r.headers.get('content-encoding'), null);
  assert.equal(calls.native[0].route, true);
  assert.equal(calls.native[0].headers.Authorization, 'OAuth x');
  await f('https://soundcloud.com/');
  assert.equal(calls.direct.length, 1, 'the site and its api are blocked together');
  await f('https://cf-media.sndcdn.com/a');
  assert.equal(calls.direct.length, 2, 'a media host is learned by itself');
  t = 31 * 60e3;
  await f(API);
  assert.equal(calls.direct.length, 3, 'the ordinary way is tried again later');
});

test('binary bodies arrive whole', async () => {
  const bytes = Buffer.from([0xff, 0xfb, 0x00, 0x80, 0xc3]);
  const { f } = setup({ direct: reset, native: async () => ({ status: 206, headers: {}, bodyBase64: bytes.toString('base64') }) });
  assert.deepEqual(Buffer.from(await (await f('https://cf-hls-media.sndcdn.com/a')).arrayBuffer()), bytes);
});

test('when both fail the first reason is given; a cancelled request stops at once', async () => {
  const { f, calls } = setup({ direct: reset, native: async () => { throw new Error('route down'); } });
  await assert.rejects(f(API), /Failed to fetch/);
  const stop = new AbortController();
  const waiting = setup({ direct: () => new Promise(() => {}), native: reset });
  const p = waiting.f(API, { signal: stop.signal });
  stop.abort();
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(waiting.calls.native.length, 0);
  assert.equal(calls.native.length, 1);
});

test('the proxy on the phone leads to SoundCloud and nowhere else, on both systems', () => {
  const java = read('android/app/src/main/java/io/github/cloverscripts/muriel/RouteProxy.java');
  const swift = read('ios/App/App/RouteProxy.swift');
  for (const d of ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud']) { assert.ok(java.includes(`"${d}"`)); assert.ok(swift.includes(`"${d}"`)); }
  assert.match(java, /new ServerSocket\(0, 50, InetAddress\.getByName\("127\.0\.0\.1"\)\)/);
  assert.match(java, /!handles\(host\) \|\| !ask\[1\]\.endsWith\(":443"\)/);
  assert.match(swift, /requiredLocalEndpoint = NWEndpoint\.hostPort\(host: "127\.0\.0\.1"/);
  assert.match(swift, /target\.hasSuffix\(":443"\), RouteProxy\.handles\(/);
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.equal(project.split('RouteProxy.swift').length - 1, 6, 'the file is part of the iPhone app');
});

test('the SoundCloud sign-in windows use it, and Android stops using it when the window closes', () => {
  const plugin = read('android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java');
  const sc = plugin.slice(plugin.indexOf('void openSoundcloudLogin('), plugin.indexOf('void openSpotifyLogin('));
  assert.match(sc, /routeWebView\(\(\) -> \{ if \(loginDialog\.isShowing\(\)\) notice\.open\(\); \}\)/);
  assert.match(sc, /setOnDismissListener[\s\S]{0,160}unrouteWebView\(\)/);
  const swift = read('ios/App/App/AppDelegate.swift');
  assert.match(swift, /cookie: "oauth_token", key: "token", routed: true\)/);
  assert.match(swift, /websiteDataStore\.proxyConfigurations = \[RouteProxy\.configuration\(port: port\)\]/);
  assert.match(swift, /titleTextAttributes = \[\.foregroundColor: UIColor\.white\]/);
});

test('a POST is sent once while the network is only slow (a refresh token works a single time)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let done;
  const { f, calls } = setup({ direct: () => new Promise((r) => { done = r; }), native: async () => answer('copy') });
  const p = f('https://secure.soundcloud.com/oauth/token', { method: 'POST', body: 'a=b' });
  t.mock.timers.tick(15000);
  done(new Response('first'));
  assert.equal(await (await p).text(), 'first');
  assert.equal(calls.native.length, 0);
  const java = read('android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java');
  assert.match(java, /"content-type"\.equalsIgnoreCase\(name\)\) type = headersObj\.getString/, 'a form goes out as a form');
});
