'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { ScAccount } = require('../src/server/sc-account');

test('SoundCloud trending: system playlist ids filled in with /tracks, no sign-in header', async () => {
  const calls = [];
  const sc = new ScAccount({
    clientId: async () => 'cid',
    fetch: async (u, init) => {
      calls.push({ u, auth: init.headers.Authorization });
      const body = u.includes('/system-playlists/') ? { tracks: [{ id: 2 }, { id: 1 }] }
        : [{ id: 1, title: 'One', user: { username: 'A' }, permalink_url: 'https://soundcloud.com/a/one', duration: 1000 }, { id: 2, title: 'Two', user: { username: 'B' }, permalink_url: 'https://soundcloud.com/b/two', duration: 1000 }];
      return { ok: true, status: 200, json: async () => body };
    }
  });
  const tracks = await sc.charts();
  assert.deepStrictEqual(tracks.map((t) => t.title), ['Two', 'One'], 'chart order kept');
  assert.ok(calls[0].u.includes('trending-by-genre:all-genres'));
  assert.ok(calls.every((c) => !c.auth));
});

test('server and page: trending by source, avatar menu, profile picture', () => {
  const server = fs.readFileSync(path.join(__dirname, '../src/server/server.js'), 'utf8');
  assert.match(server, /if \(src && src !== 'youtube'\) return handleSourceTrending/);
  assert.match(server, /SP_TOP50 = \{ vn: '37i9dQZEVXbLdGSmz6xilI'/);
  const home = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/home.js'), 'utf8');
  assert.match(home, /if \(src !== 'youtube' && await renderSourceTrending\(sec, row, src\)\) return;/, 'falls back to the usual row');
  const acc = fs.readFileSync(path.join(__dirname, '../src/renderer/modules/accounts.js'), 'utf8');
  assert.match(acc, /EclipseAccountsMenu = accountsMenuSection/);
  assert.match(acc, /FIRST_ACCOUNT_KEY = 'eclipse_first_account'/);
  const prof = fs.readFileSync(path.join(__dirname, '../src/renderer/features/profiles.js'), 'utf8');
  assert.match(prof, /window\.EclipseAccountsMenu\(closeMenu\)/);
  assert.match(prof, /b\.closest\('\.acc-menu'\)/);
});
