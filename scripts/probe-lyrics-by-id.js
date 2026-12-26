#!/usr/bin/env node
'use strict';
// Checks N1 (lyrics kept by video id) with the app's own server.js, on a computer:
//   node scripts/probe-lyrics-by-id.js
// It starts server.js on a free local port with a throwaway data folder (the installed apps are not touched) and:
//   1. saves own lyrics for video A and checks that A gets them
//   2. checks that video B, with the same title and artist, does NOT get them
//   3. checks that own lyrics saved by name (before N1) are still read, and move to the id on the next save
//   4. checks that saving empty lyrics removes them
//   5. with internet: looks lyrics up for a music video that plays its official audio, and checks the saved file
//      is named after the audio's id (what plays), not the video's
//   6. checks that an id with odd characters is ignored (no file outside the lyrics folders)
// Each step prints PASS or FAIL; the last line says how many failed.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-lyrics-id-'));
process.env.ECLIPSE_DATA_DIR = dataDir;
const toolsPath = require.resolve(path.join(ROOT, 'src', 'server', 'tools.js'));
require.cache[toolsPath] = { id: toolsPath, filename: toolsPath, loaded: true, exports: { updateYtDlpIfManaged: async () => {} } };

const realLog = console.log;
if (!process.argv.includes('--verbose')) { console.log = () => {}; console.warn = () => {}; console.info = () => {}; }
const out = (...a) => realLog(...a);

let port, token, failed = 0;
function call(method, pathQ, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: '127.0.0.1', port, path: pathQ, method, timeout: 40000,
      headers: { 'x-eclipse-token': token, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { resolve({ raw: b }); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ error: e.message }));
    if (data) req.write(data);
    req.end();
  });
}
const q = (o) => new URLSearchParams(o).toString();
const lyrics = (o) => call('GET', `/api/lyrics?${q({ online: '0', ...o })}`);
const save = (o, text) => call('POST', `/api/save-custom-lyrics?${q(o)}`, { lyrics: text });
function check(name, ok, detail) {
  if (!ok) failed++;
  out(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '   (' + detail + ')' : ''}`);
}
const listFiles = () => {
  const all = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); f.isDirectory() ? walk(p) : all.push(path.relative(dataDir, p)); } };
  try { walk(dataDir); } catch (e) {}
  return all;
};

(async () => {
  const server = require(path.join(ROOT, 'src', 'server', 'server.js'));
  port = await server.startServer(0);
  token = server.getServerToken();
  const platform = require(path.join(ROOT, 'src', 'shared', 'platform.js'));
  out(`N1 probe  (${new Date().toISOString()})  data in ${dataDir}\n`);

  const song = { title: 'Probe Song N1', artist: 'Probe Artist' };
  const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB';

  // 1 + 2
  const s1 = await save({ ...song, id: A }, '[00:10.00]Lyrics of video A');
  check('1. save own lyrics for video A', s1 && s1.success, JSON.stringify(s1));
  check('1. the file is named by the id', fs.existsSync(path.join(platform.CUSTOM_LYRICS_DIR, `yt_${A}.lrc`)), listFiles().join(', '));
  const la = await lyrics({ ...song, id: A, pid: A });
  check('1. video A gets its own lyrics', la.isCustom === true && /video A/.test(la.lyrics || ''), JSON.stringify(la).slice(0, 120));
  const lb = await lyrics({ ...song, id: B, pid: B });
  check('2. video B (same title, other id) does not get them', !lb.isCustom && !/video A/.test(lb.lyrics || ''), JSON.stringify(lb).slice(0, 120));

  // 3. lyrics saved by name before N1
  const old = { title: 'Probe Old Song', artist: 'Probe Artist' };
  const crypto = require('node:crypto');
  const key = crypto.createHash('sha1').update(`${old.artist.toLowerCase()}\u0000${old.title.toLowerCase()}`).digest('hex').slice(0, 16);
  const byName = path.join(platform.CUSTOM_LYRICS_DIR, `${key}.lrc`);
  fs.mkdirSync(platform.CUSTOM_LYRICS_DIR, { recursive: true });
  fs.writeFileSync(byName, '[00:05.00]Saved by name before');
  const lo = await lyrics({ ...old, id: 'CCCCCCCCCCC', pid: 'CCCCCCCCCCC' });
  check('3. own lyrics saved by name are still read', lo.isCustom === true && /by name/.test(lo.lyrics || ''), JSON.stringify(lo).slice(0, 120));
  await save({ ...old, id: 'CCCCCCCCCCC' }, '[00:06.00]Saved again');
  check('3. saving again moves them to the id', fs.existsSync(path.join(platform.CUSTOM_LYRICS_DIR, 'yt_CCCCCCCCCCC.lrc')) && !fs.existsSync(byName), listFiles().join(', '));

  // 4. empty save removes
  await save({ ...song, id: A }, '');
  check('4. saving empty lyrics removes them', !fs.existsSync(path.join(platform.CUSTOM_LYRICS_DIR, `yt_${A}.lrc`)));
  const la2 = await lyrics({ ...song, id: A, pid: A });
  check('4. video A no longer gets own lyrics', !la2.isCustom, JSON.stringify(la2).slice(0, 120));

  // 6. odd ids
  await save({ ...song, id: '../../evil' }, '[00:01.00]x');
  const evil = listFiles().filter((f) => /evil/.test(f));
  check('6. an id with odd characters is ignored', evil.length === 0, evil.join(', '));

  // 5. online: fetched lyrics saved by the id of what plays
  out('\n(5 needs internet: a real lookup for "Sóng Gió", as a music video that plays its official audio)');
  const real = { title: 'Sóng Gió', artist: 'K-ICM, Jack', duration: '254', source: 'lrclib', online: '1' };
  const r5 = await call('GET', `/api/lyrics?${q({ ...real, id: 'MVvideoID01', pid: 'AUDIOid0001' })}`);
  const files = listFiles();
  if (!r5 || !r5.lyrics) {
    out(`SKIP  5. no lyrics came back (offline?): ${JSON.stringify(r5).slice(0, 120)}`);
  } else {
    check('5. lyrics found', /\[\d{2}:\d{2}/.test(r5.lyrics), `from ${r5.source}`);
    check('5. saved under the id of what plays (the audio)', files.some((f) => f.includes('yt_AUDIOid0001')), files.filter((f) => f.includes('yt_')).join(', '));
    check('5. not under the music video id', !files.some((f) => f.includes('yt_MVvideoID01')));
  }

  out(`\nDONE: ${failed ? failed + ' check(s) FAILED' : 'all checks passed'}.`);
  try { server.stopServer && (await server.stopServer()); } catch (e) {}
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(failed ? 1 : 0);
})();
