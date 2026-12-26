#!/usr/bin/env node
'use strict';
// Follows the "official audio" lookup (/api/audio-match) of server.js for one music video, with the app's own code:
// which searches go to YouTube Music, what each one lists (title, artist, length, id) and why each song is kept or
// left out (excluded word, name check, too short, longer than the video, ...), and the final answer.
// Run it on a computer with internet access (not part of npm test):
//   node scripts/probe-audio-match.js "GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023" "WDM Entertainment" 305
// A throwaway data folder is used and removed: the installed apps are not touched.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');
const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const TITLE = pos[0] || 'GIÓ - JANK | OFFICIAL MUSIC VIDEO | VALENTINE 2023';
const CHANNEL = pos[1] || 'WDM Entertainment';
const DURATION = Number(pos[2]) || 305;
const VIDEO_ID = pos[3] || 'probeMV0001';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eclipse-audio-probe-'));
process.env.ECLIPSE_DATA_DIR = dataDir;
const toolsPath = require.resolve(path.join(ROOT, 'src', 'server', 'tools.js'));
require.cache[toolsPath] = { id: toolsPath, filename: toolsPath, loaded: true, exports: { updateYtDlpIfManaged: async () => {} } };

const out = console.log.bind(console);
for (const k of ['log', 'warn', 'info', 'error']) console[k] = () => {};
const short = (s, n = 60) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

const serverPath = path.join(ROOT, 'src', 'server', 'server.js');
let src = fs.readFileSync(serverPath, 'utf8');
src += `
;module.exports.__probe = {
  handleAudioMatch,
  ex: AUDIO_MATCH_EXCLUDE_RE,
  strict: (...a) => isStrictLyricMatch(...a),
  wrapVideos(fn) { const o = ytmSearchRequest; ytmSearchRequest = async (q, params) => { const r = await o(q, params); if (params) fn(q, parseYtmSongs(r)); return r; }; },
  wrapSearch(fn) { const o = searchYtmSongs; searchYtmSongs = async (q) => { let r, err; try { r = await o(q); } catch (e) { err = e; } fn(q, r, err); if (err) throw err; return r; }; },
};`;
const m = new Module(serverPath, module);
m.filename = serverPath;
m.paths = Module._nodeModulePaths(ROOT);
m._compile(src, serverPath);
const P = m.exports.__probe;
const lm = require(path.join(ROOT, 'src', 'shared', 'lyrics-match.js'));

(async () => {
  out(`Official-audio probe  ${new Date().toISOString()}`);
  out(`video: "${TITLE}"  channel: "${CHANNEL}"  length: ${DURATION}s\n`);
  const exc = P.ex.exec(TITLE);
  out(`excluded word in the video title: ${exc ? `"${exc[1]}" -> the lookup stops here` : 'none'}`);
  const parsed = lm.parseForLyrics(TITLE, CHANNEL);
  out(`read as  titles ${JSON.stringify(parsed.titles)}  artists ${JSON.stringify(parsed.artists)}\n`);

  P.wrapSearch((q, list, err) => {
    out(`=== search "${q}" ===`);
    if (err) { out(`  ERROR ${err.message}`); return; }
    if (!Array.isArray(list)) { out(`  answer is not a list: ${short(JSON.stringify(list), 120)}`); return; }
    out(`  ${list.length} results`);
    for (const s of list.slice(0, 20)) {
      const sd = Number(s && s.duration) || 0;
      const reasons = [];
      if (!s || !s.id) reasons.push('no id');
      if (s && P.ex.test(s.title || '')) reasons.push('excluded word');
      // the name check is made per search pair; here against both orders of the first title/artist
      const pairs = [[parsed.titles[0], parsed.artists[0]], [parsed.titles[1], parsed.artists[1]]].filter((p) => p[0] && p[1]);
      const nameOk = pairs.some(([t, a]) => P.strict(t, a, (s && s.title) || '', (s && s.artist) || ''));
      if (!nameOk) reasons.push('name check');
      if (sd <= 60) reasons.push(`too short or no length (${sd}s)`);
      if (DURATION > 0 && sd > DURATION + 5) reasons.push(`longer than the video (${sd}s)`);
      if (DURATION > 0 && DURATION - sd > 180) reasons.push(`3+ min shorter (${sd}s)`);
      out(`  ${reasons.length ? 'skip' : 'KEEP'}  "${short(s && s.title, 40)}" by "${short(s && s.artist, 30)}" ${sd}s id=${s && s.id}${reasons.length ? '   <- ' + reasons.join(', ') : ''}`);
    }
  });

  P.wrapVideos((q, vids) => {
    out(`=== video search "${q}" (no song row fitted) ===`);
    for (const v of (vids || []).slice(0, 12)) out(`  "${short(v.title, 50)}" by "${short(v.artist, 30)}" ${Number(v.duration) || 0}s id=${v.id}`);
  });
  const res = { writeHead() {}, end(s) { this.body = s; } };
  await P.handleAudioMatch({}, res, { query: { id: VIDEO_ID, title: TITLE, artist: CHANNEL, duration: String(DURATION) } });
  out(`\n=== answer ===\n${res.body}`);
  out('\nIf the answer has a match here but the phone still plays the video: the phone side (official-audio switch,');
  out('its saved lookups, or the audio stream failing) is next to check.');
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})();
