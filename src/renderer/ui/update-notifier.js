// Eclipse Auto-Update Notifier & Markdown Changelog Viewer (Mobile)
// Enterprise Auto-Update System conforming to Chrome/VS Code standard
(() => {
  const build = window.ECLIPSE_BUILD || {};
  // Eclipse's words in the app's language (ui/i18n.js); plain English when it isn't there
  const fillIn = (t, a) => String(t).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : ''));
  const I18N = window.EclipseI18n || {
    text: (el, t, ...a) => { if (el) el.textContent = t && t.i18n ? String(t) : fillIn(t, a); },
    Tf: (t, ...a) => fillIn(t, a), Th: (t, ...a) => fillIn(t, a).replace(/&/g, '&amp;'),
    Tm: (t, ...a) => ({ i18n: t, args: a, toString: () => fillIn(t, a) }),
  };
  const Tf = (t, ...a) => I18N.Tf(t, ...a);
  const Tm = (t, ...a) => I18N.Tm(t, ...a);
  const Th = (t, ...a) => I18N.Th(t, ...a);
  const REPO = build.repo || 'valzevox/eclipse-mobile';
  let CURRENT_VER = String(build.version || '1.0.50').replace(/^v/i, '');
  const CHECK_MIN_INTERVAL = 3 * 3600 * 1000; // 3 hours minimum check on resume
  const SNOOZE = 24 * 3600 * 1000;
  const UNIVERSAL_PACKAGE_ID = 'com.valzevox.eclipsemobile';
  const LEGACY_VIVO_PACKAGE_ID = 'com.spotify.music';
  const MIGRATION_GUIDE_URL = 'https://github.com/' + REPO + '/blob/main/docs/release/universal-apk-migration-v1.3.0.md';

  const MOVE_SITE_URL = 'https://eclipse-player.vercel.app/?update=1'; // the website, with the steps on top

  let cachedEnv = null;
  async function resolveAppEnvironment() {
    if (cachedEnv) return cachedEnv;
    const isIOS = (window.Capacitor && typeof window.Capacitor.getPlatform === 'function')
      ? window.Capacitor.getPlatform() === 'ios'
      : /iphone|ipad|ipod/i.test(navigator.userAgent);

    let packageName = '';
    let flavor = '';
    let vendor = 'generic';
    let manufacturer = '';
    let brand = '';
    let model = '';
    let nativeVer = '';

    // 1. Primary: Native MediaControlsPlugin.getAppEnvironment()
    try {
      if (window.EclipseNative && typeof window.EclipseNative.getAppEnvironment === 'function') {
        const env = await window.EclipseNative.getAppEnvironment();
        if (env && typeof env === 'object') {
          if (env.packageName) packageName = String(env.packageName).trim();
          if (env.vendor) vendor = String(env.vendor);
          if (env.manufacturer) manufacturer = String(env.manufacturer);
          if (env.brand) brand = String(env.brand);
          if (env.model) model = String(env.model);
          if (env.versionName) nativeVer = String(env.versionName).replace(/^v/i, '');
        }
      }
    } catch (_) {}

    // 2. Fallback: Capacitor App.getInfo()
    if (!packageName) {
      try {
        const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
        if (capApp && typeof capApp.getInfo === 'function') {
          const info = await capApp.getInfo();
          if (info && info.id) packageName = String(info.id).trim();
          if (info && info.version && !nativeVer) nativeVer = String(info.version).replace(/^v/i, '');
        }
      } catch (_) {}
    }

    // 3. Fallback: islandState()
    if (!packageName && window.EclipseNative && typeof window.EclipseNative.islandState === 'function') {
      try {
        const st = await window.EclipseNative.islandState();
        if (st && st.packageName) packageName = String(st.packageName).trim();
        if (st && st.vendor && vendor === 'generic') vendor = String(st.vendor);
      } catch (_) {}
    }

    // 4. Derive package status deterministically from installed packageName (never trust stale localStorage flavor)
    let legacyVivo = false;
    let unsupportedPackage = false;
    if (isIOS) {
      flavor = 'ios';
      packageName = packageName || UNIVERSAL_PACKAGE_ID;
    } else if (packageName === LEGACY_VIVO_PACKAGE_ID) {
      flavor = 'legacy-vivo';
      legacyVivo = true;
      unsupportedPackage = true;
    } else if (packageName === UNIVERSAL_PACKAGE_ID) {
      flavor = 'universal';
    } else if (packageName) {
      flavor = 'unsupported';
      legacyVivo = packageName.toLowerCase().includes('vivo');
      unsupportedPackage = true;
    } else {
      flavor = 'unknown';
      unsupportedPackage = true;
    }

    if (nativeVer && /^\d+\.\d+\.\d+/.test(nativeVer) && isNewerVer(nativeVer, CURRENT_VER)) {
      CURRENT_VER = nativeVer;
    }

    if (!unsupportedPackage && (flavor === 'universal' || flavor === 'ios')) {
      try {
        localStorage.setItem('eclipse_installed_flavor', flavor);
        localStorage.setItem('eclipse_installed_asset_pattern', flavor);
      } catch (_) {}
    }

    cachedEnv = {
      isIOS,
      packageName,
      flavor,
      legacyVivo,
      unsupportedPackage,
      vendor,
      manufacturer,
      brand,
      model
    };
    return cachedEnv;
  }

  function makeLegacyVivoResult() {
    return {
      url: '',
      fallbackUrl: '',
      assetName: '',
      sha512: '',
      size: 0,
      packageName: '',
      flavorKey: 'legacy-vivo',
      legacyVivo: true,
      unsupportedPackage: true,
      reason: 'legacy_vivo_package',
      migrationUrl: MIGRATION_GUIDE_URL,
      message: 'The old vivo build (' + LEGACY_VIVO_PACKAGE_ID + ') cannot be updated with the Universal APK (' + UNIVERSAL_PACKAGE_ID + '). Back up your data, uninstall the old build, install the Universal one and restore the backup.'
    };
  }

  function makeUnsupportedResult(reason, legacyVivo) {
    return {
      url: '',
      fallbackUrl: '',
      assetName: '',
      sha512: '',
      size: 0,
      packageName: '',
      flavorKey: legacyVivo ? 'legacy-vivo' : '',
      legacyVivo: !!legacyVivo,
      unsupportedPackage: true,
      reason: reason || 'unsupported_package'
    };
  }

  function isValidUniversalEntry(entry) {
    if (!entry || typeof entry !== 'object' || !entry.url) return false;
    const urlLower = String(entry.url).toLowerCase();
    const assetLower = String(entry.assetName || '').toLowerCase();
    if (urlLower.includes('vivo') || assetLower.includes('vivo')) return false;
    if (entry.packageName && String(entry.packageName).trim() !== UNIVERSAL_PACKAGE_ID) return false;
    return true;
  }

  function selectPackageForEnvironment(manifest, env) {
    if (!manifest || typeof manifest !== 'object') {
      return makeUnsupportedResult('missing_manifest', false);
    }
    const isIOS = !!(env && env.isIOS);
    const pkgName = String((env && env.packageName) || '').trim();
    const envFlavor = String((env && env.flavor) || '').trim().toLowerCase();
    const pkgs = manifest.packages && typeof manifest.packages === 'object' ? manifest.packages : null;
    const tag = manifest.tag || ('v' + manifest.version);

    if (isIOS || envFlavor === 'ios') {
      if (pkgs && pkgs.ios && pkgs.ios.url) {
        if (pkgs.ios.packageName && String(pkgs.ios.packageName).trim() !== UNIVERSAL_PACKAGE_ID) {
          return makeUnsupportedResult('package_name_mismatch', false);
        }
        return {
          url: pkgs.ios.url,
          fallbackUrl: pkgs.ios.fallbackUrl || pkgs.ios.url,
          assetName: pkgs.ios.assetName || '',
          sha512: pkgs.ios.sha512 || '',
          size: pkgs.ios.size || 0,
          packageName: pkgs.ios.packageName || UNIVERSAL_PACKAGE_ID,
          flavorKey: 'ios',
          legacyVivo: false,
          unsupportedPackage: false
        };
      }
      return {
        url: manifest.page || ('https://github.com/' + REPO + '/releases/tag/' + tag),
        fallbackUrl: manifest.page || ('https://github.com/' + REPO + '/releases/latest'),
        assetName: '',
        sha512: '',
        size: 0,
        packageName: UNIVERSAL_PACKAGE_ID,
        flavorKey: 'ios',
        legacyVivo: false,
        unsupportedPackage: false
      };
    }

    // Legacy Vivo package ID cannot update in-place with the Universal APK
    if (pkgName === LEGACY_VIVO_PACKAGE_ID) {
      return makeLegacyVivoResult();
    }
    if (pkgName && pkgName !== UNIVERSAL_PACKAGE_ID) {
      return makeUnsupportedResult('unsupported_package', pkgName.toLowerCase().includes('vivo'));
    }
    if (!pkgName) {
      if (envFlavor === 'legacy-vivo' || envFlavor === 'vivo' || (env && env.legacyVivo)) {
        return makeLegacyVivoResult();
      }
      return makeUnsupportedResult('missing_package_name', false);
    }
    if (env && env.unsupportedPackage) {
      return makeUnsupportedResult('unsupported_package', !!env.legacyVivo);
    }

    if (pkgs) {
      // 1. Canonical Universal package entry
      if (pkgs.universal && isValidUniversalEntry(pkgs.universal)) {
        const entry = pkgs.universal;
        return {
          url: entry.url,
          fallbackUrl: entry.fallbackUrl || entry.url,
          assetName: entry.assetName || '',
          sha512: entry.sha512 || '',
          size: entry.size || 0,
          packageName: entry.packageName || UNIVERSAL_PACKAGE_ID,
          flavorKey: 'universal',
          legacyVivo: false,
          unsupportedPackage: false
        };
      }
      // 2. Compatibility alias for legacy manifests (never packages.vivo)
      if (pkgs.standard && isValidUniversalEntry(pkgs.standard)) {
        const entry = pkgs.standard;
        return {
          url: entry.url,
          fallbackUrl: entry.fallbackUrl || entry.url,
          assetName: entry.assetName || '',
          sha512: entry.sha512 || '',
          size: entry.size || 0,
          packageName: entry.packageName || UNIVERSAL_PACKAGE_ID,
          flavorKey: 'standard',
          legacyVivo: false,
          unsupportedPackage: false
        };
      }
      // Fail closed when manifest.packages has no valid Universal package (never select packages.vivo)
      return makeUnsupportedResult('no_universal_package', false);
    }

    // Legacy single-url manifest fallback: accept only non-vivo URL matching canonical package ID
    const rawUrl = String(manifest.url || '').trim();
    if (!rawUrl) {
      return makeUnsupportedResult('no_universal_package', false);
    }
    if (rawUrl.toLowerCase().includes('vivo')) {
      return makeUnsupportedResult('invalid_universal_url', false);
    }
    if (manifest.packageName && String(manifest.packageName).trim() !== UNIVERSAL_PACKAGE_ID) {
      return makeUnsupportedResult('package_name_mismatch', false);
    }
    return {
      url: rawUrl,
      fallbackUrl: 'https://github.com/' + REPO + '/releases/latest/download/Eclipse.apk',
      assetName: manifest.assetName || ('Eclipse-' + tag + '.apk'),
      sha512: manifest.sha512 || '',
      size: manifest.size || 0,
      packageName: UNIVERSAL_PACKAGE_ID,
      flavorKey: 'universal',
      legacyVivo: false,
      unsupportedPackage: false
    };
  }

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  function parseVer(v) {
    return String(v || '').replace(/^v/i, '').trim().split('.').map((n) => parseInt(n, 10) || 0);
  }

  function isNewerVer(remote, local) {
    const r = parseVer(remote);
    const l = parseVer(local);
    const len = Math.max(r.length, l.length);
    for (let i = 0; i < len; i++) {
      if ((r[i] || 0) > (l[i] || 0)) return true;
      if ((r[i] || 0) < (l[i] || 0)) return false;
    }
    return false;
  }

  // Release notes as the page shows them; the look is in mobile/mobile.css (.upd-notes)
  function renderMarkdown(md) {
    if (!md) return '<p data-i18n>See full release details on GitHub Release page.</p>';
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const inline = (s) => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/(?:\[([^\]]+)\]\()?(https:\/\/[^\s<>"')]+)\)?/g, (all, name, url) => '<a href="#" data-url="' + url + '">' + (name || url) + '</a>');

    let out = '';
    let code = null;
    let rows = 0; // rows of the table being read
    for (const line of String(md).split(/\r?\n/)) {
      const t = line.trim();
      if (t.startsWith('```')) {
        if (code) { out += '<pre><code>' + esc(code.join('\n').trim()) + '</code></pre>'; code = null; } else code = [];
        continue;
      }
      if (code) { code.push(line); continue; }
      if (!t.startsWith('|')) rows = 0;
      if (!t || t.startsWith('<!--') || /^<\/?details>$/.test(t)) continue; // a folded part is shown open
      const summary = /^<summary>(.*)<\/summary>$/.exec(t);
      const head = /^(#{1,4}) (.+)$/.exec(t);
      const item = /^(?:[-*]|(\d+)\.) (.+)$/.exec(t);
      if (summary) out += '<h4>' + inline(summary[1]) + '</h4>';
      else if (head) { const h = ['h2', 'h3', 'h4', 'h5'][head[1].length - 1]; out += '<' + h + '>' + inline(head[2]) + '</' + h + '>'; }
      else if (item) out += '<div class="upd-item"><span class="upd-mark">' + (item[1] ? item[1] + '.' : '&bull;') + '</span><span>' + inline(item[2]) + '</span></div>';
      else if (t.startsWith('|')) {
        // tables are too wide for a phone: one block per row, without the head and the line under it
        if (++rows > 2) out += '<div class="upd-row">' + t.replace(/^\||\|$/g, '').split('|').map((c) => '<div>' + inline(c.trim()) + '</div>').join('') + '</div>';
      } else out += '<p>' + inline(t) + '</p>';
    }
    if (code && code.length) out += '<pre><code>' + esc(code.join('\n').trim()) + '</code></pre>';
    return out;
  }

  // The whole description of a release. latest.json carries only the short notes, so it is asked for when the
  // page is opened, once per version (never on a timer: GitHub allows 60 of these an hour).
  const fullNotes = {};
  async function fetchFullNotes(version) {
    if (!/^\d+\.\d+\.\d+$/.test(String(version))) return '';
    if (fullNotes[version]) return fullNotes[version];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch('https://api.github.com/repos/' + REPO + '/releases/tags/v' + version, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: ctrl.signal
      });
      const body = res.ok ? String((await res.json()).body || '').trim() : '';
      if (body) fullNotes[version] = body;
      return body;
    } catch (_) {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }

  // 1. Static CDN manifest (Bypasses GitHub 60 req/h rate limit) with API fallback
  async function fetchManifest() {
    const staticUrl = 'https://github.com/' + REPO + '/releases/latest/download/latest.json';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(staticUrl, {
        headers: { Accept: 'application/json' },
        signal: ctrl.signal
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.version) return data;
      }
    } catch (_) {}
    finally {
      clearTimeout(timer);
    }

    // Fallback: GitHub Releases API
    const apiCtrl = new AbortController();
    const apiTimer = setTimeout(() => apiCtrl.abort(), 10000);
    try {
      const res = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        signal: apiCtrl.signal
      });
      if (res.ok) {
        const rel = await res.json();
        const tag = String(rel.tag_name || '').trim();
        const verMatch = tag.match(/^v?(\d+\.\d+\.\d+)/);
        const remoteVer = verMatch ? verMatch[1] : tag.replace(/^v/i, '');
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const isApk = (a) => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk');
        const isUniversalApk = (a) => isApk(a)
          && !a.name.toLowerCase().includes('vivo')
          && typeof a.browser_download_url === 'string'
          && !!a.browser_download_url
          && !a.browser_download_url.toLowerCase().includes('vivo');

        const universalAsset = assets.find((a) => isUniversalApk(a) && a.name.includes(remoteVer)) || assets.find(isUniversalApk);
        if (!universalAsset) {
          return {
            version: remoteVer,
            tag: tag,
            notes: rel.body || '',
            url: '',
            packages: {},
            page: rel.html_url || ('https://github.com/' + REPO + '/releases/tag/' + tag),
            blocked: [],
            minSupported: '0.0.0'
          };
        }

        const universalUrl = universalAsset.browser_download_url;
        const universalPkg = {
          packageName: UNIVERSAL_PACKAGE_ID,
          assetName: universalAsset.name,
          url: universalUrl,
          fallbackUrl: 'https://github.com/' + REPO + '/releases/latest/download/Eclipse.apk',
          sha512: '',
          size: Number.isFinite(universalAsset.size) ? universalAsset.size : 0
        };

        return {
          version: remoteVer,
          tag: tag,
          notes: rel.body || '',
          url: universalUrl,
          packages: {
            universal: universalPkg,
            standard: Object.assign({}, universalPkg)
          },
          page: rel.html_url || ('https://github.com/' + REPO + '/releases/tag/' + tag),
          blocked: [],
          minSupported: '0.0.0'
        };
      }
      return null;
    } catch (_) {
      return null;
    } finally {
      clearTimeout(apiTimer);
    }
  }

  function openExternal(url) {
    if (window.EclipseNative && typeof window.EclipseNative.openUrl === 'function') {
      window.EclipseNative.openUrl(url);
      return;
    }
    window.open(url, '_system');
    location.href = url;
  }

  function persistPlaybackState() {
    try {
      const audio = document.querySelector('audio');
      const nowPlayingTitle = document.querySelector('.now-playing-title, #track-title');
      const nowPlayingArtist = document.querySelector('.now-playing-artist, #track-artist');
      const state = {
        savedAt: Date.now(),
        currentTime: audio ? audio.currentTime : 0,
        paused: audio ? audio.paused : true,
        volume: audio ? audio.volume : 1,
        title: nowPlayingTitle ? nowPlayingTitle.textContent : '',
        artist: nowPlayingArtist ? nowPlayingArtist.textContent : '',
        trackId: window.currentTrackId || null,
        queue: window.currentQueue || []
      };
      localStorage.setItem('eclipse_playback_resume', JSON.stringify(state));

      // Native commit() to disk via SharedPreferences (Spec v3)
      if (window.EclipseNative && typeof window.EclipseNative.persistPlaybackStateSync === 'function') {
        window.EclipseNative.persistPlaybackStateSync(state);
      }
    } catch (_) {}
  }

  let modalEl = null;
  function showUpdateModal(update, options = {}) {
    if (modalEl) modalEl.remove();
    modalEl = document.createElement('div');
    modalEl.id = 'eclipse-update-modal';
    
    const isChangelogOnly = !!options.isChangelogOnly;
    const isBlocked = !!options.isBlocked;
    const isMandatory = !!options.isMandatory;
    const isNoSafeTarget = !!options.isNoSafeTarget;
    const isLegacyVivo = !!options.isLegacyVivo;
    const isUnsupportedPackage = !!options.isUnsupportedPackage;

    let title = Th("Update Available");
    const flavorLabel = update.flavor === 'ios'
      ? 'iOS Edition'
      : ((update.flavor === 'legacy-vivo' || update.flavor === 'vivo')
        ? 'Legacy Vivo Edition'
        : 'Universal Android Edition');
    let subtitle = "Eclipse v" + update.version + " &bull; " + flavorLabel;
    let actionBtnText = Th('Download & Install');

    if (isChangelogOnly) {
      title = Th("What's New in Eclipse");
      subtitle = "Eclipse v" + update.version + " &bull; " + Th("Just Updated");
      actionBtnText = Th('Got it');
    } else if (isNoSafeTarget) {
      title = Th('This release was withdrawn');
      subtitle = Th('Your version (v{0}) was withdrawn', CURRENT_VER);
      actionBtnText = Th('Got it');
    } else if (isLegacyVivo) {
      title = Th('Move to the Universal version');
      subtitle = Th('The old build ({0}) cannot update itself', LEGACY_VIVO_PACKAGE_ID);
      actionBtnText = Th('Got it');
    } else if (isUnsupportedPackage) {
      title = Th("Can't update by itself");
      subtitle = Th('This build is not the Universal version');
      actionBtnText = Th('Got it');
    } else if (isBlocked) {
      title = Th('Your version has a serious problem');
      subtitle = Th('Version {0} was withdrawn because of a serious error.', CURRENT_VER);
      actionBtnText = Th('Install the fix now');
    } else if (isMandatory) {
      title = Th('Update required');
      subtitle = Th('Your version is no longer supported.');
      actionBtnText = Th('Update now');
    }

    const size = !isChangelogOnly && update.size > 0 ? ' &bull; ' + (update.size / 1048576).toFixed(1) + ' MB' : '';
    const canClose = !isBlocked && !isMandatory;
    modalEl.className = isBlocked ? 'is-blocked' : (canClose ? 'can-close' : '');
    let html = '<div class="upd-page" role="dialog" aria-modal="true" aria-labelledby="eclipse-upd-title">';
    html += '<div class="upd-head"><div class="upd-logo">';
    html += '<svg viewBox="0 0 512 512" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M256 36C134.497 36 36 134.497 36 256C36 377.503 134.497 476 256 476C330.185 476 395.816 439.298 435.691 383.105C411.519 401.181 381.471 411.9 348.9 411.9C268.819 411.9 203.9 346.981 203.9 266.9C203.9 186.819 268.819 121.9 348.9 121.9C381.471 121.9 411.519 132.619 435.691 150.695C395.816 94.502 330.185 36 256 36ZM372 204C364.268 204 358 210.268 358 218V316C358 323.732 364.268 330 372 330C379.732 330 386 323.732 386 316V218C386 210.268 379.732 204 372 204ZM424 176C416.268 176 410 182.268 410 190V344C410 351.732 416.268 358 424 358C431.732 358 438 351.732 438 344V190C438 182.268 431.732 176 424 176ZM320 236C312.268 236 306 242.268 306 250V284C306 291.732 312.268 298 320 298C327.732 298 334 291.732 334 284V250C334 242.268 327.732 236 320 236Z"/></svg></div>';
    html += '<div class="upd-names"><div class="upd-title" id="eclipse-upd-title">' + title + '</div><div class="upd-sub">' + subtitle + size + '</div></div></div>';
    html += '<div class="upd-notes" id="eclipse-upd-notes">' + renderMarkdown(update.notes) + '</div>';
    html += '<div class="upd-foot"><div id="eclipse-upd-progress-wrap" class="upd-progress" style="display:none;">';
    html += '<div class="upd-progress-text"><span id="eclipse-upd-status-text">' + Th('Downloading update…') + '</span><span id="eclipse-upd-pct-text">0%</span></div>';
    html += '<div class="upd-track"><div id="eclipse-upd-bar" style="width:0%;"></div></div></div>';
    html += '<div class="upd-buttons">';
    if (!isChangelogOnly && canClose) html += '<button type="button" id="eclipse-upd-later">' + Th('Later') + '</button>';
    html += '<button type="button" id="eclipse-upd-go">' + actionBtnText + '</button>';
    html += '</div></div></div>';
    modalEl.innerHTML = html;
    document.body.appendChild(modalEl);
    // The short notes are there at once; the whole description takes their place when it has come
    if (!isNoSafeTarget && !isLegacyVivo && !isUnsupportedPackage) {
      const page = modalEl;
      const warning = isBlocked || isMandatory ? update.notes + '\n\n' : '';
      fetchFullNotes(update.version).then((full) => {
        const box = full && page === modalEl && page.querySelector('#eclipse-upd-notes');
        if (!box) return;
        const at = box.scrollTop;
        box.innerHTML = renderMarkdown(warning + full);
        box.scrollTop = at;
      });
    }
    modalEl.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[data-url]');
      if (!a) return;
      e.preventDefault();
      openExternal(a.dataset.url);
    });

    const laterBtn = modalEl.querySelector('#eclipse-upd-later');
    if (laterBtn) {
      laterBtn.addEventListener('click', () => {
        store.set('eclipse_update_snooze', { ver: isLegacyVivo ? ('migration-' + update.version) : update.version, until: Date.now() + SNOOZE });
        modalEl.remove();
        modalEl = null;
      });
    }

    const goBtn = modalEl.querySelector('#eclipse-upd-go');
    if (!isChangelogOnly && !isNoSafeTarget && !isLegacyVivo && !isUnsupportedPackage && window.EclipseNative && window.EclipseNative.updater && String(update.url || '').endsWith('.apk')) {
      nativeUi = { goBtn, laterBtn, progWrap: modalEl.querySelector('#eclipse-upd-progress-wrap'), bar: modalEl.querySelector('#eclipse-upd-bar'), statusTxt: modalEl.querySelector('#eclipse-upd-status-text'), pctTxt: modalEl.querySelector('#eclipse-upd-pct-text') };
      window.EclipseNative.updater.status().then((st) => { if (st && st.state !== 'idle') paintNative(st); });
    }
    goBtn.addEventListener('click', async () => {
      if (moveStep(goBtn.dataset.step)) return;
      if (isChangelogOnly || isNoSafeTarget || isLegacyVivo || isUnsupportedPackage) {
        modalEl.remove();
        modalEl = null;
        return;
      }

      const progWrap = modalEl.querySelector('#eclipse-upd-progress-wrap');
      const bar = modalEl.querySelector('#eclipse-upd-bar');
      const statusTxt = modalEl.querySelector('#eclipse-upd-status-text');
      const pctTxt = modalEl.querySelector('#eclipse-upd-pct-text');
      const upd = window.EclipseNative && window.EclipseNative.updater;

      // Android: background download (notification + bar here), installer opened only from a tap.
      // Music keeps playing; Android replaces the app when the user confirms in the installer.
      if (upd && String(update.url || '').endsWith('.apk')) {
        runNativeUpdate(update, { goBtn, laterBtn, progWrap, bar, statusTxt, pctTxt });
        return;
      }
      persistPlaybackState();
      openExternal(update.url);
      modalEl.remove();
      modalEl = null;
    });
  }

  // ---- Android native update flow -------------------------------------------------------------------------
  let nativeUi = null;
  let nativeWanted = null; // update the user asked for: started again once the permission is granted
  let nativeSubscribed = false;

  // Android never puts an app signed with another key, or under another name, over this one: trying again is no use
  const needsReinstall = (err) => /signature mismatch|packageName mismatch/i.test(String(err || ''));

  function formatNativeFailure(err) {
    const errMsg = String(err || Tf('The download failed'));
    if (needsReinstall(errMsg)) {
      return Tm('Android cannot put this version over the one you have: the old one has to be removed first. Eclipse keeps your data for you.');
    }
    if (errMsg.includes('PERMISSION_NEEDED')) {
      return Tm('Allow “Install unknown apps”, then press Try again.');
    }
    if (errMsg.includes('PLAYBACK_ACTIVE')) {
      return Tm('Pause the music before installing.');
    }
    return Tm('Update failed: {0}', errMsg);
  }

  // ---- Only after such a failure: keep the data, open the website, remove the old app -------------------------
  // The file is in Download/Eclipse before the website opens; "Remove the old version" never shows without it.
  let move = null; // { step: 'save' | 'site' | 'remove', path }, kept while the person is away on the website
  const MOVE_BUTTONS = { save: 'Try again', site: 'Open the website', remove: 'Remove the old version' };

  function paintMove() {
    const u = nativeUi;
    if (!move || !u || !document.body.contains(u.goBtn)) return;
    const foot = u.goBtn.closest('.upd-foot');
    let list = foot.querySelector('.upd-steps');
    if (!list) {
      list = document.createElement('div');
      list.className = 'upd-steps';
      list.innerHTML = '<div class="upd-why"></div>' + '<div class="upd-step"><i aria-hidden="true"></i><div><b></b><span></span></div></div>'.repeat(4);
      foot.insertBefore(list, foot.firstChild);
      I18N.text(list.querySelector('.upd-why'), formatNativeFailure('signature mismatch'));
      list.querySelectorAll('.upd-step')[1].addEventListener('click', () => { if (move.step === 'remove') openMoveSite(); });
    }
    if (u.progWrap) u.progWrap.style.display = 'none';
    const at = { save: 0, site: 1, remove: 2 }[move.step];
    const lines = [
      ['Keep your data', move.failed ? 'It could not be saved. Nothing was removed.' : (move.path ? Tm('Saved in {0}', move.path) : 'Saving playlists, favorites, history and settings…')],
      ['Download the new version', at > 1 ? 'Come back here when the file is downloaded. Tap here to open the website again.' : 'The website opens by itself. Come back here when the file is downloaded.'],
      ['Remove the old version', 'Android asks you once more. Your saved file stays.'],
      ['Install and get your data back', 'Open Eclipse.apk in your downloads, then choose "Get my data back" at the first start. Sign in to your music accounts again.'],
    ];
    list.querySelectorAll('.upd-step').forEach((row, i) => {
      row.classList.toggle('done', i < at);
      row.classList.toggle('now', i === at);
      row.classList.toggle('next', at === 2 && i === 3); // read before the app is gone
      row.querySelector('i').textContent = i < at ? '✓' : String(i + 1);
      I18N.text(row.querySelector('b'), lines[i][0]);
      I18N.text(row.querySelector('span'), lines[i][1]);
    });
    const saving = move.step === 'save' && !move.failed;
    I18N.text(u.goBtn, saving ? 'Saving…' : MOVE_BUTTONS[move.step]);
    u.goBtn.disabled = saving;
    u.goBtn.style.opacity = u.goBtn.disabled ? '0.5' : '1';
    u.goBtn.dataset.step = 'move-' + move.step;
    if (u.laterBtn) { I18N.text(u.laterBtn, 'Later'); u.laterBtn.style.display = 'inline-block'; }
  }

  function openMoveSite() {
    move.step = 'remove';
    openExternal(MOVE_SITE_URL);
    setTimeout(paintMove, 600); // the browser is in front by then
  }

  async function startMove() {
    if (move && !move.failed) { paintMove(); return; }
    move = { step: 'save', path: '' };
    paintMove();
    try {
      move.path = (await window.EclipseMoveData.save()).path;
    } catch (e) {
      move.failed = true;
      paintMove();
      return;
    }
    move.step = 'site';
    paintMove();
    // by itself, once: only while the person is looking at this page
    setTimeout(() => { if (move.step === 'site' && !document.hidden && nativeUi && document.body.contains(nativeUi.goBtn)) openMoveSite(); }, 2500);
  }

  // a tap on the main button during the move; false = not one of its steps
  function moveStep(step) {
    if (step === 'move-save') startMove();
    else if (step === 'move-site') openMoveSite();
    else if (step === 'move-remove') removeOld();
    else return false;
    return true;
  }

  // songs and settings may have changed since the file was written: it is written once more right before the end
  async function removeOld() {
    try { move.path = (await window.EclipseMoveData.save()).path; } catch (e) { move = { step: 'save', path: '', failed: true }; paintMove(); return; }
    paintMove();
    try { await window.EclipseNative.askUninstall(); } catch (e) { openExternal(MIGRATION_GUIDE_URL); }
  }

  function paintNative(st) {
    if (!nativeUi || !document.body.contains(nativeUi.goBtn)) return null;
    const u = nativeUi;
    if (st && st.state === 'failed') {
      const msg = formatNativeFailure(st.error);
      if (needsReinstall(st.error)) {
        startMove();
        return { step: 'move', button: MOVE_BUTTONS[move.step], busy: move.step === 'save', percent: 0, text: String(msg) };
      }
      I18N.text(u.goBtn, 'Try again');
      u.goBtn.disabled = false;
      u.goBtn.style.opacity = '1';
      u.goBtn.dataset.step = 'download';
      if (u.laterBtn) {
        I18N.text(u.laterBtn, 'Later');
        u.laterBtn.style.display = 'inline-block';
      }
      if (u.progWrap) u.progWrap.style.display = 'flex';
      if (u.statusTxt) I18N.text(u.statusTxt, msg);
      if (u.pctTxt) u.pctTxt.textContent = '';
      if (u.bar) u.bar.style.width = '0%';
      return { step: 'download', button: 'Try again', busy: false, percent: 0, text: String(msg) };
    }
    const flow = window.EclipseUpdateFlow;
    if (!flow) return null;
    const v = flow.updateStep(st);
    I18N.text(u.goBtn, v.button);
    u.goBtn.disabled = v.busy && v.step === 'verifying';
    u.goBtn.style.opacity = u.goBtn.disabled ? '0.5' : '1';
    u.goBtn.dataset.step = v.step;
    if (u.laterBtn) {
      I18N.text(u.laterBtn, v.busy ? 'Hide' : 'Later');
      u.laterBtn.style.display = 'inline-block';
    }
    if (v.text || v.busy) {
      if (u.progWrap) u.progWrap.style.display = 'flex';
      if (u.statusTxt) I18N.text(u.statusTxt, v.text, v.arg || '');
      if (u.pctTxt) u.pctTxt.textContent = (v.busy || v.step === 'install') ? v.percent + '%' : '';
      if (u.bar) u.bar.style.width = v.percent + '%';
    }
    return v;
  }

  function onNativeState(st) {
    if (st && st.state === 'ready') persistPlaybackState(); // saved (commit) as soon as the file is ready
    if (st && st.state === 'ready') setStatus(Tm('Eclipse v{0} is ready to install', st.version || ''), current);
    if (st && st.state === 'failed') setStatus(formatNativeFailure(st.error), current);
    if (st && st.state === 'failed' && needsReinstall(st.error)) nativeWanted = null; // or it is downloaded again on the way back from the guide
    paintNative(st);
  }

  async function startNativeDownload(update) {
    const upd = window.EclipseNative.updater;
    try {
      const st = await upd.start({ url: update.url, sha512: update.sha512 || '', version: update.version, size: update.size || 0 });
      onNativeState(st || { state: 'downloading', canInstall: true });
    } catch (e) {
      onNativeState({ state: 'failed', canInstall: true, error: String((e && e.message) || e) });
    }
  }

  async function runNativeUpdate(update, ui) {
    const upd = window.EclipseNative.updater;
    nativeUi = ui;
    nativeWanted = update;
    if (!nativeSubscribed) {
      nativeSubscribed = true;
      try { upd.onState(onNativeState); } catch (_) {}
    }
    const st = (await upd.status()) || { state: 'idle', canInstall: true };
    const step = ui.goBtn.dataset.step;
    if (step === 'install' && st.state === 'ready' && st.canInstall) {
      persistPlaybackState();
      try { await upd.install(); }
      catch (e) {
        const msg = String((e && e.message) || e);
        if (msg.includes('PERMISSION_NEEDED')) onNativeState(Object.assign({}, st, { canInstall: false }));
        else onNativeState({ state: 'failed', canInstall: true, error: msg });
      }
      return;
    }
    if (!st.canInstall) {
      if (step === 'permission') {
        try { await upd.openPermission(); } catch (_) {}
      } else {
        paintNative(st); // explain first; the next tap opens Settings
      }
      return;
    }
    if (st.state === 'downloading' || st.state === 'verifying' || st.state === 'ready') {
      onNativeState(st);
      if (st.state === 'downloading' && step === 'downloading') { modalEl && modalEl.remove(); modalEl = null; }
      return;
    }
    startNativeDownload(update);
  }

  // Back from "Install unknown apps": go on by itself.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !nativeWanted) return;
    const upd = window.EclipseNative && window.EclipseNative.updater;
    if (!upd) return;
    const st = await upd.status();
    if (!st || !st.canInstall) { if (st) paintNative(st); return; }
    if (st.state === 'idle' || st.state === 'failed') {
      if (!modalEl) showUpdateModal(nativeWanted);
      startNativeDownload(nativeWanted);
    } else if (st.state === 'ready') {
      if (!modalEl) showUpdateModal(nativeWanted);
      onNativeState(st);
    }
  });

  const statusEl = document.getElementById('update-status');
  const checkBtn = document.getElementById('btn-check-updates');
  const aboutVerEl = document.getElementById('about-version');
  if (aboutVerEl) I18N.text(aboutVerEl, 'Version {0}', CURRENT_VER);
  const creditsVerEl = document.querySelector('.settings-version-tag');
  if (creditsVerEl) creditsVerEl.textContent = 'v' + CURRENT_VER;

  const setStatus = (text, update) => {
    if (!statusEl) return;
    I18N.text(statusEl, text);
    statusEl.classList.toggle('has-update', !!update);
    if (checkBtn) I18N.text(checkBtn, update ? Tm('Update Now') : Tm('Check now'));
  };
  let current = null;

  async function check(manual) {
    if (manual) setStatus('Checking updates...');
    const env = await resolveAppEnvironment();
    if (aboutVerEl) I18N.text(aboutVerEl, 'Version {0}', CURRENT_VER);
    if (creditsVerEl) creditsVerEl.textContent = 'v' + CURRENT_VER;

    const manifest = await fetchManifest();
    if (!manifest) {
      if (manual) setStatus("Couldn't reach update server, try again later");
      return;
    }
    store.set('eclipse_update_last', Date.now());
    const pkg = selectPackageForEnvironment(manifest, env);
    if (pkg.legacyVivo) {
      current = null;
      setStatus(Tm('The old vivo build has to be moved to the Universal version by hand'));
      const snooze = store.get('eclipse_update_snooze');
      const snoozed = !manual && snooze && snooze.ver === ('migration-' + manifest.version) && Date.now() < (snooze.until || 0);
      if (!snoozed) {
        showUpdateModal({
          version: manifest.version,
          flavor: 'legacy-vivo',
          notes: '### ' + Tf('Move to the Universal version') + '\n\n'
            + Tf('The old build ({0}) cannot be updated with the Universal APK ({1}).', '`' + LEGACY_VIVO_PACKAGE_ID + '`', '`' + UNIVERSAL_PACKAGE_ID + '`')
            + '\n\n- ' + Tf('Step 1: back up your data in the app') + '\n- ' + Tf('Step 2: uninstall the old build')
            + '\n- ' + Tf('Step 3: install the Universal version') + '\n- ' + Tf('Step 4: restore the backup') + '\n\n' + Tf('The whole guide:') + '\n'
            + (pkg.migrationUrl || MIGRATION_GUIDE_URL),
          page: pkg.migrationUrl || manifest.page || MIGRATION_GUIDE_URL
        }, { isLegacyVivo: true });
      }
      return;
    }
    if (pkg.unsupportedPackage) {
      current = null;
      setStatus(Tm("Couldn't find an update that fits this build"));
      if (manual) {
        showUpdateModal({
          version: manifest.version || CURRENT_VER,
          flavor: env.flavor,
          notes: '### ' + Tf('Update blocked') + '\n\n' + Tf('There is no Universal APK for {0}. Get the official release here:', '`' + (env.packageName || 'unknown') + '`') + '\n' + (manifest.page || ('https://github.com/' + REPO + '/releases')),
          page: manifest.page || ('https://github.com/' + REPO + '/releases')
        }, { isUnsupportedPackage: true });
      }
      return;
    }
    const targetUrl = pkg.url;

    // 1. Check if current version is in blocked list
    const blockedList = Array.isArray(manifest.blocked) ? manifest.blocked : [];
    const isCurrentBlocked = blockedList.includes(CURRENT_VER);
    const isTargetBlocked = blockedList.includes(manifest.version);

    // Case: Both current and target versions are blocked -> no safe target
    if (isCurrentBlocked && isTargetBlocked) {
      setStatus(Tm('A fix is on its way'));
      showUpdateModal({
        version: CURRENT_VER,
        flavor: env.flavor,
        notes: '### ' + Tf('This release was withdrawn') + '\n\n' + Tf('Your version has a serious error. A fix is on its way, please check again later.'),
        page: manifest.page || ('https://github.com/' + REPO + '/releases')
      }, { isNoSafeTarget: true });
      return;
    }

    // Case 1: Current version is revoked/blocked
    if (isCurrentBlocked) {
      setStatus(Tm('Your version (v{0}) was withdrawn', CURRENT_VER));
      showUpdateModal({
        version: manifest.version,
        flavor: env.flavor,
        assetName: pkg.assetName,
        sha512: pkg.sha512,
        size: pkg.size || 0,
        notes: '### ' + Tf('This release was withdrawn') + '\n' + Tf('Your version has a serious error. Please install the fix now.'),
        url: targetUrl,
        page: manifest.page
      }, { isBlocked: true });
      return;
    }

    // 2. Check if current version is below minSupportedVersion
    const minSupported = manifest.minSupportedVersion || manifest.minSupported;
    if (minSupported && isNewerVer(minSupported, CURRENT_VER)) {
      setStatus(Tm('Version {0} is no longer supported', CURRENT_VER));
      showUpdateModal({
        version: manifest.version,
        flavor: env.flavor,
        assetName: pkg.assetName,
        sha512: pkg.sha512,
        size: pkg.size || 0,
        notes: '### ' + Tf('Update required') + '\n' + Tf('Your version is no longer supported. Please update to the newest one.'),
        url: targetUrl,
        page: manifest.page
      }, { isMandatory: true });
      return;
    }

    // 3. Target version in blocked list guard
    if (isTargetBlocked) {
      setStatus(Tm("You're up to date (v{0})", CURRENT_VER));
      return;
    }

    // 4. Normal update check
    if (manifest.version && isNewerVer(manifest.version, CURRENT_VER)) {
      current = {
        version: manifest.version,
        flavor: env.flavor,
        vendor: env.vendor,
        packageName: env.packageName,
        assetName: pkg.assetName,
        sha512: pkg.sha512,
        size: pkg.size || 0,
        notes: manifest.notes || '',
        url: targetUrl,
        fallbackUrl: pkg.fallbackUrl || targetUrl,
        page: manifest.page || ('https://github.com/' + REPO + '/releases/latest')
      };
      setStatus(Tm('Eclipse v{0} is available', current.version), current);

      // Respect 24h snooze for automatic checks
      if (!manual) {
        const snooze = store.get('eclipse_update_snooze');
        if (snooze && snooze.ver === current.version && Date.now() < (snooze.until || 0)) {
          return;
        }
      }
      showUpdateModal(current);
    } else {
      setStatus(Tm("You're up to date (v{0})", CURRENT_VER));
    }
  }

  if (checkBtn) checkBtn.addEventListener('click', () => (current ? showUpdateModal(current) : check(true)));
  if (statusEl) setStatus(Tm('Eclipse v{0} • Checks for updates automatically', CURRENT_VER));

  // "Just Updated" modal on fresh launch
  const lastSeenVer = store.get('eclipse_last_seen_version');
  if (lastSeenVer && isNewerVer(CURRENT_VER, lastSeenVer)) {
    store.set('eclipse_last_seen_version', CURRENT_VER);
    showUpdateModal({
      version: CURRENT_VER,
      notes: '### ' + Tf('Updated to v{0}', CURRENT_VER) + '\n' + Tf('Welcome to the newest version of Eclipse!'),
      page: 'https://github.com/' + REPO + '/releases/latest'
    }, { isChangelogOnly: true });
  } else if (!lastSeenVer) {
    store.set('eclipse_last_seen_version', CURRENT_VER);
  }

  setTimeout(() => check(false), 2000);

  // Resume check with 3h throttle to save battery and rate limits
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const last = store.get('eclipse_update_last') || 0;
      if (Date.now() - last > CHECK_MIN_INTERVAL) check(false);
    }
  });

  window.EclipseUpdates = {
    check: () => check(true),
    resolveAppEnvironment,
    selectPackageForEnvironment,
    fetchManifest,
    renderMarkdown
  };
})();