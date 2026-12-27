// The key the signed-in accounts are encrypted with, from the phone's own key store: Android Keystore
// (SessionVault.java), iPhone Keychain (SessionKey in AppDelegate.swift). server.js needs it without waiting, so it is
// fetched once before the server starts. If the phone does not give it, nothing is encrypted with a makeshift key and
// nothing already saved is overwritten: signing in then lasts until Eclipse is closed.
const WAIT_MS = 5000;

async function createSessionVault({ ask, warn = () => {}, wait = WAIT_MS }) {
  let keyHex = '';
  let timer;
  try {
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), wait); });
    const r = await Promise.race([ask(), late]);
    if (r && /^[0-9a-f]{64}$/i.test(r.key || '')) keyHex = r.key;
    else throw new Error('no key');
  } catch (e) {
    warn(`session vault: ${e && e.message}`);
  } finally { clearTimeout(timer); }
  return {
    read() { return keyHex ? { keyHex } : null; },
    // the phone makes the key itself; ytm-auth.js only gets here when there is none
    write() { throw new Error("the phone's key store is not available"); },
  };
}

module.exports = { createSessionVault };
