'use strict';
// The phone turned sideways (checked on MuMu, 800x426): two rows of bars instead of four, the queue in the right column.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '');
const css = read('mobile/mobile.css');

test('sideways the player and the tabs share one row, search sits in the top bar', () => {
  const block = css.slice(css.indexOf('@media (orientation: landscape) and (max-height: 600px)'));
  assert.match(block, /--chrome-bottom: calc\(max\(var\(--tabbar-h\), var\(--mini-h\)\)/);
  assert.match(block, /body:not\(\.np-open\) \.playbar \{[^}]*right: calc\(50vw \+ 4px\)/);
  assert.match(block, /\.sidebar \{\s*left: calc\(50vw \+ 4px\)/);
  // whatever starts under the top bar starts at the same height
  assert.match(block, /\.app-layout \{ inset: calc\(var\(--safe-top\) \+ 56px\)/);
  assert.match(block, /#search-suggest \{ inset: calc\(var\(--safe-top\) \+ 56px\)/);
});

test('sideways the queue has the right column, like the lyrics', () => {
  assert.match(css, /#right-panel #drawer-queue \{\s*position: fixed !important;[^}]*left: calc\(50vw \+ 8px\)/);
  assert.match(read('src/renderer/styles.css'), /#drawer-queue \{ overflow-x: hidden;/);
});

test('the seek bar is drawn again when its canvas changes size while the music is paused', () => {
  const src = read('src/renderer/modules/visualizer.js');
  const resize = src.slice(src.indexOf('function resizeCanvases'), src.indexOf('function startVisualizers'));
  assert.match(resize, /isRightPanelOpen && !animationFrameId\) startVisualizers\(\)/);
  assert.match(src, /1000 \/ fpsCap - 1\) \{ hasDrawnPausedFrame = false; return; \}/);
});
