// POST whose answer is not text (Spotify's clip lookup speaks protobuf). The app's patched fetch() asks the phone for
// text: iPhone gives nothing at all when the bytes are not valid UTF-8, and Android swaps the odd bytes for
// others. Asked for as an array buffer, both hand the bytes over as base64.
const toBase64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));

// request: CapacitorHttp.request
function createFetchBytes(request, deadlineMs = 30000) {
  return async function fetchBytes(url, { method = 'GET', headers = {}, body } = {}) {
    // plain ASCII goes as text: Android 7 sends an empty body for 'file'
    const ascii = !!body && body.every((b) => b < 0x80);
    const sent = !body ? {} : ascii ? { data: String.fromCharCode(...body), dataType: 'text' } : { data: toBase64(body), dataType: 'file' };
    let timer;
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`request timed out: ${url.slice(0, 80)}`)), deadlineMs + 1000); });
    try {
      const r = await Promise.race([request({ url, method, headers, ...sent, responseType: 'arraybuffer', connectTimeout: deadlineMs, readTimeout: deadlineMs }), deadline]);
      const ok = r.status >= 200 && r.status < 300;
      // an error page comes as text or JSON: only its status matters
      const bytes = ok && typeof r.data === 'string' ? Uint8Array.from(atob(r.data.replace(/\s/g, '')), (c) => c.charCodeAt(0)) : new Uint8Array(0);
      return { ok, status: r.status, arrayBuffer: async () => bytes.buffer };
    } finally { clearTimeout(timer); }
  };
}

module.exports = { createFetchBytes };
