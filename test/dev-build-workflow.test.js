// test/dev-build-workflow.test.js
// Regression tests for the dedicated .github/workflows/dev-build.yml workflow.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const wfPath = path.join(root, '.github', 'workflows', 'dev-build.yml');
const wf = fs.readFileSync(wfPath, 'utf8').replace(/\r\n/g, '\n');

function sliceJobs(text) {
  const jobsStart = text.indexOf('\njobs:\n');
  assert.ok(jobsStart >= 0, 'workflow must define jobs:');
  const body = text.slice(jobsStart + '\njobs:\n'.length);
  const lines = body.split('\n');
  const jobs = {};
  let current = null;
  for (const line of lines) {
    const m = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (m) {
      current = m[1];
      jobs[current] = [];
      continue;
    }
    if (current) jobs[current].push(line);
  }
  return Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.join('\n')]));
}

function extractRunBlocks(text) {
  const lines = text.split('\n');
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
        const l = lines[j];
        if (l.trim() === '') {
          body.push('');
          continue;
        }
        const lead = l.match(/^\s*/)[0].length;
        if (lead <= indent) break;
        body.push(l);
      }
      blocks.push(body.join('\n'));
      i = j - 1;
    } else {
      blocks.push(rest);
    }
  }
  return blocks;
}

test('dev-build.yml trigger is workflow_dispatch only, zero inputs, least-privilege permissions', () => {
  assert.match(wf, /^on:\n  workflow_dispatch:\s*$/m);
  assert.doesNotMatch(wf, /^\s+inputs:\s*$/m);
  assert.doesNotMatch(wf, /^\s+push:\s*$/m);
  assert.doesNotMatch(wf, /^\s+pull_request:\s*$/m);
  assert.doesNotMatch(wf, /^\s+schedule:\s*$/m);
  assert.doesNotMatch(wf, /^\s+workflow_call:\s*$/m);
  assert.match(wf, /^permissions:\n  contents: read$/m);
});

