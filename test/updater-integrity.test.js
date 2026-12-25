// test/updater-integrity.test.js
// Fail-closed integrity & error-handling regression tests for Android/mobile updater stack.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const JAVA_DIR = 'android/app/src/main/java/io/github/cloverscripts/muriel';

test('AppUpdater.java fails closed on missing/invalid sha512 in start(), download(), and install()', () => {
  const src = read(`${JAVA_DIR}/AppUpdater.java`);

  // Strict Base64 SHA-512 validator (64 decoded bytes + round-trip)
  assert.match(src, /static boolean isValidSha512Base64\(String value\)/);
  assert.match(src, /decoded\.length == 64/);

  // start() rejects missing/invalid sha512, non-https URL, and size <= 0
  const startBody = src.slice(src.indexOf('static synchronized void start('), src.indexOf('private static void failStart('));
  assert.match(startBody, /if \(url == null \|\| !url\.startsWith\("https:\/\/"\)\)/);
  assert.match(startBody, /if \(size <= 0\)/);
  assert.match(startBody, /if \(!isValidSha512Base64\(expectedSha512\)\)/);
  assert.match(startBody, /failStart\(app, ver, "missing sha512"\)/);

  // download() fails closed on missing/invalid sha512 (deletes .part, throws SecurityException)
  const dlBody = src.slice(src.indexOf('private static void download('), src.indexOf('static boolean resumeAppends('));
  assert.match(dlBody, /if \(sha512 == null \|\| sha512\.trim\(\)\.isEmpty\(\) \|\| !isValidSha512Base64\(sha512\)\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("missing sha512"\);/);
  assert.match(dlBody, /if \(!sha512\.equals\(sha512Base64\(part\)\)\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("sha512 mismatch"\);/);

  // install() fails closed on missing/invalid sha512 (deletes cached APK, clears ready_version, throws SecurityException)
  const installBody = src.slice(src.indexOf('static void install('), src.indexOf('static Intent installIntent('));
  assert.match(installBody, /if \(expected == null \|\| expected\.trim\(\)\.isEmpty\(\) \|\| !isValidSha512Base64\(expected\)\)[\s\S]*?f\.delete\(\);[\s\S]*?putString\("ready_version", ""\)\.commit\(\);[\s\S]*?throw new SecurityException\("missing sha512"\);/);
  assert.match(installBody, /if \(!expected\.equals\(sha512Base64\(f\)\)\)[\s\S]*?f\.delete\(\);[\s\S]*?throw new SecurityException\("sha512 mismatch"\);/);
});

test('AppUpdater.java enforces HTTPS (including redirects), validates Content-Range on 206, and keeps verifyApk checks', () => {
  const src = read(`${JAVA_DIR}/AppUpdater.java`);
  const dlBody = src.slice(src.indexOf('private static void download('), src.indexOf('static boolean resumeAppends('));

  // HTTPS-only initial URL and redirect hops
  assert.match(dlBody, /if \(urlString == null \|\| !urlString\.startsWith\("https:\/\/"\)\)[\s\S]*?throw new SecurityException\("https url required"\);/);
  assert.match(dlBody, /setInstanceFollowRedirects\(false\)/);
  assert.match(dlBody, /if \(!"https"\.equalsIgnoreCase\(nextUrl\.getProtocol\(\)\)\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("insecure redirect blocked"\);/);

  // Strict Content-Range validation on HTTP 206 and reset on HTTP 200
  assert.match(src, /static long\[\] parseContentRange\(String header\)/);
  assert.match(dlBody, /if \(code == 206\)[\s\S]*?parseContentRange\(contentRange\)[\s\S]*?range\[0\] != have \|\| range\[2\] != size[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("invalid Content-Range: "/);
  assert.match(dlBody, /else\s*\{\s*append = false;\s*have = 0;/);

  // verifyApk invariants preserved
  const verifyBody = src.slice(src.indexOf('static void verifyApk('), src.indexOf('private static Signature[] signers('));
  assert.match(verifyBody, /!pkg\.equals\(archive\.packageName\)/);
  assert.match(verifyBody, /next <= cur/);
  assert.match(verifyBody, /!sameSigner\(signers\(current\), signers\(archive\)\)/);
});

test('MediaControlsPlugin.java cannot bypass sha512 via downloadAndInstall and validates startUpdate/installApk inputs', () => {
  const src = read(`${JAVA_DIR}/MediaControlsPlugin.java`);

  // Legacy downloadAndInstall must stay removed (or fail-closed if ever reintroduced)
  assert.doesNotMatch(src, /public void downloadAndInstall\s*\(/, 'downloadAndInstall must not exist to bypass AppUpdater');

  // startUpdate validates https URL, sha512, and size > 0
  const startUpdateBody = src.slice(src.indexOf('public void startUpdate('), src.indexOf('public void installApk('));
  assert.match(startUpdateBody, /!url\.startsWith\("https:\/\/"\)/);
  assert.match(startUpdateBody, /!AppUpdater\.isValidSha512Base64\(sha512\)/);
  assert.match(startUpdateBody, /size == null \|\| size\.isNaN\(\) \|\| size\.isInfinite\(\) \|\| size\.longValue\(\) <= 0/);
  assert.match(startUpdateBody, /AppUpdater\.start\(getContext\(\), url, sha512\.trim\(\), call\.getString\("version", "0"\), size\.longValue\(\)\)/);

  // installApk also enforces sha512 integrity gate
  const installApkBody = src.slice(src.indexOf('public void installApk('), src.indexOf('public void installApk(') + 1800);
  assert.match(installApkBody, /!AppUpdater\.isValidSha512Base64\(sha512\)/);
  assert.match(installApkBody, /INTEGRITY_REQUIRED: use startUpdate with sha512/);
});

test('mobile/media-controls.js passes { url, sha512, version, size } intact and never redirects to location.href on install failure', async () => {
  const src = read('mobile/media-controls.js');
  assert.doesNotMatch(src, /installApk[\s\S]*?location\.href/);

  const calls = [];
  const securityErr = new Error('INTEGRITY_REQUIRED: use startUpdate with sha512');
  const fakePlugin = {
    update: async () => {},
    startUpdate: async (arg) => { calls.push({ method: 'startUpdate', arg }); return { state: 'downloading' }; },
    installApk: async (arg) => { calls.push({ method: 'installApk', arg }); throw securityErr; },
    addListener: () => {},
  };

  const origLoad = Module._load;
  const origWindow = global.window;
  const origLocalStorage = global.localStorage;
  const origDocument = global.document;
  const locationObj = { href: 'http://localhost/' };

  try {
    global.window = { location: locationObj, addEventListener: () => {} };
    global.localStorage = { getItem: () => null, setItem: () => {} };
    global.document = { hidden: false, addEventListener: () => {}, removeEventListener: () => {} };
    Module._load = function (request, parent, isMain) {
      if (request === '@capacitor/core') {
        return { Capacitor: { getPlatform: () => 'android' }, registerPlugin: () => fakePlugin };
      }
      return origLoad.apply(this, arguments);
    };

    const mcPath = path.join(ROOT, 'mobile', 'media-controls.js');
    delete require.cache[mcPath];
    require(mcPath)();

    const expectedOpts = {
      url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
      sha512: 'A'.repeat(86) + '==',
      version: '1.3.0',
      size: 8123456,
    };
    await global.window.EclipseNative.updater.start(expectedOpts);
    assert.deepEqual(calls[0], { method: 'startUpdate', arg: expectedOpts });

    await assert.rejects(
      () => global.window.EclipseNative.installApk('/data/cache/update.apk', { sha512: '' }),
      /INTEGRITY_REQUIRED/
    );
    assert.equal(locationObj.href, 'http://localhost/', 'installApk failure must never redirect location.href');
  } finally {
    Module._load = origLoad;
    if (origWindow === undefined) delete global.window; else global.window = origWindow;
    if (origLocalStorage === undefined) delete global.localStorage; else global.localStorage = origLocalStorage;
    if (origDocument === undefined) delete global.document; else global.document = origDocument;
  }
});

test('src/renderer/ui/update-notifier.js preserves Vietnamese localization, propagates size, reads minSupportedVersion || minSupported, avoids &bull; in textContent, and shows inline Retry without openExternal fallback', () => {
  const src = read('src/renderer/ui/update-notifier.js');

  // Every packages branch in selectPackageForEnvironment propagates size: ...
  const selectBody = src.slice(src.indexOf('function selectPackageForEnvironment('), src.indexOf('const store ='));
  assert.match(selectBody, /if \(pkgs\[flavor\] && pkgs\[flavor\]\.url\)[\s\S]*?size:\s*entry\.size \|\| 0/);
  assert.match(selectBody, /if \(entry && entry\.packageName && entry\.packageName === pkgName && entry\.url\)[\s\S]*?size:\s*entry\.size \|\| 0/);
  assert.match(selectBody, /if \(pkgs\.standard && pkgs\.standard\.url\)[\s\S]*?size:\s*pkgs\.standard\.size \|\| 0/);

  // minSupportedVersion || minSupported check
  assert.match(src, /const minSupported = manifest\.minSupportedVersion \|\| manifest\.minSupported;/);

  // Original Vietnamese strings preserved (P2-A) and Unicode bullet used instead of &bull;
  assert.ok(src.includes('Cảnh Báo Thu Hồi Bản Phát Hành'));
  assert.ok(src.includes('Cảnh Báo Phiên Bản Lỗi'));
  assert.ok(src.includes('Cập Nhật Bản Vá Ngay'));
  assert.ok(src.includes('Bắt Buộc Cập Nhật'));
  assert.ok(src.includes('Cập Nhật Ngay'));
  assert.ok(src.includes('Đã Hiểu'));
  assert.ok(src.includes("v.busy ? 'Ẩn' : 'Later'"));
  assert.ok(src.includes("sẵn sàng để cài"));
  assert.ok(src.includes('Bản vá đang được chuẩn bị'));
  assert.ok(src.includes('bị thu hồi'));
  assert.ok(src.includes('hết hạn hỗ trợ'));
  assert.ok(src.includes('Cập nhật thành công v'));
  assert.ok(src.includes("• Checks for updates automatically"));

  // No HTML entity &bull; passed via setStatus/textContent
  const setStatusCalls = [...src.matchAll(/setStatus\(([^;]+)\)/g)].map((m) => m[1]);
  assert.ok(setStatusCalls.length > 0);
  for (const args of setStatusCalls) {
    assert.doesNotMatch(args, /&bull;/, `setStatus must not pass &bull; to textContent: ${args}`);
  }
  assert.doesNotMatch(src, /textContent\s*=\s*[^;\n]*&bull;/, 'textContent must not receive literal &bull;');

  // Blocked and mandatory modals carry sha512 and size
  const checkStart = src.indexOf('async function check(');
  const checkBody = src.slice(checkStart, src.indexOf('if (checkBtn)', checkStart));
  assert.match(checkBody, /if \(isCurrentBlocked\)[\s\S]*?sha512:\s*pkg\.sha512[\s\S]*?size:\s*pkg\.size \|\| 0[\s\S]*?isBlocked:\s*true/);
  assert.match(checkBody, /if \(minSupported && isNewerVer\(minSupported, CURRENT_VER\)\)[\s\S]*?sha512:\s*pkg\.sha512[\s\S]*?size:\s*pkg\.size \|\| 0[\s\S]*?isMandatory:\s*true/);

  // Inline error + localized Retry button ('Thử lại') on failed state; no openExternal fallback inside native update flow
  const nativeSection = src.slice(src.indexOf('// ---- Android native update flow'), src.indexOf("const statusEl = document.getElementById('update-status')"));
  assert.match(nativeSection, /st\.state === 'failed'[\s\S]*?u\.goBtn\.textContent = 'Thử lại'/);
  assert.match(nativeSection, /u\.goBtn\.disabled = false;/);
  assert.match(nativeSection, /if \(u\.statusTxt\) u\.statusTxt\.textContent = msg;/);
  assert.match(nativeSection, /PERMISSION_NEEDED[\s\S]*?Cài ứng dụng không rõ nguồn/);
  assert.match(nativeSection, /PLAYBACK_ACTIVE[\s\S]*?tạm dừng phát nhạc/);
  assert.match(nativeSection, /Cập nhật thất bại: /);
  assert.doesNotMatch(nativeSection, /openExternal/, 'Native APK update failures must never fall back to openExternal');
});
