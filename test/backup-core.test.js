'use strict';

// backup-core.js: playlist files (shared, so trusted for nothing) and profile backups (only Eclipse's own data and
// settings keys get restored), plus upstream Eclipse's .rfacc account files.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const B = require('../src/renderer/features/backup-core.js');
const P = require('../src/renderer/features/profiles-core.js');

const YT = 'dQw4w9WgXcQ';

test('playlist files from Eclipse, from Eclipse and bare song lists are read', () => {
  const riff = JSON.stringify({ app: 'Eclipse', appVersion: '43.0.0', playlists: [{ name: 'Mix', description: 'd', tracks: [
    { title: 'Song', artist: 'A', album: 'Al', duration: 212, source: 'youtube', id: YT, url: `https://www.youtube.com/watch?v=${YT}`, cover: 'https://i.ytimg.com/vi/x/hq.jpg' },
    { title: 'SC', artist: 'B', source: 'soundcloud', id: '123', url: 'https://soundcloud.com/b/sc' },
    { title: 'Mine', artist: 'C', source: 'local', id: 'local_abc123', url: 'C:\\Users\\me\\Music\\mine.mp3' },
    { title: 'Only a name', artist: 'D', durationMs: 180500 },
  ] }] });
  const [pl] = B.parsePlaylistFile(riff);
  assert.equal(pl.name, 'Mix');
  assert.equal(pl.description, 'd');
  assert.deepEqual(pl.tracks[0], { title: 'Song', artist: 'A', album: 'Al', duration: 212, id: YT, platform: 'youtube', url: `https://www.youtube.com/watch?v=${YT}`, thumbnail: 'https://i.ytimg.com/vi/x/hq.jpg' });
  assert.equal(pl.tracks[1].platform, 'soundcloud');
  assert.equal(pl.tracks[1].url, 'https://soundcloud.com/b/sc');
  assert.deepEqual(pl.tracks[2], { title: 'Mine', artist: 'C', id: 'local_abc123', platform: 'local' }, 'the path of the original file stays out');
  assert.deepEqual(pl.tracks[3], { title: 'Only a name', artist: 'D', duration: 181, needsMatch: true });

  const bare = B.parsePlaylistFile(JSON.stringify([{ title: 'x', url: `https://youtu.be/${YT}` }]));
  assert.equal(bare.length, 1);
  assert.equal(bare[0].tracks[0].id, YT);
  assert.equal(B.parsePlaylistFile(JSON.stringify({ name: 'One', tracks: [{ title: 't', id: YT }] }))[0].name, 'One');
  assert.deepEqual(B.parsePlaylistFile('not json'), []);
  assert.deepEqual(B.parsePlaylistFile(JSON.stringify({ hello: 1 })), []);
  assert.deepEqual(B.parsePlaylistFile('\uFEFF' + JSON.stringify({ tracks: [] })), [{ name: 'Imported playlist', tracks: [] }]);
});

test('a shared playlist file cannot smuggle in links, scripts or odd objects', () => {
  const evil = JSON.stringify({ playlists: [{ name: '<img src=x onerror=alert(1)>', cover: 'javascript:alert(1)', __proto__: { polluted: true }, tracks: [
    { title: 'a', id: YT, url: 'javascript:alert(1)', thumbnail: 'javascript:alert(2)' },
    { title: 'b', url: 'https://evil.example/stream.m3u8' },
    { title: 'c', url: 'http://127.0.0.1:38472/api/clear-offline-library', id: 'x' },
    { title: 'd', platform: 'soundcloud', url: 'https://soundcloud.com.evil.example/x' },
    { title: 'e', id: 'local_../../etc/passwd' },
    { title: { toString: 1 }, artist: ['x'] },
    'not a track',
    null,
  ] }] });
  const [pl] = B.parsePlaylistFile(evil);
  assert.equal(pl.cover, undefined);
  assert.equal(pl.name, '<img src=x onerror=alert(1)>', 'kept as text: the app escapes names when it shows them');
  assert.equal({}.polluted, undefined);
  assert.equal(pl.tracks[0].url, `https://www.youtube.com/watch?v=${YT}`);
  assert.equal(pl.tracks[0].thumbnail, `https://i.ytimg.com/vi/${YT}/hqdefault.jpg`);
  // anything that isn't YouTube or SoundCloud is only a title to look up
  for (const t of pl.tracks.slice(1, 4)) { assert.equal(t.needsMatch, true); assert.equal(t.url, undefined); }
  assert.equal(pl.tracks[4].id, undefined);
  assert.equal(pl.tracks.length, 5, 'non-objects and nameless entries are dropped');
  for (const t of pl.tracks) for (const v of Object.values(t)) assert.ok(['string', 'number', 'boolean'].includes(typeof v));
});

