// Node 22+ CDP runner for MuMu MV Transport Spike (zero extra dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
  const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || targets[0];
  if (!page || !page.webSocketDebuggerUrl) {
    throw new Error('No WebView DevTools target found on 127.0.0.1:9222');
  }
  console.log('[cdp] Connecting to', page.url, page.webSocketDebuggerUrl);

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r?.result?.value;
  };

  // Navigate to spike page
  await evalJs("location.href = '/spikes/mv-spike.html'");
  await new Promise((r) => setTimeout(r, 2500));

  // Click Run Matrix
  await evalJs("document.getElementById('btn-matrix').click()");
  console.log('[cdp] Clicked #btn-matrix, polling progress...');

  let lastProg = '';
  while (true) {
    await new Promise((r) => setTimeout(r, 5000));
    const state = await evalJs("({ done: !!window.__mvMatrixDone, prog: document.getElementById('progress')?.textContent, count: (window.__mvSpikeResults || []).length })");
    if (state && state.prog !== lastProg) {
      lastProg = state.prog;
      console.log('[cdp] Progress:', state.prog, 'results:', state.count);
    }
    if (state && state.done) break;
  }

  const results = await evalJs('window.__mvSpikeResults || []');
  const outDir = path.join(__dirname, 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `mv-spike-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log('[cdp] Saved', results.length, 'results to', outFile);
  ws.close();
}

main().catch((e) => {
  console.error('[cdp] ERROR:', e);
  process.exit(1);
});
