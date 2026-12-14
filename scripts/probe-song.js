#!/usr/bin/env node
'use strict';
// Follows ONE song through every lyrics source, step by step, with the app's own server.js code, and prints what
// happens inside: how the YouTube title is read (song / artist), which pairs are asked, every network request and
// its status, every name check (asked vs. found, passed or refused) and what each source finally gives.
// Run it on a computer with internet access (not part of npm test). Arguments: the video title as YouTube shows
// it, the channel, the length in seconds:
//   node scripts/probe-song.js "GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023" "WDM Entertainment" 305
//   node scripts/probe-song.js "..." "..." 305 --sources=zingmp3,kugou     (only some sources)
// A throwaway data folder is used and removed: the installed apps are not touched.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.replace(/^--/, '').split('=')));
const pos = args.filter((a) => !a.startsWith('--'));
const TITLE = pos[0] || 'GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023';
const CHANNEL = pos[1] || 'WDM Entertainment';
const DURATION = pos[2] === undefined ? 305 : (Number(pos[2]) || 0); // 0 = length unknown
const SOURCES = (opt.sources || 'lrclib,synclrc,netease,kugou,zingmp3,nhaccuatui,genius').split(',');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-song-probe-'));
process.env.ECLIPSE_DATA_DIR = dataDir;
const toolsPath = require.resolve(path.join(ROOT, 'src', 'server', 'tools.js'));
require.cache[toolsPath] = { id: toolsPath, filename: toolsPath, loaded: true, exports: { updateYtDlpIfManaged: async () => {} } };

const out = console.log.bind(console);
const quiet = () => { console.log = () => {}; console.warn = () => {}; console.info = () => {}; console.error = () => {}; };
const short = (s, n = 90) => { s = String(s == null ? '' : s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n) + '…' : s; };
let indent = '    ';
const log = (...a) => out(indent + a.join(' '));

// ---- trace every request (https / http / fetch) ----
for (const modName of ['https', 'http']) {
  const mod = require(modName);
  for (const fn of ['get', 'request']) {
    const orig = mod[fn];
    mod[fn] = function (...a) {
      const u = typeof a[0] === 'string' ? a[0] : a[0] instanceof URL ? a[0].href : `${modName}://${(a[0] && (a[0].hostname || a[0].host)) || '?'}${(a[0] && a[0].path) || ''}`;
      const req = orig.apply(this, a);
      if (!/127\.0\.0\.1|localhost/.test(u)) {
        req.on('response', (res) => log(`net ${res.statusCode} ${short(u.replace(/([?&](sig|apiKey|accesskey|usertoken|signature)=)[^&]+/g, '$1…'), 110)}`));
        req.on('error', (e) => log(`net ERROR ${e.message} ${short(u, 80)}`));
      }
      return req;
    };
  }
}
const origFetch = global.fetch;
global.fetch = async (u, o) => {
  const url = String(u && u.url ? u.url : u);
  try {
    const r = await origFetch(u, o);
    if (!/127\.0\.0\.1/.test(url)) log(`net ${r.status} ${short(url.replace(/([?&](sig|apiKey|accesskey|usertoken|signature)=)[^&]+/g, '$1…'), 110)}`);
    return r;
  } catch (e) { log(`net ERROR ${e.message} ${short(url, 80)}`); throw e; }
};

// ---- trace the name checks of lyrics-match (pickBest) ----
const lmPath = require.resolve(path.join(ROOT, 'src', 'shared', 'lyrics-match.js'));
const lm = require(lmPath);
const origPick = lm.pickBest;
lm.pickBest = (list, want, dur) => {
  const r = origPick(list, want, dur);
  log(`pickBest: ${(list || []).length} candidates -> ${r ? `"${r.trackName || r.name}" by "${r.artistName}" ${r.duration || '?'}s` : 'none accepted'}`);
  for (const c of (list || []).slice(0, 5)) log(`   cand "${short(c.trackName || c.name, 40)}" by "${short(c.artistName, 30)}" ${c.duration || '?'}s ${c.syncedLyrics ? 'synced' : c.plainLyrics ? 'plain' : 'empty'}`);
  return r;
};

// ---- load server.js with its internals reachable, and trace isStrictLyricMatch ----
const serverPath = path.join(ROOT, 'src', 'server', 'server.js');
let src = fs.readFileSync(serverPath, 'utf8');
src += `
;module.exports.__probe = {
  sanitizeForLyrics, lyricsQueryPairs, lyricsFitTrack, handleLyrics,
  fetchLyricsDirect, fetchSyncLrc, fetchNeteaseLyrics, fetchKugouLyrics,
  fetchZingMp3Lyrics, fetchNhaccuatuiLyrics, fetchGeniusLyrics,
  traceStrict(fn) { const o = isStrictLyricMatch; isStrictLyricMatch = function (...a) { const r = o.apply(this, a); fn(a, r); return r; }; },
};`;
const m = new Module(serverPath, module);
m.filename = serverPath;
m.paths = Module._nodeModulePaths(ROOT);
quiet();
m._compile(src, serverPath);
const P = m.exports.__probe;
P.traceStrict((a, r) => log(`nameCheck ${r ? 'PASS' : 'refuse'}: asked "${short(a[0], 40)}" / "${short(a[1], 30)}"  found "${short(a[2], 40)}" / "${short(a[3], 30)}"`));

