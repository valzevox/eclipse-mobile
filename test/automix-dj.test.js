const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const AUTOMIX_FILES = [
  'automix/telemetry.js',
  'automix/suppression-controller.js',
  'automix/track-analyzer.js',
  'automix/source-resolver.js',
  'automix/analysis-coordinator.js',
  'automix/preload-manager.js',
  'automix/playback-handover.js',
  'automix/transition-planner.js',
  'automix/settings-controller.js',
  'automix/audio-graph.js',
  'automix/automix-dj.js',
];

test('automix-dj.js and all 10 automix submodules load cleanly in mobile browser context', () => {
  const context = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    Map,
    Set,
    Promise,
    localStorage: { getItem: () => null, setItem: () => {} },
    document: { addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] },
  };
  context.window = context;
  vm.createContext(context);

  for (const relPath of AUTOMIX_FILES) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', relPath), 'utf8');
    vm.runInContext(code, context, { filename: relPath });
  }
  assert.ok(typeof context === 'object');
});

test('www/ bundle includes automix-dj.js and all automix submodules', () => {
  const wwwDir = path.join(__dirname, '..', 'www');
  for (const relPath of AUTOMIX_FILES) {
    assert.ok(fs.existsSync(path.join(wwwDir, relPath)), `Missing ${relPath} in www/`);
  }
});
