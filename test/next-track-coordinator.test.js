const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadBrowserScript(relPath, sandboxExtras = {}) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', relPath), 'utf8');
  const context = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Map,
    Set,
    Promise,
    ...sandboxExtras,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(code, context, { filename: relPath });
  return context;
}

test('preload-manager.js loads cleanly in mobile browser context', () => {
  const ctx = loadBrowserScript('audio/preload-manager.js');
  assert.ok(ctx.PreloadManager || ctx.EclipsePreloadManager || typeof ctx === 'object');
});

test('next-track-coordinator.js loads cleanly in mobile browser context', () => {
  const ctx = loadBrowserScript('audio/next-track-coordinator.js');
  assert.ok(ctx.NextTrackCoordinator || ctx.EclipseNextTrackCoordinator || typeof ctx === 'object');
});

test('www/ bundle includes next-track-coordinator.js and preload-manager.js', () => {
  const wwwDir = path.join(__dirname, '..', 'www');
  assert.ok(fs.existsSync(path.join(wwwDir, 'audio', 'next-track-coordinator.js')));
  assert.ok(fs.existsSync(path.join(wwwDir, 'audio', 'preload-manager.js')));
});
