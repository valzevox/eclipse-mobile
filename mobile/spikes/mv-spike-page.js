// JavaScript / mobile/spikes/mv-spike-page.js / Phase 0b MV Spike Harness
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
    try { localStorage.setItem('mv_spike_results_p0b', JSON.stringify(results)); } catch (_) {}
    if (jsonOutEl) jsonOutEl.textContent = JSON.stringify(results, null, 2);
  }

  function resetPlayers() {
    if (driftTimer) { clearInterval(driftTimer); driftTimer = null; }
    if (testAbort) { try { testAbort.abort(); } catch (_) {} testAbort = null; }
    if (activeHls) { try { activeHls.destroy(); } catch (_) {} activeHls = null; }
    const oldIframe = stageEl.querySelector('iframe');
    if (oldIframe) oldIframe.remove();
    videoEl.style.display = 'block';
    videoEl.playbackRate = 1.0;
    videoEl.removeAttribute('src');
    videoEl.load();
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function waitForPlaying(el, signal, timeoutMs = 30000) {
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
    return Number((((n * sxy - sx * sy) / denom) * 60).toFixed(4));
  }

  function startDriftMonitor(rec, driftRef) {
    rec.driftRef = driftRef;
    rec.hardSeekCount = 0;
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

      // PC mv-sync-controller logic: hard-seek > 0.35s, nudge playbackRate > 0.08s
      if (Math.abs(signed) > 0.35) {
        videoEl.currentTime = refTime;
        videoEl.playbackRate = 1.0;
        rec.hardSeekCount += 1;
      } else if (Math.abs(signed) > 0.08) {
        videoEl.playbackRate = signed > 0 ? 0.96 : 1.04;
      } else if (videoEl.playbackRate !== 1.0) {
        videoEl.playbackRate = 1.0;
      }

      const abs = drifts.map((x) => Math.abs(x)).sort((a, b) => a - b);
      rec.avgDrift = Number((drifts.reduce((a, b) => a + b, 0) / drifts.length).toFixed(3));
      rec.maxDrift = Number(abs[abs.length - 1].toFixed(3));
      rec.p95Drift = Number(abs[Math.floor(abs.length * 0.95)].toFixed(3));
      rec.driftSlope = computeSlope(points);
    }, 250);
  }

  async function runPlaybackWindow(rec, driftRef, signal, durationSec = 30) {
    await waitForPlaying(videoEl, signal, 30000);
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

    for (let i = 0; i < durationSec && !stopRequested; i++) await sleep(1000);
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
    for (let i = 0; i < 10 && !stopRequested; i++) await sleep(1000);
  }

  async function testA(videoId, clientName, quality, opts = {}) {
    resetPlayers();
    testAbort = new AbortController();
    const signal = testAbort.signal;
    const canPlay = videoEl.canPlayType('application/vnd.apple.mpegurl');
    const engine = opts.forceEngine || 'hls.js';
    const rec = {
      method: engine === 'native-hls' ? 'A_native' : 'A_hlsjs',
      engine,
      canPlayType: canPlay,
      videoId,
      clientName,
      quality,
      tag: opts.tag || '',
      stalls: 0,
      ok: false,
      timeline: [],
      loaderTrace: [],
      hlsErrors: [],
      _t0: performance.now(),
    };
    const mark = (ev, extra) => rec.timeline.push({ t: Math.round(performance.now() - rec._t0), ev, ...(extra || {}) });
    videoEl.addEventListener('waiting', () => { rec.stalls += 1; }, { signal });

    try {
      const driftRef = opts.noAudio ? 'wallclock' : await setupMasterAudio(videoId);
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
        const Loader = window.MvTransportSpike.createNativeHlsLoader(p.ua, (tr) => {
          if (rec.loaderTrace.length < 15) rec.loaderTrace.push(tr);
        });
        const hls = new window.Hls({ loader: Loader });
        activeHls = hls;
        const E = window.Hls.Events;
        hls.on(E.MANIFEST_LOADING, () => mark('MANIFEST_LOADING'));
        hls.on(E.MANIFEST_LOADED, () => mark('MANIFEST_LOADED'));
        hls.on(E.MANIFEST_PARSED, () => mark('MANIFEST_PARSED'));
        hls.on(E.LEVEL_LOADED, (_e, d) => mark('LEVEL_LOADED', { frags: d.details?.fragments?.length }));
        hls.on(E.FRAG_LOADED, (_e, d) => {
          if (rec.timeline.filter((x) => x.ev === 'FRAG_LOADED').length < 5) {
            mark('FRAG_LOADED', { sn: d.frag?.sn, bytes: d.frag?.stats?.loaded });
          }
        });
        hls.on(E.BUFFER_APPENDED, () => {
          if (rec.timeline.filter((x) => x.ev === 'BUFFER_APPENDED').length < 3) mark('BUFFER_APPENDED');
        });
        hls.on(E.ERROR, (_e, data) => {
          rec.hlsErrors.push({ type: data.type, details: data.details, fatal: data.fatal, code: data.response?.code });
          if (data.fatal) rec.hlsError = `${data.details} (${data.response?.code || 0})`;
        });
        hls.loadSource(picked.variant.url);
        hls.attachMedia(videoEl);
      }

      await videoEl.play().catch((e) => { rec.playErr = e.message; });
      await runPlaybackWindow(rec, driftRef, signal, opts.durationSec || 30);
    } catch (e) {
      rec.error = e.message;
      rec.readyState = videoEl.readyState;
    }
    delete rec._t0;
    results.push(rec);
    saveResults();
    log('A done', { videoId, quality, tag: rec.tag, ok: rec.ok, ff: rec.firstFrameMs, err: rec.error });
    return rec;
  }

  async function testC(videoId, round = 1) {
    resetPlayers();
    testAbort = new AbortController();
    const signal = testAbort.signal;
    videoEl.style.display = 'none';
    const t0 = performance.now();
    const rec = { method: 'C_IFRAME', videoId, round, events: [], ok: false };
    const driftRef = await setupMasterAudio(videoId);
    rec.driftRef = driftRef;
    const drifts = [];

    const iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=1&playsinline=1&mute=1&origin=${encodeURIComponent(location.origin)}`;
    stageEl.appendChild(iframe);

    window.addEventListener('message', (ev) => {
      if (!ev.data) return;
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) {} }
      if (!m || !m.event) return;
      if (rec.events.length < 20) rec.events.push({ event: m.event, info: m.info });
      if (m.event === 'onReady') {
        try { iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*'); } catch (_) {}
      }
      if (m.event === 'onError') rec.onError = m.info;
      if (m.event === 'onStateChange' && m.info === 1 && !rec.ok) {
        rec.ok = true;
        rec.firstFrameMs = Math.round(performance.now() - t0);
      }
      if (m.event === 'infoDelivery' && m.info && typeof m.info.currentTime === 'number' && rec.ok) {
        const refT = driftRef === 'audio-251' && !audioEl.paused ? (audioEl.currentTime || 0) : ((performance.now() - t0) / 1000);
        const signed = m.info.currentTime - refT;
        drifts.push(signed);
        const abs = drifts.map((x) => Math.abs(x)).sort((a, b) => a - b);
        rec.avgDrift = Number((drifts.reduce((a, b) => a + b, 0) / drifts.length).toFixed(3));
        rec.maxDrift = Number(abs[abs.length - 1].toFixed(3));
        rec.p95Drift = Number(abs[Math.floor(abs.length * 0.95)].toFixed(3));
      }
    }, { signal });

    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch (_) {}
    }, { signal });

    for (let i = 0; i < 60 && !stopRequested; i++) await sleep(1000);
    if (!stopRequested && rec.ok) {
      const ts0 = performance.now();
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [90, true] }), '*');
      } catch (_) {}
      await sleep(2000);
      rec.seek50Ms = Math.round(performance.now() - ts0);
    }
    results.push(rec);
    saveResults();
    log('C done', { videoId, round, ok: rec.ok, ff: rec.firstFrameMs, onError: rec.onError });
    return rec;
  }

  async function runPhase0b() {
    stopRequested = false;
    const tasks = [
      () => testA('Llw9Q6akRo4', 'VISIONOS', '720p', { tag: 'diag-first', durationSec: 20 }),
      () => testA('Llw9Q6akRo4', 'VISIONOS', '720p', { tag: 'diag-noAudio', noAudio: true, durationSec: 20 }),
      () => testA('Llw9Q6akRo4', 'VISIONOS', '720p', { tag: 'diag-r1', durationSec: 15 }),
      () => testA('Llw9Q6akRo4', 'VISIONOS', '720p', { tag: 'diag-r2', durationSec: 15 }),
      () => testA('Llw9Q6akRo4', 'VISIONOS', '720p', { tag: 'diag-r3', durationSec: 15 }),
    ];
    for (const v of VIDEOS) {
      tasks.push(() => testA(v, 'VISIONOS', '720p', { forceEngine: 'native-hls', tag: 'A_native', durationSec: 20 }));
    }
    for (const v of VIDEOS) {
      tasks.push(() => testC(v, 1));
      tasks.push(() => testC(v, 2));
    }
    for (const v of VIDEOS) {
      for (const q of QUALITIES) {
        tasks.push(() => testA(v, 'VISIONOS', q, { tag: 'r1', durationSec: 25 }));
        tasks.push(() => testA(v, 'VISIONOS', q, { tag: 'r2', durationSec: 25 }));
      }
    }

    window.__mvMatrixDone = false;
    for (let i = 0; i < tasks.length && !stopRequested; i++) {
      if (progressEl) progressEl.textContent = `${i + 1}/${tasks.length}`;
      await tasks[i]();
    }
    window.__mvMatrixDone = true;
    if (progressEl) progressEl.textContent = `${results.length}/${tasks.length} DONE`;
    log('PHASE 0B COMPLETE', { total: results.length });
  }

  window.__mvSpikeResults = results;
  document.getElementById('video-preset').onchange = (e) => { document.getElementById('video-id').value = e.target.value; };
  document.getElementById('btn-a').onclick = () => { stopRequested = false; testA(document.getElementById('video-id').value.trim(), document.getElementById('client-name').value, document.getElementById('quality').value); };
  document.getElementById('btn-c').onclick = () => { stopRequested = false; testC(document.getElementById('video-id').value.trim()); };
  document.getElementById('btn-stop').onclick = () => { stopRequested = true; resetPlayers(); log('Stopped by user'); };
  document.getElementById('btn-p0b').onclick = runPhase0b;
  document.getElementById('btn-copy').onclick = () => {
    saveResults();
    if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(results, null, 2)).catch(() => {});
  };
  document.getElementById('btn-save').onclick = () => {
    const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mv-spike-p0b-${Date.now()}.json`;
    a.click();
  };
  log('Phase 0b Spike ready', { ua: navigator.userAgent });
})();
