// modules/import.js
// Library import: playlist services, CSV/JSON exports, YouTube accounts, link import.
// Loaded as a classic script before app.js; shares the page's global scope with it.

async function pool(items, n, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = idx++;
      results[cur] = await fn(items[cur], cur);
    }
  }
  const workers = Array.from({ length: Math.min(n, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function normalizeImportText(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[\(\[](?:feat|ft)\.?\s+[^)\]]+[)\]]/gi, '')
    .replace(/\s*-\s*remaster(?:ed)?\b.*/gi, '')
    .replace(/[\(\[][^)\]]*remaster(?:ed)?[^)\]]*[)\]]/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toSeconds(dur) {
  if (typeof dur === 'string') {
    const trimmed = dur.trim();
    if (/^\d+(:\d{1,2}){1,2}$/.test(trimmed)) {
      return trimmed.split(':').map(Number).reduce((acc, n) => acc * 60 + n, 0);
    }
    const num = Number(trimmed);
    if (!Number.isNaN(num) && num > 0) {
      return num > 1000 ? Math.round(num / 1000) : Math.round(num);
    }
    return 0;
  }
  if (typeof dur === 'number' && dur > 0) {
    return dur > 1000 ? Math.round(dur / 1000) : Math.round(dur);
  }
  return 0;
}

