'use strict';
// The songs in My files (library index): files added by hand live in the library folder ("file"), songs found on the phone
// stay where they are ("uri"). Also: which song of the music service such a file is, for its cover, Canvas and video.
const { otherRelease, missesRelease, pickOfficialAudio } = require('./audio-match-pick');

const ID = /^local_[a-f0-9]{12}$/;
const YT_ID = /^[\w-]{11}$/;
const str = (x, n = 300) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const unknown = (a) => !a || /^(unknown artist|unknown|various artists)$/i.test(a);

// "03. Artist - Title (128kbps)" -> { artist, title }
function nameParts(rawName) {
  const raw = str(rawName);
  let name = raw.replace(/_/g, ' ').replace(/[\s([-]*\b(?:128|192|256|320)\s?k(?:bps)?\b[)\]]?/gi, '').replace(/\s+/g, ' ').trim();
  name = name.replace(/^\d{1,3}(?:[.\s-]+)\s*(?=\S)/, '').trim() || raw || 'Untitled';
  const dash = name.indexOf(' - ');
  if (dash < 0) return { artist: 'Unknown artist', title: name };
  return { artist: name.slice(0, dash).trim() || 'Unknown artist', title: name.slice(dash + 3).trim() || name };
}

// Tags copied from the file's name ("02. MONO - Waiting For You (320kbps)") are read like one. Only when it is plain that
// they were: the singer stands in the title too, or a track number or bit rate does and no singer is given
function tidyTags(title, artist) {
  const p = nameParts(title);
  if (unknown(p.artist)) return { title, artist };
  const copied = /^\d{1,3}[.\s-]+\S/.test(title) || /\b(?:128|192|256|320)\s?k(?:bps)?\b/i.test(title);
  if (unknown(artist) ? copied : fold(p.artist) === fold(artist)) return { title: p.title, artist: unknown(artist) ? p.artist : artist };
  return { title, artist };
}

// what the phone has now, put into the index. Songs that are gone stay known (a playlist may hold them) but unlisted
function mergeFound(index, items) {
  let added = 0;
  const seen = new Set();
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || !ID.test(it.id) || !/^(content:\/\/media\/|file:\/\/\/)/.test(it.uri || '')) continue;
    seen.add(it.id);
    const old = Object.prototype.hasOwnProperty.call(index, it.id) ? index[it.id] : null;
    if (old && old.file) continue; // added by hand before: that copy stays
    if (old) { old.uri = it.uri; delete old.gone; if (!old.duration && it.duration) old.duration = it.duration; Object.assign(old, tidyTags(old.title, old.artist)); continue; }
    const byName = nameParts(it.name);
    index[it.id] = {
      id: it.id, uri: it.uri, ext: str(it.ext, 8),
      ...tidyTags(str(it.title) || byName.title, unknown(str(it.artist)) ? byName.artist : str(it.artist)), album: str(it.album),
      duration: Number(it.duration) || 0, addedAt: Number(it.addedAt) || Date.now(),
    };
    added++;
  }
  for (const x of Object.values(index)) if (x.uri && !seen.has(x.id)) x.gone = true;
  return added;
}

const listed = (x) => !x.gone && !x.hidden;
const removed = (index) => Object.values(index).filter((x) => x.hidden && !x.gone);
const restore = (index) => removed(index).map((x) => delete x.hidden).length;

// a match sent by the page (chosen by hand), checked
function cleanMatch(m) {
  if (!m || !YT_ID.test(m.id || '') || !str(m.title)) return null;
  return { id: m.id, title: str(m.title), artist: str(m.artist), duration: Number(m.duration) || 0, thumbnail: /^https:\/\//.test(m.thumbnail || '') ? str(m.thumbnail, 600) : '' };
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// the song this file is, or null: a wrong video is worse than none, so name, artist and length all have to fit
function pickForFile(songs, item, asked, strict) {
  const length = Number(item.duration) || 0;
  if (!length) return null;
  const video = /\b(mv|m\/v|official video|music video)\b/i.test(item.title); // the sound of a video: its scenes make it longer
  const fits = (s, most) => { const d = length - (Number(s.duration) || 0); return Math.abs(d) <= most || (video && d > 0 && d <= 90); };
  const plain = (songs || []).filter((s) => s && YT_ID.test(s.id || '') && !s.isVideo && !otherRelease(s, item.title) && !missesRelease(s, item.title));
  if (unknown(asked.artist)) {
    const same = plain.filter((s) => fold(s.title) === fold(asked.title) && fits(s, 2));
    return same.length && new Set(same.map((s) => fold(s.artist))).size === 1 ? same[0] : null;
  }
  const valid = plain.filter((s) => fits(s, 7) && strict(asked.title, asked.artist, s.title || '', s.artist || ''));
  return valid.length ? pickOfficialAudio(valid, { asked: item.title, named: `${item.title} | ${asked.artist}` }) : null;
}

// throws when the search gave no answer, so that is not kept as "no match"
async function findMatch(item, { search, parse, strict }) {
  const artist = unknown(item.artist) ? '' : item.artist;
  const p = parse(item.title, artist) || {};
  const titles = [...new Set([...(p.titles || []), item.title].filter(Boolean))].slice(0, 2);
  const by = [...new Set([artist, ...(p.artists || [])].filter(Boolean))][0] || '';
  for (const title of titles) {
    const hit = pickForFile(await search(`${title} ${by}`.trim()), item, { title, artist: by }, strict);
    if (hit) return cleanMatch(hit);
  }
  return null;
}

module.exports = { nameParts, mergeFound, listed, removed, restore, cleanMatch, pickForFile, findMatch };
