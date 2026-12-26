// iPhone: YouTube songs arrive as raw AAC and are kept as .m4a (aac-mp4.js), so the player knows the exact time.
// Songs saved as .aac before that are repacked when they are played. Should this phone refuse such files (two different
// songs), new ones are saved as plain .aac again, as before.
const { createPacker } = require('./aac-mp4');

const REFUSED = 'eclipse_m4a_refused';
const SONG = /\/tracks\/([\w-]+)\.m4a(?:[?#]|$)/;

function createAacPack({ storage, fs, store, readFile, warn = () => {} }) {
  const refusedIds = () => { try { const x = JSON.parse(storage.getItem(REFUSED) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
  const on = () => refusedIds().length < 2;
  const running = new Map();

  async function repack(vpath) {
    const out = vpath.replace(/\.aac$/i, '.m4a');
    const bytes = await readFile(vpath);
    const packer = createPacker();
    const parts = [packer.push(bytes), packer.end()];
    const all = new Uint8Array(parts[0].length + parts[1].length);
    all.set(parts[0]);
    all.set(parts[1], parts[0].length);
    await store.writeBytes(out, all);
    fs._register(out, all.length);
    try { fs.unlinkSync(vpath); } catch (e) { /* gone already */ }
    return out;
  }

  return {
    on,
    // the file to play for a song in the cache: itself, or its repacked copy
    async forPlaying(vpath) {
      if (!/\/tracks\/[^/]+\.aac$/i.test(vpath) || !on()) return vpath;
      if (!running.has(vpath)) running.set(vpath, repack(vpath).catch((e) => { warn(`kept as .aac: ${e.message}`); return vpath; }).finally(() => running.delete(vpath)));
      return running.get(vpath);
    },
    // an <audio> error: a packed song that will not decode is dropped, so that playing it again downloads it anew
    failed(src, code, dir) {
      const m = SONG.exec(src || '');
      // only YouTube songs are packed here (SoundCloud ids are numbers); code 3 / 4: could not be decoded
      if (!m || /^\d+$/.test(m[1]) || !(code === 3 || code === 4)) return false;
      const ids = refusedIds();
      if (!ids.includes(m[1])) { ids.push(m[1]); try { storage.setItem(REFUSED, JSON.stringify(ids.slice(-5))); } catch (e) { /* full */ } }
      try { fs.unlinkSync(`${dir}/${m[1]}.m4a`); } catch (e) { /* gone already */ }
      warn(`this phone refused ${m[1]}.m4a (${code})`);
      return true;
    },
  };
}

module.exports = { createAacPack };
