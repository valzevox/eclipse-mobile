// hls.js loads with XMLHttpRequest, which the app's CapacitorHttp patch answers with status 0 for 127.0.0.1 (and which
// YouTube's servers refuse: no CORS); fetch goes through native networking, binary included. A minimal hls.js loader on
// fetch, for the Canvas clip (features/canvas-bg.js) and the music video (mv/hls-engine.js).
(function (root) {
  'use strict';
  function makeFetchLoader() {
    return class FetchLoader {
      constructor() {
        this.context = null;
        this.stop = typeof AbortController === 'function' ? new AbortController() : null;
        this.stats = { aborted: false, loaded: 0, total: 0, retry: 0, chunkCount: 0, bwEstimate: 0, loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
      }
      load(context, config, callbacks) {
        this.context = context;
        const st = this.stats;
        st.loading.start = performance.now();
        fetch(context.url, this.stop ? { signal: this.stop.signal } : undefined)
          .then((r) => {
            if (!r.ok) throw Object.assign(new Error(r.statusText || 'HTTP error'), { code: r.status });
            st.loading.first = performance.now();
            return context.responseType === 'arraybuffer' ? r.arrayBuffer() : r.text();
          })
          .then((data) => {
            if (st.aborted) return;
            st.loaded = st.total = typeof data === 'string' ? data.length : data.byteLength;
            st.loading.end = performance.now();
            callbacks.onSuccess({ url: context.url, data, code: 200 }, st, context, null);
          })
          .catch((e) => { if (!st.aborted) callbacks.onError({ code: e.code || 0, text: e.message || 'fetch failed' }, context, null, st); });
      }
      abort() { if (this.stats.aborted) return; this.stats.aborted = true; if (this.stop) { try { this.stop.abort(); } catch (e) {} } }
      destroy() { this.abort(); this.context = null; }
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { makeFetchLoader };
  root.EclipseFetchLoader = { makeFetchLoader };
})(typeof window !== 'undefined' ? window : globalThis);