const describe = (r) => {
  if (!r) return 'nothing';
  const txt = typeof r === 'string' ? r : (r.syncedLyrics || r.plainLyrics || '');
  if (!txt) return 'nothing';
  const timed = /\[\d{1,2}:\d{2}/.test(txt);
  const first = (txt.split('\n').find((l) => l.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim()) || '').replace(/\[[^\]]*\]|<[^>]*>/g, '').trim();
  const fit = timed ? (P.lyricsFitTrack(txt, DURATION, (r && r.duration) || 0) ? 'fits the length' : `does NOT fit ${DURATION}s (source ${r.duration || '?'}s)`) : '';
  return `${timed ? 'SYNCED' : 'PLAIN'} ${txt.split('\n').length} lines${r.duration ? `, ${r.duration}s` : ''}${fit ? ', ' + fit : ''} | ${short(first, 50)}`;
};

(async () => {
  out(`Song probe  ${new Date().toISOString()}`);
  out(`YouTube title: "${TITLE}"   channel: "${CHANNEL}"   length: ${DURATION}s\n`);

  out('=== 1. how the title is read ===');
  const parsed = lm.parseForLyrics(TITLE, CHANNEL);
  out(`  titles : ${JSON.stringify(parsed.titles)}`);
  out(`  artists: ${JSON.stringify(parsed.artists)}`);
  out(`  other order: ${JSON.stringify(parsed.alt)}`);
  out(`  plain clean-up: ${JSON.stringify(P.sanitizeForLyrics(TITLE, CHANNEL))}`);
  const pairs = P.lyricsQueryPairs(TITLE, CHANNEL);
  out(`  pairs asked (title / artist): ${pairs.map(([t, a]) => `"${t}" / "${a}"`).join('   ')}\n`);

  const callers = {
    lrclib: (t, a) => P.fetchLyricsDirect(t, a, DURATION),
    synclrc: (t, a) => P.fetchSyncLrc(t, a, DURATION),
    netease: (t, a) => P.fetchNeteaseLyrics(t, a, DURATION),
    kugou: (t, a) => P.fetchKugouLyrics(t, a, DURATION),
    zingmp3: (t, a) => P.fetchZingMp3Lyrics(t, a),
    nhaccuatui: (t, a) => P.fetchNhaccuatuiLyrics(t, a),
    genius: (t, a) => P.fetchGeniusLyrics(t, a),
  };

  out('=== 2. every source, every pair ===');
  const summary = {};
  for (const src of SOURCES) {
    out(`\n--- ${src} ---`);
    summary[src] = 'nothing';
    for (const [t, a] of pairs) {
      indent = '      ';
      out(`  pair "${t}" / "${a}"`);
      const started = Date.now();
      let r = null;
      try {
        r = await Promise.race([callers[src](t, a), new Promise((res) => setTimeout(() => res('__timeout'), 20000))]);
      } catch (e) { log(`ERROR ${e.message}`); }
      const d = r === '__timeout' ? 'TIMEOUT after 20s' : describe(r);
      out(`    => ${d}   (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      if (summary[src] === 'nothing' && r && r !== '__timeout' && d !== 'nothing') summary[src] = d;
    }
  }

  indent = '    ';
  out('\n=== 3. what the app shows (handleLyrics), per source picked in Settings ===');
  for (const src of SOURCES) {
    const res = { writeHead() {}, end(s) { this.body = s; } };
    await P.handleLyrics({}, res, TITLE, CHANNEL, true, DURATION, src);
    let j = {};
    try { j = JSON.parse(res.body); } catch (e) {}
    out(`  ${src.padEnd(11)} -> ${j.lyrics ? `${/\[\d{1,2}:\d{2}/.test(j.lyrics) ? 'SYNCED' : 'PLAIN'} from ${j.source} fit=${j.fit}` : 'NO LYRICS'}`);
  }

  out('\n=== summary: first answer per source ===');
  for (const s of SOURCES) out(`  ${s.padEnd(11)} ${summary[s]}`);
  out('\nRead it like this: "net" lines show each request and its HTTP status; "nameCheck refuse" or "pickBest none');
  out('accepted" means the source had the song but the app judged the name or artist different; "does NOT fit" means');
  out('the synced lyrics are for another length (the music video plays, not the audio).');
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})();
