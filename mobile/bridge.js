// Runs Eclipse's own server.js inside the iOS app and makes app.js think it is talking to the
// desktop backend on 127.0.0.1. Loaded before app.js.
const { Capacitor, CapacitorHttp } = require('@capacitor/core');
const store = require('./shims/store');
const http = require('./shims/http');
const fs = require('./shims/fs');
const { CACHE_DIR: TRACKS_DIR } = require('./shims/platform');
const { createAacPack } = require('./aac-pack');
const { enforceCacheLimit } = require('./cache-limit');
const electronAPI = require('./electron-api');
const scRoute = require('./sc-route');
const { createLanes } = require('./fetch-lanes');
const { createFreeMemory } = require('./free-memory');
const { createFetchBytes } = require('./fetch-bytes');
const { createLazyImages } = require('./lazy-images');
const { createSessionVault } = require('./session-vault');

// ---- error log ("Fehlerlog teilen" in Settings): last 300 warnings/errors, kept across restarts ----
const LOG_KEY = 'eclipse_debug_log';
const logLines = (() => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { return []; } })();
let logSaveTimer = null;
function eclipseLog(level, msg) {
  logLines.push(`${new Date().toISOString()} ${level.toUpperCase()} ${String(msg).slice(0, 500)}`);
  if (logLines.length > 300) logLines.splice(0, logLines.length - 300);
  clearTimeout(logSaveTimer);
  logSaveTimer = setTimeout(() => { try { localStorage.setItem(LOG_KEY, JSON.stringify(logLines)); } catch (e) {} }, 500);
}
for (const level of ['warn', 'error']) {
  const orig = console[level].bind(console);
  // a cyclic object made JSON.stringify throw, which turned every such log call into an exception
  const str = (a) => { if (a && a.stack) return a.stack; if (typeof a !== 'object') return String(a); try { return JSON.stringify(a); } catch (e) { return String(a); } };
  console[level] = (...args) => { eclipseLog(level, args.map(str).join(' ')); orig(...args); };
}
window.addEventListener('error', (e) => eclipseLog('error', `${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => eclipseLog('error', `unhandled: ${(e.reason && (e.reason.stack || e.reason.message)) || e.reason}`));
if (Capacitor.getPlatform() === 'android') {
  const memory = createFreeMemory({
    trim: () => { if (window.EclipseNative && window.EclipseNative.trimMemory) window.EclipseNative.trimMemory(); },
    hidden: () => document.hidden,
    busy: () => document.body.classList.contains('mv-busy') || document.body.classList.contains('canvas-video'),
  });
  document.addEventListener('visibilitychange', memory.seen);
  window.addEventListener('eclipse:video-gone', memory.videoGone);
}
// for mobile-ui.js (a plain script): trim the song cache right after the limit is lowered
window.EclipseCache = { enforceLimit: () => enforceCacheLimit() };
window.EclipseLog = {
  add: eclipseLog,
  text: () => { const b = window.ECLIPSE_BUILD || window.ECLIPSE_BUILD || {}; return [`Eclipse ${b.version ? `v${b.version}` : ''} ${navigator.userAgent}`, `platform: ${Capacitor.getPlatform()}`, ...logLines].join('\n'); },
  clear: () => { logLines.length = 0; try { localStorage.removeItem(LOG_KEY); } catch (e) {} },
};

const PORT = 38472;
const BASE = `http://127.0.0.1:${PORT}/`;
const MIME = { '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.opus': 'audio/ogg', '.webm': 'audio/webm', '.flac': 'audio/flac', '.wav': 'audio/wav', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };
const mimeOf = (p) => MIME[(p.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase()];

// ---- outbound HTTP without CORS ----
// In the app, CapacitorHttp has already replaced window.fetch with native networking.
// In a desktop browser (dev harness) requests go through the dev server's /__proxy.
const pageFetch = window.fetch.bind(window);
const plainHeaders = (h) => (h instanceof Headers ? Object.fromEntries(h.entries()) : { ...(h || {}) });
async function toPlain(input, init = {}) {
  if (typeof Request !== 'undefined' && input instanceof Request) {
    // A Request silently drops "forbidden" headers like User-Agent; youtubei.js passes the real
    // ones (its client User-Agent included) in `init`, so those win.
    const body = init.body !== undefined ? init.body : ['GET', 'HEAD'].includes(input.method) ? undefined : await input.clone().text();
    return [input.url, { method: init.method || input.method, headers: { ...plainHeaders(input.headers), ...plainHeaders(init.headers) }, body, signal: init.signal || input.signal }];
  }
  return [String(input), { ...init, headers: plainHeaders(init.headers) }];
}
// Every outside request gets a deadline. Android's native HTTP has none and iOS waits up to 10 minutes, so one
// stalled request (network switch, captive portal) kept a song "loading" until the app was restarted.
const REQUEST_DEADLINE_MS = 30000;
const lane = createLanes();
// SoundCloud requests that a network blocks are asked again through one of its other servers (sc-route.js)
const scFetch = scRoute.createRoute({ direct: (url, opts) => pageFetch(url, opts), native: (o) => window.EclipseNative.fetchWithCookie(o) });
globalThis.__eclipseFetch = async (input, init) => {
  const [url, opts] = await toPlain(input, init);
  const timeout = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(REQUEST_DEADLINE_MS) : null;
  if (timeout) opts.signal = opts.signal && AbortSignal.any ? AbortSignal.any([opts.signal, timeout]) : (opts.signal || timeout);
  let request;
  if (Capacitor.isNativePlatform()) request = scRoute.handles(url) && window.EclipseNative ? scFetch(url, opts) : lane(url, () => pageFetch(url, opts), opts.signal);
  else {
    const { headers, ...rest } = opts;
    request = pageFetch(`/__proxy?url=${encodeURIComponent(url)}`, { ...rest, headers: { 'x-fwd-headers': JSON.stringify(headers || {}) } });
  }
  // native POSTs ignore the signal, so the deadline is also enforced here
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`request timed out: ${url.slice(0, 80)}`)), REQUEST_DEADLINE_MS + 1000); });
  try { return await Promise.race([request, deadline]); } finally { clearTimeout(timer); }
};

