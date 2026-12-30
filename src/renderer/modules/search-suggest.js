// modules/search-suggest.js
// The page under the search box: what was searched before (words and songs opened from the results) and the songs that
// are hot now. It opens when the box is tapped; while typing it offers finished words and songs (/api/search-suggest).
// Loaded as a classic script before app.js; shares the page's global scope with it.

const SEARCH_RECENT_KEY = 'eclipse_search_recent'; // per profile, like every other setting (profiles-core.js)
const SEARCH_RECENT_MAX = 50;
const SEARCH_RECENT_SHOWN = 5;
const SEARCH_RECENT_TYPING = 5;
const SEARCH_TYPED_MIN = 3; // words left unfinished in the box are kept only from this length
const SEARCH_HOT_SHOWN = 10;
const SEARCH_HOT_TTL = 3600e3;
const searchHot = { region: null, at: 0, tracks: [], loading: null, failed: false };
let searchTypedText = ''; // what the fingers put into the box, not what a chip or a suggestion did
let searchRecentAll = false; // "Show all" was tapped
const SEARCH_TYPE_WAIT_MS = 120; // after the last key
const SEARCH_ANSWERS_MAX = 60;
const searchTyping = { answers: new Map(), asked: '', timer: 0, last: null };

// ---- what is kept (pure) ----
// "Đom Đóm" is found by "dom dom" too
function searchFold(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
}

function searchEntryKey(e) {
  return e.q ? `q:${e.q.toLowerCase()}` : `t:${e.track.platform || ''}:${e.track.searchQuery || e.track.id || e.track.url || `${e.track.artist} ${e.track.title}`}`;
}

// a word or a song, without what expires or is only good for one play
function searchEntry(what) {
  if (typeof what === 'string') {
    const q = what.replace(/\s+/g, ' ').trim().slice(0, 120);
    return q ? { q } : null;
  }
  if (!what || !what.title || !(what.id || what.url)) return null;
  const track = {};
  for (const k of ['id', 'title', 'artist', 'thumbnail', 'url', 'platform', 'source', 'duration', 'searchQuery', 'isExplicit', 'album']) {
    if (what[k] !== undefined && what[k] !== null && typeof what[k] !== 'object') track[k] = what[k];
  }
  return { track };
}

function validSearchEntry(e) {
  return !!e && ((typeof e.q === 'string' && !!e.q) || (!!e.track && !!e.track.title));
}

function addSearchEntry(list, entry) {
  const key = searchEntryKey(entry);
  let rest = list.filter((e) => searchEntryKey(e) !== key);
  // "son tun" kept a moment ago gives way to "son tung"
  if (entry.q && rest[0] && rest[0].q && searchFold(entry.q).startsWith(searchFold(rest[0].q)) && !/\s/.test(searchFold(entry.q).slice(searchFold(rest[0].q).length))) rest = rest.slice(1);
  return [entry, ...rest].slice(0, SEARCH_RECENT_MAX);
}

function searchTrackMatches(track, folded) {
  return searchFold(`${track.title} ${track.artist || ''}`).includes(folded) || searchFold(`${track.artist || ''} ${track.title}`).includes(folded);
}

function searchEntryMatches(e, folded) {
  return e.q ? searchFold(e.q).includes(folded) : searchTrackMatches(e.track, folded);
}

// the chart of the listener's country: phones in Vietnam are often set to English, which gave the US chart
function searchHotRegion(uiLang, timeZone) {
  return /^vi\b/i.test(uiLang || '') || /^Asia\/(Saigon|Ho_Chi_Minh)$/.test(timeZone || '') ? 'vn' : '';
}

// ---- storage ----
function recentSearches() {
  const list = safeJson(SEARCH_RECENT_KEY, []);
  return Array.isArray(list) ? list.filter(validSearchEntry) : [];
}

function saveRecentSearches(list) {
  try {
    if (list.length) localStorage.setItem(SEARCH_RECENT_KEY, JSON.stringify(list));
    else localStorage.removeItem(SEARCH_RECENT_KEY);
  } catch (e) {}
}

function rememberSearch(what) {
  const entry = searchEntry(what);
  if (entry) saveRecentSearches(addSearchEntry(recentSearches(), entry));
}

