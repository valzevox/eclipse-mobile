// vivo's island reads its own fields from a notification (dev.vivo.com.cn, document 896). These keep the parts that
// were found to matter: without them the song only shows in the shade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const java = (name) => fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel', name), 'utf8').replace(/\r\n/g, '\n');
const island = java('VivoIsland.java');
const plugin = java('MediaControlsPlugin.java');
const post = plugin.slice(plugin.indexOf('private void postVivo'), plugin.indexOf('private void readVivoAnswer'));
const answer = plugin.slice(plugin.indexOf('private void readVivoAnswer'), plugin.indexOf('private void ensureIslandChannel'));

test('every field vivo requires is there', () => {
  for (const f of ['operation', 'template', 'baseInfos', 'infos', 'shortInfos', 'clickResp', 'scene', 'capsule', 'island']) {
    assert.match(island, new RegExp(`S \\+ "${f}"`), f);
  }
  for (const f of ['leftTemplate', 'leftInfo', 'rightTemplate', 'rightInfo']) assert.match(island, new RegExp(`I \\+ "${f}"`), f);
});

test('posted under the island tag, on an important channel, with a text, and without asking for promotion', () => {
  assert.match(island, /TAG = "VIVO_SUPERX_TAG"/);
  assert.match(post, /nm\.notify\(VivoIsland\.TAG, ISLAND_ID, n\)/);
  assert.match(post, /IMPORTANCE_HIGH/);
  assert.match(post, /isEmpty\(\) \? "Eclipse"/);
  assert.doesNotMatch(post, /Promoted|setSilent/);
});

test('a refusal moves on to the next way, but not once vivo has taken one', () => {
  assert.match(answer, /if \(vivoAccepted\) return;[\s\S]*vivoWay\+\+;[\s\S]*postIsland\(\);/);
  assert.match(answer, /notifyListeners\("islandRefused"/);
  assert.match(island, /SUPERX_VALUE/);
});

test('taking the island down takes the tagged notification too', () => {
  assert.match(plugin, /nm\.cancel\(VivoIsland\.TAG, ISLAND_ID\)/);
  assert.equal(plugin.split('.cancel(ISLAND_ID)').length, 2, 'only cancelIsland cancels it');
});
