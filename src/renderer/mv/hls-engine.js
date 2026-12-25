// One <video> for music videos, always without sound. hls.js where the page has Media Source, else the system's own HLS
// (iPhone before iOS 17.1). The decoder is let go by unload().
(function (root) {
  'use strict';
  const hlsOk = () => !!(root.Hls && root.Hls.isSupported && root.Hls.isSupported());
  const nativeOk = () => !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');

  function createEngine({ onFrame, onError }) {
    const video = document.createElement('video');
    video.className = 'mv-video';
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('disableremoteplayback', '');
    video.preload = 'auto';
    let hls = null;
    let url = '';
    let shown = false;
    let late = 0.6;     // how long a seek takes on this phone, learned
    let seekAt = 0;
    let failing = false;
    const fail = (why) => { if (!url || failing) return; failing = true; onError(why); };
    const seen = () => { if (!url || shown || !video.videoWidth) return; shown = true; onFrame(); };
    video.addEventListener('loadeddata', seen);
    video.addEventListener('playing', seen);
    // the frames in video.css take the shape of the picture: an MV can be 16:9, 4:3 or wide as a film (an upright one stays inside a square)
    const shape = () => { if (video.videoWidth && video.videoHeight) document.documentElement.style.setProperty('--mv-ratio', Math.max(1, Math.min(2.4, video.videoWidth / video.videoHeight)).toFixed(4)); };
    video.addEventListener('loadedmetadata', shape);
    video.addEventListener('resize', shape);
    video.addEventListener('seeked', () => { if (seekAt) { late = late * 0.5 + Math.min(2, (performance.now() - seekAt) / 1000) * 0.5; seekAt = 0; } });
    video.addEventListener('error', () => { if (video.getAttribute('src') || hls) fail('video'); });

    function unload() {
      url = '';
      shown = false;
      seekAt = 0;
      failing = false;
      video.pause();
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
      if (video.getAttribute('src')) { video.removeAttribute('src'); video.load(); }
    }

    function load(next, at) {
      unload();
      url = next;
      const start = Math.max(0, at);
      if (hlsOk()) {
        const Hls = root.Hls;
        hls = new Hls({
          loader: root.EclipseFetchLoader.makeFetchLoader(), enableWorker: false, startPosition: start,
          maxBufferLength: 12, maxMaxBufferLength: 12, maxBufferSize: 16 * 1000 * 1000, backBufferLength: 3,
        });
        hls.on(Hls.Events.ERROR, (evt, info) => { if (info && info.fatal) fail(info.details || 'hls'); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
        video.addEventListener('loadedmetadata', () => { if (start > 0) video.currentTime = start; }, { once: true });
      }
    }

    return {
      video,
      load,
      unload,
      play() { if (url && video.paused) { const p = video.play(); if (p && p.catch) p.catch(() => {}); } },
      pause() { if (!video.paused) video.pause(); },
      seek(sec) { seekAt = performance.now(); video.currentTime = Math.max(0, sec); },
      starved: () => video.readyState < 3,
      late: () => late,
      loaded: () => !!url,
      shown: () => shown,
    };
  }

  root.EclipseMvEngine = { createEngine, supported: () => hlsOk() || nativeOk() };
})(window);
