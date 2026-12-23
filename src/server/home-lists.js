'use strict';
// The song lists behind Home's mood chips and big cards. Each is one or more playlists YouTube Music's own editors
// (or its charts) keep up to date, so every entry is a real video id that plays without another search.
// Pure: server.js passes in the function that reads a playlist page.

const LIST_SIZE = 50;

const HOME_LISTS = {
  trending: { title: 'Global Hot 50', playlists: ['PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i'] },
  hits: { title: "Today's Hits", playlists: ['RDCLAK5uy_mvPJO7smbmUuPjfFs5gEW0e0sIAJ1ngDo'] },
  lofi: { title: 'Deep Focus & Lo-Fi', playlists: ['RDCLAK5uy_kb7EBi6y3GrtJri4_ZH56Ms786DFEimbM', 'RDCLAK5uy_nZJzoZEBYRptA2XXskbxGTvKkevapT_F4'] },
  relax: { title: 'Relax', playlists: ['RDCLAK5uy_np_soSTj6w3-N7Dh_xmdDpQINJ8LsVpa8', 'RDCLAK5uy_mSaYvcoVvag_GrAc593WX3MoxTLvUXYT8'] },
  workout: { title: 'Workout', playlists: ['RDCLAK5uy_mVJ3RRi_YBfUJnZnQxLAedQQcXHujbUcg', 'RDCLAK5uy_mcd5hbKGTuwPRREfC4-0foufnfjx90hrg'] },
  focus: { title: 'Focus', playlists: ['RDCLAK5uy_nZJzoZEBYRptA2XXskbxGTvKkevapT_F4', 'RDCLAK5uy_mPolD_J22gS1SKxufARWcTZd1UrAH_0ZI'] },
  energy: { title: 'Energy', playlists: ['RDCLAK5uy_kPqJ_FiGk-lbXtgM4IF42uokskSJZiVTI', 'RDCLAK5uy_lFlKms7Zm3D734_wJr1p7ErNkAivAHGVs'] },
  party: { title: 'Party', playlists: ['RDCLAK5uy_mkXiaMATud8GJQ3aX7f0nCeCqvehA9wTQ', 'RDCLAK5uy_nfs_t4FUu00E5ED6lveEBBX1VMYe1mFjk'] }
};

// one song of each playlist in turn, each song once; a single chart keeps its own order
function mergeLists(lists, max = LIST_SIZE) {
  const out = [];
  const seen = new Set();
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const t = list[i];
      if (!t || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(t);
      if (out.length >= max) return out;
    }
  }
  return out;
}

// readPlaylist(id) -> its songs; a playlist that cannot be read is left out, all of them failing is an error
async function buildHomeList(name, readPlaylist) {
  const def = Object.prototype.hasOwnProperty.call(HOME_LISTS, name) ? HOME_LISTS[name] : null;
  if (!def) return null;
  const answers = await Promise.allSettled(def.playlists.map((id) => readPlaylist(id)));
  const tracks = mergeLists(answers.map((a) => (a.status === 'fulfilled' && Array.isArray(a.value) ? a.value : [])));
  if (!tracks.length) {
    const failed = answers.find((a) => a.status === 'rejected');
    throw (failed && failed.reason) || new Error('This list is empty right now');
  }
  return { title: def.title, tracks };
}

module.exports = { HOME_LISTS, LIST_SIZE, mergeLists, buildHomeList };