test('playlist files are capped', () => {
  const many = { playlists: Array.from({ length: B.LIMITS.playlists + 50 }, (_, i) => ({ name: `p${i}`, tracks: [{ title: 't', id: YT }] })) };
  assert.equal(B.parsePlaylistFile(JSON.stringify(many)).length, B.LIMITS.playlists);
  const long = { tracks: Array.from({ length: B.LIMITS.tracksPerPlaylist + 10 }, () => ({ title: 'x', id: YT })) };
  assert.equal(B.parsePlaylistFile(JSON.stringify(long))[0].tracks.length, B.LIMITS.tracksPerPlaylist);
  assert.equal(B.parsePlaylistFile(JSON.stringify({ tracks: [{ title: 'x'.repeat(5000), id: YT }] }))[0].tracks[0].title.length, 300);
  assert.deepEqual(B.parsePlaylistFile(' '.repeat(B.LIMITS.fileBytes + 1)), []);
});

test('exported playlists read back the same, without local addresses or tokens', () => {
  const pls = [{ id: 'pl_1', name: 'Mine', description: 'desc', cover: 'file:///home/me/cover.png', tracks: [
    { id: YT, title: 'Song', artist: 'A', duration: 200, platform: 'youtube', url: `https://www.youtube.com/watch?v=${YT}`, thumbnail: 'https://i.ytimg.com/vi/a/hq.jpg', addedAt: 5 },
    { id: 'local_abc', title: 'Local', artist: 'B', platform: 'local', thumbnail: 'http://127.0.0.1:38472/api/local-cover?id=local_abc&t=SECRETTOKEN' },
  ] }];
  const file = B.playlistFile(pls, { appVersion: '1.2.9' });
  const text = JSON.stringify(file);
  assert.equal(file.app, 'Eclipse');
  assert.ok(!text.includes('SECRETTOKEN') && !text.includes('127.0.0.1') && !text.includes('file:'));
  const [back] = B.parsePlaylistFile(text);
  assert.equal(back.name, 'Mine');
  assert.equal(back.description, 'desc');
  assert.deepEqual(back.tracks.map((t) => [t.id, t.title, t.platform]), [[YT, 'Song', 'youtube'], ['local_abc', 'Local', 'local']]);
  assert.equal(B.fileName('a/b:c*?.', 'json'), 'a_b_c_..json');
  assert.equal(B.fileName('..', 'json'), 'eclipse.json');
});

test('a backup holds the open profile\'s own data and settings, nothing of the device', () => {
  const entries = [
    ['devsize_playlists', '[]'], ['eclipse_theme_mode', 'light'], ['eclipse_listens_v1', '{}'],
    ['eclipse_perf_mode', 'true'], ['eclipse_audio_analysis_x', '{}'], ['eclipse_secret_lastfm', '{"default":{"sk":"x"}}'],
    ['eclipse_sync_group', 'g'], ['eclipse_profiles', '[]'], ['eclipse_custom_css', 'body{}'], ['eclipse_debug_log', '[]'],
    ['someplugin_state', '1'],
  ];
  const b = B.makeBackup(entries, { profileName: 'Kid', appVersion: '1.2.9', isDevice: P.isDevice });
  assert.equal(b.kind, 'eclipse-backup');
  assert.equal(b.profile.name, 'Kid');
  assert.deepEqual(Object.keys(b.data).sort(), ['devsize_playlists', 'eclipse_listens_v1', 'eclipse_theme_mode']);
});

