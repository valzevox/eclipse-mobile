// test/ios-preview-workflow.test.js
// Static & shell dry-run regression tests for the unsigned iOS preview workflow and release.yml isolation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseSemver } = require('../.github/validate-release-tag.js');

const ROOT = path.resolve(__dirname, '..');
const PREVIEW_PATH = '.github/workflows/ios-preview.yml';
const RELEASE_PATH = '.github/workflows/release.yml';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function resolveBash() {
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return 'bash';
}

function stripBlockIndent(lines) {
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  if (nonEmpty.length === 0) return '';
  const minIndent = Math.min(...nonEmpty.map((line) => line.match(/^(\s*)/)[1].length));
  return lines.map((line) => (line.trim() === '' ? '' : line.slice(minIndent))).join('\n');
}

function sliceTopSection(yamlText, sectionName) {
  const lines = yamlText.split('\n');
  const start = lines.findIndex((line) => line === `${sectionName}:`);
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
  const jobsIdx = lines.findIndex((line) => line === 'jobs:');
  if (jobsIdx < 0) return {};
  const jobs = {};
  let current = null;
  let buf = [];
  for (let i = jobsIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() !== '' && !/^\s/.test(line)) break;
    const match = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (match) {
      if (current) jobs[current] = buf.join('\n');
      current = match[1];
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

function extractRunBlocks(yamlText) {
  const lines = yamlText.split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(\s*)run:\s*(.*)$/);
    if (!match) continue;
    const indent = match[1].length;
    const rest = match[2].trim();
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
      blocks.push({ line: i + 1, text: stripBlockIndent(body) });
      i = j - 1;
    } else {
      blocks.push({ line: i + 1, text: rest });
    }
  }
  return blocks;
}

function findStepByName(steps, expectedName) {
  return steps.find((step) => step.includes(`name: ${expectedName}`));
}

test('ios-preview.yml trigger, permissions, runner, and single job contract', () => {
  const yml = read(PREVIEW_PATH);
  assert.match(yml, /^name: Eclipse iOS Preview$/m);

  const onSection = sliceTopSection(yml, 'on');
  assert.ok(onSection, 'on: section must exist');
  assert.match(onSection, /^  workflow_dispatch:\s*$/m);
  for (const forbidden of ['push:', 'pull_request:', 'pull_request_target:', 'schedule:', 'workflow_call:', 'workflow_run:']) {
    assert.ok(!onSection.includes(forbidden), `on: must not declare ${forbidden}`);
  }

  const permissionsSection = sliceTopSection(yml, 'permissions');
  assert.equal(permissionsSection.trim(), 'permissions:\n  contents: read');
  assert.doesNotMatch(yml, /\b[a-z-]+:\s*write\b/i, 'workflow must not grant any write permissions');

  const jobs = sliceJobs(yml);
  assert.deepEqual(Object.keys(jobs), ['build-ios-preview']);
  assert.match(jobs['build-ios-preview'], /^    runs-on: macos-15-intel$/m);
  assert.doesNotMatch(jobs['build-ios-preview'], /^\s+permissions:/m, 'job must inherit read-only permissions');
});

test('ios-preview.yml contains zero secrets, zero release/tag publishing, and zero ${{ }} in run blocks', () => {
  const yml = read(PREVIEW_PATH);
  assert.doesNotMatch(yml, /\bsecrets\./, 'ios-preview.yml must not reference secrets');
  assert.doesNotMatch(yml, /softprops\/action-gh-release/, 'ios-preview.yml must not publish GitHub Releases');
  assert.doesNotMatch(yml, /actions\/create-release/, 'ios-preview.yml must not create GitHub Releases');
  assert.doesNotMatch(yml, /release\.yml/, 'ios-preview.yml must not call or reference release.yml');
  assert.doesNotMatch(yml, /\bgit\s+tag\b/, 'ios-preview.yml must not create git tags');

  const runBlocks = extractRunBlocks(yml);
  assert.equal(runBlocks.length, 8, 'expected 8 run: blocks in ios-preview.yml');
  for (const block of runBlocks) {
    assert.ok(!block.text.includes('${{'), `run: block at line ${block.line} must not interpolate \${{ }}`);
  }
});

test('ios-preview.yml run blocks pass bash -n syntax validation', () => {
  const bash = resolveBash();
  const yml = read(PREVIEW_PATH);
  const runBlocks = extractRunBlocks(yml);
  assert.ok(runBlocks.length > 0);

  for (const block of runBlocks) {
    const res = spawnSync(bash, ['-n'], {
      input: block.text,
      encoding: 'utf8',
    });
    assert.equal(
      res.status,
      0,
      `bash -n failed for run: block at line ${block.line}: ${res.stderr || res.error?.message || ''}`
    );
  }
});

