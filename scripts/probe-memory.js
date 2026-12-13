'use strict';
// Measures how much memory Eclipse uses on an Android phone plugged in over USB, every few seconds, while you use
// the app. Not part of npm test.
//
//   node scripts/probe-memory.js                 (3 minutes, every 5 s)
//   node scripts/probe-memory.js 300 10          (300 s, every 10 s)
//   node scripts/probe-memory.js 180 5 com.valzevox.eclipsemobile.vivo   (another package name)
//
// Needs adb (Android platform-tools) in PATH and USB debugging turned on. Use the app normally while it runs:
// play songs, open lyrics, scroll a long playlist, open Now playing, lock the screen for a while.
const { execFileSync } = require('child_process');

const [secs = '180', every = '5', pkgArg] = process.argv.slice(2);
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function findPackage() {
  if (pkgArg) return pkgArg;
  const list = adb('shell', 'pm', 'list', 'packages').split(/\r?\n/).map((l) => l.replace(/^package:/, '').trim());
  return list.find((p) => p === 'com.valzevox.eclipsemobile') || list.find((p) => /eclipse/i.test(p)) || 'com.valzevox.eclipsemobile';
}

// dumpsys meminfo: total PSS and the parts that matter (Java heap, native heap = WebView/JS, graphics)
function sample(pkg) {
  const out = adb('shell', 'dumpsys', 'meminfo', pkg);
  const num = (re) => { const m = out.match(re); return m ? Math.round(Number(m[1]) / 1024) : null; };
  return {
    total: num(/TOTAL PSS:\s+(\d+)/) ?? num(/TOTAL\s+(\d+)/),
    java: num(/Java Heap:\s+(\d+)/),
    native: num(/Native Heap:\s+(\d+)/),
    graphics: num(/Graphics:\s+(\d+)/),
    code: num(/Code:\s+(\d+)/),
    other: num(/Private Other:\s+(\d+)/),
    views: (out.match(/Views:\s+(\d+)/) || [])[1] || '?',
    webviews: (out.match(/WebViews:\s+(\d+)/) || [])[1] || '?',
  };
}

let pkg;
try { adb('version'); pkg = findPackage(); } catch (e) {
  console.error('adb was not found or no phone is connected. Install Android platform-tools, plug the phone in with USB debugging on, then run again.');
  process.exit(1);
}
console.log(`package: ${pkg}   ${secs}s, every ${every}s   (MB, PSS)`);
console.log('time    total   java  native  graphics  code  other');
const rows = [];
const t0 = Date.now();
const tick = () => {
  let s;
  try { s = sample(pkg); } catch (e) { console.log('  (app not running?)'); return; }
  rows.push(s);
  const t = Math.round((Date.now() - t0) / 1000);
  const f = (v, w) => String(v ?? '-').padStart(w);
  console.log(`${f(t + 's', 5)} ${f(s.total, 7)} ${f(s.java, 6)} ${f(s.native, 7)} ${f(s.graphics, 9)} ${f(s.code, 5)} ${f(s.other, 6)}`);
};
tick();
const timer = setInterval(tick, Number(every) * 1000);
setTimeout(() => {
  clearInterval(timer);
  const tot = rows.map((r) => r.total).filter((v) => v != null);
  if (!tot.length) return console.log('no samples');
  const first = tot[0], last = tot[tot.length - 1], max = Math.max(...tot);
  console.log(`\nstart ${first} MB, end ${last} MB, peak ${max} MB, change ${last - first >= 0 ? '+' : ''}${last - first} MB`);
  console.log('Send the whole output. Steady growth while doing the same thing points to a leak; a high but flat number is just size.');
}, Number(secs) * 1000 + 200);
