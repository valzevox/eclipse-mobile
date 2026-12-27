// Eclipse's own words are written in English in the code and go through ui/i18n.js; the Vietnamese ones live in its
// FIXED table. Words written in Vietnamese straight into the code showed up in every language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I = require('../src/renderer/ui/i18n.js');

const root = path.join(__dirname, '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const VI = /[ăơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

test('no Vietnamese in the code outside the translation table', () => {
  const bad = [];
  for (const f of [...walk(path.join(root, 'src', 'renderer')), ...walk(path.join(root, 'mobile')), ...walk(path.join(root, 'android', 'app', 'src', 'main', 'java'))]) {
    if (!/\.(js|html|java)$/.test(f) || /i18n(-words)?\.js$/.test(f)) continue;
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (VI.test(l.replace(/\/\/.*$/, '').replace(/^\s*(\*|<!--).*$/, ''))) bad.push(`${path.relative(root, f)}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('messages and labels are not put on the page as plain strings', () => {
  const bad = [];
  for (const f of [...walk(path.join(root, 'src', 'renderer')), ...walk(path.join(root, 'mobile'))]) {
    if (!/\.js$/.test(f)) continue;
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      const m = /(?:[tT]oast\(|\.textContent = )(['"`])([A-Z][a-z]+ [^'"`]*)\1/.exec(l);
      if (m && I.translatable(m[2])) bad.push(`${path.relative(root, f)}:${i + 1} ${m[2]}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('fixed Vietnamese words keep the slots of the English ones', () => {
  const src = fs.readFileSync(path.join(root, 'src', 'renderer', 'ui', 'i18n.js'), 'utf8');
  const table = new Function(`return ${/const FIXED = (\{[\s\S]*?\n {2}\});/.exec(src.replace(/\r\n/g, '\n'))[1]}`)().vi;
  const slots = (s) => (s.match(/\{\d\}/g) || []).sort().join('');
  for (const [en, vi] of Object.entries(table)) assert.equal(slots(vi), slots(en), en);
});
