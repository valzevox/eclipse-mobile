// Turns a YouTube/SoundCloud title and channel into what lyrics sites list ("Artist - Song (Official Video)"
// on channel "ArtistVEVO" -> song "Song" by "Artist"), and picks the lrclib result that actually matches.

(function () {
  const NOISE = /\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|8k|remaster(ed)?|clip|mv|m\/v|explicit|clean|color\s*coded|live\s*performance|performance\s*video|full\s*album|album|track\s*(?:no\.?)?\s*\d+|tiny\s*desk|vietsub|engsub|eng\s*sub|sub\s*(?:viet|eng)|hangeul|hangul|han|rom|eng|romanization|romanized|kara(?:oke)?|lyric\s*video|color\s*coded\s*lyrics)\b/i;
  // a leading tag of only such words, "[Vietsub/ Hangeul]", "【Lyrics】": dropped before anything else
  const LEAD_TAG = /^\s*[([{【]\s*([^)\]}】]*)[)\]}】]\s*/;
  const FEAT = /\b(feat\.?|ft\.?|featuring|with|cùng\s*với|prod\.?|produced\s+by)\b/i;
  const BRACKETS = /\s*[([{【「『](.*?)[)\]}】」』]/g;
  const DASH = /\s+[-–—|_]\s+/;
  const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
  // channels of labels and TV shows that upload many artists: their name is never the artist
  const LABEL_CHANNEL = /^(?:1thek|원더케이|hybe\s*labels|smtown|jyp\s*entertainment|yg\s*entertainment|stone\s*music(?:\s*entertainment)?|kq\s*entertainment|starship\s*(?:tv|entertainment)?|cube\s*entertainment|rbw|woollim\s*entertainment|fnc\s*entertainment|pledis\s*entertainment|big\s*hit\s*labels|ador|mnet\s*k[\s-]*pop|m2|kbs\s*(?:kpop|world\s*tv)|sbs\s*kpop|mbckpop|genie\s*music|studio\s*choom|dingo\s*music|avex|sony\s*music\s*(?:japan|japan\s*international|korea)?|universal\s*music\s*(?:japan|korea)?|warner\s*music\s*(?:japan|korea)?|pony\s*canyon|lantis|aniplex|music\s*&\s*new|cj\s*enm(?:\s*music)?|kakao\s*entertainment|1thek\s*originals|danal\s*entertainment|loen\s*entertainment|stone\s*music)$/i;
  // the channel name without its Korean/Japanese spelling: "MUSIC&NEW 뮤직앤뉴" -> "MUSIC&NEW"
  const isLabelChannel = (c) => LABEL_CHANNEL.test(c) || LABEL_CHANNEL.test(String(c || '').split(/\s+/).filter((w) => !CJK.test(w)).join(' ').trim());

  function norm(s) {
    return String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .trim();
  }

  // drops "(Official Video)", "[Lyrics]", "(feat. X)" but keeps "(Remix)", "(Pt. 2)"; `all` drops every bracket
  function cleanTitle(s, all = false) {
    let t = String(s || '').replace(/[’‘`]/g, "'").replace(BRACKETS, (m, inner) => (all || NOISE.test(inner) || FEAT.test(inner + ' ') ? '' : m));
    t = t.replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '');
    // "HARU HARU M/V", "Song Official Music Video": a bare tag at the end
    // only tags: a bare "Video", "Audio" or "Lyrics" can end a real title ("Lost in the Video")
    t = t.replace(/(?:\s+(?:official(?:\s+(?:music\s+)?(?:video|audio|mv|m\/v))?|m\/v|mv|music\s*video|lyric\s*video|teaser))+\s*$/i, '');
    t = t.replace(/\s*[|｜].*$/, '').replace(/\s+\/\s+.*$/, '');
    return t.replace(/\s+/g, ' ').replace(/^[\s\-–—:'"‘’“”]+|[\s\-–—:'"‘’“”]+$/g, '').trim();
  }

  function cleanArtist(s) {
    return String(s || '')
      .replace(BRACKETS, '')
      .replace(/\s*-\s*topic$/i, '')
      .replace(/(\S)\s*vevo$/i, '$1')
      .replace(/\s+(official|music)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function splitArtists(s) {
    return String(s || '').split(/\s*(?:,|&|\+|;|\/|×|\bx\b|\band\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bcùng\s*với\b)\s*/i).map((a) => a.trim()).filter(Boolean);
  }

  const uniq = (list) => {
    const seen = new Set();
    return list.filter((v) => { const k = norm(v); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  };

  // the other names an artist goes by in brackets: "IU(아이유)" -> ["아이유"]
  function bracketNames(s) {
    const out = [];
    String(s || '').replace(BRACKETS, (m, inner) => { const n = inner.trim(); if (n && !NOISE.test(n) && !FEAT.test(n + ' ')) out.push(n); return m; });
    return out;
  }

  function parseForLyrics(title, artist) {
    const rawChannel = cleanArtist(artist);
    const channel = isLabelChannel(rawChannel) ? '' : rawChannel;
    // " I Descendants of the Sun OST Part.7": a capital I or small l standing in for "|" before the drama/OST note
    let song0 = String(title || '');
    for (let m; (m = LEAD_TAG.exec(song0)) && m[1].split(/[\s/+&,|·.-]+/).filter(Boolean).every((w) => NOISE.test(w));) song0 = song0.slice(m[0].length);
    let song = song0.replace(/\s+[Il]\s+(?=[^|｜]*\b(?:OST|O\.S\.T|Part\.?\s*\d+|Drama)\b)/i, ' | ');
    let fromTitle = '';
    let swapped = null;
    const extraArtists = [];
    // Korean/Japanese style: BTS (방탄소년단) 'Dynamite' Official MV -> song in quotes, artist before them
    const quoted = !DASH.test(song) && !/[|｜]/.test(song) ? /^(.*?)\s*['‘"“「『](.+?)['’"”」』](.*)$/.exec(song) : null;
    if (quoted && cleanArtist(quoted[1].replace(/^\s*[([{【]\s*(?:mv|m\/v|official|teaser|special\s*video)\s*[)\]}】]\s*/i, ''))) {
      const who = quoted[1].replace(/^\s*[([{【]\s*(?:mv|m\/v|official|teaser|special\s*video)\s*[)\]}】]\s*/i, '');
      fromTitle = cleanArtist(who);
      extraArtists.push(...bracketNames(who), ...splitArtists(fromTitle));
      song = quoted[2];
    }
    const ch = norm(channel);
    const firstCh = ch ? norm(splitArtists(channel)[0] || channel) : '';
    const matchesChannel = (s) => {
      const ns = norm(s);
      return !!(ns && firstCh && (ns.includes(firstCh) || firstCh.includes(ns)));
    };

    // "Song - Artist | Drama OST Part.13": once the note is gone a single part is left, and it is read like any title
    if (/[|｜]/.test(song) && !quoted) {
      const kept = song.split(/\s*[|｜]\s*/).map((x) => x.trim()).filter((x) => x && !/^\d{4}$/.test(x) && !/\b(?:OST|O\.S\.T)\b|\bPart\.?\s*\d+\b/i.test(x) && !/^(?:ep|album|from)\s+/i.test(x) && cleanTitle(x));
      if (kept.length === 1 && DASH.test(kept[0])) song = kept[0];
    }
    if (/[|｜]/.test(song)) {
      const stripPipeNoiseWords = (seg) => seg.replace(/\b(?:official|music|video|mv|m\/v|audio|lyrics?|visualizer|live|performance|show|teaser|trailer|hd|4k)\b/gi, '').replace(/[^\p{L}\p{N}]+/gu, '');
      const isPipeNoise = (seg) => /^\d{4}$/.test(seg) || !cleanTitle(seg) || /^(?:ep|album|ost|from)\s+/i.test(seg) || /\b(?:OST|O\.S\.T)\b|\bPart\.?\s*\d+\b/i.test(seg) || /\b(?:performance|show|teaser|trailer)\b/i.test(seg) || !stripPipeNoiseWords(seg);
      const segs = song.split(/\s*[|｜]\s*/).map((s) => s.trim()).filter((s) => s && !isPipeNoise(s));
      const artistSegs = [];
      const titleSegs = [];
      for (const seg of segs) {
        const dp = seg.split(DASH);
        if (dp.length >= 2) {
          const l = dp[0], r = dp.slice(1).join(' - ');
          const lCh = matchesChannel(l), rCh = matchesChannel(r);
          const lMulti = splitArtists(l).length > 1, rMulti = splitArtists(r).length > 1;
          if ((lCh && !rCh && !rMulti) || (rCh && !lCh && !lMulti)) {
            titleSegs.push(seg);
            continue;
          }
        }
        if (matchesChannel(seg) || splitArtists(seg).length > 1) artistSegs.push(seg);
        else titleSegs.push(seg);
      }
      song = titleSegs.find((s) => !DASH.test(s)) || titleSegs[0] || segs[0] || song;
      for (const aSeg of artistSegs) {
        extraArtists.push(cleanArtist(aSeg));
        for (const dp of aSeg.split(DASH)) {
          extraArtists.push(cleanArtist(dp));
          extraArtists.push(...splitArtists(dp));
        }
        extraArtists.push(...splitArtists(aSeg));
      }
      const dParts = song.split(DASH);
      if (dParts.length >= 2) {
        const left = dParts[0], right = dParts.slice(1).join(' - ');
        const leftMulti = splitArtists(left).length > 1 || FEAT.test(left) || matchesChannel(left);
        const rightMulti = splitArtists(right).length > 1 || FEAT.test(right) || matchesChannel(right);
        if (rightMulti && !leftMulti) {
          song = left;
          extraArtists.unshift(cleanArtist(right), ...bracketNames(right), ...splitArtists(cleanArtist(right)));
        } else if (leftMulti && !rightMulti) {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...bracketNames(left), ...splitArtists(cleanArtist(left)));
        } else if (/topic|vevo|records|music/i.test(artist || '')) {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...bracketNames(left), ...splitArtists(cleanArtist(left)));
        } else if (NOISE.test(right) || /^\d{4}$/.test(right.trim())) {
          song = left;
        } else {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...bracketNames(left), ...splitArtists(cleanArtist(left)));
        }
      }
      if (!fromTitle && extraArtists.length) fromTitle = extraArtists[0];
    } else if (!quoted) {
      const parts = song.split(DASH);
      if (parts.length >= 2) {
        const left = parts[0], right = parts.slice(1).join(' - ');
        // what is left of a side once "(Official Video)", "M/V", "「Lyrics」" are taken out
        const core = (x) => String(x || '').replace(BRACKETS, ' ').replace(new RegExp(NOISE.source, 'gi'), ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        const lc = core(left), rc = core(right);
        const l = norm(left), r = norm(right);
        const leftHasFeat = FEAT.test(lc);
        const rightHasFeat = FEAT.test(rc);
        const leftHasSplit = splitArtists(left.replace(BRACKETS, ' ')).length > 1;
        const rightHasSplit = splitArtists(right.replace(BRACKETS, ' ').replace(/\bm\/v\b/gi, ' ')).length > 1;
        let leftIsArtist = false;
        let guessed = false;
        if (!rc || /^\d{4}$/.test(rc)) {
          leftIsArtist = false;
        } else if (!lc) {
          leftIsArtist = true;
        } else if (ch) {
          if (l && (l.includes(firstCh) || firstCh.includes(norm(splitArtists(left)[0] || left)))) {
            leftIsArtist = true;
          } else if (r && (r.includes(firstCh) || firstCh.includes(norm(splitArtists(right)[0] || right)))) {
            leftIsArtist = false;
          } else if (/topic|vevo|records|music/i.test(artist || '')) {
            leftIsArtist = true;
          } else if (leftHasFeat || leftHasSplit) {
            leftIsArtist = true;
          } else if (rightHasFeat || rightHasSplit) {
            leftIsArtist = false;
          } else if (/youtube|soundcloud/i.test(channel)) {
            leftIsArtist = true;
          } else {
            guessed = true;
          }
        } else {
          leftIsArtist = !((rightHasFeat || rightHasSplit) && !(leftHasFeat || leftHasSplit));
        }
        if (!rc || /^\d{4}$/.test(rc)) {
          song = left;
        } else if (leftIsArtist) {
          fromTitle = cleanArtist(left);
          extraArtists.push(...bracketNames(left));
          song = right;
        } else {
          fromTitle = cleanArtist(right.replace(BRACKETS, ''));
          extraArtists.push(...bracketNames(right));
          song = left;
        }
        // an uploader channel that is neither side: the order is a guess, so the other way round is tried too
        if (guessed) swapped = { title: cleanTitle(right), artist: cleanArtist(left) };
      }
    }
    // "aespa 에스파": the Latin and the Korean/Japanese name tried on their own too
    const scriptNames = (n) => {
      const words = String(n || '').split(/\s+/).filter(Boolean);
      const cjk = words.filter((w) => CJK.test(w)), latin = words.filter((w) => !CJK.test(w));
      return cjk.length && latin.length ? [latin.join(' '), cjk.join(' ')] : [];
    };
    if (fromTitle) extraArtists.push(...scriptNames(fromTitle));
    // "This Love(이 사랑)": the Korean/Japanese title in brackets is tried too
    const altTitles = bracketNames(song).filter((n) => CJK.test(n) && !/\bOST\b/i.test(n));
    const titles = uniq([cleanTitle(song), cleanTitle(song, true), ...altTitles, ...(swapped && swapped.title ? [swapped.title] : [])]);
    if (swapped && swapped.artist) extraArtists.push(swapped.artist);
    const lead = fromTitle || channel;
    const spaced = (n) => (n && !/\s/.test(n) ? n.replace(/([a-z])([A-Z])/g, '$1 $2') : '');
    const artists = uniq([lead, ...extraArtists, splitArtists(lead)[0], channel, splitArtists(channel)[0], spaced(lead), spaced(channel)].filter(Boolean));
    // the other order, when the title does not tell which side is the artist
    const alt = swapped && swapped.title && swapped.artist ? [swapped.title, swapped.artist] : null;
    return { titles, artists, alt };
  }

  // words, but each CJK character counts as one: those scripts write a title without spaces
  function tokens(s) {
    const n = norm(s);
    if (!CJK.test(n)) return new Set(n.split(' ').filter(Boolean));
    const out = new Set();
    for (const w of n.split(' ')) {
      if (!w) continue;
      if (CJK.test(w)) for (const c of w) { if (!/\p{M}/u.test(c)) out.add(c); }
      else out.add(w);
    }
    return out;
  }
  function overlap(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((t) => { if (B.has(t)) n++; });
    return n / Math.min(A.size, B.size);
  }

  // lrclib search results -> the best one for this song, or null when nothing really matches
  function specific(title) {
    const n = norm(String(title || '').replace(BRACKETS, ' '));
    return CJK.test(n) ? n.replace(/\s+/g, '').length >= 5 : n.split(' ').filter(Boolean).length >= 3 || n.length >= 14;
  }

  function pickBest(list, want, duration) {
    if (!Array.isArray(list)) return null;
    let pool = list;
    if (typeof duration === 'number' && duration > 10) {
      const closeCandidates = list.filter(item => typeof item.duration === 'number' && Math.abs(item.duration - duration) <= 18);
      if (closeCandidates.length > 0) pool = closeCandidates;
    }
    let best = null, bestScore = 0;
    for (const item of pool) {
      if (!item || (!item.syncedLyrics && !item.plainLyrics) || item.instrumental) continue;
      const t = Math.max(...want.titles.map((w) => overlap(w, item.trackName || item.name)));
      // a wanted "artist" that is really this song's title (the other order of an uploader's title) proves nothing
      const a = Math.max(0, ...want.artists.filter((w) => overlap(w, item.trackName || item.name) < 0.6).map((w) => overlap(w, item.artistName)));
      const d = duration > 0 && item.duration > 0 ? Math.abs(item.duration - duration) : null;
      if (t < 0.6) continue;
      // a wrong artist is let through on a matching length only for a title long enough to be rare:
      // "Goodbye" alone also names many other songs, some of the same length
      if (a < 0.5 && !(d !== null && d <= 3 && t >= 0.9 && specific(want.titles[0]))) continue;
      let score = t * 3 + a * 2 + (item.syncedLyrics ? 1 : 0);
      if (d !== null) score += d <= 2 ? 1.5 : d <= 8 ? 0.5 : -1;
      if (score > bestScore) { best = item; bestScore = score; }
    }
    return best;
  }

  const api = { parseForLyrics, pickBest, cleanTitle, cleanArtist, splitArtists, norm, specific };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipseLyricsMatch = api; // the page uses it to show clean song names (Encore)
})();