async function checkSpotifyAuthStatus() {
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/spotify-status`, { headers: spotifyHeaders });
    const data = await res.json();
    spotifyConnected = !!data.connected;
    if (spLoginStatus) {
      if (spotifyConnected) {
        I18N.text(spLoginStatus, data.error ? Tm('Connected · {0}', data.error) : Tm('Connected'));
        spLoginStatus.style.color = 'var(--md-sys-color-primary, #6750A4)';
      } else {
        if (data.error) I18N.message(spLoginStatus, data.error); else I18N.text(spLoginStatus, 'Not connected');
        spLoginStatus.style.color = data.error ? 'var(--md-sys-color-error, #ba1a1a)' : 'var(--md-sys-color-outline)';
      }
    }
    if (currentSpotifyImportMode === 'login' && btnConfirmSpotifyImport && btnConfirmSpotifyImport.dataset.action !== 'done') {
      btnConfirmSpotifyImport.disabled = !spotifyConnected;
    }
  } catch (e) {}
}

function classifyImportError(provider, statusOrError, body) {
  let status = typeof statusOrError === 'number' ? statusOrError : 0;
  let rawMsg = '';
  if (statusOrError instanceof Error) {
    rawMsg = statusOrError.message || String(statusOrError);
  }
  if (typeof body === 'string') {
    rawMsg = rawMsg ? `${rawMsg} ${body}` : body;
  } else if (body && typeof body === 'object') {
    if (body.status && !status) status = Number(body.status);
    if (body.error) rawMsg = rawMsg ? `${rawMsg} ${body.error}` : String(body.error);
  }
  const msg = (rawMsg || '').toLowerCase();

  const lockIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  const searchIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;
  const clockIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
  const networkIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`;
  const restrictedIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`;
  const unknownIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;

  if (body && typeof body === 'object') {
    if (body.code === 'spotify_incomplete') {
      return { code: 'spotify_incomplete', title: 'Spotify returned only part of this playlist', hint: 'Connect your account or use Export files', icon: restrictedIcon };
    }
    if (body.code === 'spotify_forbidden' || (provider === 'spotify' && status === 403)) {
      return { code: 'spotify_forbidden', title: 'Spotify refused this playlist request (403)', hint: 'Try connecting an authorized account or use Export files', icon: restrictedIcon };
    }
    if (body.code === 'spotify_rate_limited' || (provider === 'spotify' && status === 429)) {
      return { code: 'spotify_rate_limited', title: 'Spotify is rate limiting requests. Wait a minute and try again.', hint: '', icon: clockIcon };
    }
    if (body.code === 'spotify_not_found' || (provider === 'spotify' && status === 404)) {
      return { code: 'spotify_not_found', title: 'Playlist not found. Is it public?', hint: '', icon: searchIcon };
    }
    if (body.code === 'facebook_unavailable') {
      return { code: 'facebook_unavailable', title: "Couldn't find a video at this Facebook link", hint: 'Only public videos and reels can be imported', icon: lockIcon };
    }
    if (body.code === 'yandex_region') {
      return { code: 'yandex_region', title: "Yandex Music isn't available where you are", hint: 'Yandex only serves some countries', icon: restrictedIcon };
    }
    if (body.code === 'yandex_private') {
      return { code: 'yandex_private', title: "Yandex Music didn't share this playlist", hint: 'Make it public in Yandex Music, or use its older link: music.yandex.ru/users/NAME/playlists/NUMBER', icon: lockIcon };
    }
    if (body.code === 'yandex_failed') {
      return { code: 'yandex_failed', title: "Couldn't read this playlist from Yandex Music", hint: 'Try again later, or use Export files', icon: unknownIcon };
    }
  }

  if (!navigator.onLine || msg.includes('network') || msg.includes('fetch') || msg.includes('dns') || msg.includes('econnrefused') || msg.includes('timeout') || msg.includes('offline') || msg.includes('etimedout')) {
    return { code: 'network', title: "Can't reach the service", hint: 'Check your connection', icon: networkIcon };
  }
  if (status === 429 || msg.includes('429') || msg.includes('too many requests')) {
    let hint = 'Try again in a minute';
    const mRetry = msg.match(/retry-after:?\s*(\d+)/i) || msg.match(/try again in\s*(\d+)/i);
    if (mRetry) hint = `Try again in ${mRetry[1]}s`;
    return { code: 'rate_limit', title: 'Too many requests', hint, icon: clockIcon };
  }
  if (status === 404 || msg.includes('404') || msg.includes('not found') || msg.includes('deleted') || msg.includes('does not exist') || msg.includes('incomplete youtube id') || msg.includes('unsupported link') || msg.includes('invalid spotify playlist url') || msg.includes('invalid apple music playlist url')) {
    return { code: 'not_found', title: 'Playlist not found', hint: 'Check the link', icon: searchIcon };
  }
  if (msg.includes('private') || msg.includes('isprivate') || msg.includes('sign in') || msg.includes('signin') || status === 401 || (provider !== 'spotify' && (status === 403 || msg.includes('403')))) {
    return { code: 'private', title: 'Your playlist is private', hint: 'Make it public and try again', icon: lockIcon };
  }
  if (status === 403 || msg.includes('403') || msg.includes('forbidden') || msg.includes('restricted') || msg.includes('refused')) {
    return { code: 'restricted', title: provider === 'spotify' ? "Spotify doesn't allow reading this playlist" : "This service doesn't allow reading this playlist", hint: 'Try the Export files method', icon: restrictedIcon };
  }
  return { code: 'unknown', title: "Couldn't read this playlist", hint: (provider === 'spotify' || provider === 'apple') ? 'Try the Export files method' : 'Check the link', icon: unknownIcon };
}

function showImportError(containerEl, errInfo) {
  if (!containerEl) return;
  containerEl.innerHTML = `
    <div class="import-error-icon">${errInfo.icon}</div>
    <div class="import-error-content">
      <div class="import-error-title">${escapeHtml(T(errInfo.title))}</div>
      <div class="import-error-hint">${escapeHtml(errInfo.hint ? T(errInfo.hint) : '')}</div>
    </div>
  `;
  containerEl.classList.remove('hidden');
}

function clearImportError(containerEl) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  containerEl.classList.add('hidden');
}

function setSpotifyImportMode(mode) {
  currentSpotifyImportMode = mode || 'link';
  if (spModesContainer) {
    spModesContainer.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === currentSpotifyImportMode);
    });
  }
  clearImportError(spotifyLinkError);
  if (spotifyModal) {
    spotifyModal.querySelectorAll('.sp-pane').forEach(pane => {
      pane.classList.toggle('hidden', pane.dataset.mode !== currentSpotifyImportMode);
    });
  }
  if (spotifyStatus) {
    spotifyStatus.classList.add('hidden');
    spotifyStatus.textContent = '';
    spotifyStatus.style.color = '';
  }
  if (currentSpotifyImportMode === 'login') {
    checkSpotifyAuthStatus();
  } else {
    if (btnConfirmSpotifyImport && btnConfirmSpotifyImport.dataset.action !== 'done') {
      btnConfirmSpotifyImport.disabled = false;
    }
  }
}

function openSpotifyImportModal() {
  if (!spotifyModal) return;
  if (spLoginPollTimer) { clearInterval(spLoginPollTimer); spLoginPollTimer = null; }
  setSpotifyImportMode('link');
  parsedSpotifyExport = { likes: [], playlists: [] };
  if (spFileInput) spFileInput.value = '';
  if (spFileInfo) I18N.text(spFileInfo, 'No files selected');
  if (spChkLikes) { spChkLikes.checked = true; spChkLikes.disabled = false; }
  if (spChkPlaylists) { spChkPlaylists.checked = true; spChkPlaylists.disabled = false; }
  if (spChkLikes2) { spChkLikes2.checked = true; spChkLikes2.disabled = false; }
  if (spChkPlaylists2) { spChkPlaylists2.checked = true; spChkPlaylists2.disabled = false; }
  if (btnSpPickFiles) btnSpPickFiles.disabled = false;
  const savedId = localStorage.getItem('eclipse_spotify_client_id') || '';
  if (spClientIdInput) spClientIdInput.value = savedId;
  if (btnSpLogin) btnSpLogin.disabled = !/^[a-f0-9]{32}$/i.test(savedId.trim());
  if (spRedirectUri) spRedirectUri.textContent = `http://127.0.0.1:${state.serverPort || 38472}/api/spotify-callback`;
  if (spotifyImportUrl) {
    spotifyImportUrl.value = '';
    spotifyImportUrl.disabled = false;
  }
  clearImportError(spotifyLinkError);
  if (spotifyTargetTrigger) spotifyTargetTrigger.disabled = false;
  if (spotifyImportTarget) {
    spotifyImportTarget.disabled = false;
    spotifyImportTarget.innerHTML = '<option value="new" data-i18n>New playlist (Spotify name)</option>';
    (state.playlists || []).forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      spotifyImportTarget.appendChild(opt);
    });
    spotifyImportTarget.value = 'new';
  }
  if (spotifyTargetMenu) {
    spotifyTargetMenu.innerHTML = '<button class="m3-dropdown-option selected" data-value="new" type="button" data-i18n>New playlist (Spotify name)</button>';
    if (spotifyTargetLabel) I18N.text(spotifyTargetLabel, 'New playlist (Spotify name)');
    (state.playlists || []).forEach(p => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'm3-dropdown-option';
      opt.dataset.value = p.id;
      if (p.name) opt.textContent = p.name; else I18N.text(opt, 'untitled');
      spotifyTargetMenu.appendChild(opt);
    });
    spotifyTargetMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        if (spotifyImportTarget) spotifyImportTarget.value = val;
        if (spotifyTargetLabel) spotifyTargetLabel.textContent = opt.textContent;
        spotifyTargetMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        if (spotifyTargetDropdown) spotifyTargetDropdown.classList.remove('open');
      });
    });
  }
  if (spotifyProgressWrap) spotifyProgressWrap.classList.add('hidden');
  if (spotifyWavyContainer) spotifyWavyContainer.innerHTML = '';
  if (spotifyStatus) {
    spotifyStatus.classList.add('hidden');
    spotifyStatus.textContent = '';
    spotifyStatus.style.color = '';
  }
  if (btnConfirmSpotifyImport) {
    btnConfirmSpotifyImport.disabled = false;
    if (spotifyBtnIcon) spotifyBtnIcon.classList.remove('hidden');
    if (spotifyBtnText) I18N.text(spotifyBtnText, 'Import from Spotify');
    btnConfirmSpotifyImport.dataset.action = 'import';
  }
  if (btnCancelSpotifyImport) btnCancelSpotifyImport.disabled = false;
  eclipseOpenModal(spotifyModal);
  if (spotifyImportUrl) spotifyImportUrl.focus();
}

