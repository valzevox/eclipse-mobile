// Signing in must not leave the Google session in the Android WebView cookie jar: Capacitor makes that jar the cookie
// handler of every native request, so the in-app server's anonymous YouTube calls (official-audio lookup, search,
// streams) went out half signed in and the lyrics ran ahead of the music video that played instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const java = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel', 'MediaControlsPlugin.java'), 'utf8').replace(/\r\n/g, '\n');

test('the login cookie jar is emptied: at startup, after a sign-in and after a cancelled one', () => {
  assert.match(java, /private static void clearLoginCookieJar\(\) \{[\s\S]*?removeAllCookies\(/);
  const load = java.slice(java.indexOf('public void load() {'), java.indexOf('public void load() {') + 600);
  assert.match(load, /clearLoginCookieJar\(\);/, 'startup clears what an older version left behind');
  const resolveAt = java.indexOf('call.resolve(ret);', java.indexOf('ret.put("ssid", ssid);'));
  const before = java.slice(java.indexOf('ret.put("ssid", ssid);'), resolveAt);
  assert.match(before, /clearLoginCookieJar\(\);/, 'cleared once the cookie is handed to the server');
  const cancel = java.slice(java.indexOf('loginDialog.setOnCancelListener'), java.indexOf('loginDialog.setOnCancelListener') + 400);
  assert.match(cancel, /clearLoginCookieJar\(\);/, 'a half-finished sign-in is not kept either');
});

test('the native cookie handler stays on: without it the official-audio stream is refused on phones', () => {
  // CookieHandler.setDefault(null) made even signed-out phones play the music video (lyrics ran ahead)
  assert.doesNotMatch(java, /CookieHandler\.setDefault\(null\)/);
});

test('signed-in server calls send the saved account cookie themselves, not the WebView jar', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'ytm-auth.js'), 'utf8');
  assert.match(auth, /'Cookie': cookie,\s*\n\s*'Authorization': authHdr,/);
  // nothing copies the session back into the Capacitor cookie jar
  assert.doesNotMatch(auth.replace(/async _syncCapacitorCookies\([^)]*\) \{/, ''), /_syncCapacitorCookies\(/);
});
