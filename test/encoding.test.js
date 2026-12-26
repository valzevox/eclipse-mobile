const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'www', 'android', 'ios', 'vendor', 'assets', '.git']);
const EXTS = new Set(['.js', '.css', '.html', '.mjs']);
const MOJIBAKE = ['\u00C3\u00A2', '\u00C3\u201A', '\u00E2\u20AC', '\u00C3\u0192\u00C2'];

function collectFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (dir === root && name !== 'mobile') continue;
      collectFiles(full, out);
    } else {
      const dot = name.lastIndexOf('.');
      if (dot !== -1 && EXTS.has(name.slice(dot))) out.push(full);
    }
  }
  return out;
}

test('no mojibake sequences in root and mobile/ source files', () => {
  const files = collectFiles(root);
  const bad = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const pat of MOJIBAKE) {
      if (text.includes(pat)) {
        bad.push(`${f} contains ${JSON.stringify(pat)}`);
        break;
      }
    }
  }
  assert.deepEqual(bad, [], `Mojibake detected:\n${bad.join('\n')}`);
});
