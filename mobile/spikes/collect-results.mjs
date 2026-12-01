import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || targets[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
ws.send(JSON.stringify({
  id: 1,
  method: 'Runtime.evaluate',
  params: {
    expression: '({ done: !!window.__mvMatrixDone, prog: document.getElementById("progress")?.textContent, res: window.__mvSpikeResults || JSON.parse(localStorage.getItem("mv_spike_results") || "[]") })',
    returnByValue: true,
  },
}));
const msg = await new Promise((r) => ws.addEventListener('message', (e) => r(JSON.parse(e.data)), { once: true }));
const d = msg.result?.result?.value || {};
console.log('done:', d.done, 'prog:', d.prog, 'count:', d.res?.length);
if (d.res?.length) {
  const outDir = path.join(__dirname, 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `mv-spike-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(d.res, null, 2));
  console.log('SAVED:', outFile);
  for (const r of d.res) {
    console.log(`${r.method} | ${r.videoId} | ${r.clientName || '-'} | ${r.quality || '-'} | ok=${r.ok} | ff=${r.firstFrameMs || '-'}ms | seek50=${r.seek50Ms || '-'}ms | drift(avg/p95/max/slope)=${r.avgDrift ?? '-'}/${r.p95Drift ?? '-'}/${r.maxDrift ?? '-'}/${r.driftSlope ?? '-'} | res=${r.resolution || '-'} | err=${r.error || r.hlsError || r.onError || r.videoError || '-'}`);
  }
}
ws.close();
