const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('ytm-mv.js loads cleanly as CommonJS module', () => {
  const ytmMv = require('../ytm-mv.js');
  assert.ok(ytmMv && typeof ytmMv === 'object');
});

test('mv-player.js loads cleanly in mobile browser context', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'mv-player.js'), 'utf8');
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
  assert.ok(fs.existsSync(path.join(wwwDir, 'mv-player.js')));
});

test('index.html includes #mv-player-wrapper and #btn-mv-toggle', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="mv-player-wrapper"'));
  assert.ok(html.includes('id="btn-mv-toggle"'));
});

test('styles.css includes .mv-player-wrapper and mobile .lyrics-header-actions scroll fix', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.ok(css.includes('.mv-player-wrapper'));
  assert.ok(css.includes('.lyrics-header-actions'));
});

test('server.js exposes /api/ytm/mv route', () => {
  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(srv.includes("'/api/ytm/mv'"));
});