function closeSpotifyImportModal() {
  if (spLoginPollTimer) { clearInterval(spLoginPollTimer); spLoginPollTimer = null; }
  if (spotifyModal) eclipseCloseModal(spotifyModal);
}

// adds the songs that aren't favorites yet (one pass with a Set; comparing every pair froze big imports)
function mergeIntoFavorites(tracks) {
  const have = new Set(state.favorites.map(getTrackCanonicalId));
  let added = 0;
  for (const track of tracks || []) {
    const id = getTrackCanonicalId(track);
    if (have.has(id)) continue;
    have.add(id);
    state.favorites.push(stampAddedAt(track));
    added++;
  }
  return added;
}

function parseAppleDuration(val) {
  if (val == null) return undefined;
  const s = String(val).trim();
  if (!s) return undefined;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some(isNaN)) return undefined;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const n = Number(s);
  if (!isNaN(n)) return n > 1000 ? Math.round(n / 1000) : Math.round(n);
  return undefined;
}

function parseAppleCSV(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return { headers: [], rows: [] };
  const delim = lines[0].includes('\t') ? '\t' : (lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',');
  function splitRow(row) {
    const res = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const c = row[i];
      if (c === '"') {
        if (inQuotes && row[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (c === delim && !inQuotes) {
        res.push(cur.trim());
        cur = '';
      } else cur += c;
    }
    res.push(cur.trim());
    return res;
  }
  const headers = splitRow(lines[0]).map(h => h.toLowerCase().replace(/['"]/g, ''));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const row = {};
    for (let j = 0; j < headers.length; j++) row[headers[j]] = cols[j] || '';
    rows.push(row);
  }
  return { headers, rows };
}

function parseAppleExportCSV(text) {
  const { headers, rows } = parseAppleCSV(text);
  const titleCol = headers.find(h => /^(title|name|track\s*name|song(\s*name)?|track\s*description)$/i.test(h)) || headers.find(h => /(title|song|track)/i.test(h));
  const artistCol = headers.find(h => /^(artist(\s*name)?|artist\(s\)|creator|uploader)$/i.test(h)) || headers.find(h => /artist/i.test(h));
  const durCol = headers.find(h => /(duration|time|length)/i.test(h));
  const plCol = headers.find(h => /(playlist(\s*name)?|container(\s*description|\s*name)?)/i.test(h));

  const likes = [];
  const playlistsMap = new Map();

  for (const r of rows) {
    const title = titleCol ? r[titleCol] : '';
    const artist = artistCol ? r[artistCol] : '';
    if (!title || !artist) continue;
    const dur = durCol ? parseAppleDuration(r[durCol]) : undefined;
    const pl = plCol ? r[plCol].trim() : '';
    const track = { title: title.trim(), artist: artist.trim(), duration: dur };
    if (pl) {
      if (!playlistsMap.has(pl)) playlistsMap.set(pl, []);
      playlistsMap.get(pl).push(track);
    } else {
      likes.push(track);
    }
  }
  const playlists = [];
  for (const [name, tracks] of playlistsMap.entries()) playlists.push({ name, tracks });
  return { likes, playlists };
}

function parseAppleExportJSON(json) {
  const likes = [];
  const playlistsMap = new Map();

  function walk(node, currentPl = '') {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, currentPl);
      return;
    }
    // Apple's own export writes "Title", "Artist", "Track Duration": also look keys up in lower case, like the CSV path
    const lowered = {};
    for (const [k, v] of Object.entries(node)) { lowered[k] = v; const lk = k.toLowerCase(); if (!(lk in lowered)) lowered[lk] = v; }
    node = lowered;

    let pl = currentPl;
    if (node.playlistName || node.playlist || node['playlist name']) {
      pl = node.playlistName || node.playlist || node['playlist name'];
    }

    if (Array.isArray(node.tracks) && (node.name || node.title)) {
      const pName = node.name || node.title;
      for (const t of node.tracks) walk(t, pName);
      return;
    }
    if (Array.isArray(node.items) && (node.name || node.title)) {
      const pName = node.name || node.title;
      for (const t of node.items) walk(t, pName);
      return;
    }

    const title = String(node.title || node.name || node.trackName || node.song || node['track name'] || node['song name'] || '').trim();
    const artist = String(node.artistName || node.artist || node.artist_name || node['artist name'] || '').trim();
    const durRaw = node.durationInMillis || node.duration || node.duration_ms || node.time || node.trackDuration || node['track duration'];
    const duration = parseAppleDuration(durRaw);

    if (title && artist && (node.type === 'song' || node.type === 'songs' || duration || pl || node.contentDescriptor)) {
      const track = { title, artist, duration };
      if (pl) {
        if (!playlistsMap.has(pl)) playlistsMap.set(pl, []);
        playlistsMap.get(pl).push(track);
      } else {
        likes.push(track);
      }
      return;
    }

    for (const k of Object.keys(node)) {
      walk(node[k], pl);
    }
  }

  walk(json);
  const playlists = [];
  for (const [name, tracks] of playlistsMap.entries()) playlists.push({ name, tracks });
  return { likes, playlists };
}

function setAppleImportMode(mode) {
  currentAppleImportMode = mode || 'link';
  if (appleModesContainer) {
    appleModesContainer.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === currentAppleImportMode);
    });
  }
  clearImportError(appleLinkError);
  if (appleModal) {
    appleModal.querySelectorAll('.sp-pane').forEach(pane => {
      pane.classList.toggle('hidden', pane.dataset.mode !== currentAppleImportMode);
    });
  }
  if (appleStatus) {
    appleStatus.classList.add('hidden');
    appleStatus.textContent = '';
    appleStatus.style.color = '';
  }
  if (btnConfirmAppleImport && btnConfirmAppleImport.dataset.action !== 'done') {
    btnConfirmAppleImport.disabled = false;
  }
}

