// The songs that are on the phone already, for My files: Android's own media list (PhoneSongs.java), on iPhone what was put
// into Eclipse's folder in the Files app. Nothing is copied: the files stay where they are and are played from there.
const AUDIO = /\.(mp3|m4a|flac|wav|aac|ogg|oga|opus|wma|aif|aiff|alac)$/i;
const MIN_SECONDS = 60;
// folders of recorders, calls, chat apps and system sounds; and Eclipse's own downloads, which have a list of their own
const NOT_MUSIC_DIR = /\/(recordings?|sound ?recorder|voice ?recorder|call ?recordings?|callrecord\w*|voice ?notes?|ringtones?|notifications?|alarms?|ui|whatsapp[^/]*|telegram audio|zalo[^/]*|messenger|viber|ghi ?am|audiobooks?)\//i;
const OWN_DIR = /\/(music|documents)\/eclipse\//i;
const NOT_MUSIC_NAME = /^(ptt|aud|rec|recording|voice|call|new recording|ghi ?am|cuoc ?goi)[ _-]?\d/i;

const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd').replace(/\u0110/g, 'D');

// pure: a song, or a recording, a message, a sound of the phone?
function isSong(f) {
  if (!f || !f.uri || !AUDIO.test(f.name || '')) return false;
  const dir = plain(f.path);
  if (NOT_MUSIC_DIR.test(dir) || OWN_DIR.test(dir) || NOT_MUSIC_NAME.test(plain(f.name))) return false;
  // Android gives every file it can play a length; iPhone gives none, and 700 kB is under a minute of music
  return f.duration > 0 ? f.duration >= MIN_SECONDS : !f.uri.startsWith('content:') && f.size > 700000;
}

function toItem(f, sha1) {
  const name = f.name.replace(/\.[^.]+$/, '');
  return {
    id: 'local_' + sha1(f.name + f.size).slice(0, 12), // the same as for a file added by hand (electron-api.js): one song, one row
    uri: f.uri, ext: f.name.split('.').pop().toLowerCase(), name,
    // without tags Android gives the file's name as the title: then the name is read (artist - title)
    title: f.title && f.title !== name && f.title !== f.name ? f.title : '',
    artist: f.artist || '', album: f.album || '', duration: Math.round(f.duration || 0), addedAt: f.addedAt || Date.now(),
  };
}

function createPhoneSongs({ platform, plugin, Filesystem, Directory, sha1, convert }) {
  async function iosFiles(path, depth, out) {
    let files = [];
    try { files = (await Filesystem.readdir({ path, directory: Directory.Documents })).files; } catch (e) { if (!path) throw e; return out; }
    for (const f of files) {
      if (out.length >= 5000) break;
      if (f.type === 'directory') {
        // Eclipse/ holds the app's own files
        if (depth < 4 && !f.name.startsWith('.') && !(path === '' && f.name === 'Eclipse')) await iosFiles(path ? `${path}/${f.name}` : f.name, depth + 1, out);
      } else out.push({ uri: f.uri, name: f.name, path: `/${path}/`, size: f.size, addedAt: f.ctime || f.mtime });
    }
    return out;
  }
  const items = (files) => { const seen = new Set(); return files.filter(isSong).map((f) => toItem(f, sha1)).filter((i) => !seen.has(i.id) && seen.add(i.id)); };
  return {
    platform,
    // { allowed, items }: allowed is false until the phone may be read (Android)
    async scan(ask) {
      if (platform === 'ios') return { allowed: true, items: items(await iosFiles('', 0, [])) };
      const r = await plugin.phoneSongs({ ask: !!ask });
      return r.allowed ? { allowed: true, items: items(r.songs) } : { allowed: false, items: [] };
    },
    async cover(id, uri) {
      if (platform !== 'android') return '';
      const r = await plugin.phoneSongCover({ id, uri }).catch(() => null);
      return r && r.path ? convert('file://' + r.path) : '';
    },
  };
}

module.exports = { createPhoneSongs, isSong, toItem };