// answers that are not text (fetch-bytes.js); the browser test page has no native side and uses plain fetch
if (Capacitor.isNativePlatform()) globalThis.__eclipseFetchBytes = createFetchBytes((o) => CapacitorHttp.request(o), REQUEST_DEADLINE_MS);

// Opens a web page the way a browser does. fetch() may not set Sec-Fetch-* headers (the WebView drops them, and a
// request with Upgrade-Insecure-Requests failed outright), so this one skips fetch and asks the native plugin.
globalThis.__eclipseOpenPage = async (url, headers, timeoutMs = REQUEST_DEADLINE_MS) => {
  if (!Capacitor.isNativePlatform()) {
    const r = await globalThis.__eclipseFetch(url, { headers });
    return { status: r.status, url: r.url, text: await r.text() };
  }
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`request timed out: ${url.slice(0, 80)}`)), timeoutMs + 1000); });
  const request = CapacitorHttp.request({ url, method: 'GET', headers, responseType: 'text', connectTimeout: timeoutMs, readTimeout: timeoutMs });
  try {
    const r = await Promise.race([request, deadline]);
    return { status: r.status, url: r.url || url, text: typeof r.data === 'string' ? r.data : '' };
  } finally { clearTimeout(timer); }
};

// ---- secrets server.js keeps (the Last.fm logins) ----
// In the WebView's own storage, which only Eclipse can read; not under /data, which on iPhone is the Eclipse folder
// the Files app shows (and backs up). One entry per device (profiles-core.js lists eclipse_secret_ as a device key)
// holding each profile's login, like lastfm-auth.enc on desktop. Never synced, never in an account export.
globalThis.__eclipseVault = (name) => {
  const key = `eclipse_secret_${String(name).replace(/[^a-z0-9_]/gi, '')}`;
  return {
    read() {
      const raw = localStorage.getItem(key);
      if (raw == null) { const e = new Error('nothing saved'); e.code = 'ENOENT'; throw e; }
      return JSON.parse(raw);
    },
    write(value) { localStorage.setItem(key, JSON.stringify(value)); },
  };
};

// ---- the in-app "server" ----
let ready;
let server = null;
// the browser harness has no key store; ytm-auth.js keeps a key file there
const sessionVault = async () => (Capacitor.isNativePlatform() ? createSessionVault({
  ask: () => Capacitor.nativePromise(Capacitor.getPlatform() === 'ios' ? 'MediaControls' : 'MurielMedia', 'sessionKey', {}),
  warn: (msg) => eclipseLog('warn', msg),
}) : null);

async function start() {
  const [vault] = await Promise.all([sessionVault(), fs.init()]);
  if (vault) globalThis.__eclipseHardwareVault = () => vault;
  server = require('../src/server/server.js');
  server.startServer(PORT);
}

function call(url, init = {}) {
  return ready.then(() => http.dispatch({
    url: url.slice(BASE.length - 1),
    method: init.method || 'GET',
    // there's no socket to protect in-app, but server.js checks its CSRF token, so every call carries it
    headers: { ...(init.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : (init.headers || {})), 'x-eclipse-token': server.getServerToken() },
    body: typeof init.body === 'string' ? init.body : '',
    signal: init.signal,
  }));
}
const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