function openAppleImportModal() {
  if (!appleModal) return;
  setAppleImportMode('link');
  parsedAppleExport = { likes: [], playlists: [] };
  if (appleFileInput) appleFileInput.value = '';
  if (appleFileInfo) I18N.text(appleFileInfo, 'No files selected');
  if (appleChkContainer) appleChkContainer.classList.add('hidden');
  if (appleChkLikes) { appleChkLikes.checked = true; appleChkLikes.disabled = false; }
  if (appleChkPlaylists) { appleChkPlaylists.checked = true; appleChkPlaylists.disabled = false; }
  if (appleFileSummary) { appleFileSummary.classList.add('hidden'); appleFileSummary.textContent = ''; }
  if (btnApplePickFiles) btnApplePickFiles.disabled = false;
  if (appleImportUrl) {
    appleImportUrl.value = '';
    appleImportUrl.disabled = false;
  }
  clearImportError(appleLinkError);
  if (appleTargetTrigger) appleTargetTrigger.disabled = false;
  if (appleImportTarget) {
    appleImportTarget.disabled = false;
    appleImportTarget.innerHTML = '<option value="new" data-i18n>New playlist (Apple Music name)</option>';
    (state.playlists || []).forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      appleImportTarget.appendChild(opt);
    });
    appleImportTarget.value = 'new';
  }
  if (appleTargetMenu) {
    appleTargetMenu.innerHTML = '<button class="m3-dropdown-option selected" data-value="new" type="button" data-i18n>New playlist (Apple Music name)</button>';
    if (appleTargetLabel) I18N.text(appleTargetLabel, 'New playlist (Apple Music name)');
    (state.playlists || []).forEach(p => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'm3-dropdown-option';
      opt.dataset.value = p.id;
      if (p.name) opt.textContent = p.name; else I18N.text(opt, 'untitled');
      appleTargetMenu.appendChild(opt);
    });
    appleTargetMenu.querySelectorAll('.m3-dropdown-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = opt.dataset.value;
        if (appleImportTarget) appleImportTarget.value = val;
        if (appleTargetLabel) appleTargetLabel.textContent = opt.textContent;
        appleTargetMenu.querySelectorAll('.m3-dropdown-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        if (appleTargetDropdown) appleTargetDropdown.classList.remove('open');
      });
    });
  }
  if (appleProgressWrap) appleProgressWrap.classList.add('hidden');
  if (appleWavyContainer) appleWavyContainer.innerHTML = '';
  if (appleStatus) {
    appleStatus.classList.add('hidden');
    appleStatus.textContent = '';
    appleStatus.style.color = '';
  }
  if (btnConfirmAppleImport) {
    btnConfirmAppleImport.disabled = false;
    if (appleBtnIcon) appleBtnIcon.classList.remove('hidden');
    if (appleBtnText) I18N.text(appleBtnText, 'Import from Apple Music');
    btnConfirmAppleImport.dataset.action = 'import';
  }
  if (btnCancelAppleImport) btnCancelAppleImport.disabled = false;
  eclipseOpenModal(appleModal);
  if (appleImportUrl) appleImportUrl.focus();
}

