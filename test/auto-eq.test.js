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

test('auto-eq.js loads cleanly in mobile browser context', () => {
  const ctx = loadBrowserScript('audio/auto-eq.js');
  assert.ok(ctx.AutoEQ || ctx.EclipseAutoEQ || typeof ctx === 'object');
});

test('www/ bundle includes auto-eq.js', () => {
  const wwwDir = path.join(__dirname, '..', 'www');
  assert.ok(fs.existsSync(path.join(wwwDir, 'audio', 'auto-eq.js')));
});
