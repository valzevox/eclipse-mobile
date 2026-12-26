// Moved out of app.js (DOMContentLoaded closure) on 2026-12-22. Top-level functions only:
// wire*() functions are called from app.js at the spot the code used to be. Shared values: app-state.js.

function wireBtnRestartSync() {
  if (el.btnRestartSync) el.btnRestartSync.addEventListener('click', restartSync);
  if (el.btnSaveSync) el.btnSaveSync.addEventListener('click', saveSyncAndExit);
}

function wireTvkVolumeSlider() {
  if (el.tvkVolumeSlider) {
    el.tvkVolumeSlider.addEventListener('input', (e) => setVolumeFromSlider(e.currentTarget));
  }
}

const syncFpsBtns = () => {
  const cur = localStorage.getItem('eclipse_fps_cap') || '0';
  fpsBtns.forEach(b => b.classList.toggle('active', b.dataset.fpsCap === cur));
};

const syncBatterySaver = () => {
  const next = !!(batteryRef && batteryRef.charging === false && batterySaverWanted());
  if (next === batterySaver) return;
  batterySaver = next;
  applyPerfMode(storedPerfMode());
};
