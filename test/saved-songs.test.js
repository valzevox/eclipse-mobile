'use strict';
// Songs an earlier install saved in Music/Eclipse, and what the updater says when a new version cannot go over the old.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rowState } = require('../src/renderer/features/saved-songs.js');
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');

test('the row shows only where Android hides such songs', () => {
  assert.equal(rowState(null).show, false);
  assert.equal(rowState({ needed: false, allowed: false }).show, false);
  assert.deepEqual(rowState({ needed: true, allowed: false }), { show: true, button: 'Find', done: false });
  assert.equal(rowState({ needed: true, allowed: true }).done, true);
});

test('only music may be read, and writing stays with Android 10 and older', () => {
  const m = read('android', 'app', 'src', 'main', 'AndroidManifest.xml');
  assert.match(m, /READ_MEDIA_AUDIO" \/>/);
  assert.match(m, /READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/);
  assert.match(m, /WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29"/);
  assert.doesNotMatch(m, /READ_MEDIA_(IMAGES|VIDEO)|MANAGE_EXTERNAL_STORAGE/);
});

test('reading music is asked for from the row or after a restore, not at the first start', () => {
  assert.doesNotMatch(read('src', 'renderer', 'features', 'first-run-permissions.js'), /savedSongs/);
  assert.doesNotMatch(read('src', 'renderer', 'features', 'saved-songs.js'), /showToast/); // EclipseCore has toast
  assert.match(read('src', 'renderer', 'features', 'backup.js'), /EclipseSavedSongs\.restored\(\)/);
  const html = read('src', 'renderer', 'index.html');
  assert.ok(html.indexOf('features/saved-songs.js') < html.indexOf('features/backup.js'));
});

test('a version signed with another key leads to the move, not to Try again', () => {
  const s = read('src', 'renderer', 'ui', 'update-notifier.js');
  const re = new RegExp(/needsReinstall = \(err\) => \/(.+?)\/i/.exec(s)[1], 'i');
  assert.ok(re.test('signature mismatch: APK signing certificate does not match installed app'));
  assert.ok(re.test('packageName mismatch: com.example'));
  assert.ok(!re.test('HTTP 404'));
  assert.match(s, /needsReinstall\(st\.error\)\) nativeWanted = null/);
  assert.match(s, /if \(needsReinstall\(st\.error\)\) \{\s*startMove\(\);/);
  assert.match(s, /if \(moveStep\(goBtn\.dataset\.step\)\) return;/);
});

test('links in the update window can be tapped and cannot carry markup', () => {
  const s = read('src', 'renderer', 'ui', 'update-notifier.js');
  const src = /function renderMarkdown\(md\) \{[\s\S]*?\n {2}\}\n/.exec(s)[0];
  const render = new Function(src + 'return renderMarkdown')();
  assert.match(render('See https://example.com/a?b=1&c=2'), /<a href="#" data-url="https:\/\/example\.com\/a\?b=1&amp;c=2"/);
  assert.match(render('[Guide](https://example.com/x)'), />Guide<\/a>/);
  assert.doesNotMatch(render('[x](javascript:alert(1))'), /<a /);
  assert.doesNotMatch(render('https://a.b/"onclick="x'), /data-url="[^"]*"onclick/);
});
