'use strict';
// Which of the songs found for a music video is the recording heard in it. The longest one used to win, so a concert
// edition, a remix credited to six people, or a cover by "The Retro Weeknd" could play instead of the song.
// In doubt none is picked: the video's own sound plays, which is always the right recording.

const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[đĐ]/g, 'd').toLowerCase();
const words = (x) => fold(x).replace(/['’`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// another performance or treatment of the song; looked for in what stands beside the name, and in the album
const OTHER_TAKE = new RegExp('(?:^| )(?:live|live ?show|living room|concert|unplugged|acoustic|remix(?:es|ed)?|mashup|medley|karaoke|instrumental|'
  + 'covers?|tribute|sessions?|tour|festival|rehearsal|demo|lo ?fi|sped up|speed up|slowed|nightcore|vina ?house|8d|orchestral?|symphon(?:y|ic)|philharmonic|'
  + 'techno|hardstyle|drill|dubstep|phonk|trap|house|ballad|bolero|ringtone|workout|piano|guitar|reimagined|re ?recorded|made famous|in the style of|originally performed|truc tiep|hoa tau|nhac song|dem nhac|minishow)(?= |$)');
// the same in Chinese, Japanese and Korean: "重生版" is a release, "完整版" (complete) and "原版" (original) are not
const CJK_TAKE = /(?<!完整|原|正式|专辑|專輯|單曲|单曲)版|现场|現場|翻唱|伴奏|演唱會|演唱会|ライブ|カバー|弾き語り|ピアノ|버전|라이브|커버/;
// an album is named more freely ("The ReVe Festival: Finale"): only the words that leave no doubt
const OTHER_ALBUM = /(?:^| )(?:live|live ?show|concert|unplugged|acoustic|remix(?:es|ed)?|karaoke|instrumentals?|covers?|tribute|lo ?fi|sped up|slowed|nightcore|vina ?house|truc tiep|hoa tau)(?= |$)/;
// "(... Version / Edition / Mix)" is another release, unless it only says that this is the ordinary one
const RELEASE = /^(?:versions?|ver|edition|mix|edit|take|cut|vip|rework|bootleg|flip)$/;
const ORDINARY = /^(?:versions?|ver|edition|mix|edit|take|cut|official|original|album|single|studio|main|standard|deluxe|explicit|clean|audio|video|music|mv|m|v|lyrics?|visuali[sz]er|remaster(?:ed)?|hd|hq|uhd|4k|full|song|the|a|of|from|ost|soundtrack|and|\d{4})$/;

// the pieces of a title beside its name: brackets, and what follows " - " or " | ", without guests and producers
function sideParts(title) {
  const parts = [];
  const rest = String(title || '').replace(/[(\[【「『〈《]([^)\]】」』〉》]*)[)\]】」』〉》]/g, (_, x) => { parts.push(x); return ' '; });
  parts.push(...rest.split(/\s[-–—|~]\s/).slice(1));
  return parts.map((p) => p.replace(/(?:^|\s)(?:feat|ft|featuring|prod|produced|with)\b.*$/i, '')).map(words).filter((w) => w.length);
}

// "Taylor's Version", "Version 2"; not "Diamond Cut Diamond"
const isRelease = (part) => RELEASE.test(part.filter((w) => !/^\d+$/.test(w)).pop() || '') || /^(?:version|ver)$/.test(part[0]);

function otherRelease(song, asked) {
  const known = new Set(words(asked));
  const askedPlain = !words(asked).some((w) => RELEASE.test(w));
  if (CJK_TAKE.test(sideParts(song.title).flat().join(' ')) && !CJK_TAKE.test(asked)) return true;
  for (const part of sideParts(song.title)) {
    const news = part.filter((w) => !known.has(w));
    if (OTHER_TAKE.test(part.join(' ')) && news.length) return true;
    // "(G.E.M. Version)": her name stands in the title of the video, the release does not
    if (isRelease(part) && (askedPlain ? part : news).some((w) => !ORDINARY.test(w))) return true;
  }
  const album = words(song.album).filter((w) => !known.has(w)).join(' ');
  // "ICM Collection (Version 2)": songs made anew, under their plain names
  return OTHER_ALBUM.test(album) || /(?:^| )(?:version|ver) \d{1,2}(?= |$)/.test(album);
}
// the video names a release ("Taylor's Version") that the song does not
function missesRelease(song, asked) {
  const has = new Set(words(`${song.title} ${song.album || ''}`));
  return sideParts(asked).some((part) => isRelease(part) && part.some((w) => !ORDINARY.test(w) && !has.has(w)));
}

const SPLIT = /\s*(?:,|;|\/|&|\+|\s-\s|\s(?:x|và|and|feat\.?|ft\.?|with)\s)\s*/i;
// 0: the first artist credited is one the video names; 1: only the second or third is; -1: somebody else's recording
function artistTier(credit, named) {
  const text = ` ${words(named).join(' ')} `, glued = text.replace(/ /g, '');
  const isNamed = (name) => {
    const w = words(name);
    if (w.length > 1 && /^(?:idol|official|band|singer)$/.test(w[w.length - 1])) w.pop(); // "Trung Quân Idol"
    if (!w.length) return false;
    const c = w.join('');
    return text.includes(` ${w.join(' ')} `) || (c.length >= 5 && glued.includes(c));
  };
  if (isNamed(credit)) return 0;
  const names = String(credit || '').split(SPLIT).filter((n) => words(n).length);
  if (names.length && isNamed(names[0])) return 0;
  return names.slice(1, 3).some(isNamed) && names.length <= 4 ? 1 : -1;
}

// how many of the artists the video names are credited: "Sóng Gió" by ICM alone is not the one ICM sings with Jack
function credited(song, named) {
  const names = `${song.artist || ''}, ${(/\b(?:feat|ft)\.?\s+([^)\]]+)/i.exec(song.title || '') || [])[1] || ''}`.split(SPLIT);
  return new Set(names.filter((n) => words(n).length && artistTier(n, named) === 0).map((n) => words(n).join(''))).size;
}

/**
 * songs: search results in the order of the search, already checked for name and length.
 * asked: title of the video; named: everything that names its artists (title, channel, official credits).
 */
function pickOfficialAudio(songs, { asked, named }) {
  const fit = [];
  songs.forEach((song, at) => {
    const tier = song.artist ? artistTier(song.artist, named) : 0; // no artist: checked by the caller
    if (tier < 0 || otherRelease(song, asked) || missesRelease(song, asked)) return;
    fit.push({ song, tier, at, who: credited(song, named), length: Number(song.duration) || 0 });
  });
  if (!fit.length) return null;
  const best = Math.min(...fit.map((f) => f.tier));
  const near = fit.filter((f) => f.tier === best);
  const most = Math.max(...near.map((f) => f.who));
  const top = near.filter((f) => f.who === most);
  // the original comes out again on albums and collections with the same length; a take nobody labelled stands alone
  const same = (f) => top.filter((o) => Math.abs(o.length - f.length) <= 3).length;
  const first = top[0];
  const usual = same(first) === 1 ? top.find((f) => same(f) >= 2) : null;
  return (usual || first).song;
}

module.exports = { pickOfficialAudio, otherRelease, missesRelease, artistTier };
