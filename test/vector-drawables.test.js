import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const resDir = join(root, 'android', 'app', 'src', 'main', 'res');

const CMD_ARITY = {
  M: 2, m: 2,
  L: 2, l: 2,
  T: 2, t: 2,
  C: 6, c: 6,
  S: 4, s: 4,
  Q: 4, q: 4,
  H: 1, h: 1,
  V: 1, v: 1,
  A: 7, a: 7,
  Z: 0, z: 0,
};

function validatePathData(d) {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (!(cmd in CMD_ARITY)) {
      return `Unexpected token '${cmd}'`;
    }
    const arity = CMD_ARITY[cmd];
    let count = 0;
    while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i])) {
      i++;
      count++;
    }
    if (arity === 0) {
      if (count !== 0) return `Command '${cmd}' expected 0 args, got ${count}`;
    } else if (count === 0 || count % arity !== 0) {
      return `Command '${cmd}' expected multiple of ${arity} args, got ${count}`;
    }
  }
  return null;
}

test('all Android <vector> drawable pathData commands have valid parameter counts', () => {
  const dirs = readdirSync(resDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith('drawable'))
    .map((d) => join(resDir, d.name));

  let checked = 0;
  for (const dir of dirs) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.xml') || file === 'ic_launcher_foreground.xml') continue;
      const full = join(dir, file);
      const xml = readFileSync(full, 'utf8');
      if (!xml.includes('<vector')) continue;
      checked++;
      for (const m of xml.matchAll(/android:pathData\s*=\s*"([^"]+)"/g)) {
        const err = validatePathData(m[1]);
        assert.equal(err, null, `${relative(root, full).replace(/\\/g, '/')}: ${err}`);
      }
    }
  }
  assert.ok(checked > 0, 'Expected at least one <vector> drawable XML');
});
