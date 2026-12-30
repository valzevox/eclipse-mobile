// The "New" labels: each one stays until its feature is touched once, then it is gone for good on this device.
// A label carries data-new="its-name". A tap anywhere in the row, tile or section it belongs to counts. A feature
// that is new later gets a name of its own, so it shows up again only for that one. The label is hidden with a style
// rule, so a list that is drawn again needs nothing. The top part has no DOM: test/new-labels.test.js runs it.
(function (root) {
  'use strict';
  const KEY = 'eclipse_new_seen';
  const NAME = /^[a-z0-9-]+$/;
  // what belongs to a label, the closest one wins
  const AREAS = '.setting-item, .audio-tab, .cpm-service-btn, #section-quick-resume, #search-suggest, .settings-section';

  function readSeen(text) {
    try {
      const list = JSON.parse(text || '[]');
      return Array.isArray(list) ? [...new Set(list.filter((n) => typeof n === 'string' && NAME.test(n)))] : [];
    } catch (e) { return []; }
  }

  const rules = (names) => (names.length ? `${names.map((n) => `[data-new="${n}"]`).join(',')}{display:none!important}` : '');

  // the names of the labels a tap on this element uses up: those of the areas around it, never of a row inside one
  function touched(target) {
    const names = [];
    for (let area = target && target.closest && target.closest(AREAS); area; area = area.parentElement && area.parentElement.closest(AREAS)) {
      for (const label of area.querySelectorAll('[data-new]')) {
        if (label.closest(AREAS) === area) names.push(label.getAttribute('data-new'));
      }
    }
    return names.filter((n) => NAME.test(n));
  }

  const core = { readSeen, rules, touched, AREAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document === 'undefined') return;

  const read = () => { try { return readSeen(localStorage.getItem(KEY)); } catch (e) { return []; } };
  let seen = read();
  const style = document.createElement('style');
  style.id = 'new-labels-seen';
  style.textContent = rules(seen);
  document.head.appendChild(style);

  // before the feature's own handler, which may draw the row again or stop the event
  root.addEventListener('click', (e) => {
    const fresh = touched(e.target).filter((n) => !seen.includes(n));
    if (!fresh.length) return;
    seen = [...new Set([...read(), ...seen, ...fresh])];
    style.textContent = rules(seen);
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch (err) {}
  }, true);
})(typeof window !== 'undefined' ? window : globalThis);
