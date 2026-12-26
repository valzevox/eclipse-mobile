// The translator of the page (ui/i18n.js) as English, for functions cut out of the page.
const fill = (t, a) => String(t).replace(/\{(\d)\}/g, (_, i) => (a[i] != null ? String(a[i]) : ''));
const Tm = (t, ...a) => ({ i18n: String(t), args: a, toString() { return fill(this.i18n, this.args); } });
const Tf = (t, ...a) => fill(t, a);
const T = (t) => t;
const text = (el, t, ...a) => { if (el) el.textContent = t && t.i18n ? String(t) : fill(t, a); };
const attr = (el, n, t, ...a) => { if (el && el.setAttribute) el.setAttribute(n, fill(t, a)); };
const I18N = { lang: 'en', T, Tf, Tm, Th: Tf, text, attr };
module.exports = { I18N, T, Tf, Tm };
