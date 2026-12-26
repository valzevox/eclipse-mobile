// .github/sidestore-source.js
// Writes sidestore.json (AltStore/SideStore source format) next to Eclipse.ipa in CI.
const fs = require('fs');
const path = require('path');
const { STABLE_TAG_RE, DEV_BUILD_TAG, parseSemver, validateReleaseTag } = require('./validate-release-tag.js');

const ICON_REPO_PATH = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
const PBXPROJ_REL_PATH = path.join('ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const MIN_OS_RE = /^\d+\.\d+(?:\.\d+)?$/;
const POSITIVE_INT_RE = /^[1-9][0-9]*$/;
const APPLE_BUILD_VERSION_RE = /^[0-9]+(?:\.[0-9]+){0,2}$/;
const APPLE_BUILD_VERSION_MAX_LEN = 18;

function hasProvidedValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

// Derives a distinct, monotonic, Apple-compliant CFBundleVersion for dev-build IPAs:
//   (versionCode - 1).<runNumber>.<runAttempt>
// For 1.3.0 (versionCode 10300), consecutive builds produce 10299.1.1, 10299.1.2, 10299.2.1, ...
// which sort strictly above previous stable (e.g. 10200) and strictly below target stable (10300).
function deriveDevIosBuildVersion(pkgVersion, runNumber, runAttempt) {
  const semver = parseSemver(pkgVersion);
  if (semver.versionCode < 1) {
    throw new Error(`Cannot derive dev iOS buildVersion for versionCode < 1: ${JSON.stringify(semver.version)}`);
  }
  const run = String(runNumber ?? '');
  const attempt = String(runAttempt ?? '');
  if (!POSITIVE_INT_RE.test(run)) {
    throw new Error(`Invalid dev iOS runNumber (expected positive integer without leading zeros): ${JSON.stringify(run)}`);
  }
  if (!POSITIVE_INT_RE.test(attempt)) {
    throw new Error(`Invalid dev iOS runAttempt (expected positive integer without leading zeros): ${JSON.stringify(attempt)}`);
  }
  const candidate = `${semver.versionCode - 1}.${run}.${attempt}`;
  if (!APPLE_BUILD_VERSION_RE.test(candidate) || candidate.length > APPLE_BUILD_VERSION_MAX_LEN) {
    throw new Error(`Derived dev iOS buildVersion violates Apple CFBundleVersion rules: ${JSON.stringify(candidate)}`);
  }
  return candidate;
}

function isSafeIpaTag(tag) {
  return STABLE_TAG_RE.test(tag) || tag === DEV_BUILD_TAG;
}

function resolveIosMinOsVersion(cwd = process.cwd()) {
  const pbxPath = path.join(cwd, PBXPROJ_REL_PATH);
  if (!fs.existsSync(pbxPath)) {
    throw new Error(`Missing Xcode project file for minOSVersion lookup: ${PBXPROJ_REL_PATH}`);
  }
  const content = fs.readFileSync(pbxPath, 'utf8');
  const matches = [...content.matchAll(/IPHONEOS_DEPLOYMENT_TARGET\s*=\s*([^;\s]+)\s*;/g)].map((m) => m[1].trim());
  if (matches.length === 0) {
    throw new Error(`Missing IPHONEOS_DEPLOYMENT_TARGET in ${PBXPROJ_REL_PATH}`);
  }
  const unique = [...new Set(matches)];
  if (unique.length !== 1) {
    throw new Error(`Inconsistent IPHONEOS_DEPLOYMENT_TARGET values in ${PBXPROJ_REL_PATH}: ${unique.join(', ')}`);
  }
  if (!MIN_OS_RE.test(unique[0])) {
    throw new Error(`Invalid IPHONEOS_DEPLOYMENT_TARGET value in ${PBXPROJ_REL_PATH}: ${JSON.stringify(unique[0])}`);
  }
  return unique[0];
}

function resolveIpaFile(tag, cwd = process.cwd()) {
  const cleanTag = tag === undefined || tag === null ? '' : String(tag);
  if (!isSafeIpaTag(cleanTag)) {
    throw new Error(`Invalid IPA release tag: ${JSON.stringify(cleanTag)}`);
  }

  const candidates = [
    path.join(cwd, 'build-artifacts', `Eclipse-${cleanTag}.ipa`),
    path.join(cwd, 'build-artifacts', 'Eclipse.ipa'),
    path.join(cwd, `Eclipse-${cleanTag}.ipa`),
    path.join(cwd, 'Eclipse.ipa'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        return {
          path: candidate,
          file: candidate,
          fileName: path.basename(candidate),
          size: stat.size,
        };
      }
    }
  }
  return null;
}

