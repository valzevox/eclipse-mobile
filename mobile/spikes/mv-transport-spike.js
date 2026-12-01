// JavaScript / mobile/spikes/mv-transport-spike.js / Phase 0 MV Transport Spike
// Isolated spike module — NOT imported by main app or release builds

const VOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const IOS_UA = 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
const ANDROID_VR_UA = 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; Quest 3 Build/SQ3A.220605.009.A1) gzip';

const CLIENTS = {
  VISIONOS: {
    ua: VOS_UA,
    headers: {
      'User-Agent': VOS_UA,
      'Content-Type': 'application/json',
      'X-Youtube-Client-Name': '101',
      'X-Youtube-Client-Version': '1.02',
      Origin: 'https://www.youtube.com',
    },
    buildContext: (visitor) => ({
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
    }),
  },
  IOS: {
    ua: IOS_UA,
    headers: {
      'User-Agent': IOS_UA,
      'Content-Type': 'application/json',
      'X-Youtube-Client-Name': '5',
      'X-Youtube-Client-Version': '19.45.4',
      Origin: 'https://www.youtube.com',
    },
    buildContext: (visitor) => ({
      client: {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        userAgent: IOS_UA,
        osName: 'iPhone',
        osVersion: '18.1.0.22B83',
        hl: 'en',
        timeZone: 'UTC',
        utcOffsetMinutes: 0,
        visitorData: visitor || undefined,
      },
    }),
  },
  ANDROID_VR: {
    ua: ANDROID_VR_UA,
    headers: {
      'User-Agent': ANDROID_VR_UA,
      'Content-Type': 'application/json',
      'X-Youtube-Client-Name': '28',
      'X-Youtube-Client-Version': '1.56.21',
      Origin: 'https://www.youtube.com',
    },
    buildContext: (visitor) => ({
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.56.21',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        userAgent: ANDROID_VR_UA,
        osName: 'Android',
        osVersion: '12L',
        hl: 'en',
        timeZone: 'UTC',
        utcOffsetMinutes: 0,
        visitorData: visitor || undefined,
      },
    }),
  },
};

let cachedVisitor = '';
async function getVisitorId(force = false) {
  if (cachedVisitor && !force) return cachedVisitor;
  const fx = globalThis.__eclipseFetch;
  const resp = await fx('https://www.youtube.com/', {
    headers: { 'User-Agent': VOS_UA, 'Accept-Language': 'en-US' },
  });
  const html = await resp.text();
  const m = html.match(/"VISITOR_DATA":"([^"]+)"/);
  cachedVisitor = m ? m[1] : '';
  return cachedVisitor;
}

async function getPlayer(videoId, clientName = 'VISIONOS') {
  const cfg = CLIENTS[clientName] || CLIENTS.VISIONOS;
  const fx = globalThis.__eclipseFetch;
  const visitor = await getVisitorId(false).catch(() => '');
  const resp = await fx('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: cfg.headers,
    body: JSON.stringify({
      videoId,
      context: cfg.buildContext(visitor),
      contentCheckOk: true,
      racyCheckOk: true,
    }),
  });
  const json = await resp.json();
  const sd = json.streamingData || {};
  return {
    hlsManifestUrl: sd.hlsManifestUrl || '',
    adaptiveFormats: Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [],
    playabilityStatus: json.playabilityStatus || {},
    ua: cfg.ua,
  };
}

async function listHlsVideoVariants(masterUrl, ua = VOS_UA) {
  const fx = globalThis.__eclipseFetch;
  const resp = await fx(masterUrl, { headers: { 'User-Agent': ua } });
  if (!resp.ok) throw new Error(`Master m3u8 HTTP ${resp.status}`);
  const text = await resp.text();
  const lines = text.split(/\r?\n/);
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

    variants.push({
      width: resMatch ? Number(resMatch[1]) : 0,
      height: resMatch ? Number(resMatch[2]) : 0,
      bandwidth: bwMatch ? Number(bwMatch[1]) : 0,
      fps: fpsMatch ? Number(fpsMatch[1]) : 0,
      codecs,
      codecFamily,
      url: new URL(nextLine, masterUrl).toString(),
    });
  }
  return variants;
}

function pickVariant(variants, quality = 'auto') {
  if (!Array.isArray(variants) || variants.length === 0) {
    return { variant: null, reason: 'no variants' };
  }
  const targetH = quality === 'auto' ? 720 : parseInt(String(quality), 10) || 720;
  const sorted = [...variants].sort((a, b) => {
    const aAvc = a.codecFamily === 'avc1' ? 1 : 0;
    const bAvc = b.codecFamily === 'avc1' ? 1 : 0;
    if (aAvc !== bAvc) return bAvc - aAvc;
    const aDiff = Math.abs((a.height || 0) - targetH);
    const bDiff = Math.abs((b.height || 0) - targetH);
    if (aDiff !== bDiff) return aDiff - bDiff;
    return (b.bandwidth || 0) - (a.bandwidth || 0);
  });
  const chosen = sorted[0];
  return {
    variant: chosen,
    reason: `picked ${chosen.height}p ${chosen.codecFamily} (target=${quality})`,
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
      this.stats.loading.start = performance.now();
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
        const fx = globalThis.__eclipseFetch;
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
        this.stats.loading.first = performance.now();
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
        this.stats.loading.end = performance.now();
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

function findMp4VideoFormats(adaptiveFormats = []) {
  return adaptiveFormats
    .filter((f) => f && f.url && typeof f.mimeType === 'string' && f.mimeType.startsWith('video/'))
    .map((f) => ({
      itag: f.itag,
      mimeType: f.mimeType,
      qualityLabel: f.qualityLabel || `${f.height || '?'}p`,
      width: f.width || 0,
      height: f.height || 0,
      bitrate: f.bitrate || 0,
      contentLength: Number(f.contentLength || 0),
      url: f.url,
    }));
}

function findAudioFormat251(adaptiveFormats = []) {
  return adaptiveFormats.find((f) => f && f.url && Number(f.itag) === 251)
    || adaptiveFormats.find((f) => f && f.url && typeof f.mimeType === 'string' && f.mimeType.startsWith('audio/'))
    || null;
}

async function probeByteRanges(url, ua, contentLength) {
  const fx = globalThis.__eclipseFetch;
  const ranges = ['0-262143', '1048576-1310719', '3145728-3407871'];
  if (contentLength > 262144) {
    ranges.push(`${contentLength - 262144}-${contentLength - 1}`);
  }
  const out = [];
  for (const r of ranges) {
    try {
      const resp = await fx(url, { headers: { 'User-Agent': ua, Range: `bytes=${r}` } });
      out.push({ range: r, mode: 'header', status: resp.status });
    } catch (e) {
      out.push({ range: r, mode: 'header', error: e.message });
    }
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.MvTransportSpike = {
    getPlayer,
    listHlsVideoVariants,
    pickVariant,
    createNativeHlsLoader,
    findMp4VideoFormats,
    findAudioFormat251,
    probeByteRanges,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getPlayer,
    listHlsVideoVariants,
    pickVariant,
    createNativeHlsLoader,
    findMp4VideoFormats,
    findAudioFormat251,
    probeByteRanges,
  };
}
