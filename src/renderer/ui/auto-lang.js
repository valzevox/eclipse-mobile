// Which language Eclipse opens in until someone picks one (Settings > Interface > Language > Automatic).
// Pure rules here (test/auto-lang.test.js); i18n.js holds the words, startAutoLang() below asks the phone.
//
//  1. A phone set to anything but English: that language. Whoever set it reads it.
//  2. A phone in English: the language of the country the SIM card comes from (many phones are sold in English),
//     then of the mobile network, then of the clock (no SIM, or an iPhone: iOS tells no app its carrier).
//  3. Countries where English is an everyday language stay in English.
// The SIM goes before the network: someone on holiday keeps their own language.
// A language picked by hand is never changed. Decided again only when the phone's language or the SIM changes.
(function (root) {
  const MODE = 'eclipse_lang_mode'; // 'auto' | 'manual'
  const SEEN = 'eclipse_lang_auto_for'; // what the last decision was made from

  const COUNTRY = {};
  const put = (lang, countries) => countries.split(' ').forEach((c) => { COUNTRY[c] = lang; });
  put('vi', 'vn'); put('ja', 'jp'); put('ko', 'kr kp'); put('zh-CN', 'cn'); put('zh-TW', 'tw hk mo'); put('th', 'th');
  put('id', 'id'); put('ms', 'my bn'); put('lo', 'la'); put('km', 'kh'); put('my', 'mm'); put('mn', 'mn'); put('bn', 'bd');
  put('ne', 'np'); put('si', 'lk'); put('ur', 'pk'); put('dv', 'mv'); put('fa', 'ir'); put('ps', 'af'); put('he', 'il'); put('tr', 'tr');
  put('ar', 'sa ae eg iq jo kw lb ly ma om qa sy tn ye bh dz sd ps mr');
  put('ru', 'ru by'); put('uk', 'ua'); put('kk', 'kz'); put('uz', 'uz'); put('ky', 'kg'); put('tg', 'tj'); put('tk', 'tm');
  put('hy', 'am'); put('az', 'az'); put('ka', 'ge');
  put('de', 'de at ch li'); put('fr', 'fr be mc lu sn ci cm ml bf ne tg bj ga cg cd gn'); put('nl', 'nl sr'); put('it', 'it sm va');
  put('es', 'es mx ar co cl pe ve ec gt cu bo do hn py sv ni cr pa uy gq pr'); put('pt', 'pt br ao mz cv gw st tl');
  put('pl', 'pl'); put('cs', 'cz'); put('sk', 'sk'); put('hu', 'hu'); put('ro', 'ro md'); put('bg', 'bg'); put('el', 'gr cy');
  put('hr', 'hr'); put('sr', 'rs me'); put('bs', 'ba'); put('sl', 'si'); put('mk', 'mk'); put('sq', 'al xk');
  put('sv', 'se'); put('no', 'no'); put('da', 'dk gl fo'); put('fi', 'fi'); put('is', 'is'); put('et', 'ee'); put('lv', 'lv'); put('lt', 'lt');
  put('am', 'et'); put('so', 'so dj'); put('ht', 'ht');
  put('en', 'us gb au nz ca ie in sg ph za ng ke gh ug zm zw tz rw jm tt mt fj pg bz bs bb gy lr sl gm na bw mw mu');

  const ZONE = { 'Asia/Saigon': 'vn', 'Asia/Ho_Chi_Minh': 'vn', 'Asia/Tokyo': 'jp', 'Asia/Seoul': 'kr', 'Asia/Shanghai': 'cn', 'Asia/Urumqi': 'cn',
    'Asia/Taipei': 'tw', 'Asia/Hong_Kong': 'hk', 'Asia/Macau': 'mo', 'Asia/Bangkok': 'th', 'Asia/Jakarta': 'id', 'Asia/Makassar': 'id', 'Asia/Jayapura': 'id',
    'Asia/Kuala_Lumpur': 'my', 'Asia/Vientiane': 'la', 'Asia/Phnom_Penh': 'kh', 'Asia/Yangon': 'mm', 'Asia/Rangoon': 'mm', 'Asia/Dhaka': 'bd',
    'Asia/Kathmandu': 'np', 'Asia/Karachi': 'pk', 'Asia/Tehran': 'ir', 'Asia/Jerusalem': 'il', 'Asia/Riyadh': 'sa', 'Asia/Dubai': 'ae',
    'Africa/Cairo': 'eg', 'Europe/Istanbul': 'tr', 'Europe/Moscow': 'ru', 'Europe/Kiev': 'ua', 'Europe/Kyiv': 'ua', 'Europe/Berlin': 'de',
    'Europe/Vienna': 'at', 'Europe/Paris': 'fr', 'Europe/Madrid': 'es', 'Europe/Rome': 'it', 'Europe/Lisbon': 'pt', 'Europe/Amsterdam': 'nl',
    'Europe/Warsaw': 'pl', 'Europe/Prague': 'cz', 'Europe/Budapest': 'hu', 'Europe/Bucharest': 'ro', 'Europe/Athens': 'gr', 'Europe/Stockholm': 'se',
    'Europe/Oslo': 'no', 'Europe/Copenhagen': 'dk', 'Europe/Helsinki': 'fi', 'America/Sao_Paulo': 'br', 'America/Mexico_City': 'mx',
    'America/Bogota': 'co', 'America/Lima': 'pe', 'America/Santiago': 'cl', 'America/Argentina/Buenos_Aires': 'ar', 'America/Buenos_Aires': 'ar' };

  // the phone's language as the language list writes it
  const ALIAS = { nb: 'no', nn: 'no', iw: 'he', in: 'id', fil: 'tl', jv: 'jw' };
  function fromPhone(tag) {
    const m = /^([a-z]{2,3})(?:[-_](.+))?$/i.exec(String(tag || ''));
    if (!m) return '';
    const l = m[1].toLowerCase();
    if (l === 'zh') return /hant|tw|hk|mo/i.test(m[2] || '') ? 'zh-TW' : 'zh-CN';
    return ALIAS[l] || l;
  }

  // -> { lang, from: 'phone' | 'sim' | 'network' | 'clock' | '', country }
  function decideLang(env, codes) {
    const e = env || {};
    const ok = (l) => !!l && (!codes || codes.includes(l));
    const phone = fromPhone(e.phone);
    if (phone && phone !== 'en' && ok(phone)) return { lang: phone, from: 'phone', country: '' };
    for (const [from, c] of [['sim', e.sim], ['network', e.network], ['clock', ZONE[e.zone]]]) {
      const country = String(c || '').toLowerCase();
      if (COUNTRY[country]) return { lang: ok(COUNTRY[country]) ? COUNTRY[country] : 'en', from, country };
    }
    return { lang: 'en', from: phone ? 'phone' : '', country: '' };
  }

  // a language saved before there was a mode was picked by hand
  const modeOf = (mode, saved) => (mode === 'auto' || mode === 'manual' ? mode : saved ? 'manual' : 'auto');
  // moving about (network, clock) does not count once there is a SIM
  const signature = (e) => [fromPhone(e.phone), e.sim || '', e.sim ? '' : e.network || '', e.sim || e.network ? '' : e.zone || ''].join('|');

  const api = { MODE, SEEN, COUNTRY, ZONE, fromPhone, decideLang, modeOf, signature };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.EclipseAutoLang = api;

  api.mode = () => modeOf(localStorage.getItem(MODE), localStorage.getItem('eclipse_ui_lang'));
  api.environment = async () => {
    const e = { phone: navigator.language, sim: '', network: '', zone: '' };
    try { e.zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) {}
    try {
      const n = root.EclipseNative && root.EclipseNative.getAppEnvironment ? await root.EclipseNative.getAppEnvironment() : null;
      if (n) { e.sim = n.simCountry || ''; e.network = n.networkCountry || ''; }
    } catch (_) {}
    return e;
  };
  // force: "Automatic" was tapped. Resolves with the decision when the language was set, else null
  api.apply = async (codes, force) => {
    if (!force && api.mode() !== 'auto') return null;
    const env = await api.environment();
    const sig = signature(env);
    if (!force && localStorage.getItem(SEEN) === sig) return null;
    // picked by hand while the phone was asked
    if (!force && api.mode() !== 'auto') return null;
    const d = decideLang(env, codes);
    localStorage.setItem(MODE, 'auto');
    localStorage.setItem(SEEN, sig);
    const before = root.EclipseI18n.lang;
    d.ok = await root.EclipseI18n.setLang(d.lang);
    d.changed = before !== d.lang;
    return d;
  };
})(typeof window !== 'undefined' ? window : globalThis);