const fileUrls = new Map();
async function fileUrlFor(vpath) {
  if (!fileUrls.has(vpath)) {
    await fs._flush(); // a just-written file must reach disk before the WebView reads it
    if (fileUrls.size >= 200) fileUrls.delete(fileUrls.keys().next().value);
    fileUrls.set(vpath, store.fileUrl(vpath, mimeOf(vpath)));
  }
  return fileUrls.get(vpath);
}

// iPhone: exact times for YouTube songs (aac-pack.js). Seen before the player's own error handling (capture).
const aacPack = Capacitor.getPlatform() !== 'ios' ? null : createAacPack({
  storage: localStorage,
  fs,
  store,
  readFile: async (vpath) => {
    const res = await pageFetch(await fileUrlFor(vpath));
    if (!res.ok) throw new Error(`could not read the file (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  },
  warn: (msg) => eclipseLog('warn', msg),
});
if (aacPack) {
  globalThis.__eclipsePacksAac = aacPack.on;
  document.addEventListener('error', (e) => {
    const a = e.target;
    if (a && a.tagName === 'AUDIO') aacPack.failed(a.currentSrc, a.error && a.error.code, TRACKS_DIR);
  }, true);
}

// a song played from where it is on the phone (mobile/phone-songs.js): the server names the file, the WebView opens it
const phoneFile = (r) => (r.headers && r.headers['x-phone-file'] ? Capacitor.convertFileSrc(r.headers['x-phone-file']) : '');

// Turns an app.js URL like http://127.0.0.1:38472/api/local-track?id=x into something the WebView can load.
async function resolveLocalUrl(u) {
  const r = await call(u);
  const own = phoneFile(r);
  if (own) return own;
  if (r.file) return fileUrlFor(aacPack ? await aacPack.forPlaying(r.file) : r.file);
  throw new Error(`no file behind ${u} (${r.status})`);
}

window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input && input.url;
  // server.js uses fetch() for some of its SoundCloud requests (the account's library, the client id)
  if (url && Capacitor.isNativePlatform() && scRoute.handles(url)) return globalThis.__eclipseFetch(input, init);
  if (!url || !url.startsWith(BASE)) return pageFetch(input, init);
  const started = Date.now();
  // app.js aborts the previous song's lookup on every skip; that now also stops its download (see http shim)
  if (init.signal && init.signal.aborted) throw abortError();
  let r = await call(url, init);
  if (r.aborted || (init.signal && init.signal.aborted)) throw abortError();
  // loading a song can fail on a passing YouTube/network hiccup; one quiet retry fixes most of them.
  // A slow failure already went through every download route, so repeating it only burns data and battery.
  if (r.status >= 500 && url.includes('/api/stream-info') && Date.now() - started < 6000) {
    eclipseLog('warn', `stream-info failed (${r.status}), retrying: ${r.body.slice(0, 120)}`);
    await new Promise((res) => setTimeout(res, 1200));
    r = await call(url, init);
  }
  if (phoneFile(r)) return pageFetch(phoneFile(r), { signal: init.signal, headers: init.headers });
  if (r.file) return pageFetch(await fileUrlFor(r.file));
  return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
};

// <audio src> and <img src> pointing at the local server get swapped for real file URLs.
function patchSrc(proto) {
  const desc = Object.getOwnPropertyDescriptor(proto, 'src');
  Object.defineProperty(proto, 'src', {
    configurable: true,
    get() { return this.__eclipseSrc !== undefined ? this.__eclipseSrc : desc.get.call(this); },
    set(v) {
      v = String(v);
      if (!v.startsWith(BASE)) { this.__eclipseSrc = undefined; this.__eclipsePending = null; desc.set.call(this, v); return; }
      this.__eclipseSrc = v;
      this.__eclipsePending = resolveLocalUrl(v)
        .then((real) => { if (this.__eclipseSrc === v) desc.set.call(this, real); })
        .catch((e) => { console.warn('[eclipse]', e.message); if (this.__eclipseSrc === v) this.dispatchEvent(new Event('error')); });
    },
  });
}
patchSrc(HTMLMediaElement.prototype);
patchSrc(HTMLImageElement.prototype);

// app.js unloads a song with removeAttribute('src'); forget the local URL too, or `audio.src` keeps reporting
// the old song (so play/pause thought one was loaded) and a late file lookup could load it back in
const realRemoveAttribute = Element.prototype.removeAttribute;
Element.prototype.removeAttribute = function (name) {
  if (this.__eclipseSrc !== undefined && String(name).toLowerCase() === 'src') { this.__eclipseSrc = undefined; this.__eclipsePending = null; }
  return realRemoveAttribute.call(this, name);
};

const realPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  return this.__eclipsePending ? this.__eclipsePending.then(() => realPlay.call(this)) : realPlay.call(this);
};

const lazyImages = createLazyImages();

// <img src="..."> written as HTML strings never hit the setter above.
new MutationObserver((muts) => {
  for (const m of muts) {
    if (m.type === 'childList') { m.removedNodes.forEach(lazyImages.removed); m.addedNodes.forEach(lazyImages.added); }
    const nodes = m.type === 'attributes' ? [m.target] : [...m.addedNodes].flatMap((n) => (n.querySelectorAll ? [n, ...n.querySelectorAll('img')] : []));
    for (const n of nodes) {
      if (n.tagName === 'IMG' && n.__eclipseSrc === undefined) {
        const raw = n.getAttribute('src') || '';
        if (raw.startsWith(BASE)) n.src = raw;
      }
    }
  }
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

// Android hardware back: close whatever is on top instead of quitting the app.
// On Home it backgrounds the app (music keeps playing) rather than closing it.
if (Capacitor.getPlatform() === 'android') {
  // YouTube songs download as Opus (WebM) instead of AAC (shims/child_process.js)
  globalThis.__eclipsePlaysOpus = true;
  const { App } = require('@capacitor/app');
  const visible = (el) => el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
  App.addListener('backButton', () => {
    const update = document.getElementById('eclipse-update-modal'); // it covers the whole screen
    if (update) {
      const later = update.querySelector('#eclipse-upd-later') || (update.matches('.can-close') && update.querySelector('#eclipse-upd-go'));
      if (later) later.click(); else App.minimizeApp();
      return;
    }
    if (window.EclipseEncore && document.querySelector('.encore')) { window.EclipseEncore.close(); return; }
    const modal = [...document.querySelectorAll('.modal-backdrop')].reverse().find((m) => visible(m) && m.classList.contains('visible'));
    if (modal) {
      if (modal.id === 'audio-settings-modal' && window.audioPageBack && window.audioPageBack()) return;
      const closeBtn = modal.querySelector('[id^="btn-close"], [id^="btn-cancel"], .modal-close');
      if (closeBtn) closeBtn.click(); else modal.click();
      return;
    }
    if (window.EclipseVideo && window.EclipseVideo.back && window.EclipseVideo.back()) return;
    const tv = document.getElementById('tv-karaoke');
    if (visible(tv)) { document.getElementById('btn-close-tv-karaoke').click(); return; }
    const drawer = document.getElementById('rail-drawer');
    if (visible(drawer)) { document.getElementById('btn-close-rail-drawer').click(); return; }
    if (document.body.classList.contains('np-open')) { document.getElementById('btn-close-right-panel').click(); return; }
    if (window.closeSearchSuggest && window.closeSearchSuggest()) return;
    // Settings: out of the search, then out of the open category back to the list of categories
    if (window.EclipseSettingsBack && window.EclipseSettingsBack()) return;
    const home = document.getElementById('nav-discover');
    if (home && !home.classList.contains('active')) { home.click(); return; }
    App.minimizeApp();
  });
}

// eclipse://link?code=… (the QR code in Settings → Sync, scanned with the camera) opens the app; sync.js links it
{
  const { App } = require('@capacitor/app');
  const deliver = (url) => {
    if (!url) return;
    if (typeof window.EclipseOpenUrl === 'function') window.EclipseOpenUrl(url);
    window.dispatchEvent(new CustomEvent('eclipse:open-url', { detail: { url } }));
  };
  App.addListener('appUrlOpen', (e) => deliver(e && e.url));
  App.getLaunchUrl().then((r) => deliver(r && r.url)).catch(() => {});
}

ready = start();
window.electronAPI = electronAPI({ ready, port: PORT, fs, fileUrlFor });
if (Capacitor.isNativePlatform()) {
  const { Filesystem, Directory } = require('@capacitor/filesystem');
  window.EclipsePhoneSongs = require('./phone-songs').createPhoneSongs({
    platform: Capacitor.getPlatform(),
    plugin: { phoneSongs: (o) => Capacitor.nativePromise('MurielMedia', 'phoneSongs', o), phoneSongCover: (o) => Capacitor.nativePromise('MurielMedia', 'phoneSongCover', o) },
    Filesystem, Directory, sha1: require('crypto')._sha1, convert: (u) => Capacitor.convertFileSrc(u),
  });
}
require('./ios-audio-effects')();
require('./live-activity')();
require('./media-controls')();
require('./sponsorblock')();
require('./exit-report')();
require('./ryd')();
require('./gapless')();
require('./state-store')();
require('./ab-loop')();
require('./repeat-n')();
require('./listenbrainz')();
require('./stats')();
require('./background-audio')();
require('./audio-interruption')();
document.documentElement.classList.add('is-mobile');
