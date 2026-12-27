// test/sidestore-source.test.js
// Regression tests for .github/sidestore-source.js schema, semver buildVersion, minOSVersion consistency, IPA validation, and icon integrity.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, '.github', 'sidestore-source.js');
const {
  ICON_REPO_PATH,
  PBXPROJ_REL_PATH,
  APPLE_BUILD_VERSION_RE,
  APPLE_BUILD_VERSION_MAX_LEN,
  deriveDevIosBuildVersion,
  resolveIosMinOsVersion,
  resolveIpaFile,
  buildSideStoreSource,
  writeSideStoreSource,
} = require(SCRIPT);

function compareAppleVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

function withTempDir(fn, { minOS = '16.2', version = '1.3.0', skipPbx = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-sidestore-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version }));
    if (!skipPbx) {
      const pbxFull = path.join(dir, PBXPROJ_REL_PATH);
      fs.mkdirSync(path.dirname(pbxFull), { recursive: true });
      fs.writeFileSync(pbxFull, `\t\tIPHONEOS_DEPLOYMENT_TARGET = ${minOS};\n\t\tIPHONEOS_DEPLOYMENT_TARGET = ${minOS};\n`);
    }
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('rejects missing IPA via API and CLI (fail-closed)', () => {
  withTempDir((cwd) => {
    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.3.0', version: '1.3.0', cwd }),
      /Missing IPA artifact/
    );

    const cli = spawnSync(process.execPath, [SCRIPT], {
      cwd,
      env: { ...process.env, REPO: 'valzevox/eclipse-mobile', SHA: 'abc1234', TAG: 'v1.3.0' },
      encoding: 'utf8',
    });
    assert.notEqual(cli.status, 0, 'CLI must exit non-zero when IPA is missing');
    assert.match(`${cli.stdout}\n${cli.stderr}`, /Missing IPA artifact/);
  });
});

test('rejects 0-byte IPA artifact (fail-closed)', () => {
  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Eclipse-v1.3.0.ipa'), Buffer.alloc(0));

    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.3.0', version: '1.3.0', cwd }),
      /empty \(0 bytes\)/
    );
  });
});

test('rejects missing REPO or SHA', () => {
  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Eclipse-v1.3.0.ipa'), Buffer.from('PK\x03\x04fake-ipa-payload'));

    assert.throws(
      () => buildSideStoreSource({ repo: '', sha: 'abc1234', tag: 'v1.3.0', version: '1.3.0', cwd }),
      /REPO/
    );
    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: '', tag: 'v1.3.0', version: '1.3.0', cwd }),
      /SHA/
    );
  });
});

test('generates valid SideStore schema with semver buildVersion 10300 and project minOSVersion 16.2 (ignores run number)', () => {
  assert.equal(resolveIosMinOsVersion(ROOT), '16.2');

  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    const payload = Buffer.from('PK\x03\x04eclipse-ios-ipa-test-payload-bytes');
    fs.writeFileSync(path.join(dir, 'Eclipse-v1.3.0.ipa'), payload);

    const { outFile, source } = writeSideStoreSource({
      run: '999', // must be ignored in favor of semver versionCode 10300
      repo: 'valzevox/eclipse-mobile',
      sha: 'deadbeef1234567890',
      tag: 'v1.3.0',
      version: '1.3.0',
      cwd,
      now: '2026-12-27T00:00:00.000Z',
    });

    assert.ok(fs.existsSync(outFile), 'sidestore.json must be written');
    const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.deepEqual(parsed, source);

    assert.equal(parsed.name, 'Eclipse');
    assert.equal(parsed.identifier, 'com.valzevox.eclipsemobile.source');
    assert.equal(parsed.website, 'https://valzevox.github.io/eclipse-mobile/');
    assert.equal(Array.isArray(parsed.apps), true);
    assert.equal(parsed.apps.length, 1);

    const app = parsed.apps[0];
    const expectedUrl = 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0.ipa';
    const expectedIcon = `https://raw.githubusercontent.com/valzevox/eclipse-mobile/deadbeef1234567890/${ICON_REPO_PATH}`;

    assert.equal(app.bundleIdentifier, 'com.valzevox.eclipsemobile');
    assert.equal(app.version, '1.3.0');
    assert.equal(app.size, payload.length);
    assert.ok(app.size > 0, 'size must be non-zero');
    assert.equal(app.downloadURL, expectedUrl);
    assert.equal(app.iconURL, expectedIcon);
    assert.equal(parsed.iconURL, expectedIcon);
    assert.equal(Array.isArray(app.versions), true);
    assert.equal(app.versions.length, 1);
    assert.equal(app.versions[0].version, '1.3.0');
    assert.equal(app.versions[0].buildVersion, '10300');
    assert.equal(app.versions[0].size, payload.length);
    assert.equal(app.versions[0].downloadURL, expectedUrl);
    assert.equal(app.versions[0].minOSVersion, '16.2');
  });
});

