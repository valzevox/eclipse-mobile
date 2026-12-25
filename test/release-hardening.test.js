// test/release-hardening.test.js
// Static & consistency regression tests for signing fail-closed behavior, release workflow, widget XML, and version alignment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

test('no hardcoded plaintext passwords or alias fallbacks in release.yml and build.gradle', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const gradle = read('android/app/build.gradle');

  // Shell fallback defaults (:- or =) on signing secrets are forbidden.
  assert.doesNotMatch(
    releaseYml,
    /ECLIPSE_(KEYSTORE_PASSWORD|KEY_PASSWORD|KEY_ALIAS)\s*[:=]\s*["'][^"$]/,
    'release.yml must not assign literal values to signing secrets'
  );
  assert.doesNotMatch(
    releaseYml,
    /\$\{ECLIPSE_(KEYSTORE_PASSWORD|KEY_PASSWORD|KEY_ALIAS):-[^}]+\}/,
    'release.yml must not define shell fallback defaults for signing secrets'
  );

  // Groovy fallback literals (?: "...") or quoted storePassword/keyPassword/keyAlias literals are forbidden.
  assert.doesNotMatch(
    gradle,
    /System\.getenv\(["']ECLIPSE_(KEYSTORE_PASSWORD|KEY_PASSWORD|KEY_ALIAS)["']\)\s*\?:\s*["']/,
    'build.gradle must not define plaintext fallback defaults for signing env vars'
  );
  assert.doesNotMatch(
    gradle,
    /\b(storePassword|keyPassword|keyAlias)\s+["'][^"']+["']/,
    'build.gradle must not hardcode signing passwords or alias literals'
  );
  assert.doesNotMatch(
    gradle,
    /\b(storePassword|keyPassword|keyAlias)\s*=\s*["'][^"']+["']/,
    'build.gradle must not assign hardcoded signing passwords or alias literals'
  );
});

test('release.yml fails closed on missing keystore secret and sidestore-source.js errors', () => {
  const releaseYml = read('.github/workflows/release.yml');

  // Must explicitly abort when RELEASE_KEYSTORE_BASE64 is empty or decoded file is empty.
  assert.match(releaseYml, /if \[ -z "\$RELEASE_KEYSTORE_BASE64" \]; then[\s\S]*?exit 1/);
  assert.match(releaseYml, /if \[ ! -s android\/eclipse-release\.jks \]; then[\s\S]*?exit 1/);
  assert.doesNotMatch(
    releaseYml,
    /if \[ -n "\$RELEASE_KEYSTORE_BASE64" \]/,
    'release.yml must not silently skip keystore decoding when secret is empty'
  );

  // Must check all 3 signing env vars and abort when empty.
  assert.match(
    releaseYml,
    /for var in ECLIPSE_KEYSTORE_PASSWORD ECLIPSE_KEY_PASSWORD ECLIPSE_KEY_ALIAS; do[\s\S]*?exit 1/
  );

  // Must not swallow sidestore-source.js failures with || true.
  const sidestoreLines = releaseYml.split('\n').filter((line) => line.includes('sidestore-source.js'));
  assert.ok(sidestoreLines.length > 0, 'release.yml must run .github/sidestore-source.js');
  for (const line of sidestoreLines) {
    assert.doesNotMatch(line, /\|\|\s*true/, 'sidestore-source.js must not be guarded with || true');
  }
});

