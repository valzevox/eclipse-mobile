// Some internet providers reset every connection to soundcloud.com: the sign-in window stayed white with nothing
// to press, and closing it said "Sign-in cancelled". It must say why, offer another try, and the page must say so too.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const JAVA = 'android/app/src/main/java/io/github/cloverscripts/muriel/';

function connect(answer) {
  const src = read('src/renderer/modules/accounts.js');
  const from = src.indexOf('function signInWindowTexts(');
  const code = src.slice(from, src.indexOf('\nconst ACCOUNT_ROUTES', from));
  const toasts = [];
  const asked = [];
  const calls = [];
  const ctx = {
    Tm: require('./helpers/i18n-stub').Tf,
    window: { EclipseNative: { openSoundcloudLogin: async (o) => { asked.push(o); return answer; }, openSpotifyLogin: async (o) => { asked.push(o); return answer; } } },
    accountsApi: async (url) => { calls.push(url); return { success: true, me: { name: 'Ann' } }; },
    eclipseShowToast: (text, kind) => toasts.push({ text, kind }),
    refreshAccountsOverview: async () => {}, accountsStatus: () => ({ connected: false }), openAccountsPicker() {}, renderAccountsHome() {}
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { run: (key) => ctx.connectAccount(key), toasts, asked, calls };
}

for (const [key, name] of [['soundcloud', 'SoundCloud'], ['spotify', 'Spotify']]) {
  test(`${name}: closing a window whose page could not be reached says why, not "cancelled"`, async () => {
    const c = connect({ success: false, cancelled: true, unreachable: true, error: 'Sign-in cancelled' });
    await c.run(key);
    assert.match(c.toasts[0].text, new RegExp(`^${name} can't be reached on this network`));
    assert.equal(c.toasts[0].kind, 'error');
    assert.equal(c.calls.length, 0);
    assert.match(c.asked[0].blocked, new RegExp(`^${name} can't be reached`));
    assert.equal(c.asked[0].retry, 'Try again');
  });
}

test('a window closed by the user is still "cancelled", and a sign-in still connects', async () => {
  const c = connect({ success: false, cancelled: true, unreachable: false });
  await c.run('soundcloud');
  assert.equal(c.toasts[0].text, 'Sign-in cancelled');
  const ok = connect({ success: true, token: 'x' });
  await ok.run('soundcloud');
  assert.deepEqual(ok.calls, ['/api/sc-account/login']);
  assert.equal(ok.toasts[0].text, 'SoundCloud connected: Ann');
});

test('the words of the window are in the fixed Vietnamese table', () => {
  const i18n = read('src/renderer/ui/i18n.js');
  assert.match(i18n, /"\{0\} can't be reached on this network\.[^"]+": 'Mạng này không vào được \{0\}/);
});

test('Android: a failed page load covers the window with the reason and Try again', () => {
  const plugin = read(`${JAVA}MediaControlsPlugin.java`);
  const sc = plugin.slice(plugin.indexOf('void openSoundcloudLogin('), plugin.indexOf('void openSpotifyLogin('));
  assert.match(sc, /onReceivedError[\s\S]{0,200}isForMainFrame\(\)\) notice\.unreachable\(\)/);
  assert.match(sc, /root\.addView\(notice\.view\(\)\)/);
  assert.match(sc, /ret\.put\("unreachable", notice\.isFailed\(\)\)/);
  assert.match(sc, /setOnDismissListener[\s\S]{0,120}notice\.close\(\)/, 'its timers stop with the window');
  assert.match(read(`${JAVA}LoginNotice.java`), /setOrientation\(LinearLayout\.VERTICAL\);\s*problem\.setVisibility\(View\.GONE\)/, 'no error text while the page still loads');
  // WebView shows its own error page after onReceivedError: that must not take the notice away
  assert.match(read(`${JAVA}LoginNotice.java`), /void pageVisible\(\) \{\s*if \(closed \|\| failed\) return;/);
});

test('iPhone: a failed page load does the same, a cancelled redirect does not', () => {
  const swift = read('ios/App/App/AppDelegate.swift');
  const cls = swift.slice(swift.indexOf('class CookieLoginViewController'));
  assert.match(cls, /didFailProvisionalNavigation[\s\S]{0,120}loadFailed\(webView, error\)/);
  assert.match(cls, /NSURLErrorCancelled \{ return \}/);
  assert.match(cls, /"unreachable": unreachable/);
});
