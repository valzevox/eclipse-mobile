// Turns a YouTube/SoundCloud title and channel into what lyrics sites list ("Artist - Song (Official Video)"
// on channel "ArtistVEVO" -> song "Song" by "Artist"), and picks the lrclib result that actually matches.

(function () {
  const NOISE = /\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|8k|remaster(ed)?|clip|mv|m\/v|explicit|clean|color\s*coded|live\s*performance|performance\s*video|full\s*album|album|track\s*(?:no\.?)?\s*\d+|tiny\s*desk)\b/i;
  const FEAT = /\b(feat\.?|ft\.?|featuring|with|cùng\s*với|prod\.?|produced\s+by)\b/i;
  const BRACKETS = /\s*[([{【「『](.*?)[)\]}】」』]/g;
  const DASH = /\s+[-–—|]\s+/;

  function norm(s) {
    return String(s || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  // drops "(Official Video)", "[Lyrics]", "(feat. X)" but keeps "(Remix)", "(Pt. 2)"; `all` drops every bracket
  function cleanTitle(s, all = false) {
    let t = String(s || '').replace(/[’‘`]/g, "'").replace(BRACKETS, (m, inner) => (all || NOISE.test(inner) || FEAT.test(inner + ' ') ? '' : m));
    t = t.replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, '');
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

  function parseForLyrics(title, artist) {
    const channel = cleanArtist(artist);
    let song = String(title || '');
    let fromTitle = '';
    const extraArtists = [];
    const ch = norm(channel);
    const firstCh = ch ? norm(splitArtists(channel)[0] || channel) : '';
    const matchesChannel = (s) => {
      const ns = norm(s);
      return !!(ns && firstCh && (ns.includes(firstCh) || firstCh.includes(ns)));
    };

    if (/[|｜]/.test(song)) {
      const stripPipeNoiseWords = (seg) => seg.replace(/\b(?:official|music|video|mv|m\/v|audio|lyrics?|visualizer|live|performance|show|teaser|trailer|hd|4k)\b/gi, '').replace(/[^\p{L}\p{N}]+/gu, '');
      const isPipeNoise = (seg) => /^\d{4}$/.test(seg) || !cleanTitle(seg) || /^(?:ep|album|ost|from)\s+/i.test(seg) || /\b(?:performance|show|teaser|trailer)\b/i.test(seg) || !stripPipeNoiseWords(seg);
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
          extraArtists.unshift(cleanArtist(right), ...splitArtists(right));
        } else if (leftMulti && !rightMulti) {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...splitArtists(left));
        } else if (/topic|vevo|records|music/i.test(artist || '')) {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...splitArtists(left));
        } else if (NOISE.test(right) || /^\d{4}$/.test(right.trim())) {
          song = left;
        } else {
          song = right;
          extraArtists.unshift(cleanArtist(left), ...splitArtists(left));
        }
      }
      if (!fromTitle && extraArtists.length) fromTitle = extraArtists[0];
    } else {
      const parts = song.split(DASH);
      if (parts.length >= 2) {
        const left = parts[0], right = parts.slice(1).join(' - ');
        const l = norm(left), r = norm(right);
        const leftHasFeat = FEAT.test(left);
        const rightHasFeat = FEAT.test(right);
        const leftHasSplit = splitArtists(left).length > 1;
        const rightHasSplit = splitArtists(right).length > 1;
        let leftIsArtist = false;
        if (ch) {
          if (l && (l.includes(firstCh) || firstCh.includes(norm(splitArtists(left)[0] || left)))) {
            leftIsArtist = true;
          } else if (r && (r.includes(firstCh) || firstCh.includes(norm(splitArtists(right)[0] || right)))) {
            leftIsArtist = false;
          } else if (/topic|vevo|records|music/i.test(artist || '')) {
            leftIsArtist = true;
          } else if (NOISE.test(right) || /^\d{4}$/.test(right.trim())) {
            leftIsArtist = false;
          } else if (NOISE.test(left)) {
            leftIsArtist = true;
          } else if (leftHasFeat || leftHasSplit) {
            leftIsArtist = true;
          } else if (rightHasFeat || rightHasSplit) {
            leftIsArtist = false;
          } else if (/youtube|soundcloud/i.test(channel)) {
            leftIsArtist = true;
          }
        } else {
          if (rightHasFeat || rightHasSplit) {
            leftIsArtist = false;
          } else if (leftHasFeat || leftHasSplit) {
            leftIsArtist = true;
          } else {
            leftIsArtist = true;
          }
        }
        if (leftIsArtist) {
          fromTitle = cleanArtist(left);
          song = right;
        } else if (NOISE.test(right)) {
          song = left;
        } else {
          fromTitle = cleanArtist(right);
          song = left;
        }
      }
    }
    const titles = uniq([cleanTitle(song), cleanTitle(song, true)]);
    const lead = fromTitle || channel;
    const spaced = (n) => (n && !/\s/.test(n) ? n.replace(/([a-z])([A-Z])/g, '$1 $2') : '');
    const artists = uniq([lead, ...extraArtists, splitArtists(lead)[0], channel, splitArtists(channel)[0], spaced(lead), spaced(channel)].filter(Boolean));
    return { titles, artists };
  }

  function tokens(s) { return new Set(norm(s).split(' ').filter(Boolean)); }
  function overlap(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((t) => { if (B.has(t)) n++; });
    return n / Math.min(A.size, B.size);
  }

  // lrclib search results -> the best one for this song, or null when nothing really matches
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
      const a = Math.max(0, ...want.artists.map((w) => overlap(w, item.artistName)));
      const d = duration > 0 && item.duration > 0 ? Math.abs(item.duration - duration) : null;
      if (t < 0.6) continue;
      if (a < 0.5 && !(d !== null && d <= 3)) continue;
      let score = t * 3 + a * 2 + (item.syncedLyrics ? 1 : 0);
      if (d !== null) score += d <= 2 ? 1.5 : d <= 8 ? 0.5 : -1;
      if (score > bestScore) { best = item; bestScore = score; }
    }
    return best;
  }

  const api = { parseForLyrics, pickBest, cleanTitle, cleanArtist, splitArtists, norm };
  if (typeof module !== 'undefined') module.exports = api;
  else window.EclipseLyricsMatch = api; // the page uses it to show clean song names (Encore)
})();
