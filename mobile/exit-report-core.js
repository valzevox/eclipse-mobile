// Pure exit-report filtering and formatting logic (no DOM/storage/Capacitor).
const ABNORMAL_REASONS = new Set([
  'CRASH',
  'CRASH_NATIVE',
  'ANR',
  'LOW_MEMORY',
  'EXCESSIVE_RESOURCE_USAGE',
  'OTHER',
]);

function filterNewExitReports(reports, lastSeenTs) {
  const cutoff = Number.isFinite(lastSeenTs) ? lastSeenTs : 0;
  if (!Array.isArray(reports)) return { items: [], latestTs: cutoff };
  const items = reports
    .filter((r) => r && typeof r === 'object' && ABNORMAL_REASONS.has(r.reason) && Number(r.timestamp) > cutoff)
    .sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
  const latestTs = items.length ? Math.max(cutoff, Number(items[0].timestamp)) : cutoff;
  return { items, latestTs };
}

function formatExitReport(report) {
  if (!report || typeof report !== 'object') return '';
  const ts = Number.isFinite(report.timestamp) ? new Date(report.timestamp).toISOString() : 'unknown-time';
  const reason = report.reason || 'UNKNOWN';
  const status = Number.isFinite(report.status) ? `status=${report.status}` : 'status=?';
  const desc = report.description ? ` ${String(report.description).trim()}` : '';
  return `[${ts}] ${reason} (${status})${desc}`;
}

module.exports = {
  ABNORMAL_REASONS,
  filterNewExitReports,
  formatExitReport,
};
