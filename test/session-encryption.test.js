'use strict';
// Phones used to save the signed-in accounts as Base64 and call it encrypted. They are encrypted now, with a key from
// the phone's key store, and what was saved before is moved over once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const nodeCrypto = require('node:crypto');
const Module = require('node:module');
const shim = require('../mobile/shims/crypto');
const { createSessionVault } = require('../mobile/session-vault');
const { AccountStore } = require('../src/server/account-store');

// ytm-auth.js the way it is bundled for phones: crypto = the shim
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'crypto') return shim;
  if (request === 'youtubei.js') return { Innertube: {} };
  return origLoad.call(this, request, ...rest);
};
const YtmAuthManager = require('../src/server/ytm-auth');
Module._load = origLoad;

const KEY = 'ab'.repeat(32);
const SECRET = 'SAPISID=very-secret; naïve 告白';
const ACCOUNTS = [{ id: 'a', name: 'Nam', cookie: SECRET, isDefault: true }];
const dirOf = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sess-'));
const vaultOf = (key) => createSessionVault({ ask: async () => { if (!key) throw new Error('broken'); return { key }; } });
const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'ytm-accounts.enc'), 'utf8'));
const old = (v) => JSON.stringify({ enc: true, v: 2, type: 'base64', data: Buffer.from(JSON.stringify(v)).toString('base64') });

test('AES-256-GCM on phones: the NIST answer, and Node reads what the phone wrote and the other way round', () => {
  // test case 14 of the GCM specification
  const c0 = shim.createCipheriv('aes-256-gcm', new Uint8Array(32), new Uint8Array(12));
  const out0 = c0.update('0'.repeat(32), 'hex', 'hex') + c0.final('hex');
  assert.equal(out0, 'cea7403d4d606b6e074ec5d3baf39d18');
  assert.equal(c0.getAuthTag().toString('hex'), 'd0d1c8a799996bf0265b98b5d48ab919');
  for (const n of [0, 1, 15, 16, 17, 5000]) {
    const text = 'é告'.repeat(n);
    const key = nodeCrypto.randomBytes(32), iv = nodeCrypto.randomBytes(12);
    const run = (lib) => { const c = lib.createCipheriv('aes-256-gcm', key, iv); const d = c.update(text, 'utf8', 'hex') + c.final('hex'); return { d, t: c.getAuthTag().toString('hex') }; };
    const a = run(shim);
    assert.deepEqual(a, run(nodeCrypto));
    const d = shim.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(Buffer.from(a.t, 'hex'));
    assert.equal(d.update(a.d, 'hex', 'utf8') + d.final('utf8'), text);
  }
});

test('a changed text, a wrong tag or no tag is refused', () => {
  const key = nodeCrypto.randomBytes(32), iv = nodeCrypto.randomBytes(12);
  const c = shim.createCipheriv('aes-256-gcm', key, iv);
  const data = c.update('hello', 'utf8', 'hex') + c.final('hex');
  const open = (hex, tag) => { const d = shim.createDecipheriv('aes-256-gcm', key, iv); if (tag) d.setAuthTag(tag); return d.update(hex, 'hex', 'utf8') + d.final('utf8'); };
  assert.equal(open(data, c.getAuthTag()), 'hello');
  assert.throws(() => open((data[0] === '0' ? '1' : '0') + data.slice(1), c.getAuthTag()));
  assert.throws(() => open(data, new Uint8Array(16)));
  assert.throws(() => open(data));
  assert.throws(() => shim.createCipheriv('aes-256-cbc', key, iv));
  assert.throws(() => shim.createCipheriv('aes-256-gcm', key.subarray(16), iv));
});