test('dev-build.yml restricts all 4 jobs to refs/heads/dev and scopes mobile-signing strictly to build-apk', () => {
  const jobs = sliceJobs(wf);
  assert.deepEqual(Object.keys(jobs), ['preflight', 'build-apk', 'build-ipa', 'publish-dev-release']);

  for (const [name, body] of Object.entries(jobs)) {
    assert.match(
      body,
      /if:\s*github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/dev'/,
      `job ${name} must require workflow_dispatch on refs/heads/dev`
    );
  }

  assert.match(jobs['build-apk'], /needs:\s*\[preflight\]/);
  assert.match(jobs['build-apk'], /environment:\s*mobile-signing/);
  assert.match(jobs['build-apk'], /contents:\s*read/);
  assert.doesNotMatch(jobs['build-apk'], /contents:\s*write/);

  for (const name of ['preflight', 'build-ipa', 'publish-dev-release']) {
    assert.doesNotMatch(jobs[name], /environment:/, `job ${name} must not attach any environment`);
    assert.doesNotMatch(jobs[name], /secrets\./, `job ${name} must not reference any secrets`);
  }

  assert.match(jobs['build-ipa'], /needs:\s*\[preflight\]/);
  assert.match(jobs['build-ipa'], /runs-on:\s*macos-15-intel/);
  assert.doesNotMatch(jobs['build-ipa'], /\b(?:mapfile|readarray)\b/, 'macOS Bash 3.2 lacks mapfile/readarray');
  assert.doesNotMatch(jobs['build-apk'], /DEV_VERSION:|COMMIT_SHA:|RUN_NUMBER:|REPO:/, 'Stamp Dev Build Info must not pass dead env vars');
  assert.match(jobs['publish-dev-release'], /needs:\s*\[preflight, build-apk, build-ipa\]/);
  assert.match(jobs['publish-dev-release'], /contents:\s*write/);

  // Every needs.preflight.outputs.<key> referenced in the workflow must be declared under jobs.preflight.outputs:
  const preflightHeader = jobs['preflight'].split('\n    steps:\n')[0];
  const outputsMatch = preflightHeader.match(/^    outputs:\n((?:      [A-Za-z0-9_]+:.*\n)+)/m);
  assert.ok(outputsMatch, 'jobs.preflight must declare outputs:');
  const declaredOutputs = new Set(
    [...outputsMatch[1].matchAll(/^      ([A-Za-z0-9_]+):/gm)].map((m) => m[1])
  );
  const referencedOutputs = [...new Set([...wf.matchAll(/needs\.preflight\.outputs\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))];
  assert.ok(referencedOutputs.length > 0, 'downstream jobs must reference preflight outputs');
  for (const key of referencedOutputs) {
    assert.ok(declaredOutputs.has(key), `jobs.preflight.outputs missing referenced key: ${key}`);
  }
  assert.ok(declaredOutputs.has('ios_build_version'), 'preflight must declare ios_build_version output');
  for (const jobName of ['build-apk', 'build-ipa']) {
    const header = jobs[jobName].split('\n    steps:\n')[0];
    assert.doesNotMatch(header, /^\s+outputs:\s*$/m, `${jobName} must not declare dead outputs:`);
    assert.doesNotMatch(header, /steps\.meta\.outputs\./, `${jobName} must not reference nonexistent steps.meta.outputs.*`);
  }
  assert.match(jobs['preflight'], /\[ "\$\{#DEV_IOS_BUILD\}" -gt 18 \]/, 'preflight must enforce Apple 18-char CFBundleVersion limit');
  assert.match(jobs['build-apk'], /ECLIPSE_VERSION_CODE:\s*\$\{\{\s*needs\.preflight\.outputs\.version_code\s*\}\}/);
  assert.match(jobs['build-ipa'], /IOS_BUILD:\s*\$\{\{\s*needs\.preflight\.outputs\.ios_build_version\s*\}\}/);
  assert.doesNotMatch(jobs['build-ipa'], /needs\.preflight\.outputs\.version_code/, 'build-ipa must use ios_build_version, not Android version_code');
});

test('dev-build.yml has zero ${{ }} interpolation inside run blocks and pins exact production certificate', () => {
  for (const block of extractRunBlocks(wf)) {
    assert.ok(!block.includes('${{'), `Unexpected direct expression inside run block:\n${block.slice(0, 200)}`);
  }
  const jobs = sliceJobs(wf);
  assert.match(jobs['build-apk'], /EXPECTED_CERT_SHA256:\s*'37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358'/);
  assert.match(jobs['build-apk'], /COMPROMISED_CERT_SHA256:\s*'52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8'/);
  assert.match(jobs['build-apk'], /CN=Android Debug/);
  assert.match(jobs['build-apk'], /if:\s*always\(\)\n\s+run:\s*rm -f android\/eclipse-release\.jks/);
  assert.match(jobs['build-apk'], /"\$\{APKSIGNER_TOOL\}" verify --verbose --print-certs/);
});

test('dev-build.yml verifies decoded JKS SHA-256 before Gradle signing and fails closed', () => {
  const crypto = require('node:crypto');
  const jobs = sliceJobs(wf);
  const apk = jobs['build-apk'];
  const expectedPin = '7c5d59ce66b0b5956a6a9104b29de60ce7b987cb4226b4c00d0997748d8bc707';
  const decodeIdx = apk.indexOf('- name: Decode Signing Keystore');
  const buildIdx = apk.indexOf('- name: Build Universal Signed Dev APK');
  assert.ok(decodeIdx >= 0 && buildIdx > decodeIdx, 'Decode Signing Keystore must run before Build Universal Signed Dev APK');

  const decodeBlock = apk.slice(decodeIdx, buildIdx);
  assert.match(decodeBlock, new RegExp(`EXPECTED_KEYSTORE_SHA256:\\s*'${expectedPin}'`));
  assert.match(decodeBlock, /sha256sum android\/eclipse-release\.jks/);
  assert.match(decodeBlock, /rm -f android\/eclipse-release\.jks/);
  assert.match(decodeBlock, /umask 077/);
  assert.doesNotMatch(decodeBlock, /echo.*\$\{?(?:RELEASE_KEYSTORE_BASE64|ECLIPSE_KEY)/);

  // Execute the actual bash decode step against dummy data when bash + sha256sum are available.
  const runMatch = decodeBlock.match(/run:\s*\|\n([\s\S]*)$/);
  assert.ok(runMatch, 'Decode Signing Keystore must use a block run script');
  const bashScript = runMatch[1].replace(/^          /gm, '');
  const probe = spawnSync('bash', ['-c', 'command -v base64 >/dev/null && command -v sha256sum >/dev/null'], { encoding: 'utf8' });
  if (probe.status !== 0) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-dev-jks-check-'));
  try {
    fs.mkdirSync(path.join(tmp, 'android'), { recursive: true });
    const dummy = Buffer.from('DISPOSABLE-DUMMY-KEYSTORE-BYTES-DEV');
    const dummySha = crypto.createHash('sha256').update(dummy).digest('hex');
    const dummyB64 = dummy.toString('base64');
    const jksPath = path.join(tmp, 'android', 'eclipse-release.jks');
    const runDecode = (envOverrides) =>
      spawnSync('bash', ['-c', bashScript], {
        cwd: tmp,
        env: { ...process.env, RELEASE_KEYSTORE_BASE64: dummyB64, EXPECTED_KEYSTORE_SHA256: dummySha, ...envOverrides },
        encoding: 'utf8',
      });

    // Match (also case-insensitive uppercase pin)
    const ok = runDecode({ EXPECTED_KEYSTORE_SHA256: dummySha.toUpperCase() });
    assert.equal(ok.status, 0, `expected exit 0 on matching hash: ${ok.stderr}`);
    assert.match(ok.stdout, new RegExp(dummySha));
    assert.ok(!ok.stdout.includes(dummyB64) && !ok.stderr.includes(dummyB64));
    assert.ok(fs.existsSync(jksPath));

    // Mismatch deletes decoded file and exits non-zero without leaking base64
    fs.rmSync(jksPath, { force: true });
    const badHash = runDecode({ EXPECTED_KEYSTORE_SHA256: '0'.repeat(64) });
    assert.notEqual(badHash.status, 0);
    assert.match(badHash.stdout + badHash.stderr, /SHA-256 mismatch/);
    assert.ok(!badHash.stdout.includes(dummyB64) && !badHash.stderr.includes(dummyB64));
    assert.ok(!fs.existsSync(jksPath), 'mismatched keystore must be deleted');

    // Empty secret fails closed
    const empty = runDecode({ RELEASE_KEYSTORE_BASE64: '' });
    assert.notEqual(empty.status, 0);
    assert.ok(!fs.existsSync(jksPath));

    // Corrupt base64 fails closed and leaves no partial file
    const corrupt = runDecode({ RELEASE_KEYSTORE_BASE64: '!!!not-valid-base64!!!' });
    assert.notEqual(corrupt.status, 0);
    assert.ok(!fs.existsSync(jksPath));

    // Invalid pin format fails closed
    const badPin = runDecode({ EXPECTED_KEYSTORE_SHA256: 'not-a-sha256' });
    assert.notEqual(badPin.status, 0);
    assert.ok(!fs.existsSync(jksPath));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('dev-build.yml validates unsigned IPA and never publishes stable tags or overwrites latest.json', () => {
  const jobs = sliceJobs(wf);
  const ipa = jobs['build-ipa'];
  for (const required of [
    'CODE_SIGNING_ALLOWED=NO',
    'CODE_SIGNING_REQUIRED=NO',
    'CODE_SIGN_IDENTITY=""',
    'command -v codesign',
    'codesign --verify --strict',
    '_CodeSignature',
    'embedded.mobileprovision',
    'unzip -t',
    'zipinfo -1',
    'CFBundleIdentifier',
    'CFBundleShortVersionString',
    'CFBundleVersion',
    'MinimumOSVersion',
    'PlugIns/EclipseWidgets.appex/Info.plist',
  ]) {
    assert.ok(ipa.includes(required), `build-ipa missing ${required}`);
  }

  // Exercise the embedded dev-build Info.plist + widget Info.plist validator
  const heredoc = ipa.match(/node - "\$\{TMP_JSON\}" "\$\{TMP_WIDGET_JSON\}" <<'EOF'\n([\s\S]*?)\n[ ]*EOF/);
  assert.ok(heredoc, 'build-ipa must include Info.plist and widget Info.plist Node validation heredoc');
  const plistScript = heredoc[1].replace(/^          /gm, '');
  const tmpPlistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-dev-plist-'));
  try {
    const appPath = path.join(tmpPlistDir, 'App.json');
    const widgetPath = path.join(tmpPlistDir, 'Widget.json');
    const runPlist = (app, widget) => {
      fs.writeFileSync(appPath, JSON.stringify(app));
      fs.writeFileSync(widgetPath, JSON.stringify(widget));
      return spawnSync(process.execPath, ['-', appPath, widgetPath], {
        input: plistScript,
        env: {
          ...process.env,
          EXPECTED_BUNDLE_ID: 'com.valzevox.eclipsemobile',
          IOS_VERSION: '1.3.0',
          IOS_BUILD: '10299.1.1',
          EXPECTED_MIN_OS: '16.2',
        },
        encoding: 'utf8',
      });
    };
    const okApp = {
      CFBundleIdentifier: 'com.valzevox.eclipsemobile',
      CFBundleShortVersionString: '1.3.0',
      CFBundleVersion: '10299.1.1',
      MinimumOSVersion: '16.2',
    };
    assert.equal(runPlist(okApp, { CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10299.1.1' }).status, 0);
    assert.notEqual(runPlist(okApp, { CFBundleShortVersionString: '1.2.9', CFBundleVersion: '10299.1.1' }).status, 0);
    assert.notEqual(runPlist(okApp, { CFBundleShortVersionString: '1.3.0', CFBundleVersion: '10300' }).status, 0);
  } finally {
    fs.rmSync(tmpPlistDir, { recursive: true, force: true });
  }

  for (const m of wf.matchAll(/^\s+uses:\s*(.+?)\s*$/gm)) {
    assert.match(m[1], /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}(?:\s+#\s+v[0-9]+\.[0-9]+\.[0-9]+)?$/);
  }

  const pub = jobs['publish-dev-release'];
  assert.match(pub, /tag_name:\s*dev-build/);
  assert.match(pub, /name:\s*dev-build/);
  assert.match(pub, /prerelease:\s*true/);
  assert.match(pub, /make_latest:\s*'false'/);
  assert.match(pub, /DEV_TAG:\s*'dev-build'/);
  assert.match(pub, /\^v\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$/);
  assert.match(pub, /dev-latest\.json/);
  assert.match(pub, /dev-sidestore\.json/);
  assert.match(pub, /\^latest\\\.json\$\|\^sidestore\\\.json\$/);
  assert.match(pub, /git merge-base --is-ancestor "\$\{COMMIT_SHA\}" origin\/dev/);
});

test('dev-build.yml embedded manifest generator rejects forbidden files and emits separate dev manifests', () => {
  const jobs = sliceJobs(wf);
  const pub = jobs['publish-dev-release'];
  const m = pub.match(/node - <<'EOF'\n([\s\S]*?)\n[ ]*EOF/);
  assert.ok(m, 'publish-dev-release must contain Node manifest generator heredoc');
  const script = m[1].replace(/^          /gm, '');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-dev-wf-'));
  try {
    const dir = path.join(tmp, 'dev-release-assets');
    fs.mkdirSync(dir, { recursive: true });
    // Copy repo .github so require('./.github/sidestore-source.js') resolves when cwd is tmp
    const ghLink = path.join(tmp, '.github');
    fs.cpSync(path.join(root, '.github'), ghLink, { recursive: true });
    // Provide project.pbxproj fixture so resolveIosMinOsVersion(process.cwd()) cross-check executes
    const pbxPath = path.join(tmp, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
    fs.mkdirSync(path.dirname(pbxPath), { recursive: true });
    fs.writeFileSync(pbxPath, '\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.2;\n\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.2;\n');
    // Initialize an isolated git repo so git log succeeds deterministically on all runners
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: tmp }).status, 0);
    assert.equal(spawnSync('git', ['config', 'user.email', 'ci@example.invalid'], { cwd: tmp }).status, 0);
    assert.equal(spawnSync('git', ['config', 'user.name', 'CI'], { cwd: tmp }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'feat: sample dev change'], { cwd: tmp }).status, 0);
    const fakeApk = Buffer.from('FAKE-UNIVERSAL-APK-BYTES');
    const fakeIpa = Buffer.from('FAKE-UNSIGNED-IPA-BYTES');
    fs.writeFileSync(path.join(dir, 'Eclipse-dev-build.apk'), fakeApk);
    fs.writeFileSync(path.join(dir, 'Eclipse.apk'), fakeApk);
    fs.writeFileSync(path.join(dir, 'Eclipse-dev-build.ipa'), fakeIpa);
    fs.writeFileSync(path.join(dir, 'Eclipse.ipa'), fakeIpa);

    const outFile = path.join(tmp, 'gh_output');
    fs.writeFileSync(outFile, '', 'utf8');
    const baseEnv = {
      ...process.env,
      REPO: 'valzevox/eclipse-mobile',
      COMMIT_SHA: '18db2b4f1b575a165e4e1ffdee106995df9f07ac',
      DEV_VERSION: '1.3.0',
      DEV_CODE: '10300',
      EXPECTED_MIN_OS: '16.2',
      PINNED_CERT_SHA256: '37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358',
      GITHUB_OUTPUT: outFile,
    };

    const run1 = spawnSync(process.execPath, ['-'], {
      cwd: tmp,
      input: script,
      env: { ...baseEnv, DEV_IOS_BUILD: '10299.1.1', RUN_NUMBER: '1', RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    });
    assert.equal(run1.status, 0, `manifest script run 1 failed: ${run1.stderr}`);
    assert.ok(fs.existsSync(path.join(dir, 'dev-latest.json')));
    assert.ok(fs.existsSync(path.join(dir, 'dev-sidestore.json')));
    assert.ok(!fs.existsSync(path.join(dir, 'latest.json')));
    assert.ok(!fs.existsSync(path.join(dir, 'sidestore.json')));

    const devLatest = JSON.parse(fs.readFileSync(path.join(dir, 'dev-latest.json'), 'utf8'));
    assert.equal(devLatest.channel, 'dev-build');
    assert.equal(devLatest.prerelease, true);
    assert.equal(devLatest.versionCode, 10300);
    assert.equal(devLatest.signerSha256, '37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358');
    assert.equal(devLatest.packages.universal.packageName, 'com.valzevox.eclipsemobile');
    assert.equal(devLatest.packages.universal.size, fakeApk.length);
    assert.ok(!('vivo' in devLatest.packages));

    const devSide1 = JSON.parse(fs.readFileSync(path.join(dir, 'dev-sidestore.json'), 'utf8'));
    assert.equal(devSide1.apps[0].versions[0].buildVersion, '10299.1.1');
    assert.equal(devSide1.apps[0].versions[0].minOSVersion, '16.2');
    assert.equal(devSide1.apps[0].versions[0].size, fakeIpa.length);
    assert.match(devSide1.apps[0].downloadURL, /\/releases\/download\/dev-build\/Eclipse-dev-build\.ipa$/);

    // Consecutive dev-build run gets strictly distinct iOS buildVersion while Android versionCode stays 10300
    fs.unlinkSync(path.join(dir, 'dev-latest.json'));
    fs.unlinkSync(path.join(dir, 'dev-sidestore.json'));
    const run2 = spawnSync(process.execPath, ['-'], {
      cwd: tmp,
      input: script,
      env: { ...baseEnv, DEV_IOS_BUILD: '10299.2.1', RUN_NUMBER: '2', RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    });
    assert.equal(run2.status, 0, `manifest script run 2 failed: ${run2.stderr}`);
    const devLatest2 = JSON.parse(fs.readFileSync(path.join(dir, 'dev-latest.json'), 'utf8'));
    const devSide2 = JSON.parse(fs.readFileSync(path.join(dir, 'dev-sidestore.json'), 'utf8'));
    assert.equal(devLatest2.versionCode, 10300);
    assert.equal(devSide2.apps[0].versions[0].buildVersion, '10299.2.1');
    assert.notEqual(devSide1.apps[0].versions[0].buildVersion, devSide2.apps[0].versions[0].buildVersion);

    // Mismatched EXPECTED_MIN_OS vs project.pbxproj must fail closed
    fs.unlinkSync(path.join(dir, 'dev-latest.json'));
    fs.unlinkSync(path.join(dir, 'dev-sidestore.json'));
    const badMinOsRun = spawnSync(process.execPath, ['-'], {
      cwd: tmp,
      input: script,
      env: { ...baseEnv, EXPECTED_MIN_OS: '15.0', DEV_IOS_BUILD: '10299.1.1', RUN_NUMBER: '1', RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(badMinOsRun.status, 0);
    assert.match(badMinOsRun.stderr, /EXPECTED_MIN_OS mismatch/);

    // Mismatched DEV_IOS_BUILD vs RUN_NUMBER/RUN_ATTEMPT must fail closed
    const mismatchRun = spawnSync(process.execPath, ['-'], {
      cwd: tmp,
      input: script,
      env: { ...baseEnv, DEV_IOS_BUILD: '10300', RUN_NUMBER: '2', RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(mismatchRun.status, 0);
    assert.match(mismatchRun.stderr, /DEV_IOS_BUILD mismatch/);

    // Adding a forbidden legacy vivo APK must fail closed
    fs.writeFileSync(path.join(dir, 'Eclipse-vivo.apk'), fakeApk);
    const badRun = spawnSync(process.execPath, ['-'], {
      cwd: tmp,
      input: script,
      env: { ...baseEnv, DEV_IOS_BUILD: '10299.1.1', RUN_NUMBER: '1', RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(badRun.status, 0);
    assert.match(badRun.stderr, /Forbidden asset/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
