// modules/app-state.js
// Shared state of the app shell (app.js): bindings that app.js and modules/*.js both use. app.js assigns them at startup.
// Loaded as a classic script before app.js; shares the page's global scope with it.

// app.js's prefetchNextQueueTrack (a function of its closure), for the progress loop in modules/visualizer.js
let prefetchNextQueueTrackFn = null;

const THUMB_FALLBACK = "if(window.eclipseArtNext){window.eclipseArtNext(this)}else if(this.dataset.full&&this.src!==this.dataset.full){this.src=this.dataset.full}else{this.style.visibility='hidden'}";
const LiquidMotion = {
  setAnchor(element, triggerEl, axis = 'x') {
    if (!element) return;
    if (triggerEl) {
      const rect = triggerEl.getBoundingClientRect();
      const parentRect = element.parentElement ? element.parentElement.getBoundingClientRect() : { top: 0, left: 0 };
      if (axis === 'x') {
        const anchorY = (rect.top + rect.height / 2) - parentRect.top;
        element.style.setProperty('--liquid-anchor-y', `${anchorY}px`);
        element.style.setProperty('--liquid-anchor-x', '0px');
        element.style.transformOrigin = `0px ${anchorY}px`;
      } else {
        const anchorX = (rect.left + rect.width / 2) - parentRect.left;
        element.style.setProperty('--liquid-anchor-x', `${anchorX}px`);
        element.style.setProperty('--liquid-anchor-y', '0px');
        element.style.transformOrigin = `${anchorX}px 0px`;
      }
    } else {
      if (axis === 'x') {
        element.style.setProperty('--liquid-anchor-y', '50%');
        element.style.setProperty('--liquid-anchor-x', '0px');
        element.style.transformOrigin = '0px 50%';
      } else {
        element.style.setProperty('--liquid-anchor-x', '50%');
        element.style.setProperty('--liquid-anchor-y', '0px');
        element.style.transformOrigin = '50% 0px';
      }
    }
  },
  open(element, triggerEl, axis = 'x', onDone) {
    if (!element) return;
    this.setAnchor(element, triggerEl, axis);
    element.classList.remove('liquid-closing');
    element.classList.add('liquid-surface', `liquid-${axis}`, 'liquid-open');
    if (onDone) setTimeout(onDone, 480);
  },
  close(element, onDone) {
    if (!element) return;
    element.classList.add('liquid-closing');
    element.classList.remove('liquid-open');
    setTimeout(() => {
      element.classList.remove('liquid-closing', 'liquid-open');
      if (onDone) onDone();
    }, 300);
  }
};
let I18N;
let T;
let Tf;
let Tm;
const MAX_ACTIVE_TOASTS = 3;
const defaultPresets = [
  { id: 'p_default', name: 'default', settings: { speed: 1.0, speedPitch: 1.0, pitch: 0, reverb: 0, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { id: 'p_speedup', name: 'speed up (orig pitch)', settings: { speed: 1.35, speedPitch: 1.0, pitch: 0, reverb: 0, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { id: 'p_speedup_pitch', name: 'speed up (tape pitch)', settings: { speed: 1.0, speedPitch: 1.30, pitch: 0, reverb: 0, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { id: 'p_slowed', name: 'slowed + reverb', settings: { speed: 1.0, speedPitch: 0.82, pitch: 0, reverb: 65, distortion: 0, volume: 1.0, echo: 15, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { id: 'p_nightcore', name: 'nightcore', settings: { speed: 1.0, speedPitch: 1.25, pitch: 0, reverb: 20, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { id: 'p_distortion', name: 'distortion hard', settings: { speed: 1.0, speedPitch: 1.0, pitch: 0, reverb: 0, distortion: 75, volume: 1.25, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }
];
const DEFAULT_AUDIO_SETTINGS = { speed: 1.0, speedPitch: 1.0, pitch: 0, reverb: 0, distortion: 0, volume: 1.0, echo: 0, eq: { low: 0, mid: 0, high: 0 }, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
const DEFAULT_HQ_SETTINGS = { engine: 'hqmusic-3', preset: 'studio', vocal: 0, air: 0, bass: 0 };
let soundPersistenceEnabled;
const SF_FONT_STACK = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", sans-serif`;
let state;
let discordPresenceClearTimer = null;
// off unless turned on in Settings (it tells everyone on Discord what you're listening to)
const discordPresenceOn = () => localStorage.getItem('eclipse_discord_presence') === 'true';
const MEDIA_GROUP = { toggle: 'pp', play: 'pp', pause: 'pp', next: 'next', prev: 'prev', stop: 'stop' };
let lastMedia = { g: '', t: 0 };
let mediaActions;
const PALETTE_STYLES = {
  classic: {
    label: 'Classic',
    secHueShift: 0,
    tertHueShift: 0,
    priSatScale: 1.0,
    surfSatScale: 1.0,
    contSatScale: 1.0
  },
  'tonal-spot': {
    label: 'Tonal spot',
    secHueShift: 0,
    tertHueShift: 60,
    priSatScale: 1.0,
    surfSatScale: 0.8,
    contSatScale: 0.9
  },
  expressive: {
    label: 'Expressive',
    secHueShift: 60,
    tertHueShift: 120,
    priSatScale: 1.25,
    surfSatScale: 1.5,
    contSatScale: 1.3
  },
  vibrant: {
    label: 'Vibrant',
    secHueShift: 0,
    tertHueShift: 60,
    priSatScale: 1.4,
    surfSatScale: 1.2,
    contSatScale: 1.4
  },
  neutral: {
    label: 'Neutral',
    secHueShift: 0,
    tertHueShift: 0,
    priSatScale: 0.35,
    surfSatScale: 0.2,
    contSatScale: 0.25
  }
};
let tint;
const SURFACE_TOKENS = new Set([
  '--md-sys-color-background',
  '--md-sys-color-surface',
  '--md-sys-color-surface-dim',
  '--md-sys-color-surface-bright',
  '--md-sys-color-surface-container-lowest',
  '--md-sys-color-surface-container-low',
  '--md-sys-color-surface-container',
  '--md-sys-color-surface-container-high',
  '--md-sys-color-surface-container-highest'
]);
const TEXT_TOKENS = new Set([
  '--md-sys-color-on-surface',
  '--md-sys-color-on-surface-variant'
]);
let hasDrawnPausedFrame = false;
let cachedPrimaryColor = '';
let cachedDimColor = '';
let animationFrameId = null;
const coverAnalysisCache = new Map();
let activeMeshLayer = 'a';
let lastMeshKey = '';
let lastMeshArgs = null;
let meshCoverColors = null;
let coverBgIdx = 0;
let activeCoverBgUrl = '';
const fxItems = [];
let currentEffectiveMode;
// see-through panels (UI opacity below 100%) read badly on a light theme: go solid while it is light, then back
let lastEffectiveMode = null;
let el;
let railDrawer;
let sidebarEl;
let btnTogglePresets;
let btnTogglePlaylists;
let sectionPresets;
let sectionPlaylists;
let drawerTitle;
let openDrawerState = null;
let activeDrawerMode = null;
let railDrawerCloseTimeout = null;
// Holding a finger on a song opens its menu. iOS never sends 'contextmenu' for a held finger, and
// Android sends it mid-hold, where it fights hold-to-reorder, so the menu opens on release instead.
const TOUCH_HOLD_MS = 450;
let audioEngine;
let hlsInstance = null;
let levelAvgDb = -120;
let isPhoneApp;
// <audio>/<img> can't send the token header the fetch wrapper adds, so local-server media URLs carry it
const tokenUrl = (u) => {
  const t = window.electronAPI && window.electronAPI.serverToken;
  return t ? `${u}${u.includes('?') ? '&' : '?'}t=${encodeURIComponent(t)}` : u;
};
let soundSettingsSaveTimer = null;
// ---- Per-track speed / pitch / volume and speed & pitch presets (issue #11; logic in track-audio.js) ----
// state.audioSettings stays the global sound; a song's own tempo values (keyed by its canonical id) go over it
var trackAudioStore = null;
var trackAudioOnlyDraft = false;
var trackAudioLastKey = '';
let cachedTrackWidth = 0;
let cachedTrackHeight = 40;
let cachedTvkWidth = 0;
let cachedTvkHeight = 0;
let tvkSmoothedHeights = null;
let vizPrev = null;
let vizConnected;
let barBgSmoothed = null;
let barBgW = 0;
let BAR_BG_H = 88;
let barBgSettings = null;
let barBgSettingsAt = 0;
let scrubPhase = 0;
let scrubProgress = 0;
let scrubPrevKnobX = null;
let scrubKnobAnim = 0;
let scrubLastTime = 0;
let lastDisplayedSec = -1;
let lastFrameTime = 0;
const EQ_BAND_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
let crossfadeTriggered = false;
let crossfadeFadeInPending = false;
// ---- Crossfade with overlap (#29) ----
// The #22 fix let the song fade out to its real end, but the next one only started on 'ended', so Crossfade
// sounded like no crossfade at all. Now the last X seconds of the song move to a second player (the "tail",
// the same file opened again and seeked to that point before it's needed), which keeps playing to the song's
// real end (or its trim end) while fading out; the main player goes on to the next song at once, which fades
// in. Everything else (queue, now playing, scrobbling, media session) follows the main player as for any
// next song. Falls back to the plain fade-out when the song can't be opened twice (hls.js / blob sources),
// and on iPhones, where a player's volume can't be changed (so neither song could fade).
const xfade = { prep: null, tail: null, handingOver: false, fadeInRaf: 0, fadeInTimer: 0, endFade: 0, endFadeFrom: 1 };
// Android used to have a second Crossfade switch (4s, under its own key) beside the slider: its value moves to the slider's
(() => {
  try {
    const old = parseInt(localStorage.getItem('eclipse_crossfade_sec') || '0', 10) || 0;
    if (old > 0 && !(parseInt(localStorage.getItem('eclipse_crossfade') || '0', 10) > 0)) localStorage.setItem('eclipse_crossfade', String(Math.min(12, old)));
    localStorage.removeItem('eclipse_crossfade_sec');
  } catch (e) {}
})();
const crossfadeSeconds = () => parseInt(localStorage.getItem('eclipse_crossfade') || '0', 10) || 0;
let volumeWorks = null;
// anything but the crossfade itself starting a song (a skip, a pick, Previous) ends the tail quickly
let normalizerFadeInterval = null;
let currentAlbumPlayRunId = 0;
let navigatingBack = false;
const shuffleBag = { queue: null, played: new Set(), next: [], planned: null, plannedAfter: null };
// Queue entries are told apart by the object itself, not by the video id: the same song can be in the queue
// twice (queued again after it played), and finding it by id always picked the first copy.
let queueKeySeq = 0;
// A song that can't be played used to stop a whole playlist. When playing through a list (or after Next)
// it is skipped instead; several failures in a row (offline, say) still stop.
const SKIP_CONTEXTS = new Set(['playlist', 'favorites', 'album', 'queue', 'history', 'local', 'artist']);
let advancing = false;
let skipOnFailToken = -1;
let failStreak = 0;
// Looks the song up (/api/stream-info) and gives its stream to the audio element. Resolves false when
// Only the stream decides which recording plays; the lyrics wait for that decision (loadSyncedLyrics).
const audioMatchPending = new WeakMap();
// a direct (not proxied) stream that failed to load is tried once through the local proxy before a fresh lookup
let proxyFallback = null;
// A song that fails the first time (the lookup, the audio element on its URL, or nothing arriving) is
// looked up once more, afresh, before the listener is told: the first failure was usually passing (a
// shared lookup that failed, a remembered stream URL YouTube no longer serves) and Retry then played it.
let freshRetryToken = -1;
let lyricsLoadSeq = 0;
const TRANSLATION_LANGUAGES = [
  { code: 'af', name: 'Afrikaans', flag: '🇿🇦' },
  { code: 'sq', name: 'Albanian', flag: '🇦🇱' },
  { code: 'am', name: 'Amharic', flag: '🇪🇹' },
  { code: 'ar', name: 'Arabic', flag: '🇸🇦' },
  { code: 'hy', name: 'Armenian', flag: '🇦🇲' },
  { code: 'as', name: 'Assamese', flag: '🇮🇳' },
  { code: 'ay', name: 'Aymara', flag: '🇧🇴' },
  { code: 'az', name: 'Azerbaijani', flag: '🇦🇿' },
  { code: 'bm', name: 'Bambara', flag: '🇲🇱' },
  { code: 'eu', name: 'Basque', flag: '🇪🇸' },
  { code: 'be', name: 'Belarusian', flag: '🇧🇾' },
  { code: 'bn', name: 'Bengali', flag: '🇧🇩' },
  { code: 'bho', name: 'Bhojpuri', flag: '🇮🇳' },
  { code: 'bs', name: 'Bosnian', flag: '🇧🇦' },
  { code: 'bg', name: 'Bulgarian', flag: '🇧🇬' },
  { code: 'ca', name: 'Catalan', flag: '🇪🇸' },
  { code: 'ceb', name: 'Cebuano', flag: '🇵🇭' },
  { code: 'ny', name: 'Chichewa', flag: '🇲🇼' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', flag: '🇨🇳' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', flag: '🇹🇼' },
  { code: 'co', name: 'Corsican', flag: '🇫🇷' },
  { code: 'hr', name: 'Croatian', flag: '🇭🇷' },
  { code: 'cs', name: 'Czech', flag: '🇨🇿' },
  { code: 'da', name: 'Danish', flag: '🇩🇰' },
  { code: 'dv', name: 'Dhivehi', flag: '🇲🇻' },
  { code: 'doi', name: 'Dogri', flag: '🇮🇳' },
  { code: 'nl', name: 'Dutch', flag: '🇳🇱' },
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'eo', name: 'Esperanto', flag: '🌐' },
  { code: 'et', name: 'Estonian', flag: '🇪🇪' },
  { code: 'ee', name: 'Ewe', flag: '🇬🇭' },
  { code: 'tl', name: 'Filipino', flag: '🇵🇭' },
  { code: 'fi', name: 'Finnish', flag: '🇫🇮' },
  { code: 'fr', name: 'French', flag: '🇫🇷' },
  { code: 'fy', name: 'Frisian', flag: '🇳🇱' },
  { code: 'gl', name: 'Galician', flag: '🇪🇸' },
  { code: 'ka', name: 'Georgian', flag: '🇬🇪' },
  { code: 'de', name: 'German', flag: '🇩🇪' },
  { code: 'el', name: 'Greek', flag: '🇬🇷' },
  { code: 'gn', name: 'Guarani', flag: '🇵🇾' },
  { code: 'gu', name: 'Gujarati', flag: '🇮🇳' },
  { code: 'ht', name: 'Haitian Creole', flag: '🇭🇹' },
  { code: 'ha', name: 'Hausa', flag: '🇳🇬' },
  { code: 'haw', name: 'Hawaiian', flag: '🇺🇸' },
  { code: 'he', name: 'Hebrew', flag: '🇮🇱' },
  { code: 'hi', name: 'Hindi', flag: '🇮🇳' },
  { code: 'hmn', name: 'Hmong', flag: '🇱🇦' },
  { code: 'hu', name: 'Hungarian', flag: '🇭🇺' },
  { code: 'is', name: 'Icelandic', flag: '🇮🇸' },
  { code: 'ig', name: 'Igbo', flag: '🇳🇬' },
  { code: 'ilo', name: 'Ilocano', flag: '🇵🇭' },
  { code: 'id', name: 'Indonesian', flag: '🇮🇩' },
  { code: 'ga', name: 'Irish', flag: '🇮🇪' },
  { code: 'it', name: 'Italian', flag: '🇮🇹' },
  { code: 'ja', name: 'Japanese', flag: '🇯🇵' },
  { code: 'jw', name: 'Javanese', flag: '🇮🇩' },
  { code: 'kn', name: 'Kannada', flag: '🇮🇳' },
  { code: 'kk', name: 'Kazakh', flag: '🇰🇿' },
  { code: 'km', name: 'Khmer', flag: '🇰🇭' },
  { code: 'rw', name: 'Kinyarwanda', flag: '🇷🇼' },
  { code: 'gom', name: 'Konkani', flag: '🇮🇳' },
  { code: 'ko', name: 'Korean', flag: '🇰🇷' },
  { code: 'kri', name: 'Krio', flag: '🇸🇱' },
  { code: 'ku', name: 'Kurdish (Kurmanji)', flag: '🇹🇷' },
  { code: 'ckb', name: 'Kurdish (Sorani)', flag: '🇮🇶' },
  { code: 'ky', name: 'Kyrgyz', flag: '🇰🇬' },
  { code: 'lo', name: 'Lao', flag: '🇱🇦' },
  { code: 'la', name: 'Latin', flag: '🏛️' },
  { code: 'lv', name: 'Latvian', flag: '🇱🇻' },
  { code: 'ln', name: 'Lingala', flag: '🇨🇩' },
  { code: 'lt', name: 'Lithuanian', flag: '🇱🇹' },
  { code: 'lg', name: 'Luganda', flag: '🇺🇬' },
  { code: 'lb', name: 'Luxembourgish', flag: '🇱🇺' },
  { code: 'mk', name: 'Macedonian', flag: '🇲🇰' },
  { code: 'mai', name: 'Maithili', flag: '🇮🇳' },
  { code: 'mg', name: 'Malagasy', flag: '🇲🇬' },
  { code: 'ms', name: 'Malay', flag: '🇲🇾' },
  { code: 'ml', name: 'Malayalam', flag: '🇮🇳' },
  { code: 'mt', name: 'Maltese', flag: '🇲🇹' },
  { code: 'mi', name: 'Maori', flag: '🇳🇿' },
  { code: 'mr', name: 'Marathi', flag: '🇮🇳' },
  { code: 'mni-Mtei', name: 'Meiteilon (Manipuri)', flag: '🇮🇳' },
  { code: 'lus', name: 'Mizo', flag: '🇮🇳' },
  { code: 'mn', name: 'Mongolian', flag: '🇲🇳' },
  { code: 'my', name: 'Myanmar (Burmese)', flag: '🇲🇲' },
  { code: 'ne', name: 'Nepali', flag: '🇳🇵' },
  { code: 'no', name: 'Norwegian', flag: '🇳🇴' },
  { code: 'or', name: 'Odia (Oriya)', flag: '🇮🇳' },
  { code: 'om', name: 'Oromo', flag: '🇪🇹' },
  { code: 'ps', name: 'Pashto', flag: '🇦🇫' },
  { code: 'fa', name: 'Persian', flag: '🇮🇷' },
  { code: 'pl', name: 'Polish', flag: '🇵🇱' },
  { code: 'pt', name: 'Portuguese', flag: '🇵🇹' },
  { code: 'pa', name: 'Punjabi', flag: '🇮🇳' },
  { code: 'qu', name: 'Quechua', flag: '🇵🇪' },
  { code: 'ro', name: 'Romanian', flag: '🇷🇴' },
  { code: 'ru', name: 'Russian', flag: '🇷🇺' },
  { code: 'sm', name: 'Samoan', flag: '🇼🇸' },
  { code: 'sa', name: 'Sanskrit', flag: '🇮🇳' },
  { code: 'gd', name: 'Scots Gaelic', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  { code: 'sr', name: 'Serbian', flag: '🇷🇸' },
  { code: 'st', name: 'Sesotho', flag: '🇱🇸' },
  { code: 'sn', name: 'Shona', flag: '🇿🇼' },
  { code: 'sd', name: 'Sindhi', flag: '🇵🇰' },
  { code: 'si', name: 'Sinhala', flag: '🇱🇰' },
  { code: 'sk', name: 'Slovak', flag: '🇸🇰' },
  { code: 'sl', name: 'Slovenian', flag: '🇸🇮' },
  { code: 'so', name: 'Somali', flag: '🇸🇴' },
  { code: 'es', name: 'Spanish', flag: '🇪🇸' },
  { code: 'su', name: 'Sundanese', flag: '🇮🇩' },
  { code: 'sw', name: 'Swahili', flag: '🇰🇪' },
  { code: 'sv', name: 'Swedish', flag: '🇸🇪' },
  { code: 'tg', name: 'Tajik', flag: '🇹🇯' },
  { code: 'ta', name: 'Tamil', flag: '🇮🇳' },
  { code: 'tt', name: 'Tatar', flag: '🇷🇺' },
  { code: 'te', name: 'Telugu', flag: '🇮🇳' },
  { code: 'th', name: 'Thai', flag: '🇹🇭' },
  { code: 'ti', name: 'Tigrinya', flag: '🇪🇷' },
  { code: 'ts', name: 'Tsonga', flag: '🇿🇦' },
  { code: 'tr', name: 'Turkish', flag: '🇹🇷' },
  { code: 'tk', name: 'Turkmen', flag: '🇹🇲' },
  { code: 'ak', name: 'Twi (Akan)', flag: '🇬🇭' },
  { code: 'uk', name: 'Ukrainian', flag: '🇺🇦' },
  { code: 'ur', name: 'Urdu', flag: '🇵🇰' },
  { code: 'ug', name: 'Uyghur', flag: '🇨🇳' },
  { code: 'uz', name: 'Uzbek', flag: '🇺🇿' },
  { code: 'vi', name: 'Vietnamese', flag: '🇻🇳' },
  { code: 'cy', name: 'Welsh', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿' },
  { code: 'xh', name: 'Xhosa', flag: '🇿🇦' },
  { code: 'yi', name: 'Yiddish', flag: '🇮🇱' },
  { code: 'yo', name: 'Yoruba', flag: '🇳🇬' },
  { code: 'zu', name: 'Zulu', flag: '🇿🇦' }
];
const lyricsTranslationCache = new Map();
const lyricsRomanizeCache = new Map();
const LYRIC_EASINGS = {
  inout: { css: 'cubic-bezier(0.65, 0, 0.35, 1)', fn: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) },
  quad: { css: 'cubic-bezier(0.45, 0, 0.55, 1)', fn: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) },
  sine: { css: 'cubic-bezier(0.37, 0, 0.63, 1)', fn: (t) => -(Math.cos(Math.PI * t) - 1) / 2 },
  out: { css: 'cubic-bezier(0.22, 1, 0.36, 1)', fn: (t) => 1 - Math.pow(1 - t, 4) },
  outsine: { css: 'cubic-bezier(0.39, 0.575, 0.565, 1)', fn: (t) => Math.sin((t * Math.PI) / 2) },
  expo: { css: 'cubic-bezier(0.16, 1, 0.3, 1)', fn: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)) },
  linear: { css: 'linear', fn: (t) => t }
};
let lyricsScrollRaf = 0;
const PUNCT_OR_SPACE_REGEX = /^[\s\p{P}]$/u;
const CJK_REGEX = /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]$/u;
const MARK_REGEX = /^\p{M}$/u;
const CYRILLIC_VOWELS = new Set('аеёиоуыэюяєіїўѣѵѫѧѩѭ');
const LATIN_VOWEL_EXTRA = new Set(['æ', 'ø', 'œ', 'ı']);
let gradientLineCache = {
  lineEl: null,
  lineIdx: -1,
  text: '',
  N: 0,
  cumWeights: null,
  totalWeight: 0
};
let gradientRaf = 0;
let lyricsContainerParent = null;
let lyricsContainerSibling = null;
let tvIdleTimer = null;
let activeTvBannerKey = '';
let activeTvLayerIdx = 0;
let tvBannerTransitionTimer = null;
let lastTvMetaTrackKey = '';
let tvkOutputInterval = null;
// ---- Settings > Tracks > Output device (from Eclipse 43.1; computers) ----
// The song plays through the Web Audio graph when it is set up and through the <audio> element before that,
// so both get the device. A device that disappears while it plays (headphones unplugged) pauses the song
// instead of letting it go on from the speakers.
const OUTPUT_DEVICE_KEY = 'eclipse_audio_output_device';
let canPickOutput;
let outputDeviceId;
let knownOutputIds = null;
const TVK_DEFAULTS = {
  font: 'inherit',
  align: 'center',
  size: 100,
  weight: 700,
  gap: 16,
  anim: 'slide',
  speed: 900
};
let TVK_FONTS;
let customLyricsFor = null;
const lrcStamp = (t) => `[${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}]`;
let isCurrentSong;
let syncState = {
  active: false,
  lines: [],
  currentIndex: 0
};
let smoothFadeToken = 0;
let isAppClosing = false;
let queueEndedToken = -1;
let isDraggingScrubber = false;
let activeTweenRaf = null;
const albumResolved = new Map();
let Lib;
const SAVED_ALBUMS_KEY = 'eclipse_saved_albums';
let getSavedAlbums;
let btnShowAlbums;
// the album on the album page (an album, or a Daily Mix)
let albumOnPage = null;
let btnSaveAlbum;
// ---- Daily Mixes: thumbs up / down ("Do you like these songs?") on a mix's page ----
// A liked mix makes its songs and artists count for more in My Wave and tomorrow's mixes; a disliked one keeps
// what it brought in out of them (library-pages.js). Asked once per mix, and the mixes change every day.
const MIX_FEEDBACK_KEY = 'eclipse_mix_feedback';
let getMixFeedback;
// ---- Download a whole album (#19): the playlist download (openDownloadAllModal) with the album's songs.
// Songs already on this device (downloaded, or in the offline cache) are left out; when that is all of them
// the button shows a check. While it runs the button counts the songs.
let albumDownload = null;
let currentAlbumRunId = 0;
// one window listener for all rows: each search added its own, which kept every old album row alive
const fadeRows = new Set();
const multiSel = { active: false, context: '', tracks: new Map() };
let trackMenuEl = null;
// ---------- blocked artists and songs (from Eclipse 43.1; matching in library-pages.js) ----------
// Skipped when the queue moves on (a blocked song still plays when tapped), kept out of My Wave, the mixes and
// For you. Per profile, and the same on linked devices (sync.js).
const BLOCKED_ARTISTS_KEY = 'eclipse_blocked_artists';
const BLOCKED_SONGS_KEY = 'eclipse_blocked_tracks';
// parsed again only when the stored text changed (a linked device or another profile wrote it)
let blocksCache = null;
const artistBioCache = new Map();
// ---- the artist page: a banner with Play and Follow, About (the whole bio in a dialog), Songs and Albums tabs ----
// The page is looked up by the artist's channel when the track knows it (artistId, or the video it plays), so
// same-named artists stay apart; albums come from /api/artist-albums, which keeps to the iTunes namesake that
// released this artist's songs.
const compactCount = (n) => {
  try { return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch (e) { return String(n); }
};
const ARTIST_TOP_SONGS = 5;
let artistTracksExpanded = false;
// ---- following artists: "Your artists" on the home page, the same on every linked device (sync.js) ----
const FOLLOWED_ARTISTS_KEY = 'eclipse_followed_artists';
let getFollowedArtists;
// who the page shows: { name, id, ids, avatar, fans }; the name the page was opened with until it loads
let artistOnPage = null;
let artistRunId = 0;
const TRACK_SORT_KEYS = { favorites: 'eclipse_favorites_sort', playlist: 'eclipse_playlist_sort' };
// Sort menus of Favorites and playlists: a Material dropdown in front of the <select> (still the value), with
// the select's options, so the list of orders stays in one place (track-sort.js does the sorting)
// (var: a view can render before this line has run)
var sortDropdowns = {};
// Sorting the Albums tab, the playlists list and the Artists tab (#19); track-sort.js does the sorting.
// Kept per view in localStorage. (var and function declarations: the lists can render before this line runs)
var LIBRARY_SORT_KEYS = { albums: 'eclipse_albums_sort', playlists: 'eclipse_playlists_sort', artists: 'eclipse_artists_sort' };
let queueRerender = 0;
// The server looks up missing covers in the background; pick them up while the library is open.
let localCoverRefreshTimer = null;
let localCoverRefreshCount = 0;
// Cover art (#18). Many saved songs (synced, restored, imported, matched on play) carry no thumbnail or a
// dead one, and the row just hid its picture. A YouTube song's cover can always be derived from its id, and a
// failed picture walks down a list of candidates instead of giving up.
const YT_THUMB = /^https?:\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//;
// a playlist someone shared: from a eclipse://playlist link, the search bar or the link importer
let importingShare = '';
let trackToAddToPlaylist = null;
let manyToAddToPlaylist = null;
let stackRetry = false;
let navIndicatorTimer = 0;
let navIndicatorReady = false;
let btnToggleQueue;
let drawerTabs;
// one tap repeats the playlist, the next one the song (the icon gets a 1), the third turns repeat off
const REPEAT_TITLES = { off: 'Repeat', all: 'Repeat: playlist', one: 'Repeat: this song' };
let btnRemoveCustomBg;
let sliderBgOpacity;
let valBgOpacity;
let sliderBgBlur;
let valBgBlur;
let meshCfg;
let btnConfigureMesh;
let meshModal;
let previewBox;
let sliderGlassBlur;
let valGlassBlur;
let btnShowLocal;
let toggleExplicitTag;
let btnWavyProgress;
let btnProgressKnob;
let btnProgressBg;
const COVER_PX = 70;
const CANVAS_PX = 120;
const RING_GAP = 5;
const RING_W = 2.4;
let m3c;
// auto battery saver: perf mode while a laptop runs on battery (the stored setting is left alone)
let batterySaver = false;
let settingsView;
let settingsNarrow;
let settingsSearchInput;
let settingsSearchClear;
let settingsSearchEmpty;
let settingsCat = 'interface';
// ---- search: rows of every category whose shown text has every typed word ----
const SEARCH_SKIP = 'select, option, script, style, svg, input, textarea, [data-no-i18n]';
const searchNorm = (t) => String(t || '').toLocaleLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const rowShown = (r) => !r.classList.contains('gs-retired') && !r.classList.contains('hidden') && r.style.display !== 'none';
let customThemes = [];
let appCssCache = null;
const loadedPlugins = new Map();
const pluginListeners = [];
let pluginsCache = [];
let pluginsApi;
let cssEditorInstance = null;
let cssEditorLoading = null;
let spotifyModal;
let btnCancelSpotifyImport;
let btnConfirmSpotifyImport;
let spotifyImportUrl;
let spotifyImportTarget;
let spotifyTargetDropdown;
let spotifyTargetTrigger;
let spotifyTargetLabel;
let spotifyTargetMenu;
let spotifyProgressWrap;
let spotifyWavyContainer;
let spotifyStatus;
let spotifyLinkError;
let spotifyBtnIcon;
let spotifyBtnText;
let spModesContainer;
let btnSpPickFiles;
let spFileInput;
let spFileInfo;
let spChkLikes;
let spChkPlaylists;
let spClientIdInput;
let btnSpLogin;
let spRedirectUri;
let spLoginStatus;
let spChkLikes2;
let spChkPlaylists2;
let currentSpotifyImportMode = 'link';
let parsedSpotifyExport = { likes: [], playlists: [] };
let spLoginPollTimer = null;
let spotifyConnected = false;
let spotifyHeaders;
let appleModal;
let btnCancelAppleImport;
let btnConfirmAppleImport;
let appleImportUrl;
let appleLinkError;
let appleImportTarget;
let appleTargetDropdown;
let appleTargetTrigger;
let appleTargetLabel;
let appleTargetMenu;
let appleModesContainer;
let btnApplePickFiles;
let appleFileInput;
let appleFileInfo;
let appleChkContainer;
let appleChkLikes;
let appleChkPlaylists;
let appleFileSummary;
let appleProgressWrap;
let appleWavyContainer;
let appleStatus;
let appleBtnIcon;
let appleBtnText;
let currentAppleImportMode = 'link';
let parsedAppleExport = { likes: [], playlists: [] };
let linkImportModal;
let btnCancelLinkImport;
let btnConfirmLinkImport;
let linkImportUrl;
let linkImportStatus;
let linkImportError;
let linkImportTitle;
let linkModesContainer;
let linkImportProgressWrap;
let linkImportProgressLabel;
let linkImportWavyContainer;
let btnGoogleLogin;
let btnGoogleLogout;
let googleLoginStatus;
let googleChkLikes;
let googleChkPlaylists;
let currentLinkImportMode = 'link';
let currentLinkImportPlatform = '';
let googleConnected = false;
// YouTube / YouTube Music "Log in":
// On desktop: Electron browser session in main.js
// On mobile: Native WebView cookie interception via window.EclipseNative.openGoogleLogin + background ytmAuth
const isMobileApp = () => (typeof window.EclipseNative !== 'undefined' && typeof window.EclipseNative.openGoogleLogin === 'function');
let googleApi;
const googleProfile = () => (window.EclipseProfiles && window.EclipseProfiles.id) || 'default';
// ---- each profile = one YouTube account ----
// The profile record keeps ytAccountId (profiles-core.js). Opening a profile makes its account the active one in
// ytm-auth, and its YouTube playlists are synced into that profile's own playlists (eclipse_yt_playlist_map:
// YouTube playlist id -> Eclipse playlist id), so switching profiles shows the other account's playlists.
const YT_MAP_KEY = 'eclipse_yt_playlist_map';
const YT_LAST_SYNC_KEY = 'eclipse_yt_last_sync';
const YT_AFTER_SWITCH = 'eclipse_yt_after_switch';
let ytApiBase;
const profilesApi = () => window.EclipseProfiles || null;
let currentProfile;
const ytDisplayName = (acc) => {
  if (!acc) return '';
  if (acc.name && acc.name !== 'YouTube User') return acc.name;
  return acc.handle || '';
};
// Pulls the active account's playlists into this profile. New YouTube playlists become Eclipse playlists, ones
// imported before only get their new songs (nothing is duplicated). Returns { playlists, added } or throws.
let _ytSyncBusy = null;
let trackToDownload = null;
let downloadBatch = null;
let selectedFormat;
let downloadAbort = null;
const analysisCache = new Map();
let myWaveCurrentTracks = [];
let jumpBackCurrentTracks = [];
let homeMode;
let isExtendingMyWave = false;
const WAVE_SKIPS_KEY = 'eclipse_wave_skips';
const dominantColorsCache = new Map();
let ambientIdx = 0;
let currentAmbientUrl = null;
let currentWaveFocusedIndex = 0;
// a second caller (Next pressed at the end while the background top-up runs) waits for the same top-up
// instead of getting false and doing nothing
let myWaveExtending = null;
// "For you": genres, similar artists and picks from /api/discover (iTunes genres + Deezer related/charts)
let forYouSig = '';
// ---- Home layout: Eclipse (the carousel; the default) or Spotify-style rows (Settings > Advanced > Home layout) ----
// The Spotify layout trades the carousel for quick picks (Liked songs, what you played last), "Made for you"
// (My Wave and up to five Daily Mixes, new every day), Trending now and the artists you follow. Sync invite,
// Your playlists, On repeat and For you stay below in both layouts.
// (var: switchView can render Home before this block has run)
var spHomeReady = false;
const DAILY_MIXES_KEY = 'eclipse_daily_mixes';
const TRENDING_CACHE_KEY = 'eclipse_trending_cache';
let spThumb;
let readDailyMixes;
let mixesBusy = false;
let plannedMixes = 0;
let mixesTimer = 0;
// ---- Trending now: Apple Music's most played songs in your country (or Deezer's chart), from /api/trending ----
let trendingLoadedAt = 0;
// followed before their page was opened (or on another device): their picture, once per session
const followedMetaTried = new Set();
let btnShowArtists;
let cacheModal;
let cacheModalCard;
let btnCancelCache;
let btnConfirmClearCache;
const CACHE_BAR_MAX_BYTES = 4 * 1024 * 1024 * 1024;
const CACHE_BAR_SAFE_STOP = 0.25;
const CACHE_BAR_DANGER_STOP = 0.75;
const CACHE_BAR_MIN_VISIBLE_PX = 4;
let cacheBars;
let cacheRafId = 0;
let cachePhase = 0;
let cacheSpeed = 0.06;
let cacheTargetSpeed = 0.06;
let cacheColors = { primary: '#6750A4', dim: '#E6E0E9', warn: '#F9A825', error: '#B3261E' };
let toolsPollInterval = null;
let toolsWavyYt = null;
let toolsWavyFf = null;
const STATUS_ICONS = {
  pending: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--md-sys-color-outline);"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  downloading: '<svg class="g-spinner" style="width: 18px; height: 18px;" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg>',
  done: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color: #4cd964;"><polyline points="20 6 9 17 4 12"/></svg>',
  error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--md-sys-color-error, #ff5449);"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
};
let trackArtCurrentTrack = null;
let coverPickerGrid;
let coverPickerStatus;
let btnFindTrackCover;
let coverPickerRun = 0;
let sleepTimerInterval = null;
// the fade at the end of the sleep timer, while it runs: { stop(restoreNow) }
let sleepFade = null;
let queueSaveTimer = null;
let ICON_PACKS;
var ICON_PACK_LABELS = { material: 'Google Symbols (Default)', sf: 'iOS / SF Symbols', lucide: 'Lucide Crisp', solar: 'Solar Duotone' };
let homeIconSrc;
// ---- fullscreen karaoke: seek bar, moving cover colors behind the lyrics, settings from the top edge ----
var tvkSeekDragging = false;
var tvkAmbientCover = null;
var tvkPaletteCache = new Map();
// ---- lyrics under the mini player (desktop) ----
var miniLyricsLastIdx = -2;
// ---- song radio (#28): a mix of songs like one song, or a few picked together; the queue grows as it plays ----
// Settings > Tracks > Song radio shows or hides its buttons (on unless turned off).
const songRadio = { current: null, nextId: 1 };
var CJK_WORD = /[぀-ヿ㐀-䶿一-鿿가-힯]/;
var wordsSessionCache = new Map();
let reloadLyrics;
// ---- Download dialog → "Trim best part": keep only part of a song; playback skips the rest ----
var trackTrims = null;
var trimDraft = { start: 0, end: 180, dur: 180 };
var TRIM_BARS = 84;
var trimPeaks = new Map();
let savePlaylists;
