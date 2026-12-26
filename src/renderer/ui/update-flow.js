// Android app update: what the update dialog shows for a native updater state (pure, tested).
// States come from AppUpdater.java: idle | downloading | verifying | ready | failed, plus canInstall
// (the "Install unknown apps" permission).
(function (root) {
  function updateStep(st) {
    const s = st || {};
    const pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
    if (s.state === 'downloading') {
      return { step: 'downloading', button: 'Tải ngầm', busy: true, percent: pct,
        text: 'Đang tải bản cập nhật… Bạn có thể đóng hộp này, nhạc vẫn phát.' };
    }
    if (s.state === 'verifying') {
      return { step: 'verifying', button: 'Đang kiểm tra…', busy: true, percent: 100, text: 'Đang kiểm tra tệp cài đặt…' };
    }
    if (s.state === 'ready') {
      if (!s.canInstall) {
        return { step: 'permission', button: 'Cấp quyền', busy: false, percent: 100,
          text: 'Đã tải xong. Hãy cho phép Eclipse "Cài ứng dụng không rõ nguồn", rồi quay lại để cài.' };
      }
      return { step: 'install', button: 'Cài đặt ngay', busy: false, percent: 100,
        text: 'Đã tải và kiểm tra xong. Bấm Cài đặt ngay để cập nhật.' };
    }
    if (!s.canInstall) {
      return { step: 'permission', button: 'Cấp quyền', busy: false, percent: 0,
        text: 'Android cần bạn cho phép Eclipse "Cài ứng dụng không rõ nguồn" để cài bản mới. Bật quyền rồi quay lại, việc tải sẽ tự bắt đầu.' };
    }
    if (s.state === 'failed') {
      return { step: 'download', button: 'Thử lại', busy: false, percent: 0,
        text: 'Tải không thành công' + (s.error ? ' (' + s.error + ')' : '') + '. Bấm Thử lại.' };
    }
    return { step: 'download', button: 'Cập nhật', busy: false, percent: 0, text: '' };
  }
  const api = { updateStep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EclipseUpdateFlow = api;
})(typeof window !== 'undefined' ? window : globalThis);
