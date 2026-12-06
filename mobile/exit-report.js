// Reads abnormal process exit reports on Android 11+ and stores formatted lines for Settings copy.
const { Capacitor, registerPlugin } = require('@capacitor/core');
const { filterNewExitReports, formatExitReport } = require('./exit-report-core');

const KEY_LOG = 'eclipse_exit_reports';

module.exports = function exitReport() {
  if (Capacitor.getPlatform() !== 'android') return;
  const plugin = registerPlugin('ExitReport');
  plugin.consumeExitReports().then((res) => {
    const raw = res && Array.isArray(res.reports) ? res.reports : [];
    const { items } = filterNewExitReports(raw, 0);
    if (!items.length) return;
    const lines = items.map(formatExitReport).filter(Boolean);
    for (const line of lines) console.warn('[ExitReport]', line);
    try {
      const prev = JSON.parse(localStorage.getItem(KEY_LOG) || '[]');
      const merged = [...lines, ...(Array.isArray(prev) ? prev : [])].slice(0, 20);
      localStorage.setItem(KEY_LOG, JSON.stringify(merged));
    } catch {}
  }).catch(() => {});
};