test('android/app/build.gradle throws GradleException (fail-closed) when release signing inputs are missing', () => {
  const gradle = read('android/app/build.gradle');

  assert.match(gradle, /signingConfigs\s*\{[\s\S]*?if \(isReleaseRequested\)[\s\S]*?throw new GradleException\(/);
  assert.match(gradle, /tasks\.matching\s*\{[^}]*Release[^}]*\}\.configureEach\s*\{[\s\S]*?throw new GradleException\(/);
  assert.match(gradle, /ECLIPSE_KEYSTORE_PASSWORD/);
  assert.match(gradle, /ECLIPSE_KEY_PASSWORD/);
  assert.match(gradle, /ECLIPSE_KEY_ALIAS/);
  assert.match(gradle, /keystore file/);
});

test('release.yml derives Android and iOS build numbers from semver and keeps tag_name/name equal to target_tag', () => {
  const releaseYml = read('.github/workflows/release.yml');

  // Android ECLIPSE_VERSION_CODE derived from semver (not github.run_number).
  assert.match(releaseYml, /export ECLIPSE_VERSION_CODE=.*maj\*10000\+min\*100\+pat/);
  assert.doesNotMatch(releaseYml, /ECLIPSE_VERSION_CODE:\s*\$\{\{\s*github\.run_number\s*\}\}/);

  // iOS CURRENT_PROJECT_VERSION derived from semver.
  assert.match(releaseYml, /IOS_BUILD=.*maj\*10000\+min\*100\+pat/);
  assert.match(releaseYml, /CURRENT_PROJECT_VERSION="\$IOS_BUILD"/);
  assert.match(releaseYml, /MARKETING_VERSION="\$IOS_VERSION"/);

  // latest.json versionCode derived from semver.
  assert.match(releaseYml, /versionCode:\s*maj \* 10000 \+ min \* 100 \+ pat/);

  // Release tag_name and name strictly match target_tag (vX.X.X, no prefix/suffix).
  assert.match(releaseYml, /tag_name:\s*\$\{\{\s*steps\.rel_meta\.outputs\.target_tag\s*\}\}/);
  assert.match(releaseYml, /name:\s*\$\{\{\s*steps\.rel_meta\.outputs\.target_tag\s*\}\}/);
});

test('eclipse_widget.xml contains no literal \\uXXXX escapes', () => {
  const xml = read('android/app/src/main/res/layout/eclipse_widget.xml');
  assert.doesNotMatch(xml, /\\u[0-9a-fA-F]{4}/, 'Android XML layout must not contain literal \\uXXXX escapes');
  // Confirm valid XML numeric character references or clean text are used for buttons.
  for (const id of ['widget_prev', 'widget_play', 'widget_next']) {
    assert.ok(xml.includes(`@+id/${id}`), `Widget layout must define ${id}`);
  }
});

test('version and build number are consistent across package.json, lockfile, iOS pbxproj, and release-rules.md', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  const rules = read('docs/release-rules.md');

  const m = String(pkg.version).match(/^(\d+)\.(\d+)\.(\d+)$/);
  assert.ok(m, `package.json version must be X.Y.Z, got ${pkg.version}`);
  const maj = Number(m[1]);
  const min = Number(m[2]);
  const pat = Number(m[3]);
  assert.ok(min < 100 && pat < 100, 'minor and patch must be < 100');
  const expectedCode = String(maj * 10000 + min * 100 + pat);

  assert.equal(pkg.version, '1.3.0');
  assert.equal(expectedCode, '10300');
  assert.equal(lock.version, pkg.version, 'package-lock.json root version must match package.json');
  assert.equal(lock.packages[''].version, pkg.version, 'package-lock.json packages[""].version must match package.json');

  const marketingVersions = [...pbx.matchAll(/MARKETING_VERSION\s*=\s*([^;]+);/g)].map((x) => x[1].trim());
  const projectVersions = [...pbx.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*([^;]+);/g)].map((x) => x[1].trim());
  assert.ok(marketingVersions.length > 0, 'project.pbxproj must declare MARKETING_VERSION');
  assert.ok(projectVersions.length > 0, 'project.pbxproj must declare CURRENT_PROJECT_VERSION');
  for (const v of marketingVersions) {
    assert.equal(v, pkg.version, `iOS MARKETING_VERSION (${v}) must match package.json (${pkg.version})`);
  }
  for (const v of projectVersions) {
    assert.equal(v, expectedCode, `iOS CURRENT_PROJECT_VERSION (${v}) must match semver code (${expectedCode})`);
  }

  assert.ok(rules.includes(pkg.version), `docs/release-rules.md must reference ${pkg.version}`);
  assert.ok(rules.includes(`v${pkg.version}`), `docs/release-rules.md must reference v${pkg.version}`);
  assert.ok(rules.includes(expectedCode), `docs/release-rules.md must reference ${expectedCode}`);
});