test('rejects malformed versions, out-of-range semver, version/tag mismatch, and minOSVersion mismatch/inconsistency', () => {
  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Eclipse-v1.3.0.ipa'), Buffer.from('PK\x03\x04payload'));

    for (const badVersion of ['1.3', '1.3.0-rc1', 'v1.3.0', '1.100.0', '1.3.100', 'abc']) {
      assert.throws(
        () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.3.0', version: badVersion, cwd }),
        /Invalid package\.json version|out-of-range|minor and patch must be < 100/
      );
    }

    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.2.0', version: '1.3.0', cwd }),
      /tag mismatch/i
    );

    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.3.0', version: '1.3.0', minOSVersion: '15.0', cwd }),
      /minOSVersion mismatch/i
    );

    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'abc1234', tag: 'v1.3.0', version: '1.3.0', minOSVersion: 'ios16', cwd }),
      /Invalid minOSVersion/i
    );

    const pbxFull = path.join(cwd, PBXPROJ_REL_PATH);
    fs.writeFileSync(pbxFull, '\t\tIPHONEOS_DEPLOYMENT_TARGET = 15.0;\n\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.2;\n');
    assert.throws(() => resolveIosMinOsVersion(cwd), /Inconsistent IPHONEOS_DEPLOYMENT_TARGET/);
  });

  withTempDir((cwd) => {
    assert.throws(() => resolveIosMinOsVersion(cwd), /Missing Xcode project file/);
  }, { skipPbx: true });
});

