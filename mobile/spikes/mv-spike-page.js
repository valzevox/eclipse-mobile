// JavaScript / mobile/spikes/mv-spike-page.js / Phase 0 MV Spike Harness
(function () {
  if (typeof globalThis.__eclipseFetch !== 'function') {
    const isNative = typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform();
    if (isNative) {
      globalThis.__eclipseFetch = (u, o) => fetch(u, o);
      console.log('[mv-spike] __eclipseFetch: native Capacitor fetch');
    } else {
      globalThis.__eclipseFetch = (u, o = {}) => {
        const fwd = o.headers ? JSON.stringify(o.headers) : '{}';
        const nextHeaders = Object.assign({}, o.headers || {}, { 'x-fwd-headers': fwd });
        return fetch('/__proxy?url=' + encodeURIComponent(u), Object.assign({}, o, { headers: nextHeaders }));
      };
      console.log('[mv-spike] __eclipseFetch: desktop /__proxy');
    }
  }

  const logEl = document.getElementById('log');
  const jsonOutEl = document.getElementById('json-out');
  const videoEl = document.getElementById('spike-video');
  const audioEl = document.getElementById('spike-audio');
  const stageEl = document.getElementById('stage');
  const results = [];
  let activeHls = null;
  let driftTimer = null;
  let stopRequested = false;

  function log(msg, obj) {
    const line = `[mv-spike] ${new Date().toISOString().slice(11, 23)} ${msg}` + (obj ? ' ' + JSON.stringify(obj) : '');
    console.log(line);
    if (logEl) {
      logEl.textContent += line + '\n';
      logEl.scrollTop = logEl.scrollHeight;
    }
  }

  function resetPlayers() {
    if (driftTimer) { clearInterval(driftTimer); driftTimer = null; }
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

  function waitForPlaying(el, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('playing timeout')), timeoutMs);
      const onPlay = () => { clearTimeout(t); resolve(); };
      el.addEventListener('playing', onPlay, { once: true });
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

  function startDriftMonitor(rec, driftRef) {
    rec.driftRef = driftRef;
    const drifts = [];
    const t0 = performance.now();
    const startV = videoEl.currentTime || 0;
    driftTimer = setInterval(() => {
      if (videoEl.paused) return;
      const refTime = driftRef === 'audio-251' && !audioEl.paused
        ? (audioEl.currentTime || 0)
        : startV + ((performance.now() - t0) / 1000) * (videoEl.playbackRate || 1);
      const signed = (videoEl.currentTime || 0) - refTime;
      drifts.push(signed);
      const abs = drifts.map((x) => Math.abs(x)).sort((a, b) => a - b);
      rec.avgDrift = Number((drifts.reduce((a, b) => a + b, 0) / drifts.length).toFixed(3));
      rec.maxDrift = Number(abs[abs.length - 1].toFixed(3));
      rec.p95Drift = Number(abs[Math.floor(abs.length * 0.95)].toFixed(3));
    }, 250);
  }

  async function runPlaybackWindow(rec, driftRef) {
    await waitForPlaying(videoEl, 20000);
    rec.firstFrameMs = Math.round(performance.now() - rec._t0);
    rec.resolution = `${videoEl.videoWidth}x${videoEl.videoHeight}`;
    rec.ok = true;
    startDriftMonitor(rec, driftRef);

    // 60s drift measurement (abortable via Stop)
    for (let i = 0; i < 60 && !stopRequested; i++) await sleep(1000);
    if (stopRequested) return;

    // Seek to 50%
    if (Number.isFinite(videoEl.duration) && videoEl.duration > 10) {
      const target = videoEl.duration * 0.5;
      const ts0 = performance.now();
      const seekP = new Promise((r) => videoEl.addEventListener('seeked', r, { once: true }));
      videoEl.currentTime = target;
      if (driftRef === 'audio-251') audioEl.currentTime = target;
      await Promise.race([seekP, sleep(10000)]);
      rec.seek50Ms = Math.round(performance.now() - ts0);
    }
    for (let i = 0; i < 15 && !stopRequested; i++) await sleep(1000);
  }

  async function testA(videoId, clientName, quality) {
    resetPlayers();
    const rec = { method: 'A_HLS', videoId, clientName, quality, ua: navigator.userAgent, stalls: 0, ok: false, _t0: performance.now() };
    videoEl.addEventListener('waiting', () => { rec.stalls += 1; });
    try {
      const driftRef = await setupMasterAudio(videoId);
      const p = await window.MvTransportSpike.getPlayer(videoId, clientName);
      rec.playability = p.playabilityStatus?.status;
      if (!p.hlsManifestUrl) throw new Error('No hlsManifestUrl');

      if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        rec.engine = 'native-hls';
        videoEl.src = p.hlsManifestUrl;
      } else {
        rec.engine = 'hls.js';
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
      await runPlaybackWindow(rec, driftRef);
    } catch (e) {
      rec.error = e.message;
    }
    delete rec._t0;
    results.push(rec);
    log('A done', rec);
    return rec;
  }

  async function testB(videoId, clientName, quality) {
    resetPlayers();
    const rec = { method: 'B_MP4', videoId, clientName, quality, ua: navigator.userAgent, stalls: 0, ok: false, _t0: performance.now() };
    videoEl.addEventListener('waiting', () => { rec.stalls += 1; });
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
      videoEl.addEventListener('error', () => { rec.videoError = videoEl.error?.code; }, { once: true });
      await videoEl.play().catch((e) => { rec.playErr = e.message; });
      await runPlaybackWindow(rec, driftRef);
    } catch (e) {
      rec.error = e.message;
    }
    delete rec._t0;
    results.push(rec);
    log('B done', rec);
    return rec;
  }

  async function testC(videoId) {
    resetPlayers();
    videoEl.style.display = 'none';
    const rec = { method: 'C_IFRAME', videoId, events: [], ok: false };
    const iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&playsinline=1&mute=1&origin=${encodeURIComponent(location.origin)}`;
    stageEl.appendChild(iframe);
    const onMsg = (ev) => {
      if (!ev.data) return;
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) {} }
      if (m && m.event) rec.events.push({ event: m.event, info: m.info });
      if (m && m.event === 'onError') rec.onError = m.info;
      if (m && m.event === 'onStateChange' && m.info === 1) rec.ok = true;
    };
    window.addEventListener('message', onMsg);
    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch (_) {}
    });
    await sleep(10000);
    window.removeEventListener('message', onMsg);
    results.push(rec);
    log('C done', rec);
    return rec;
  }

  document.getElementById('video-preset').onchange = (e) => {
    document.getElementById('video-id').value = e.target.value;
  };
  document.getElementById('btn-a').onclick = () => { stopRequested = false; testA(document.getElementById('video-id').value.trim(), document.getElementById('client-name').value, document.getElementById('quality').value); };
  document.getElementById('btn-b').onclick = () => { stopRequested = false; testB(document.getElementById('video-id').value.trim(), document.getElementById('client-name').value, document.getElementById('quality').value); };
  document.getElementById('btn-c').onclick = () => { stopRequested = false; testC(document.getElementById('video-id').value.trim()); };
  document.getElementById('btn-stop').onclick = () => { stopRequested = true; resetPlayers(); log('Stopped by user'); };
  document.getElementById('btn-all').onclick = async () => {
    stopRequested = false;
    const id = document.getElementById('video-id').value.trim();
    const cl = document.getElementById('client-name').value;
    const q = document.getElementById('quality').value;
    await testA(id, cl, q);
    if (!stopRequested) await testB(id, cl, q);
    if (!stopRequested) await testC(id);
    if (jsonOutEl) jsonOutEl.textContent = JSON.stringify(results, null, 2);
  };
  document.getElementById('btn-copy').onclick = () => {
    const json = JSON.stringify(results, null, 2);
    if (jsonOutEl) jsonOutEl.textContent = json;
    if (navigator.clipboard) navigator.clipboard.writeText(json).catch(() => {});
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
