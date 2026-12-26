// Home's suggestions ask two services about dozens of artists at once when the app opens. The phone answers only so many
// requests at a time, so whatever the user tapped meanwhile waited behind them (a YouTube search: 12 s instead of 1).
// Those two get a lane of their own, a few at a time; every other request goes straight out.
// Run by test/fetch-lanes.test.js.
'use strict';

const BACKGROUND = /^https?:\/\/(?:api\.deezer\.com|ws\.audioscrobbler\.com)\//i;

function createLanes(limit = 4) {
  const waiting = [];
  let running = 0;
  const next = () => {
    while (running < limit && waiting.length) {
      const job = waiting.shift();
      if (job.signal && job.signal.aborted) { job.no(job.signal.reason || new Error('aborted')); continue; }
      running++;
      Promise.resolve().then(job.run).then(job.yes, job.no).finally(() => { running--; next(); });
    }
  };
  return (url, run, signal) => {
    if (!BACKGROUND.test(url)) return run();
    return new Promise((yes, no) => { waiting.push({ run, yes, no, signal }); next(); });
  };
}

module.exports = { createLanes };
