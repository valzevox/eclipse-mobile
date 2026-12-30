// ytm-auth.js — YouTube Music Authentication Engine (WebView Cookie Interceptor & InnerTube Session)
// Independent implementation under MIT License for Eclipse (PC & Mobile)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Innertube } = require('youtubei.js');
const isMobile = typeof process !== 'undefined' && process.versions && process.versions.mobile;
const logger = isMobile ? console : ((typeof __dirname !== 'undefined' && typeof fs !== 'undefined' && typeof fs.existsSync === 'function' && fs.existsSync(path.join(__dirname, '..', 'shared', 'logger.js'))) ? require('../shared/logger') : console);

const DEFAULT_NAME = 'YouTube User';
const WEB_CLIENT_VERSION = '2.20261206.00.00';
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const electronSafeStorage = (typeof process !== 'undefined' && process.versions && process.versions.electron) ? require('electron').safeStorage : null;

// playlists the account owner does not fill: Liked music (LM), Liked videos (LL), Watch later (WL), Episodes for
// later (SE), every mix / radio (RD...: My Supermix, Replay mix, Discover mix, curated RDCLAK lists) and albums (OLAK5uy)
function isAutoPlaylistId(id) {
  const bare = String(id || '').replace(/^VL/, '');
  return /^(?:LM|LL|WL|SE|FL)$/.test(bare) || /^RD/.test(bare) || /^OLAK5uy/.test(bare);
}

class YtmAuthManager {
  constructor(dataDir, vaultProvider = null) {
    this.dataDir = dataDir;
    this.vaultProvider = vaultProvider || (typeof globalThis.__eclipseHardwareVault === 'function' ? globalThis.__eclipseHardwareVault('ytm_master_key') : (typeof globalThis.__murielVault === 'function' ? globalThis.__murielVault('ytm_master_key') : null));
    this.storagePath = path.join(dataDir, 'ytm-accounts.json');
    this.encStoragePath = path.join(dataDir, 'ytm-accounts.enc');
    this.masterKeyPath = path.join(dataDir, '.ytm-master-key.bin');
    this.accounts = []; // Array of { id, name, handle, avatarUrl, cookie, isDefault, lastSync }
    this.activeClient = null;
    this._cachedMasterKey = null;
    this._initPromise = this.loadAccounts();
  }

  async init() {
    return this._initPromise;
  }

