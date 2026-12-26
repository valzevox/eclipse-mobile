// When the WebView renderer dies (low memory or a crash) Android kills the whole app unless someone answers
// onRenderProcessGone with true. MainActivity drops the dead WebView and builds the screen again.
// Checked on MuMu 2026-12-18: renderer killed, app pid unchanged, page back with the current song.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel', 'MainActivity.java'), 'utf8');

test('MainActivity answers onRenderProcessGone and rebuilds the screen', () => {
  assert.match(src, /bridge\.addWebViewListener\(new WebViewListener\(\)/);
  const body = src.slice(src.indexOf('onRenderProcessGone'));
  assert.match(body, /removeView\(view\)/);
  assert.match(body, /view\.destroy\(\)/);
  assert.match(body, /recreate\(\)/);
  assert.match(body, /return true;/);
});
