#!/usr/bin/env node
'use strict';
// Follows the lyrics translation and romanization of server.js (callTranslate / callRomanize) and prints what the
// service answers for each line, and whether the answer still has one entry per line (the app drops it when not).
// Run it on a computer with internet access (it is not part of npm test):
//   node scripts/probe-translate.js            (built-in Korean, Japanese, Chinese, Vietnamese lines)
//   node scripts/probe-translate.js vi         (translate into another language; default vi)

const https = require('node:https');
const zlib = require('node:zlib');

const to = process.argv[2] || 'vi';
const SAMPLES = {
  Korean: ['보고 싶다 이렇게 말하니까 더 보고 싶다', '', '너의 사진을 보고 있어도 보고 싶다'],
  Japanese: ['夢ならばどれほどよかったでしょう', '未だにあなたのことを夢にみる', 'ガンダム が 好き'],
  Chinese: ['月亮代表我的心', '你问我爱你有多深'],
  Vietnamese: ['Hồng trần trên đôi cánh tay', 'Họa đời em trong phút giây'],
};
const CJK_RE = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/;

function get(url) {
  return new Promise((resolve) => {
    const started = Date.now();
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'identity' }, timeout: 8000 }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => {
        let buf = Buffer.concat(parts);
        try { if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf); } catch (e) {}
        resolve({ status: res.statusCode, body: buf.toString('utf8'), ms: Date.now() - started });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout after 8s')));
    req.on('error', (e) => resolve({ error: e.message, ms: Date.now() - started }));
  });
}
const json = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };

async function translate(text) {
  for (const c of ['dict-chrome-ex', 'gtx']) {
    const r = await get(`https://translate.googleapis.com/translate_a/single?client=${c}&sl=auto&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`);
    console.log(`  client ${c}: ${r.error ? 'ERROR ' + r.error : 'HTTP ' + r.status} in ${r.ms}ms`);
    const d = r.error || r.status !== 200 ? null : json(r.body);
    if (d && Array.isArray(d[0])) return d[0].map((s) => s[0]).join('').split('\n');
  }
  return null;
}

async function romanize(line) {
  for (const c of ['dict-chrome-ex', 'gtx']) {
    const r = await get(`https://translate.googleapis.com/translate_a/single?client=${c}&sl=auto&tl=en&dt=rm&q=${encodeURIComponent(line)}`);
    const d = r.error || r.status !== 200 ? null : json(r.body);
    if (d && Array.isArray(d[0])) for (const part of d[0]) if (Array.isArray(part) && part[3]) return { rm: part[3], how: `client ${c}, ${r.ms}ms` };
    if (r.error || r.status !== 200) console.log(`    client ${c}: ${r.error ? 'ERROR ' + r.error : 'HTTP ' + r.status}`);
  }
  return null;
}

(async () => {
  console.log(`Lyrics translation / romanization probe, into "${to}"  (${new Date().toISOString()})`);
  let bad = 0;
  for (const [lang, lines] of Object.entries(SAMPLES)) {
    console.log(`\n=== ${lang}: translate ${lines.length} lines as one request ===`);
    const out = await translate(lines.join('\n'));
    if (!out) { console.log('  FAIL: no answer (the app shows no translation)'); bad++; continue; }
    const ok = out.length === lines.length;
    console.log(`  ${ok ? 'OK' : 'MISMATCH'}: ${out.length} lines back for ${lines.length} asked${ok ? '' : ' (the app then asks line by line)'}`);
    lines.forEach((l, i) => console.log(`   ${String(i + 1).padStart(2)}. ${l || '(empty)'}  ->  ${out[i] === undefined ? '(missing)' : out[i]}`));
    if (!ok) bad++;

    const cjk = lines.filter((l) => CJK_RE.test(l));
    if (cjk.length) {
      console.log(`=== ${lang}: romanize ${cjk.length} lines ===`);
      for (const l of cjk) {
        const r = await romanize(l);
        console.log(`   ${l}  ->  ${r ? r.rm + `   (${r.how})` : 'FAIL: no romanization (the app keeps the original line)'}`);
        if (!r) bad++;
      }
    }
  }
  console.log(`\nDONE: ${bad ? bad + ' problem(s) above' : 'everything answered, one entry per line'}.`);
})();