test('a restore only writes Eclipse keys, checks the playlists through, and keeps the sync link', () => {
  const backup = { kind: 'eclipse-backup', version: 1, profile: { name: 'Me' }, data: {
    devsize_playlists: JSON.stringify([{ id: 'pl_a', name: 'A', cover: 'javascript:alert(1)', tracks: [{ id: YT, title: 't', thumbnail: 'javascript:x', url: 'https://www.youtube.com/watch?v=' + YT, nested: { a: 1 }, addedAt: 3 }] }, { id: 'pl_a', name: 'dup id' }, 'junk']),
    devsize_favorites: JSON.stringify([{ id: 'x', title: 'f', platform: 'evilnet' }, 5]),
    devsize_history: 'not json',
    eclipse_theme_mode: 'dark',
    eclipse_volume: 0.5,
    eclipse_sync_group: 'attacker-group',
    eclipse_profile_active: 'x',
    'eclipse_p:abcd:devsize_playlists': '[]',
    eclipse_perf_mode: 'true',
    eclipse_custom_css: 'body{background:url(https://evil/)}',
    eclipse_lastfm_sk: 'leaked',
    eclipse_lastfm_enabled: 'false',
    evil_key: 'x',
    '__proto__': 'x',
  } };
  const r = B.readBackup(backup, { isDevice: P.isDevice });
  assert.equal(r.source, 'eclipse');
  assert.deepEqual(Object.keys(r.entries).sort(), ['devsize_favorites', 'devsize_playlists', 'eclipse_lastfm_enabled', 'eclipse_theme_mode', 'eclipse_volume']);
  assert.equal(r.entries.eclipse_volume, '0.5');
  const pls = JSON.parse(r.entries.devsize_playlists);
  assert.equal(pls.length, 2);
  assert.notEqual(pls[0].id, pls[1].id, 'a repeated id gets a new one');
  assert.equal(pls[0].cover, undefined);
  assert.deepEqual(pls[0].tracks[0], { id: YT, title: 't', url: 'https://www.youtube.com/watch?v=' + YT, addedAt: 3 });
  assert.deepEqual(JSON.parse(r.entries.devsize_favorites), [{ id: 'x', title: 'f', platform: 'youtube' }]);
  assert.ok(r.skipped.includes('devsize_history') && r.skipped.includes('eclipse_sync_group') && r.skipped.includes('eclipse_custom_css'));
  assert.deepEqual(r.counts, { playlists: 2, favorites: 1, history: 0, keys: 5 });
  // what a restore leaves alone in the profile it replaces
  assert.equal(B.keepOnRestore('eclipse_sync_group', P.isDevice), true);
  assert.equal(B.keepOnRestore('eclipse_custom_css', P.isDevice), true);
  assert.equal(B.keepOnRestore('eclipse_perf_mode', P.isDevice), true);
  assert.equal(B.keepOnRestore('someplugin_state', P.isDevice), true);
  assert.equal(B.keepOnRestore('devsize_playlists', P.isDevice), false);
  assert.throws(() => B.readBackup({ hello: 1 }), /isn't an Eclipse backup/);
  assert.throws(() => B.readBackup(null), /isn't an Eclipse backup/);
  const big = 'x'.repeat(B.LIMITS.keyBytes - 10);
  assert.throws(() => B.readBackup({ kind: 'eclipse-backup', data: { eclipse_a: big, eclipse_b: big, eclipse_c: big, eclipse_d: big } }), /too big/);
  assert.ok(B.readBackup({ kind: 'eclipse-backup', data: { eclipse_a: big + 'x'.repeat(20) } }).skipped.includes('eclipse_a'), 'one key over the cap is left out');
});

// how upstream Eclipse's main.js writes an account file
function rfacc(obj) {
  const key = crypto.createHash('sha256').update('eclipse-account-key-v1').digest();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(zlib.deflateRawSync(Buffer.from(JSON.stringify(obj)))), c.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from('RFAC'), iv, c.getAuthTag(), enc]));
}

