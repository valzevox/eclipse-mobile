// While a song loads the play button shows its ring; the desktop's extra ring landed on the Home tab on phones.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('phones never show the desktop loading ring, and the play button keeps its own', () => {
  const css = fs.readFileSync(path.join(root, 'mobile', 'mobile.css'), 'utf8');
  assert.match(css, /html\.is-mobile \.track-loading-overlay\s*\{\s*display:\s*none !important;\s*\}/);
  const html = fs.readFileSync(path.join(root, 'src', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /id="playbar-spinner"/);
});
