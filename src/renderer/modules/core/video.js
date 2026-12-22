// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireElectronAPI4() {
  if (window.electronAPI && window.electronAPI.onWindowVisibility) window.electronAPI.onWindowVisibility(() => syncBgVideoPlayback());
}