function closeAppleImportModal() {
  if (appleModal) eclipseCloseModal(appleModal);
}

async function ytAccounts() {
  const r = await fetch(`${ytApiBase()}/api/ytm/accounts`);
  const d = await r.json().catch(() => ({}));
  return { accounts: Array.isArray(d.accounts) ? d.accounts : [], active: d.activeAccount || null };
}

async function ytSwitchAccount(id) {
  const r = await fetch(`${ytApiBase()}/api/ytm/switch-account`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const d = await r.json().catch(() => ({}));
  return !!(d && d.success);
}

function bindProfileToAccount(acc) {
  const P = profilesApi();
  const me = currentProfile();
  if (!P || !me || !acc || !acc.id) return;
  const patch = { ytAccountId: acc.id };
  const name = ytDisplayName(acc);
  if (name) patch.name = name;
  try { P.update(me.id, patch); window.dispatchEvent(new Event('eclipse:profiles')); } catch (_) {}
}

function setLinkStatus(text, isError) {
  if (!linkImportStatus) return;
  I18N.text(linkImportStatus, text || '');
  linkImportStatus.style.color = isError ? 'var(--md-sys-color-error, #ba1a1a)' : 'var(--md-sys-color-primary, #6750A4)';
  linkImportStatus.classList.toggle('hidden', !text);
}

function setLinkImportBusy(busy, label) {
  if (linkImportUrl) linkImportUrl.disabled = busy;
  if (btnConfirmLinkImport) {
    btnConfirmLinkImport.disabled = busy || (currentLinkImportMode === 'login' && !googleConnected);
    I18N.text(btnConfirmLinkImport, label || (busy ? 'Loading…' : 'Import'));
  }
  if (btnCancelLinkImport) btnCancelLinkImport.disabled = busy;
  ['link-target-trigger', 'google-target-trigger', 'btn-google-login', 'btn-google-logout'].forEach((id) => { const b = document.getElementById(id); if (b) b.disabled = busy; });
}

// "Import into": a new playlist, or one of yours (the hidden <select> holds the choice)
function fillImportTarget(prefix, newLabel) {
  const sel = document.getElementById(`${prefix}-import-target`);
  const menu = document.getElementById(`${prefix}-target-menu`);
  const label = document.getElementById(`${prefix}-target-label`);
  const drop = document.getElementById(`${prefix}-target-dropdown`);
  const trigger = document.getElementById(`${prefix}-target-trigger`);
  if (!sel || !menu) return;
  sel.innerHTML = '';
  menu.innerHTML = '';
  const add = (value, text, selected) => {
    const opt = document.createElement('option');
    opt.value = value;
    // the first one is Eclipse's, the others are names of playlists
    const put = (n) => { if (value === 'new') I18N.text(n, text); else n.textContent = text; };
    put(opt);
    sel.appendChild(opt);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'm3-dropdown-option' + (selected ? ' selected' : '');
    b.dataset.value = value;
    put(b);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      sel.value = value;
      if (label) put(label);
      menu.querySelectorAll('.m3-dropdown-option').forEach((o) => o.classList.toggle('selected', o === b));
      if (drop) drop.classList.remove('open');
    });
    menu.appendChild(b);
  };
  add('new', newLabel, true);
  (state.playlists || []).forEach((p) => add(p.id, p.name || 'untitled', false));
  sel.value = 'new';
  if (label) I18N.text(label, newLabel);
  if (trigger && drop && !trigger._targetBound) {
    trigger._targetBound = true;
    trigger.addEventListener('click', (e) => { e.stopPropagation(); drop.classList.toggle('open'); });
    document.addEventListener('click', () => drop.classList.remove('open'));
  }
}

