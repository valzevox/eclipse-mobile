const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { parseForLyrics, norm } = require('../src/shared/lyrics-match');
const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'server.js'), 'utf8');

function extractFn(name, src) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) throw new Error(`Function ${name} not found`);
  const start = m.index;
  let i = src.indexOf('{', start);
  let depth = 0;
  let inStr = null;
  let escaped = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (escaped) { escaped = false; continue; }
    if (inStr) {
      if (ch === '\\') { escaped = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed ${name}`);
}

const handleAudioMatchSrc = extractFn('handleAudioMatch', serverSrc);

// the server's own exclusion rule and release check (sameAudioVersion), taken from server.js
const matchRules = new Function(`${serverSrc.slice(serverSrc.indexOf('const AUDIO_MATCH_EXCLUDE_RE'), serverSrc.indexOf('const audioMatchCache'))}; return { AUDIO_MATCH_EXCLUDE_RE, sameAudioVersion };`)();

function loadAudioMatch(mockSearch) {
  const queries = [];
  const ctx = {
    parseForLyrics,
    norm,
    isStrictLyricMatch: (t, a, st, sa) => norm(st) === norm(t) && (norm(sa).includes(norm(a)) || norm(a).includes(norm(sa))),
    ...matchRules,
    pickOfficialAudio: require('../src/server/audio-match-pick').pickOfficialAudio,
    audioMatchCache: new Map(),
    searchYtmSongs: async (q) => {
      queries.push(q);
      return mockSearch(q);
    },
  };
  vm.createContext(ctx);
  vm.runInContext(handleAudioMatchSrc, ctx);
  const callEndpoint = async (query) => {
    const res = {
      statusCode: 0,
      body: null,
      writeHead(c) { this.statusCode = c; },
      end(s) { this.body = JSON.parse(s); },
    };
    await ctx.handleAudioMatch({}, res, { query });
    return res.body;
  };
  return { callEndpoint, queries };
}

test('a: SÓNG GIÓ MV 350s matches official audio duration 252', async () => {
  const { callEndpoint } = loadAudioMatch(() => [
    { id: 'aud1', title: 'Sóng Gió', artist: 'K-ICM, Jack', duration: 252 },
  ]);
  const r = await callEndpoint({ title: 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', artist: 'ICM Entertainment', duration: '350', id: 'mv1' });
  assert.equal(r.match.id, 'aud1');
  assert.equal(r.match.duration, 252);
});

test('a song that is a song of the music service itself is never swapped (a 113 s cover by "The Retro Weeknd")', async () => {
  const src = extractFn('handleAudioMatch', serverSrc);
  assert.match(src, /if \(origId && list\.some\(\(s\) => s && s\.id === origId\)\) return send\(\{ match: null/);
});

test('b: Live performance title is excluded without calling searchYtmSongs', async () => {
  const { callEndpoint, queries } = loadAudioMatch(() => []);
  const r = await callEndpoint({ title: 'JACK - J97 | LIỄU THANH YÊN | Live performance show', artist: 'J97', duration: '166', id: 'live1' });
  assert.equal(r.match, null);
  assert.equal(r.reason, 'excluded:live');
  assert.equal(queries.length, 0);
});

test('c: same title but wrong artist returns null', async () => {
  const { callEndpoint } = loadAudioMatch(() => [
    { id: 'other1', title: 'Sóng Gió', artist: 'Other Singer', duration: 240 },
  ]);
  const r = await callEndpoint({ title: 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', artist: 'ICM Entertainment', duration: '350', id: 'mv2' });
  assert.equal(r.match, null);
});

test('d: candidate longer than video by 20s returns null', async () => {
  const { callEndpoint } = loadAudioMatch(() => [
    { id: 'long1', title: 'Sóng Gió', artist: 'ICM', duration: 260 },
  ]);
  const r = await callEndpoint({ title: 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', artist: 'ICM Entertainment', duration: '240', id: 'mv3' });
  assert.equal(r.match, null);
});

test('e: Remix candidate is skipped in favor of non-remix candidate', async () => {
  const { callEndpoint } = loadAudioMatch(() => [
    { id: 'rem1', title: 'Sóng Gió (Remix)', artist: 'ICM', duration: 250 },
    { id: 'orig1', title: 'Sóng Gió', artist: 'ICM', duration: 245 },
  ]);
  const r = await callEndpoint({ title: 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', artist: 'ICM Entertainment', duration: '350', id: 'mv4' });
  assert.equal(r.match.id, 'orig1');
});

test('f: second call with same id uses cache without calling searchYtmSongs', async () => {
  const { callEndpoint, queries } = loadAudioMatch(() => [
    { id: 'aud2', title: 'Sóng Gió', artist: 'ICM', duration: 252 },
  ]);
  const q = { title: 'SÓNG GIÓ | ICM x JACK | OFFICIAL MUSIC VIDEO', artist: 'ICM Entertainment', duration: '350', id: 'mv5' };
  const r1 = await callEndpoint(q);
  const countAfter1 = queries.length;
  const r2 = await callEndpoint(q);
  assert.equal(r1.match.id, 'aud2');
  assert.equal(r2.match.id, 'aud2');
  assert.equal(queries.length, countAfter1);
});
