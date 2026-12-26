// Android app update (2026-12-22). The old updater opened the installer straight from the download thread: when
// the download ended with the app in the background, Android 10+ blocked it ("Background activity launch
// blocked") and the call still resolved, so nothing happened. Reproduced on MuMu (Android 15).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { updateStep } = require('../src/renderer/ui/update-flow.js');

const javaDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel');
const updater = fs.readFileSync(path.join(javaDir, 'AppUpdater.java'), 'utf8');
const plugin = fs.readFileSync(path.join(javaDir, 'MediaControlsPlugin.java'), 'utf8');
const notifier = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'ui', 'update-notifier.js'), 'utf8');

test('no permission: explain and ask before anything else', () => {
  assert.equal(updateStep({ state: 'idle', canInstall: false }).step, 'permission');
  assert.equal(updateStep({ state: 'ready', canInstall: false }).step, 'permission');
});

test('steps follow the native state', () => {
  assert.equal(updateStep({ state: 'idle', canInstall: true }).step, 'download');
  const d = updateStep({ state: 'downloading', canInstall: true, percent: 140 });
  assert.equal(d.step, 'downloading');
  assert.equal(d.percent, 100);
  assert.equal(updateStep({ state: 'verifying', canInstall: true }).busy, true);
  assert.equal(updateStep({ state: 'ready', canInstall: true }).step, 'install');
  const f = updateStep({ state: 'failed', canInstall: true, error: 'HTTP 404' });
  assert.equal(f.step, 'download');
  assert.match(f.text, /\{0\}/, 'the reason goes in after translating');
  assert.equal(f.arg, 'HTTP 404');
});

test('the download thread never opens the installer', () => {
  const dl = updater.slice(updater.indexOf('private static void download('), updater.indexOf('static boolean resumeAppends'));
  assert.doesNotMatch(dl, /startActivity/);
  assert.match(updater, /static void install\(Context ctx\)[\s\S]*?ctx\.startActivity\(installIntent/);
  // the notification opens it through a PendingIntent (allowed from the background)
  assert.match(updater, /PendingIntent\.getActivity\(ctx, 2, installIntent/);
  assert.doesNotMatch(plugin, /public void downloadAndInstall\(/);
});

test('checks: sha512 base64, size, package, versionCode >, signer, re-hash before install', () => {
  assert.match(updater, /MessageDigest\.getInstance\("SHA-512"\)/);
  assert.match(updater, /Base64\.NO_WRAP/);
  assert.match(updater, /part\.length\(\) != size/);
  assert.match(updater, /pkg\.equals\(archive\.packageName\)/);
  assert.match(updater, /next <= cur/);
  assert.match(updater, /sameSigner\(signers\(current\), signers\(archive\)\)/);
  const inst = updater.slice(updater.indexOf('static void install('));
  assert.match(inst.slice(0, inst.indexOf('static Intent installIntent')), /sha512Base64\(f\)/);
});

test('Range resume only on 206 (Rule 12.3)', () => {
  assert.match(updater, /return have > 0 && code == 206;/);
  assert.match(updater, /new FileOutputStream\(part, append\)/);
});

test('page: no pausing music, permission flow continues on return', () => {
  assert.doesNotMatch(notifier, /audio\.pause\(\)/);
  assert.doesNotMatch(notifier, /confirm\(/);
  assert.match(notifier, /openPermission\(\)/);
  assert.match(notifier, /visibilitychange[\s\S]*?startNativeDownload\(nativeWanted\)/);
  assert.match(notifier, /persistPlaybackState\(\);\s*try \{ await upd\.install\(\)/);
});
