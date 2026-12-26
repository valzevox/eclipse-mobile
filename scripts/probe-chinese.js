'use strict';
// Tries the lyrics sources on a set of Chinese song titles the way YouTube uploads name them, and prints one
// summary per song. Not part of npm test (it uses the network).
//
//   node scripts/probe-chinese.js                         (the built-in list)
//   node scripts/probe-chinese.js my-songs.txt            (one song per line: title | channel | seconds)
//   node scripts/probe-chinese.js --sources=netease,kugou (only some sources)
//   node scripts/probe-chinese.js --full                  (the whole probe-song output for every song)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.replace(/^--/, '').split('=')));
const file = args.find((a) => !a.startsWith('--'));

// title, channel, length in seconds (0 = unknown)
const BUILT_IN = [
  ['[Vietsub] Thời Không Sai Lệch - Ngải Thần | 错位时空 - 艾辰', 'Moah - Nhạc Trung Channel', 214],
  ['艾辰《错位时空》【动态歌词】', 'Lyrics Channel', 214],
  ['周杰倫 Jay Chou【說好的幸福呢】-Official Music Video', '周杰倫 Jay Chou', 0],
  ['周杰伦 - 晴天 (动态歌词/Lyrics)', '动态歌词', 269],
  ['邓紫棋 G.E.M. 《光年之外 LIGHT YEARS AWAY》MV', 'G.E.M. 邓紫棋', 0],
  ['毛不易 - 消愁 (歌词版)', '音乐', 0],
  ['薛之谦 - 演员 (动态歌词)', 'Lyrics', 0],
  ['林俊杰 JJ Lin - 江南 (Official Music Video)', 'JJ Lin', 0],
  ['【抖音】海来阿木 - 不如见一面 (动态歌词/Pinyin Lyrics)', '动态歌词', 0],
  ['[Vietsub] Phi Điểu Và Ve Sầu - Nhậm Nhiên | 飞鸟和蝉 - 任然', 'Nhạc Trung Hay', 0],
  ['[Vietsub+Pinyin] Hoa Hải - Châu Kiệt Luân | 花海 - 周杰伦', 'Vietsub Channel', 0],
  ['Tình Yêu Màu Nắng - Đoàn Thúy Trang ft. BigDaddy', 'Đoàn Thúy Trang', 0], // a Vietnamese song: nothing Chinese must go wrong
];

function readList(f) {
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => { const [t, c, d] = splitLine(l); return [t, c || '', Number(d) || 0]; });
}
// "title | channel | seconds": the last two " | " separate channel and seconds (titles have " | " in them too)
function splitLine(l) {
  const parts = l.split(' | ');
  if (parts.length >= 3 && /^\d+$/.test(parts[parts.length - 1].trim())) return [parts.slice(0, -2).join(' | '), parts[parts.length - 2], parts[parts.length - 1]];
  if (parts.length >= 2) return [parts.slice(0, -1).join(' | '), parts[parts.length - 1], 0];
  return [l, '', 0];
}

const songs = file ? readList(file) : BUILT_IN;
const probe = path.join(__dirname, 'probe-song.js');
const results = [];
for (const [title, channel, secs] of songs) {
  const a = [probe, title, channel, String(secs)];
  if (opt.sources) a.push(`--sources=${opt.sources}`);
  const r = spawnSync(process.execPath, a, { encoding: 'utf8', timeout: 180000, maxBuffer: 32 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  console.log('\n' + '='.repeat(100));
  console.log(`${title}   [${channel}]   ${secs || '?'}s`);
  if (opt.full) { console.log(out); }
  else {
    const pick = (re) => (out.match(re) || [])[0] || '';
    console.log('  ' + pick(/titles\s*:.*$/m));
    console.log('  ' + pick(/artists\s*:.*$/m));
    console.log('  ' + pick(/pairs asked.*$/m));
    const summary = out.split('=== summary')[1] || '';
    summary.split('\n').slice(1).filter((l) => /^\s{2}\S/.test(l) && !/^Read it/.test(l)).forEach((l) => console.log('  ' + l.trim()));
    const shown = out.split('\n').filter((l) => /^\s+\S+\s+->\s/.test(l));
    shown.forEach((l) => console.log('  app shows: ' + l.trim()));
    if (r.error) console.log('  ERROR ' + r.error.message);
  }
  const found = /^\s{2}\S+\s+(?:SYNCED|PLAIN)/m.test(out.split('=== summary')[1] || '');
  results.push([title, found]);
}
console.log('\n' + '='.repeat(100) + '\nRESULT');
for (const [t, ok] of results) console.log(`  ${ok ? 'OK  ' : 'NONE'}  ${t}`);
console.log(`\n${results.filter((x) => x[1]).length}/${results.length} songs have lyrics from at least one source.`);
console.log('Send the whole output; for a song marked NONE, run it again with --full to see every request.');
