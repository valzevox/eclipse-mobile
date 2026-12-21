// The official audio picked for a song must be the same release: "(softer version)", "lofi", "Radio Edit" ...
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function load(file) {
  const src = fs.readFileSync(file, 'utf8');
  const a = src.indexOf('const AUDIO_MATCH_EXCLUDE_RE');
  const b = src.indexOf('const audioMatchCache');
  return new Function(`${src.slice(a, b)}; return { AUDIO_MATCH_EXCLUDE_RE, sameAudioVersion };`)();
}

for (const app of ['eclipse-mobile', 'eclipse-pc']) {
  const file = path.join(__dirname, '..', '..', app, 'src', 'server', 'server.js');
  if (!fs.existsSync(file)) continue;
  const { AUDIO_MATCH_EXCLUDE_RE: EX, sameAudioVersion: same } = load(file);
  test(`${app}: a release variant is never swapped for another`, () => {
    assert.equal(same('Come My Way (softer version)', 'Come My Way'), false);
    assert.equal(same('Come My Way', 'Come My Way (Lofi)'), false);
    assert.equal(same('Come My Way', 'Come My Way - Lo-Fi'), false);
    assert.equal(same('Come My Way', 'Come My Way (Radio Edit)'), false);
    assert.equal(same('If You Come My Way', 'If You Come My Way (Soft version)'), false);
    assert.equal(same('Gió', 'Gió (Sped Up)'), false);
    assert.equal(same('Gió (Quiez Vinahouse Version 5)', 'Gió (Quiez Vinahouse Version 2)'), false);
    assert.equal(same('Come my way version 2', 'Come my way version 3'), false);
  });
  test(`${app}: the same recording still matches`, () => {
    assert.equal(same('SƠN TÙNG M-TP | COME MY WAY | OFFICIAL MUSIC VIDEO', 'Come My Way'), true);
    assert.equal(same('Come My Way (feat. Tyga) [Official Audio]', 'Come My Way'), true);
    assert.equal(same('Dale Michael – Come My Way (Official Audio)', 'Come My Way'), true);
    assert.equal(same('Tìm Em (feat. Bảo Anh)', 'Tìm Em'), true);
    assert.equal(same('Song (Remastered 2011)', 'Song'), true);
  });
  test(`${app}: variant titles are not looked up at all`, () => {
    for (const t of ['Come My Way (softer version)', 'Song - Lo-Fi', 'Song lo fi', 'Song (Piano Version)', 'Gió (Quiez Vinahouse Version 5)']) assert.ok(EX.test(t), t);
    assert.ok(!EX.test('Come My Way'));
  });
}
