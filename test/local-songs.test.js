// Songs found on the phone: what counts as a song, how they enter the list, and which online song they are.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { isSong, toItem, createPhoneSongs } = require('../mobile/phone-songs');
const L = require('../src/server/local-library');

const file = (o) => ({ uri: 'content://media/external/audio/media/1', name: 'a.mp3', path: '/storage/emulated/0/Download/a.mp3', duration: 200, size: 4e6, ...o });

test('recordings, messages, ringtones, short sounds and Eclipse downloads are not songs', () => {
  assert.ok(isSong(file()));
  assert.ok(isSong(file({ path: '/storage/emulated/0/Music/Zing MP3/a.mp3' })));
  for (const p of ['Recordings/Voice/x.m4a', 'Ringtones/x.mp3', 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Audio/x.mp3', 'Zalo/x.mp3', 'Ghi \u00e2m/x.m4a', 'Music/Eclipse/x.mp3']) assert.ok(!isSong(file({ path: `/storage/emulated/0/${p}` })), p);
  for (const name of ['PTT-20260101-WA0001.opus', 'Recording 12.m4a', 'cover.jpg']) assert.ok(!isSong(file({ name })), name);
  assert.ok(!isSong(file({ duration: 40 })));
  assert.ok(isSong(file({ name: 'Call Me Maybe.mp3' })), 'a title that starts like a recording');
  const ios = { uri: 'file:///d/a.mp3', duration: undefined };
  assert.ok(isSong(file({ ...ios, size: 3e6 })) && !isSong(file({ ...ios, size: 2e5 })), 'iPhone tells no length');
  assert.ok(!isSong(file({ duration: 0 })), 'Android could not read it');
});

test('tags win over the file name; a title that is only the file name does not', () => {
  const sha1 = () => '0123456789abcdef0123';
  assert.equal(toItem(file({ title: 'Lost', artist: 'X' }), sha1).title, 'Lost');
  assert.equal(toItem(file({ name: 'X - Lost.mp3', title: 'X - Lost' }), sha1).title, '');
  assert.equal(toItem(file(), sha1).id, 'local_0123456789ab');
});

test('iPhone: the Files folder is read through, without what the app keeps there', async () => {
  const tree = { '': [{ type: 'directory', name: 'Eclipse' }, { type: 'directory', name: 'Mine' }, { type: 'file', name: 'b.mp3', uri: 'file:///d/b.mp3', size: 4e6 }], Mine: [{ type: 'file', name: 'c.flac', uri: 'file:///d/Mine/c.flac', size: 3e7 }], Eclipse: [{ type: 'file', name: 'no.mp3', uri: 'file:///d/Eclipse/no.mp3', size: 4e6 }] };
  let n = 0;
  const p = createPhoneSongs({ platform: 'ios', Filesystem: { readdir: async ({ path: at }) => ({ files: tree[at] }) }, Directory: {}, sha1: () => String(++n).padStart(12, '0') });
  const r = await p.scan();
  assert.deepEqual(r.items.map((i) => i.name).sort(), ['b', 'c']);
});

test('names of files are read as artist and title', () => {
  assert.deepEqual(L.nameParts('03. Vu - Lam Nho (320kbps)'), { artist: 'Vu', title: 'Lam Nho' });
  assert.deepEqual(L.nameParts('ABBA_-_SOS_128 kbps'), { artist: 'ABBA', title: 'SOS' });
  assert.equal(L.nameParts('24K Magic').title, '24K Magic');
  assert.equal(L.nameParts('1999').title, '1999');
});

test('tags copied from a file name are tidied, real titles are left alone', () => {
  const add = (o) => { const x = {}; L.mergeFound(x, [{ id: 'local_aaaaaaaaaaaa', uri: 'content://media/1', name: 'f', ...o }]); const { title, artist } = x.local_aaaaaaaaaaaa; return [title, artist]; };
  assert.deepEqual(add({ title: '02. MONO - Waiting For You (320kbps)', artist: 'MONO' }), ['Waiting For You', 'MONO']);
  assert.deepEqual(add({ title: '02. MONO - Waiting For You', artist: '<unknown>'.replace(/[<>]/g, '') }), ['Waiting For You', 'MONO']);
  assert.deepEqual(add({ title: 'Love Me - Remix', artist: 'Ann' }), ['Love Me - Remix', 'Ann']);
  assert.deepEqual(add({ title: 'Love Me - Remix', artist: 'Unknown artist' }), ['Love Me - Remix', 'Unknown artist']);
  assert.deepEqual(add({ title: '24K Magic', artist: 'Bruno Mars' }), ['24K Magic', 'Bruno Mars']);
});

test('removed songs come back only when asked, and only those still on the phone', () => {
  const x = { a: { hidden: true }, b: { hidden: true, gone: true }, c: {} };
  assert.equal(L.removed(x).length, 1);
  assert.equal(L.restore(x), 1);
  assert.deepEqual([L.listed(x.a), x.b.hidden, L.removed(x).length], [true, true, 0]);
});

test('gone songs leave the list and come back; hidden ones stay hidden; added files are left alone', () => {
  const item = (n, o) => ({ id: 'local_' + String(n).repeat(12), uri: `content://media/external/audio/media/${n}`, name: `A - S${n}`, duration: 200, ...o });
  const index = { local_999999999999: { id: 'local_999999999999', file: 'local_999999999999.mp3' } };
  assert.equal(L.mergeFound(index, [item(1), item(2), item(9), { id: '__proto__', uri: 'content://media/x' }, item(3, { uri: 'https://x' })]), 2);
  assert.equal(index.local_999999999999.uri, undefined);
  index.local_222222222222.hidden = true;
  L.mergeFound(index, [item(2)]);
  assert.deepEqual(Object.values(index).filter(L.listed).map((x) => x.id), ['local_999999999999']);
  L.mergeFound(index, [item(1, { uri: 'content://media/external/audio/media/77' }), item(2)]);
  assert.equal(index.local_111111111111.uri.endsWith('/77'), true);
  assert.ok(L.listed(index.local_111111111111) && !L.listed(index.local_222222222222));
});

test('a match needs name, artist and length; in doubt there is none', async () => {
  const song = (o) => ({ id: 'abcdefghijk', title: 'Lost', artist: 'Ann', duration: 200, ...o });
  const strict = (t, a, ct, ca) => t.toLowerCase() === ct.toLowerCase() && a.toLowerCase() === ca.toLowerCase();
  const find = (item, songs) => L.findMatch(item, { search: async () => songs, parse: () => ({ titles: [], artists: [] }), strict });
  const mine = { title: 'Lost', artist: 'Ann', duration: 203 };
  assert.equal((await find(mine, [song()])).id, 'abcdefghijk');
  assert.equal(await find(mine, [song({ artist: 'Bob' })]), null);
  assert.equal(await find(mine, [song({ duration: 240 })]), null);
  assert.equal(await find(mine, [song({ title: 'Lost (Live)' })]), null);
  assert.equal(await find({ ...mine, duration: 0 }, [song()]), null);
  const nobody = { title: 'Lost', artist: 'Unknown artist', duration: 200 };
  assert.ok(await find(nobody, [song()]));
  assert.equal(await find(nobody, [song(), song({ id: 'bbbbbbbbbbb', artist: 'Bob' })]), null, 'two singers fit');
  await assert.rejects(L.findMatch(mine, { search: async () => { throw new Error('offline'); }, parse: () => null, strict }));
});

test('Canvas and videos see the matched song, the player keeps the file', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/modules/local-songs.js'), 'utf8').replace(/\r\n/g, '\n');
  const twin = new Function(`${/function localTwin[\s\S]*?\n\}/.exec(src)[0]}; return localTwin;`)();
  const t = { platform: 'local', id: 'local_1', title: 'x', duration: 201 };
  assert.equal(twin(t), null);
  const m = twin({ ...t, match: { id: 'abcdefghijk', title: 'Lost', artist: 'Ann', duration: 200, thumbnail: 'https://t' } });
  assert.deepEqual([m.platform, m.id, m.title, m.duration, m.localId], ['youtube', 'abcdefghijk', 'Lost', 201, 'local_1']);
  const yt = { platform: 'youtube', id: 'q' };
  assert.equal(twin(yt), yt);
});