  _canUseSafeStorage() {
    try {
      return !!(electronSafeStorage && typeof electronSafeStorage.isEncryptionAvailable === 'function' && electronSafeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || typeof electronSafeStorage.getSelectedStorageBackend !== 'function' || electronSafeStorage.getSelectedStorageBackend() !== 'basic_text'));
    } catch (_) {
      return false;
    }
  }

  async _getOrCreateMasterKeyAsync() {
    if (this._cachedMasterKey && this._cachedMasterKey.length === 32) return this._cachedMasterKey;

    // 1. Hardware Keystore / Keychain Vault Provider (Android Keystore / iOS Keychain / Custom Vault)
    if (this.vaultProvider && typeof this.vaultProvider.read === 'function' && typeof this.vaultProvider.write === 'function') {
      try {
        const existing = await Promise.resolve(this.vaultProvider.read());
        if (existing && typeof existing.keyHex === 'string' && /^[0-9a-f]{64}$/i.test(existing.keyHex)) {
          this._cachedMasterKey = Buffer.from(existing.keyHex, 'hex');
          return this._cachedMasterKey;
        }
      } catch (_) {}

      const newKey = crypto.randomBytes(32);
      const keyHex = newKey.toString('hex');
      
      // Explicitly await native hardware vault write; if it rejects or is not durable/hardware-backed, fail immediately and do NOT cache in memory!
      const writeRes = await this.vaultProvider.write({ keyHex, createdAt: Date.now() });
      if (!writeRes || writeRes.success === false || writeRes.hardwareBacked === false) {
        throw new Error('Hardware vault write rejected or not durably persisted by native keystore');
      }

      this._cachedMasterKey = Buffer.from(keyHex, 'hex');
      return this._cachedMasterKey;
    }

    fs.mkdirSync(this.dataDir, { recursive: true });

    // 2. OS Keychain / DPAPI via Electron safeStorage wrapping a random 256-bit key
    if (this._canUseSafeStorage()) {
      if (fs.existsSync(this.masterKeyPath)) {
        try {
          const raw = fs.readFileSync(this.masterKeyPath);
          const unwrappedHex = electronSafeStorage.decryptString(raw).trim();
          if (/^[0-9a-f]{64}$/i.test(unwrappedHex)) {
            this._cachedMasterKey = Buffer.from(unwrappedHex, 'hex');
            return this._cachedMasterKey;
          }
        } catch (_) {}
      }
      const newKey = crypto.randomBytes(32);
      const wrapped = electronSafeStorage.encryptString(newKey.toString('hex'));
      fs.writeFileSync(this.masterKeyPath, wrapped, { mode: 0o600 });
      this._cachedMasterKey = newKey;
      return this._cachedMasterKey;
    }

    // 3. CSPRNG 256-bit random key file (0o600 permissions)
    if (fs.existsSync(this.masterKeyPath)) {
      try {
        const rawHex = fs.readFileSync(this.masterKeyPath, 'utf8').trim();
        if (/^[0-9a-f]{64}$/i.test(rawHex)) {
          this._cachedMasterKey = Buffer.from(rawHex, 'hex');
          return this._cachedMasterKey;
        }
      } catch (_) {}
    }
    const newKey = crypto.randomBytes(32);
    fs.writeFileSync(this.masterKeyPath, newKey.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    this._cachedMasterKey = Buffer.from(newKey.toString('hex'), 'hex');
    return this._cachedMasterKey;
  }

  _getOrCreateMasterKey() {
    if (this._cachedMasterKey && this._cachedMasterKey.length === 32) return this._cachedMasterKey;
    if (this.vaultProvider && typeof this.vaultProvider.read === 'function') {
      try {
        const existing = this.vaultProvider.read();
        if (existing && typeof existing.keyHex === 'string' && /^[0-9a-f]{64}$/i.test(existing.keyHex)) {
          this._cachedMasterKey = Buffer.from(existing.keyHex, 'hex');
          return this._cachedMasterKey;
        }
      } catch (_) {}
      throw new Error("The phone's key store is not available"); // never a key file instead
    }
    if (fs.existsSync(this.masterKeyPath)) {
      try {
        if (this._canUseSafeStorage()) {
          const raw = fs.readFileSync(this.masterKeyPath);
          const unwrappedHex = electronSafeStorage.decryptString(raw).trim();
          if (/^[0-9a-f]{64}$/i.test(unwrappedHex)) {
            this._cachedMasterKey = Buffer.from(unwrappedHex, 'hex');
            return this._cachedMasterKey;
          }
        } else {
          const rawHex = fs.readFileSync(this.masterKeyPath, 'utf8').trim();
          if (/^[0-9a-f]{64}$/i.test(rawHex)) {
            this._cachedMasterKey = Buffer.from(rawHex, 'hex');
            return this._cachedMasterKey;
          }
        }
      } catch (_) {}
    }
    throw new Error('Master key not yet loaded or hardware vault is async. Await init() or saveAccounts()');
  }

  _encryptData(plainText, explicitKey = null) {
    const key = explicitKey || this._cachedMasterKey || this._getOrCreateMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let encrypted = cipher.update(plainText, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return { enc: true, v: 2, type: 'aes-256-gcm', iv: iv.toString('hex'), tag: authTag, data: encrypted };
  }

  // what phones saved before they could encrypt: only encoded. Still read, never written; saved again at once.
  _isUnencrypted(payload) {
    return !!payload && payload.type === 'base64';
  }

  _decryptData(payload, explicitKey = null) {
    if (!payload || !payload.enc) return null;
    try {
      if (payload.type === 'base64') {
        return Buffer.from(payload.data, 'base64').toString('utf8');
      }
      if (payload.type === 'safeStorage' && this._canUseSafeStorage()) {
        return electronSafeStorage.decryptString(Buffer.from(payload.data, 'base64'));
      }
      if (payload.type === 'aes-256-gcm' || payload.type === 'aes256') {
        const key = explicitKey || this._cachedMasterKey || this._getOrCreateMasterKey();
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'hex'));
        decipher.setAuthTag(Buffer.from(payload.tag, 'hex'));
        let decrypted = decipher.update(payload.data, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  async loadAccounts() {
    try {
      // 1. Try reading encrypted storage first
      if (fs.existsSync(this.encStoragePath)) {
        try {
          const raw = fs.readFileSync(this.encStoragePath, 'utf8');
          const parsed = JSON.parse(raw);
          const old = this._isUnencrypted(parsed);
          const key = old ? null : await this._getOrCreateMasterKeyAsync();
          const decryptedStr = this._decryptData(parsed, key);
          if (decryptedStr) {
            const loaded = JSON.parse(decryptedStr);
            if (Array.isArray(loaded)) {
              this.accounts = loaded;
              if (old) await this.saveAccounts();
              if (fs.existsSync(this.storagePath)) {
                try { fs.unlinkSync(this.storagePath); } catch (_) {}
              }
              return this.accounts;
            }
          }
        } catch (encErr) {
          logger.log('warn', `ytm-auth: Failed to decrypt accounts with master key: ${encErr.message}`);
        }
      }

      // 2. Safe migration from legacy plaintext JSON
      if (fs.existsSync(this.storagePath)) {
        const raw = fs.readFileSync(this.storagePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.accounts = Array.isArray(parsed) ? parsed : [];
        let migratedOk = false;
        try {
          migratedOk = await this.saveAccounts();
        } catch (_) {
          migratedOk = false;
        }
        if (migratedOk && fs.existsSync(this.encStoragePath)) {
          try { fs.unlinkSync(this.storagePath); } catch (_) {}
        }
      }
    } catch (e) {
      logger.log('warn', `ytm-auth: Failed to load accounts: ${e.message}`);
      this.accounts = [];
    }
    return this.accounts;
  }

  async saveAccounts() {
    const tmpPath = `${this.encStoragePath}.tmp`;
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const plainStr = JSON.stringify(this.accounts, null, 2);

      // Await master key with GUARANTEED hardware persistence!
      // If native vault write rejects (e.g. AndroidKeyStore/Keychain error), throws immediately!
      const key = await this._getOrCreateMasterKeyAsync();

      const encryptedPayload = this._encryptData(plainStr, key);
      const serialized = JSON.stringify(encryptedPayload);

      // Verify round-trip decryption before committing to disk
      const verifyDecrypted = this._decryptData(JSON.parse(serialized), key);
      if (verifyDecrypted !== plainStr) {
        throw new Error('Encrypted round-trip verification failed');
      }

      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      if (typeof fs.renameSync === 'function') {
        fs.renameSync(tmpPath, this.encStoragePath);
      } else {
        fs.writeFileSync(this.encStoragePath, serialized, 'utf8');
        try { fs.unlinkSync(tmpPath); } catch (_) {}
      }

      // mobile fs shim writes in the background: wait until it is really stored (a profile switch reloads right after)
      if (typeof fs._flush === 'function') { try { await fs._flush(); } catch (_) {} }

      // Verify file on disk can be decrypted before removing any legacy plaintext file
      const diskRaw = fs.readFileSync(this.encStoragePath, 'utf8');
      const diskDecrypted = this._decryptData(JSON.parse(diskRaw), key);
      if (diskDecrypted !== plainStr) {
        throw new Error('Disk encrypted file verification failed');
      }

      // the key is in the phone's key store: a key file from before opens nothing
      if (this.vaultProvider && fs.existsSync(this.masterKeyPath)) {
        try { fs.unlinkSync(this.masterKeyPath); } catch (_) {}
      }

      // ONLY unlink legacy plaintext after verified encrypted read-back!
      if (fs.existsSync(this.storagePath)) {
        try { fs.unlinkSync(this.storagePath); } catch (_) {}
      }
      return true;
    } catch (e) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
      logger.log('error', `ytm-auth: Failed to save accounts: ${e.message}`);
      return false;
    }
  }

  getGoogleLoginUrl() {
    return 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://music.youtube.com';
  }

  // Intercept cookies string from redirect (contains SAPISID, SID, SSID, etc.)
  async addAccountFromCookie(cookieString) {
    if (!cookieString || typeof cookieString !== 'string') {
      throw new Error('Invalid cookie payload');
    }

    let yt = null;
    try {
      yt = await this._createInnertube(cookieString);
    } catch (e) {
      this._log('warn', `Innertube session init failed: ${e.message}`);
    }

    let channelId = 'unknown';
    let name = DEFAULT_NAME;
    let handle = '';
    let avatarUrl = '';

    // 1. youtubei.js (works on mobile now that cookies go through the native OkHttp adapter)
    if (yt) {
      try {
        const accountInfo = await yt.account.getInfo();
        const primary = accountInfo?.contents?.[0];
        if (primary) {
          channelId = primary.endpoint?.browse_endpoint?.browse_id || primary.id || channelId;
          name = primary.account_name?.text || primary.title?.text || primary.name || name;
          handle = primary.email?.text || primary.account_byline?.text || primary.channel_handle?.text || handle;
          if (primary.thumbnail?.length > 0) avatarUrl = primary.thumbnail[0].url || '';
        }
      } catch (e) {
        this._log('warn', `getInfo failed: ${e.message}`);
      }
    }

    // 2. account_menu (POST, may 401) then 3. account switcher / page HTML (GET, works with cookie)
    if (name === DEFAULT_NAME) {
      try {
        const menuJson = await this._innertubePost('account/account_menu', {}, cookieString);
        const hdr = menuJson?.actions?.[0]?.openPopupAction?.popup?.multiPageMenuRenderer?.header?.activeAccountHeaderRenderer;
        if (hdr) {
          name = this._text(hdr.accountName) || name;
          handle = this._text(hdr.email) || this._text(hdr.channelHandle) || handle;
          avatarUrl = hdr.accountPhoto?.thumbnails?.[0]?.url || avatarUrl;
        }
      } catch (_) {}
    }

    let web = null;
    try { web = await this._scrapeAccountFromWeb(cookieString); } catch (e) { this._log('warn', `web profile scrape failed: ${e.message}`); }
    if (web) {
      if (web.loggedIn === false && !yt?.session?.logged_in && name === DEFAULT_NAME) {
        throw new Error('Cookie YouTube không hợp lệ (chưa đăng nhập). Hãy đăng nhập lại.');
      }
      if (name === DEFAULT_NAME && web.name) name = web.name;
      if (!handle && web.handle) handle = web.handle;
      if (!avatarUrl && web.avatarUrl) avatarUrl = web.avatarUrl;
      if (channelId === 'unknown' && web.channelId) channelId = web.channelId;
      if (channelId === 'unknown' && web.datasyncId) channelId = `user_${web.datasyncId}`;
    }

    if (channelId === 'unknown') {
      const match = cookieString.match(/(?:^|;\s*)SAPISID=([^;]+)/);
      channelId = match ? `user_${match[1].slice(0, 10)}` : `user_${Date.now()}`;
    }

    const newAccount = {
      id: channelId,
      name,
      handle,
      avatarUrl,
      cookie: cookieString,
      isDefault: true, // the account the user just signed in with becomes the active one
      lastSync: Date.now()
    };

    for (const acc of this.accounts) acc.isDefault = false;
    const existingIndex = this.accounts.findIndex(a => a.id === channelId);
    if (existingIndex >= 0) {
      this.accounts[existingIndex] = { ...this.accounts[existingIndex], ...newAccount };
    } else {
      this.accounts.push(newAccount);
    }

    await this.saveAccounts();
    this.activeClient = yt;
    this._log('info', `signed in as "${name}" (${channelId})`);
    return this.getSanitizedAccount(newAccount);
  }

  getAccounts() {
    return this.accounts.map(acc => ({
      id: acc.id,
      name: acc.name,
      handle: acc.handle,
      avatarUrl: acc.avatarUrl,
      isDefault: !!acc.isDefault,
      lastSync: acc.lastSync
    }));
  }

  getDefaultAccount() {
    return this.accounts.find(a => a.isDefault) || this.accounts[0] || null;
  }

  setDefaultAccount(id) {
    let found = false;
    for (const acc of this.accounts) {
      if (acc.id === id) { acc.isDefault = true; found = true; } else { acc.isDefault = false; }
    }
    if (found) {
      this.saveAccounts().catch(e => logger.log('error', `ytm-auth: setDefaultAccount save failed: ${e.message}`));
      this.activeClient = null;
    }
    return found;
  }

  switchAccount(id) {
    if (!this.setDefaultAccount(id)) throw new Error('Account not found');
    return this.getActiveAccount();
  }

  removeAccount(id) {
    const idx = this.accounts.findIndex(a => a.id === id);
    if (idx >= 0) {
      this.accounts.splice(idx, 1);
      if (this.accounts.length > 0 && !this.accounts.some(a => a.isDefault)) {
        this.accounts[0].isDefault = true;
      }
      this.saveAccounts().catch(e => logger.log('error', `ytm-auth: removeAccount save failed: ${e.message}`));
      this.activeClient = null;
      return true;
    }
    return false;
  }

  async getActiveClient() {
    if (this.activeClient) return this.activeClient;
    const defaultAcc = this.getDefaultAccount();
    this.activeClient = await this._createInnertube(defaultAcc && defaultAcc.cookie);
    return this.activeClient;
  }

  _hasNativeFetch() {
    return typeof globalThis !== 'undefined' && globalThis.EclipseNative && typeof globalThis.EclipseNative.fetchWithCookie === 'function';
  }

  async _createInnertube(cookie) {
    const opts = {};
    if (cookie) opts.cookie = cookie;
    // On mobile, CapacitorHttp builds a browser Request, which silently drops the forbidden "Cookie"
    // header: youtubei.js then answered loggedOut:true. Route it through the native OkHttp call instead.
    if (this._hasNativeFetch()) {
      opts.fetch = this._nativeFetchAdapter();
      opts.retrieve_player = false;
    }
    return await Innertube.create(opts);
  }

  _nativeFetchAdapter() {
    const toObj = (h) => {
      const out = {};
      if (!h) return out;
      if (typeof h.forEach === 'function' && !Array.isArray(h)) { h.forEach((v, k) => { out[k] = v; }); return out; }
      if (Array.isArray(h)) { for (const [k, v] of h) out[k] = v; return out; }
      return { ...h };
    };
    const bodyToString = async (b) => {
      if (b == null) return undefined;
      if (typeof b === 'string') return b;
      if (b instanceof URLSearchParams) return b.toString();
      if (b instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(b));
      if (ArrayBuffer.isView(b)) return new TextDecoder().decode(b);
      if (typeof b.text === 'function') return await b.text();
      return String(b);
    };
    return async (input, init = {}) => {
      const isReq = typeof Request !== 'undefined' && input instanceof Request;
      const url = isReq ? input.url : String(input && input.href ? input.href : input);
      const method = String(init.method || (isReq ? input.method : 'GET')).toUpperCase();
      // init.headers is a standalone Headers object, which (unlike a Request's) keeps "Cookie"
      const headers = { ...(isReq ? toObj(input.headers) : {}), ...toObj(init.headers) };
      let body = await bodyToString(init.body);
      if (body === undefined && isReq && method !== 'GET' && method !== 'HEAD') {
        try { body = await input.clone().text(); } catch (_) {}
      }
      const res = await globalThis.EclipseNative.fetchWithCookie({ url, method, headers, body: body || '' });
      const status = Number(res && res.status) || 200;
      const noBody = status === 204 || status === 304 || method === 'HEAD';
      const resHeaders = new Headers();
      if (res && res.headers && typeof res.headers === 'object') {
        for (const [k, v] of Object.entries(res.headers)) { try { resHeaders.set(k, String(v)); } catch (_) {} }
      }
      const response = new Response(noBody ? null : String((res && res.body) || ''), { status, headers: resHeaders });
      try { Object.defineProperty(response, 'url', { value: (res && res.url) || url }); } catch (_) {}
      return response;
    };
  }

  _log(level, msg) {
    if (Array.isArray(this._trace)) this._trace.push(msg);
    if (level === 'info') level = 'warn'; // so it reaches the in-app error log (Settings -> share log)
    try {
      if (logger && typeof logger.log === 'function' && logger !== console) logger.log(level, `ytm-auth: ${msg}`);
      else (console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'])(`ytm-auth: ${msg}`);
    } catch (_) {}
  }

  _text(t) {
    if (!t) return '';
    if (typeof t === 'string') return t;
    if (t.simpleText) return t.simpleText;
    if (typeof t.content === 'string') return t.content;
    if (Array.isArray(t.runs)) return t.runs.map(r => r.text || '').join('');
    return '';
  }

  _parseYtcfg(html) {
    const out = {};
    if (!html) return out;
    const li = html.match(/"LOGGED_IN"\s*:\s*(true|false)/);
    if (li) out.loggedIn = li[1] === 'true';
    const ds = html.match(/"DATASYNC_ID"\s*:\s*"([^"|]+)/);
    if (ds) out.datasyncId = ds[1];
    const si = html.match(/"SESSION_INDEX"\s*:\s*"?(\d+)/);
    if (si) out.sessionIndex = si[1];
    return out;
  }

  // Name / handle / avatar via GET requests only (POST innertube calls answered 401 on mobile).
  async _scrapeAccountFromWeb(cookie) {
    const info = {};
    try {
      const { body } = await this._request('https://www.youtube.com/getAccountSwitcherEndpoint', { method: 'GET', headers: { Cookie: cookie } });
      const json = JSON.parse(String(body || '').replace(/^\)\]\}'\s*/, ''));
      let selected = null;
      let first = null;
      const walk = (o) => {
        if (!o || typeof o !== 'object' || selected) return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        if (o.accountItem) {
          if (!first) first = o.accountItem;
          if (o.accountItem.isSelected) { selected = o.accountItem; return; }
        }
        for (const k of Object.keys(o)) walk(o[k]);
      };
      walk(json);
      const item = selected || first;
      if (item) {
        info.loggedIn = true;
        info.name = this._text(item.accountName);
        info.handle = this._text(item.channelHandle) || this._text(item.accountByline);
        info.avatarUrl = item.accountPhoto?.thumbnails?.[0]?.url || '';
        const ids = JSON.stringify(item.serviceEndpoint || {}).match(/"obfuscatedGaiaId"\s*:\s*"([^"]+)"/);
        if (ids) info.datasyncId = ids[1];
      }
    } catch (_) {}

    try {
      const { body: html } = await this._request('https://www.youtube.com/feed/playlists', { method: 'GET', headers: { Cookie: cookie } });
      const cfg = this._parseYtcfg(html);
      if (cfg.loggedIn !== undefined && info.loggedIn === undefined) info.loggedIn = cfg.loggedIn;
      if (cfg.datasyncId && !info.datasyncId) info.datasyncId = cfg.datasyncId;
      if (!info.avatarUrl) {
        const data = this._extractJsonAfter(html, 'ytInitialData');
        const m = data && JSON.stringify(data.topbar || {}).match(/"avatar"\s*:\s*\{\s*"thumbnails"\s*:\s*\[\s*\{\s*"url"\s*:\s*"([^"]+)"/);
        if (m) info.avatarUrl = m[1];
      }
    } catch (_) {}
    return info;
  }

  _collectPlaylistsFrom(obj, seenIds, out) {
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const r = o.gridPlaylistRenderer || o.playlistRenderer;
      if (r && r.playlistId && !seenIds.has(r.playlistId)) {
        seenIds.add(r.playlistId);
        out.push({
          id: r.playlistId,
          title: this._text(r.title) || 'Untitled',
          itemCount: Number(String(this._text(r.videoCountShortText) || r.videoCount || '0').replace(/\D/g, '')) || 0,
          thumbnail: r.thumbnail?.thumbnails?.[0]?.url || r.thumbnails?.[0]?.thumbnails?.[0]?.url || ''
        });
      }
      const mt = o.musicTwoRowItemRenderer;
      const mtId = mt && mt.navigationEndpoint?.browseEndpoint?.browseId;
      if (mtId && /^VL/.test(mtId) && !seenIds.has(mtId.slice(2))) {
        seenIds.add(mtId.slice(2));
        out.push({ id: mtId.slice(2), title: this._text(mt.title) || 'Untitled', itemCount: 0, thumbnail: mt.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails?.[0]?.url || '' });
      }
      const lv = o.lockupViewModel;
      if (lv && lv.contentId && (lv.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' || lv.contentType === 'LOCKUP_CONTENT_TYPE_PODCAST') && !seenIds.has(lv.contentId)) {
        seenIds.add(lv.contentId);
        const thumb = lv.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources?.[0]?.url
          || lv.contentImage?.thumbnailViewModel?.image?.sources?.[0]?.url || '';
        out.push({
          id: lv.contentId,
          title: this._text(lv.metadata?.lockupMetadataViewModel?.title) || 'Untitled',
          itemCount: 0,
          thumbnail: thumb
        });
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(obj);
  }

  // The parts of a playlist page (or of a continuation answer) that hold the playlist's own songs. Below them
  // YouTube shows "Recommended" / suggested videos (and loads more of them by continuation): those were synced into
  // Eclipse playlists as if the owner had added them (feedback), so nothing outside these parts is read.
  _playlistScopes(obj) {
    const scopes = [];
    const hasPlaylistItem = (o) => {
      let hit = false;
      const w = (x) => { if (hit || !x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(w); return; } if (x.playlistVideoRenderer) { hit = true; return; } for (const k of Object.keys(x)) w(x[k]); };
      w(o);
      return hit;
    };
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (o.playlistVideoListRenderer) { scopes.push(o.playlistVideoListRenderer); return; }
      if (o.playlistVideoListContinuation) { scopes.push(o.playlistVideoListContinuation); return; }
      const act = o.appendContinuationItemsAction || o.reloadContinuationItemsCommand;
      if (act && Array.isArray(act.continuationItems)) {
        if (/pl-video-list|playlist/i.test(String(act.targetId || '')) || hasPlaylistItem(act.continuationItems)) scopes.push(act.continuationItems);
        return;
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(obj);
    return scopes;
  }

  _collectTracksFrom(obj, seenVids, out, fallbackThumb) {
    const scopes = this._playlistScopes(obj);
    // no known playlist part (another page layout): only real playlist rows, never loose video cards
    const looseOnly = !scopes.length;
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const lvv = looseOnly ? null : o.lockupViewModel;
      if (lvv && lvv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && lvv.contentId && !seenVids.has(lvv.contentId)) {
        seenVids.add(lvv.contentId);
        const rows = lvv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        out.push({
          id: lvv.contentId,
          title: this._text(lvv.metadata?.lockupMetadataViewModel?.title) || 'Untitled',
          artist: this._text(rows[0]?.metadataParts?.[0]?.text) || 'YouTube',
          duration: 0,
          thumbnail: lvv.contentImage?.thumbnailViewModel?.image?.sources?.[0]?.url || fallbackThumb || '',
          platform: 'youtube'
        });
      }
      const r = o.playlistVideoRenderer || o.playlistPanelVideoRenderer;
      if (r && r.videoId && !seenVids.has(r.videoId) && r.isPlayable !== false) {
        seenVids.add(r.videoId);
        out.push({
          id: r.videoId,
          title: this._text(r.title) || 'Untitled',
          artist: this._text(r.shortBylineText) || this._text(r.longBylineText) || 'YouTube',
          duration: Number(r.lengthSeconds || 0),
          thumbnail: r.thumbnail?.thumbnails?.[0]?.url || fallbackThumb || '',
          platform: 'youtube'
        });
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    if (looseOnly) walk(obj); else scopes.forEach(walk);
  }

  // the "more songs" token of the playlist itself, never the one that loads more suggestions
  _findContinuation(obj) {
    const scopes = this._playlistScopes(obj);
    if (!scopes.length) return null;
    obj = scopes;
    let token = null;
    const walk = (o) => {
      if (!o || typeof o !== 'object' || token) return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (o.continuationItemRenderer) {
        const t = o.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token;
        if (t) { token = t; return; }
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(obj);
    return token;
  }

  // Fetch user playlists from YouTube (incl. private / unlisted) with their tracks
  async getUserLibrary() {
    const defaultAcc = this.getDefaultAccount();
    if (!defaultAcc) {
      return { success: false, error: 'No authenticated YouTube Music account' };
    }
    const cookie = defaultAcc.cookie || '';
    this._trace = [`account "${defaultAcc.name}" (${defaultAcc.id})`];

    try {
      let client = null;
      try { client = await this.getActiveClient(); } catch (e) { this._log('warn', `client init failed: ${e.message}`); }

      const seenIds = new Set();
      const rawPlaylists = [];
      const addList = (list) => {
        if (!Array.isArray(list)) return;
        for (const pl of list) {
          const id = pl?.id || pl?.playlist_id;
          if (!id || seenIds.has(id)) continue;
          seenIds.add(id);
          rawPlaylists.push({
            id,
            title: pl.title?.text || (typeof pl.title === 'string' ? pl.title : '') || 'Untitled',
            itemCount: Number(pl.item_count || pl.song_count || 0) || 0,
            thumbnail: pl.thumbnails?.[0]?.url || pl.thumbnail?.[0]?.url || ''
          });
        }
      };

      // Source 1: youtubei.js
      if (client) {
        try { addList((await client.getLibrary())?.playlists); } catch (e) { this._log('warn', `getLibrary: ${e.message}`); }
        try { addList((await client.music.getLibrary())?.playlists); } catch (e) { this._log('warn', `music.getLibrary: ${e.message}`); }
      }
      this._log('info', `library source 1 (youtubei): ${rawPlaylists.length}`);

      // Source 2: POST browse FEplaylist_aggregation (each source has its own try: a 401 here no longer skips source 3)
      if (rawPlaylists.length === 0 && cookie) {
        try {
          const brJson = await this._innertubePost('browse', { browseId: 'FEplaylist_aggregation' }, cookie);
          this._collectPlaylistsFrom(brJson, seenIds, rawPlaylists);
        } catch (e) { this._log('warn', `browse FEplaylist_aggregation: ${e.message}`); }
        this._log('info', `library source 2 (browse): ${rawPlaylists.length}`);
      }

      // Source 3: GET /feed/playlists HTML -> ytInitialData
      if (rawPlaylists.length === 0 && cookie) {
        try {
          const { status, body: html } = await this._request('https://www.youtube.com/feed/playlists', { method: 'GET', headers: { Cookie: cookie } });
          const cfg = this._parseYtcfg(html);
          if (cfg.loggedIn === false) {
            return { success: false, error: 'Phiên đăng nhập YouTube của tài khoản này đã hết hạn. Hãy bấm Add profile và đăng nhập lại tài khoản này.', debug: this._trace.slice(-40) };
          }
          const parsed = this._extractJsonAfter(html, 'ytInitialData');
          if (parsed) this._collectPlaylistsFrom(parsed, seenIds, rawPlaylists);
          this._log('info', `library source 3 (feed html ${status}, ${html ? html.length : 0} bytes, data ${parsed ? 'ok' : 'missing'}): ${rawPlaylists.length}`);
        } catch (e) { this._log('warn', `feed/playlists: ${e.message}`); }
      }

      // Source 4: other pages that list the account's playlists
      if (rawPlaylists.length === 0 && cookie) {
        for (const url of ['https://www.youtube.com/feed/library', 'https://www.youtube.com/feed/you', 'https://music.youtube.com/library/playlists']) {
          try {
            const { status, body: html } = await this._request(url, { method: 'GET', headers: { Cookie: cookie } });
            const datas = [];
            const main = this._extractJsonAfter(html, 'ytInitialData');
            if (main) datas.push(main);
            // music.youtube.com: initialData.push({..., data: '\x7b...'})
            const re = /data:\s*'([^']*)'/g;
            let m;
            while ((m = re.exec(html || ''))) {
              try { datas.push(JSON.parse(m[1].replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\\/g, '\\'))); } catch (_) {}
            }
            for (const d of datas) this._collectPlaylistsFrom(d, seenIds, rawPlaylists);
            this._log('info', `library source 4 (${url.replace(/^https:\/\//, '')} ${status}, ${datas.length} data): ${rawPlaylists.length}`);
            if (rawPlaylists.length) break;
          } catch (e) { this._log('warn', `${url}: ${e.message}`); }
        }
      }

      const playlists = [];
      for (const pl of rawPlaylists) {
        // lists YouTube fills by itself (mixes, Liked, Watch later, saved albums): their new songs were never added
        // by the account owner, so they are not synced into Eclipse playlists
        if (isAutoPlaylistId(pl.id)) { this._log('info', `skip auto list "${pl.title}" (${pl.id})`); continue; }
        const tracks = await this._getPlaylistTracks(client, pl, cookie);
        this._log('info', `playlist "${pl.title}" (${pl.id}): ${tracks.length} tracks`);
        playlists.push({ ...pl, itemCount: pl.itemCount || tracks.length, tracks });
      }

      return {
        success: true,
        user: { id: defaultAcc.id, name: defaultAcc.name, avatarUrl: defaultAcc.avatarUrl },
        playlists,
        debug: this._trace.slice(-40)
      };
    } catch (e) {
      logger.log('error', `ytm-auth: Failed to fetch library: ${e.message}`);
      return { success: false, error: e.message, debug: (this._trace || []).slice(-40) };
    }
  }

  async _getPlaylistTracks(client, pl, cookie) {
    const MAX = 5000;
    const tracks = [];
    const seenVids = new Set();
    const listId = String(pl.id).replace(/^VL/, '');

    // 1. youtubei.js (with continuations)
    if (client) {
      try {
        let plData = await client.getPlaylist(listId);
        let guard = 0;
        while (plData) {
          const before = tracks.length;
          for (const item of (plData.items || plData.videos || [])) {
            // only the playlist's own rows: suggested videos come as other item types
            if (item && item.type && !/^(?:PlaylistVideo|PlaylistPanelVideo)$/.test(item.type)) continue;
            const vid = item?.id || item?.video_id;
            if (!vid || seenVids.has(vid)) continue;
            seenVids.add(vid);
            tracks.push({
              id: vid,
              title: item.title?.text || (typeof item.title === 'string' ? item.title : '') || 'Untitled',
              artist: item.author?.name || item.authors?.[0]?.name || 'YouTube',
              duration: Number(item.duration?.seconds || 0),
              thumbnail: item.thumbnails?.[0]?.url || pl.thumbnail || '',
              platform: 'youtube'
            });
          }
          if (!plData.has_continuation || tracks.length === before || tracks.length >= MAX || ++guard > 60) break;
          plData = await plData.getContinuation();
        }
      } catch (e) { this._log('warn', `getPlaylist(${listId}): ${e.message}`); }
    }
    if (tracks.length || !cookie) return tracks;

    // 2. POST browse VL<id>
    let token = null;
    try {
      const plJson = await this._innertubePost('browse', { browseId: `VL${listId}` }, cookie);
      this._collectTracksFrom(plJson, seenVids, tracks, pl.thumbnail);
      if (tracks.length) token = this._findContinuation(plJson);
    } catch (_) {}

    // 3. GET playlist page HTML (private / unlisted work with the cookie)
    if (!tracks.length) {
      try {
        const { body: html } = await this._request(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, { method: 'GET', headers: { Cookie: cookie } });
        const parsed = this._extractJsonAfter(html, 'ytInitialData');
        if (parsed) {
          this._collectTracksFrom(parsed, seenVids, tracks, pl.thumbnail);
          token = this._findContinuation(parsed);
        }
      } catch (e) { this._log('warn', `playlist page ${listId}: ${e.message}`); }
    }

    // continuations (more than 100 videos); stops quietly if YouTube refuses the POST
    let guard = 0;
    while (token && tracks.length < MAX && guard++ < 60) {
      try {
        const cont = await this._innertubePost('browse', { continuation: token }, cookie);
        const before = tracks.length;
        this._collectTracksFrom(cont, seenVids, tracks, pl.thumbnail);
        token = tracks.length > before ? this._findContinuation(cont) : null;
      } catch (_) { token = null; }
    }
    return tracks;
  }

  // Finds `ytInitialData = {...}` (or the '\x7b...' string form) and returns the parsed object.
  _extractJsonAfter(html, marker) {
    if (!html || typeof html !== 'string') return null;
    let from = 0;
    while (true) {
      const idx = html.indexOf(marker, from);
      if (idx < 0) return null;
      from = idx + marker.length;
      let j = from;
      while (j < html.length && /[\s"'\]]/.test(html[j])) j++;
      if (html[j] !== '=' && html[j] !== ':') continue;
      j++;
      while (j < html.length && /\s/.test(html[j])) j++;
      if (html[j] === '\'' ) {
        const end = html.indexOf('\'', j + 1);
        if (end < 0) continue;
        try {
          const decoded = html.slice(j + 1, end).replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\\/g, '\\');
          const obj = JSON.parse(decoded);
          if (obj && typeof obj === 'object') return obj;
        } catch (_) {}
        continue;
      }
      if (html[j] !== '{') continue;
      const obj = this._scanJsonObject(html, j);
      if (obj) return obj;
    }
  }

  _scanJsonObject(html, start) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(html.slice(start, i + 1)); } catch (_) { return null; }
        }
      }
    }
    return null;
  }

  async _request(url, { method = 'GET', headers = {}, body } = {}) {
    const mergedHeaders = {
      'User-Agent': WEB_UA,
      'Accept-Language': 'en-US,en;q=0.9',
      ...(headers || {})
    };
    if (this._hasNativeFetch()) {
      const opts = { url, method, headers: mergedHeaders };
      if (body !== undefined) opts.body = body;
      const res = await globalThis.EclipseNative.fetchWithCookie(opts);
      if (res && Array.isArray(res.setCookies) && res.setCookies.length && mergedHeaders.Cookie) this._absorbSetCookies(mergedHeaders.Cookie, res.setCookies);
      return { status: Number(res && res.status) || 0, body: res && typeof res.body === 'string' ? res.body : '' };
    }
    const res = await fetch(url, { method, headers: mergedHeaders, body });
    return { status: res.status, body: await res.text().catch(() => '') };
  }

  // Keeps the saved cookie of the account that sent `cookie` up to date with what Google set in the answer;
  // without this an older account's copy went stale once the WebView had moved on to another account.
  _absorbSetCookies(cookie, setCookies) {
    const acc = this.accounts.find((a) => a.cookie === cookie);
    if (!acc) return;
    const jar = new Map();
    for (const part of String(acc.cookie).split(';')) { const i = part.indexOf('='); if (i > 0) jar.set(part.slice(0, i).trim(), part.slice(i + 1).trim()); }
    let changed = false;
    for (const sc of setCookies) {
      const first = String(sc).split(';')[0];
      const i = first.indexOf('=');
      if (i <= 0) continue;
      const k = first.slice(0, i).trim();
      const v = first.slice(i + 1).trim();
      const domain = (String(sc).match(/;\s*domain=([^;]+)/i) || [])[1] || '.youtube.com';
      if (!/youtube\.com$/i.test(domain.trim())) continue;
      if (/;\s*max-age=0/i.test(sc) || /expires=Thu, 01 Jan 1970/i.test(sc)) continue;
      if (jar.get(k) !== v) { jar.set(k, v); changed = true; }
    }
    if (!changed) return;
    acc.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    this.activeClient = null;
    this.saveAccounts().catch(() => {});
  }

  async _getText(url, headers) {
    return (await this._request(url, { method: 'GET', headers })).body;
  }

  async _postJson(url, headers, bodyObj) {
    const { status, body } = await this._request(url, { method: 'POST', headers: { 'X-Goog-AuthUser': '0', ...(headers || {}) }, body: JSON.stringify(bodyObj || {}) });
    let json = null;
    try { json = JSON.parse(body || 'null'); } catch (_) {}
    if (status >= 400) {
      const err = new Error(`HTTP ${status}${json?.error?.status ? ` ${json.error.status}` : ''}`);
      err.status = status;
      throw err;
    }
    return json;
  }

  async _innertubePost(endpoint, payload, cookie) {
    const authHdr = this._buildSapisidAuthHeader(cookie, 'https://www.youtube.com');
    if (!authHdr) throw new Error('cookie has no SAPISID');
    return this._postJson(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
      'Content-Type': 'application/json',
      'Cookie': cookie,
      'Authorization': authHdr,
      'X-Origin': 'https://www.youtube.com',
      'Origin': 'https://www.youtube.com',
      'Referer': 'https://www.youtube.com/',
      'X-Youtube-Client-Name': '1',
      'X-Youtube-Client-Version': WEB_CLIENT_VERSION
    }, { ...payload, context: { client: { clientName: 'WEB', clientVersion: WEB_CLIENT_VERSION, hl: 'en', gl: 'US' } } });
  }

  async _syncCapacitorCookies(cookieString) {
    try {
      const capCookies = typeof globalThis !== 'undefined' && globalThis.Capacitor?.Plugins?.CapacitorCookies;
      if (!capCookies || typeof capCookies.setCookie !== 'function' || !cookieString) return;
      for (const pair of String(cookieString).split(';')) {
        const idx = pair.indexOf('=');
        if (idx <= 0) continue;
        const key = pair.slice(0, idx).trim();
        const value = pair.slice(idx + 1).trim();
        if (!key) continue;
        await capCookies.setCookie({ url: 'https://www.youtube.com', key, value }).catch(() => {});
      }
    } catch (_) {}
  }

  _cookieValue(cookieString, name) {
    const m = String(cookieString || '').match(new RegExp(`(?:^|;\\s*)${name.replace(/[$]/g, '\\$&')}=([^;]+)`));
    return m ? m[1].trim() : '';
  }

  // Same header the youtube.com web client sends: SAPISIDHASH + 1P/3P variants.
  _buildSapisidAuthHeader(cookieString, origin = 'https://www.youtube.com') {
    const sapisid = this._cookieValue(cookieString, 'SAPISID') || this._cookieValue(cookieString, '__Secure-3PAPISID');
    if (!sapisid) return null;
    const ts = Math.floor(Date.now() / 1000);
    const h = (v) => crypto.createHash('sha1').update(`${ts} ${v} ${origin}`).digest('hex');
    const parts = [`SAPISIDHASH ${ts}_${h(sapisid)}`];
    const p1 = this._cookieValue(cookieString, '__Secure-1PAPISID');
    const p3 = this._cookieValue(cookieString, '__Secure-3PAPISID');
    if (p1) parts.push(`SAPISID1PHASH ${ts}_${h(p1)}`);
    if (p3) parts.push(`SAPISID3PHASH ${ts}_${h(p3)}`);
    return parts.join(' ');
  }
  // Backward-compatible method aliases for route controllers
  getLoginUrl() {
    return this.getGoogleLoginUrl();
  }

  listAccounts() {
    return this.getAccounts();
  }

  getActiveAccount() {
    const raw = this.getDefaultAccount();
    return raw ? this.getSanitizedAccount(raw) : null;
  }

  getRawActiveAccount() {
    return this.getDefaultAccount();
  }

  getSanitizedAccount(account) {
    if (!account) return null;
    const { cookie, ...sanitized } = account;
    return sanitized;
  }

  async authenticateWithCookie(cookieString) {
    return await this.addAccountFromCookie(cookieString);
  }
}

module.exports = YtmAuthManager;
