// test/release-hardening.test.js
// Static & consistency regression tests for signing fail-closed behavior, release workflow, widget XML, and version alignment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { spawnSync } = require('node:child_process');
const { validateReleaseTag } = require('../.github/validate-release-tag.js');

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

  // release.yml validates release tags through .github/validate-release-tag.js in all 3 jobs
  const jobs = sliceJobs(read('.github/workflows/release.yml'));
  for (const name of ['build-apk', 'build-ipa', 'publish-release']) {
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

test('P0-B: release.yml enforces draft: true and make_latest: false with no publish/latest step', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const jobs = sliceJobs(releaseYml);
  const pubSteps = extractSteps(jobs['publish-release'] || '');
  const ghReleaseStep = pubSteps.find((s) => s.includes('softprops/action-gh-release@v2'));
  assert.ok(ghReleaseStep, 'publish-release must use softprops/action-gh-release@v2');
  assert.match(ghReleaseStep, /^\s+draft:\s*true\s*$/m);
  assert.match(ghReleaseStep, /^\s+make_latest:\s*['"]false['"]\s*$/m);

  assert.doesNotMatch(releaseYml, /^\s+draft:\s*false\s*$/m);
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

test('release.yml validates release tag before builds/keystore decode and independently in publish-release', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const jobs = sliceJobs(releaseYml);

  // build-apk: validate tag immediately after Setup Node.js, strictly before JDK/install/build/keystore/prepare
  const apkSteps = extractSteps(jobs['build-apk']);
  const apkCheckout = getStepIndex(apkSteps, 'Checkout Repository', 'build-apk');
  const apkSetupNode = getStepIndex(apkSteps, 'Setup Node.js', 'build-apk');
  const apkRelTag = getStepIndex(apkSteps, 'Resolve & Validate Release Tag', 'build-apk');
  const apkSetupJava = getStepIndex(apkSteps, 'Setup Java JDK', 'build-apk');
  const apkInstall = getStepIndex(apkSteps, 'Install Dependencies', 'build-apk');
  const apkWebBundle = getStepIndex(apkSteps, 'Stamp Build Info & Build Web Bundle', 'build-apk');
  const apkCapSync = getStepIndex(apkSteps, 'Sync Capacitor Android', 'build-apk');
  const apkDecode = getStepIndex(apkSteps, 'Decode Release Keystore', 'build-apk');
  const apkBuild = getStepIndex(apkSteps, 'Build Android Release APK', 'build-apk');
  const apkPrepare = getStepIndex(apkSteps, 'Prepare APK Asset', 'build-apk');
  const apkCleanup = getStepIndex(apkSteps, 'Cleanup Decoded Keystore', 'build-apk');

  assert.ok(apkCheckout < apkSetupNode, 'build-apk: Checkout Repository must precede Setup Node.js');
  assert.equal(apkRelTag, apkSetupNode + 1, 'build-apk: Resolve & Validate Release Tag must immediately follow Setup Node.js');
  for (const [label, idx] of [
    ['Setup Java JDK', apkSetupJava],
    ['Install Dependencies', apkInstall],
    ['Stamp Build Info & Build Web Bundle', apkWebBundle],
    ['Sync Capacitor Android', apkCapSync],
    ['Decode Release Keystore', apkDecode],
    ['Build Android Release APK', apkBuild],
    ['Prepare APK Asset', apkPrepare],
    ['Cleanup Decoded Keystore', apkCleanup],
  ]) {
    assert.ok(apkRelTag < idx, `build-apk: Resolve & Validate Release Tag must run before ${label}`);
  }
  assert.match(apkSteps[apkRelTag], /^\s+id:\s*rel_tag\s*$/m, 'build-apk: tag step must have id: rel_tag');
  assert.match(apkSteps[apkRelTag], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(apkSteps[apkRelTag], /target_tag=\$TARGET_TAG/);
  assert.match(
    getStepEnvSection(apkSteps[apkPrepare]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-apk: Prepare APK Asset must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.ok(apkBuild < apkCleanup, 'build-apk: Cleanup Decoded Keystore must run after Build Android Release APK');

  // build-ipa: validate tag immediately after Setup Node.js, strictly before install/bundle/sync/compile/package/sidestore
  const ipaSteps = extractSteps(jobs['build-ipa']);
  const ipaCheckout = getStepIndex(ipaSteps, 'Checkout Repository', 'build-ipa');
  const ipaSetupNode = getStepIndex(ipaSteps, 'Setup Node.js', 'build-ipa');
  const ipaRelTag = getStepIndex(ipaSteps, 'Resolve & Validate Release Tag', 'build-ipa');
  const ipaInstall = getStepIndex(ipaSteps, 'Install Dependencies', 'build-ipa');
  const ipaWebBundle = getStepIndex(ipaSteps, 'Stamp Build Info & Build Web Bundle', 'build-ipa');
  const ipaCapSync = getStepIndex(ipaSteps, 'Sync Capacitor iOS', 'build-ipa');
  const ipaCompile = getStepIndex(ipaSteps, 'Compile iOS (unsigned)', 'build-ipa');
  const ipaPackage = getStepIndex(ipaSteps, 'Package Eclipse.ipa', 'build-ipa');
  const ipaSideStore = getStepIndex(ipaSteps, 'Write SideStore / AltStore source', 'build-ipa');

  assert.ok(ipaCheckout < ipaSetupNode, 'build-ipa: Checkout Repository must precede Setup Node.js');
  assert.equal(ipaRelTag, ipaSetupNode + 1, 'build-ipa: Resolve & Validate Release Tag must immediately follow Setup Node.js');
  for (const [label, idx] of [
    ['Install Dependencies', ipaInstall],
    ['Stamp Build Info & Build Web Bundle', ipaWebBundle],
    ['Sync Capacitor iOS', ipaCapSync],
    ['Compile iOS (unsigned)', ipaCompile],
    ['Package Eclipse.ipa', ipaPackage],
    ['Write SideStore / AltStore source', ipaSideStore],
  ]) {
    assert.ok(ipaRelTag < idx, `build-ipa: Resolve & Validate Release Tag must run before ${label}`);
  }
  assert.match(ipaSteps[ipaRelTag], /^\s+id:\s*rel_tag\s*$/m, 'build-ipa: tag step must have id: rel_tag');
  assert.match(ipaSteps[ipaRelTag], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(ipaSteps[ipaRelTag], /target_tag=\$TARGET_TAG/);
  assert.match(
    getStepEnvSection(ipaSteps[ipaPackage]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-ipa: Package Eclipse.ipa must consume steps.rel_tag.outputs.target_tag via env:'
  );
  assert.match(
    getStepEnvSection(ipaSteps[ipaSideStore]),
    /^\s+TAG:\s*\$\{\{\s*steps\.rel_tag\.outputs\.target_tag\s*\}\}\s*$/m,
    'build-ipa: Write SideStore / AltStore source must consume steps.rel_tag.outputs.target_tag via env:'
  );

  // publish-release: independent validation before manifest generation and release upload; never trust earlier job outputs
  const pubJob = jobs['publish-release'];
  assert.doesNotMatch(
    pubJob,
    /needs\.(build-apk|build-ipa)\.outputs/,
    'publish-release must never consume tag outputs from build-apk or build-ipa'
  );
  const pubSteps = extractSteps(pubJob);
  const pubRelMeta = getStepIndex(pubSteps, 'Prepare Release Tag & Title', 'publish-release');
  const pubNotes = getStepIndex(pubSteps, 'Prepare Release Notes', 'publish-release');
  const pubManifest = getStepIndex(pubSteps, 'Generate Auto-Updater latest.json Manifest', 'publish-release');
  const pubUpload = getStepIndex(pubSteps, 'Upload or Replace GitHub Release Asset', 'publish-release');

  assert.ok(pubRelMeta < pubNotes, 'publish-release: tag validation must run before release notes resolution');
  assert.ok(pubNotes < pubManifest, 'publish-release: release notes resolution must run before latest.json manifest generation');
  assert.ok(pubManifest < pubUpload, 'publish-release: latest.json manifest generation must run before release upload');
  assert.match(pubSteps[pubRelMeta], /^\s+id:\s*rel_meta\s*$/m);
  assert.match(pubSteps[pubRelMeta], /node\s+\.github\/validate-release-tag\.js/);
  assert.match(
    getStepEnvSection(pubSteps[pubManifest]),
    /^\s+TARGET_TAG:\s*\$\{\{\s*steps\.rel_meta\.outputs\.target_tag\s*\}\}\s*$/m,
    'publish-release: latest.json step must receive independently validated tag via env:'
  );
  assert.match(pubSteps[pubManifest], /require\("\.\.\/\.github\/validate-release-tag\.js"\)/);
  assert.match(pubSteps[pubManifest], /const tag = validateReleaseTag\(/);
  assert.match(pubSteps[pubManifest], /const stableApkFile = requireExactAsset\("Eclipse\.apk"\)/);
  assert.match(pubSteps[pubManifest], /const taggedApkFile = requireExactAsset\(universalApkName\)/);
  assert.match(pubSteps[pubManifest], /stableHash !== taggedHash \|\| stableSize !== taggedSize/);
  assert.match(pubSteps[pubManifest], /universal:\s*\{\s*\.\.\.universalPkg\s*\}/);
  assert.match(pubSteps[pubManifest], /standard:\s*\{\s*\.\.\.universalPkg\s*\}/);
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
  assert.equal(maj * 10000 + min * 100 + pat, 10300, 'versionCode for 1.3.0 must equal 10300');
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

  // release.yml Prepare APK Asset enforces exact count === 1, signed release, and identical SHA-256 copy
  const relJobs = sliceJobs(releaseYml);
  const apkSteps = extractSteps(relJobs['build-apk'] || '');
  const apkPrepare = apkSteps.find((s) => getStepName(s) === 'Prepare APK Asset');
  assert.ok(apkPrepare, 'release.yml build-apk must include Prepare APK Asset step');
  assert.match(apkPrepare, /\[ "\$count" -ne 1 \]/);
  assert.match(apkPrepare, /\*vivo\*\|\*standard\*/);
  assert.match(apkPrepare, /\*unsigned\*/);
  assert.match(apkPrepare, /\*release\*\.apk/);
  assert.match(apkPrepare, /cp "\$UNIVERSAL_APK" "build-artifacts\/Eclipse-\$\{TARGET_TAG\}\.apk"/);
  assert.match(apkPrepare, /cp "\$UNIVERSAL_APK" "build-artifacts\/Eclipse\.apk"/);

  // release.yml latest.json checks zero *vivo*.apk and sets packages.universal + exact standard alias
  const pubSteps = extractSteps(relJobs['publish-release'] || '');
  const manifestStep = pubSteps.find((s) => getStepName(s) === 'Generate Auto-Updater latest.json Manifest');
  assert.ok(manifestStep);
  assert.match(manifestStep, /\/vivo\.\*\\\.apk\$\/i/);
  assert.match(manifestStep, /packageName:\s*"com\.valzevox\.eclipsemobile"/);
  assert.match(manifestStep, /url:\s*`\$\{baseUrl\}\/Eclipse\.apk`/);
  assert.match(manifestStep, /fallbackUrl:\s*`\$\{baseUrl\}\/\$\{universalApkName\}`/);
  assert.match(manifestStep, /sha512:\s*stableHash/);
  assert.match(manifestStep, /size:\s*stableSize/);
});

test('release.yml Prepare Release Notes reads release_notes_${TAG}.md and fails closed when missing/empty for stable tags', () => {
  const releaseYml = read('.github/workflows/release.yml');
  const pubSteps = extractSteps(sliceJobs(releaseYml)['publish-release'] || '');
  const notesStep = pubSteps.find((s) => getStepName(s) === 'Prepare Release Notes');
  assert.ok(notesStep, 'publish-release must contain Prepare Release Notes step');

  assert.match(notesStep, /const notesFile = `release_notes_\$\{tag\}\.md`;/);
  assert.match(notesStep, /if \(STABLE_TAG_RE\.test\(tag\)\)[\s\S]*?throw new Error\(/);
  assert.match(notesStep, /else if \(tag === DEV_BUILD_TAG && isDispatch && prerelease\)/);
  assert.match(notesStep, /EOF_\$\{crypto\.randomBytes\(16\)\.toString\("hex"\)\}/);

  // Extract inline node -e script and test its behavior on stable tags
  const scriptMatch = notesStep.match(/node -e '([\s\S]*?)'\s*$/);
  assert.ok(scriptMatch, 'Prepare Release Notes must contain inline node -e script');
  const inlineScript = scriptMatch[1];

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-notes-test-'));
  try {
    fs.mkdirSync(path.join(tmp, '.github'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, '.github', 'validate-release-tag.js'), path.join(tmp, '.github', 'validate-release-tag.js'));
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.3.0' }));
    const outFile = path.join(tmp, 'gh-output.txt');
    fs.writeFileSync(outFile, '');

    const run = (tag) => spawnSync(process.execPath, ['-e', inlineScript], {
      cwd: tmp,
      env: { ...process.env, TARGET_TAG: tag, IS_DISPATCH: 'false', PRERELEASE: 'false', GITHUB_OUTPUT: outFile },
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

    // Valid content -> writes random hex delimiter output
    fs.writeFileSync(path.join(tmp, 'release_notes_v1.3.0.md'), '## Highlights\n- Single Universal APK\n');
    const okRes = run('v1.3.0');
    assert.equal(okRes.status, 0, `valid release_notes_v1.3.0.md must succeed: ${okRes.stderr}`);
    const outContent = fs.readFileSync(outFile, 'utf8');
    assert.match(outContent, /^NOTES<<EOF_[0-9a-f]{32}\n## Highlights\n- Single Universal APK\nEOF_[0-9a-f]{32}\n$/);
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
