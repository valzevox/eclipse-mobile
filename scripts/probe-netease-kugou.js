#!/usr/bin/env node
'use strict';
// Follows the NetEase and KuGou lyrics lookups of server.js step by step, over https and over http, and prints
// what each step gets back, so it shows which step fails. Run it on a computer with internet access
// (it is not part of npm test):
//   node scripts/probe-netease-kugou.js "Goodbye" "Park Hyo Shin" 241
// The phone refuses plain http, so an "https" line that fails while the "http" one works means the app will not get it.

const https = require('node:https');
const http = require('node:http');
const zlib = require('node:zlib');

const title = process.argv[2] || 'Goodbye';
const artist = process.argv[3] || 'Park Hyo Shin';
const duration = Number(process.argv[4]) || 0;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';

function get(url, headers = {}) {
  const mod = url.startsWith('https:') ? https : http;
  return new Promise((resolve) => {
    const started = Date.now();
    const req = mod.get(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'identity', ...headers }, timeout: 8000 }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => {
        let buf = Buffer.concat(parts);
        try { if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf); } catch (e) {}
        resolve({ status: res.statusCode, location: res.headers.location, body: buf.toString('utf8'), ms: Date.now() - started });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout after 8s')));
    req.on('error', (e) => resolve({ error: e.message, ms: Date.now() - started }));
  });
}
const json = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const short = (s, n = 300) => (String(s || '').length > n ? String(s).slice(0, n) + ' …' : String(s || ''));
const line = (proto, r) => `${proto.padEnd(5)} ${r.error ? 'ERROR ' + r.error : 'HTTP ' + r.status + (r.location ? ' -> ' + r.location : '')} in ${r.ms}ms`;
const step = (n) => console.log(`\n=== ${n} ===`);

async function both(pathQ, host, headers) {
  const out = {};
  for (const proto of ['https', 'http']) {
    const r = await get(`${proto}://${host}${pathQ}`, headers);
    console.log(line(proto, r));
    out[proto] = r;
  }
  return out;
}

(async () => {
  console.log(`NetEase / KuGou probe for "${title}" / "${artist}" ${duration ? duration + 's' : ''}  (${new Date().toISOString()})`);

  // ---------- NetEase ----------
  const NE = { Referer: 'https://music.163.com' };
  const q = `${title} ${artist}`.trim();
  let ns = null, nj = null, songs = [];
  // the old /web search now answers in an encrypted string; the others are tried to see which still answers plainly
  for (const ep of ['/api/search/get/web', '/api/search/get', '/api/cloudsearch/pc']) {
    step(`NetEase 1. search ${ep}`);
    const r = await both(`${ep}?s=${encodeURIComponent(q)}&type=1&limit=20`, 'music.163.com', NE);
    const j = json((r.https && !r.https.error && r.https.body) || '');
    const list = (j && j.result && Array.isArray(j.result.songs) && j.result.songs) || [];
    console.log(`  https: ${list.length} songs${list.length ? '' : '  answer: ' + short(r.https && r.https.body, 160)}`);
    if (!songs.length && list.length) { ns = r; nj = j; songs = list; }
  }
  console.log(`${songs.length} songs:`);
  for (const s of songs) console.log(` - id=${s.id}  "${s.name}"  by "${(s.artists || s.ar || []).map((a) => a.name).join(', ')}"  ${Math.round((s.duration || s.dt || 0) / 1000)}s`);
  if (songs[0]) {
    step(`NetEase 2. lyrics (song ${songs[0].id})`);
    const nl = await both(`/api/song/lyric?id=${songs[0].id}&lv=1&kv=1&tv=-1`, 'music.163.com', NE);
    const lj = json((nl.https && !nl.https.error && nl.https.body) || (nl.http && nl.http.body));
    const lrc = lj && lj.lrc && lj.lrc.lyric;
    console.log(lrc ? short(lrc, 400) : 'no lyrics in the answer: ' + short(JSON.stringify(lj)));
  }

  // ---------- KuGou ----------
  step('KuGou 1. search');
  const keyword = `${artist} - ${title}`;
  const ks = await both(`/search?ver=1&man=yes&client=pc&keyword=${encodeURIComponent(keyword)}&duration=${Math.round(duration * 1000)}&hash=`, 'lyrics.kugou.com');
  const kj = json((ks.https && !ks.https.error && ks.https.body) || (ks.http && ks.http.body));
  const cands = (kj && kj.candidates) || [];
  if (!kj) console.log('not JSON:', short((ks.https && ks.https.body) || ''));
  console.log(`${cands.length} candidates:`);
  for (const c of cands.slice(0, 5)) console.log(` - id=${c.id}  "${c.song || c.songname || ''}"  by "${c.singer || c.singername || ''}"  ${Math.round((c.duration || 0) / 1000)}s  file="${c.filename || ''}"`);
  if (cands[0]) {
    step(`KuGou 2. download (id ${cands[0].id})`);
    const kd = await both(`/download?ver=1&client=pc&id=${cands[0].id}&accesskey=${cands[0].accesskey}&fmt=lrc&charset=utf8`, 'lyrics.kugou.com');
    const dj = json((kd.https && !kd.https.error && kd.https.body) || (kd.http && kd.http.body));
    console.log(dj && dj.content ? short(Buffer.from(dj.content, 'base64').toString('utf8'), 400) : 'no content: ' + short(JSON.stringify(dj)));
  }

  console.log('\nDONE: look at the "https" lines; the phone can only use those.');
})();
