#!/usr/bin/env node
'use strict';
// Genius probe: tries the search and every way to the lyrics with several browser strings, and shows which answer.
// Run it on a computer with internet access (not part of npm test):
//   node scripts/probe-genius.js "Shape of You" "Ed Sheeran"

const title = process.argv[2] || 'Shape of You';
const artist = process.argv[3] || 'Ed Sheeran';
const TOKEN = '0DjpZAu_YhgKvA-rH-Owsvyc8OqAUG247u-LaQTHK7ZEvrARq_2S2Tn3Aszff_4q';
const UAS = {
  app: 'EclipseMusicPlayer/43.1.0',
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  geniusApp: 'Genius/8.0.5 (Android; Android 13; Pixel 7)',
  curl: 'curl/8.4.0',
};
const short = (s, n = 120) => { s = String(s == null ? '' : s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n) + '…' : s; };
async function get(url, headers = {}) {
  try { const r = await fetch(url, { headers }); return { status: r.status, text: await r.text() }; } catch (e) { return { error: e.message }; }
}

(async () => {
  console.log(`Genius probe for "${title}" / "${artist}"  (${new Date().toISOString()})`);
  const q = encodeURIComponent(`${title} ${artist}`);
  let hit = null;
  console.log('\n=== 1. search ===');
  for (const [name, ua] of Object.entries(UAS)) {
    const a = await get(`https://api.genius.com/search?q=${q}`, { Authorization: `Bearer ${TOKEN}`, 'User-Agent': ua });
    const p = await get(`https://genius.com/api/search/song?q=${q}`, { 'User-Agent': ua });
    console.log(`  ${name.padEnd(9)} api.genius.com ${a.error || a.status}   genius.com/api ${p.error || p.status}`);
    if (!hit) { try { hit = JSON.parse(a.text).response.hits[0].result; } catch (e) {} }
    if (!hit) { try { hit = JSON.parse(p.text).response.sections[0].hits[0].result; } catch (e) {} }
  }
  if (!hit) { console.log('\nno search answered: stop'); return; }
  console.log(`  hit: "${hit.title}" by "${hit.primary_artist && hit.primary_artist.name}" id=${hit.id} ${hit.url}`);

  console.log('\n=== 2. lyrics ===');
  for (const [name, ua] of Object.entries(UAS)) {
    const page = await get(hit.url, { 'User-Agent': ua, Accept: 'text/html' });
    const embed = await get(`https://genius.com/songs/${hit.id}/embed.js`, { 'User-Agent': ua });
    const has = (t) => (t && /data-lyrics-container|rg_embed_body|Lyrics/.test(t) ? ' +lyrics' : '');
    console.log(`  ${name.padEnd(9)} page ${page.error || page.status}${has(page.text)}   embed.js ${embed.error || embed.status}${has(embed.text)}`);
  }
  const embed = await get(`https://genius.com/songs/${hit.id}/embed.js`, { 'User-Agent': UAS.app });
  if (embed.text) console.log(`\n  embed.js start: ${short(embed.text, 300)}`);
  console.log('\nDONE: a 200 with +lyrics is a way the app can use.');
})();
