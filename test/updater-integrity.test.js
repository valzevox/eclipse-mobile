// test/updater-integrity.test.js
// Fail-closed integrity & error-handling regression tests for Android/mobile updater stack.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const vm = require('node:vm');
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

  // HTTPS-only initial URL, redirect loop guards, missing Location, and hop cap
  assert.match(dlBody, /if \(urlString == null \|\| !urlString\.startsWith\("https:\/\/"\)\)[\s\S]*?throw new SecurityException\("https url required"\);/);
  assert.match(dlBody, /setInstanceFollowRedirects\(false\)/);
  assert.match(dlBody, /if \(location == null \|\| location\.trim\(\)\.isEmpty\(\)\)[\s\S]*?throw new SecurityException\("redirect missing Location header"\);/);
  assert.match(dlBody, /if \(hop == MAX_REDIRECTS\)[\s\S]*?throw new Exception\("too many redirects"\);/);
  assert.match(dlBody, /if \(!"https"\.equalsIgnoreCase\(nextUrl\.getProtocol\(\)\)\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("insecure redirect blocked"\);/);
  assert.match(dlBody, /conn\.getURL\(\)\.getProtocol\(\)\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("insecure redirect blocked"\);/);

  // Size validation (size <= 0 and exact post-download byte count match)
  assert.match(dlBody, /if \(size <= 0\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("invalid size"\);/);
  assert.match(dlBody, /if \(part\.length\(\) != size\)[\s\S]*?part\.delete\(\);[\s\S]*?throw new Exception\("size "/);

  // Strict Content-Range validation on HTTP 206 and reset on HTTP 200
  assert.match(dlBody, /if \(code != 200 && code != 206\) throw new Exception\("HTTP " \+ code\);/);
  assert.match(src, /static long\[\] parseContentRange\(String header\)/);
  assert.match(dlBody, /if \(code == 206\)[\s\S]*?parseContentRange\(contentRange\)[\s\S]*?range\[0\] != have \|\| range\[2\] != size[\s\S]*?part\.delete\(\);[\s\S]*?throw new SecurityException\("invalid Content-Range: "/);
  assert.match(dlBody, /else\s*\{\s*append = false;\s*have = 0;/);

  // verifyApk invariants preserved (packageName, versionCode >, sameSigner null-safe)
  const verifyBody = src.slice(src.indexOf('static void verifyApk('), src.indexOf('private static Signature[] signers('));
  assert.match(verifyBody, /!pkg\.equals\(archive\.packageName\)\) throw new SecurityException\("packageName mismatch: "/);
  assert.match(verifyBody, /next <= cur\) throw new IllegalStateException\("versionCode must be greater:/);
  assert.match(verifyBody, /!sameSigner\(signers\(current\), signers\(archive\)\)\)[\s\S]*?throw new SecurityException\("signature mismatch:/);
  const sameSignerBody = src.slice(src.indexOf('private static boolean sameSigner('), src.indexOf('// ---- page + notification'));
  assert.match(sameSignerBody, /if \(a == null \|\| b == null\) return false;/);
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

  // installApk also enforces sha512 integrity gate, exact hash match, and verifyApkSecurity delegation
  const installApkBody = src.slice(src.indexOf('public void installApk('), src.indexOf('public void fetchWithCookie('));
  assert.match(installApkBody, /!AppUpdater\.isValidSha512Base64\(sha512\)/);
  assert.match(installApkBody, /INTEGRITY_REQUIRED: use startUpdate with sha512/);
  assert.match(installApkBody, /!sha512\.trim\(\)\.equals\(AppUpdater\.sha512Base64\(file\)\)[\s\S]*?sha512 mismatch/);
  assert.match(installApkBody, /verifyApkSecurity\(context, file\);/);
  assert.match(src, /private void verifyApkSecurity\([^)]*\) throws Exception \{\s*AppUpdater\.verifyApk\(context, apkFile\);\s*\}/);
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

test('src/renderer/ui/update-notifier.js is written in English with Vietnamese in the i18n table, propagates size, reads minSupportedVersion || minSupported, avoids &bull; in textContent, and shows inline Retry without openExternal fallback', () => {
  const src = read('src/renderer/ui/update-notifier.js');

  // Every Universal packages branch in selectPackageForEnvironment propagates size: ... and never selects pkgs.vivo
  const selectBody = src.slice(src.indexOf('function selectPackageForEnvironment('), src.indexOf('const store ='));
  assert.match(selectBody, /if \(pkgs\.universal && isValidUniversalEntry\(pkgs\.universal\)\)[\s\S]*?size:\s*entry\.size \|\| 0/);
  assert.match(selectBody, /if \(pkgs\.standard && isValidUniversalEntry\(pkgs\.standard\)\)[\s\S]*?size:\s*entry\.size \|\| 0/);
  assert.doesNotMatch(selectBody, /pkgs\.vivo\b/, 'selectPackageForEnvironment must never select packages.vivo');
  assert.doesNotMatch(selectBody, /Eclipse-vivo\.apk/, 'selectPackageForEnvironment must not reference Eclipse-vivo.apk');

  // minSupportedVersion || minSupported check
  assert.match(src, /const minSupported = manifest\.minSupportedVersion \|\| manifest\.minSupported;/);

  // English in the code (every language is translated from it), Vietnamese written by hand in ui/i18n.js: the dialog
  // used to be half Vietnamese and half English whatever the language. Unicode bullet instead of &bull;
  const { fixedFor } = require('../src/renderer/ui/i18n.js');
  for (const words of ['This release was withdrawn', 'Your version has a serious problem', 'Install the fix now', 'Update required', 'Update now', 'Got it',
    'Hide', 'Later', 'Eclipse v{0} is ready to install', 'A fix is on its way', 'Your version (v{0}) was withdrawn', 'Version {0} is no longer supported', 'Updated to v{0}']) {
    assert.ok(src.includes(`'${words}'`), words);
    assert.ok(fixedFor('vi', words), words);
  }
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

  // Inline error + translated Retry button on failed state; no openExternal fallback inside native update flow
  const nativeSection = src.slice(src.indexOf('// ---- Android native update flow'), src.indexOf("const statusEl = document.getElementById('update-status')"));
  assert.match(nativeSection, /st\.state === 'failed'[\s\S]*?I18N\.text\(u\.goBtn, 'Try again'\)/);
  assert.match(nativeSection, /u\.goBtn\.disabled = false;/);
  assert.match(nativeSection, /if \(u\.statusTxt\) I18N\.text\(u\.statusTxt, msg\);/);
  assert.match(nativeSection, /PERMISSION_NEEDED[\s\S]*?Install unknown apps/);
  assert.match(nativeSection, /PLAYBACK_ACTIVE[\s\S]*?Pause the music before installing/);
  assert.match(nativeSection, /Update failed: /);
  // the one exception is the move to a version with another signing key: it opens Eclipse's website, never a file
  const moveFrom = nativeSection.indexOf('// ---- Only after such a failure');
  const moveTo = nativeSection.indexOf('function paintNative');
  assert.ok(moveFrom > 0 && moveTo > moveFrom);
  assert.deepEqual([...nativeSection.slice(moveFrom, moveTo).matchAll(/openExternal\((\w+)\)/g)].map((m) => m[1]).sort(), ['MIGRATION_GUIDE_URL', 'MOVE_SITE_URL']);
  assert.doesNotMatch(nativeSection.slice(0, moveFrom) + nativeSection.slice(moveTo), /openExternal/, 'Native APK update failures must never fall back to openExternal');
});

function loadUpdateNotifier({
  platform = 'android',
  userAgent = 'Mozilla/5.0 Android 15',
  currentVersion = '1.2.0',
  nativeEnv = undefined,
  appInfo = undefined,
  islandState = undefined,
  initialStorage = {},
  fetchImpl = async () => ({ ok: false }),
} = {}) {
  const src = read('src/renderer/ui/update-notifier.js');
  const storageMap = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => { storageMap.set(k, String(v)); },
    removeItem: (k) => { storageMap.delete(k); },
  };
  const statusEl = { textContent: '', classes: new Set(), classList: { toggle(name, on) { if (on) statusEl.classes.add(name); else statusEl.classes.delete(name); } } };
  const checkBtn = { textContent: '', listeners: {}, addEventListener(ev, fn) { this.listeners[ev] = fn; } };
  const aboutVerEl = { textContent: '' };
  const creditsVerEl = { textContent: '' };
  const modals = [];
  const startCalls = [];
  const body = {
    appendChild(el) { modals.push(el); },
    contains(el) { return modals.includes(el); },
  };
  const document = {
    hidden: false,
    body,
    getElementById: (id) => {
      if (id === 'update-status') return statusEl;
      if (id === 'btn-check-updates') return checkBtn;
      if (id === 'about-version') return aboutVerEl;
      return null;
    },
    querySelector: (sel) => (sel === '.settings-version-tag' ? creditsVerEl : null),
    createElement: () => {
      const listeners = {};
      const buttons = {};
      const el = {
        id: '',
        innerHTML: '',
        style: {},
        remove() {
          const i = modals.indexOf(el);
          if (i >= 0) modals.splice(i, 1);
        },
        querySelector(sel) {
          if (sel === '#eclipse-upd-go' || sel === '#eclipse-upd-later') {
            if (!buttons[sel]) {
              buttons[sel] = {
                textContent: '',
                disabled: false,
                dataset: {},
                style: {},
                listeners: {},
                addEventListener(ev, fn) { this.listeners[ev] = fn; },
              };
            }
            return buttons[sel];
          }
          return null;
        },
        listeners,
        addEventListener(ev, fn) { listeners[ev] = fn; },
      };
      return el;
    },
    addEventListener: () => {},
  };
  const eclipseNative = {
    updater: {
      status: async () => ({ state: 'idle', canInstall: true }),
      start: async (opts) => { startCalls.push(opts); return { state: 'downloading', canInstall: true }; },
      install: async () => {},
      openPermission: async () => {},
      onState: () => {},
    },
  };
  if (nativeEnv !== undefined) {
    eclipseNative.getAppEnvironment = async () => nativeEnv;
  }
  if (islandState !== undefined) {
    eclipseNative.islandState = async () => islandState;
  }
  const window = {
    ECLIPSE_BUILD: { repo: 'valzevox/eclipse-mobile', version: currentVersion },
    Capacitor: {
      getPlatform: () => platform,
      Plugins: appInfo !== undefined ? { App: { getInfo: async () => appInfo } } : {},
    },
    EclipseNative: eclipseNative,
    EclipseUpdateFlow: require('../src/renderer/ui/update-flow.js'),
  };
  const context = {
    window,
    document,
    localStorage,
    navigator: { userAgent },
    location: { href: 'http://localhost/' },
    fetch: fetchImpl,
    AbortController,
    setTimeout: () => 0,
    clearTimeout: () => {},
    Date,
    console,
  };
  vm.runInNewContext(src, context, { filename: 'src/renderer/ui/update-notifier.js' });
  return { api: window.EclipseUpdates, statusEl, modals, startCalls, storageMap };
}

test('MediaControlsPlugin.java reports universal flavor for canonical package while preserving vivo hardware vendor detection', () => {
  const src = read(`${JAVA_DIR}/MediaControlsPlugin.java`);
  const islandStateBody = src.slice(src.indexOf('private JSObject islandState()'), src.indexOf('public void getAppEnvironment('));

  assert.match(islandStateBody, /"com\.valzevox\.eclipsemobile"\.equals\(pkgName\)\s*\?\s*"universal"/);
  assert.match(islandStateBody, /"com\.spotify\.music"\.equals\(pkgName\)\s*\?\s*"legacy-vivo"\s*:\s*"unknown"/);
  assert.match(islandStateBody, /r\.put\("flavor", flavor\);/);
  assert.match(islandStateBody, /r\.put\("vendor", VENDOR\);/);
  assert.match(islandStateBody, /"vivo"\.equals\(VENDOR\)/);
  assert.doesNotMatch(islandStateBody, /pkgName\.contains\("vivo"\)\)\s*\?\s*"vivo"/);
});

test('Universal APK package selection prefers packages.universal, ignores stale vivo localStorage, and keeps hardware vendor intact', async () => {
  const sha = 'B'.repeat(86) + '==';
  const manifest = {
    version: '1.3.0',
    tag: 'v1.3.0',
    packages: {
      universal: {
        packageName: 'com.valzevox.eclipsemobile',
        assetName: 'Eclipse.apk',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        fallbackUrl: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0.apk',
        sha512: sha,
        size: 10240000,
      },
      standard: {
        packageName: 'com.valzevox.eclipsemobile',
        assetName: 'Eclipse-alias.apk',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: sha,
        size: 10240000,
      },
      vivo: {
        packageName: 'com.spotify.music',
        assetName: 'Eclipse-v1.3.0-vivo.apk',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk',
        sha512: 'C'.repeat(86) + '==',
        size: 9999999,
      },
    },
  };

  const { api, storageMap } = loadUpdateNotifier({
    nativeEnv: { packageName: 'com.valzevox.eclipsemobile', flavor: 'vivo', vendor: 'vivo', versionName: '1.2.0' },
    initialStorage: { eclipse_installed_flavor: 'vivo', eclipse_installed_asset_pattern: 'vivo' },
  });

  const env = await api.resolveAppEnvironment();
  assert.equal(env.packageName, 'com.valzevox.eclipsemobile');
  assert.equal(env.flavor, 'universal');
  assert.equal(env.vendor, 'vivo');
  assert.equal(env.legacyVivo, false);
  assert.equal(env.unsupportedPackage, false);
  assert.equal(storageMap.get('eclipse_installed_flavor'), 'universal');
  assert.equal(storageMap.get('eclipse_installed_asset_pattern'), 'universal');

  const selected = api.selectPackageForEnvironment(manifest, env);
  assert.equal(selected.flavorKey, 'universal');
  assert.equal(selected.assetName, 'Eclipse.apk');
  assert.equal(selected.sha512, sha);
  assert.equal(selected.size, 10240000);
  assert.equal(selected.legacyVivo, false);
  assert.equal(selected.unsupportedPackage, false);
});

test('Universal package selection supports packages.standard compatibility alias and rejects vivo-only or mismatched packageName entries', () => {
  const { api } = loadUpdateNotifier();
  const env = { isIOS: false, packageName: 'com.valzevox.eclipsemobile', flavor: 'universal', legacyVivo: false, unsupportedPackage: false };
  const sha = 'D'.repeat(86) + '==';

  // Legacy manifest with only packages.standard (compatibility alias)
  const compat = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      standard: {
        packageName: 'com.valzevox.eclipsemobile',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: sha,
        size: 8888888,
      },
    },
  }, env);
  assert.equal(compat.flavorKey, 'standard');
  assert.equal(compat.sha512, sha);
  assert.equal(compat.size, 8888888);
  assert.equal(compat.unsupportedPackage, false);

  // Vivo-only manifest must fail closed and never select packages.vivo
  const vivoOnly = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      vivo: {
        packageName: 'com.spotify.music',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk',
        sha512: sha,
        size: 8888888,
      },
    },
  }, env);
  assert.equal(vivoOnly.url, '');
  assert.equal(vivoOnly.unsupportedPackage, true);
  assert.equal(vivoOnly.reason, 'no_universal_package');

  // Mismatched packageName on packages.universal must be rejected
  const mismatched = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      universal: {
        packageName: 'com.example.other',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: sha,
        size: 8888888,
      },
    },
  }, env);
  assert.equal(mismatched.url, '');
  assert.equal(mismatched.unsupportedPackage, true);

  // Mismatched packageName on packages.standard compatibility alias or vivo URL must be rejected
  const badStandardPkg = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      standard: {
        packageName: 'com.spotify.music',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: sha,
        size: 8888888,
      },
    },
  }, env);
  assert.equal(badStandardPkg.url, '');
  assert.equal(badStandardPkg.unsupportedPackage, true);

  const badStandardUrl = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      standard: {
        packageName: 'com.valzevox.eclipsemobile',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk',
        sha512: sha,
        size: 8888888,
      },
    },
  }, env);
  assert.equal(badStandardUrl.url, '');
  assert.equal(badStandardUrl.unsupportedPackage, true);

  // Legacy single-url manifest pointing to a vivo APK or wrong packageName must be rejected
  const badSingleUrl = api.selectPackageForEnvironment({
    version: '1.3.0',
    url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk',
    sha512: sha,
    size: 8888888,
  }, env);
  assert.equal(badSingleUrl.url, '');
  assert.equal(badSingleUrl.unsupportedPackage, true);

  const badSinglePkg = api.selectPackageForEnvironment({
    version: '1.3.0',
    packageName: 'com.example.other',
    url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
    sha512: sha,
    size: 8888888,
  }, env);
  assert.equal(badSinglePkg.url, '');
  assert.equal(badSinglePkg.unsupportedPackage, true);
  assert.equal(badSinglePkg.reason, 'package_name_mismatch');

  // iOS packageName mismatch must also fail closed
  const iosEnv = { isIOS: true, packageName: 'com.valzevox.eclipsemobile', flavor: 'ios', legacyVivo: false, unsupportedPackage: false };
  const badIosPkg = api.selectPackageForEnvironment({
    version: '1.3.0',
    packages: {
      ios: {
        packageName: 'com.example.other',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.ipa',
        sha512: sha,
        size: 2000000,
      },
    },
  }, iosEnv);
  assert.equal(badIosPkg.url, '');
  assert.equal(badIosPkg.unsupportedPackage, true);
  assert.equal(badIosPkg.reason, 'package_name_mismatch');
});

