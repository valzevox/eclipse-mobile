'use strict';
// S8b: NetEase and KuGou are asked over https first (the phone refuses plain http)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
const body = (name) => { const i = src.indexOf(`function ${name}(`); return src.slice(i, src.indexOf('\n}\n', i)); };

test('NetEase search and lyrics use https', () => {
  const b = body('fetchNeteaseLyrics');
  assert.doesNotMatch(b, /http:\/\/music\.163\.com/);
  assert.doesNotMatch(b, /\bhttp\.get\(/);
  assert.match(b, /https:\/\/music\.163\.com\$\{endpoint\}/);
  assert.ok(b.includes("for (const endpoint of ['/api/search/get', '/api/cloudsearch/pc', '/api/search/get/web'])"));
  assert.match(b, /https:\/\/music\.163\.com\/api\/song\/lyric/);
});

test('KuGou tries https before http, for search and download', () => {
  const b = body('fetchKugouLyrics');
  assert.match(b, /for \(const proto of \['https', 'http'\]\)/);
  assert.doesNotMatch(b, /`http:\/\/lyrics\.kugou\.com/);
});

test('KuGou prefers the original version nearest in length over a remix listed first', () => {
  const b = body('fetchKugouLyrics');
  assert.match(b, /validCandidates\.sort\(/);
  assert.match(b, /remix\|live/);
  assert.ok(b.includes('for (const cand of validCandidates.slice(0, 3))'));
  assert.ok(b.includes('if (!wantVariant && /remix|live|现场/i.test(head)) continue;'));
});
