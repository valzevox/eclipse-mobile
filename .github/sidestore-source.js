// .github/sidestore-source.js
// Writes sidestore.json (AltStore/SideStore source format) next to Eclipse.ipa in CI.
const fs = require('fs');
const path = require('path');
const { STABLE_TAG_RE, DEV_BUILD_TAG, validateReleaseTag } = require('./validate-release-tag.js');

const ICON_REPO_PATH = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function isSafeIpaTag(tag) {
  return STABLE_TAG_RE.test(tag) || tag === DEV_BUILD_TAG;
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
  run,
  repo,
  sha,
  tag,
  version,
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

  const pkgVersion = version || require('../package.json').version;
  const resolvedTag = validateReleaseTag({
    rawTag: tag === undefined || tag === null || tag === '' ? `v${pkgVersion}` : tag,
    isDispatch,
    prerelease,
    pkgVersion,
  });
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

  const app = {
    name: 'Eclipse',
    bundleIdentifier: 'com.valzevox.eclipsemobile',
    developerName: 'valzevox',
    subtitle: 'Free music player',
    iconURL: icon,
    tintColor: '7C4DFF',
    localizedDescription: 'Free, ad-free music player. Stream from YouTube, YouTube Music and SoundCloud, synced lyrics, offline songs, playlists and recommendations. Independent and non-commercial.',
    screenshotURLs: [],
    versions: [{ version: pkgVersion, buildVersion: String(run || '1'), date: now, size: resolved.size, downloadURL: ipa, minOSVersion: '15.0' }],
    version: pkgVersion,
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
  console.log(`sidestore.json: Eclipse ${app.version}, ${app.size} bytes`);
  return { outFile, source };
}

if (require.main === module) {
  const { RUN, REPO, SHA, TAG, IS_DISPATCH, PRERELEASE } = process.env;
  writeSideStoreSource({
    run: RUN,
    repo: REPO,
    sha: SHA,
    tag: TAG,
    isDispatch: IS_DISPATCH,
    prerelease: PRERELEASE,
    cwd: process.cwd(),
  });
}

module.exports = {
  ICON_REPO_PATH,
  resolveIpaFile,
  buildSideStoreSource,
  writeSideStoreSource,
};
