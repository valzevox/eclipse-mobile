// Import of a public Facebook video or reel: the page is read without a login and its sound plays from a direct link.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseFacebookLink, parseFacebookPage, videoIdFromUrl } = require('../src/server/facebook-video');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');

const jsonStr = (s) => JSON.stringify(s).slice(1, -1).replace(/</g, '\\u003C').replace(/\//g, '\\/');
const manifest = (id, host = 'video.x.fna.fbcdn.net') => `<MPD mediaPresentationDuration="PT1M3.96S"><Period>
<AdaptationSet contentType="video"><Representation id="v" bandwidth="900000" mimeType="video/mp4"><BaseURL>https://${host}/${id}-video.mp4?a=1&amp;b=2</BaseURL></Representation></AdaptationSet>
<AdaptationSet contentType="audio"><Representation id="a1" bandwidth="39199" mimeType="audio/mp4"><BaseURL>https://${host}/${id}-low.mp4?a=1&amp;oe=6B268BF0</BaseURL></Representation>
<Representation id="a2" bandwidth="96000" mimeType="audio/mp4"><BaseURL>https://${host}/${id}-high.mp4?a=1&amp;oe=6B268BF0</BaseURL></Representation></AdaptationSet></Period></MPD>`;
const player = (id, mpd = manifest(id)) => `{"dash_manifest_xml_string":${mpd ? `"${jsonStr(mpd)}"` : 'null'},"dash_manifest_url":"https:\\/\\/www.facebook.com\\/dash_mpd_debug.mpd?v=${id}&dummy=.mpd","browser_native_sd_url":"https:\\/\\/video.x.fna.fbcdn.net\\/${id}-sd.mp4?x=1","browser_native_hd_url":null}`;
const page = (id, body) => `<html><head>
<meta property="og:title" content="64K views &#xb7; 1.4K reactions | B&#xe0;i h&#xe1;t hay #fyp | K&#xea;nh Nh&#x1ea1;c" />
<meta property="og:description" content="B&#xe0;i h&#xe1;t hay &amp; bu&#x1ed3;n #fyp #music&#10;d&#xf2;ng hai" />
<meta property="og:url" content="https://www.facebook.com/61595249727422/videos/bai-hat/${id}/" />
<meta property="og:image" content="https://scontent.x.fna.fbcdn.net/t.jpg?a=1&amp;b=2" /></head>${body}</html>`;

test('reads title, author, length, picture and the best sound-only link', () => {
  const t = parseFacebookPage(page('1131797539460033', player('1131797539460033')), '');
  assert.deepStrictEqual(t, {
    id: '1131797539460033', title: 'Bài hát hay & buồn', artist: 'Kênh Nhạc', duration: 64,
    thumbnail: 'https://scontent.xx.fbcdn.net/t.jpg?a=1&b=2',
    streamUrl: 'https://video.xx.fbcdn.net/1131797539460033-high.mp4?a=1&oe=6B268BF0',
    url: 'https://www.facebook.com/watch/?v=1131797539460033',
  });
});

test('takes the linked video, not a suggested one on the same page', () => {
  const html = page('2222222222', player('1111111111') + player('2222222222') + player('3333333333'));
  assert.match(parseFacebookPage(html, '').streamUrl, /\/2222222222-high\.mp4/);
  assert.strictEqual(parseFacebookPage(page('4444444444', player('1111111111')), ''), null);
});

test('falls back to the plain mp4, and refuses pages without a video or with a foreign media host', () => {
  assert.strictEqual(parseFacebookPage(page('5555555555', player('5555555555', null)), '').streamUrl, 'https://video.xx.fbcdn.net/5555555555-sd.mp4?x=1');
  assert.strictEqual(parseFacebookPage('<html><form id="login_form"></form></html>', ''), null);
  assert.match(parseFacebookPage(page('6666666666', player('6666666666', manifest('6666666666', 'evil.example'))), '').streamUrl, /fbcdn\.net\/6666666666-sd/);
});

test('accepts Facebook video links only', () => {
  assert.strictEqual(parseFacebookLink(' https://m.facebook.com/share/r/19B5uf2ReL/?mibextid=wwXIfr '), 'https://www.facebook.com/share/r/19B5uf2ReL/?mibextid=wwXIfr');
  assert.strictEqual(parseFacebookLink('https://fb.watch/abc123/'), 'https://fb.watch/abc123/');
  for (const bad of ['', 'x', 'https://facebook.com.evil.example/reel/1', 'https://l.facebook.com/l.php?u=http://127.0.0.1', 'file:///etc/passwd', 'https://u:p@www.facebook.com/reel/1', 'https://www.facebook.com/']) assert.strictEqual(parseFacebookLink(bad), null, bad);
  assert.strictEqual(videoIdFromUrl('https://www.facebook.com/reel/1131797539460033/?fs=e'), '1131797539460033');
  assert.strictEqual(videoIdFromUrl('https://www.facebook.com/watch/?v=1131797539460033'), '1131797539460033');
});

// ---- playing it ----
const src = read('src/renderer/modules/player.js');
const fnSrc = (head) => { const i = src.indexOf(head); assert.ok(i >= 0, head); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
function load(answer) {
  const ctx = { URL, encodeURIComponent, Date, state: { serverPort: 1, playlists: [] }, saved: 0, asked: [], Tm: (s) => s, isSameTrack: (a, b) => a.id === b.id };
  ctx.savePlaylists = () => { ctx.saved++; };
  ctx.fetch = async (u) => { ctx.asked.push(u); return { json: async () => answer }; };
  vm.createContext(ctx);
  vm.runInContext(fnSrc('function facebookLinkExpired(') + fnSrc('async function facebookStreamUrl('), ctx);
  return ctx;
}
const link = (secs) => `https://v.fbcdn.net/a.mp4?oe=${Math.floor(Date.now() / 1000 + secs).toString(16).toUpperCase()}`;

test('a valid link plays as it is; an expired or failed one is asked for again and saved', async () => {
  const fresh = { success: true, track: { streamUrl: link(400000), thumbnail: 'new.jpg' } };
  const ctx = load(fresh);
  const good = { id: 'fb_1', url: 'https://www.facebook.com/watch/?v=1', streamUrl: link(90000) };
  assert.strictEqual(await ctx.facebookStreamUrl(good, false), good.streamUrl);
  assert.strictEqual(ctx.asked.length, 0);

  const old = { ...good, streamUrl: link(-10) };
  const saved = { ...old };
  ctx.state.playlists = [{ tracks: [saved, { id: 'other', streamUrl: 'x' }] }];
  assert.strictEqual(await ctx.facebookStreamUrl(old, false), fresh.track.streamUrl);
  assert.strictEqual(saved.streamUrl, fresh.track.streamUrl);
  assert.strictEqual(ctx.state.playlists[0].tracks[1].streamUrl, 'x');
  assert.strictEqual(ctx.saved, 1);

  await ctx.facebookStreamUrl(good, true);
  assert.strictEqual(ctx.asked.length, 2);
  await assert.rejects(load({ success: false }).facebookStreamUrl(old, true));
});

test('the dialog button, the import branch and the server route are wired', () => {
  assert.match(read('src/renderer/index.html'), /btn-open-link-import" data-platform="facebook"/);
  const app = require('./helpers/app-source').readAppSource().replace(/\r\n/g, '\n');
  assert.ok(app.indexOf("isFacebookLink(url) || currentLinkImportPlatform === 'facebook'") < app.indexOf('/tiktok\\.com/i.test(url)'));
  assert.strictEqual((read('src/server/server.js').match(/'\/api\/facebook-import'/g) || []).length, 2);
  // fetch() in the WebView drops Sec-Fetch-*, and Facebook then answers 400
  assert.match(read('src/server/server.js'), /__eclipseOpenPage\(link, facebookVideo\.PAGE_HEADERS/);
  assert.match(read('mobile/bridge.js'), /__eclipseOpenPage = async[\s\S]{0,900}CapacitorHttp\.request\(/);
});
