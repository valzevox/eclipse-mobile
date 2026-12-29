// QQ Music, YouTube Music and Better Lyrics (src/server/lyrics-more.js). No network: fetch is replaced.
const test = require('node:test');
const assert = require('node:assert/strict');
const more = require('../src/server/lyrics-more');

const withFetch = async (answer, run) => {
  const real = global.fetch;
  global.fetch = async (url, o) => { const j = answer(String(url), o); return { ok: !!j, json: async () => j }; };
  try { return await run(); } finally { global.fetch = real; }
};
const TTML = '<tt><body dur="3:21.570"><div><p begin="27.395" end="28.960"><span begin="27.395" end="27.549">I</span> <span begin="27.549" end="27.7">long</span> <span begin="31.839" end="31.996">e</span><span begin="31.996" end="32.5">nough</span><span ttm:role="x-bg"><span begin="33" end="34"> (oh)</span></span></p><p begin="1:03.046" end="1:05">Rock &amp; roll</p></div></body></tt>';

test('TTML becomes LRC: word times, syllables joined, background voices left out', () => {
  const { lrc, duration } = more.ttmlToLrc(TTML);
  assert.equal(duration, 201.57);
  assert.deepEqual(lrc.split('\n'), ['[00:27.40]<00:27.40>I <00:27.55>long <00:31.84>enough', '[01:03.05]Rock & roll']);
  assert.equal(more.ttmlToLrc('').lrc, '');
});

test('Better Lyrics counts as the right song only when its length fits', async () => {
  const ask = (d) => withFetch(() => ({ ttml: TTML }), () => more.betterLyrics('Song', 'Artist', d));
  assert.equal((await ask(200)).unverified, false);
  assert.equal((await ask(260)).unverified, true);
  assert.equal((await ask(0)).unverified, true);
  assert.equal(await withFetch(() => null, () => more.betterLyrics('Song', 'Artist', 200)), null);
});

test('QQ Music: another singer is refused, the heading and the credits are left out', async () => {
  const answer = (url) => (url.includes('smartbox')
    ? { data: { song: { itemlist: [{ mid: 'bad', name: 'Song', singer: 'Other' }, { mid: 'good', name: 'Song', singer: 'Artist' }] } } }
    : url.includes('songmid=good') && { lyric: '[ti:x]\n[00:00.00]Song - Artist\n[00:01.00]Drums\uff1aSomebody\n[00:10.00]One\n[00:12.00]Two\n[00:14.00]Three\n[00:16.00]Don&apos;t' });
  const r = await withFetch(answer, () => more.qqMusic('Song', 'Artist', (t, a, t2, a2) => t === t2 && a === a2));
  assert.equal(r.syncedLyrics, "[00:10.00]One\n[00:12.00]Two\n[00:14.00]Three\n[00:16.00]Don't");
});

test('YouTube Music: with times it is synced, without them plain; nothing without a video id', async () => {
  const answer = (rows) => (url) => (url.includes('/next') ? { x: { browseId: 'MPLYt_abc' } } : { y: { timedLyricsData: rows } });
  const plain = await withFetch(answer([{ lyricLine: 'A' }, { lyricLine: 'B' }]), () => more.ytMusic('AAAAAAAAAAA'));
  assert.deepEqual([plain.syncedLyrics, plain.plainLyrics], ['', 'A\nB']);
  const timed = await withFetch(answer([{ lyricLine: 'A', cueRange: { startTimeMilliseconds: '1500' } }]), () => more.ytMusic('AAAAAAAAAAA'));
  assert.equal(timed.syncedLyrics, '[00:01.50]A');
  assert.equal(await more.ytMusic(''), null);
});

test('QQ Music on phones goes past fetch, which cannot send Referer there', async () => {
  const asked = [];
  globalThis.__eclipseOpenPage = async (url, headers) => {
    asked.push(headers.Referer);
    return { status: 200, text: JSON.stringify(url.includes('smartbox') ? { data: { song: { itemlist: [{ mid: 'm', name: 'Song', singer: 'Artist' }] } } } : { lyric: '[00:10.00]One\n[00:12.00]Two\n[00:14.00]Three\n[00:16.00]Four' }) };
  };
  try {
    const r = await withFetch(() => { throw new Error('fetch was used'); }, () => more.qqMusic('Song', 'Artist', () => true));
    assert.equal(r.syncedLyrics.split('\n').length, 4);
    assert.deepEqual(asked, ['https://y.qq.com/', 'https://y.qq.com/']);
  } finally { delete globalThis.__eclipseOpenPage; }
});
