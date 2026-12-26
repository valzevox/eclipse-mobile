const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ABNORMAL_REASONS,
  filterNewExitReports,
  formatExitReport,
} = require('../mobile/exit-report-core');

test('exports ABNORMAL_REASONS', () => {
  assert.ok(ABNORMAL_REASONS.has('CRASH'));
  assert.ok(ABNORMAL_REASONS.has('ANR'));
  assert.ok(!ABNORMAL_REASONS.has('EXIT_SELF'));
});

test('filterNewExitReports filters by lastSeenTs and abnormal reason', () => {
  const reports = [
    { timestamp: 1000, reason: 'CRASH', status: 1, description: 'NPE' },
    { timestamp: 2000, reason: 'EXIT_SELF', status: 0, description: 'normal' },
    { timestamp: 3000, reason: 'ANR', status: 0, description: 'main thread' },
    { timestamp: 2500, reason: 'CRASH_NATIVE', status: 11, description: 'SIGSEGV' },
  ];
  const { items, latestTs } = filterNewExitReports(reports, 1500);
  assert.equal(items.length, 2);
  assert.equal(items[0].timestamp, 3000);
  assert.equal(items[1].timestamp, 2500);
  assert.equal(latestTs, 3000);
});

test('formatExitReport formats timestamp, reason, status, and description', () => {
  const line = formatExitReport({ timestamp: 0, reason: 'CRASH', status: 1, description: 'boom' });
  assert.ok(line.includes('1970-01-01T00:00:00.000Z'));
  assert.ok(line.includes('CRASH'));
  assert.ok(line.includes('status=1'));
  assert.ok(line.includes('boom'));
});