test('ios-preview.yml validates dispatch event and branch ref before setup/build (real bash dry-run)', () => {
  const bash = resolveBash();
  const yml = read(PREVIEW_PATH);
  const jobs = sliceJobs(yml);
  const steps = extractSteps(jobs['build-ios-preview']);

  const validateIdx = steps.findIndex((s) => s.includes('name: Validate Dispatch Event & Branch Ref'));
  const checkoutIdx = steps.findIndex((s) => s.includes('actions/checkout@11d5960a326750d5838078e36cf38b85af677262'));
  const setupNodeIdx = steps.findIndex((s) => s.includes('actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020'));
  const installIdx = steps.findIndex((s) => s.includes('npm ci --no-audit --no-fund'));
  const compileIdx = steps.findIndex((s) => s.includes('name: Compile iOS App (Unsigned)'));

  assert.equal(validateIdx, 0, 'ref validation must be the very first step');
  assert.ok(validateIdx < checkoutIdx && checkoutIdx < setupNodeIdx && setupNodeIdx < installIdx && installIdx < compileIdx);

  const validateRun = extractRunBlocks(steps[validateIdx])[0];
  assert.ok(validateRun, 'validation step must have a run: block');

  const cases = [
    { event: 'workflow_dispatch', ref: 'refs/heads/main', expectStatus: 0 },
    { event: 'workflow_dispatch', ref: 'refs/heads/dev', expectStatus: 0 },
    { event: 'workflow_dispatch', ref: 'refs/tags/v1.3.0', expectStatus: 1 },
    { event: 'workflow_dispatch', ref: 'refs/heads/feat/foo', expectStatus: 1 },
    { event: 'workflow_dispatch', ref: 'refs/heads/release/v1.3.0', expectStatus: 1 },
    { event: 'push', ref: 'refs/heads/main', expectStatus: 1 },
    { event: 'workflow_dispatch', ref: '', expectStatus: 1 },
    { event: '', ref: 'refs/heads/main', expectStatus: 1 },
  ];

  for (const tc of cases) {
    const res = spawnSync(bash, ['-s'], {
      input: validateRun.text,
      encoding: 'utf8',
      env: {
        ...process.env,
        EVENT_NAME: tc.event,
        REF: tc.ref,
      },
    });
    assert.equal(
      res.status,
      tc.expectStatus,
      `expected exit ${tc.expectStatus} for event="${tc.event}" ref="${tc.ref}", got ${res.status} (stderr: ${res.stderr})`
    );
  }
});

test('ios-preview.yml build steps, unsigned xcodebuild flags, and semver-derived versions', () => {
  const yml = read(PREVIEW_PATH);
  const jobs = sliceJobs(yml);
  const steps = extractSteps(jobs['build-ios-preview']);

  assert.ok(steps.some((s) => s.includes('uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020') && s.includes("node-version: '22'")));
  assert.ok(steps.some((s) => s.includes('uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262') && s.includes('persist-credentials: false')));

  const installIdx = steps.findIndex((s) => s.includes('npm ci --no-audit --no-fund'));
  const webBuildIdx = steps.findIndex((s) => s.includes('node mobile/build.mjs') && s.includes('node tools/build-info.mjs www/build-info.js ios'));
  const syncIdx = steps.findIndex((s) => s.includes('npx cap sync ios'));
  const metaIdx = steps.findIndex((s) => s.includes('name: Clean Output & Derive iOS Metadata'));
  const compileIdx = steps.findIndex((s) => s.includes('name: Compile iOS App (Unsigned)'));

  assert.ok(installIdx > 0 && installIdx < webBuildIdx && webBuildIdx < syncIdx && syncIdx < metaIdx && metaIdx < compileIdx);

  const metaStep = steps[metaIdx];
  assert.match(metaStep, /rm -rf build Payload build-artifacts/);
  assert.match(metaStep, /require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.version/);
  assert.match(metaStep, /require\('\.\/\.github\/validate-release-tag\.js'\)\.parseSemver\(require\('\.\/package\.json'\)\.version\)\.versionCode/);
  assert.doesNotMatch(metaStep, /run_number/i, 'build number must come from semver, not run_number');

  const compileStep = steps[compileIdx];
  for (const required of [
    '-project ios/App/App.xcodeproj',
    '-scheme App',
    '-configuration Release',
    '-sdk iphoneos',
    "-destination 'generic/platform=iOS'",
    '-derivedDataPath build',
    'CODE_SIGNING_ALLOWED=NO',
    'CODE_SIGNING_REQUIRED=NO',
    'CODE_SIGN_IDENTITY=""',
    'MARKETING_VERSION="${IOS_VERSION}"',
    'CURRENT_PROJECT_VERSION="${IOS_BUILD}"',
  ]) {
    assert.ok(compileStep.includes(required), `compile step missing: ${required}`);
  }
  assert.doesNotMatch(compileStep, /run_number/i, 'xcodebuild must not use run_number');
});

