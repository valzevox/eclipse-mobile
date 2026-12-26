'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { AccountStore } = require('../src/server/account-store');

function memStore(files = {}) {
  const enc = (plain) => ({ v: Buffer.from(plain).toString('base64') });
  const dec = (o) => (o && o.v ? Buffer.from(o.v, 'base64').toString() : null);
  const store = new AccountStore({
    read: () => files.main || null,
    write: (t) => { files.main = t; },
    remove: () => { delete files.main; },
    encrypt: enc,
    decrypt: dec,
    legacyRead: () => files.legacy || null,
    legacyRemove: () => { delete files.legacy; },
    valid: (a) => !!a.token
  });
  return { store, files, enc };
}

test('signing in to a second account adds it and makes it active; the first stays saved', () => {
  const { store } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1', name: 'Dai' } });
  store.upsert({ token: 'b', me: { id: '2', name: 'Minh' } });
  assert.deepStrictEqual(store.list().map((a) => `${a.name}:${a.active}`), ['Dai:false', 'Minh:true']);
  store.upsert({ token: 'a2', me: { id: '1', name: 'Dai' } });
  assert.strictEqual(store.list().length, 2, 'same account again refreshes, never copies');
  assert.strictEqual(store.get('1').token, 'a2');
});

test('switch and remove; removing the active account falls back to another', () => {
  const { store } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1' } });
  store.upsert({ token: 'b', me: { id: '2' } });
  assert.strictEqual(store.switchTo('1').token, 'a');
  assert.strictEqual(store.switchTo('nope'), null);
  assert.strictEqual(store.remove('1'), true);
  assert.strictEqual(store.active().id, '2');
});

test('saved encrypted, read back after a restart; the old one-account file is moved in', () => {
  const { store, files, enc } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1', name: 'Dai' } });
  store.save();
  assert.ok(!files.main.includes('Dai'), 'stored encrypted');
  const again = memStore({ main: files.main }).store.load();
  assert.strictEqual(again.active().me.name, 'Dai');
  const legacy = memStore({ legacy: JSON.stringify(enc(JSON.stringify({ token: 'old', me: { id: '9', name: 'Old' } }))) });
  legacy.store.load();
  assert.strictEqual(legacy.store.active().id, '9');
  assert.ok(legacy.files.main && !legacy.files.legacy, 'moved to the new file');
});

test('server and page: account routes, per-account reads, lists remember their account and sync', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  assert.match(server, /makeAccountStore\(path\.join\(DATA_DIR, 'sc-accounts\.enc'\), scAccountPath/);
  assert.match(server, /makeAccountStore\(path\.join\(DATA_DIR, 'sp-accounts\.enc'\), spAccountPath/);
  assert.match(server, /handleAccountListRoute\(what, req, res, scStore/);
  assert.match(server, /handleAccountListRoute\(what, req, res, spStore/);
  assert.match(server, /parsedUrl\.query\.account \? scStore\.get/);
  const page = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8');
  assert.match(page, /function syncAccountLists\(/);
  assert.match(page, /ACCOUNT_SYNC_EVERY = 3 \* 60 \* 60 \* 1000/);
  assert.match(page, /syncAccountLists\(\{ onOpen: true \}\)/, 'every app start syncs');
  assert.match(page, /c\.saveData \|\| c\.type === 'cellular'/);
  assert.match(page, /if \(!Array\.isArray\(tracks\) \|\| !tracks\.length\) continue;/, 'an empty or failed read keeps the songs');
  assert.match(page, /pl\.sync = sync/);
});

test('liked songs of two accounts are two lists', () => {
  const page = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8').replace(/\r/g, '');
  const start = page.indexOf('function accountListId(');
  const fn = new Function(`${page.slice(start, page.indexOf('\n}\n', start) + 2)}; return accountListId;`)();
  assert.strictEqual(fn('sp:likes', 'u1'), 'sp:likes:u1');
  assert.strictEqual(fn('sp:likes', 'u2'), 'sp:likes:u2');
  assert.strictEqual(fn('sp:playlist:abc', 'u1'), 'sp:playlist:abc', 'a playlist id is the same for everyone');
});

test('accounts belong to the profile they were signed in from', () => {
  const { store, files } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1', name: 'Dai' } });
  store.setProfile('p2');
  assert.deepStrictEqual(store.list(), [], 'a new profile sees no accounts');
  assert.strictEqual(store.active(), null);
  assert.strictEqual(store.get('1'), null, "another profile's account cannot be read");
  store.upsert({ token: 'b', me: { id: '2', name: 'Minh' } });
  assert.deepStrictEqual(store.list().map((a) => a.name), ['Minh']);
  store.setProfile('default');
  assert.deepStrictEqual(store.list().map((a) => `${a.name}:${a.active}`), ['Dai:true'], 'each profile keeps its own active account');
  store.save();
  const again = memStore({ main: files.main }).store.load();
  again.setProfile('p2');
  assert.strictEqual(again.active().me.name, 'Minh', 'kept after a restart');
});

test('removing takes the account off this profile only; old files go to the first profile', () => {
  const { store } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1' } });
  store.setProfile('p2');
  store.upsert({ token: 'a', me: { id: '1' } });
  assert.strictEqual(store.remove('1'), true);
  assert.deepStrictEqual(store.list(), []);
  store.setProfile('default');
  assert.strictEqual(store.active().id, '1', 'still signed in on the first profile');
  const enc = (plain) => ({ v: Buffer.from(plain).toString('base64') });
  const old = memStore({ main: JSON.stringify(enc(JSON.stringify({ active: '9', accounts: [{ id: '9', token: 't' }] }))) }).store.load();
  assert.strictEqual(old.active().id, '9');
  old.setProfile('p2');
  assert.strictEqual(old.active(), null);
});

test('an expired sign-in keeps the account, marked, until it is signed in again', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  assert.match(server, /saveScAccount\(sess\.id, \{ expired: true \}\)/);
  assert.match(server, /spSession = \{ \.\.\.spSession, expired: true \}/);
  assert.doesNotMatch(server, /e\.code === 'AUTH'\) \{ scSession = null;/);
  const { store } = memStore();
  store.load();
  store.upsert({ token: 'a', me: { id: '1' }, expired: true });
  assert.strictEqual(store.list()[0].expired, true);
  store.upsert({ token: 'b', me: { id: '1' } });
  assert.strictEqual(store.list()[0].expired, false, 'signing in again clears it');
});

test('update changes one account in place, also one of a profile that is not open', () => {
  const { store } = memStore();
  store.load();
  store.upsert({ token: 'a', refresh: 'r1', me: { id: '1' }, expired: true });
  store.upsert({ token: 'b', me: { id: '2' } });
  store.setProfile('other');
  store.update('1', { token: 'a2', refresh: 'r2', expired: undefined });
  store.setProfile('default');
  assert.strictEqual(store.active().id, '2', 'the active account stays');
  const one = store.get('1');
  assert.strictEqual(one.token, 'a2');
  assert.ok(!('expired' in one));
  assert.strictEqual(store.update('9', {}), null);
});
