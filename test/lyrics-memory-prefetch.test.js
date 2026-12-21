'use strict';
// Per-song lyrics memory (source, offset, lead-in pin), lyrics fetched ahead for the queue, and the artist names
// YouTube Music credits a video with. Same test in eclipse-pc and eclipse-mobile.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const lmPath = ['src/shared/lyrics-match.js', 'src/server/lyrics-match.js'].map((p) => path.join(root, p)).find((p) => fs.existsSync(p));
const LM = require(lmPath);
const { createSongMemory, songKeys } = require(path.join(root, 'src/renderer/lyrics/song-memory.js'));
const { pickLyricsPrefetch, lyricsQuery, createLyricsPrefetcher } = require(path.join(root, 'src/renderer/lyrics/lyrics-prefetch.js'));

const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }; };

test('a song is known by its upload, its official audio and its names', () => {
  const t = { platform: 'youtube', id: 'FNbT75NoaAI', title: 'JACK - J97 | HOA TRONG ĐÁ | Official Music Video', artist: 'J97', _audio: { id: 'mpw6CprhT40', duration: 210 } };
  const ks = songKeys(t, LM);
  assert.deepEqual(ks.slice(0, 2), ['youtube:FNbT75NoaAI', 'yt:mpw6CprhT40']);
  assert.match(ks[2], /^song:hoa trong da\|/);
});

test('the source picked for a song is found again from another upload of it', () => {
  const store = memStore();
  const mem = createSongMemory(store, LM);
  const mv = { platform: 'youtube', id: 'aaaaaaaaaaa', title: 'Sơn Tùng M-TP - Lạc Trôi (Official MV)', artist: 'Sơn Tùng M-TP' };
  mem.rememberSource(mv, 'nhaccuatui');
  const fromSearch = { platform: 'ytmusic', id: 'bbbbbbbbbbb', title: 'Lạc Trôi', artist: 'Sơn Tùng M-TP' };
  assert.equal(mem.sourceFor(fromSearch), 'nhaccuatui');
  assert.equal(mem.sourceFor({ platform: 'youtube', id: 'ccccccccccc', title: 'Other Song', artist: 'Someone' }), undefined);
  mem.rememberSource(mv, null);
  assert.equal(mem.sourceFor(mv), undefined);
});

test('offset and the lead-in used with it are kept together; 0 forgets both', () => {
  const mem = createSongMemory(memStore(), LM);
  const t = { platform: 'youtube', id: 'ddddddddddd', title: 'Bạc Phận', artist: 'K-ICM, Jack' };
  mem.rememberOffset(t, -0.4);
  mem.pinLead(t, 5);
  assert.equal(mem.offsetFor(t), -0.4);
  assert.equal(mem.leadPinFor(t), 5);
  mem.rememberOffset(t, 0);
  mem.pinLead(t, null);
  assert.equal(mem.offsetFor(t), undefined);
  assert.equal(mem.leadPinFor(t), undefined);
});

test('prefetch picks the next 10 songs after the playing one, skipping what it cannot look up', () => {
  const q = Array.from({ length: 15 }, (_, i) => ({ platform: 'youtube', id: `id${String(i).padStart(9, '0')}`, title: `Song ${i}` }));
  q[3].platform = 'local';
  const picks = pickLyricsPrefetch(q, 1, 10);
  assert.equal(picks.length, 10);
  assert.equal(picks[0].title, 'Song 2');
  assert.ok(!picks.includes(q[3]));
  assert.ok(!picks.includes(q[1]));
  assert.deepEqual(pickLyricsPrefetch(q, 14, 10), []);
});

test('prefetch asks the server exactly like playback: official audio length, id, pid, source', () => {
  const t = { platform: 'youtube', id: 'FNbT75NoaAI', title: 'HOA TRONG ĐÁ', artist: 'J97', duration: 298, _audio: { id: 'mpw6CprhT40', duration: 210 } };
  const q = lyricsQuery(t, 'zingmp3');
  assert.match(q, /&duration=210&/);
  assert.match(q, /&source=zingmp3&id=FNbT75NoaAI&pid=mpw6CprhT40$/);
});