// songs into the playlist picked under "Import into" (or a new one, opened unless several come in a row);
// returns how many went in
function addImportedTracks(targetId, name, tracks, cover, open = true) {
  const target = targetId && targetId !== 'new' ? state.playlists.find((p) => p.id === targetId) : null;
  if (!target) {
    const pl = createPlaylist(name || 'Imported playlist', tracks, cover || '', { open });
    return pl ? pl.tracks.length : 0;
  }
  if (!target.cover && cover) target.cover = cover;
  const fresh = tracks.filter((t) => !target.tracks.some((x) => isSameTrack(x, t)));
  target.tracks.push(...fresh.map(stampAddedAt));
  localStorage.setItem('devsize_playlists', JSON.stringify(state.playlists));
  renderPlaylistsList();
  if (state.currentView === 'playlist-detail' && state.currentPlaylistId === target.id) openPlaylistDetail(target.id);
  return fresh.length;
}

function updateGoogleAuthUI() {
  if (googleLoginStatus) {
    I18N.text(googleLoginStatus, googleConnected ? Tm('Connected') : Tm('Not connected'));
    googleLoginStatus.style.color = googleConnected ? 'var(--md-sys-color-primary, #6750A4)' : 'var(--md-sys-color-outline)';
  }
  if (btnGoogleLogin) I18N.text(btnGoogleLogin, googleConnected ? Tm('Switch account') : Tm('Log in with Google'));
  if (btnGoogleLogout) btnGoogleLogout.classList.toggle('hidden', !googleConnected);
  if (currentLinkImportMode === 'login' && btnConfirmLinkImport && btnConfirmLinkImport.dataset.action !== 'done') btnConfirmLinkImport.disabled = !googleConnected;
}

