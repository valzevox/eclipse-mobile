// Eclipse's own island (IslandOverlay.java) is offered on phones whose own island does not show Eclipse. Pure part
// first, tested in test/own-island.test.js.
//  - vivo / iQOO: the Origin Island only lets in apps on the maker's list. Refused, or no island yet (before OriginOS 5).
//  - OPPO, OnePlus, realme and every other maker before Android 16: nothing there takes a song from any app.
//  - Samsung (Now Bar) and Xiaomi (Super Island) show the playback notification by themselves.
function wantsOwnIsland(st) {
  const s = st || {};
  if (!s.vendor || !(s.sdk >= 26)) return false;
  if (s.vendor === 'samsung' || s.vendor === 'xiaomi') return false;
  if (s.vendor === 'vivo') return !s.supported || !!s.refused;
  return !s.supported;
}

const MAKERS = { vivo: 'vivo', iqoo: 'iQOO', oplus: 'OPPO', xiaomi: 'Xiaomi', samsung: 'Samsung', honor: 'HONOR', huawei: 'HUAWEI', transsion: 'TECNO', meizu: 'Meizu',
  asus: 'ASUS', google: 'Google', motorola: 'Motorola', nothing: 'Nothing', sony: 'Sony', nokia: 'Nokia' };
// what the phone calls itself: "iQOO", "realme", "Infinix"...
function phoneName(st) {
  const s = st || {};
  const brand = String(s.brand || s.manufacturer || '').trim();
  if (!brand) return MAKERS[s.vendor] || '';
  return Object.values(MAKERS).find((m) => m.toLowerCase() === brand.toLowerCase()) || (/^[a-z]+$/.test(brand) && !/^(realme|vivo)$/.test(brand) ? brand[0].toUpperCase() + brand.slice(1) : brand);
}

const SEEN = 'eclipse_own_island_offer';

// one card with one button; asked once
function offer(status, overlay) {
  if (document.getElementById('own-island-offer')) return;
  const i18n = window.EclipseI18n || { T: (x) => x, Tf: (x, a) => x.replace('{0}', a), text: (el, t, a) => { el.textContent = t.replace('{0}', a); } };
  localStorage.setItem(SEEN, '1');
  const box = document.createElement('div');
  box.id = 'own-island-offer';
  box.className = 'own-island-offer';
  box.setAttribute('role', 'dialog');
  box.innerHTML = `<div class="oio-pill" aria-hidden="true"><span></span><i></i><i></i><i></i></div>
    <h3 data-i18n>See the song at the top of the screen</h3><p></p>
    <div class="oio-foot"><button type="button" class="oio-no" data-i18n>Not now</button><button type="button" class="oio-yes" data-i18n>Turn on</button></div>`;
  i18n.text(box.querySelector('p'), 'Your {0} phone keeps its own island for apps its maker chose. Eclipse has one that works here: allow “display over other apps” on the next screen, then come back.', phoneName(status) || 'Android');
  const close = () => box.remove();
  box.querySelector('.oio-no').addEventListener('click', close);
  box.querySelector('.oio-yes').addEventListener('click', () => {
    close();
    overlay.setEnabled(true);
    window.dispatchEvent(new Event('eclipse:overlay'));
    overlay.allowed().then((ok) => { if (!ok) overlay.allow(); });
  });
  document.body.appendChild(box);
}

// nothing else in the way: the splash, first-run questions, an update, any open dialog
const busy = () => document.hidden || !!document.querySelector('#splash, #eclipse-perm-intro, #eclipse-update-modal, #eclipse-move-offer, .modal-backdrop.visible');

// called when a song starts and when the phone refused Eclipse
function offerOwnIsland(island) {
  const chosen = localStorage.getItem('eclipse_di_overlay');
  if (chosen) return Promise.resolve(false);
  return Promise.all([island.status(), island.overlay.allowed()]).then(([st, allowed]) => {
    if (!wantsOwnIsland(st)) return false;
    // allowed already, nothing to ask
    if (allowed) { island.overlay.setEnabled(true); window.dispatchEvent(new Event('eclipse:overlay')); return true; }
    if (localStorage.getItem(SEEN)) return false;
    let tries = 0;
    const show = () => {
      if (localStorage.getItem(SEEN) || localStorage.getItem('eclipse_di_overlay')) return;
      if (busy()) { if (++tries < 60) setTimeout(show, 3000); return; }
      offer(st, island.overlay);
    };
    setTimeout(show, 2500);
    return true;
  });
}

module.exports = { wantsOwnIsland, phoneName, offerOwnIsland };
