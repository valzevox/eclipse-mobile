#!/usr/bin/env node
'use strict';
// Checks every lyrics source the app has, with the app's own code: it starts this project's server.js (the same
// lookup the phone runs) on a free local port, with a throwaway data folder, and asks /api/lyrics for each song
// and each source. It prints, per source, whether lyrics came back, synced or plain, how many lines, the first
// line, and how long it took. Run it on a computer with internet access (it is not part of npm test):
//   node scripts/probe-lyrics-sources.js                          (a built-in set of songs)
//   node scripts/probe-lyrics-sources.js "Sóng Gió" "K-ICM" 254     (one song: title, artist, length in seconds)
//   node scripts/probe-lyrics-sources.js --sources=kugou,netease    (only some sources)
// Nothing of the installed apps is touched: the data folder is a new temporary one, removed at the end.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.replace(/^--/, '').split('=')));
const pos = args.filter((a) => !a.startsWith('--'));

const ALL_SOURCES = ['lrclib', 'synclrc', 'netease', 'kugou', 'zingmp3', 'nhaccuatui', 'genius'];
const sources = opt.sources ? opt.sources.split(',').map((s) => s.trim()).filter(Boolean) : ALL_SOURCES;
const SONGS = pos.length
  ? [{ title: pos[0], artist: pos[1] || '', duration: Number(pos[2]) || 0 }]
  : [
    { title: 'Sóng Gió', artist: 'K-ICM, Jack', duration: 254 },
    { title: 'Dynamite', artist: 'BTS', duration: 199 },
    { title: 'Love wins all', artist: 'IU', duration: 271 },
    { title: '밤편지', artist: '아이유', duration: 253 },
    { title: 'アイドル', artist: 'YOASOBI', duration: 213 },
    { title: 'Hello', artist: 'Adele', duration: 295 },
  ];

// a throwaway data folder, set before server.js reads it, so the installed apps' caches stay untouched
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-lyrics-probe-'));
process.env.ECLIPSE_DATA_DIR = dataDir;
// the server updates its yt-dlp copy when it starts: not wanted for a lyrics check
const toolsPath = require.resolve(path.join(ROOT, 'src', 'server', 'tools.js'));
require.cache[toolsPath] = { id: toolsPath, filename: toolsPath, loaded: true, exports: { updateYtDlpIfManaged: async () => {} } };

const quiet = !opt.verbose;
const realLog = console.log;
if (quiet) { console.log = () => {}; console.warn = () => {}; console.info = () => {}; }
const out = (...a) => realLog(...a);

function ask(port, token, q) {
  return new Promise((resolve) => {
    const started = Date.now();
    const qs = new URLSearchParams(q).toString();
    const req = http.get({ host: '127.0.0.1', port, path: `/api/lyrics?${qs}`, headers: { 'x-eclipse-token': token }, timeout: 40000 }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, json: j, raw: b, ms: Date.now() - started });
      });
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 40s')));
    req.on('error', (e) => resolve({ error: e.message, ms: Date.now() - started }));
  });
}

function describe(r) {
  if (r.error) return { ok: false, text: `ERROR ${r.error}` };
  const j = r.json;
  if (!j) return { ok: false, text: `HTTP ${r.status}, not JSON: ${String(r.raw).slice(0, 80)}` };
  const lyr = String(j.lyrics || '');
  if (!j.success || !lyr.trim()) return { ok: false, text: `no lyrics${j.error ? ' (' + j.error + ')' : ''}` };
  const lines = lyr.split(/\r?\n/).filter((l) => l.trim());
  const timed = lines.filter((l) => /^\s*\[\d{1,2}:\d{2}/.test(l));
  const words = /<\d{1,2}:\d{2}(?:\.\d+)?>/.test(lyr);
  const first = (timed.find((l) => l.replace(/\[[^\]]*\]/g, '').trim()) || lines[0] || '').replace(/<[^>]*>/g, '').trim();
  const kind = timed.length ? (words ? 'synced+words' : 'synced') : 'plain';
  const from = j.source ? ` from ${j.source}` : '';
  const fit = j.fit ? ` fit=${j.fit}` : '';
  return { ok: true, synced: !!timed.length, text: `${kind}, ${lines.length} lines${from}${fit} | ${first.slice(0, 60)}` };
}

(async () => {
  let server;
  try {
    server = require(path.join(ROOT, 'src', 'server', 'server.js'));
  } catch (e) {
    out(`Could not load server.js: ${e.message}`);
    process.exitCode = 1;
    return;
  }
  const port = await server.startServer(0);
  const token = server.getServerToken();
  out(`Lyrics sources probe  (${new Date().toISOString()})  server on port ${port}, data in ${dataDir}`);
  out(`Sources: ${sources.join(', ')}`);

  const summary = {};
  for (const s of sources) summary[s] = { synced: 0, plain: 0, none: 0 };

  for (const song of SONGS) {
    out(`\n=== "${song.title}" / "${song.artist}"  ${song.duration ? song.duration + 's' : ''} ===`);
    for (const source of sources) {
      const r = await ask(port, token, { title: song.title, artist: song.artist, duration: String(song.duration || 0), source });
      const d = describe(r);
      out(`  ${source.padEnd(11)} ${(r.ms / 1000).toFixed(1).padStart(5)}s  ${d.ok ? 'OK  ' : '--  '}${d.text}`);
      summary[source][d.ok ? (d.synced ? 'synced' : 'plain') : 'none'] += 1;
    }
  }

  out('\n=== summary: songs with lyrics per source ===');
  out('  source       synced  plain  none');
  for (const s of sources) {
    const x = summary[s];
    out(`  ${s.padEnd(11)}  ${String(x.synced).padStart(6)}  ${String(x.plain).padStart(5)}  ${String(x.none).padStart(4)}`);
  }
  out('\nNote: "lrclib" is the app\'s default lookup, which asks every source at once and keeps the best answer;');
  out('the "from" part names the source that answered. The other rows ask that one source only.');

  try { server.stopServer && (await server.stopServer()); } catch (e) {}
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})();