async function checkGoogleAuthStatus() {
  const api = googleApi();
  try { googleConnected = !!(api && (await api.googleAuthStatus(googleProfile())).loggedIn); } catch (e) { googleConnected = false; }
  updateGoogleAuthUI();
}

function setLinkImportMode(mode) {
  currentLinkImportMode = mode === 'login' && googleApi() ? 'login' : 'link';
  if (linkModesContainer) linkModesContainer.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === currentLinkImportMode));
  if (linkImportModal) linkImportModal.querySelectorAll('.link-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.mode !== currentLinkImportMode));
  clearImportError(linkImportError);
  setLinkStatus('');
  if (btnConfirmLinkImport && btnConfirmLinkImport.dataset.action !== 'done') {
    I18N.text(btnConfirmLinkImport, 'Import');
    btnConfirmLinkImport.disabled = currentLinkImportMode === 'login' && !googleConnected;
  }
  if (currentLinkImportMode === 'login') checkGoogleAuthStatus();
}

function isFacebookLink(url) {
  return /^https?:\/\/(?:[\w-]+\.)*(?:facebook\.com|fb\.watch)\//i.test(String(url || ''));
}

function openLinkImportModal(platform = '') {
  if (!linkImportModal) return;
  currentLinkImportPlatform = platform || '';
  clearImportError(linkImportError);
  const titles = { youtube: 'Import from YouTube', ytmusic: 'Import from YouTube Music', soundcloud: 'Import from SoundCloud', yandex: 'Import from Yandex Music', tiktok: 'Import from TikTok', facebook: 'Import from Facebook' };
  if (linkImportTitle) I18N.text(linkImportTitle, titles[platform] || 'Import from link');
  // logging in to Google works for YouTube and YouTube Music, and only in the desktop app
  if (linkModesContainer) linkModesContainer.classList.toggle('hidden', !(googleApi() && (platform === 'youtube' || platform === 'ytmusic')));
  if (linkImportUrl) {
    linkImportUrl.value = '';
    linkImportUrl.disabled = false;
    if (platform === 'youtube') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a YouTube playlist or video link');
    } else if (platform === 'ytmusic') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a YouTube Music link');
    } else if (platform === 'soundcloud') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a SoundCloud playlist or track link');
    } else if (platform === 'tiktok') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a TikTok video link');
    } else if (platform === 'facebook') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a Facebook video or reel link');
    } else if (platform === 'yandex') {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a Yandex Music playlist, album or song link');
    } else {
      I18N.attr(linkImportUrl, 'placeholder', 'Paste a YouTube, YouTube Music, SoundCloud or Yandex Music link');
    }
  }
  fillImportTarget('link', 'New playlist');
  fillImportTarget('google', 'Separate playlists');
  if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
  if (linkImportWavyContainer) linkImportWavyContainer.innerHTML = '';
  if (btnConfirmLinkImport) btnConfirmLinkImport.dataset.action = 'import';
  setLinkImportMode('link');
  setLinkImportBusy(false);
  eclipseOpenModal(linkImportModal);
  if (linkImportUrl) linkImportUrl.focus();
}

function closeLinkImportModal() {
  if (linkImportModal) eclipseCloseModal(linkImportModal);
}

function linkImportDone(message) {
  if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
  setLinkImportBusy(false, 'Done');
  if (btnConfirmLinkImport) { btnConfirmLinkImport.disabled = false; btnConfirmLinkImport.dataset.action = 'done'; }
  setLinkStatus(message);
  eclipseShowToast(message, 'success');
}