test('resolveIpaFile and downloadURL cover every fallback case with exact filename match', () => {
  const cases = [
    { rel: path.join('build-artifacts', 'Eclipse-v1.3.0.ipa'), fileName: 'Eclipse-v1.3.0.ipa' },
    { rel: path.join('build-artifacts', 'Eclipse.ipa'), fileName: 'Eclipse.ipa' },
    { rel: 'Eclipse-v1.3.0.ipa', fileName: 'Eclipse-v1.3.0.ipa' },
    { rel: 'Eclipse.ipa', fileName: 'Eclipse.ipa' },
  ];

  for (const tc of cases) {
    withTempDir((cwd) => {
      const target = path.join(cwd, tc.rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const payload = Buffer.from(`PK\x03\x04payload-for-${tc.rel}`);
      fs.writeFileSync(target, payload);

      const resolved = resolveIpaFile('v1.3.0', cwd);
      assert.ok(resolved, `resolveIpaFile must find ${tc.rel}`);
      assert.equal(resolved.fileName, tc.fileName);
      assert.equal(resolved.path, target);
      assert.equal(resolved.file, target);
      assert.equal(resolved.size, payload.length);

      const source = buildSideStoreSource({
        repo: 'valzevox/eclipse-mobile',
        sha: 'abc1234',
        tag: 'v1.3.0',
        version: '1.3.0',
        cwd,
        now: '2026-12-27T00:00:00.000Z',
      });
      const app = source.apps[0];
      const expectedUrl = `https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/${tc.fileName}`;
      assert.equal(app.size, payload.length);
      assert.ok(app.size > 0, `size must be > 0 for ${tc.rel}`);
      assert.equal(app.downloadURL, expectedUrl);
      assert.equal(app.versions[0].downloadURL, expectedUrl);
      assert.equal(app.versions[0].buildVersion, '10300');
      assert.equal(app.versions[0].minOSVersion, '16.2');
      assert.equal(app.versions[0].size, payload.length);
    });
  }

  withTempDir((cwd) => {
    const ba = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(ba, { recursive: true });
    for (const rel of [
      path.join('build-artifacts', 'Eclipse-v1.3.0.ipa'),
      path.join('build-artifacts', 'Eclipse.ipa'),
      'Eclipse-v1.3.0.ipa',
      'Eclipse.ipa',
    ]) {
      fs.writeFileSync(path.join(cwd, rel), Buffer.from(`PK\x03\x04${rel}`));
    }
    const resolved = resolveIpaFile('v1.3.0', cwd);
    assert.equal(resolved.fileName, 'Eclipse-v1.3.0.ipa');
    assert.equal(resolved.path, path.join(ba, 'Eclipse-v1.3.0.ipa'));
  });
});

test('supports dev-build only on explicit helper dispatch prerelease and rejects invalid/malicious tags', () => {
  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    const devPayload = Buffer.from('PK\x03\x04dev-build-ipa-bytes');
    fs.writeFileSync(path.join(dir, 'Eclipse-dev-build.ipa'), devPayload);

    const devSrc = buildSideStoreSource({
      repo: 'valzevox/eclipse-mobile',
      sha: 'deadbeef',
      tag: 'dev-build',
      version: '1.3.0',
      isDispatch: true,
      prerelease: true,
      cwd,
      now: '2026-12-27T00:00:00.000Z',
    });
    assert.equal(
      devSrc.apps[0].downloadURL,
      'https://github.com/valzevox/eclipse-mobile/releases/download/dev-build/Eclipse-dev-build.ipa'
    );
    assert.equal(devSrc.apps[0].versions[0].buildVersion, '10300');
    assert.equal(devSrc.apps[0].size, devPayload.length);

    assert.throws(() => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'deadbeef', tag: 'dev-build', version: '1.3.0', isDispatch: false, prerelease: true, cwd }));
    assert.throws(() => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'deadbeef', tag: 'dev-build', version: '1.3.0', isDispatch: true, prerelease: false, cwd }));

    for (const bad of ['../v1.3.0', 'v1.3.0; id', 'v1.3.0\nrm -rf /', '$(whoami)', '`id`', 'v1.3.0-rc1', 'v1.3', 'v1.3.0/../../etc', 'v1.3.0\x00']) {
      assert.throws(() => resolveIpaFile(bad, cwd), `resolveIpaFile must reject ${JSON.stringify(bad)}`);
      assert.throws(
        () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'deadbeef', tag: bad, version: '1.3.0', isDispatch: true, prerelease: true, cwd }),
        `buildSideStoreSource must reject ${JSON.stringify(bad)}`
      );
    }
    assert.throws(() => resolveIpaFile('', cwd), 'resolveIpaFile must reject empty tag');
  });
});

