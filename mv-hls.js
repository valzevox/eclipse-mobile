// JavaScript / mv-hls.js / Eclipse Mobile MV HLS stream resolver & hls.js native loader
(function (root) {
  'use strict';

  const VOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  const MAX_CACHE_TTL_MS = 30 * 60 * 1000;
  const EXPIRE_MARGIN_MS = 5 * 60 * 1000;

  let cachedVisitor = '';
  const playerCache = new Map();

  function getFetch() {
    if (typeof globalThis !== 'undefined' && typeof globalThis.__eclipseFetch === 'function') {
      return globalThis.__eclipseFetch;
    }
    if (typeof fetch === 'function') return fetch;
    throw new Error('__eclipseFetch is not available');
  }

  async function getVisitorId(force = false) {
    if (cachedVisitor && !force) return cachedVisitor;
    const fx = getFetch();
    const resp = await fx('https://www.youtube.com/', {
      headers: { 'User-Agent': VOS_UA, 'Accept-Language': 'en-US' },
    });
    const html = await resp.text();
    const m = html.match(/"VISITOR_DATA":"([^"]+)"/);
    cachedVisitor = m ? m[1] : '';
    return cachedVisitor;
  }

  function extractExpireMs(manifestUrl) {
    if (!manifestUrl) return 0;
    try {
      const m = String(manifestUrl).match(/[?/&]expire[=/](\d{9,12})/);
      if (m) return Number(m[1]) * 1000;
    } catch (_) {}
    return 0;
  }

  function computePlayerTtlMs(manifestUrl, nowMs = Date.now()) {
    const expireMs = extractExpireMs(manifestUrl);
    if (!expireMs) return MAX_CACHE_TTL_MS;
    const untilExpire = expireMs - nowMs - EXPIRE_MARGIN_MS;
    if (untilExpire <= 0) return 0;
    return Math.min(MAX_CACHE_TTL_MS, untilExpire);
  }

  async function getVisionPlayer(videoId, opts = {}) {
    const id = String(videoId || '').trim();
    if (!id) throw new Error('videoId is required');
    const now = Date.now();
    if (!opts.force) {
      const cached = playerCache.get(id);
      if (cached && cached.expiresAt > now) {
        return cached.data;
      }
      if (cached) playerCache.delete(id);
    }

    const fx = getFetch();
    const visitor = await getVisitorId(false).catch(() => '');
    const resp = await fx('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'User-Agent': VOS_UA,
        'Content-Type': 'application/json',
        'X-Youtube-Client-Name': '101',
        'X-Youtube-Client-Version': '1.02',
        Origin: 'https://www.youtube.com',
      },
      body: JSON.stringify({
        videoId: id,
        context: {
          client: {
            clientName: 'VISIONOS',
            clientVersion: '1.02',
            deviceMake: 'Apple',
            deviceModel: 'RealityDevice17,1',
            userAgent: VOS_UA,
            osName: 'visionOS',
            osVersion: '26.5.23O471',
            hl: 'en',
            timeZone: 'UTC',
            utcOffsetMinutes: 0,
            visitorData: visitor || undefined,
          },
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    });

    if (!resp.ok) {
      throw new Error(`VISIONOS player HTTP ${resp.status}`);
    }
    const json = await resp.json();
    const sd = json.streamingData || {};
    const hlsManifestUrl = sd.hlsManifestUrl || '';
    const ttlMs = computePlayerTtlMs(hlsManifestUrl, now);
    const expiresAt = ttlMs > 0 ? now + ttlMs : now;

    const result = {
      videoId: id,
      hlsManifestUrl,
      playabilityStatus: json.playabilityStatus || {},
      videoDetails: json.videoDetails || {},
      ua: VOS_UA,
      expiresAt,
    };

    if (ttlMs > 0) {
      playerCache.set(id, { data: result, expiresAt });
    }
    return result;
  }

  function parseHlsMasterPlaylist(text, masterUrl = 'https://manifest.googlevideo.com/master.m3u8') {
    const lines = String(text || '').split(/\r?\n/);
    const variants = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
      const attrs = line.slice('#EXT-X-STREAM-INF:'.length);
      const nextLine = (lines[i + 1] || '').trim();
      if (!nextLine || nextLine.startsWith('#')) continue;
      const resMatch = attrs.match(/RESOLUTION=(\d+)x(\d+)/i);
      const bwMatch = attrs.match(/BANDWIDTH=(\d+)/i);
      const fpsMatch = attrs.match(/FRAME-RATE=([\d.]+)/i);
      const codecsMatch = attrs.match(/CODECS="([^"]+)"/i);
      const codecs = codecsMatch ? codecsMatch[1] : '';
      let codecFamily = 'other';
      if (/avc1/i.test(codecs)) codecFamily = 'avc1';
      else if (/vp0?9/i.test(codecs)) codecFamily = 'vp09';
      else if (/av01/i.test(codecs)) codecFamily = 'av01';

      let resolvedUrl = nextLine;
      try {
        resolvedUrl = new URL(nextLine, masterUrl).toString();
      } catch (_) {}

      variants.push({
        width: resMatch ? Number(resMatch[1]) : 0,
        height: resMatch ? Number(resMatch[2]) : 0,
        bandwidth: bwMatch ? Number(bwMatch[1]) : 0,
        fps: fpsMatch ? Number(fpsMatch[1]) : 0,
        codecs,
        codecFamily,
        url: resolvedUrl,
      });
    }
    return variants;
  }

  async function listHlsVideoVariants(masterUrl, ua = VOS_UA) {
    const fx = getFetch();
    const resp = await fx(masterUrl, { headers: { 'User-Agent': ua } });
    if (!resp.ok) throw new Error(`Master m3u8 HTTP ${resp.status}`);
    const text = await resp.text();
    return parseHlsMasterPlaylist(text, masterUrl);
  }

  function pickVariant(variants, quality = 'auto') {
    if (!Array.isArray(variants) || variants.length === 0) {
      return { variant: null, fallback: false, reason: 'no variants' };
    }
    const qStr = String(quality || 'auto').toLowerCase();
    const targetH = qStr === 'auto' ? 720 : (parseInt(qStr, 10) || 720);

    const sortByCodecAndBw = (a, b) => {
      const aAvc = a.codecFamily === 'avc1' ? 1 : 0;
      const bAvc = b.codecFamily === 'avc1' ? 1 : 0;
      if (aAvc !== bAvc) return bAvc - aAvc;
      return (b.bandwidth || 0) - (a.bandwidth || 0);
    };

    const exact = variants.filter((v) => Number(v.height) === targetH).sort(sortByCodecAndBw);
    if (exact.length > 0) {
      return {
        variant: exact[0],
        fallback: false,
        reason: `exact ${exact[0].height}p ${exact[0].codecFamily}`,
      };
    }

    const lower = variants
      .filter((v) => Number(v.height) > 0 && Number(v.height) < targetH)
      .sort((a, b) => {
        if ((b.height || 0) !== (a.height || 0)) return (b.height || 0) - (a.height || 0);
        return sortByCodecAndBw(a, b);
      });
    if (lower.length > 0) {
      return {
        variant: lower[0],
        fallback: true,
        reason: `downgraded from ${targetH}p to ${lower[0].height}p ${lower[0].codecFamily}`,
      };
    }

    const allSorted = [...variants].sort((a, b) => {
      if ((a.height || 0) !== (b.height || 0)) return (a.height || 0) - (b.height || 0);
      return sortByCodecAndBw(a, b);
    });
    return {
      variant: allSorted[0],
      fallback: true,
      reason: `lowest available ${allSorted[0].height}p ${allSorted[0].codecFamily}`,
    };
  }

  function createNativeHlsLoader(ua = VOS_UA, onTrace = null) {
    return class NativeHlsLoader {
      constructor() {
        this.stats = {
          aborted: false,
          loaded: 0,
          total: 0,
          retry: 0,
          chunkCount: 0,
          bwEstimate: 0,
          loading: { start: 0, first: 0, end: 0 },
          parsing: { start: 0, end: 0 },
          buffering: { start: 0, first: 0, end: 0 },
        };
        this.context = null;
        this.controller = null;
        this._timeoutId = null;
      }
      abort() {
        this.stats.aborted = true;
        if (this._timeoutId) { clearTimeout(this._timeoutId); this._timeoutId = null; }
        if (this.controller) {
          try { this.controller.abort(); } catch (_) {}
        }
      }
      destroy() {
        this.abort();
        this.context = null;
      }
      async load(context, config, callbacks) {
        this.context = context;
        this.stats.aborted = false;
        this.stats.loading.start = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutMs = (config && config.timeout) ? config.timeout : 15000;
        let timedOut = false;
        this._timeoutId = setTimeout(() => {
          timedOut = true;
          this.abort();
          if (callbacks && typeof callbacks.onTimeout === 'function') {
            callbacks.onTimeout(this.stats, context, null);
          }
        }, timeoutMs);

        try {
          const fx = getFetch();
          const headers = { 'User-Agent': ua };
          if (context.rangeEnd) {
            headers.Range = `bytes=${context.rangeStart || 0}-${context.rangeEnd - 1}`;
          }
          const resp = await fx(context.url, {
            headers,
            signal: this.controller ? this.controller.signal : undefined,
          });
          if (this._timeoutId) { clearTimeout(this._timeoutId); this._timeoutId = null; }
          if (this.stats.aborted || timedOut) return;
          this.stats.loading.first = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (!resp.ok) {
            callbacks.onError({ code: resp.status, text: `HTTP ${resp.status}` }, context, null, this.stats);
            return;
          }
          let data;
          if (context.responseType === 'arraybuffer') {
            data = await resp.arrayBuffer();
            this.stats.loaded = data.byteLength;
            this.stats.total = data.byteLength;
          } else {
            data = await resp.text();
            this.stats.loaded = data.length;
            this.stats.total = data.length;
          }
          this.stats.loading.end = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (typeof onTrace === 'function') {
            const cl = resp.headers && typeof resp.headers.get === 'function' ? resp.headers.get('content-length') : null;
            onTrace({
              type: context.type || context.responseType,
              url: String(context.url).slice(0, 80),
              status: resp.status,
              contentLength: cl ? Number(cl) : null,
              bytes: this.stats.loaded,
              ms: Math.round(this.stats.loading.end - this.stats.loading.start),
            });
          }
          callbacks.onSuccess({ url: context.url, data }, this.stats, context, null);
        } catch (err) {
          if (this._timeoutId) { clearTimeout(this._timeoutId); this._timeoutId = null; }
          if (!this.stats.aborted && !timedOut) {
            callbacks.onError({ code: 0, text: err.message || String(err) }, context, null, this.stats);
          }
        }
      }
    };
  }

  function clearPlayerCache() {
    playerCache.clear();
  }

  const api = {
    VOS_UA,
    getVisitorId,
    getVisionPlayer,
    parseHlsMasterPlaylist,
    listHlsVideoVariants,
    pickVariant,
    createNativeHlsLoader,
    extractExpireMs,
    computePlayerTtlMs,
    clearPlayerCache,
  };

  if (typeof window !== 'undefined') {
    window.EclipseMvHls = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