test('an account saved as Base64 is kept and encrypted at the next start', async () => {
  const dir = dirOf();
  fs.writeFileSync(path.join(dir, 'ytm-accounts.enc'), old(ACCOUNTS));
  fs.writeFileSync(path.join(dir, '.ytm-master-key.bin'), 'cd'.repeat(32));
  const m = new YtmAuthManager(dir, await vaultOf(KEY));
  await m.init();
  assert.deepEqual(m.accounts, ACCOUNTS);
  assert.equal(read(dir).type, 'aes-256-gcm');
  assert.ok(!fs.existsSync(path.join(dir, '.ytm-master-key.bin')), 'the key file is gone');
  for (const f of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!text.includes('very-secret') && !Buffer.from(JSON.parse(text).data, 'base64').toString().includes('very-secret'));
  }
  const again = new YtmAuthManager(dir, await vaultOf(KEY));
  await again.init();
  assert.deepEqual(again.accounts, ACCOUNTS);
});

test('no key from the phone: saved accounts stay untouched, and nothing is saved unencrypted', async () => {
  const dir = dirOf();
  const good = new YtmAuthManager(dir, await vaultOf(KEY));
  await good.init();
  good.accounts = ACCOUNTS;
  assert.equal(await good.saveAccounts(), true);
  const before = fs.readFileSync(path.join(dir, 'ytm-accounts.enc'), 'utf8');
  fs.writeFileSync(path.join(dir, '.ytm-master-key.bin'), 'cd'.repeat(32));
  const bad = new YtmAuthManager(dir, await vaultOf(null));
  await bad.init();
  bad.accounts = [{ id: 'b', cookie: SECRET }];
  assert.equal(await bad.saveAccounts(), false);
  assert.throws(() => bad._encryptData('x'), /key store/);
  assert.equal(fs.readFileSync(path.join(dir, 'ytm-accounts.enc'), 'utf8'), before);
  // accounts from before phones could encrypt are still there meanwhile
  const dir2 = dirOf();
  fs.writeFileSync(path.join(dir2, 'ytm-accounts.enc'), old(ACCOUNTS));
  const m = new YtmAuthManager(dir2, await vaultOf(null));
  await m.init();
  assert.deepEqual(m.accounts, ACCOUNTS);
  assert.equal(read(dir2).type, 'base64');
});

test('the other services move over the same way', async () => {
  const m = new YtmAuthManager(dirOf(), await vaultOf(KEY));
  await m.init();
  let file = old({ active: { default: '1' }, accounts: [{ id: '1', token: SECRET, profiles: ['default'] }] });
  const make = (mgr) => new AccountStore({ read: () => file, write: (t) => { file = t; }, remove: () => { file = null; },
    encrypt: (p) => mgr._encryptData(p), decrypt: (o) => mgr._decryptData(o), outdated: (o) => mgr._isUnencrypted(o), valid: (a) => !!a.token });
  assert.equal(make(m).load().active().token, SECRET);
  assert.equal(JSON.parse(file).type, 'aes-256-gcm');
  assert.equal(make(m).load().active().token, SECRET);
  const before = file;
  const bad = new YtmAuthManager(dirOf(), await vaultOf(null));
  const st = make(bad).load();
  st.upsert({ id: '2', token: 'x' });
  assert.equal(st.save(), false);
  assert.equal(file, before);
});

test('a phone that never answers does not hold up the start', async () => {
  const warned = [];
  const v = await createSessionVault({ ask: () => new Promise(() => {}), wait: 20, warn: (m) => warned.push(m) });
  assert.equal(v.read(), null);
  assert.equal(warned.length, 1);
});

test('both phones offer the key and it is there before the server starts', () => {
  const src = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src('android', 'app', 'src', 'main', 'java', 'io', 'github', 'cloverscripts', 'muriel', 'MediaControlsPlugin.java'), /public void sessionKey\(/);
  const swift = src('ios', 'App', 'App', 'AppDelegate.swift');
  assert.match(swift, /CAPPluginMethod\(name: "sessionKey"/);
  assert.match(swift, /kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);
  const bridge = src('mobile', 'bridge.js');
  assert.ok(bridge.indexOf('__eclipseHardwareVault = ') < bridge.indexOf("server = require('../src/server/server.js')"));
});
