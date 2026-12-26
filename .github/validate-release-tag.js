// .github/validate-release-tag.js
// Zero-dependency release tag and source-policy validator shared by GitHub Actions and tests.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const STABLE_TAG_RE = /^v[0-9]+\.[0-9]+\.[0-9]+$/;
const SEMVER_RE = /^([0-9]+)\.([0-9]+)\.([0-9]+)$/;
const DEV_BUILD_TAG = 'dev-build';
const FORBIDDEN_CHARS_RE = /[\x00-\x1f\x7f\s/\\]/;
const COMMIT_SHA_RE = /^[0-9a-fA-F]{7,64}$/;
const SAFE_GIT_REF_RE = /^[A-Za-z0-9._/-]+$/;
const MAIN_BRANCH_REF = 'refs/heads/main';
const DEV_BRANCH_REF = 'refs/heads/dev';
const TAG_REF_PREFIX = 'refs/tags/';

function parseBooleanFlag(value, name) {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid boolean for ${name}: ${JSON.stringify(String(value))}`);
}

function assertNoForbiddenChars(value, label) {
  if (FORBIDDEN_CHARS_RE.test(value) || value.includes('..')) {
    throw new Error(`Invalid ${label} (forbidden characters or path segment): ${JSON.stringify(value)}`);
  }
}

function parseSemver(pkgVersion) {
  const version = pkgVersion === undefined || pkgVersion === null ? '' : String(pkgVersion);
  const m = version.match(SEMVER_RE);
  if (!m) {
    throw new Error(`Invalid package.json version (expected strict X.Y.Z): ${JSON.stringify(version)}`);
  }
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (minor >= 100 || patch >= 100) {
    throw new Error(`Invalid version components for semver versionCode (minor and patch must be < 100): ${JSON.stringify(version)}`);
  }
  return {
    version,
    tag: `v${version}`,
    versionCode: major * 10000 + minor * 100 + patch,
  };
}

function checkAncestorOfMain(sha, mainRef = 'origin/main', cwd = process.cwd()) {
  const cleanSha = sha === undefined || sha === null ? '' : String(sha).trim();
  const cleanMainRef = mainRef === undefined || mainRef === null ? '' : String(mainRef).trim();
  if (!COMMIT_SHA_RE.test(cleanSha)) {
    throw new Error(`Invalid commit SHA for main ancestry check: ${JSON.stringify(cleanSha)}`);
  }
  if (!cleanMainRef || cleanMainRef.startsWith('-') || cleanMainRef.includes('..') || !SAFE_GIT_REF_RE.test(cleanMainRef)) {
    throw new Error(`Invalid main reference for ancestry check: ${JSON.stringify(cleanMainRef)}`);
  }

  let mainSha;
  try {
    mainSha = execFileSync('git', ['rev-parse', '--verify', `${cleanMainRef}^{commit}`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    throw new Error(`Required main branch ref ${JSON.stringify(cleanMainRef)} is missing or unresolvable: ${err.message}`);
  }

  try {
    execFileSync('git', ['merge-base', '--is-ancestor', cleanSha, cleanMainRef], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { isAncestor: true, mainSha };
  } catch (err) {
    if (err && err.status === 1) {
      return { isAncestor: false, mainSha };
    }
    throw new Error(`Failed to verify main ancestry for ${cleanSha} against ${cleanMainRef}: ${err.message}`);
  }
}

function validateReleaseTag({ rawTag, isDispatch = false, prerelease = false, pkgVersion } = {}) {
  const dispatch = parseBooleanFlag(isDispatch, 'isDispatch');
  const isPre = parseBooleanFlag(prerelease, 'prerelease');
  const raw = rawTag === undefined || rawTag === null ? '' : String(rawTag);

  assertNoForbiddenChars(raw, 'release tag');

  let candidate = raw;
  if (!dispatch && (raw === '' || raw === 'main' || raw === 'dev')) {
    const version = pkgVersion === undefined || pkgVersion === null ? '' : String(pkgVersion);
    candidate = `v${version}`;
    if (!STABLE_TAG_RE.test(candidate)) {
      throw new Error(`Invalid fallback package.json version for release tag: ${JSON.stringify(version)}`);
    }
    return candidate;
  }

  if (dispatch && raw === '') {
    throw new Error('Release tag is required for workflow_dispatch (expected vX.Y.Z, or dev-build when prerelease is true)');
  }

  if (candidate === DEV_BUILD_TAG) {
    if (dispatch && isPre) {
      return candidate;
    }
    throw new Error('Tag "dev-build" is only allowed for workflow_dispatch with prerelease=true');
  }

  if (!STABLE_TAG_RE.test(candidate)) {
    throw new Error(
      `Invalid release tag ${JSON.stringify(candidate)}: expected strict vX.Y.Z` +
        (dispatch && isPre ? ' or "dev-build"' : '')
    );
  }

  return candidate;
}

function validateReleaseNotesFile(tag, cwd = process.cwd()) {
  const cleanTag = tag === undefined || tag === null ? '' : String(tag);
  if (!STABLE_TAG_RE.test(cleanTag)) {
    throw new Error(`Invalid release tag for release notes lookup: ${JSON.stringify(cleanTag)}`);
  }
  const notesFile = `release_notes_${cleanTag}.md`;
  const notesPath = path.join(cwd, notesFile);
  let stat;
  try {
    stat = fs.lstatSync(notesPath);
  } catch {
    throw new Error(`Missing or empty required release notes file for stable tag ${cleanTag}: ${notesFile}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Required release notes path must be a regular file for stable tag ${cleanTag}: ${notesFile}`);
  }
  const notes = fs.readFileSync(notesPath, 'utf8').replace(/\r\n/g, '\n').trim();
  if (!notes) {
    throw new Error(`Missing or empty required release notes file for stable tag ${cleanTag}: ${notesFile}`);
  }
  return { notesFile, notes };
}

function validateReleaseSource({
  eventName,
  ref,
  sha,
  mainSha,
  isAncestorOfMain,
  rawTag,
  pkgVersion,
  expectedVersionCode,
} = {}) {
  const { version, tag: expectedTag, versionCode } = parseSemver(pkgVersion);
  const event = eventName === undefined || eventName === null ? '' : String(eventName).trim();
  const gitRef = ref === undefined || ref === null ? '' : String(ref).trim();
  const raw = rawTag === undefined || rawTag === null ? '' : String(rawTag);

  if (/[\x00-\x1f\x7f\s]/.test(gitRef) || gitRef.includes('..')) {
    throw new Error(`Invalid git ref (forbidden characters or path segment): ${JSON.stringify(gitRef)}`);
  }
  if (raw !== '') {
    assertNoForbiddenChars(raw, 'release tag');
  }

  // Manual runs only ever update the dev-build Pre-release, and only from dev.
  if (event === 'workflow_dispatch') {
    if (gitRef !== DEV_BRANCH_REF) {
      throw new Error(
        `workflow_dispatch is only allowed from dev (dev-build Pre-release), got ${JSON.stringify(gitRef || '<empty>')}; push a stable vX.Y.Z tag on origin/main for releases`
      );
    }
    if (raw !== '' && raw !== DEV_BUILD_TAG) {
      throw new Error(`workflow_dispatch can only publish "dev-build", got ${JSON.stringify(raw)}`);
    }
    return {
      tag: DEV_BUILD_TAG,
      version,
      versionCode,
      eventName: 'workflow_dispatch',
      ref: gitRef,
      canPublish: true,
      isPrerelease: true,
    };
  }

  if (event === 'push') {
    if (!gitRef.startsWith(TAG_REF_PREFIX)) {
      throw new Error(`Unsupported push ref ${JSON.stringify(gitRef || '<empty>')}: expected refs/tags/vX.Y.Z`);
    }
    const refTag = gitRef.slice(TAG_REF_PREFIX.length);
    assertNoForbiddenChars(refTag, 'push tag');

    if (refTag === DEV_BUILD_TAG) {
      throw new Error('Tag "dev-build" is forbidden for release pushes; only stable vX.Y.Z tags on origin/main are allowed');
    }
    if (!STABLE_TAG_RE.test(refTag)) {
      throw new Error(`Invalid push release tag ${JSON.stringify(refTag)}: expected strict vX.Y.Z`);
    }
    if (raw !== '' && raw !== refTag) {
      throw new Error(`Release tag mismatch: rawTag ${JSON.stringify(raw)} does not match push ref tag ${JSON.stringify(refTag)}`);
    }
    if (refTag !== expectedTag) {
      throw new Error(
        `Release tag ${JSON.stringify(refTag)} does not match package.json version ${JSON.stringify(version)} (expected ${expectedTag})`
      );
    }
    if (expectedVersionCode !== undefined && expectedVersionCode !== null && String(expectedVersionCode).trim() !== '') {
      const providedCode = String(expectedVersionCode).trim();
      if (providedCode !== String(versionCode)) {
        throw new Error(
          `Release versionCode mismatch: expected ${versionCode} for ${refTag}, got ${JSON.stringify(providedCode)}`
        );
      }
    }
    if (isAncestorOfMain !== true) {
      throw new Error(
        `Tag ${refTag} (${sha || '<unknown>'}) is not reachable from origin/main${mainSha ? ` (${mainSha})` : ''}; ` +
          'refusing to build or release a non-main commit'
      );
    }
    return {
      tag: refTag,
      version,
      versionCode,
      eventName: 'push',
      ref: gitRef,
      canPublish: true,
      isPrerelease: false,
    };
  }

  throw new Error(
    `Unsupported release workflow event ${JSON.stringify(event || '<empty>')}: expected "push" or "workflow_dispatch"`
  );
}

if (require.main === module) {
  try {
    const mode = process.env.VALIDATE_MODE || 'tag';
    const pkgVersion = process.env.PKG_VERSION || require('../package.json').version;

    if (mode === 'source') {
      const eventName = process.env.EVENT_NAME !== undefined ? process.env.EVENT_NAME : process.env.GITHUB_EVENT_NAME;
      const ref = process.env.REF !== undefined ? process.env.REF : process.env.GITHUB_REF;
      const sha = process.env.COMMIT_SHA !== undefined ? process.env.COMMIT_SHA : process.env.GITHUB_SHA;
      const rawTag = process.env.RAW_TAG !== undefined ? process.env.RAW_TAG : process.env.DISPATCH_TAG;
      const mainRef = process.env.MAIN_REF || 'origin/main';
      const expectedVersionCode = process.env.EXPECTED_VERSION_CODE;
      const requireNotes = parseBooleanFlag(process.env.REQUIRE_RELEASE_NOTES, 'REQUIRE_RELEASE_NOTES');

      const cleanEvent = String(eventName || '').trim();
      const cleanRef = String(ref || '').trim();
      let isAncestorOfMain;
      let mainSha;

      if (cleanEvent === 'push' && cleanRef.startsWith(TAG_REF_PREFIX)) {
        const refTag = cleanRef.slice(TAG_REF_PREFIX.length);
        const { tag: expectedTag } = parseSemver(pkgVersion);
        if (STABLE_TAG_RE.test(refTag) && refTag === expectedTag) {
          const checked = checkAncestorOfMain(sha, mainRef, process.cwd());
          isAncestorOfMain = checked.isAncestor;
          mainSha = checked.mainSha;
        }
      }

      const result = validateReleaseSource({
        eventName,
        ref,
        sha,
        mainSha,
        isAncestorOfMain,
        rawTag,
        pkgVersion,
        expectedVersionCode,
      });
      if (requireNotes && !result.isPrerelease) {
        validateReleaseNotesFile(result.tag, process.cwd());
      }
      if (process.env.OUTPUT_FORMAT === 'json') {
        process.stdout.write(`${JSON.stringify(result)}\n`);
      } else {
        process.stdout.write(`${result.tag}\n`);
      }
    } else {
      const isDispatch = parseBooleanFlag(process.env.IS_DISPATCH, 'IS_DISPATCH');
      const prerelease = parseBooleanFlag(
        process.env.PRERELEASE !== undefined ? process.env.PRERELEASE : process.env.INPUT_PRERELEASE,
        'PRERELEASE'
      );
      const rawTag =
        process.env.RAW_TAG !== undefined
          ? process.env.RAW_TAG
          : isDispatch
            ? process.env.DISPATCH_TAG
            : process.env.GITHUB_REF_NAME;
      const validated = validateReleaseTag({ rawTag, isDispatch, prerelease, pkgVersion });
      process.stdout.write(`${validated}\n`);
    }
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exit(1);
  }
}

module.exports = {
  STABLE_TAG_RE,
  DEV_BUILD_TAG,
  MAIN_BRANCH_REF,
  DEV_BRANCH_REF,
  parseSemver,
  checkAncestorOfMain,
  validateReleaseNotesFile,
  validateReleaseTag,
  validateReleaseSource,
};
