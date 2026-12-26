#!/usr/bin/env node
'use strict';
// Follows the Zing MP3 lyrics lookup of server.js step by step and prints what each step gets back,
// so it shows which step fails. Run it on a computer with internet access (it is not part of npm test):
//   node scripts/probe-zing.js "Sóng Gió" "K-ICM"
// It signs with the mobile crypto shim (what the phone uses) and checks that against Node's own crypto.

const https = require('node:https');
const nodeCrypto = require('node:crypto');
const path = require('node:path');
const shim = require(path.join(__dirname, '..', 'mobile', 'shims', 'crypto.js'));

const title = process.argv[2] || 'Sóng Gió';
const artist = process.argv[3] || 'K-ICM';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const VERSION = '1.6.34';
const SECRET_KEY = '2aa2d1c561e809b267f3638c4a307aab';
const API_KEY = '88265e23d4284f25963e6eedac8fbfa3';

function get(url, headers = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const req = https.get(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'identity', ...headers }, timeout: 8000 }, (res) => {
      const parts = [];
      res.on('data', (c) => { parts.push(c); });
      res.on('end', () => {
        // Zing compresses even when asked not to; the phone's fetch unpacks it by itself
        let buf = Buffer.concat(parts);
        try { if (buf[0] === 0x1f && buf[1] === 0x8b) buf = require('node:zlib').gunzipSync(buf); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, body: buf.toString('utf8'), ms: Date.now() - started });
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout after 8s')); });
    req.on('error', (e) => resolve({ error: e.message, ms: Date.now() - started }));
  });
}

const short = (s, n = 300) => (String(s || '').length > n ? String(s).slice(0, n) + ' …' : String(s || ''));
const step = (n, name) => console.log(`\n=== ${n}. ${name} ===`);
const json = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };

(async () => {
  console.log(`Zing MP3 probe for "${title}" / "${artist}"  (${new Date().toISOString()})`);

  step(1, 'crypto shim signs like Node');
  const sample = '/api/v2/lyric/get/lyric' + nodeCrypto.createHash('sha256').update('ctime=1id=xversion=1').digest('hex');
  const okSign = shim.createHmac('sha512', SECRET_KEY).update(Buffer.from(sample, 'utf8')).digest('hex')
    === nodeCrypto.createHmac('sha512', SECRET_KEY).update(sample).digest('hex');
  console.log(okSign ? 'OK: same signature' : 'FAIL: the shim signature differs from Node');

  const queries = [`${title} ${artist}`.trim(), title];
  let song = null;

  step('2a', 'cookies (zingmp3.vn)');
  const home0 = await get('https://zingmp3.vn');
  console.log(home0.error ? 'ERROR ' + home0.error : `HTTP ${home0.status} in ${home0.ms}ms`);
  const raw0 = (home0.headers && home0.headers['set-cookie']) || [];
  const cookie0 = (Array.isArray(raw0) ? raw0 : String(raw0).split(/,(?=\s*[^;,=\s]+=)/)).map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');

  step('2b', 'search (zingmp3.vn/api/v2/search/multi) — what the app now uses');
  for (const q of queries) {
    const ctime = String(Math.floor(Date.now() / 1000));
    const p = '/api/v2/search/multi';
    const sig = shim.createHmac('sha512', SECRET_KEY).update(Buffer.from(p + shim.createHash('sha256').update(`ctime=${ctime}version=${VERSION}`).digest('hex'), 'utf8')).digest('hex');
    const r = await get(`https://zingmp3.vn${p}?q=${encodeURIComponent(q)}&ctime=${ctime}&version=${VERSION}&apiKey=${API_KEY}&sig=${sig}`, { Cookie: cookie0, Referer: 'https://zingmp3.vn/' });
    console.log(`query "${q}": ${r.error ? 'ERROR ' + r.error : 'HTTP ' + r.status} in ${r.ms}ms`);
    const data = r.error ? null : json(r.body);
    if (!data) { if (!r.error) console.log('  not JSON:', short(r.body)); continue; }
    console.log(`  err=${data.err} msg=${data.msg || ''}`);
    const songs = (data.data && data.data.songs) || [];
    console.log(`  ${songs.length} songs:`);
    for (const s of songs.slice(0, 5)) console.log(`   - id=${s.encodeId}  "${s.title}"  by "${s.artistsNames}"  ${s.duration || '?'}s`);
    if (!song && songs.length) song = { id: songs[0].encodeId, name: songs[0].title, artist: songs[0].artistsNames };
  }

  step('2c', 'old search (ac.mp3.zing.vn/complete) — only for comparison');
  for (const q of queries) {
    const url = `https://ac.mp3.zing.vn/complete?type=artist,song,key,hub&num=5&query=${encodeURIComponent(q)}`;
    const r = await get(url);
    console.log(`query "${q}": ${r.error ? 'ERROR ' + r.error : 'HTTP ' + r.status} in ${r.ms}ms`);
    if (r.error) continue;
    const data = json(r.body);
    if (!data) { console.log('  not JSON:', short(r.body)); continue; }
    const songs = (data.data && data.data[0] && data.data[0].song) || [];
    console.log(`  ${songs.length} songs:`);
    for (const s of songs) console.log(`   - id=${s.id}  "${s.name}"  by "${s.artist}"  ${s.duration || '?'}s`);
    if (!songs.length) console.log('  raw:', short(r.body));
    if (!song && songs.length) song = songs[0];
  }
  if (!song) { console.log('\nSTOP: the search found no song, so the lookup ends here.'); return; }

  step(3, 'cookies (zingmp3.vn)');
  const home = await get('https://zingmp3.vn');
  console.log(home.error ? 'ERROR ' + home.error : `HTTP ${home.status} in ${home.ms}ms`);
  const raw = (home.headers && home.headers['set-cookie']) || [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/,(?=\s*[^;,=\s]+=)/);
  const cookie = list.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
  console.log(cookie ? `cookie: ${short(cookie, 200)}` : 'no cookie came back');

  step(4, `lyrics (song ${song.id})`);
  const ctime = String(Math.floor(Date.now() / 1000));
  const p = '/api/v2/lyric/get/lyric';
  const input = p + shim.createHash('sha256').update(`ctime=${ctime}id=${song.id}version=${VERSION}`).digest('hex');
  const sig = shim.createHmac('sha512', SECRET_KEY).update(Buffer.from(input, 'utf8')).digest('hex');
  const lr = await get(`https://zingmp3.vn${p}?id=${song.id}&ctime=${ctime}&version=${VERSION}&apiKey=${API_KEY}&sig=${sig}`,
    { Cookie: cookie, Referer: 'https://zingmp3.vn/' });
  console.log(lr.error ? 'ERROR ' + lr.error : `HTTP ${lr.status} in ${lr.ms}ms`);
  const lj = json(lr.body);
  if (!lj) { console.log('not JSON:', short(lr.body)); return; }
  console.log(`err=${lj.err}  msg=${lj.msg || ''}`);
  const d = lj.data || {};
  console.log(`sentences (word timings): ${Array.isArray(d.sentences) ? d.sentences.length : 0}`);
  console.log(`file (LRC link): ${d.file || '—'}`);
  if (d.file) {
    step(5, 'LRC file');
    const f = await get(d.file);
    console.log(f.error ? 'ERROR ' + f.error : `HTTP ${f.status} in ${f.ms}ms`);
    console.log(short(f.body, 400));
  }
  console.log('\nDONE: the step that prints ERROR, a non-200 status, err≠0 or an empty result is where it breaks.');
})();
