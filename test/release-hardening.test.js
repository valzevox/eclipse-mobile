// test/release-hardening.test.js
// Static & consistency regression tests for signing fail-closed behavior, release workflow, widget XML, and version alignment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { spawnSync } = require('node:child_process');
const {
  validateReleaseTag,
  validateReleaseSource,
  validateReleaseNotesFile,
  parseSemver,
} = require('../.github/validate-release-tag.js');

const ROOT = path.resolve(__dirname, '..');
const VALIDATOR_SCRIPT = path.join(ROOT, '.github', 'validate-release-tag.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function extractRunBlocks(yamlText) {
  const lines = yamlText.split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)run:\s*(.*)$/);
    if (!m) continue;
    const indent = m[1].length;
    const rest = m[2].trim();
    if (/^[|>][+-]?$/.test(rest)) {
      const body = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const line = lines[j];
        if (line.trim() === '') {
          body.push('');
          continue;
        }
        const lineIndent = line.match(/^(\s*)/)[1].length;
        if (lineIndent <= indent) break;
        body.push(line);
      }
      blocks.push({ line: i + 1, text: body.join('\n') });
      i = j - 1;
    } else {
      blocks.push({ line: i + 1, text: rest });
    }
  }
  return blocks;
}

function sliceTopSection(yamlText, sectionName) {
  const lines = yamlText.split('\n');
  const start = lines.findIndex((l) => l === `${sectionName}:`);
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() !== '' && !/^\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

function sliceJobs(yamlText) {
  const lines = yamlText.split('\n');
  const jobsIdx = lines.findIndex((l) => l === 'jobs:');
  if (jobsIdx < 0) return {};
  const jobs = {};
  let current = null;
  let buf = [];
  for (let i = jobsIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() !== '' && !/^\s/.test(line)) break;
    const jm = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (jm) {
      if (current) jobs[current] = buf.join('\n');
      current = jm[1];
      buf = [line];
    } else if (current) {
      buf.push(line);
    }
  }
  if (current) jobs[current] = buf.join('\n');
  return jobs;
}