test('ios-preview.yml metadata aligns with package.json, capacitor.config.json, and Xcode project', () => {
  const pkg = JSON.parse(read('package.json'));
  const cap = JSON.parse(read('capacitor.config.json'));
  const pbxproj = read('ios/App/App.xcodeproj/project.pbxproj');
  const semver = parseSemver(pkg.version);

  assert.equal(semver.version, pkg.version);
  assert.match(pbxproj, new RegExp(`MARKETING_VERSION = ${semver.version.replace(/\./g, '\\.')};`));
  assert.match(pbxproj, new RegExp(`CURRENT_PROJECT_VERSION = ${semver.versionCode};`));
  assert.match(pbxproj, new RegExp(`PRODUCT_BUNDLE_IDENTIFIER = ${cap.appId.replace(/\./g, '\\.')};`));
});

test('ios-preview.yml verifies unsigned IPA integrity, Info.plist fields, and upload contract', () => {
  const yml = read(PREVIEW_PATH);
  const jobs = sliceJobs(yml);
  const steps = extractSteps(jobs['build-ios-preview']);

  const packageStep = findStepByName(steps, 'Package & Verify Unsigned IPA');
  assert.ok(packageStep, 'Package & Verify Unsigned IPA step must exist');

  for (const required of [
    '_CodeSignature',
    'embedded.mobileprovision',
    'codesign --verify --strict',
    '*.mobileprovision',
    '*.p12',
    '*.xcarchive',
    'IPA_COUNT',
    '[ "${IPA_COUNT}" -ne 1 ]',
    '[ ! -s "${IPA_PATH}" ]',
    'unzip -t "${IPA_PATH}"',
    'Payload/App.app/Info.plist',
    'CFBundleIdentifier',
    'CFBundleShortVersionString',
    'CFBundleVersion',
    'EXPECTED_BUNDLE_ID',
    'IOS_VERSION',
    'IOS_BUILD',
    'shasum -a 256 "${IPA_PATH}"',
  ]) {
    assert.ok(packageStep.includes(required), `package/verify step missing: ${required}`);
  }

  // Exercise the exact embedded Info.plist validator JS against synthetic plist JSON fixtures.
  const packageRun = extractRunBlocks(packageStep)[0].text;
  const heredocMatch = packageRun.match(/node - "\$\{TMP_JSON\}" <<'EOF'\n([\s\S]*?)\nEOF/);
  assert.ok(heredocMatch, 'embedded Info.plist validator heredoc must exist');
  const validatorJs = heredocMatch[1];

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-ios-plist-'));
  try {
    const plistPath = path.join(tmpDir, 'Info.plist.json');
    const baseEnv = {
      ...process.env,
      EXPECTED_BUNDLE_ID: 'com.valzevox.eclipsemobile',
      IOS_VERSION: '1.3.0',
      IOS_BUILD: '10300',
    };

    const runCheck = (payload) => {
      fs.writeFileSync(plistPath, JSON.stringify(payload), 'utf8');
      return spawnSync(process.execPath, ['-', plistPath], {
        input: validatorJs,
        encoding: 'utf8',
        env: baseEnv,
      });
    };

    assert.equal(
      runCheck({
        CFBundleIdentifier: 'com.valzevox.eclipsemobile',
        CFBundleShortVersionString: '1.3.0',
        CFBundleVersion: '10300',
      }).status,
      0
    );
    assert.notEqual(
      runCheck({
        CFBundleIdentifier: 'com.example.wrong',
        CFBundleShortVersionString: '1.3.0',
        CFBundleVersion: '10300',
      }).status,
      0
    );
    assert.notEqual(
      runCheck({
        CFBundleIdentifier: 'com.valzevox.eclipsemobile',
        CFBundleShortVersionString: '1.2.9',
        CFBundleVersion: '10300',
      }).status,
      0
    );
    assert.notEqual(
      runCheck({
        CFBundleIdentifier: 'com.valzevox.eclipsemobile',
        CFBundleShortVersionString: '1.3.0',
        CFBundleVersion: '10200',
      }).status,
      0
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const uploadStep = findStepByName(steps, 'Upload Unsigned iOS Preview IPA');
  assert.ok(uploadStep, 'upload step must exist');
  assert.match(uploadStep, /uses:\s*actions\/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02/);
  assert.match(uploadStep, /name:\s*eclipse-ios-preview/);
  assert.match(uploadStep, /path:\s*build-artifacts\/\$\{\{ steps\.meta\.outputs\.ipa_name \}\}/);
  assert.match(uploadStep, /if-no-files-found:\s*error/);
  assert.match(uploadStep, /retention-days:\s*7/);
});

test('release.yml is strictly tag-push-only (zero workflow_dispatch or dev-build access)', () => {
  const releaseYml = read(RELEASE_PATH);
  const onSection = sliceTopSection(releaseYml, 'on');
  assert.ok(onSection, 'release.yml on: section must exist');
  assert.match(onSection, /^  push:\s*$/m);
  assert.match(onSection, /^    tags:\s*$/m);
  assert.match(onSection, /^      - 'v\*'\s*$/m);
  assert.doesNotMatch(onSection, /workflow_dispatch|workflow_call|schedule|pull_request|branches:/);
  assert.doesNotMatch(releaseYml, /dev-build/);
});