test('deriveDevIosBuildVersion produces distinct Apple-compliant dev IDs strictly below target stable and rejects invalid inputs', () => {
  const dev1 = deriveDevIosBuildVersion('1.3.0', 1, 1);
  const dev1Rerun = deriveDevIosBuildVersion('1.3.0', 1, 2);
  const dev2 = deriveDevIosBuildVersion('1.3.0', 2, 1);
  const dev10 = deriveDevIosBuildVersion('1.3.0', 10, 1);

  assert.equal(dev1, '10299.1.1');
  assert.equal(dev1Rerun, '10299.1.2');
  assert.equal(dev2, '10299.2.1');
  assert.equal(dev10, '10299.10.1');

  for (const id of [dev1, dev1Rerun, dev2, dev10]) {
    assert.match(id, APPLE_BUILD_VERSION_RE, `must match Apple CFBundleVersion format: ${id}`);
    assert.ok(id.length <= APPLE_BUILD_VERSION_MAX_LEN, `must stay <= ${APPLE_BUILD_VERSION_MAX_LEN} chars: ${id}`);
    assert.ok(compareAppleVersions('10200', id) < 0, `must sort above previous stable v1.2.0 (10200): ${id}`);
    assert.ok(compareAppleVersions(id, '10300') < 0, `must sort below target stable v1.3.0 (10300): ${id}`);
    assert.ok(compareAppleVersions(id, '10301') < 0, `must sort below next stable v1.3.1 (10301): ${id}`);
  }
  assert.equal(new Set([dev1, dev1Rerun, dev2, dev10]).size, 4, 'consecutive dev builds and reruns must be strictly distinct');
  assert.ok(compareAppleVersions(dev1, dev1Rerun) < 0);
  assert.ok(compareAppleVersions(dev1Rerun, dev2) < 0);
  assert.ok(compareAppleVersions(dev2, dev10) < 0);

  // After bumping package.json to 1.3.1, dev builds sit strictly between 1.3.0 (10300) and 1.3.1 (10301)
  const nextDev = deriveDevIosBuildVersion('1.3.1', 1, 1);
  assert.equal(nextDev, '10300.1.1');
  assert.ok(compareAppleVersions('10300', nextDev) < 0);
  assert.ok(compareAppleVersions(nextDev, '10301') < 0);

  // Consecutive dev-build SideStore manifests get distinct buildVersion while stable remains deterministic (10300)
  withTempDir((cwd) => {
    const dir = path.join(cwd, 'build-artifacts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Eclipse-dev-build.ipa'), Buffer.from('PK\x03\x04dev-ipa'));
    fs.writeFileSync(path.join(dir, 'Eclipse-v1.3.0.ipa'), Buffer.from('PK\x03\x04stable-ipa'));

    const s1 = buildSideStoreSource({
      repo: 'valzevox/eclipse-mobile',
      sha: 'deadbeef',
      tag: 'dev-build',
      version: '1.3.0',
      devRunNumber: '1',
      devRunAttempt: '1',
      isDispatch: true,
      prerelease: true,
      cwd,
      now: '2026-12-27T00:00:00.000Z',
    });
    const s2 = buildSideStoreSource({
      repo: 'valzevox/eclipse-mobile',
      sha: 'cafebabe',
      tag: 'dev-build',
      version: '1.3.0',
      devRunNumber: '2',
      devRunAttempt: '1',
      isDispatch: true,
      prerelease: true,
      cwd,
      now: '2026-12-27T01:00:00.000Z',
    });
    const stable = buildSideStoreSource({
      repo: 'valzevox/eclipse-mobile',
      sha: 'feedface',
      tag: 'v1.3.0',
      version: '1.3.0',
      isDispatch: false,
      prerelease: false,
      cwd,
      now: '2026-12-28T00:00:00.000Z',
    });

    assert.equal(s1.apps[0].versions[0].buildVersion, '10299.1.1');
    assert.equal(s2.apps[0].versions[0].buildVersion, '10299.2.1');
    assert.notEqual(s1.apps[0].versions[0].buildVersion, s2.apps[0].versions[0].buildVersion);
    assert.equal(stable.apps[0].versions[0].buildVersion, '10300');
    assert.ok(compareAppleVersions(s2.apps[0].versions[0].buildVersion, stable.apps[0].versions[0].buildVersion) < 0);

    // Partial dev run/attempt fails closed; stable tag rejects devRunNumber/devRunAttempt
    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'deadbeef', tag: 'dev-build', version: '1.3.0', devRunNumber: '1', isDispatch: true, prerelease: true, cwd }),
      /runAttempt/
    );
    assert.throws(
      () => buildSideStoreSource({ repo: 'valzevox/eclipse-mobile', sha: 'feedface', tag: 'v1.3.0', version: '1.3.0', devRunNumber: '1', devRunAttempt: '1', cwd }),
      /only allowed for dev-build/
    );
  });

  // Invalid inputs fail closed
  assert.throws(() => deriveDevIosBuildVersion('0.0.0', 1, 1), /versionCode < 1/);
  assert.throws(() => deriveDevIosBuildVersion('214748.36.48', 1, 1), /INT32_MAX/);
  for (const bad of ['', '0', '-1', '01', '1.2', 'abc', '1 ']) {
    assert.throws(() => deriveDevIosBuildVersion('1.3.0', bad, 1), /runNumber/);
    assert.throws(() => deriveDevIosBuildVersion('1.3.0', 1, bad), /runAttempt/);
  }
  assert.throws(() => deriveDevIosBuildVersion('1.3.0', '12345678901', '12'), /CFBundleVersion/);
});

test('referenced SideStore icon exists in repo and is a valid non-empty PNG', () => {
  const iconFullPath = path.join(ROOT, ICON_REPO_PATH);
  assert.ok(fs.existsSync(iconFullPath), `Missing SideStore icon at ${ICON_REPO_PATH}`);
  const buf = fs.readFileSync(iconFullPath);
  assert.ok(buf.length > 8, 'Icon PNG must be non-empty');
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(buf.subarray(0, 8), pngMagic, 'Icon file must start with PNG magic bytes');
});