function extractSteps(jobText) {
  const idx = jobText.indexOf('\n    steps:\n');
  if (idx < 0) return [];
  const lines = jobText.slice(idx + 1).split('\n').slice(1);
  const steps = [];
  let buf = [];
  for (const line of lines) {
    if (/^      - /.test(line)) {
      if (buf.length) steps.push(buf.join('\n'));
      buf = [line];
    } else if (buf.length) {
      buf.push(line);
    }
  }
  if (buf.length) steps.push(buf.join('\n'));
  return steps;
}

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
  const validatorJs = read('.github/validate-release-tag.js');

  // Android ECLIPSE_VERSION_CODE derived from semver via parseSemver (not github.run_number).
  assert.match(releaseYml, /export ECLIPSE_VERSION_NAME="\$\(node -p "require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.version"\)"/);
  assert.match(releaseYml, /export ECLIPSE_VERSION_CODE="\$\(node -p "require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.versionCode"\)"/);
  assert.doesNotMatch(releaseYml, /ECLIPSE_VERSION_CODE:\s*\$\{\{\s*github\.run_number\s*\}\}/);

  // iOS CURRENT_PROJECT_VERSION derived from semver via parseSemver.
  assert.match(releaseYml, /IOS_VERSION="\$\(node -p "require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.version"\)"/);
  assert.match(releaseYml, /IOS_BUILD="\$\(node -p "require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.versionCode"\)"/);
  assert.match(releaseYml, /CURRENT_PROJECT_VERSION="\$IOS_BUILD"/);
  assert.match(releaseYml, /MARKETING_VERSION="\$IOS_VERSION"/);

  // latest.json versionCode derived from semver via validateReleaseSource().
  assert.match(validatorJs, /const versionCode = major \* 10000 \+ minor \* 100 \+ patch;/);
  assert.match(validatorJs, /const MAX_ANDROID_VERSION_CODE = 2147483647;/);
  assert.match(validatorJs, /versionCode > MAX_ANDROID_VERSION_CODE/);
  assert.match(releaseYml, /const\s+\{\s*tag,\s*version,\s*versionCode\s*\}\s*=\s*validateReleaseSource\(/);
  assert.doesNotMatch(releaseYml, /GITHUB_RUN_NUMBER/);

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

  assert.equal(pkg.version, '1.3.1');
  assert.equal(expectedCode, '10301');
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

test('P0-A: zero direct ${{ ... }} interpolations in run: blocks across release.yml and ci.yml', () => {
  for (const rel of ['.github/workflows/release.yml', '.github/workflows/ci.yml']) {
    const blocks = extractRunBlocks(read(rel));
    assert.ok(blocks.length > 0, `${rel} must contain run: blocks`);
    for (const block of blocks) {
      assert.doesNotMatch(
        block.text,
        /\$\{\{/,
        `${rel}:${block.line} must not interpolate \${{ ... }} directly inside run:`
      );
    }
  }

  // release.yml validates release tags through .github/validate-release-tag.js in all 4 jobs
  const jobs = sliceJobs(read('.github/workflows/release.yml'));
  for (const name of ['preflight', 'build-apk', 'build-ipa', 'publish-release']) {
    assert.ok(jobs[name], `release.yml must define ${name} job`);
    assert.ok(
      jobs[name].includes('.github/validate-release-tag.js'),
      `release.yml job ${name} must validate tag via .github/validate-release-tag.js`
    );
  }
});

test('P0-A: .github/validate-release-tag.js accepts valid tags and rejects malicious/invalid inputs', () => {
  // Valid stable tags
  assert.equal(validateReleaseTag({ rawTag: 'v1.3.0', pkgVersion: '1.3.0' }), 'v1.3.0');
  assert.equal(validateReleaseTag({ rawTag: 'v1.0.0', isDispatch: true, prerelease: false, pkgVersion: '1.3.0' }), 'v1.0.0');
  assert.equal(validateReleaseTag({ rawTag: 'v2.10.3', isDispatch: 'true', prerelease: 'false', pkgVersion: '1.3.0' }), 'v2.10.3');

  // Non-dispatch fallbacks for '', 'main', 'dev'
  for (const ref of ['', 'main', 'dev']) {
    assert.equal(validateReleaseTag({ rawTag: ref, isDispatch: false, pkgVersion: '1.3.0' }), 'v1.3.0');
  }

  // dev-build allowed strictly when isDispatch && prerelease
  assert.equal(validateReleaseTag({ rawTag: 'dev-build', isDispatch: true, prerelease: true, pkgVersion: '1.3.0' }), 'dev-build');
  assert.equal(validateReleaseTag({ rawTag: 'dev-build', isDispatch: 'true', prerelease: 'true', pkgVersion: '1.3.0' }), 'dev-build');

  // dev-build rejected on non-dispatch or non-prerelease
  assert.throws(() => validateReleaseTag({ rawTag: 'dev-build', isDispatch: false, prerelease: true, pkgVersion: '1.3.0' }));
  assert.throws(() => validateReleaseTag({ rawTag: 'dev-build', isDispatch: true, prerelease: false, pkgVersion: '1.3.0' }));
  assert.throws(() => validateReleaseTag({ rawTag: 'dev-build', isDispatch: false, prerelease: false, pkgVersion: '1.3.0' }));

  // Malicious and malformed inputs rejected
  const invalidTags = [
    'v1.3.0\nrm -rf /',
    'v1.3.0; id',
    '$(whoami)',
    '`id`',
    'v1.3.0-rc1',
    'v1.3',
    '../v1.3.0',
    'v1.3.0\x00',
    'v1.3.0\r',
    ' v1.3.0',
    'v1.3.0 ',
    'v1.3.0/extra',
    'v1.3.0\\extra',
    '',
  ];
  for (const bad of invalidTags) {
    assert.throws(
      () => validateReleaseTag({ rawTag: bad, isDispatch: true, prerelease: true, pkgVersion: '1.3.0' }),
      `must reject ${JSON.stringify(bad)}`
    );
  }

  // CLI smoke check: valid stdout + exit 0; injection exit non-zero
  const okCli = spawnSync(process.execPath, [VALIDATOR_SCRIPT], {
    env: { ...process.env, IS_DISPATCH: 'true', PRERELEASE: 'true', DISPATCH_TAG: 'dev-build', PKG_VERSION: '1.3.0' },
    encoding: 'utf8',
  });
  assert.equal(okCli.status, 0);
  assert.equal(okCli.stdout, 'dev-build\n');

  const badCli = spawnSync(process.execPath, [VALIDATOR_SCRIPT], {
    env: { ...process.env, IS_DISPATCH: 'true', PRERELEASE: 'false', DISPATCH_TAG: 'v1.3.0; id', PKG_VERSION: '1.3.0' },
    encoding: 'utf8',
  });
  assert.notEqual(badCli.status, 0);
});

test('P0-B: release.yml is strictly tag-push-only (v*), draft-only, with preflight before mobile-signing', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const onSection = sliceTopSection(releaseYml, 'on');
  assert.match(onSection, /^\s{2}push:\s*\n\s{4}tags:\s*\n\s{6}-\s*'v\*'\s*$/m, 'release.yml must trigger only on v* tag pushes');
  assert.doesNotMatch(onSection, /workflow_dispatch|workflow_call|schedule|pull_request|branches:/, 'release.yml must have no manual, reusable, schedule, branch-push, or PR triggers');

  const concurrencySection = sliceTopSection(releaseYml, 'concurrency');
  assert.match(concurrencySection, /^\s{2}group:\s*mobile-release-\$\{\{\s*github\.event_name\s*\}\}-\$\{\{\s*github\.ref\s*\}\}\s*$/m);
  assert.match(concurrencySection, /^\s{2}cancel-in-progress:\s*false\s*$/m, 'release.yml must not cancel an in-progress tag release');

  const jobs = sliceJobs(releaseYml);
  assert.deepEqual(Object.keys(jobs).sort(), ['build-apk', 'build-ipa', 'preflight', 'publish-release']);
  for (const [name, body] of Object.entries(jobs)) {
    const header = body.split('\n    steps:\n')[0];
    assert.match(
      header,
      /^\s{4}if:\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/'\)\s*$/m,
      `job ${name} must only run on push of refs/tags/*`
    );
    if (name === 'build-apk') {
      assert.match(header, /^\s{4}needs:\s*\[preflight\]\s*$/m, 'build-apk must wait for preflight before accessing mobile-signing');
      assert.match(header, /^\s{4}environment:\s*mobile-signing\s*$/m, 'build-apk must use environment: mobile-signing');
    } else if (name === 'build-ipa') {
      assert.match(header, /^\s{4}needs:\s*\[preflight\]\s*$/m, 'build-ipa must wait for preflight');
      assert.doesNotMatch(header, /^\s{4}environment:/m, 'build-ipa must not access mobile-signing environment');
      assert.doesNotMatch(body, /secrets\./, 'build-ipa must not reference any secrets');
    } else if (name === 'preflight') {
      assert.doesNotMatch(header, /^\s{4}environment:/m, 'preflight must not access mobile-signing environment');
      assert.doesNotMatch(body, /secrets\./, 'preflight must not reference any secrets');
    } else if (name === 'publish-release') {
      assert.match(header, /^\s{4}needs:\s*\[preflight,\s*build-apk,\s*build-ipa\]\s*$/m);
      assert.doesNotMatch(header, /^\s{4}environment:/m, 'publish-release must not access mobile-signing environment');
      assert.doesNotMatch(body, /secrets\./, 'publish-release must not reference any secrets');
    }
  }

  const pubJob = jobs['publish-release'] || '';
  const pubSteps = extractSteps(pubJob);
  const ghReleaseStep = pubSteps.find((s) => getStepName(s) === 'Upload or Replace GitHub Release Asset');
  assert.ok(ghReleaseStep, 'publish-release must use SHA-pinned softprops/action-gh-release');
  assert.match(ghReleaseStep, /^\s+draft:\s*true\s*$/m);
  assert.match(ghReleaseStep, /^\s+prerelease:\s*false\s*$/m);
  assert.match(ghReleaseStep, /^\s+make_latest:\s*['"]false['"]\s*$/m);
  assert.equal(pubSteps.filter((s) => s.includes('softprops/action-gh-release')).length, 1);
  assert.doesNotMatch(releaseYml, /dev-build/, 'release.yml must contain zero dev-build pre-release logic');
  assert.doesNotMatch(releaseYml, /^\s+draft:\s*false\s*$/m);
  assert.doesNotMatch(releaseYml, /^\s+prerelease:\s*true\s*$/m);
  assert.doesNotMatch(releaseYml, /^\s+make_latest:\s*['"]?true['"]?\s*$/m);
  assert.doesNotMatch(releaseYml, /gh\s+release\s+(create|edit\b[^\n]*--draft=false|upload)/);
});

test('P1-A: ci.yml triggers on dev, main, and workflow_dispatch and runs isolated fail-closed release signing check without secrets', () => {
  const ciYml = read('.github/workflows/ci.yml');
  const onSection = sliceTopSection(ciYml, 'on');
  assert.match(onSection, /push:\s*\n\s*branches:\s*\n(?:\s*-\s*[^\n]+\n)*?\s*-\s*main\b/);
  assert.match(onSection, /push:\s*\n\s*branches:\s*\n(?:\s*-\s*[^\n]+\n)*?\s*-\s*dev\b/);
  assert.match(onSection, /pull_request:\s*\n\s*branches:\s*\n(?:\s*-\s*[^\n]+\n)*?\s*-\s*main\b/);
  assert.match(onSection, /pull_request:\s*\n\s*branches:\s*\n(?:\s*-\s*[^\n]+\n)*?\s*-\s*dev\b/);
  assert.match(onSection, /^\s{2}workflow_dispatch:\s*$/m, 'ci.yml must allow workflow_dispatch for branch verification');

  assert.doesNotMatch(ciYml, /secrets\./, 'ci.yml must never reference signing or repo secrets');

  const jobs = sliceJobs(ciYml);
  const steps = extractSteps(jobs['test'] || '');
  const signingCheck = steps.find((s) => s.includes('validateSigningRelease'));
  assert.ok(signingCheck, 'ci.yml must run isolated :app:validateSigningRelease check');
  assert.doesNotMatch(ciYml, /validateSigning(?:Standard|Vivo)Release/, 'ci.yml must not reference legacy flavor signing tasks');
  assert.match(signingCheck, /unset\s+RELEASE_KEYSTORE_BASE64\s+ECLIPSE_KEYSTORE\s+ECLIPSE_KEYSTORE_PASSWORD\s+ECLIPSE_KEY_PASSWORD\s+ECLIPSE_KEY_ALIAS/);
  assert.match(signingCheck, /android\/eclipse-release\.jks/);
  assert.match(signingCheck, /Release signing is fail-closed\\\. Missing required input\\\(s\\\):/);
  assert.match(signingCheck, /if \[ "\$STATUS" -eq 0 \]; then[\s\S]*?exit 1/);
});

test('P1-B: least-privilege permissions, step-scoped signing secrets, and always() JKS cleanup', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const ciYml = read('.github/workflows/ci.yml');

  // Top-level permissions must be contents: read (no write) in both workflows
  const relTopPerms = sliceTopSection(releaseYml, 'permissions');
  assert.match(relTopPerms, /^\s+contents:\s*read\s*$/m);
  assert.doesNotMatch(relTopPerms, /\bwrite\b/);
  const ciTopPerms = sliceTopSection(ciYml, 'permissions');
  assert.match(ciTopPerms, /^\s+contents:\s*read\s*$/m);
  assert.doesNotMatch(ciTopPerms, /\bwrite\b/);

  // Only publish-release may grant contents: write
  const jobs = sliceJobs(releaseYml);
  for (const [name, body] of Object.entries(jobs)) {
    const jobHeader = body.split('\n    steps:\n')[0];
    if (name === 'publish-release') {
      assert.match(jobHeader, /^\s{4}permissions:\s*\n\s{6}contents:\s*write\s*$/m);
    } else {
      assert.doesNotMatch(jobHeader, /\bwrite\b/, `job ${name} must not have write permissions`);
    }
    // No workflow-level or job-level secrets
    assert.doesNotMatch(jobHeader, /secrets\./, `job ${name} must not expose secrets at job-level env`);
  }
  assert.doesNotMatch(sliceTopSection(releaseYml, 'env'), /secrets\./, 'release.yml must not expose secrets at workflow-level env');

  // Signing secrets strictly inside step-level env: blocks and JKS cleanup runs with if: always()
  const apkSteps = extractSteps(jobs['build-apk']);
  const decodeStep = apkSteps.find((s) => s.includes('Decode Release Keystore'));
  const buildStep = apkSteps.find((s) => s.includes('Build Android Release APK'));
  const cleanupStep = apkSteps.find((s) => s.includes('Cleanup Decoded Keystore'));
  assert.ok(decodeStep && decodeStep.includes('RELEASE_KEYSTORE_BASE64: ${{ secrets.RELEASE_KEYSTORE_BASE64 }}'));
  assert.match(decodeStep, /^\s+umask 077\s*$/m, 'Decode Release Keystore must restrict decoded keystore permissions with umask 077');
  assert.ok(buildStep && buildStep.includes('ECLIPSE_KEYSTORE_PASSWORD: ${{ secrets.ECLIPSE_KEYSTORE_PASSWORD }}'));
  assert.ok(buildStep && buildStep.includes('ECLIPSE_KEY_PASSWORD: ${{ secrets.ECLIPSE_KEY_PASSWORD }}'));
  assert.ok(buildStep && buildStep.includes('ECLIPSE_KEY_ALIAS: ${{ secrets.ECLIPSE_KEY_ALIAS }}'));
  assert.ok(cleanupStep, 'build-apk must clean up decoded keystore');
  assert.match(cleanupStep, /^\s+if:\s*always\(\)\s*$/m);
  assert.match(cleanupStep, /rm -f android\/eclipse-release\.jks/);

  // Count total references to signing secrets across release.yml (each appears once in step env)
  for (const sec of ['RELEASE_KEYSTORE_BASE64', 'ECLIPSE_KEYSTORE_PASSWORD', 'ECLIPSE_KEY_PASSWORD', 'ECLIPSE_KEY_ALIAS']) {
    const matches = releaseYml.match(new RegExp(`secrets\\.${sec}\\b`, 'g')) || [];
    assert.equal(matches.length, 1, `secrets.${sec} must appear exactly once (step-scoped env)`);
  }
});

test('P2-B: release.yml (build-apk and build-ipa) and ci.yml use npm ci', () => {
  const relJobs = sliceJobs(read('.github/workflows/release.yml'));
  const ciJobs = sliceJobs(read('.github/workflows/ci.yml'));

  for (const [label, body] of [
    ['release.yml build-apk', relJobs['build-apk']],
    ['release.yml build-ipa', relJobs['build-ipa']],
    ['ci.yml test', ciJobs['test']],
  ]) {
    assert.match(body, /run:\s*npm ci\b/, `${label} must install dependencies with npm ci`);
    assert.doesNotMatch(body, /run:\s*npm install\b/, `${label} must not use npm install`);
  }
});

function getStepName(stepText) {
  const m = stepText.match(/^      - name:\s*(.+?)\s*$/m);
  return m ? m[1] : '';
}

function getStepIndex(steps, name, jobLabel) {
  const matches = [];
  for (let i = 0; i < steps.length; i++) {
    if (getStepName(steps[i]) === name) matches.push(i);
  }
  assert.equal(matches.length, 1, `${jobLabel} must contain exactly one step named "${name}", found ${matches.length}`);
  return matches[0];
}

function getStepEnvSection(stepText) {
  const lines = stepText.split('\n');
  const start = lines.findIndex((l) => /^        env:\s*$/.test(l));
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() !== '' && !/^          /.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

test('release.yml enforces main-only source policy before builds/keystore decode and independently in publish-release', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const jobs = sliceJobs(releaseYml);

  // build-apk: checkout full history, setup node, validate source/ref strictly before JDK/install/build/keystore/prepare
  const apkSteps = extractSteps(jobs['build-apk']);
  const apkCheckout = getStepIndex(apkSteps, 'Checkout Repository', 'build-apk');
  const apkSetupNode = getStepIndex(apkSteps, 'Setup Node.js', 'build-apk');
  const apkRelTag = getStepIndex(apkSteps, 'Validate Release Source & Ref', 'build-apk');
  const apkSetupJava = getStepIndex(apkSteps, 'Setup Java JDK', 'build-apk');
  const apkInstall = getStepIndex(apkSteps, 'Install Dependencies', 'build-apk');
  const apkWebBundle = getStepIndex(apkSteps, 'Stamp Build Info & Build Web Bundle', 'build-apk');
  const apkCapSync = getStepIndex(apkSteps, 'Sync Capacitor Android', 'build-apk');
  const apkDecode = getStepIndex(apkSteps, 'Decode Release Keystore', 'build-apk');
  const apkBuild = getStepIndex(apkSteps, 'Build Android Release APK', 'build-apk');
  const apkPrepare = getStepIndex(apkSteps, 'Prepare APK Asset', 'build-apk');
  const apkMeta = getStepIndex(apkSteps, 'Inspect Release APK Metadata', 'build-apk');
  const apkUpload = getStepIndex(apkSteps, 'Upload APK Artifact', 'build-apk');
  const apkCleanup = getStepIndex(apkSteps, 'Cleanup Decoded Keystore', 'build-apk');

  assert.match(apkSteps[apkCheckout], /fetch-depth:\s*0/, 'build-apk checkout must fetch full history for origin/main ancestry check');
  assert.ok(apkCheckout < apkSetupNode, 'build-apk: Checkout Repository must precede Setup Node.js');
  assert.equal(apkRelTag, apkSetupNode + 1, 'build-apk: Validate Release Source & Ref must immediately follow Setup Node.js');
  for (const [label, idx] of [
    ['Setup Java JDK', apkSetupJava],
    ['Install Dependencies', apkInstall],
    ['Stamp Build Info & Build Web Bundle', apkWebBundle],
    ['Sync Capacitor Android', apkCapSync],
    ['Decode Release Keystore', apkDecode],
    ['Build Android Release APK', apkBuild],
    ['Prepare APK Asset', apkPrepare],
    ['Inspect Release APK Metadata', apkMeta],
    ['Upload APK Artifact', apkUpload],
    ['Cleanup Decoded Keystore', apkCleanup],
  ]) {
    assert.ok(apkRelTag < idx, `build-apk: Validate Release Source & Ref must run before ${label}`);
  }
  assert.ok(apkPrepare < apkMeta && apkMeta < apkUpload, 'build-apk: Inspect Release APK Metadata must run between Prepare APK Asset and Upload APK Artifact');
  assert.match(apkSteps[apkRelTag], /^\s+id:\s*rel_tag\s*$/m, 'build-apk: source validation step must have id: rel_tag');
  assert.match(getStepEnvSection(apkSteps[apkRelTag]), /^\s+VALIDATE_MODE:\s*source\s*$/m);
  assert.match(getStepEnvSection(apkSteps[apkRelTag]), /^\s+REQUIRE_RELEASE_NOTES:\s*'true'\s*$/m);
  assert.match(getStepEnvSection(apkSteps[apkRelTag]), /^\s+EVENT_NAME:\s*\$\{\{\s*github\.event_name\s*\}\}\s*$/m);
  assert.match(getStepEnvSection(apkSteps[apkRelTag]), /^\s+REF:\s*\$\{\{\s*github\.ref\s*\}\}\s*$/m);
  assert.match(getStepEnvSection(apkSteps[apkRelTag]), /^\s+COMMIT_SHA:\s*\$\{\{\s*github\.sha\s*\}\}\s*$/m);
  assert.match(apkSteps[apkRelTag], /git fetch --no-tags origin \+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.match(apkSteps[apkRelTag], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(apkSteps[apkRelTag], /target_tag=\$TARGET_TAG/);
  assert.match(
    getStepEnvSection(apkSteps[apkBuild]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-apk: Build Android Release APK must cross-check TARGET_TAG via env:'
  );
  assert.match(apkSteps[apkBuild], /TARGET_TAG.*!=.*"v\$\{ECLIPSE_VERSION_NAME\}"/);
  assert.doesNotMatch(apkSteps[apkBuild], /dev-build/);
  assert.match(
    getStepEnvSection(apkSteps[apkPrepare]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-apk: Prepare APK Asset must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.match(
    getStepEnvSection(apkSteps[apkMeta]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-apk: Inspect Release APK Metadata must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.ok(apkBuild < apkCleanup, 'build-apk: Cleanup Decoded Keystore must run after Build Android Release APK');
  assert.ok(apkCleanup < apkUpload, 'build-apk: Cleanup Decoded Keystore must run before Upload APK Artifact');

  // build-ipa: checkout full history, setup node, validate source/ref strictly before install/bundle/sync/compile/package/sidestore
  const ipaSteps = extractSteps(jobs['build-ipa']);
  const ipaCheckout = getStepIndex(ipaSteps, 'Checkout Repository', 'build-ipa');
  const ipaSetupNode = getStepIndex(ipaSteps, 'Setup Node.js', 'build-ipa');
  const ipaRelTag = getStepIndex(ipaSteps, 'Validate Release Source & Ref', 'build-ipa');
  const ipaInstall = getStepIndex(ipaSteps, 'Install Dependencies', 'build-ipa');
  const ipaWebBundle = getStepIndex(ipaSteps, 'Stamp Build Info & Build Web Bundle', 'build-ipa');
  const ipaCapSync = getStepIndex(ipaSteps, 'Sync Capacitor iOS', 'build-ipa');
  const ipaCompile = getStepIndex(ipaSteps, 'Clean Output & Compile iOS (unsigned)', 'build-ipa');
  const ipaPackage = getStepIndex(ipaSteps, 'Package & Verify Unsigned Eclipse.ipa', 'build-ipa');
  const ipaSideStore = getStepIndex(ipaSteps, 'Write SideStore / AltStore source', 'build-ipa');

  assert.match(ipaSteps[ipaCheckout], /fetch-depth:\s*0/, 'build-ipa checkout must fetch full history for origin/main ancestry check');
  assert.ok(ipaCheckout < ipaSetupNode, 'build-ipa: Checkout Repository must precede Setup Node.js');
  assert.equal(ipaRelTag, ipaSetupNode + 1, 'build-ipa: Validate Release Source & Ref must immediately follow Setup Node.js');
  for (const [label, idx] of [
    ['Install Dependencies', ipaInstall],
    ['Stamp Build Info & Build Web Bundle', ipaWebBundle],
    ['Sync Capacitor iOS', ipaCapSync],
    ['Clean Output & Compile iOS (unsigned)', ipaCompile],
    ['Package & Verify Unsigned Eclipse.ipa', ipaPackage],
    ['Write SideStore / AltStore source', ipaSideStore],
  ]) {
    assert.ok(ipaRelTag < idx, `build-ipa: Validate Release Source & Ref must run before ${label}`);
  }
  assert.match(ipaSteps[ipaRelTag], /^\s+id:\s*rel_tag\s*$/m, 'build-ipa: source validation step must have id: rel_tag');
  assert.match(getStepEnvSection(ipaSteps[ipaRelTag]), /^\s+VALIDATE_MODE:\s*source\s*$/m);
  assert.match(getStepEnvSection(ipaSteps[ipaRelTag]), /^\s+REQUIRE_RELEASE_NOTES:\s*'true'\s*$/m);
  assert.match(ipaSteps[ipaRelTag], /git fetch --no-tags origin \+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.match(ipaSteps[ipaRelTag], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(ipaSteps[ipaRelTag], /target_tag=\$TARGET_TAG/);
  assert.match(getStepEnvSection(ipaSteps[ipaCompile]), /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m);
  assert.match(ipaSteps[ipaCompile], /TARGET_TAG.*!=.*"v\$\{IOS_VERSION\}"/);
  assert.match(ipaSteps[ipaCompile], /rm -rf build Payload build-artifacts/);
  assert.match(
    getStepEnvSection(ipaSteps[ipaPackage]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-ipa: Package & Verify Unsigned Eclipse.ipa must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.match(
    getStepEnvSection(ipaSteps[ipaSideStore]),
    /^\s+TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-ipa: Write SideStore / AltStore source must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.match(
    getStepEnvSection(ipaSteps[ipaSideStore]),
    /^\s+IS_DISPATCH:\s*'false'\s*$/m,
    'build-ipa: SideStore generation must never run in dispatch mode'
  );
  assert.match(
    getStepEnvSection(ipaSteps[ipaSideStore]),
    /^\s+PRERELEASE:\s*'false'\s*$/m,
    'build-ipa: SideStore generation must never set prerelease=true'
  );

  // publish-release: independent source/tag validation before artifact download, notes, manifest, and release upload
  const pubJob = jobs['publish-release'];
  assert.doesNotMatch(
    pubJob,
    /needs\.(build-apk|build-ipa)\.outputs/,
    'publish-release must never consume tag outputs from build-apk or build-ipa'
  );
  const pubSteps = extractSteps(pubJob);
  const pubCheckout = getStepIndex(pubSteps, 'Checkout Repository', 'publish-release');
  const pubSetupNode = getStepIndex(pubSteps, 'Setup Node.js', 'publish-release');
  const pubRelMeta = getStepIndex(pubSteps, 'Validate Release Source & Tag', 'publish-release');
  const pubDownload = getStepIndex(pubSteps, 'Download all artifacts', 'publish-release');
  const pubNotes = getStepIndex(pubSteps, 'Prepare Release Notes', 'publish-release');
  const pubManifest = getStepIndex(pubSteps, 'Generate Auto-Updater latest.json Manifest', 'publish-release');
  const pubUpload = getStepIndex(pubSteps, 'Upload or Replace GitHub Release Asset', 'publish-release');

  assert.match(pubSteps[pubCheckout], /fetch-depth:\s*0/);
  assert.ok(pubCheckout < pubSetupNode);
  assert.equal(pubRelMeta, pubSetupNode + 1, 'publish-release: Validate Release Source & Tag must immediately follow Setup Node.js');
  assert.ok(pubRelMeta < pubDownload, 'publish-release: source/tag validation must run before downloading artifacts');
  assert.ok(pubDownload < pubNotes, 'publish-release: artifact download must run before release notes resolution');
  assert.ok(pubNotes < pubManifest, 'publish-release: release notes resolution must run before latest.json manifest generation');
  assert.ok(pubManifest < pubUpload, 'publish-release: latest.json manifest generation must run before release upload');
  assert.match(pubSteps[pubRelMeta], /^\s+id:\s*rel_meta\s*$/m);
  assert.match(getStepEnvSection(pubSteps[pubRelMeta]), /^\s+VALIDATE_MODE:\s*source\s*$/m);
  assert.match(getStepEnvSection(pubSteps[pubRelMeta]), /^\s+REQUIRE_RELEASE_NOTES:\s*'true'\s*$/m);
  assert.match(pubSteps[pubRelMeta], /git fetch --no-tags origin \+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.match(pubSteps[pubRelMeta], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(pubSteps[pubRelMeta], /is_prerelease=false/);
  assert.match(
    getStepEnvSection(pubSteps[pubManifest]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_meta\.outputs\.target_tag\s*\}\}\s*$/m,
    'publish-release: latest.json step must receive independently validated tag via env:'
  );
  assert.match(pubSteps[pubManifest], /require\("\.\.\/\.github\/validate-release-tag\.js"\)/);
  assert.match(pubSteps[pubManifest], /const\s+\{\s*tag,\s*version,\s*versionCode\s*\}\s*=\s*validateReleaseSource\(/);
  assert.match(pubSteps[pubManifest], /checkAncestorOfMain\(process\.env\.COMMIT_SHA,\s*"origin\/main",\s*"\.\."\)/);
  assert.match(pubSteps[pubManifest], /const stableApkFile = requireExactAsset\("Eclipse\.apk"\)/);
  assert.match(pubSteps[pubManifest], /const taggedApkFile = requireExactAsset\(universalApkName\)/);
  assert.match(pubSteps[pubManifest], /stableHash !== taggedHash \|\| stableSize !== taggedSize/);
  assert.match(pubSteps[pubManifest], /universal:\s*\{\s*\.\.\.universalPkg\s*\}/);
  assert.match(pubSteps[pubManifest], /standard:\s*\{\s*packageName: universalPkg\.packageName, url: "https:\/\/eclipse-player\.vercel\.app\/\?update=1"\s*\}/);
  assert.doesNotMatch(pubSteps[pubManifest], /vivo:/, 'latest.json must not emit packages.vivo');
});

test('single Universal Android app variant in android/app/build.gradle and source sets', () => {
  const gradle = read('android/app/build.gradle');
  const pkg = JSON.parse(read('package.json'));

  assert.doesNotMatch(gradle, /\bproductFlavors\b/, 'build.gradle must not declare productFlavors');
  assert.doesNotMatch(gradle, /\bflavorDimensions\b/, 'build.gradle must not declare flavorDimensions');
  assert.doesNotMatch(gradle, /\bvivo\b/i, 'build.gradle must not contain vivo flavor config');
  assert.doesNotMatch(gradle, /com\.spotify\.music/, 'build.gradle must not reference legacy Vivo package ID');

  const appIds = [...gradle.matchAll(/applicationId\s+["']([^"']+)["']/g)].map((m) => m[1]);
  assert.deepEqual(appIds, ['com.valzevox.eclipsemobile'], 'build.gradle must declare single canonical applicationId');

  const [maj, min, pat] = String(pkg.version).split('.').map(Number);
  assert.equal(maj * 10000 + min * 100 + pat, 10301, 'versionCode for 1.3.1 must equal 10301');
  assert.match(gradle, /def semverCode = maj \* 10000 \+ min \* 100 \+ pat/);
  assert.match(gradle, /tasks\.matching \{ it\.name ==~ \/\^\(\?:pre\|validateSigning\|package\|assemble\|bundle\)\.\*Release\.\*\/ \}/);

  const srcDirs = fs.readdirSync(path.join(ROOT, 'android', 'app', 'src'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(srcDirs, ['androidTest', 'main', 'test'], 'android/app/src must not contain flavor-only source sets');
});

test('ci.yml and release.yml enforce exact count === 1 Universal APK and forbid legacy Vivo APK assets', () => {
  const ciYml = read('.github/workflows/ci.yml');
  const releaseYml = read('.github/workflows/release.yml');

  for (const [name, yml] of [['ci.yml', ciYml], ['release.yml', releaseYml]]) {
    assert.doesNotMatch(yml, /Eclipse-vivo\.apk/i, `${name} must not emit Eclipse-vivo.apk`);
    assert.doesNotMatch(yml, /Eclipse-\$\{?TARGET_TAG\}?-vivo\.apk/i, `${name} must not emit versioned vivo APK`);
    assert.doesNotMatch(yml, /app-(?:vivo|standard)-debug\.apk/i, `${name} must not expect flavor debug APKs`);
    assert.doesNotMatch(yml, /com\.spotify\.music/, `${name} must not reference legacy Vivo package ID`);
    assert.doesNotMatch(yml, /packages\.vivo|vivoApkName|\bvivo:\s*\{/, `${name} must not emit packages.vivo`);
  }

  // ci.yml debug APK inspection enforces exact count === 1 and basename app-debug.apk
  const ciSteps = extractSteps(sliceJobs(ciYml)['test'] || '');
  const ciVerify = ciSteps.find((s) => getStepName(s) === 'Verify and Inspect Built APKs');
  assert.ok(ciVerify, 'ci.yml must include Verify and Inspect Built APKs step');
  assert.match(ciVerify, /\[ "\$count" -ne 1 \]/);
  assert.match(ciVerify, /\[ "\$BASE_NAME" != "app-debug\.apk" \]/);
  assert.match(ciVerify, /\*vivo\*\|\*standard\*/);

  // release.yml Prepare APK Asset enforces exact count === 1, signed release, case-insensitive flavor ban, and identical SHA-256/SHA-512/size copies
  const relJobs = sliceJobs(releaseYml);
  const apkSteps = extractSteps(relJobs['build-apk'] || '');
  const apkPrepare = apkSteps.find((s) => getStepName(s) === 'Prepare APK Asset');
  assert.ok(apkPrepare, 'release.yml build-apk must include Prepare APK Asset step');
  assert.match(apkPrepare, /\[ "\$count" -ne 1 \]/);
  assert.match(apkPrepare, /grep -qiE 'vivo\|standard'/);
  assert.match(apkPrepare, /\*unsigned\*/);
  assert.match(apkPrepare, /\*debug\*/);
  assert.match(apkPrepare, /\*release\*\.apk/);
  assert.match(apkPrepare, /STAGED_COUNT/);
  assert.match(apkPrepare, /sha256sum/);
  assert.match(apkPrepare, /sha512sum/);
  assert.match(apkPrepare, /cp "\$UNIVERSAL_APK" "build-artifacts\/Eclipse-\$\{TARGET_TAG\}\.apk"/);
  assert.match(apkPrepare, /cp "\$UNIVERSAL_APK" "build-artifacts\/Eclipse\.apk"/);

  // Run the actual Prepare APK Asset bash script against valid and negative cases
  const bashBin = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
  if (fs.existsSync(bashBin) || process.platform !== 'win32') {
    const runBlock = extractRunBlocks(apkPrepare)[0];
    assert.ok(runBlock, 'Prepare APK Asset must have a run: block');
    const runPrepare = (files) => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-prep-apk-'));
      try {
        for (const rel of files) {
          const full = path.join(tmp, 'android', 'app', 'build', 'outputs', 'apk', rel);
          fs.mkdirSync(path.dirname(full), { recursive: true });
          fs.writeFileSync(full, Buffer.from(`PK\x03\x04payload-${rel}`));
        }
        const res = spawnSync(bashBin, ['-e', '-c', runBlock.text], {
          cwd: tmp,
          env: { ...process.env, TARGET_TAG: 'v1.3.0' },
          encoding: 'utf8',
        });
        const outDir = path.join(tmp, 'build-artifacts');
        const outFiles = fs.existsSync(outDir) ? fs.readdirSync(outDir).sort() : [];
        let identical = false;
        if (outFiles.length === 2 && outFiles[0] === 'Eclipse-v1.3.0.apk' && outFiles[1] === 'Eclipse.apk') {
          const a = fs.readFileSync(path.join(outDir, 'Eclipse.apk'));
          const b = fs.readFileSync(path.join(outDir, 'Eclipse-v1.3.0.apk'));
          identical = a.length > 0 && a.equals(b);
        }
        return { status: res.status, output: `${res.stdout}\n${res.stderr}`, outFiles, identical };
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    };

    const ok = runPrepare(['release/app-release.apk']);
    assert.equal(ok.status, 0, `expected 1 universal release APK to pass: ${ok.output}`);
    assert.deepEqual(ok.outFiles, ['Eclipse-v1.3.0.apk', 'Eclipse.apk']);
    assert.equal(ok.identical, true, 'Eclipse.apk and Eclipse-v1.3.0.apk must be byte-identical');

    for (const [label, files] of [
      ['0 APKs', []],
      ['2 APKs', ['release/app-release.apk', 'release/app-extra-release.apk']],
      ['vivo flavor', ['vivo/release/app-vivo-release.apk']],
      ['Vivo mixed-case flavor', ['Vivo/release/app-Vivo-release.apk']],
      ['standard flavor', ['standard/release/app-standard-release.apk']],
      ['unsigned release', ['release/app-release-unsigned.apk']],
      ['debug APK', ['debug/app-debug.apk']],
    ]) {
      const bad = runPrepare(files);
      assert.notEqual(bad.status, 0, `Prepare APK Asset must reject ${label}`);
    }
  }

  // release.yml latest.json checks zero *vivo*.apk, exact apk allowlist, 64-byte SHA-512, and sets packages.universal + exact standard alias
  const pubSteps = extractSteps(relJobs['publish-release'] || '');
  const manifestStep = pubSteps.find((s) => getStepName(s) === 'Generate Auto-Updater latest.json Manifest');
  assert.ok(manifestStep);
  assert.match(manifestStep, /\/vivo\.\*\\\.apk\$\/i/);
  assert.match(manifestStep, /Unexpected APK asset set in release-assets\//);
  assert.match(manifestStep, /Buffer\.from\(stableHash,\s*"base64"\)\.length !== 64/);
  assert.match(manifestStep, /packageName:\s*"com\.valzevox\.eclipsemobile"/);
  assert.match(manifestStep, /url:\s*`\$\{baseUrl\}\/Eclipse\.apk`/);
  assert.match(manifestStep, /fallbackUrl:\s*`\$\{baseUrl\}\/\$\{universalApkName\}`/);
  assert.match(manifestStep, /sha512:\s*stableHash/);
  assert.match(manifestStep, /size:\s*stableSize/);
});

function initTempGitRepo(tmp) {
  const git = (args) => {
    const res = spawnSync('git', args, {
      cwd: tmp,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };

  git(['init', '-b', 'main']);
  fs.mkdirSync(path.join(tmp, '.github'), { recursive: true });
  fs.copyFileSync(VALIDATOR_SCRIPT, path.join(tmp, '.github', 'validate-release-tag.js'));
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.3.0' }));
  git(['add', '.']);
  git(['commit', '-m', 'chore: initial main commit']);
  const mainSha = git(['rev-parse', 'HEAD']);
  git(['update-ref', 'refs/remotes/origin/main', mainSha]);

  // Create a commit NOT reachable from origin/main
  git(['checkout', '-b', 'side-branch']);
  fs.writeFileSync(path.join(tmp, 'side.txt'), 'not on main\n');
  git(['add', 'side.txt']);
  git(['commit', '-m', 'feat: side commit']);
  const sideSha = git(['rev-parse', 'HEAD']);
  git(['checkout', 'main']);

  return { git, mainSha, sideSha };
}

test('ci.yml inspects app-debug.apk metadata strictly and fails loudly when aapt/aapt2/apkanalyzer are missing', () => {
  const ciYml = read('.github/workflows/ci.yml');
  const pkg = JSON.parse(read('package.json'));
  const { version, versionCode } = parseSemver(pkg.version);
  assert.equal(version, '1.3.1');
  assert.equal(versionCode, 10301);

  const ciSteps = extractSteps(sliceJobs(ciYml)['test'] || '');
  const verifyIdx = getStepIndex(ciSteps, 'Verify and Inspect Built APKs', 'ci.yml test');
  const metaIdx = getStepIndex(ciSteps, 'Inspect Debug APK Metadata', 'ci.yml test');
  const signingIdx = getStepIndex(ciSteps, 'Verify Release Signing Fails Closed (No Secrets)', 'ci.yml test');
  assert.ok(verifyIdx < metaIdx && metaIdx < signingIdx, 'Inspect Debug APK Metadata must run between APK verify and signing check');

  const metaStep = ciSteps[metaIdx];
  assert.match(metaStep, /EXPECTED_PKG="com\.valzevox\.eclipsemobile"/);
  assert.match(metaStep, /EXPECTED_VERSION=/);
  assert.match(metaStep, /EXPECTED_CODE=.*maj\*10000\+min\*100\+pat/);
  assert.match(metaStep, /ANDROID_HOME/);
  assert.match(metaStep, /ANDROID_SDK_ROOT/);
  assert.match(metaStep, /aapt2/);
  assert.match(metaStep, /aapt/);
  assert.match(metaStep, /apkanalyzer/);
  assert.match(metaStep, /Could not locate Android SDK aapt2, aapt, or apkanalyzer[\s\S]*?exit 1/);
  assert.match(metaStep, /APK packageName mismatch[\s\S]*?exit 1/);
  assert.match(metaStep, /APK versionCode mismatch[\s\S]*?exit 1/);
  assert.match(metaStep, /APK versionName mismatch[\s\S]*?exit 1/);
  assert.doesNotMatch(metaStep, /sed -n "s\/\.\*(?:name|versionCode|versionName)=/, 'must not use greedy sed matching on aapt2 badging line');

  // Verify the exact attribute regexes extracted from ci.yml against the real aapt2 line (incl. *Codename/*BuildVersion* suffixes).
  const parseAttr = (envVar, line) => {
    const m = metaStep.match(new RegExp(`${envVar}="\\$\\(PKG_LINE="\\$PKG_LINE" node -e "([^"]+)"\\)"`));
    assert.ok(m, `Inspect Debug APK Metadata must extract ${envVar} with exact-boundary Node regex`);
    const res = spawnSync(process.execPath, ['-e', m[1]], {
      env: { ...process.env, PKG_LINE: line },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `${envVar} parser failed: ${res.stderr}`);
    return res.stdout;
  };
  const realAapt2Line = "package: name='com.valzevox.eclipsemobile' versionCode='10300' versionName='1.3.0' platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersion='36' compileSdkVersionCodename='16'";
  assert.equal(parseAttr('ACTUAL_PKG', realAapt2Line), 'com.valzevox.eclipsemobile');
  assert.equal(parseAttr('ACTUAL_CODE', realAapt2Line), '10300');
  assert.equal(parseAttr('ACTUAL_VERSION', realAapt2Line), '1.3.0');
  const suffixedOnly = "package: platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersionCodename='16'";
  assert.equal(parseAttr('ACTUAL_PKG', suffixedOnly), '');
  assert.equal(parseAttr('ACTUAL_CODE', suffixedOnly), '');
  assert.equal(parseAttr('ACTUAL_VERSION', suffixedOnly), '');
});

test('release.yml inspects release APK metadata with exact-boundary regexes and verifies non-debug signature via apksigner', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const apkSteps = extractSteps(sliceJobs(releaseYml)['build-apk'] || '');
  const metaStep = apkSteps.find((s) => getStepName(s) === 'Inspect Release APK Metadata');
  assert.ok(metaStep, 'release.yml build-apk must include Inspect Release APK Metadata step');

  assert.match(metaStep, /EXPECTED_PKG="com\.valzevox\.eclipsemobile"/);
  assert.match(metaStep, /parseSemver\(require\('\.\/package\.json'\)\.version\)\.tag/);
  assert.match(metaStep, /parseSemver\(require\('\.\/package\.json'\)\.version\)\.version/);
  assert.match(metaStep, /parseSemver\(require\('\.\/package\.json'\)\.version\)\.versionCode/);
  assert.match(metaStep, /TARGET_TAG.*!=.*EXPECTED_TAG/);
  assert.match(metaStep, /aapt2/);
  assert.match(metaStep, /aapt/);
  assert.match(metaStep, /apkanalyzer/);
  assert.match(metaStep, /apksigner/);
  assert.match(metaStep, /apksigner.*verify|"\$APKSIGNER_TOOL" verify "\$APK"/);
  assert.match(metaStep, /CN=Android Debug/);
  assert.match(metaStep, /Could not locate Android SDK aapt2, aapt, or apkanalyzer[\s\S]*?exit 1/);
  assert.match(metaStep, /Could not locate Android SDK apksigner[\s\S]*?exit 1/);
  assert.doesNotMatch(metaStep, /sed -n "s\/\.\*(?:name|versionCode|versionName)=/, 'must not use greedy sed matching on aapt2 badging line');

  const parseAttr = (envVar, line) => {
    const m = metaStep.match(new RegExp(`${envVar}="\\$\\(PKG_LINE="\\$PKG_LINE" node -e "([^"]+)"\\)"`));
    assert.ok(m, `Inspect Release APK Metadata must extract ${envVar} with exact-boundary Node regex`);
    const res = spawnSync(process.execPath, ['-e', m[1]], {
      env: { ...process.env, PKG_LINE: line },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `${envVar} parser failed: ${res.stderr}`);
    return res.stdout;
  };
  const realAapt2Line = "package: name='com.valzevox.eclipsemobile' versionCode='10300' versionName='1.3.0' platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersion='36' compileSdkVersionCodename='16'";
  assert.equal(parseAttr('ACTUAL_PKG', realAapt2Line), 'com.valzevox.eclipsemobile');
  assert.equal(parseAttr('ACTUAL_CODE', realAapt2Line), '10300');
  assert.equal(parseAttr('ACTUAL_VERSION', realAapt2Line), '1.3.0');
  const suffixedOnly = "package: platformBuildVersionName='16' platformBuildVersionCode='36' compileSdkVersionCodename='16'";
  assert.equal(parseAttr('ACTUAL_PKG', suffixedOnly), '');
  assert.equal(parseAttr('ACTUAL_CODE', suffixedOnly), '');
  assert.equal(parseAttr('ACTUAL_VERSION', suffixedOnly), '');
});

test('release.yml pins exact production APK signer SHA-256 and rejects compromised/malformed/missing/multi signers', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const apkSteps = extractSteps(sliceJobs(releaseYml)['build-apk'] || '');
  const metaStep = apkSteps.find((s) => getStepName(s) === 'Inspect Release APK Metadata');
  assert.ok(metaStep, 'release.yml build-apk must include Inspect Release APK Metadata step');
  assert.match(metaStep, /EXPECTED_CERT_SHA256:\s*'37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358'/);
  assert.match(metaStep, /COMPROMISED_CERT_SHA256:\s*'52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8'/);
  assert.match(metaStep, /"\$APKSIGNER_TOOL" verify --verbose --print-certs/);

  const block = extractRunBlocks(metaStep)[0].text;
  const heredoc = block.match(/CERT_INFO="\$CERT_INFO" node - <<'EOF'\n([\s\S]*?)\n[ ]*EOF/);
  assert.ok(heredoc, 'Inspect Release APK Metadata must include exact Node certificate pin script');
  const pinScript = heredoc[1].replace(/^          /gm, '');

  const expected = '37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358';
  const compromised = '52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8';
  const runPin = (certInfo) => spawnSync(process.execPath, ['-'], {
    input: pinScript,
    env: {
      ...process.env,
      EXPECTED_CERT_SHA256: expected,
      COMPROMISED_CERT_SHA256: compromised,
      CERT_INFO: certInfo,
    },
    encoding: 'utf8',
  });

  // Exact match (both raw lowercase and colon-separated uppercase)
  assert.equal(runPin(`Signer #1 certificate DN: CN=Eclipse Mobile Release\nSigner #1 certificate SHA-256 digest: ${expected}\n`).status, 0);
  const formatted = expected.toUpperCase().match(/.{2}/g).join(':');
  assert.equal(runPin(`Signer #1 certificate DN: CN=Eclipse Mobile Release\nSigner #1 certificate SHA-256 digest: ${formatted}\n`).status, 0);

  // Compromised historical cert -> fail
  const oldRes = runPin(`Signer #1 certificate DN: CN=Legacy\nSigner #1 certificate SHA-256 digest: ${compromised}\n`);
  assert.notEqual(oldRes.status, 0);
  assert.match(oldRes.stderr, /compromised/i);

  // Wrong valid cert -> fail
  const wrongRes = runPin(`Signer #1 certificate DN: CN=Other\nSigner #1 certificate SHA-256 digest: ${'a'.repeat(64)}\n`);
  assert.notEqual(wrongRes.status, 0);
  assert.match(wrongRes.stderr, /mismatch/i);

  // Android Debug cert -> fail
  const dbgRes = runPin(`Signer #1 certificate DN: CN=Android Debug\nSigner #1 certificate SHA-256 digest: ${expected}\n`);
  assert.notEqual(dbgRes.status, 0);
  assert.match(dbgRes.stderr, /Android Debug/);

  // Malformed digest -> fail
  const badFmt = runPin('Signer #1 certificate DN: CN=Test\nSigner #1 certificate SHA-256 digest: not-hex-1234\n');
  assert.notEqual(badFmt.status, 0);
  assert.match(badFmt.stderr, /Malformed/);

  // Missing cert digest -> fail
  const missing = runPin('Verifies\n');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /No signer certificate/);

  // Multiple signers -> fail
  const multi = runPin(
    `Signer #1 certificate SHA-256 digest: ${expected}\nSigner #2 certificate SHA-256 digest: ${expected}\n`
  );
  assert.notEqual(multi.status, 0);
  assert.match(multi.stderr, /Expected exactly 1 signer/);
});

test('release.yml build-ipa validates unsigned IPA integrity, codesign presence/failure, and Info.plist metadata', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const ipaJob = sliceJobs(releaseYml)['build-ipa'] || '';
  assert.doesNotMatch(ipaJob, /\b(?:mapfile|readarray)\b/, 'release.yml build-ipa on macOS Bash 3.2 must not use mapfile/readarray');
  const ipaSteps = extractSteps(ipaJob);
  const pkgStep = ipaSteps.find((s) => getStepName(s) === 'Package & Verify Unsigned Eclipse.ipa');
  assert.ok(pkgStep, 'build-ipa must include Package & Verify Unsigned Eclipse.ipa');

  for (const required of [
    'command -v codesign',
    'codesign --verify --strict',
    '_CodeSignature',
    'embedded.mobileprovision',
    'unzip -t',
    'zipinfo -1',
    '\\.mobileprovision$',
    '\\.p12$',
    '\\.xcarchive/',
    'CFBundleIdentifier',
    'CFBundleShortVersionString',
    'CFBundleVersion',
    'MinimumOSVersion',
    'PlugIns/EclipseWidgets.appex/Info.plist',
  ]) {
    assert.ok(pkgStep.includes(required), `build-ipa package/verify step missing: ${required}`);
  }

  const block = extractRunBlocks(pkgStep)[0].text;
  const heredoc = block.match(/node - "\$\{TMP_JSON\}" "\$\{TMP_WIDGET_JSON\}" <<'EOF'\n([\s\S]*?)\n[ ]*EOF/);
  assert.ok(heredoc, 'build-ipa must include Info.plist and widget Info.plist Node validation script');
  const plistScript = heredoc[1].replace(/^          /gm, '');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-rel-plist-'));
  try {
    const plistPath = path.join(tmp, 'Info.plist.json');
    const widgetPlistPath = path.join(tmp, 'WidgetInfo.plist.json');
    const runPlist = (payload, widgetPayload = { CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300' }) => {
      fs.writeFileSync(plistPath, JSON.stringify(payload), 'utf8');
      fs.writeFileSync(widgetPlistPath, JSON.stringify(widgetPayload), 'utf8');
      return spawnSync(process.execPath, ['-', plistPath, widgetPlistPath], {
        input: plistScript,
        env: {
          ...process.env,
          EXPECTED_BUNDLE_ID: 'com.valzevox.eclipsemobile',
          IOS_VERSION: '1.3.0',
          IOS_BUILD: '10300',
          EXPECTED_MIN_OS: '16.2',
        },
        encoding: 'utf8',
      });
    };

    assert.equal(runPlist({
      CFBundleIdentifier: 'com.valzevox.eclipsemobile',
      CFBundleShortVersionString: '1.3.0',
      CFBundleVersion: '10300',
      MinimumOSVersion: '16.2',
    }).status, 0);

    for (const [label, bad, widgetBad] of [
      ['wrong bundle ID', { CFBundleIdentifier: 'com.example.bad', CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300', MinimumOSVersion: '16.2' }],
      ['wrong version', { CFBundleIdentifier: 'com.valzevox.eclipsemobile', CFBundleShortVersionString: '1.2.0', CFBundleVersion: '10300', MinimumOSVersion: '16.2' }],
      ['wrong build', { CFBundleIdentifier: 'com.valzevox.eclipsemobile', CFBundleShortVersionString: '1.3.0', CFBundleVersion: '99', MinimumOSVersion: '16.2' }],
      ['wrong minOS', { CFBundleIdentifier: 'com.valzevox.eclipsemobile', CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300', MinimumOSVersion: '15.0' }],
      ['mismatched widget short version', { CFBundleIdentifier: 'com.valzevox.eclipsemobile', CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300', MinimumOSVersion: '16.2' }, { CFBundleShortVersionString: '1.2.9', CFBundleVersion: '10300' }],
      ['mismatched widget build version', { CFBundleIdentifier: 'com.valzevox.eclipsemobile', CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300', MinimumOSVersion: '16.2' }, { CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10299' }],
    ]) {
      assert.notEqual(runPlist(bad, widgetBad).status, 0, `must reject ${label}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('validateReleaseSource(), validateReleaseNotesFile(), and CLI enforce stable tags from main only, versionCode, and notes', () => {
  // workflow_dispatch is forbidden for production release.yml on ALL refs including dev and main
  for (const ref of ['refs/heads/main', 'refs/heads/dev', 'refs/heads/release/v1.3.0-prep', 'refs/heads/fix/foo', 'refs/tags/v1.3.0', '']) {
    assert.throws(
      () => validateReleaseSource({ eventName: 'workflow_dispatch', ref, isAncestorOfMain: true, pkgVersion: '1.3.0' }),
      /workflow_dispatch is forbidden/,
      `must reject workflow_dispatch from ${JSON.stringify(ref)}`
    );
  }

  // push from non-tag refs (dev, release/*, fix/*, main) -> rejected
  for (const badRef of ['refs/heads/main', 'refs/heads/dev', 'refs/heads/release/v1.3.0', 'refs/heads/fix/foo', '']) {
    assert.throws(
      () => validateReleaseSource({ eventName: 'push', ref: badRef, isAncestorOfMain: true, pkgVersion: '1.3.0' }),
      /Unsupported push ref/,
      `must reject push to ${JSON.stringify(badRef)}`
    );
  }

  // push tag v1.3.0 reachable from origin/main matching package.json 1.3.0 and versionCode 10300 -> allowed
  const pushOk = validateReleaseSource({
    eventName: 'push',
    ref: 'refs/tags/v1.3.0',
    sha: 'abcdef1234567890',
    mainSha: '1234567890abcdef',
    isAncestorOfMain: true,
    pkgVersion: '1.3.0',
    expectedVersionCode: '10300',
  });
  assert.deepEqual(pushOk, {
    tag: 'v1.3.0',
    version: '1.3.0',
    versionCode: 10300,
    eventName: 'push',
    ref: 'refs/tags/v1.3.0',
    canPublish: true,
    isPrerelease: false,
  });

  // versionCode mismatch -> rejected
  assert.throws(
    () => validateReleaseSource({
      eventName: 'push',
      ref: 'refs/tags/v1.3.0',
      isAncestorOfMain: true,
      pkgVersion: '1.3.0',
      expectedVersionCode: '10200',
    }),
    /versionCode mismatch/
  );

  // push tag NOT reachable from origin/main (false or omitted) -> rejected
  for (const flag of [false, undefined, null]) {
    assert.throws(
      () => validateReleaseSource({
        eventName: 'push',
        ref: 'refs/tags/v1.3.0',
        sha: 'deadbeef',
        isAncestorOfMain: flag,
        pkgVersion: '1.3.0',
      }),
      /not reachable from origin\/main/
    );
  }

  // push tag version mismatch -> rejected
  assert.throws(
    () => validateReleaseSource({
      eventName: 'push',
      ref: 'refs/tags/v1.2.9',
      isAncestorOfMain: true,
      pkgVersion: '1.3.0',
    }),
    /does not match package\.json/
  );

  // push dev-build / prerelease / malformed / injection tags -> rejected
  for (const badTag of ['dev-build', 'v1.3.0-rc1', 'v1.3.0; id', 'v1.3', '../v1.3.0', 'v1.3.0\nrm -rf /']) {
    assert.throws(
      () => validateReleaseSource({
        eventName: 'push',
        ref: `refs/tags/${badTag}`,
        isAncestorOfMain: true,
        pkgVersion: '1.3.0',
      }),
      `must reject push tag ${JSON.stringify(badTag)}`
    );
  }

  // unsupported event -> rejected
  assert.throws(
    () => validateReleaseSource({ eventName: 'pull_request', ref: 'refs/heads/main', isAncestorOfMain: true, pkgVersion: '1.3.0' }),
    /Unsupported release workflow event/
  );

  // Real git repository CLI verification for VALIDATE_MODE=source + REQUIRE_RELEASE_NOTES=true
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-source-policy-'));
  try {
    const { git, mainSha, sideSha } = initTempGitRepo(tmp);
    const runCli = (env) => spawnSync(process.execPath, [VALIDATOR_SCRIPT], {
      cwd: tmp,
      env: { ...process.env, VALIDATE_MODE: 'source', PKG_VERSION: '1.3.0', ...env },
      encoding: 'utf8',
    });

    const okPush = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha });
    assert.equal(okPush.status, 0, `expected push on origin/main to pass: ${okPush.stderr}`);
    assert.equal(okPush.stdout, 'v1.3.0\n');

    const badNotesMissing = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha, REQUIRE_RELEASE_NOTES: 'true' });
    assert.notEqual(badNotesMissing.status, 0, 'missing release_notes_v1.3.0.md must fail closed when REQUIRE_RELEASE_NOTES=true');
    assert.match(badNotesMissing.stderr, /Missing or empty required release notes file/);

    fs.writeFileSync(path.join(tmp, 'release_notes_v1.3.0.md'), '   \n');
    const badNotesEmpty = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha, REQUIRE_RELEASE_NOTES: 'true' });
    assert.notEqual(badNotesEmpty.status, 0, 'empty release_notes_v1.3.0.md must fail closed');

    fs.writeFileSync(path.join(tmp, 'release_notes_v1.3.0.md'), '## Release Notes\n- Verified\n');
    const okWithNotes = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha, REQUIRE_RELEASE_NOTES: 'true', EXPECTED_VERSION_CODE: '10300' });
    assert.equal(okWithNotes.status, 0, `expected push with valid notes and versionCode to pass: ${okWithNotes.stderr}`);
    assert.equal(okWithNotes.stdout, 'v1.3.0\n');

    const badCode = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha, REQUIRE_RELEASE_NOTES: 'true', EXPECTED_VERSION_CODE: '99999' });
    assert.notEqual(badCode.status, 0, 'mismatched EXPECTED_VERSION_CODE must fail closed');
    assert.match(badCode.stderr, /versionCode mismatch/);

    // Direct validateReleaseNotesFile checks (directory and invalid tag rejected)
    assert.throws(() => validateReleaseNotesFile('../v1.3.0', tmp), /Invalid release tag/);
    fs.unlinkSync(path.join(tmp, 'release_notes_v1.3.0.md'));
    fs.mkdirSync(path.join(tmp, 'release_notes_v1.3.0.md'));
    assert.throws(() => validateReleaseNotesFile('v1.3.0', tmp), /regular file/);
    fs.rmdirSync(path.join(tmp, 'release_notes_v1.3.0.md'));

    const badSidePush = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: sideSha });
    assert.notEqual(badSidePush.status, 0, 'push tag on non-main commit must fail closed');
    assert.match(badSidePush.stderr, /not reachable from origin\/main/);

    const badDispatchDev = runCli({ EVENT_NAME: 'workflow_dispatch', REF: 'refs/heads/dev', COMMIT_SHA: sideSha, REQUIRE_RELEASE_NOTES: 'true' });
    assert.notEqual(badDispatchDev.status, 0, 'workflow_dispatch from dev must fail closed');
    assert.match(badDispatchDev.stderr, /workflow_dispatch is forbidden/);

    const badDispatchMain = runCli({ EVENT_NAME: 'workflow_dispatch', REF: 'refs/heads/main', COMMIT_SHA: mainSha });
    assert.notEqual(badDispatchMain.status, 0, 'workflow_dispatch from main must fail closed');
    assert.match(badDispatchMain.stderr, /workflow_dispatch is forbidden/);

    const badMismatch = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.2.9', COMMIT_SHA: mainSha });
    assert.notEqual(badMismatch.status, 0);
    assert.match(badMismatch.stderr, /does not match package\.json/);

    // Missing origin/main ref must fail closed
    git(['update-ref', '-d', 'refs/remotes/origin/main']);
    const missingMain = runCli({ EVENT_NAME: 'push', REF: 'refs/tags/v1.3.0', COMMIT_SHA: mainSha });
    assert.notEqual(missingMain.status, 0, 'missing origin/main ref must fail closed');
    assert.match(missingMain.stderr, /origin\/main/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('release.yml Prepare Release Notes reads release_notes_${TAG}.md and fails closed when missing/empty or non-main', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const pubSteps = extractSteps(sliceJobs(releaseYml)['publish-release'] || '');
  const notesStep = pubSteps.find((s) => getStepName(s) === 'Prepare Release Notes');
  assert.ok(notesStep, 'publish-release must contain Prepare Release Notes step');

  assert.match(notesStep, /validateReleaseNotesFile\(tag, process\.cwd\(\)\)/);
  assert.match(notesStep, /validateReleaseSource\(/);
  assert.match(notesStep, /checkAncestorOfMain\(/);
  assert.doesNotMatch(notesStep, /DEV_BUILD_TAG|git.*log/);
  assert.match(notesStep, /EOF_\$\{crypto\.randomBytes\(16\)\.toString\("hex"\)\}/);

  const scriptMatch = notesStep.match(/node -e '([\s\S]*?)'\s*$/);
  assert.ok(scriptMatch, 'Prepare Release Notes must contain inline node -e script');
  const inlineScript = scriptMatch[1];

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-notes-test-'));
  try {
    const { mainSha, sideSha } = initTempGitRepo(tmp);
    const outFile = path.join(tmp, 'gh-output.txt');
    fs.writeFileSync(outFile, '');

    const run = (tag, sha = mainSha) => spawnSync(process.execPath, ['-e', inlineScript], {
      cwd: tmp,
      env: {
        ...process.env,
        TARGET_TAG: tag,
        EVENT_NAME: 'push',
        REF: `refs/tags/${tag}`,
        COMMIT_SHA: sha,
        GITHUB_OUTPUT: outFile,
      },
      encoding: 'utf8',
    });

    // Missing file -> fail closed
    const missingRes = run('v1.3.0');
    assert.notEqual(missingRes.status, 0, 'stable tag with missing release_notes_v1.3.0.md must fail closed');
    assert.match(missingRes.stderr, /Missing or empty required release notes file/);

    // Whitespace-only file -> fail closed
    fs.writeFileSync(path.join(tmp, 'release_notes_v1.3.0.md'), '   \n\t\n');
    const emptyRes = run('v1.3.0');
    assert.notEqual(emptyRes.status, 0, 'stable tag with empty release_notes_v1.3.0.md must fail closed');

    // Valid content on non-main commit -> fail closed
    fs.writeFileSync(path.join(tmp, 'release_notes_v1.3.0.md'), '## Highlights\n- Single Universal APK\n');
    const sideRes = run('v1.3.0', sideSha);
    assert.notEqual(sideRes.status, 0, 'non-main commit must fail closed even with release notes present');
    assert.match(sideRes.stderr, /not reachable from origin\/main/);

    // Valid content on main commit -> writes random hex delimiter output
    const okRes = run('v1.3.0', mainSha);
    assert.equal(okRes.status, 0, `valid release_notes_v1.3.0.md must succeed: ${okRes.stderr}`);
    const outContent = fs.readFileSync(outFile, 'utf8');
    assert.match(outContent, /^NOTES<<EOF_[0-9a-f]{32}\n## Highlights\n- Single Universal APK\nEOF_[0-9a-f]{32}\n$/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('release.yml Generate Auto-Updater latest.json Manifest enforces universal-only APK, SHA-512, notes, and main ancestry', () => {
  const crypto = require('node:crypto');
  const releaseYml = read('.github/workflows/release.yml');
  const pubSteps = extractSteps(sliceJobs(releaseYml)['publish-release'] || '');
  const manifestStep = pubSteps.find((s) => getStepName(s) === 'Generate Auto-Updater latest.json Manifest');
  assert.ok(manifestStep, 'publish-release must contain Generate Auto-Updater latest.json Manifest step');

  const scriptMatch = manifestStep.match(/node -e '([\s\S]*?)'\s*$/);
  assert.ok(scriptMatch, 'Generate Auto-Updater latest.json Manifest must contain inline node -e script');
  const inlineScript = scriptMatch[1];

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-manifest-test-'));
  try {
    const { mainSha, sideSha } = initTempGitRepo(tmp);
    const assetsDir = path.join(tmp, 'release-assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const apkBytes = Buffer.from('PK\x03\x04universal-release-apk-test-bytes');
    const ipaBytes = Buffer.from('PK\x03\x04unsigned-release-ipa-test-bytes');
    const expectedSha512 = crypto.createHash('sha512').update(apkBytes).digest('base64');
    fs.writeFileSync(path.join(assetsDir, 'Eclipse.apk'), apkBytes);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.apk'), apkBytes);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse.ipa'), ipaBytes);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.ipa'), ipaBytes);

    const run = (overrides = {}) => spawnSync(process.execPath, ['-e', inlineScript], {
      cwd: assetsDir,
      env: {
        ...process.env,
        TARGET_TAG: 'v1.3.0',
        EVENT_NAME: 'push',
        REF: 'refs/tags/v1.3.0',
        COMMIT_SHA: mainSha,
        GITHUB_REPOSITORY: 'valzevox/eclipse-mobile',
        RELEASE_NOTES: '## Highlights\n- Universal APK',
        ...overrides,
      },
      encoding: 'utf8',
    });

    // Reject empty notes
    const emptyNotes = run({ RELEASE_NOTES: '   ' });
    assert.notEqual(emptyNotes.status, 0);
    assert.match(emptyNotes.stderr, /Missing or empty release notes/);

    // Reject non-main commit
    const sideRes = run({ COMMIT_SHA: sideSha });
    assert.notEqual(sideRes.status, 0);
    assert.match(sideRes.stderr, /not reachable from origin\/main/);

    // Reject forbidden vivo APK asset
    const vivoPath = path.join(assetsDir, 'Eclipse-vivo.apk');
    fs.writeFileSync(vivoPath, apkBytes);
    const vivoRes = run();
    assert.notEqual(vivoRes.status, 0);
    assert.match(vivoRes.stderr, /Forbidden legacy vivo APK/);
    fs.unlinkSync(vivoPath);

    // Reject unexpected extra APK asset
    const extraPath = path.join(assetsDir, 'Eclipse-debug.apk');
    fs.writeFileSync(extraPath, apkBytes);
    const extraRes = run();
    assert.notEqual(extraRes.status, 0);
    assert.match(extraRes.stderr, /Unexpected APK asset set/);
    fs.unlinkSync(extraPath);

    // Reject mismatched alias bytes
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.apk'), Buffer.from('tampered'));
    const mismatchRes = run();
    assert.notEqual(mismatchRes.status, 0);
    assert.match(mismatchRes.stderr, /Universal APK mismatch/);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.apk'), apkBytes);

    // Reject missing, empty, extra, and mismatched IPA pair
    fs.unlinkSync(path.join(assetsDir, 'Eclipse-v1.3.0.ipa'));
    const missingIpaRes = run();
    assert.notEqual(missingIpaRes.status, 0);
    assert.match(missingIpaRes.stderr, /Unexpected IPA asset set/);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.ipa'), Buffer.alloc(0));
    const emptyIpaRes = run();
    assert.notEqual(emptyIpaRes.status, 0);
    assert.match(emptyIpaRes.stderr, /Missing or empty required release asset: Eclipse-v1\.3\.0\.ipa/);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.ipa'), Buffer.from('tampered-ipa'));
    const mismatchIpaRes = run();
    assert.notEqual(mismatchIpaRes.status, 0);
    assert.match(mismatchIpaRes.stderr, /IPA mismatch/);
    fs.writeFileSync(path.join(assetsDir, 'Eclipse-v1.3.0.ipa'), ipaBytes);
    const extraIpaPath = path.join(assetsDir, 'Eclipse-extra.ipa');
    fs.writeFileSync(extraIpaPath, ipaBytes);
    const extraIpaRes = run();
    assert.notEqual(extraIpaRes.status, 0);
    assert.match(extraIpaRes.stderr, /Unexpected IPA asset set/);
    fs.unlinkSync(extraIpaPath);

    // Valid universal manifest
    const okRes = run();
    assert.equal(okRes.status, 0, `expected valid latest.json generation: ${okRes.stderr}`);
    const manifest = JSON.parse(fs.readFileSync(path.join(assetsDir, 'latest.json'), 'utf8'));
    assert.equal(manifest.version, '1.3.0');
    assert.equal(manifest.versionCode, 10300);
    assert.equal(manifest.page, 'https://github.com/valzevox/eclipse-mobile/releases/tag/v1.3.0');
    assert.equal(manifest.notes, '## Highlights\n- Universal APK');
    assert.deepEqual(Object.keys(manifest.packages), ['standard', 'universal'], 'old apps take the first entry');
    assert.deepEqual(manifest.packages.standard, { packageName: 'com.valzevox.eclipsemobile', url: 'https://eclipse-player.vercel.app/?update=1' });
    assert.equal(manifest.packages.vivo, undefined);
    for (const key of ['universal']) {
      assert.equal(manifest.packages[key].packageName, 'com.valzevox.eclipsemobile');
      assert.equal(manifest.packages[key].url, 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse.apk');
      assert.equal(manifest.packages[key].fallbackUrl, 'https://github.com/valzevox/eclipse-mobile/releases/download/v1.3.0/Eclipse-v1.3.0.apk');
      assert.equal(manifest.packages[key].sha512, expectedSha512);
      assert.equal(manifest.packages[key].size, apkBytes.length);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Vivo/iQOO runtime hardware support stays intact in Android Java sources', () => {
  const javaDir = 'android/app/src/main/java/io/github/cloverscripts/muriel';
  const vivoIsland = read(`${javaDir}/VivoIsland.java`);
  const islandOverlay = read(`${javaDir}/IslandOverlay.java`);
  const plugin = read(`${javaDir}/MediaControlsPlugin.java`);

  assert.match(vivoIsland, /TAG = "VIVO_SUPERX_TAG"/);
  assert.ok(islandOverlay.includes('class IslandOverlay'), 'IslandOverlay.java must stay intact');
  assert.match(plugin, /VIVO_CHANNEL/);
  assert.match(plugin, /private void postVivo\(/);
  assert.match(plugin, /private void readVivoAnswer\(/);
  assert.match(plugin, /"vivo"\.equals\(VENDOR\)/);
});

test('supply-chain hardening: SHA-pinned actions, persist-credentials: false, retention-days: 7, unified :app:assembleRelease, and *.7z ignore', () => {
  const workflows = [
    '.github/workflows/ci.yml',
    '.github/workflows/dev-build.yml',
    '.github/workflows/integration.yml',
    '.github/workflows/ios-preview.yml',
    '.github/workflows/release.yml',
  ];
  const pinnedUsesRe = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}(?:\s+#\s+v[0-9]+\.[0-9]+\.[0-9]+)?$/;

  for (const rel of workflows) {
    const yml = read(rel);
    const usesMatches = [...yml.matchAll(/^\s+uses:\s*(.+?)\s*$/gm)];
    assert.ok(usesMatches.length > 0, `${rel} must contain uses: action references`);
    for (const m of usesMatches) {
      assert.match(m[1], pinnedUsesRe, `${rel} action must be pinned to a 40-char commit SHA: ${m[1]}`);
    }
    assert.doesNotMatch(yml, /uses:\s*[^@\s]+@v\d+(?:\.\d+)*\b/, `${rel} must not use mutable version tags`);

    // Every checkout step must disable persisted git credentials
    for (const [, body] of Object.entries(sliceJobs(yml))) {
      for (const step of extractSteps(body)) {
        if (/uses:\s*actions\/checkout@/.test(step)) {
          assert.match(step, /^\s+persist-credentials:\s*false\s*$/m, `${rel} checkout must set persist-credentials: false`);
        }
      }
      if (/runs-on:\s*macos-/.test(body.split('\n    steps:\n')[0])) {
        assert.doesNotMatch(body, /\b(?:mapfile|readarray)\b/, `${rel} macOS job must not use mapfile/readarray`);
      }
    }

    // Zero direct ${{ }} interpolation in run: blocks across all 5 workflows
    for (const block of extractRunBlocks(yml)) {
      assert.doesNotMatch(block.text, /\$\{\{/, `${rel}:${block.line} must not interpolate \${{ }} directly inside run:`);
    }
  }

  // release.yml uses unified :app:assembleRelease and 7-day retention on both artifact uploads
  const releaseYml = read('.github/workflows/release.yml');
  const relJobs = sliceJobs(releaseYml);
  assert.match(relJobs['build-apk'], /\.\/gradlew :app:assembleRelease --no-daemon/);
  for (const [jobName, stepName] of [
    ['build-apk', 'Upload APK Artifact'],
    ['build-ipa', 'Upload IPA Artifact'],
  ]) {
    const uploadStep = extractSteps(relJobs[jobName]).find((s) => getStepName(s) === stepName);
    assert.ok(uploadStep, `release.yml ${jobName} must contain ${stepName}`);
    assert.match(uploadStep, /^\s+retention-days:\s*7\s*$/m, `${stepName} must set retention-days: 7`);
  }

  // .gitignore must exclude *.7z handover archives
  const gitignore = read('.gitignore');
  assert.match(gitignore, /^\*\.7z$/m, '.gitignore must ignore *.7z archives');
});

test('parseSemver and android/app/build.gradle guard against Android INT32_MAX versionCode overflow', () => {
  assert.equal(parseSemver('214748.36.47').versionCode, 2147483647);
  for (const overflowVer of ['214748.36.48', '214749.0.0', '9999999999999999.0.0']) {
    assert.throws(() => parseSemver(overflowVer), /INT32_MAX/, `must reject overflow version ${overflowVer}`);
  }
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /new BigInteger\(semverMatch\.group\(1\)\)/);
  assert.match(gradle, /BigInteger\.valueOf\(2147483647L\)/);
  assert.match(gradle, /exceeds INT32_MAX \(2147483647\)/);
});

test('release.yml verifies decoded JKS SHA-256 before Gradle signing and preserves cert pin', () => {
  const crypto = require('node:crypto');
  const releaseYml = read('.github/workflows/release.yml');
  const relJobs = sliceJobs(releaseYml);
  const apkSteps = extractSteps(relJobs['build-apk']);
  const decodeIdx = apkSteps.findIndex((s) => s.includes('Decode Release Keystore'));
  const buildIdx = apkSteps.findIndex((s) => s.includes('Build Android Release APK'));
  assert.ok(decodeIdx >= 0 && buildIdx > decodeIdx, 'Decode Release Keystore must precede Build Android Release APK');

  const decodeStep = apkSteps[decodeIdx];
  const expectedPin = '7c5d59ce66b0b5956a6a9104b29de60ce7b987cb4226b4c00d0997748d8bc707';
  assert.match(decodeStep, new RegExp(`EXPECTED_KEYSTORE_SHA256:\\s*'${expectedPin}'`));
  assert.match(decodeStep, /sha256sum android\/eclipse-release\.jks/);
  assert.match(decodeStep, /rm -f android\/eclipse-release\.jks/);
  assert.match(decodeStep, /set -euo pipefail/);
  assert.doesNotMatch(decodeStep, /echo.*\$\{?(?:RELEASE_KEYSTORE_BASE64|ECLIPSE_KEY)/);

  // Certificate pin remains unchanged.
  assert.match(releaseYml, /EXPECTED_CERT_SHA256:\s*'37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358'/);

  // Execute the actual bash decode step against dummy data when bash + sha256sum are available.
  const runMatch = decodeStep.match(/run:\s*\|\n([\s\S]*)$/);
  assert.ok(runMatch, 'Decode Release Keystore must use a block run script');
  const bashScript = runMatch[1].replace(/^          /gm, '');
  const probe = spawnSync('bash', ['-c', 'command -v base64 >/dev/null && command -v sha256sum >/dev/null'], { encoding: 'utf8' });
  if (probe.status !== 0) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-rel-jks-check-'));
  try {
    fs.mkdirSync(path.join(tmp, 'android'), { recursive: true });
    const dummy = Buffer.from('DISPOSABLE-DUMMY-KEYSTORE-BYTES-REL');
    const dummySha = crypto.createHash('sha256').update(dummy).digest('hex');
    const dummyB64 = dummy.toString('base64');
    const jksPath = path.join(tmp, 'android', 'eclipse-release.jks');
    const runDecode = (envOverrides) =>
      spawnSync('bash', ['-c', bashScript], {
        cwd: tmp,
        env: { ...process.env, RELEASE_KEYSTORE_BASE64: dummyB64, EXPECTED_KEYSTORE_SHA256: dummySha, ...envOverrides },
        encoding: 'utf8',
      });

    const ok = runDecode({ EXPECTED_KEYSTORE_SHA256: dummySha.toUpperCase() });
    assert.equal(ok.status, 0, `expected exit 0 on matching hash: ${ok.stderr}`);
    assert.match(ok.stdout, new RegExp(dummySha));
    assert.ok(!ok.stdout.includes(dummyB64) && !ok.stderr.includes(dummyB64));
    assert.ok(fs.existsSync(jksPath));

    fs.rmSync(jksPath, { force: true });
    const badHash = runDecode({ EXPECTED_KEYSTORE_SHA256: 'f'.repeat(64) });
    assert.notEqual(badHash.status, 0);
    assert.match(badHash.stdout + badHash.stderr, /SHA-256 mismatch/);
    assert.ok(!badHash.stdout.includes(dummyB64) && !badHash.stderr.includes(dummyB64));
    assert.ok(!fs.existsSync(jksPath), 'mismatched keystore must be deleted');

    const empty = runDecode({ RELEASE_KEYSTORE_BASE64: '' });
    assert.notEqual(empty.status, 0);
    assert.ok(!fs.existsSync(jksPath));

    const corrupt = runDecode({ RELEASE_KEYSTORE_BASE64: '!!!not-valid-base64!!!' });
    assert.notEqual(corrupt.status, 0);
    assert.ok(!fs.existsSync(jksPath));

    const badPin = runDecode({ EXPECTED_KEYSTORE_SHA256: 'short' });
    assert.notEqual(badPin.status, 0);
    assert.ok(!fs.existsSync(jksPath));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
