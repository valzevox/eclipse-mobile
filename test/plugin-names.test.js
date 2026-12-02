import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

function walk(dir, ext) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'build' || entry.name === 'Pods' || entry.name === 'node_modules') continue;
      out.push(...walk(full, ext));
    } else if (entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

test('all Capacitor plugin names in mobile/**/*.js match @CapacitorPlugin / jsName in native plugins', () => {
  const nativeNames = new Set();
  for (const file of walk(join(root, 'android'), '.java')) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/@CapacitorPlugin\s*\(\s*name\s*=\s*"([^"]+)"/g)) {
      nativeNames.add(m[1]);
    }
  }
  for (const file of walk(join(root, 'ios'), '.swift')) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/jsName\s*(?::\s*String\s*)?=\s*"([^"]+)"/g)) {
      nativeNames.add(m[1]);
    }
  }

  const jsFiles = walk(join(root, 'mobile'), '.js');
  const registered = [];
  for (const full of jsFiles) {
    const rel = relative(root, full).replace(/\\/g, '/');
    const src = readFileSync(full, 'utf8');
    for (const m of src.matchAll(/registerPlugin\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      registered.push({ file: rel, name: m[1] });
    }
    for (const m of src.matchAll(/(?:Capacitor\.)?Plugins\.([A-Za-z0-9_]+)/g)) {
      registered.push({ file: rel, name: m[1] });
    }
  }

  const officialCapacitor = new Set(['Haptics', 'App', 'Filesystem', 'Share', 'StatusBar', 'SplashScreen', 'Browser', 'Clipboard', 'Device', 'Keyboard', 'Network', 'Preferences', 'Toast']);
  assert.ok(registered.length > 0, 'Expected at least one Capacitor plugin reference in mobile/**/*.js');
  for (const item of registered) {
    if (officialCapacitor.has(item.name)) continue;
    assert.ok(
      nativeNames.has(item.name),
      `${item.file} references '${item.name}', which is missing from @CapacitorPlugin / jsName (${[...nativeNames].join(', ')})`
    );
  }
});