test('the prefetcher looks the official audio up before the lyrics and does each song once', async () => {
  const order = [];
  const queue = [{ id: 'aaaaaaaaaaa', title: 'A', platform: 'youtube' }, { id: 'bbbbbbbbbbb', title: 'B', platform: 'youtube' }, { id: 'ccccccccccc', title: 'C', platform: 'youtube' }];
  const p = createLyricsPrefetcher({
    serverPort: () => 1, queue: () => queue, queueIndex: () => 0, current: () => queue[0], allowed: () => true,
    canLookUp: () => true, resolveChart: async () => true,
    resolveAudio: async (t) => { order.push('audio:' + t.title); t._audio = { id: t.id, duration: 200 }; },
    source: () => 'lrclib', online: () => true, wait: async () => {},
    fetch: async (u) => { order.push('lyrics:' + decodeURIComponent(/title=([^&]*)/.exec(u)[1])); return { ok: true }; },
  });
  assert.equal(await p.start(), 2);
  assert.deepEqual(order, ['audio:B', 'lyrics:B', 'audio:C', 'lyrics:C']);
  assert.equal(await p.start(), 0, 'nothing asked twice');
});

test('YouTube Music credits correct the names read from the title', () => {
  const next = { contents: { x: { playlistPanelVideoRenderer: {
    videoId: 'WX7dUj14Z00', title: { runs: [{ text: 'Bạc Phận' }] },
    longBylineText: { runs: [
      { text: 'K-ICM', navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } } },
      { text: ' & ' },
      { text: 'Jack - J97', navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } } },
      { text: ' • 438M views' }] },
    navigationEndpoint: { watchEndpoint: { watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_OMV' } } } },
  } } } };
  const id = LM.videoIdentity(next, 'WX7dUj14Z00');
  assert.deepEqual(id, { title: 'Bạc Phận', artists: ['K-ICM', 'Jack - J97'], type: 'MUSIC_VIDEO_TYPE_OMV' });
  // a channel credits nobody: nothing changes
  const fan = LM.parseForLyrics('Jack - J97 - Hoa Trong Đá - Lyric Video - Fanmade', 'Mưa.');
  assert.equal(LM.withOfficialArtists(fan, { title: 'x', artists: [], type: 'MUSIC_VIDEO_TYPE_UGC' }), fan);
  // the artist comes first; a "song" that is the artist's name is dropped; the listed name (sometimes the album) last
  const w = LM.withOfficialArtists(LM.parseForLyrics('Jack - J97 - Hoa Trong Đá - Lyric Video', 'Jack - J97'), { title: 'x', artists: ['Jack - J97'], type: 'MUSIC_VIDEO_TYPE_UGC' });
  assert.deepEqual(w.titles, ['Hoa Trong Đá']);
  assert.equal(w.artists[0], 'Jack - J97');
  const h = LM.withOfficialArtists(LM.parseForLyrics('JACK - J97 | HOA TRONG ĐÁ | Official Music Video - Album TAM THÁI TỬ', 'J97'), { title: 'TAM THÁI TỬ', artists: ['Jack - J97'], type: 'MUSIC_VIDEO_TYPE_OMV' });
  assert.deepEqual(h.titles, ['HOA TRONG ĐÁ', 'TAM THÁI TỬ']);
  const s = LM.withOfficialArtists(LM.parseForLyrics('SON TUNG M-TP | SUPERCAR | OFFICIAL MUSIC VIDEO', 'Sơn Tùng M-TP Official'), { title: 'SUPERCAR', artists: ['Sơn Tùng M-TP'], type: 'MUSIC_VIDEO_TYPE_OMV' });
  assert.equal(s.artists[0], 'Sơn Tùng M-TP');
});
