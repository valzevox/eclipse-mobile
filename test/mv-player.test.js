const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('ytm-mv.js loads cleanly as CommonJS module', () => {
  const ytmMv = require('../src/server/ytm-mv.js');
  assert.ok(ytmMv && typeof ytmMv === 'object');
});

test('mv-player.js loads cleanly in mobile browser context', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'mv', 'mv-player.js'), 'utf8');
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
    document: { addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(code, context, { filename: 'mv-player.js' });
  assert.ok(typeof context === 'object');
});

test('www/ bundle includes mv-player.js', () => {
  const wwwDir = path.join(__dirname, '..', 'www');
  assert.ok(fs.existsSync(path.join(wwwDir, 'mv', 'mv-player.js')));
});

test('index.html excludes #mv-player-wrapper and #btn-mv-toggle', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  assert.ok(!html.includes('id="mv-player-wrapper"'));
  assert.ok(!html.includes('id="btn-mv-toggle"'));
});

test('styles.css includes .mv-player-wrapper and mobile .lyrics-header-actions scroll fix', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'styles.css'), 'utf8');
  assert.ok(css.includes('.mv-player-wrapper'));
  assert.ok(css.includes('.lyrics-header-actions'));
});

test('server.js exposes /api/ytm/mv route', () => {
  const srv = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');
  assert.ok(srv.includes("'/api/ytm/mv'"));
});

test('4.1b: MV_ENABLED_ON_MOBILE is false in app.js', () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const root = join(__dirname, '..');
  const appJs = require('./helpers/app-source').readAppSource();
  assert.match(appJs, /const\s+MV_ENABLED_ON_MOBILE\s*=\s*false\s*;/);
  assert.match(appJs, /if\s*\(\s*!MV_ENABLED_ON_MOBILE\s*\)\s*return\s*;/);
});