function buildSideStoreSource({
  repo,
  sha,
  tag,
  version,
  minOSVersion,
  devRunNumber,
  devRunAttempt,
  isDispatch = false,
  prerelease = false,
  cwd = process.cwd(),
  now = new Date().toISOString(),
}) {
  const cleanRepo = String(repo || '').trim();
  const cleanSha = String(sha || '').trim();
  if (!REPO_RE.test(cleanRepo)) {
    throw new Error('Missing or invalid REPO environment variable (expected owner/repo)');
  }
  if (!cleanSha || /[\s/\\]|\.\./.test(cleanSha)) {
    throw new Error('Missing or invalid SHA environment variable');
  }

  const pkgVersion = version !== undefined && version !== null && String(version).trim() !== ''
    ? String(version).trim()
    : require(path.join(cwd, 'package.json')).version;
  const semver = parseSemver(pkgVersion);

  const resolvedTag = validateReleaseTag({
    rawTag: tag === undefined || tag === null || tag === '' ? semver.tag : tag,
    isDispatch,
    prerelease,
    pkgVersion: semver.version,
  });

  if (STABLE_TAG_RE.test(resolvedTag) && resolvedTag !== semver.tag) {
    throw new Error(`SideStore tag mismatch: tag ${JSON.stringify(resolvedTag)} does not match package.json version ${JSON.stringify(semver.version)} (expected ${semver.tag})`);
  }

  const projectMinOS = fs.existsSync(path.join(cwd, PBXPROJ_REL_PATH))
    ? resolveIosMinOsVersion(cwd)
    : null;
  let effectiveMinOS;
  if (minOSVersion !== undefined && minOSVersion !== null && String(minOSVersion).trim() !== '') {
    const provided = String(minOSVersion).trim();
    if (!MIN_OS_RE.test(provided)) {
      throw new Error(`Invalid minOSVersion: ${JSON.stringify(provided)}`);
    }
    if (projectMinOS && provided !== projectMinOS) {
      throw new Error(`SideStore minOSVersion mismatch: provided ${JSON.stringify(provided)} != project.pbxproj IPHONEOS_DEPLOYMENT_TARGET ${JSON.stringify(projectMinOS)}`);
    }
    effectiveMinOS = provided;
  } else {
    if (!projectMinOS) {
      throw new Error(`Missing Xcode project file for minOSVersion lookup: ${PBXPROJ_REL_PATH}`);
    }
    effectiveMinOS = projectMinOS;
  }

  const resolved = resolveIpaFile(resolvedTag, cwd);
  if (!resolved) {
    throw new Error(`Missing IPA artifact for tag ${resolvedTag} under ${path.join(cwd, 'build-artifacts')} or ${cwd}`);
  }
  if (resolved.size <= 0) {
    throw new Error(`IPA artifact is empty (0 bytes): ${resolved.path}`);
  }

  const [owner, repoName] = cleanRepo.split('/');
  const ipa = `https://github.com/${cleanRepo}/releases/download/${resolvedTag}/${resolved.fileName}`;
  const icon = `https://raw.githubusercontent.com/${cleanRepo}/${cleanSha}/${ICON_REPO_PATH}`;
  const hasDevRun = hasProvidedValue(devRunNumber);
  const hasDevAttempt = hasProvidedValue(devRunAttempt);
  let buildVersion;
  if (resolvedTag === DEV_BUILD_TAG) {
    if (hasDevRun || hasDevAttempt) {
      buildVersion = deriveDevIosBuildVersion(semver.version, devRunNumber, devRunAttempt);
    } else {
      buildVersion = String(semver.versionCode);
    }
  } else {
    if (hasDevRun || hasDevAttempt) {
      throw new Error(`devRunNumber/devRunAttempt are only allowed for ${DEV_BUILD_TAG} prerelease metadata`);
    }
    buildVersion = String(semver.versionCode);
  }

  const app = {
    name: 'Eclipse',
    bundleIdentifier: 'com.valzevox.eclipsemobile',
    developerName: 'valzevox',
    subtitle: 'Free music player',
    iconURL: icon,
    tintColor: '7C4DFF',
    localizedDescription: 'Free, ad-free music player. Stream from YouTube, YouTube Music and SoundCloud, synced lyrics, offline songs, playlists and recommendations. Independent and non-commercial.',
    screenshotURLs: [],
    versions: [{
      version: semver.version,
      buildVersion,
      date: now,
      size: resolved.size,
      downloadURL: ipa,
      minOSVersion: effectiveMinOS,
    }],
    version: semver.version,
    versionDate: now,
    size: resolved.size,
    downloadURL: ipa,
    appPermissions: {},
  };

  return {
    name: 'Eclipse',
    identifier: 'com.valzevox.eclipsemobile.source',
    iconURL: icon,
    website: `https://${owner}.github.io/${repoName}/`,
    tintColor: '7C4DFF',
    apps: [app],
    news: [],
  };
}

function writeSideStoreSource(options = {}) {
  const cwd = options.cwd || process.cwd();
  const outFile = options.outFile || path.join(cwd, 'build-artifacts', 'sidestore.json');
  const source = buildSideStoreSource(options);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(source, null, 2));
  const app = source.apps[0];
  console.log(`sidestore.json: Eclipse ${app.version} (${app.versions[0].buildVersion}, iOS ${app.versions[0].minOSVersion}+), ${app.size} bytes`);
  return { outFile, source };
}

if (require.main === module) {
  const { REPO, SHA, TAG, MIN_OS_VERSION, DEV_RUN_NUMBER, DEV_RUN_ATTEMPT, IS_DISPATCH, PRERELEASE } = process.env;
  writeSideStoreSource({
    repo: REPO,
    sha: SHA,
    tag: TAG,
    minOSVersion: MIN_OS_VERSION,
    devRunNumber: DEV_RUN_NUMBER,
    devRunAttempt: DEV_RUN_ATTEMPT,
    isDispatch: IS_DISPATCH,
    prerelease: PRERELEASE,
    cwd: process.cwd(),
  });
}

module.exports = {
  ICON_REPO_PATH,
  PBXPROJ_REL_PATH,
  APPLE_BUILD_VERSION_RE,
  APPLE_BUILD_VERSION_MAX_LEN,
  deriveDevIosBuildVersion,
  resolveIosMinOsVersion,
  resolveIpaFile,
  buildSideStoreSource,
  writeSideStoreSource,
};
