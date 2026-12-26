// Android app update: what the update dialog shows for a native updater state (pure, tested).
// States come from AppUpdater.java: idle | downloading | verifying | ready | failed, plus canInstall
// (the "Install unknown apps" permission).
(function (root) {
  function updateStep(st) {
    const s = st || {};
    const pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
    if (s.state === 'downloading') {
      return { step: 'downloading', button: 'In the background', busy: true, percent: pct,
        text: 'Downloading the update… You can close this box, the music plays on.' };
    }
    if (s.state === 'verifying') {
      return { step: 'verifying', button: 'Checking…', busy: true, percent: 100, text: 'Checking the file…' };
    }
    if (s.state === 'ready') {
      if (!s.canInstall) {
        return { step: 'permission', button: 'Allow', busy: false, percent: 100,
          text: 'Downloaded. Let Eclipse “Install unknown apps”, then come back to install it.' };
      }
      return { step: 'install', button: 'Install now', busy: false, percent: 100,
        text: 'Downloaded and checked. Press Install now to update.' };
    }
    if (!s.canInstall) {
      return { step: 'permission', button: 'Allow', busy: false, percent: 0,
        text: 'Android needs you to let Eclipse “Install unknown apps”. Turn it on and come back: the download starts by itself.' };
    }
    if (s.state === 'failed') {
      return { step: 'download', button: 'Try again', busy: false, percent: 0,
        text: s.error ? 'The download failed ({0}). Press Try again.' : 'The download failed. Press Try again.', arg: s.error || '' };
    }
    return { step: 'download', button: 'Update', busy: false, percent: 0, text: '' };
  }
  const api = { updateStep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EclipseUpdateFlow = api;
})(typeof window !== 'undefined' ? window : globalThis);