function linkImportProgress() {
  if (linkImportProgressWrap) linkImportProgressWrap.classList.remove('hidden');
  if (linkImportProgressLabel) linkImportProgressLabel.textContent = '0 / 0';
  const wavy = linkImportWavyContainer ? createWavyProgress(linkImportWavyContainer) : { set() {} };
  wavy.set(0);
  return (done, total) => {
    wavy.set(total ? Math.round((done / total) * 100) : 0);
    if (linkImportProgressLabel) linkImportProgressLabel.textContent = `${done} / ${total}`;
  };
}

async function handleGoogleLoginImport() {
  const api = googleApi();
  if (!api) return;
  const doLikes = !!(googleChkLikes && googleChkLikes.checked);
  const doPlaylists = !!(googleChkPlaylists && googleChkPlaylists.checked);
  if (!doLikes && !doPlaylists) { setLinkStatus('Pick liked songs, playlists or both', true); return; }
  clearImportError(linkImportError);
  setLinkImportBusy(true);
  setLinkStatus('Reading your library…');
  const hasBusy = typeof beginBusy === 'function';
  if (hasBusy) beginBusy('import');
  try {
    const res = await api.googleImportLibrary({ profile: googleProfile(), platform: currentLinkImportPlatform === 'ytmusic' ? 'ytmusic' : 'youtube', doLikes, doPlaylists });
    if (!res || !res.success) {
      const loggedOut = !!(res && res.code === 'not_logged_in');
      if (loggedOut) googleConnected = false;
      setLinkImportBusy(false);
      updateGoogleAuthUI();
      setLinkStatus(loggedOut ? 'Google logged Eclipse out. Log in again.' : ((res && res.error) ? Tm("Couldn't read your library: {0}", res.error) : Tm("Couldn't read your library. Check your connection and try again.")), true);
      return;
    }
    const likes = Array.isArray(res.likes) ? res.likes : [];
    const playlists = Array.isArray(res.playlists) ? res.playlists : [];
    const total = likes.length + playlists.reduce((n, p) => n + (Array.isArray(p.tracks) ? p.tracks.length : 0), 0);
    if (!total) { setLinkStatus('No songs found to import', true); setLinkImportBusy(false); return; }
    const progress = linkImportProgress();
    let done = 0;
    // liked songs become favorites of the open profile
    let newFavorites = 0;
    for (const t of likes) {
      if (!state.favorites.some((f) => isSameSong(f, t))) { state.favorites.push(stampAddedAt(t)); newFavorites++; }
      progress(++done, total);
    }
    if (newFavorites) {
      localStorage.setItem('devsize_favorites', JSON.stringify(state.favorites));
      updateFavoritesBadge();
      updateFavoriteIcon();
      if (state.currentView === 'favorites') eclipseRenderFavoritesView();
      window.dispatchEvent(new Event('eclipse:library'));
    }
    const target = document.getElementById('google-import-target');
    const targetId = target ? target.value : 'new';
    let added = 0;
    for (const pl of playlists) {
      const tracks = Array.isArray(pl.tracks) ? pl.tracks : [];
      if (tracks.length) added += addImportedTracks(targetId, pl.name, tracks, pl.cover || '', false);
      done += tracks.length;
      progress(done, total);
    }
    const parts = [];
    if (doLikes) parts.push(newFavorites === 1 ? Tm('{0} new favorite', newFavorites) : Tm('{0} new favorites', newFavorites));
    if (doPlaylists) parts.push(playlists.length === 1 ? Tm('{0} playlist ({1} tracks)', playlists.length, added) : Tm('{0} playlists ({1} tracks)', playlists.length, added));
    linkImportDone(Tm('Imported: {0}', parts.join(', ')));
  } catch (err) {
    if (linkImportProgressWrap) linkImportProgressWrap.classList.add('hidden');
    setLinkImportBusy(false);
    setLinkStatus("Couldn't read your library. Check your connection and try again.", true);
  } finally {
    if (hasBusy && typeof endBusy === 'function') endBusy('import');
  }
}

function isSpotifyHome() {
  try { return (localStorage.getItem('eclipse_home_layout') || 'spotify') === 'spotify'; } catch (e) { return false; }
}

function renderSpotifyHome() {
  if (!spHomeReady || !isSpotifyHome()) return;
  renderQuickAccess();
  renderMadeForYou();
  renderTrending();
  renderFollowedArtists();
}