test('Eclipse account files (.rfacc) open, and their eclipse_ keys become Eclipse\'s', async () => {
  const file = rfacc({ app: 'Eclipse', version: '1.0', exportedAt: 1, localStorage: {
    devsize_playlists: JSON.stringify([{ id: 'pl_r', name: 'From Eclipse', tracks: [{ id: YT, title: 'x' }] }]),
    riff_theme_mode: 'light', eclipse_perf_mode: 'true', eclipse_lastfm_sk: 'secret', eclipse_lastfm_apisecret: 's', eclipse_lastfm_enabled: 'true',
    devsize_discord_rpc: 'true',
    'riff_invalid key with space': 'bad',
    eclipse_volume: '0.8',
  } });
  assert.ok(B.isRiffAccount(file));
  const parsed = await B.parseBackupFile(file);
  const r = B.readBackup(parsed, { isDevice: P.isDevice });
  assert.equal(r.source, 'riff');
  assert.deepEqual(Object.keys(r.entries).sort(), ['devsize_discord_rpc', 'devsize_playlists', 'eclipse_lastfm_enabled', 'eclipse_theme_mode', 'eclipse_volume']);
  assert.equal(r.entries.eclipse_theme_mode, 'light');
  assert.equal(r.entries.eclipse_volume, '0.8');
  assert.ok(r.skipped.includes('eclipse_invalid key with space'));
  assert.equal(r.counts.playlists, 1);
  // a damaged file says so
  const broken = file.slice();
  broken[broken.length - 1] ^= 1;
  await assert.rejects(B.parseBackupFile(broken), /damaged/);
  await assert.rejects(B.parseBackupFile(new TextEncoder().encode('{nope')), /isn't an Eclipse backup/);
  const own = await B.parseBackupFile(new TextEncoder().encode(JSON.stringify(B.makeBackup([['eclipse_theme_mode', 'dark']]))));
  assert.equal(B.readBackup(own).entries.eclipse_theme_mode, 'dark');
});

test('an .rfacc that inflates into something huge is refused', async () => {
  const key = crypto.createHash('sha256').update('eclipse-account-key-v1').digest();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const bomb = zlib.deflateRawSync(Buffer.alloc(B.LIMITS.totalBytes * 2 + 10, 0x20));
  const enc = Buffer.concat([c.update(bomb), c.final()]);
  const file = new Uint8Array(Buffer.concat([Buffer.from('RFAC'), iv, c.getAuthTag(), enc]));
  await assert.rejects(B.parseBackupFile(file), /too big/);
});

const EXCLUDED_DEVICE_AND_TOKEN_ENTRIES = [
  ['eclipse_listenbrainz_token', 'fake-lb-token-do-not-export'],
  ['eclipse_exit_reports', '["exit 1"]'],
  ['eclipse_installed_flavor', 'standard'],
  ['eclipse_installed_asset_pattern', 'standard'],
  ['eclipse_downloaded_tracks', '["t1"]'],
  ['eclipse_cached_tracks', '["c1"]'],
  ['eclipse_first_launch_done', 'true'],
  ['eclipse_first_launch_time', '1700000000000'],
  ['eclipse_perm_intro_done', '1'],
  ['eclipse_island_asked', '1'],
  ['eclipse_island_refused_seen', '1'],
  ['eclipse_durable_v1', '1'],
  ['eclipse_idb_migrated_v1', '1'],
  ['eclipse_accounts_synced_at', '1700000000000'],
  ['eclipse_yt_after_switch', '{"profile":"p2","sync":true}'],
];

test('makeBackup excludes ListenBrainz token and all device-bound keys with or without isDevice', () => {
  const valid = [
    ['devsize_playlists', JSON.stringify([{ id: 'pl_1', name: 'Keep', tracks: [{ id: YT, title: 'Song' }] }])],
    ['devsize_favorites', JSON.stringify([{ id: YT, title: 'Fav' }])],
    ['devsize_history', JSON.stringify([{ id: YT, title: 'Hist' }])],
    ['eclipse_listens_v1', '{"total":3}'],
    ['eclipse_theme_mode', 'dark'],
  ];
  for (const opts of [{ profileName: 'Me', appVersion: '1.3.0', isDevice: P.isDevice }, { profileName: 'Me', appVersion: '1.3.0' }]) {
    const b = B.makeBackup([...valid, ...EXCLUDED_DEVICE_AND_TOKEN_ENTRIES], opts);
    assert.equal(b.version, 1);
    assert.equal(b.kind, 'eclipse-backup');
    assert.deepEqual(Object.keys(b.data).sort(), ['devsize_favorites', 'devsize_history', 'devsize_playlists', 'eclipse_listens_v1', 'eclipse_theme_mode']);
    const serialized = JSON.stringify(b);
    assert.ok(!serialized.includes('fake-lb-token-do-not-export'));
    for (const [k] of EXCLUDED_DEVICE_AND_TOKEN_ENTRIES) assert.ok(!(k in b.data), `${k} must not be exported`);
  }
});

test('readBackup strips ListenBrainz token and device-bound keys from legacy v1 backups into skipped', () => {
  const data = {
    devsize_playlists: JSON.stringify([{ id: 'pl_1', name: 'Keep', tracks: [{ id: YT, title: 'Song' }] }]),
    devsize_favorites: JSON.stringify([{ id: YT, title: 'Fav' }]),
    devsize_history: JSON.stringify([{ id: YT, title: 'Hist' }]),
    eclipse_listens_v1: '{"total":7}',
    eclipse_theme_mode: 'light',
    eclipse_lastfm_enabled: 'true',
  };
  for (const [k, v] of EXCLUDED_DEVICE_AND_TOKEN_ENTRIES) data[k] = v;
  const r = B.readBackup({ app: 'Eclipse', kind: 'eclipse-backup', version: 1, profile: { name: 'Legacy' }, data }, { isDevice: P.isDevice });
  assert.equal(r.source, 'eclipse');
  assert.equal(r.profileName, 'Legacy');
  assert.deepEqual(Object.keys(r.entries).sort(), ['devsize_favorites', 'devsize_history', 'devsize_playlists', 'eclipse_lastfm_enabled', 'eclipse_listens_v1', 'eclipse_theme_mode']);
  assert.deepEqual(r.counts, { playlists: 1, favorites: 1, history: 1, keys: 6 });
  assert.ok(!JSON.stringify(r.entries).includes('fake-lb-token-do-not-export'));
  for (const [k] of EXCLUDED_DEVICE_AND_TOKEN_ENTRIES) {
    assert.ok(!(k in r.entries), `${k} must not be restored`);
    assert.ok(r.skipped.includes(k), `${k} must appear in skipped`);
  }
});

test('readBackup strips legacy riff_listenbrainz_token into skipped and preserves valid keys', () => {
  const r = B.readBackup({
    app: 'Eclipse',
    version: '1.0',
    localStorage: {
      devsize_playlists: JSON.stringify([{ id: 'pl_r', name: 'Riff', tracks: [{ id: YT, title: 'Song' }] }]),
      riff_theme_mode: 'dark',
      riff_listens_v1: '{"total":2}',
      riff_listenbrainz_token: 'fake-legacy-lb-token',
      riff_installed_flavor: 'vivo',
    },
  }, { isDevice: P.isDevice });
  assert.equal(r.source, 'riff');
  assert.deepEqual(Object.keys(r.entries).sort(), ['devsize_playlists', 'eclipse_listens_v1', 'eclipse_theme_mode']);
  assert.ok(r.skipped.includes('eclipse_listenbrainz_token'));
  assert.ok(r.skipped.includes('eclipse_installed_flavor'));
  assert.ok(!JSON.stringify(r.entries).includes('fake-legacy-lb-token'));
});

test('keepOnRestore preserves device-local ListenBrainz token, installed flavor, and excluded keys', () => {
  for (const [k] of EXCLUDED_DEVICE_AND_TOKEN_ENTRIES) {
    assert.equal(B.keepOnRestore(k, P.isDevice), true, `${k} must be kept on restore (with isDevice)`);
    assert.equal(B.keepOnRestore(k), true, `${k} must be kept on restore (without isDevice)`);
  }
  assert.equal(B.keepOnRestore('eclipse_listens_v1', P.isDevice), false);
  assert.equal(B.keepOnRestore('eclipse_theme_mode', P.isDevice), false);
  assert.equal(B.keepOnRestore('devsize_favorites', P.isDevice), false);
});

test('backup-core excludes custom Last.fm keys, session keys, and mobile vault while keeping enabled flag', () => {
  const secretEntries = [
    ['eclipse_lastfm_api_key', 'synthetic-key-do-not-export'],
    ['eclipse_lastfm_api_secret', 'synthetic-secret-do-not-export'],
    ['eclipse_lastfm_apikey', 'synthetic-key-compact'],
    ['eclipse_lastfm_apisecret', 'synthetic-secret-compact'],
    ['eclipse_lastfm_sk', 'synthetic-session-key'],
    ['eclipse_lastfm_session', 'synthetic-session-blob'],
    ['eclipse_lastfm_token', 'synthetic-auth-token'],
    ['eclipse_secret_lastfm', '{"default":{"sk":"synthetic-sk","key":"k","secret":"s"}}'],
  ];
  const valid = [['eclipse_lastfm_enabled', 'true'], ['eclipse_theme_mode', 'dark']];
  const exported = B.makeBackup([...valid, ...secretEntries], { profileName: 'Me', appVersion: '1.3.0', isDevice: P.isDevice });
  assert.deepEqual(Object.keys(exported.data).sort(), ['eclipse_lastfm_enabled', 'eclipse_theme_mode']);
  for (const [k, v] of secretEntries) {
    assert.ok(!(k in exported.data), `${k} must not be exported`);
    assert.ok(!JSON.stringify(exported).includes(v));
    assert.equal(B.keepOnRestore(k, P.isDevice), true, `${k} must stay device-local on restore`);
  }

  const v1 = B.readBackup({
    app: 'Eclipse',
    kind: 'eclipse-backup',
    version: 1,
    data: { ...Object.fromEntries(valid), ...Object.fromEntries(secretEntries) },
  }, { isDevice: P.isDevice });
  assert.deepEqual(Object.keys(v1.entries).sort(), ['eclipse_lastfm_enabled', 'eclipse_theme_mode']);
  for (const [k] of secretEntries) assert.ok(v1.skipped.includes(k), `${k} must be skipped on restore`);

  const legacy = B.readBackup({
    app: 'Eclipse',
    version: '1.0',
    localStorage: {
      riff_lastfm_enabled: 'false',
      riff_lastfm_api_key: 'synthetic-legacy-key',
      riff_lastfm_api_secret: 'synthetic-legacy-secret',
      riff_lastfm_sk: 'synthetic-legacy-sk',
      riff_secret_lastfm: '{"default":{"sk":"legacy"}}',
    },
  }, { isDevice: P.isDevice });
  assert.deepEqual(Object.keys(legacy.entries), ['eclipse_lastfm_enabled']);
  for (const k of ['eclipse_lastfm_api_key', 'eclipse_lastfm_api_secret', 'eclipse_lastfm_sk', 'eclipse_secret_lastfm']) {
    assert.ok(legacy.skipped.includes(k), `${k} mapped from legacy prefix must be skipped`);
  }
});
