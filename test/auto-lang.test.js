// The language Eclipse opens in until one is picked (ui/auto-lang.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../src/renderer/ui/auto-lang.js');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const list = read('src', 'renderer', 'modules', 'app-state.js');
const codes = [...list.slice(list.indexOf('const TRANSLATION_LANGUAGES')).matchAll(/\{ code: '([\w-]+)'/g)].map((m) => m[1]);
const pick = (env) => { const d = A.decideLang(env, codes); return `${d.lang} ${d.from}`; };

test('a phone in English: the SIM card says where its owner is from', () => {
  assert.equal(pick({ phone: 'en-US', sim: 'vn' }), 'vi sim');
  assert.equal(pick({ phone: 'en-US', sim: 'jp' }), 'ja sim');
  assert.equal(pick({ phone: 'en-GB', sim: 'cn' }), 'zh-CN sim');
  assert.equal(pick({ phone: 'en-US', sim: 'tw' }), 'zh-TW sim');
  assert.equal(pick({ phone: 'en-US', sim: 'VN' }), 'vi sim');
});

test('abroad the SIM goes before the network, the network before the clock', () => {
  assert.equal(pick({ phone: 'en-US', sim: 'vn', network: 'jp', zone: 'Asia/Tokyo' }), 'vi sim');
  assert.equal(pick({ phone: 'en-US', network: 'kr', zone: 'Asia/Tokyo' }), 'ko network');
  assert.equal(pick({ phone: 'en-US', zone: 'Asia/Saigon' }), 'vi clock');
});

test('a phone set to another language keeps it, whatever the SIM', () => {
  assert.equal(pick({ phone: 'vi-VN', sim: 'jp' }), 'vi phone');
  assert.equal(pick({ phone: 'zh-Hant-TW', sim: 'us' }), 'zh-TW phone');
  assert.equal(pick({ phone: 'nb-NO' }), 'no phone');
  assert.equal(pick({ phone: 'fil-PH' }), 'tl phone');
});

test('countries where English is an everyday language stay in English, unknown ones too', () => {
  for (const sim of ['us', 'gb', 'in', 'sg', 'ph', 'ng']) assert.equal(pick({ phone: 'en-US', sim }), 'en sim', sim);
  assert.equal(pick({ phone: 'en-US' }), 'en phone');
  assert.equal(pick({ phone: 'en-US', sim: 'zz', zone: 'Mars/Base' }), 'en phone');
  assert.equal(pick({}), 'en ');
  assert.equal(A.decideLang().lang, 'en');
});

test('every language a country maps to is in the list of Settings', () => {
  for (const [c, l] of Object.entries(A.COUNTRY)) assert.ok(codes.includes(l), `${c} -> ${l}`);
  for (const [z, c] of Object.entries(A.ZONE)) assert.ok(A.COUNTRY[c], z);
});

test('a language picked by hand stays: also one saved before there was a mode', () => {
  assert.equal(A.modeOf(null, 'en'), 'manual');
  assert.equal(A.modeOf(null, null), 'auto');
  assert.equal(A.modeOf('auto', 'vi'), 'auto');
  assert.equal(A.modeOf('manual', null), 'manual');
});

test('decided again for a new SIM or phone language, not for travelling', () => {
  const home = { phone: 'en-US', sim: 'vn', network: 'vn', zone: 'Asia/Saigon' };
  assert.equal(A.signature(home), A.signature({ ...home, network: 'jp', zone: 'Asia/Tokyo' }));
  assert.notEqual(A.signature(home), A.signature({ ...home, sim: 'jp' }));
  assert.notEqual(A.signature(home), A.signature({ ...home, phone: 'fr-FR' }));
});

test('wired: loaded before i18n.js, a pick in Settings is manual, the lyrics language follows', () => {
  const html = read('src', 'renderer', 'index.html');
  assert.ok(html.indexOf('ui/auto-lang.js') > 0 && html.indexOf('ui/auto-lang.js') < html.indexOf('ui/i18n.js'));
  const s = read('src', 'renderer', 'modules', 'core', 'settings-core.js');
  assert.match(s, /setItem\('eclipse_lang_mode', 'manual'\)/);
  assert.match(s, /function followUiLangForLyrics\(\) \{\n {2}if \(localStorage\.getItem\('eclipse_tr_lang'\)/);
  const java = read('android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel', 'PhoneInfo.java');
  assert.match(java, /getSimCountryIso\(\)/);
  assert.doesNotMatch(java, /getLine1Number|getSubscriberId|getDeviceId|getImei/);
});
