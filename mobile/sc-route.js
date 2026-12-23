// Some internet providers reset the connections to the SoundCloud servers near the user, while its servers in other
// regions answer. The native side finds one that does (RouteProxy.java / RouteProxy.swift); here a SoundCloud
// request that got no answer is asked again through it, and SoundCloud keeps going there for a while.
const DOMAINS = ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud'];
const KEEP_MS = 30 * 60e3;
const SLOW_MS = 5000; // some networks drop the connection silently instead of resetting it

const hostOf = (url) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.hostname : ''; } catch (e) { return ''; } };
const handles = (url) => { const h = hostOf(url); return DOMAINS.some((d) => h === d || h.endsWith(`.${d}`)); };

// the site and its api are blocked together; the media hosts usually are not, so each of those is learned by itself
const groupOf = (host) => (/(^|\.)soundcloud\.com$/.test(host) ? 'site' : host);

const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

// native: fetchWithCookie({ url, method, headers, body, route }) -> { status, headers, bodyBase64, url }
async function routed(native, url, opts) {
  const r = await native({ url, method: (opts.method || 'GET').toUpperCase(), headers: opts.headers || {}, body: typeof opts.body === 'string' ? opts.body : '', route: true });
  const bytes = Uint8Array.from(atob(r.bodyBase64 || ''), (c) => c.charCodeAt(0));
  // the body arrives unpacked: its packed length and encoding no longer describe it
  const headers = Object.fromEntries(Object.entries(r.headers || {}).filter(([k]) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(k)));
  const empty = [204, 205, 304].includes(r.status);
  const res = new Response(empty ? null : bytes, { status: r.status, headers });
  Object.defineProperty(res, 'url', { value: r.url || url }); // where redirects ended (share links are read from it)
  return res;
}

function createRoute({ direct, native, now = Date.now }) {
  const blocked = new Map(); // group -> when to try the ordinary way again
  return async function scFetch(url, opts = {}) {
    const host = groupOf(hostOf(url));
    const { signal } = opts;
    if (signal && signal.aborted) throw abortError();
    let stop;
    const aborted = new Promise((_, reject) => { if (signal) { stop = () => reject(abortError()); signal.addEventListener('abort', stop, { once: true }); } });
    aborted.catch(() => {});
    const viaRoute = async () => {
      const r = await routed(native, url, opts);
      blocked.set(host, now() + KEEP_MS);
      return r;
    };
    try {
      if ((blocked.get(host) || 0) > now()) {
        try { return await Promise.race([viaRoute(), aborted]); } catch (e) { if (e.name === 'AbortError') throw e; blocked.delete(host); }
      }
      // sent once: a slow answer is waited for, never raced by a second copy (SoundCloud's refresh token works once)
      const once = !/^(GET|HEAD)$/i.test(opts.method || 'GET');
      let timer;
      const slow = new Promise((_, reject) => { if (!once) timer = setTimeout(() => reject(new Error('no answer yet')), SLOW_MS); });
      const plain = direct(url, opts);
      try { return await Promise.race([plain, slow, aborted]); }
      catch (e) {
        if (e.name === 'AbortError') throw e;
        // a slow answer that still comes is as good as the other one; when both fail, the first reason counts
        plain.catch(() => {});
        try { return await Promise.race([Promise.any([viaRoute(), plain]), aborted]); }
        catch (e2) { throw e2 && e2.name === 'AbortError' ? e2 : e; }
      } finally { clearTimeout(timer); }
    } finally { if (stop) signal.removeEventListener('abort', stop); }
  };
}

module.exports = { handles, createRoute };
