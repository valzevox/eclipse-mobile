// .github/validate-release-tag.js
// Zero-dependency release tag validator shared by GitHub Actions and tests.
const STABLE_TAG_RE = /^v[0-9]+\.[0-9]+\.[0-9]+$/;
const DEV_BUILD_TAG = 'dev-build';
const FORBIDDEN_CHARS_RE = /[\x00-\x1f\x7f\s/\\]/;

function parseBooleanFlag(value, name) {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid boolean for ${name}: ${JSON.stringify(String(value))}`);
}

function validateReleaseTag({ rawTag, isDispatch = false, prerelease = false, pkgVersion } = {}) {
  const dispatch = parseBooleanFlag(isDispatch, 'isDispatch');
  const isPre = parseBooleanFlag(prerelease, 'prerelease');
  const raw = rawTag === undefined || rawTag === null ? '' : String(rawTag);

  if (FORBIDDEN_CHARS_RE.test(raw) || raw.includes('..')) {
    throw new Error(`Invalid release tag (forbidden characters or path segment): ${JSON.stringify(raw)}`);
  }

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

if (require.main === module) {
  try {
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
    const pkgVersion = process.env.PKG_VERSION || require('../package.json').version;
    const validated = validateReleaseTag({ rawTag, isDispatch, prerelease, pkgVersion });
    process.stdout.write(`${validated}\n`);
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exit(1);
  }
}

module.exports = {
  STABLE_TAG_RE,
  DEV_BUILD_TAG,
  validateReleaseTag,
};