// the words typed before a song, an artist or an album was opened: they were a search too
function rememberTyped() {
  const typed = el.searchInput ? el.searchInput.value.trim() : '';
  if (typed.length >= SEARCH_TYPED_MIN && typed === searchTypedText) rememberSearch(typed);
}

// ---- suggestions while typing ----
// How many letters at the start of a suggestion are the ones typed ("son t" in "Sơn Tùng" = 5); 0 = none
function typedPrefixLength(text, typed) {
  const folded = [...text].map((c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase());
  const want = searchFold(typed);
  if (!want || folded.some((c) => c.length !== 1)) return 0;
  return folded.join('').startsWith(want) ? want.length : 0;
}

// The answer for these words, or meanwhile what still fits of the last one, so the rows do not blink at every key.
// A missing answer is asked for once the typing pauses; it draws the page again when it comes.
function typedSuggestions(typed) {
  const key = typed.toLowerCase();
  const known = searchTyping.answers.get(key);
  if (known) { searchTyping.last = known; searchTyping.asked = key; clearTimeout(searchTyping.timer); return known; }
  if (searchTyping.asked !== key) {
    searchTyping.asked = key;
    clearTimeout(searchTyping.timer);
    searchTyping.timer = setTimeout(() => askSuggestions(typed, key), SEARCH_TYPE_WAIT_MS);
  }
  const folded = searchFold(typed);
  const last = searchTyping.last || { words: [], songs: [] };
  return { words: last.words.filter((w) => searchFold(w).includes(folded)), songs: last.songs.filter((t) => searchTrackMatches(t, folded)) };
}

async function askSuggestions(typed, key) {
  let data = null;
  try {
    data = await (await fetch(`http://127.0.0.1:${state.serverPort}/api/search-suggest?q=${encodeURIComponent(typed)}`)).json();
  } catch (e) {}
  if (!data || !data.success) {
    if (searchTyping.asked === key) searchTyping.asked = ''; // the next key, or opening the page again, asks once more
    return;
  }
  searchTyping.answers.set(key, { words: data.words || [], songs: data.songs || [] });
  if (searchTyping.answers.size > SEARCH_ANSWERS_MAX) searchTyping.answers.delete(searchTyping.answers.keys().next().value);
  // a slow answer for letters that were typed over is kept, but not shown
  if (searchTyping.asked === key) renderSearchSuggest();
}

// ---- hot songs ----
async function loadSearchHot() {
  let zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
  const region = searchHotRegion(localStorage.getItem('eclipse_ui_lang'), zone);
  if (searchHot.loading) return searchHot.loading;
  if (searchHot.region === region && searchHot.tracks.length && Date.now() - searchHot.at < SEARCH_HOT_TTL) return undefined;
  const ask = async (path) => {
    const data = await (await fetch(`http://127.0.0.1:${state.serverPort}${path}`)).json();
    return data && data.success && Array.isArray(data.tracks) ? data.tracks.filter((t) => t && t.title) : [];
  };
  searchHot.failed = false;
  searchHot.loading = (async () => {
    let tracks = await ask(`/api/trending${region ? `?region=${region}` : ''}`).catch(() => []);
    if (!tracks.length) tracks = await ask('/api/home-list?name=trending').catch(() => []);
    if (tracks.length) Object.assign(searchHot, { region, at: Date.now(), tracks });
    else searchHot.failed = true;
    searchHot.loading = null;
    renderSearchSuggest();
  })();
  return searchHot.loading;
}

// ---- the page ----
const SEARCH_ICONS = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.5-4.5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  fill: '<path d="M17 17 7 7M7 15V7h8"/>'
};
const searchIcon = (name) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SEARCH_ICONS[name]}</svg>`;

function searchSuggestOpen() {
  const box = document.getElementById('search-suggest');
  return !!box && !box.hidden;
}

function openSearchSuggest() {
  let box = document.getElementById('search-suggest');
  if (!box) {
    box = document.createElement('div');
    box.id = 'search-suggest';
    box.hidden = true;
    document.body.appendChild(box);
  }
  if (box.hidden) {
    box.hidden = false;
    searchRecentAll = false;
    box.scrollTop = 0;
    if (el.searchClearBtn) el.searchClearBtn.classList.remove('hidden'); // the way out on phones without a back button
  }
  renderSearchSuggest();
  loadSearchHot();
}

// true when there was something to close
function closeSearchSuggest() {
  if (!searchSuggestOpen()) return false;
  document.getElementById('search-suggest').hidden = true;
  clearTimeout(searchTyping.timer);
  searchTyping.asked = '';
  if (el.searchInput) {
    el.searchInput.blur();
    if (!el.searchInput.value && el.searchClearBtn) el.searchClearBtn.classList.add('hidden');
  }
  return true;
}

function searchSuggestRow({ icon, track, title, sub, typed, onPick, onRemove, onFill }) {
  const row = document.createElement('div');
  row.className = 'ss-row';
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'ss-pick';
  const cover = track ? listThumb(getTrackThumbUrl(track)) : '';
  pick.innerHTML = `<span class="ss-art">${cover ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy">` : searchIcon(icon || 'search')}</span>
    <span class="ss-text"><span class="ss-title">${escapeHtml(title)}</span>${sub ? `<span class="ss-sub">${escapeHtml(sub)}</span>` : ''}</span>`;
  const known = typed ? typedPrefixLength(title, typed) : 0;
  if (known) {
    const letters = [...title];
    pick.querySelector('.ss-title').innerHTML = `<span class="ss-typed">${escapeHtml(letters.slice(0, known).join(''))}</span>${escapeHtml(letters.slice(known).join(''))}`;
  }
  const img = pick.querySelector('img');
  if (img) img.onerror = () => { img.parentNode.innerHTML = searchIcon(icon || 'search'); };
  pick.addEventListener('click', onPick);
  row.appendChild(pick);
  if (onRemove) {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'ss-remove';
    I18N.attr(x, 'aria-label', 'Remove');
    x.innerHTML = searchIcon('close');
    x.addEventListener('click', onRemove);
    row.appendChild(x);
  }
  if (onFill) {
    const f = document.createElement('button');
    f.type = 'button';
    f.className = 'ss-remove ss-fill';
    I18N.attr(f, 'aria-label', 'Put in the search box');
    f.innerHTML = searchIcon('fill');
    f.addEventListener('pointerdown', (e) => e.preventDefault());
    f.addEventListener('mousedown', (e) => e.preventDefault()); // the keyboard stays up
    f.addEventListener('click', onFill);
    row.appendChild(f);
  }
  return row;
}

function searchSuggestHead(title, isNew, action) {
  const head = document.createElement('div');
  head.className = 'ss-head';
  head.innerHTML = `<h3><span data-i18n>${escapeHtml(title)}</span>${isNew ? ' <span class="eclipse-new-badge" data-new="search-page" data-i18n>New</span>' : ''}</h3>`;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ss-link';
    I18N.text(b, action.label);
    b.addEventListener('click', action.run);
    head.appendChild(b);
  }
  return head;
}

function runSuggestedSearch(q) {
  if (el.searchInput) el.searchInput.value = q;
  if (el.searchClearBtn) el.searchClearBtn.classList.remove('hidden');
  rememberSearch(q);
  performSearch(q);
}

// the words go into the box to be added to, nothing is searched yet
function fillSearchBox(q) {
  if (!el.searchInput) return;
  el.searchInput.value = `${q} `;
  el.searchInput.focus();
  document.getElementById('search-suggest').scrollTop = 0;
  renderSearchSuggest();
}

function playSuggested(track, list) {
  rememberTyped();
  rememberSearch(track);
  closeSearchSuggest();
  state.myWaveActive = false;
  if (list) playTrack(track, [...list], list.indexOf(track));
  else playTrack(track, [track], 0);
}

function renderSearchSuggest() {
  if (!searchSuggestOpen()) return;
  const box = document.getElementById('search-suggest');
  const typed = el.searchInput ? el.searchInput.value.trim() : '';
  const folded = searchFold(typed);
  const page = document.createDocumentFragment();

  const saved = recentSearches().filter((e) => !e.track || !isBlocked(e.track));
  const recent = folded ? saved.filter((e) => searchEntryMatches(e, folded)) : saved;
  if (recent.length) {
    if (folded) page.appendChild(searchSuggestHead('Searched before'));
    else page.appendChild(searchSuggestHead('Recent searches', false, { label: 'Clear all', run: () => { saveRecentSearches([]); renderSearchSuggest(); } }));
    for (const e of searchRecentAll && !folded ? recent : recent.slice(0, folded ? SEARCH_RECENT_TYPING : SEARCH_RECENT_SHOWN)) {
      const remove = () => {
        const key = searchEntryKey(e);
        saveRecentSearches(recentSearches().filter((o) => searchEntryKey(o) !== key));
        renderSearchSuggest();
      };
      page.appendChild(e.q
        ? searchSuggestRow({ icon: 'clock', title: e.q, onPick: () => runSuggestedSearch(e.q), onRemove: remove })
        : searchSuggestRow({ icon: 'clock', track: e.track, title: e.track.title, sub: e.track.artist, onPick: () => playSuggested(e.track), onRemove: remove }));
    }
    if (!folded && !searchRecentAll && recent.length > SEARCH_RECENT_SHOWN) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'ss-link ss-more';
      I18N.text(more, 'Show all');
      more.addEventListener('click', () => { searchRecentAll = true; renderSearchSuggest(); });
      page.appendChild(more);
    }
  }

  if (typed) page.appendChild(searchSuggestRow({ title: Tf('Search for "{0}"', typed), onPick: () => runSuggestedSearch(typed) }));

  if (folded) {
    const offer = typedSuggestions(typed);
    const above = new Set([folded, ...recent.slice(0, SEARCH_RECENT_TYPING).map((e) => searchFold(e.q || ''))]);
    // the typed words themselves stay when they come back with their accents ("son tung" -> "sơn tùng")
    const words = offer.words.filter((w) => !above.has(searchFold(w)) || (searchFold(w) === folded && w.toLowerCase() !== typed.toLowerCase()));
    if (words.length) page.appendChild(searchSuggestHead('Suggestions', true));
    for (const w of words) page.appendChild(searchSuggestRow({ title: w, typed, onPick: () => runSuggestedSearch(w), onFill: () => fillSearchBox(w) }));
    const songs = offer.songs.filter((t) => !isBlocked(t));
    if (songs.length) page.appendChild(searchSuggestHead('Songs'));
    for (const t of songs) page.appendChild(searchSuggestRow({ track: t, title: t.title, sub: t.artist, onPick: () => playSuggested(t) }));
  }

  const hot = searchHot.tracks.filter((t) => !isBlocked(t));
  const hotShown = (folded ? hot.filter((t) => searchTrackMatches(t, folded)) : hot).slice(0, SEARCH_HOT_SHOWN);
  if (hotShown.length) {
    page.appendChild(searchSuggestHead('Hot right now', !folded));
    for (const t of hotShown) page.appendChild(searchSuggestRow({ track: t, title: t.title, sub: t.artist, onPick: () => playSuggested(t, hot) }));
  } else if (!folded && !hot.length) {
    page.appendChild(searchSuggestHead('Hot right now', true));
    const note = document.createElement('div');
    note.className = 'ss-note';
    if (searchHot.failed) {
      I18N.text(note, 'Could not load this list. Check your connection and try again.');
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'ss-link';
      I18N.text(again, 'Try again');
      again.addEventListener('click', () => { loadSearchHot(); renderSearchSuggest(); });
      note.appendChild(again);
    } else {
      note.innerHTML = '<svg class="g-spinner" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>';
    }
    page.appendChild(note);
  }
  box.replaceChildren(page);
}

// called by app.js at start-up, after the box's own listeners
function wireSearchSuggest() {
  if (!el.searchInput) return;
  el.searchInput.addEventListener('focus', openSearchSuggest);
  el.searchInput.addEventListener('click', openSearchSuggest); // still focused after a song was picked
  el.searchInput.addEventListener('input', () => {
    searchTypedText = el.searchInput.value.trim();
    if (document.activeElement !== el.searchInput) return;
    openSearchSuggest();
    document.getElementById('search-suggest').scrollTop = 0;
    if (el.searchClearBtn) el.searchClearBtn.classList.remove('hidden');
  });
  const results = document.getElementById('search-results-container');
  if (results) results.addEventListener('click', (e) => { if (e.target.closest('.track-row, [role="button"], button, a, .album-card, .artist-card')) rememberTyped(); }, true);
  // anything outside it (tabs, the player, the avatar) closes it; the source buttons beside the box do not
  document.addEventListener('click', (e) => {
    if (searchSuggestOpen() && e.target.isConnected && !e.target.closest('#search-suggest, .top-nav')) closeSearchSuggest();
  }, true);
}
