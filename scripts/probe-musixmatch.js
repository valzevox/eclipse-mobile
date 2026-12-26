#!/usr/bin/env node
'use strict';
// Musixmatch probe: tries every known kind of client (app id, browser string, cookies) and shows which one gets a
// real token (not "000…") and real lyrics. Run it on a computer with internet access (not part of npm test):
//   node scripts/probe-musixmatch.js "Shape of You" "Ed Sheeran"

const title = process.argv[2] || 'Shape of You';
const artist = process.argv[3] || 'Ed Sheeran';
const BASE = 'https://apic-desktop.musixmatch.com/ws/1.1/';
const BASE_APIC = 'https://apic.musixmatch.com/ws/1.1/';
const short = (s, n = 90) => { s = String(s == null ? '' : s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n) + '…' : s; };
const CLIENTS = [
  { base: BASE, app: 'web-desktop-app-v1.0', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  { base: BASE, app: 'web-desktop-app-v1.0', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Musixmatch/0.19.4 Chrome/58.0.3029.110 Electron/1.7.6 Safari/537.36' },
  { base: BASE, app: 'mac-ios-v2.0', ua: 'Musixmatch/7.9.1 (iPhone; iOS 16.0; Scale/3.00)' },
  { base: BASE_APIC, app: 'mac-ios-v2.0', ua: 'Musixmatch/7.9.1 (iPhone; iOS 16.0; Scale/3.00)' },
  { base: BASE_APIC, app: 'android-player-v1.0', ua: 'Dalvik/2.1.0 (Linux; U; Android 13)' },
  { base: BASE_APIC, app: 'musixmatch-android-v7.0', ua: 'Dalvik/2.1.0 (Linux; U; Android 13)' },
  { base: BASE, app: 'community-app-v1.0', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
];

async function get(url, headers) {
  try {
    const r = await fetch(url, { headers });
    const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || '']).map((c) => c.split(';')[0]).filter(Boolean).join('; ');
    return { status: r.status, json: await r.json().catch(() => null), cookie };
  } catch (e) { return { error: e.message }; }
}

(async () => {
  console.log(`Musixmatch probe for "${title}" / "${artist}"  (${new Date().toISOString()})`);
  let winner = null;
  for (const c of CLIENTS) {
    console.log(`\n=== ${c.app} @ ${c.base.replace(/^https:\/\//, '').split('/')[0]}  ua "${short(c.ua, 40)}" ===`);
    const headers = { 'User-Agent': c.ua, Cookie: 'AWSELBCORS=0; AWSELB=0', Accept: 'application/json' };
    const t = await get(`${c.base}token.get?app_id=${c.app}&format=json&user_language=en&t=${Date.now()}`, headers);
    if (t.error) { console.log(`  token.get ERROR ${t.error}`); continue; }
    const h = t.json && t.json.message && t.json.message.header;
    const token = t.json && t.json.message && t.json.message.body && t.json.message.body.user_token;
    const real = token && !/^0+$/.test(token) && !/upgradeonly/i.test(token);
    console.log(`  token.get HTTP ${t.status} api ${h ? h.status_code : '?'}${h && h.hint ? ' hint ' + h.hint : ''} token ${token ? short(token, 16) : '(none)'} ${real ? 'REAL' : 'placeholder'}`);
    if (!real) continue;
    const cookieHeaders = { ...headers, Cookie: [headers.Cookie, t.cookie].filter(Boolean).join('; ') };
    const s = await get(`${c.base}track.search?app_id=${c.app}&format=json&usertoken=${encodeURIComponent(token)}&q_track=${encodeURIComponent(title)}&q_artist=${encodeURIComponent(artist)}&page_size=3&s_track_rating=desc`, cookieHeaders);
    const list = (s.json && s.json.message && s.json.message.body && s.json.message.body.track_list) || [];
    console.log(`  track.search HTTP ${s.status}: ${list.map((x) => `"${x.track.track_name}" by "${x.track.artist_name}"`).join(', ') || '(none)'}`);
    const first = list[0] && list[0].track;
    if (!first) continue;
    const sub = await get(`${c.base}track.subtitle.get?app_id=${c.app}&format=json&usertoken=${encodeURIComponent(token)}&track_id=${first.track_id}&subtitle_format=lrc`, cookieHeaders);
    const body = sub.json && sub.json.message && sub.json.message.body && sub.json.message.body.subtitle && sub.json.message.body.subtitle.subtitle_body;
    console.log(`  track.subtitle.get: ${body ? short(body.split('\n').slice(0, 2).join(' / ')) : '(none)'}`);
    if (body && !winner) winner = c;
  }
  console.log(`\nDONE: ${winner ? `a client that works: ${winner.app} @ ${winner.base}` : 'no kind of client got a real token: Musixmatch refuses this network'}.`);
})();
