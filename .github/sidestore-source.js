// Writes sidestore.json (AltStore/SideStore source format) next to Eclipse.ipa in CI.
const fs = require('fs');
const path = require('path');

const ICON_REPO_PATH = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';

function resolveIpaFile(tag, cwd = process.cwd()) {
  const candidates = [
    path.join(cwd, 'build-artifacts', `Eclipse-${tag}.ipa`),
    path.join(cwd, 'build-artifacts', 'Eclipse.ipa'),
    path.join(cwd, `Eclipse-${tag}.ipa`),
    path.join(cwd, 'Eclipse.ipa'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        return { file: candidate, size: stat.size };
      }
    }
  }
  return null;
}

function buildSideStoreSource({ run, repo, sha, tag, version, cwd = process.cwd(), now = new Date().toISOString() }) {
  const cleanRepo = String(repo || '').trim();
  const cleanSha = String(sha || '').trim();
  if (!cleanRepo || !cleanRepo.includes('/')) {
    throw new Error('Missing or invalid REPO environment variable (expected owner/repo)');
  }
  if (!cleanSha) {
    throw new Error('Missing required SHA environment variable');
  }

  const pkgVersion = version || require('../package.json').version;
  const resolvedTag = String(tag || `v${pkgVersion}`).trim();
  const resolved = resolveIpaFile(resolvedTag, cwd);
  if (!resolved) {
    throw new Error(`Missing IPA artifact for tag ${resolvedTag} under ${path.join(cwd, 'build-artifacts')} or ${cwd}`);
  }
  if (resolved.size <= 0) {
    throw new Error(`IPA artifact is empty (0 bytes): ${resolved.file}`);
  }

  const [owner, repoName] = cleanRepo.split('/');
  const ipa = `https://github.com/${cleanRepo}/releases/download/${resolvedTag}/Eclipse-${resolvedTag}.ipa`;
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
  const { RUN, REPO, SHA, TAG } = process.env;
  writeSideStoreSource({
    run: RUN,
    repo: REPO,
    sha: SHA,
    tag: TAG,
    cwd: process.cwd(),
  });
}

module.exports = {
  ICON_REPO_PATH,
  resolveIpaFile,
  buildSideStoreSource,
  writeSideStoreSource,
};