test('Legacy com.spotify.music refuses Universal APK (even when blocked/mandatory) and shows the migration notice', async () => {
  const sha = 'E'.repeat(86) + '==';
  const manifest = {
    version: '1.3.0',
    tag: 'v1.3.0',
    minSupportedVersion: '1.3.0',
    blocked: ['1.2.0'],
    packages: {
      universal: {
        packageName: 'com.valzevox.eclipsemobile',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: sha,
        size: 10240000,
      },
      vivo: {
        packageName: 'com.spotify.music',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk',
        sha512: sha,
        size: 10240000,
      },
    },
  };

  const { api, statusEl, modals, startCalls } = loadUpdateNotifier({
    currentVersion: '1.2.0',
    nativeEnv: { packageName: 'com.spotify.music', flavor: 'universal', vendor: 'vivo', versionName: '1.2.0' },
    fetchImpl: async () => ({ ok: true, json: async () => manifest }),
  });

  const env = await api.resolveAppEnvironment();
  assert.equal(env.packageName, 'com.spotify.music');
  assert.equal(env.legacyVivo, true);
  assert.equal(env.unsupportedPackage, true);

  const selected = api.selectPackageForEnvironment(manifest, env);
  assert.equal(selected.url, '');
  assert.equal(selected.legacyVivo, true);
  assert.equal(selected.unsupportedPackage, true);
  assert.match(selected.message, /com\.spotify\.music/);
  assert.match(selected.message, /com\.valzevox\.eclipsemobile/);
  assert.match(selected.migrationUrl, /universal-apk-migration-v1\.3\.0\.md/);

  await api.check();
  assert.equal(startCalls.length, 0, 'legacy Vivo package must never start Universal APK download');
  assert.match(statusEl.textContent, /old vivo build/);
  assert.equal(modals.length, 1);
  assert.match(modals[0].innerHTML, /Move to the Universal version/);
  assert.match(modals[0].innerHTML, /Got it/);
  assert.match(modals[0].innerHTML, /com\.spotify\.music/);
  assert.match(modals[0].innerHTML, /com\.valzevox\.eclipsemobile/);
});

