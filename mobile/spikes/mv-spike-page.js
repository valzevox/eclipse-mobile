// JavaScript / mobile/spikes/mv-spike-page.js / Phase 0 MV Spike Harness
(function () {
  if (typeof globalThis.__eclipseFetch !== 'function') {
    const isNative = typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform();
    if (isNative) {
      globalThis.__eclipseFetch = (u, o) => fetch(u, o);
    } else {
      globalThis.__eclipseFetch = (u, o = {}) => {
        const fwd = o.headers ? JSON.stringify(o.headers) : '{}';
        const nextHeaders = Object.assign({}, o.headers || {}, { 'x-fwd-headers': fwd });
        return fetch('/__proxy?url=' + encodeURIComponent(u), Object.assign({}, o, { headers: nextHeaders }));
      };
    }
  }

  const logEl = document.getElementById('log');
  const jsonOutEl = document.getElementById('json-out');
  const progressEl = document.getElementById('progress');
  const videoEl = document.getElementById('spike-video');
  const audioEl = document.getElementById('spike-audio');
  const stageEl = document.getElementById('stage');
  const results = [];
  let activeHls = null;
  let driftTimer = null;
  let testAbort = null;
  let stopRequested = false;

  const VIDEOS = ['hGu7BVQy5G0', 'Llw9Q6akRo4', '2Vv-BfVoq4g'];
  const CLIENTS = ['VISIONOS', 'IOS', 'ANDROID_VR'];
  const QUALITIES = ['360p', '480p', '720p', '1080p'];

  function log(msg, obj) {
    const line = `[mv-spike] ${new Date().toISOString().slice(11, 23)} ${msg}` + (obj ? ' ' + JSON.stringify(obj) : '');
    console.log(line);
    if (logEl) {
      logEl.textContent += line + '\n';
      logEl.scrollTop = logEl.scrollHeight;
    }
  }

  function saveResults() {
    try { localStorage.setItem('mv_spike_results', JSON.stringify(results)); } catch (_) {}
    if (jsonOutEl) jsonOutEl.textContent = JSON.stringify(results, null, 2);
  }

  function resetPlayers() {
    if (driftTimer) { clearInterval(driftTimer); driftTimer = null; }
    if (testAbort) { try { testAbort.abort(); } catch (_) {} testAbort = null; }
    if (activeHls) { try { activeHls.destroy(); } catch (_) {} activeHls = null; }
    const oldIframe = stageEl.querySelector('iframe');
    if (oldIframe) oldIframe.remove();
    videoEl.style.display = 'block';
    videoEl.removeAttribute('src');
    videoEl.load();
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function waitForPlaying(el, signal, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('playing timeout')), timeoutMs);
      el.addEventListener('playing', () => { clearTimeout(t); resolve(); }, { once: true, signal });
    });
  }

  async function setupMasterAudio(videoId) {
    try {
      const p = await window.MvTransportSpike.getPlayer(videoId, 'VISIONOS');
      const aFmt = window.MvTransportSpike.findAudioFormat251(p.adaptiveFormats);
      if (aFmt && aFmt.url) {
        audioEl.src = aFmt.url;
        await audioEl.play().catch(() => {});
        return 'audio-251';
      }
    } catch (_) {}
    return 'wallclock';
  }

  function computeSlope(points) {
    if (points.length < 2) return 0;
    const n = points.length;
    let sx = 0, sy = 0, sxy = 0, sx2 = 0;
    for (const [x, y] of points) { sx += x; sy += y; sxy += x * y; sx2 += x * x; }
    const denom = n * sx2 - sx * sx;
    if (!denom) return 0;
    const slopePerSec = (n * sxy - sx * sy) / denom;
    return Number((slopePerSec * 60).toFixed(4));
  }

  function startDriftMonitor(rec, driftRef) {
    rec.driftRef = driftRef;
    const drifts = [];
    const points = [];
    const t0 = performance.now();
    const startV = videoEl.currentTime || 0;
    driftTimer = setInterval(() => {
      if (videoEl.paused) return;
      const elapsedSec = (performance.now() - t0) / 1000;
      const refTime = driftRef === 'audio-251' && !audioEl.paused
        ? (audioEl.currentTime || 0)
        : startV + elapsedSec * (videoEl.playbackRate || 1);
      const signed = (videoEl.currentTime || 0) - refTime;
      drifts.push(signed);
      points.push([elapsedSec, signed]);
      const abs = drifts.map((x) => Math.abs(x)).sort((a, b) => a - b);
      rec.avgDrift = Number((drifts.reduce((a, b) => a + b, 0) / drifts.length).toFixed(3));
      rec.maxDrift = Number(abs[abs.length - 1].toFixed(3));
      rec.p95Drift = Number(abs[Math.floor(abs.length * 0.95)].toFixed(3));
      rec.driftSlope = computeSlope(points);
    }, 250);
  }

  async function runPlaybackWindow(rec, driftRef, signal) {
    await waitForPlaying(videoEl, signal, 20000);
    rec.firstFrameMs = Math.round(performance.now() - rec._t0);
    rec.resolution = `${videoEl.videoWidth}x${videoEl.videoHeight}`;
    rec.ok = true;

    if (driftRef === 'audio-251') {
      rec.startupOffsetSec = Number(((videoEl.currentTime || 0) - (audioEl.currentTime || 0)).toFixed(3));
      const seekP = new Promise((r) => videoEl.addEventListener('seeked', r, { once: true, signal }));
      videoEl.currentTime = audioEl.currentTime || 0;
      await Promise.race([seekP, sleep(5000)]);
    } else {
      rec.startupOffsetSec = 0;
    }

    startDriftMonitor(rec, driftRef);

    for (let i = 0; i < 60 && !stopRequested; i++) await sleep(1000);
    if (stopRequested) return;

    if (Number.isFinite(videoEl.duration) && videoEl.duration > 10) {
      const target = videoEl.duration * 0.5;
      const ts0 = performance.now();
      if (driftRef === 'audio-251') audioEl.currentTime = target;
      const seekP = new Promise((r) => videoEl.addEventListener('seeked', r, { once: true, signal }));
      videoEl.currentTime = driftRef === 'audio-251' ? (audioEl.currentTime || target) : target;
      await Promise.race([seekP, sleep(10000)]);
      rec.seek50Ms = Math.round(performance.now() - ts0);
    }
    for (let i = 0; i < 15 && !stopRequested; i++) await sleep(1000);
  }

  async function testA(videoId, clientName, quality, forceEngine = null) {
    resetPlayers();
    testAbort = new AbortController();
    const signal = testAbort.signal;
    const platform = (window.Capacitor && typeof window.Capacitor.getPlatform === 'function') ? window.Capacitor.getPlatform() : 'web';
    const canPlay = videoEl.canPlayType('application/vnd.apple.mpegurl');
    const engine = forceEngine || (platform === 'ios' ? 'native-hls' : 'hls.js');
    const rec = {
      method: engine === 'native-hls' ? 'A_native' : 'A_hlsjs',
      engine,
      canPlayType: canPlay,
      videoId,
      clientName,
      quality,
      ua: navigator.userAgent,
      stalls: 0,
      ok: false,
      _t0: performance.now(),
    };
    videoEl.addEventListener('waiting', () => { rec.stalls += 1; }, { signal });
    try {
      const driftRef = await setupMasterAudio(videoId);
      const p = await window.MvTransportSpike.getPlayer(videoId, clientName);
      rec.playability = p.playabilityStatus?.status;
      if (!p.hlsManifestUrl) throw new Error('No hlsManifestUrl');

      if (engine === 'native-hls') {
        videoEl.src = p.hlsManifestUrl;
      } else {
        const variants = await window.MvTransportSpike.listHlsVideoVariants(p.hlsManifestUrl, p.ua);
        const picked = window.MvTransportSpike.pickVariant(variants, quality);
        if (!picked.variant) throw new Error('No HLS variant');
        rec.variant = { height: picked.variant.height, codecs: picked.variant.codecs, bandwidth: picked.variant.bandwidth };
        const Loader = window.MvTransportSpike.createNativeHlsLoader(p.ua);
        const hls = new window.Hls({ loader: Loader });
        activeHls = hls;
        hls.on(window.Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) rec.hlsError = `${data.details} (${data.response?.code || 0})`;
        });
        hls.loadSource(picked.variant.url);
        hls.attachMedia(videoEl);
      }

      await videoEl.play().catch((e) => { rec.playErr = e.message; });
      await runPlaybackWindow(rec, driftRef, signal);
    } catch (e) {
      rec.error = e.message;
    }
    delete rec._t0;
    results.push(rec);
    saveResults();
    log('A done', rec);
    return rec;
  }

  async function testB(videoId, clientName, quality) {
    resetPlayers();
    testAbort = new AbortController();
    const signal = testAbort.signal;
    const rec = { method: 'B_MP4', videoId, clientName, quality, ua: navigator.userAgent, stalls: 0, ok: false, _t0: performance.now() };
    videoEl.addEventListener('waiting', () => { rec.stalls += 1; }, { signal });
    videoEl.addEventListener('error', () => { rec.videoError = videoEl.error?.code; }, { once: true, signal });
    try {
      const driftRef = await setupMasterAudio(videoId);
      const p = await window.MvTransportSpike.getPlayer(videoId, clientName);
      const fmts = window.MvTransportSpike.findMp4VideoFormats(p.adaptiveFormats);
      if (!fmts.length) throw new Error('No adaptive video-only URLs');
      const targetH = parseInt(quality, 10) || 720;
      fmts.sort((a, b) => Math.abs(a.height - targetH) - Math.abs(b.height - targetH));
      const chosen = fmts[0];
      rec.itag = chosen.itag;
      rec.codec = chosen.mimeType;
      rec.sentUa = p.ua;
      rec.byteProbes = await window.MvTransportSpike.probeByteRanges(chosen.url, p.ua, chosen.contentLength);

      videoEl.src = chosen.url;
      await videoEl.play().catch((e) => { rec.playErr = e.message; });
      await runPlaybackWindow(rec, driftRef, signal);
    } catch (e) {
      rec.error = e.message;
    }
    delete rec._t0;
    results.push(rec);
    saveResults();
    log('B done', rec);
    return rec;
  }

  async function testC(videoId) {
    resetPlayers();
    testAbort = new AbortController();
    const signal = testAbort.signal;
    videoEl.style.display = 'none';
    const rec = { method: 'C_IFRAME', videoId, events: [], ok: false };
    const iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&playsinline=1&mute=1&origin=${encodeURIComponent(location.origin)}`;
    stageEl.appendChild(iframe);
    window.addEventListener('message', (ev) => {
      if (!ev.data) return;
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) {} }
      if (m && m.event) rec.events.push({ event: m.event, info: m.info });
      if (m && m.event === 'onError') rec.onError = m.info;
      if (m && m.event === 'onStateChange' && m.info === 1) rec.ok = true;
    }, { signal });
    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch (_) {}
    }, { signal });
    await sleep(10000);
    results.push(rec);
    saveResults();
    log('C done', rec);
    return rec;
  }

  async function runMatrix() {
    stopRequested = false;
    const tasks = [];
    for (const v of VIDEOS) {
      for (const c of CLIENTS) {
        for (const q of QUALITIES) {
          tasks.push(() => testA(v, c, q, 'hls.js'));
        }
      }
      for (const c of CLIENTS) {
        tasks.push(() => testB(v, c, '720p'));
      }
      tasks.push(() => testC(v));
    }
    window.__mvMatrixDone = false;
    for (let i = 0; i < tasks.length && !stopRequested; i++) {
      if (progressEl) progressEl.textContent = `${i + 1}/${tasks.length}`;
      await tasks[i]();
    }
    window.__mvMatrixDone = true;
    if (progressEl) progressEl.textContent = `${results.length}/${tasks.length} DONE`;
    log('MATRIX COMPLETE', { total: results.length });
  }

  window.__mvSpikeResults = results;
  document.getElementById('video-preset').onchange = (e) => { document.getElementById('video-id').value = e.target.value; };
  document.getElementById('btn-a').onclick = () => { stopRequested = false; testA(document.getElementById('video-id').value.trim(), document.getElementById('client-name').value, document.getElementById('quality').value); };
  document.getElementById('btn-b').onclick = () => { stopRequested = false; testB(document.getElementById('video-id').value.trim(), document.getElementById('client-name').value, document.getElementById('quality').value); };
  document.getElementById('btn-c').onclick = () => { stopRequested = false; testC(document.getElementById('video-id').value.trim()); };
  document.getElementById('btn-stop').onclick = () => { stopRequested = true; resetPlayers(); log('Stopped by user'); };
  document.getElementById('btn-all').onclick = async () => {
    stopRequested = false;
    const id = document.getElementById('video-id').value.trim();
    const cl = document.getElementById('client-name').value;
    const q = document.getElementById('quality').value;
    await testA(id, cl, q, 'hls.js');
    if (!stopRequested) await testB(id, cl, q);
    if (!stopRequested) await testC(id);
  };
  document.getElementById('btn-matrix').onclick = runMatrix;
  document.getElementById('btn-copy').onclick = () => {
    saveResults();
    if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(results, null, 2)).catch(() => {});
  };
  document.getElementById('btn-save').onclick = () => {
    const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mv-spike-${Date.now()}.json`;
    a.click();
  };
  log('Spike ready', { ua: navigator.userAgent });
})();
