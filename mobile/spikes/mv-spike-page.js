// JavaScript / mobile/spikes/mv-spike-page.js / Phase 0 MV Spike Harness
(function () {
  const logEl = document.getElementById('log');
  const videoEl = document.getElementById('spike-video');
  const audioEl = document.getElementById('spike-audio');
  const stageEl = document.getElementById('stage');
  const results = [];
  let activeHls = null;
  let driftTimer = null;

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
  }

  function attachSyncMonitor(rec) {
    const drifts = [];
    driftTimer = setInterval(() => {
      if (!videoEl.paused && !audioEl.paused) {
        const d = Math.abs((videoEl.currentTime || 0) - (audioEl.currentTime || 0));
        drifts.push(d);
        rec.avgDrift = Number((drifts.reduce((a, b) => a + b, 0) / drifts.length).toFixed(3));
        rec.maxDrift = Number(Math.max(...drifts).toFixed(3));
      }
    }, 250);
  }

  async function testA(videoId, clientName, quality) {
    resetPlayers();
    const rec = { method: 'A_HLS', videoId, clientName, quality, ua: navigator.userAgent, ok: false };
    const t0 = performance.now();
    try {
      const p = await window.MvTransportSpike.getPlayer(videoId, clientName);
      rec.playability = p.playabilityStatus?.status;
      if (!p.hlsManifestUrl) throw new Error('No hlsManifestUrl');

      // iOS native HLS fallback check
      if (videoEl.canPlayType('application/vnd.apple.mpegurl') && typeof window.Hls === 'undefined') {
        videoEl.src = p.hlsManifestUrl;
        rec.note = 'Native HLS (WKWebView)';
      } else {
        const variants = await window.MvTransportSpike.listHlsVideoVariants(p.hlsManifestUrl, p.ua);
        const picked = window.MvTransportSpike.pickVariant(variants, quality);
        if (!picked.variant) throw new Error('No HLS variant');
        rec.codec = picked.variant.codecs;
        rec.pickReason = picked.reason;

        const Loader = window.MvTransportSpike.createNativeHlsLoader(p.ua);
        const hls = new window.Hls({ loader: Loader });
        activeHls = hls;
        hls.on(window.Hls.Events.ERROR, (_e, data) => {
          log('HLS ERROR', { type: data.type, details: data.details, fatal: data.fatal, code: data.response?.code });
          if (data.fatal) rec.error = `${data.details} (${data.response?.code || 0})`;
        });
        hls.loadSource(picked.variant.url);
        hls.attachMedia(videoEl);
      }

      videoEl.addEventListener('loadedmetadata', () => {
        rec.loadedMetadataMs = Math.round(performance.now() - t0);
        rec.resolution = `${videoEl.videoWidth}x${videoEl.videoHeight}`;
        log('A loadedmetadata', rec);
      }, { once: true });

      videoEl.addEventListener('playing', () => {
        rec.firstFrameMs = Math.round(performance.now() - t0);
        rec.ok = true;
        log('A playing', rec);
      }, { once: true });

      attachSyncMonitor(rec);
      await videoEl.play().catch((e) => { rec.playErr = e.message; });
    } catch (e) {
      rec.error = e.message;
      log('Test A failed', rec);
    }
    results.push(rec);
    return rec;
  }

  async function testB(videoId, clientName, quality) {
    resetPlayers();
    const rec = { method: 'B_MP4', videoId, clientName, quality, ok: false };
    const t0 = performance.now();
    try {
      const p = await window.MvTransportSpike.getPlayer(videoId, clientName);
      const fmts = window.MvTransportSpike.findMp4VideoFormats(p.adaptiveFormats);
      if (!fmts.length) throw new Error('No adaptive video-only URLs');
      const targetH = parseInt(quality, 10) || 720;
      fmts.sort((a, b) => Math.abs(a.height - targetH) - Math.abs(b.height - targetH));
      const chosen = fmts[0];
      rec.itag = chosen.itag;
      rec.codec = chosen.mimeType;
      videoEl.src = chosen.url;
      videoEl.addEventListener('error', () => {
        rec.error = `video.error code=${videoEl.error?.code}`;
        log('Test B video.error', rec);
      }, { once: true });
      videoEl.addEventListener('playing', () => {
        rec.firstFrameMs = Math.round(performance.now() - t0);
        rec.resolution = `${videoEl.videoWidth}x${videoEl.videoHeight}`;
        rec.ok = true;
        log('Test B playing', rec);
      }, { once: true });
      attachSyncMonitor(rec);
      await videoEl.play().catch((e) => { rec.playErr = e.message; });
    } catch (e) {
      rec.error = e.message;
      log('Test B failed', rec);
    }
    results.push(rec);
    return rec;
  }

  async function testC(videoId) {
    resetPlayers();
    videoEl.style.display = 'none';
    const rec = { method: 'C_IFRAME', videoId, messages: [], ok: false };
    const iframe = document.createElement('iframe');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&playsinline=1&mute=1&origin=${encodeURIComponent(location.origin)}`;
    stageEl.appendChild(iframe);
    const onMsg = (ev) => {
      if (!ev.data) return;
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) {} }
      rec.messages.push(m);
      if (m && m.event === 'onError') rec.error = `onError ${m.info}`;
      if (m && m.event === 'onStateChange' && m.info === 1) rec.ok = true;
      log('C msg', m);
    };
    window.addEventListener('message', onMsg);
    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch (_) {}
    });
    results.push(rec);
    return rec;
  }

  document.getElementById('btn-a').onclick = () => testA(
    document.getElementById('video-id').value.trim(),
    document.getElementById('client-name').value,
    document.getElementById('quality').value
  );
  document.getElementById('btn-b').onclick = () => testB(
    document.getElementById('video-id').value.trim(),
    document.getElementById('client-name').value,
    document.getElementById('quality').value
  );
  document.getElementById('btn-c').onclick = () => testC(document.getElementById('video-id').value.trim());
  document.getElementById('btn-all').onclick = async () => {
    const id = document.getElementById('video-id').value.trim();
    const cl = document.getElementById('client-name').value;
    const q = document.getElementById('quality').value;
    await testA(id, cl, q);
    await testB(id, cl, q);
    await testC(id);
  };
  document.getElementById('btn-copy').onclick = () => {
    const json = JSON.stringify(results, null, 2);
    if (navigator.clipboard) navigator.clipboard.writeText(json).catch(() => {});
    log('JSON_RESULTS', results);
  };
  log('Spike ready', { ua: navigator.userAgent });
})();