test('Unknown or missing Android package ID fails closed and never starts updater download', async () => {
  const manifest = {
    version: '1.3.0',
    tag: 'v1.3.0',
    packages: {
      universal: {
        packageName: 'com.valzevox.eclipsemobile',
        url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk',
        sha512: 'F'.repeat(86) + '==',
        size: 10240000,
      },
    },
  };

  for (const nativeEnv of [
    { packageName: 'com.example.unauthorized' },
    {},
  ]) {
    const { api, modals, startCalls, statusEl } = loadUpdateNotifier({
      nativeEnv,
      fetchImpl: async () => ({ ok: true, json: async () => manifest }),
    });
    const env = await api.resolveAppEnvironment();
    assert.equal(env.unsupportedPackage, true);
    const sel = api.selectPackageForEnvironment(manifest, env);
    assert.equal(sel.url, '');
    assert.equal(sel.unsupportedPackage, true);

    await api.check();
    assert.equal(startCalls.length, 0);
    assert.match(statusEl.textContent, /find an update that fits this build/);
    assert.equal(modals.length, 1);
    assert.match(modals[0].innerHTML, /Update blocked/);
  }
});

test('fetchManifest API fallback selects only Universal APK, emits universal + standard alias, excludes packages.vivo, and fails closed when only vivo APK exists', async () => {
  const { api } = loadUpdateNotifier({
    fetchImpl: async (url) => {
      if (url.endsWith('/latest.json')) return { ok: false };
      return {
        ok: true,
        json: async () => ({
          tag_name: 'v1.3.0',
          body: 'Release notes',
          html_url: 'https://github.com/valzevox/eclipse-mobile/releases/tag/v1.3.0',
          assets: [
            { name: 'Eclipse-v1.3.0-vivo.apk', size: 111, browser_download_url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk' },
            { name: 'Eclipse-v1.3.0.apk', size: 222, browser_download_url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0.apk' },
          ],
        }),
      };
    },
  });

  const m = await api.fetchManifest();
  assert.equal(m.version, '1.3.0');
  assert.equal(m.packages.vivo, undefined);
  assert.equal(m.packages.universal.packageName, 'com.valzevox.eclipsemobile');
  assert.equal(m.packages.universal.assetName, 'Eclipse-v1.3.0.apk');
  assert.equal(m.packages.universal.size, 222);
  assert.deepEqual(m.packages.standard, m.packages.universal);

  const vivoOnlyApi = loadUpdateNotifier({
    fetchImpl: async (url) => {
      if (url.endsWith('/latest.json')) return { ok: false };
      return {
        ok: true,
        json: async () => ({
          tag_name: 'v1.3.0',
          body: 'Legacy vivo only',
          assets: [
            { name: 'Eclipse-v1.3.0-vivo.apk', size: 111, browser_download_url: 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0-vivo.apk' },
          ],
        }),
      };
    },
  }).api;

  const emptyM = await vivoOnlyApi.fetchManifest();
  assert.equal(emptyM.url, '');
  assert.deepEqual(Object.keys(emptyM.packages), []);
});

test('Vivo/iQOO runtime hardware integrations remain intact in Universal APK build', () => {
  const pluginSrc = read(`${JAVA_DIR}/MediaControlsPlugin.java`);
  const vivoIslandSrc = read(`${JAVA_DIR}/VivoIsland.java`);
  const overlaySrc = read(`${JAVA_DIR}/IslandOverlay.java`);
  const mcJs = read('mobile/media-controls.js');
  const uiJs = read('mobile/mobile-ui.js');

  assert.match(read(`${JAVA_DIR}/PhoneInfo.java`), /who\.contains\("vivo"\) \|\| who\.contains\("iqoo"\)\) return "vivo";/);
  assert.match(pluginSrc, /private void postVivo\(/);
  assert.match(pluginSrc, /private void readVivoAnswer\(/);
  assert.match(pluginSrc, /nm\.cancel\(VivoIsland\.TAG, ISLAND_ID\);/);
  assert.match(vivoIslandSrc, /TAG = "VIVO_SUPERX_TAG"/);
  assert.match(overlaySrc, /class IslandOverlay/);
  assert.match(mcJs, /s\.vendor === 'vivo' && !s\.supported/);
  assert.match(uiJs, /vivo:\s*'Origin Island'/);
});
