// modules/theme.js
// Theme engine: M3 palette from cover art, mesh gradient, accents, fonts, backgrounds, icon packs, banner effects.
// Loaded as a classic script before app.js; shares the page's global scope with it.

function injectM3Shapes() {
  const defs = document.getElementById('m3-dynamic-defs');
  if (!defs) return;

  const formulas = {
    'm3-cookie-4': (a) => 40 + 6 * Math.cos(4 * a),
                        'm3-diamond-puffy': (a) => 36 + 10 * Math.cos(4 * a),
                        'm3-flower': (a) => 28 + 18 * Math.abs(Math.cos(4 * a)),
                        'm3-poly-6': (a) => {
                          let t = a % (2 * Math.PI / 6);
                          if (t < 0) t += 2 * Math.PI / 6;
                          return 36 / Math.cos(t - Math.PI / 6);
                        },
                        'm3-leaf-4': (a) => 40 + 6 * Math.cos(4 * a)
  };

  let html = '';
  for (const [id, formula] of Object.entries(formulas)) {
    let path = '';
    const res = 120;
    for (let i = 0; i <= res; i++) {
      const angle = (i / res) * 2 * Math.PI;
      const r = formula(angle);
      const x = 0.5 + (r * Math.cos(angle)) / 100;
      const y = 0.5 + (r * Math.sin(angle)) / 100;
      path += `${i === 0 ? 'M' : 'L'} ${x.toFixed(4)},${y.toFixed(4)} `;
    }
    path += 'Z';
    html += `<clipPath id="${id}" clipPathUnits="objectBoundingBox"><path d="${path}" /></clipPath>`;
  }
  defs.insertAdjacentHTML('beforeend', html);
}

function applyScale(scalePercent) {
  const factor = (scalePercent / 100) * 0.90;
  document.documentElement.style.setProperty('--app-scale', factor.toString());
  if (window.electronAPI && window.electronAPI.setZoomFactor) {
    window.electronAPI.setZoomFactor(factor);
  } else {
    document.body.style.zoom = factor;
  }
}

function ensureSfFontLoaded() {
  if (!document.getElementById('font-sf-pro')) {
    const link = document.createElement('link');
    link.id = 'font-sf-pro';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.cdnfonts.com/css/sf-pro-display';
    document.head.appendChild(link);
  }
}

function applyFont(font) {
  const f = (typeof font === 'string' && font) ? font : (localStorage.getItem('eclipse_font') || 'google');
  if (typeof state !== 'undefined' && state) {
    state.eclipseFont = f;
  }
  if (f === 'sf') {
    ensureSfFontLoaded();
    document.documentElement.style.setProperty('--font-family', SF_FONT_STACK);
  } else if (f === 'system') {
    document.documentElement.style.setProperty('--font-family', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif');
  } else {
    document.documentElement.style.removeProperty('--font-family');
  }
  const fontOptGoogle = document.getElementById('font-opt-google');
  const fontOptSf = document.getElementById('font-opt-sf');
  const fontOptSystem = document.getElementById('font-opt-system');
  if (fontOptGoogle) fontOptGoogle.classList.toggle('active', f === 'google');
  if (fontOptSf) fontOptSf.classList.toggle('active', f === 'sf');
  if (fontOptSystem) fontOptSystem.classList.toggle('active', f === 'system');
}

function hexToRgb(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const num = parseInt(hex, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1); };
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

function getAdv(name, defaultVal = true) {
  const val = localStorage.getItem(`eclipse_adv_${name}`);
  if (val === null) return defaultVal;
  return val === 'true';
}

function setAdv(name, boolVal) {
  localStorage.setItem(`eclipse_adv_${name}`, boolVal ? 'true' : 'false');
}

// off or on as chosen in Settings; never chosen: the system's "Reduce motion" (from Eclipse 43.2)
function systemPrefersReducedMotion() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}

function applyReducedMotionSetting() {
  const reduced = getAdv('reduce_motion', systemPrefersReducedMotion());
  document.documentElement.classList.toggle('force-reduced-motion', reduced);
}

function generateM3Palette(hexColor, mode, intensity, brightness) {
  if (!hexColor) hexColor = '#6750A4';
  const rgb = hexToRgb(hexColor);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const h = hsl.h;
  const intensityFactor = (typeof intensity === 'number' ? intensity : 100) / 100;
  const root = document.documentElement;
  // Settings → "Apply intensity to background" (Eclipse 43): surfaces take on the accent as strongly as the
  // intensity slider says, instead of the faint tint they always have
  const tintSurfaces = getAdv('intensity_bg', false);
  const surfSat = (n, factor) => tintSurfaces ? Math.min(85, Math.round((hsl.s || 60) * factor * 2.4)) : Math.round(n * factor);

  const setToken = (prop, val) => {
    if (SURFACE_TOKENS.has(prop)) {
      root.style.setProperty(prop, tint(val, '--ui-alpha'));
      root.style.setProperty(`${prop}-solid`, val);
    } else if (TEXT_TOKENS.has(prop)) {
      root.style.setProperty(prop, tint(val, '--text-alpha'));
      root.style.setProperty(`${prop}-solid`, val);
    } else {
      root.style.setProperty(prop, val);
    }
  };

  const setSurfaceToken = (prop, val) => {
    root.style.setProperty(prop, tint(val, '--ui-alpha'));
    root.style.setProperty(`${prop}-solid`, val);
  };

  const styleKey = state.paletteStyle || 'classic';
  const style = PALETTE_STYLES[styleKey] || PALETTE_STYLES.classic;

  const hSec = (h + style.secHueShift) % 360;
  const hTert = (h + style.tertHueShift) % 360;

  const isMonochrome = intensityFactor < 0.08 || (styleKey === 'neutral' && intensityFactor < 0.05);
  const br = (typeof brightness === 'number' ? brightness : 50) / 100;

  if (mode === 'light') {
    const LB = (v) => Math.max(0, Math.min(100, Math.round(v + (br - 0.5) * 24)));
    if (isMonochrome) {
      setToken('--md-sys-color-primary', '#111111');
      setToken('--md-sys-color-on-primary', '#FFFFFF');
      setSurfaceToken('--md-sys-color-primary-container', hslToHex(0, 0, LB(90)));
      setToken('--md-sys-color-on-primary-container', '#111111');
      setToken('--md-sys-color-secondary', '#444444');
      setSurfaceToken('--md-sys-color-secondary-container', hslToHex(0, 0, LB(90)));
      setToken('--md-sys-color-on-secondary-container', '#111111');
      setToken('--md-sys-color-tertiary', '#444444');
      setSurfaceToken('--md-sys-color-tertiary-container', hslToHex(0, 0, LB(90)));
      setToken('--md-sys-color-background', hslToHex(0, 0, LB(99)));
      setToken('--md-sys-color-surface', hslToHex(0, 0, LB(98)));
      setToken('--md-sys-color-surface-dim', hslToHex(0, 0, LB(87)));
      setToken('--md-sys-color-surface-bright', hslToHex(0, 0, LB(98)));
      setToken('--md-sys-color-surface-container-lowest', hslToHex(0, 0, LB(100)));
      setToken('--md-sys-color-surface-container-low', hslToHex(0, 0, LB(96)));
      setToken('--md-sys-color-surface-container', hslToHex(0, 0, LB(94)));
      setToken('--md-sys-color-surface-container-high', hslToHex(0, 0, LB(92)));
      setToken('--md-sys-color-surface-container-highest', hslToHex(0, 0, LB(90)));
      setToken('--md-sys-color-on-surface', '#111111');
      setToken('--md-sys-color-on-surface-variant', '#444444');
      setToken('--md-sys-color-outline', '#777777');
      setSurfaceToken('--md-sys-color-outline-variant', '#CFCFCF');
      setToken('--md-sys-color-error', '#777777');
      setToken('--md-sys-color-on-error', '#FFFFFF');
    } else {
      const sat = Math.min(100, Math.round(48 * intensityFactor * style.priSatScale));
      const satHi = Math.min(100, Math.round(80 * intensityFactor * style.contSatScale));
      const satMed = Math.min(100, Math.round(55 * intensityFactor * style.priSatScale));
      const satLow = Math.min(100, Math.round(30 * intensityFactor * style.contSatScale));
      const satLow2 = Math.min(100, Math.round(20 * intensityFactor * style.contSatScale));
      const surfFactor = intensityFactor * style.surfSatScale;

      setToken('--md-sys-color-primary', hslToHex(h, sat, 40));
      setToken('--md-sys-color-on-primary', '#FEFBFF');
      setToken('--md-sys-color-primary-container', hslToHex(h, satHi, LB(90)));
      setToken('--md-sys-color-on-primary-container', hslToHex(h, satMed, 18));
      setToken('--md-sys-color-secondary', hslToHex(hSec, satLow, 45));
      setToken('--md-sys-color-secondary-container', hslToHex(hSec, satLow, LB(90)));
      setToken('--md-sys-color-on-secondary-container', hslToHex(hSec, satLow2, 15));
      setToken('--md-sys-color-tertiary', hslToHex(hTert, satLow, 45));
      setToken('--md-sys-color-tertiary-container', hslToHex(hTert, satLow, LB(90)));
      setToken('--md-sys-color-background', hslToHex(h, surfSat(5, surfFactor), LB(99)));
      setToken('--md-sys-color-surface', hslToHex(h, surfSat(6, surfFactor), LB(98)));
      setToken('--md-sys-color-surface-dim', hslToHex(h, surfSat(5, surfFactor), LB(87)));
      setToken('--md-sys-color-surface-bright', hslToHex(h, surfSat(6, surfFactor), LB(98)));
      setToken('--md-sys-color-surface-container-lowest', hslToHex(h, surfSat(4, surfFactor), LB(100)));
      setToken('--md-sys-color-surface-container-low', hslToHex(h, surfSat(5, surfFactor), LB(96)));
      setToken('--md-sys-color-surface-container', hslToHex(h, surfSat(6, surfFactor), LB(94)));
      setToken('--md-sys-color-surface-container-high', hslToHex(h, surfSat(5, surfFactor), LB(92)));
      setToken('--md-sys-color-surface-container-highest', hslToHex(h, surfSat(5, surfFactor), LB(90)));
      setToken('--md-sys-color-on-surface', '#1C1B1F');
      setToken('--md-sys-color-on-surface-variant', '#49454F');
      setToken('--md-sys-color-outline', '#79747E');
      setToken('--md-sys-color-outline-variant', '#CAC4D0');
    }
  } else {
    if (isMonochrome) {
      const B = (v) => Math.max(0, Math.min(100, Math.round(v * (br * 2))));
      setToken('--md-sys-color-primary', '#FFFFFF');
      setToken('--md-sys-color-on-primary', '#121212');
      setSurfaceToken('--md-sys-color-primary-container', hslToHex(0, 0, B(24)));
      setToken('--md-sys-color-on-primary-container', '#FFFFFF');
      setToken('--md-sys-color-secondary', '#D0D0D0');
      setSurfaceToken('--md-sys-color-secondary-container', hslToHex(0, 0, B(24)));
      setToken('--md-sys-color-on-secondary-container', '#FFFFFF');
      setToken('--md-sys-color-tertiary', '#D0D0D0');
      setSurfaceToken('--md-sys-color-tertiary-container', hslToHex(0, 0, B(24)));
      setToken('--md-sys-color-background', hslToHex(0, 0, B(7)));
      setToken('--md-sys-color-surface', hslToHex(0, 0, B(7)));
      setToken('--md-sys-color-surface-dim', hslToHex(0, 0, B(7)));
      setToken('--md-sys-color-surface-bright', hslToHex(0, 0, B(19)));
      setToken('--md-sys-color-surface-container-lowest', hslToHex(0, 0, B(5)));
      setToken('--md-sys-color-surface-container-low', hslToHex(0, 0, B(10)));
      setToken('--md-sys-color-surface-container', hslToHex(0, 0, B(13)));
      setToken('--md-sys-color-surface-container-high', hslToHex(0, 0, B(16)));
      setToken('--md-sys-color-surface-container-highest', hslToHex(0, 0, B(20)));
      setToken('--md-sys-color-on-surface', '#FFFFFF');
      setToken('--md-sys-color-on-surface-variant', '#CFCFCF');
      setToken('--md-sys-color-outline', '#8A8A8A');
      setSurfaceToken('--md-sys-color-outline-variant', '#3A3A3A');
      setToken('--md-sys-color-error', '#8A8A8A');
      setToken('--md-sys-color-on-error', '#121212');
    } else {
      const sat = Math.min(100, Math.round(60 * intensityFactor * style.priSatScale));
      const satHi = Math.min(100, Math.round(60 * intensityFactor * style.contSatScale));
      const satMed = Math.min(100, Math.round(50 * intensityFactor * style.priSatScale));
      const satLow = Math.min(100, Math.round(15 * intensityFactor * style.contSatScale));
      const satLow2 = Math.min(100, Math.round(30 * intensityFactor * style.contSatScale));
      const surfFactor = intensityFactor * style.surfSatScale;
      const priHex = hslToHex(h, sat, 75);
      const priRgb = hexToRgb(priHex);
      setToken('--md-sys-color-primary', priHex);
      setToken('--md-sys-color-on-primary', hslToHex(h, satMed, 20));
      setToken('--md-sys-color-primary-container', `rgba(${priRgb.r}, ${priRgb.g}, ${priRgb.b}, 0.18)`);
      setToken('--md-sys-color-on-primary-container', priHex);
      setToken('--md-sys-color-secondary', hslToHex(hSec, satLow2, 75));
      setToken('--md-sys-color-secondary-container', hslToHex(hSec, satLow, 22));
      setToken('--md-sys-color-on-secondary-container', hslToHex(hSec, satLow2, 85));
      setToken('--md-sys-color-tertiary', hslToHex(hTert, satLow2, 75));
      setToken('--md-sys-color-tertiary-container', hslToHex(hTert, satLow, 22));
      const B = (v) => Math.max(0, Math.min(100, Math.round(v * (br * 2))));
      setToken('--md-sys-color-background', hslToHex(h, surfSat(5, surfFactor), B(7)));
      setToken('--md-sys-color-surface', hslToHex(h, surfSat(6, surfFactor), B(8)));
      setToken('--md-sys-color-surface-dim', hslToHex(h, surfSat(5, surfFactor), B(7)));
      setToken('--md-sys-color-surface-bright', hslToHex(h, surfSat(4, surfFactor), B(24)));
      setToken('--md-sys-color-surface-container-lowest', hslToHex(h, surfSat(5, surfFactor), B(5)));
      setToken('--md-sys-color-surface-container-low', hslToHex(h, surfSat(5, surfFactor), B(10)));
      setToken('--md-sys-color-surface-container', hslToHex(h, surfSat(6, surfFactor), B(13)));
      setToken('--md-sys-color-surface-container-high', hslToHex(h, surfSat(5, surfFactor), B(16)));
      setToken('--md-sys-color-surface-container-highest', hslToHex(h, surfSat(5, surfFactor), B(20)));
      setToken('--md-sys-color-on-surface', '#e2e2e9');
      setToken('--md-sys-color-on-surface-variant', '#c4c6d0');
      setToken('--md-sys-color-outline', '#8e9099');
      setToken('--md-sys-color-outline-variant', '#282a33');
    }
  }
}

function extractDominantColor(imgSrc) {
  return new Promise((resolve) => {
    if (!imgSrc) return resolve('#6750A4');
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = 10;
      canvas.height = 10;
      ctx.drawImage(img, 0, 0, 10, 10);
      const data = ctx.getImageData(0, 0, 10, 10).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i]; g += data[i+1]; b += data[i+2];
      }
      const count = data.length / 4;
      r = Math.floor(r / count);
      g = Math.floor(g / count);
      b = Math.floor(b / count);
      const hex = '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
      resolve(hex);
    };
    img.onerror = () => resolve('#6750A4');
    img.src = imgSrc;
  });
}

function refreshCachedThemeColors() {
  const rootStyle = getComputedStyle(document.documentElement);
  cachedPrimaryColor = rootStyle.getPropertyValue('--md-sys-color-primary').trim() || '#6750A4';
  cachedDimColor = rootStyle.getPropertyValue('--md-sys-color-on-surface').trim() || '#E6E0E9';
  hasDrawnPausedFrame = false;
}

// drop the oldest entries of an in-memory cache past n, so long sessions don't grow without end
function capMap(m, n) { while (m.size > n) m.delete(m.keys().next().value); }

function analyzeCover(imgSrc) {
  return new Promise((resolve) => {
    if (!imgSrc) {
      return resolve({ accent: '#6750A4', accent2: '#9A82DB', luminance: 0.2, saturation: 0.5 });
    }
    if (coverAnalysisCache.has(imgSrc)) {
      const cached = coverAnalysisCache.get(imgSrc);
      coverAnalysisCache.delete(imgSrc);
      coverAnalysisCache.set(imgSrc, cached);
      return resolve(cached);
    }

    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 48;
        canvas.height = 48;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 48, 48);
        const data = ctx.getImageData(0, 0, 48, 48).data;

        let totalLuminance = 0;
        let nonGraySatSum = 0;
        let nonGraySatCount = 0;

        const bins = Array.from({ length: 24 }, (_, i) => ({
          idx: i,
          centerHue: (i + 0.5) * 15,
          weight: 0,
          rSum: 0,
          gSum: 0,
          bSum: 0,
          count: 0
        }));

        let fallbackR = 0, fallbackG = 0, fallbackB = 0;
        const totalPixels = data.length / 4;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          fallbackR += r;
          fallbackG += g;
          fallbackB += b;

          const rN = r / 255;
          const gN = g / 255;
          const bN = b / 255;

          const lum = 0.2126 * rN + 0.7152 * gN + 0.0722 * bN;
          totalLuminance += lum;

          const max = Math.max(rN, gN, bN);
          const min = Math.min(rN, gN, bN);
          const d = max - min;
          const l = (max + min) / 2;
          const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

          if (s >= 0.15) {
            nonGraySatSum += s;
            nonGraySatCount++;

            if (l >= 0.10 && l <= 0.90) {
              let hDeg = 0;
              if (d > 0) {
                if (max === rN) {
                  hDeg = ((gN - bN) / d + (gN < bN ? 6 : 0)) * 60;
                } else if (max === gN) {
                  hDeg = ((bN - rN) / d + 2) * 60;
                } else {
                  hDeg = ((rN - gN) / d + 4) * 60;
                }
              }
              const binIdx = Math.min(23, Math.max(0, Math.floor(hDeg / 15)));
              const bin = bins[binIdx];
              bin.weight += s;
              bin.rSum += r;
              bin.gSum += g;
              bin.bSum += b;
              bin.count++;
            }
          }
        }

        const meanLuminance = totalLuminance / totalPixels;
        const meanSaturation = nonGraySatCount > 0 ? (nonGraySatSum / nonGraySatCount) : 0;

        let bestBin = null;
        for (let i = 0; i < 24; i++) {
          if (bins[i].count > 0) {
            if (!bestBin || bins[i].weight > bestBin.weight) {
              bestBin = bins[i];
            }
          }
        }

        let accentHex = '';
        let accentR = 0, accentG = 0, accentB = 0;

        if (bestBin && bestBin.count > 0) {
          accentR = Math.round(bestBin.rSum / bestBin.count);
          accentG = Math.round(bestBin.gSum / bestBin.count);
          accentB = Math.round(bestBin.bSum / bestBin.count);
          accentHex = '#' + [accentR, accentG, accentB].map(x => x.toString(16).padStart(2, '0')).join('');
        } else {
          accentR = Math.round(fallbackR / totalPixels);
          accentG = Math.round(fallbackG / totalPixels);
          accentB = Math.round(fallbackB / totalPixels);
          accentHex = '#' + [accentR, accentG, accentB].map(x => x.toString(16).padStart(2, '0')).join('');
        }

        let bestBin2 = null;
        if (bestBin) {
          for (let i = 0; i < 24; i++) {
            if (bins[i].count > 0 && i !== bestBin.idx) {
              const diff = Math.abs(bins[i].centerHue - bestBin.centerHue);
              const dist = Math.min(diff, 360 - diff);
              if (dist >= 60) {
                if (!bestBin2 || bins[i].weight > bestBin2.weight) {
                  bestBin2 = bins[i];
                }
              }
            }
          }
        }

        let accent2Hex = '';
        if (bestBin2 && bestBin2.count > 0) {
          const r2 = Math.round(bestBin2.rSum / bestBin2.count);
          const g2 = Math.round(bestBin2.gSum / bestBin2.count);
          const b2 = Math.round(bestBin2.bSum / bestBin2.count);
          accent2Hex = '#' + [r2, g2, b2].map(x => x.toString(16).padStart(2, '0')).join('');
        } else {
          const hslAcc = rgbToHsl(accentR, accentG, accentB);
          const h2 = (hslAcc.h + 40) % 360;
          accent2Hex = hslToHex(h2, hslAcc.s, hslAcc.l);
        }

        const result = {
          accent: accentHex,
          accent2: accent2Hex,
          luminance: meanLuminance,
          saturation: meanSaturation
        };

        if (coverAnalysisCache.size >= 50) {
          const oldestKey = coverAnalysisCache.keys().next().value;
          coverAnalysisCache.delete(oldestKey);
        }
        coverAnalysisCache.set(imgSrc, result);
        resolve(result);
      } catch (err) {
        resolve({ accent: '#6750A4', accent2: '#9A82DB', luminance: 0.2, saturation: 0.5 });
      }
    };
    img.onerror = () => {
      resolve({ accent: '#6750A4', accent2: '#9A82DB', luminance: 0.2, saturation: 0.5 });
    };
    img.src = imgSrc;
  });
}

function mixHex(a, b, t) {
  const c1 = hexToRgb(a);
  const c2 = hexToRgb(b);
  const r = Math.round(c1.r + (c2.r - c1.r) * t);
  const g = Math.round(c1.g + (c2.g - c1.g) * t);
  const bl = Math.round(c1.b + (c2.b - c1.b) * t);
  return '#' + [r, g, bl].map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('');
}

function colorToHex(c) {
  if (!c) return '#9E9E9E';
  if (typeof c === 'string' && c.startsWith('#')) return c;
  const match = typeof c === 'string' && c.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  if (match) {
    const r = parseInt(match[1], 10);
    const g = parseInt(match[2], 10);
    const b = parseInt(match[3], 10);
    return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('');
  }
  return c;
}

async function refreshMeshCover() {
  if (!getAdv('mesh_cover_color', false) || !state.currentTrack) {
    meshCoverColors = null;
    return;
  }
  const trackBefore = state.currentTrack;
  const thumbUrl = (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(state.currentTrack) : state.currentTrack.thumbnail) || '';
  if (!thumbUrl) {
    meshCoverColors = null;
    lastMeshKey = '';
    if (lastMeshArgs) updateMeshGradient(...lastMeshArgs);
    return;
  }
  try {
    const [a, b] = await getCoverDominantColors(thumbUrl);
    const currentUrl = (state.currentTrack && (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(state.currentTrack) : state.currentTrack.thumbnail)) || '';
    if (!state.currentTrack || (state.currentTrack !== trackBefore && state.currentTrack.id !== trackBefore?.id) || currentUrl !== thumbUrl) return;
    meshCoverColors = [colorToHex(a), colorToHex(b || a)];
    lastMeshKey = '';
    if (lastMeshArgs) updateMeshGradient(...lastMeshArgs);
  } catch (_) {}
}

// What blur(sigma) saturate(k) makes of a small picture (RGBA bytes; outside it is transparent, as in CSS)
function softPixels(src, w, h, sigma, k) {
  const reach = Math.ceil(sigma * 3);
  const kernel = [];
  let sum = 0;
  for (let d = -reach; d <= reach; d++) { const v = Math.exp(-(d * d) / (2 * sigma * sigma)); kernel.push(v); sum += v; }
  let from = new Float32Array(w * h * 4);
  for (let i = 0; i < from.length; i += 4) {
    const a = src[i + 3] / 255;
    from[i] = src[i] * a; from[i + 1] = src[i + 1] * a; from[i + 2] = src[i + 2] * a; from[i + 3] = a;
  }
  for (const across of [true, false]) {
    const to = new Float32Array(from.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      for (let d = -reach; d <= reach; d++) {
        const px = across ? x + d : x;
        const py = across ? y : y + d;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const v = kernel[d + reach] / sum;
        const p = (py * w + px) * 4;
        for (let c = 0; c < 4; c++) to[o + c] += from[p + c] * v;
      }
    }
    from = to;
  }
  const out = new Uint8ClampedArray(from.length);
  for (let i = 0; i < from.length; i += 4) {
    const a = from[i + 3];
    if (!a) continue;
    const r = from[i] / a, g = from[i + 1] / a, b = from[i + 2] / a;
    const lum = 0.213 * r + 0.715 * g + 0.072 * b;
    out[i] = lum + (r - lum) * k; out[i + 1] = lum + (g - lum) * k; out[i + 2] = lum + (b - lum) * k; out[i + 3] = a * 255;
  }
  return out;
}

// The cover, already blurred, as a small picture that is stretched over the layer. The phone used to blur the
// whole screen itself, on two layers 2.5 screens wide. '' when the cover's pixels cannot be read.
function softCover(img, layer) {
  try {
    const w = 96; // fewer and the stretched picture shows its squares on dark covers
    const boxW = layer.offsetWidth || window.innerWidth * 1.3;
    const boxH = layer.offsetHeight || window.innerHeight * 1.3;
    const h = Math.max(8, Math.min(160, Math.round((w * boxH) / boxW)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight); // background-size: cover
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const px = ctx.getImageData(0, 0, w, h);
    px.data.set(softPixels(px.data, w, h, (90 * w) / boxW, 1.3));
    ctx.putImageData(px, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (e) { return ''; }
}

function setCoverBg(url) {
  const enabled = getAdv('cover_bg', true);
  const layers = document.querySelectorAll('#cover-bg .cover-bg-layer');
  if (!enabled || !url) {
    activeCoverBgUrl = '';
    document.body.classList.remove('cover-bg-on');
    layers.forEach(l => l.classList.remove('on'));
    return;
  }

  activeCoverBgUrl = url;
  document.body.classList.add('cover-bg-on');

  const img = new Image();
  img.crossOrigin = 'Anonymous';
  img.onload = () => {
    if (activeCoverBgUrl !== url) return;
    if (layers.length < 2) return;
    const nextIdx = 1 - coverBgIdx;
    const nextLayer = layers[nextIdx];
    const prevLayer = layers[coverBgIdx];

    const soft = softCover(img, nextLayer);
    nextLayer.classList.toggle('live-blur', !soft);
    nextLayer.style.backgroundSize = soft ? '100% 100%' : '';
    nextLayer.style.backgroundImage = `url(${JSON.stringify(soft || url)})`;
    nextLayer.classList.add('on');
    prevLayer.classList.remove('on');
    coverBgIdx = nextIdx;
  };
  img.src = url;
}

function registerFx(el, kind, viewEl) {
  if (!el || fxItems.some(i => i.el === el)) return;
  fxItems.push({ el, kind, view: viewEl || null, home: { parent: el.parentNode, next: el.nextSibling } });
  el.dataset.fx = kind;
}

function applyFxClip() {
  const free = document.body.classList.contains('no-clip-fx');
  const root = document.getElementById('fx-root');
  fxItems.forEach(i => {
    if (free) {
      if (root) root.appendChild(i.el);
      i.el.classList.add('fx-free');
    } else {
      if (i.home && i.home.parent) {
        i.home.parent.insertBefore(i.el, i.home.next && i.home.next.parentNode === i.home.parent ? i.home.next : null);
      }
      i.el.classList.remove('fx-free');
    }
  });
  updateFxVisibility();
}

function updateFxVisibility() {
  const free = document.body.classList.contains('no-clip-fx');
  fxItems.forEach(i => {
    const isHidden = (free && i.view && !i.view.classList.contains('active'));
    i.el.classList.toggle('fx-hidden', !!isHidden);
    i.el.style.display = '';
  });
}

function relLuminance(hex) {
  const c = hexToRgb(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function contrastRatio(a, b) {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

function computeButtonColors(accentHex, mode) {
  const rgb = hexToRgb(accentHex);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const s = hsl.s;
  const dark = mode === 'dark';
  let l = dark ? Math.min(74, Math.max(52, hsl.l)) : Math.min(46, Math.max(32, hsl.l));
  const lumAt = (L) => relLuminance(hslToHex(hsl.h, s, L));
  while (lumAt(l) > 0.42 && l > 26) l -= 1;
  const mid = lumAt(l);
  if (mid > 0.18 && mid < 0.23) {
    while (lumAt(l) > 0.18 && l > 22) l -= 1;
  }
  const bg = hslToHex(hsl.h, s, l);
  const bgLum = relLuminance(bg);
  const darkText = '#1B1B1F';
  const fg = contrastRatio(bgLum, 1) >= contrastRatio(bgLum, relLuminance(darkText)) ? '#FFFFFF' : darkText;
  const hover = hslToHex(hsl.h, s, Math.max(0, Math.min(100, l + (dark ? 5 : -5))));
  return { bg, fg, hover, bgLum };
}

function applyButtonAccent(hexColor, mode, mono) {
  const themeAccent = document.documentElement.style.getPropertyValue('--md-sys-color-primary')?.trim() || hexColor || '#6750A4';
  const isMono = mono !== undefined ? mono : (state.themeIntensity < 8);
  const c = isMono ? (mode === 'light' ? { bg: '#111111', fg: '#FFFFFF', hover: '#333333' } : { bg: '#FFFFFF', fg: '#121212', hover: '#E6E6E6' }) : computeButtonColors(themeAccent, mode);
  const root = document.documentElement.style;
  root.setProperty('--btn-primary-bg', c.bg);
  root.setProperty('--btn-primary-fg', c.fg);
  root.setProperty('--btn-primary-hover', c.hover);
}

function applyTheme(hexColor, mode, intensity = state.themeIntensity, brightness = state.themeBrightness, accent2 = null, isAuto = false) {
  currentEffectiveMode = mode;
  generateM3Palette(hexColor, mode, intensity, brightness);
  const themeAccent = document.documentElement.style.getPropertyValue('--md-sys-color-primary')?.trim() || hexColor;
  applyButtonAccent(themeAccent, mode, intensity < 8);
  document.body.classList.toggle('theme-light', mode === 'light');
  document.body.classList.toggle('theme-dark', mode === 'dark');
  document.body.classList.toggle('intensity-zero', state.themeIntensity < 8);
  syncColorMixFallback(); // the unsung lyrics colour of old WebViews is worked out, not inherited
  onEffectiveModeChanged(mode);
  if (el.themeSwatches) {
    el.themeSwatches.forEach(sw => sw.classList.toggle('active', !!(state.themeAccent && sw.dataset.color && sw.dataset.color.toLowerCase() === state.themeAccent.toLowerCase())));
  }
  // not while the picker is open: that reset the picker under the pointer
  if (el.customColorInput && document.activeElement !== el.customColorInput) el.customColorInput.value = hexColor;

  const rgb = hexToRgb(hexColor);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  if (el.sliderHue) el.sliderHue.value = hsl.h;
  if (el.valHue) el.valHue.textContent = hsl.h + '°';

  if (el.sliderIntensity) {
    el.sliderIntensity.disabled = isAuto;
    el.sliderIntensity.value = intensity;
    const parent = el.sliderIntensity.closest('.setting-item');
    if (parent) parent.classList.toggle('is-disabled', isAuto);
  }
  if (el.valIntensity) el.valIntensity.textContent = intensity + '%';

  if (el.sliderBrightness) {
    el.sliderBrightness.disabled = isAuto;
    el.sliderBrightness.value = brightness;
    const parent = el.sliderBrightness.closest('.setting-item');
    if (parent) parent.classList.toggle('is-disabled', isAuto);
  }
  if (el.valBrightness) el.valBrightness.textContent = brightness + '%';

  let resolvedAccent2 = accent2;
  if (!resolvedAccent2) {
    const h2 = (hsl.h + 40) % 360;
    resolvedAccent2 = hslToHex(h2, hsl.s, hsl.l);
  }

  const mono = intensity < 8;
  updateMeshGradient(mono ? '#9E9E9E' : hexColor, mono ? '#757575' : resolvedAccent2, mode);
  refreshCachedThemeColors();
}

// Auto-theme palettes touch dozens of CSS vars at once; a root view transition
// crossfades the whole old/new palette instead of snapping.
function smoothThemeSwap(fn) {
  if (!document.startViewTransition || document.hidden || document.body.classList.contains('perf') || matchMedia('(prefers-reduced-motion: reduce)').matches) return fn();
  const root = document.documentElement;
  root.classList.add('theme-vt');
  const vt = document.startViewTransition(fn);
  vt.finished.finally(() => root.classList.remove('theme-vt'));
}

function updateThemeFromState() {
  if (state.themeMode === 'auto') {
    const coverThumb = (state.currentTrack && (typeof getTrackThumbUrl === 'function' ? getTrackThumbUrl(state.currentTrack) : state.currentTrack.thumbnail)) || '';
    if (coverThumb) {
      analyzeCover(coverThumb).then(analysis => {
        if (state.themeMode !== 'auto') return;

        const derivedMode = analysis.luminance > 0.58 ? 'light' : 'dark';
        const derivedIntensity = Math.min(85, Math.max(20, Math.round(analysis.saturation * 100 * 0.9)));
        let derivedBrightness;
        if (derivedMode === 'dark') {
          derivedBrightness = Math.min(60, Math.max(40, Math.round(40 + (Math.min(0.58, analysis.luminance) / 0.58) * 20)));
        } else {
          const normLum = Math.max(0, Math.min(1, (analysis.luminance - 0.58) / (1 - 0.58)));
          derivedBrightness = Math.min(75, Math.max(55, Math.round(55 + normLum * 20)));
        }

        smoothThemeSwap(() => applyTheme(analysis.accent, derivedMode, derivedIntensity, derivedBrightness, analysis.accent2, true));
      });
    } else {
      applyTheme(state.themeAccent, 'dark', state.themeIntensity, state.themeBrightness, null, true);
    }
  } else {
    applyTheme(state.themeAccent, state.themeMode, state.themeIntensity, state.themeBrightness, null, false);
  }

  if (el.themeModeBtns) {
    el.themeModeBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.themeMode === state.themeMode));
  }
}

function applyUiOpacity() {
  const rawUi = parseInt(localStorage.getItem('eclipse_ui_alpha') || '20', 10);
  const rawText = parseInt(localStorage.getItem('eclipse_text_alpha') || '100', 10);
  const uiAlpha = Math.max(20, Math.min(100, isNaN(rawUi) ? 100 : rawUi));
  const textAlpha = Math.max(1, Math.min(100, isNaN(rawText) ? 100 : rawText));

  document.documentElement.style.setProperty('--ui-alpha', `${uiAlpha}%`);
  document.documentElement.style.setProperty('--text-alpha', `${textAlpha}%`);

  if (el.sliderUiAlpha) el.sliderUiAlpha.value = uiAlpha;
  if (el.valUiAlpha) el.valUiAlpha.textContent = `${uiAlpha}%`;
  if (el.sliderTextAlpha) el.sliderTextAlpha.value = textAlpha;
  if (el.valTextAlpha) el.valTextAlpha.textContent = `${textAlpha}%`;
}

// Crossfades cover art: the old image is cloned into a ghost that fades/shrinks out
// while the new one blurs in underneath. The new src is decoded first so it never pops.
function swapArtwork(img, src) {
  const artSwapTokens = swapArtwork.tokens || (swapArtwork.tokens = new WeakMap());
  const token = {};
  artSwapTokens.set(img, token);
  const shown = img.style.display === 'block' && img.complete && img.naturalWidth > 0;
  if (!shown || img.getAttribute('src') === src || document.body.classList.contains('perf') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    img.src = src;
    img.style.display = 'block';
    return;
  }
  const pre = new Image();
  pre.src = src;
  const commit = () => {
    if (artSwapTokens.get(img) !== token) return;
    img.parentElement.querySelectorAll('.art-ghost').forEach(g => g.remove());
    const ghost = img.cloneNode(false);
    ghost.removeAttribute('id');
    ghost.classList.remove('art-in');
    ghost.classList.add('art-ghost');
    ghost.style.cssText = `position:absolute;left:${img.offsetLeft}px;top:${img.offsetTop}px;width:${img.offsetWidth}px;height:${img.offsetHeight}px;display:block;margin:0;pointer-events:none;`;
    img.after(ghost);
    ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
    setTimeout(() => ghost.remove(), 900);
    img.src = src;
    img.style.display = 'block';
    img.classList.remove('art-in');
    void img.offsetWidth;
    img.classList.add('art-in');
  };
  // decode() can stay pending for ever (seen with a 404 cover from i.ytimg.com): load, error or 1.5 s also go ahead
  let committed = false;
  const go = () => { if (committed) return; committed = true; commit(); };
  pre.onload = go;
  pre.onerror = go;
  setTimeout(go, 1500);
  pre.decode().then(go, go);
}

// Colours the drawer with a soft glow from the cover's own palette (cheap stand-in for the old blurred banner).
function tintNowPlaying(src) {
  const panel = el.rightPanel;
  if (!panel) return;
  if (!src) {
    panel.style.removeProperty('--np-c1');
    panel.style.removeProperty('--np-c2');
    return;
  }
  analyzeCover(src).then(a => {
    if (!state.currentTrack || getTrackThumbUrl(state.currentTrack) !== src) return;
    panel.style.setProperty('--np-c1', a.accent);
    panel.style.setProperty('--np-c2', a.accent2 || a.accent);
  });
}

function updateRightPanelBanner(thumbUrl) {
  const banner = document.getElementById('right-panel-banner');
  if (!banner) return;
  if (!getAdv('banners', true) || !getAdv('track_banners', true)) {
    banner.style.display = 'none';
    if (state.isTvKaraokeOpen) syncTvBanner();
    return;
  }
  banner.style.display = '';
  const bannerImg = banner.querySelector('.banner-image') || banner;
  const trackArt = state.currentTrack ? getTrackArt(state.currentTrack) : {};
  const trackBanner = trackArt.banner || null;
  const globalMedia = localStorage.getItem('eclipse_banner_media');
  const mediaToUse = trackBanner || globalMedia || thumbUrl;
  banner._pendingMedia = mediaToUse;

  if (!mediaToUse) {
    banner.classList.add('fading-out');
    setTimeout(() => {
      bannerImg.style.backgroundImage = 'none';
      const vid = banner.querySelector('video.banner-video');
      if (vid) vid.remove();
      banner.style.opacity = '0';
      banner.classList.remove('fading-out');
      if (state.isTvKaraokeOpen) syncTvBanner();
    }, 300);
    if (state.isTvKaraokeOpen) syncTvBanner();
    return;
  }

  const isVideo = /\.(mp4|webm)($|\?)/i.test(mediaToUse);
  if (isVideo) {
    bannerImg.style.backgroundImage = 'none';
    let vid = banner.querySelector('video.banner-video');
    if (!vid) {
      vid = document.createElement('video');
      vid.className = 'banner-video';
      vid.autoplay = true;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      banner.appendChild(vid);
    }
    vid.onerror = () => {
      if (trackBanner && state.currentTrack) {
        setTrackArt(state.currentTrack, { banner: undefined });
        updateRightPanelBanner(thumbUrl);
      } else {
        banner.style.opacity = '0';
        if (state.isTvKaraokeOpen) syncTvBanner();
      }
    };
    if (vid.src !== mediaToUse) {
      vid.src = mediaToUse;
      vid.play().catch(() => {});
    }
    banner.style.opacity = '1';
    if (state.isTvKaraokeOpen) syncTvBanner();
    return;
  }

  const vid = banner.querySelector('video.banner-video');
  if (vid) vid.remove();

  const img = new Image();
  img.src = mediaToUse;
  img.onload = () => {
    if (banner._pendingMedia !== mediaToUse) return;
    const nextBg = `url("${mediaToUse}")`;
    const cur = banner.querySelector('.banner-image');
    const curBg = cur ? cur.style.backgroundImage : '';
    if (cur && curBg === nextBg) {
      banner.style.opacity = '1';
    } else if (!cur || !curBg || curBg === 'none' || banner.style.opacity !== '1' || document.body.classList.contains('perf')) {
      bannerImg.style.backgroundImage = nextBg;
      banner.style.opacity = '1';
    } else {
      // Crossfade: new layer goes underneath (first in DOM, so querySelector finds it), old one fades out on top.
      banner.querySelectorAll('.banner-image.banner-leaving').forEach(n => n.remove());
      const next = cur.cloneNode(false);
      next.style.backgroundImage = nextBg;
      cur.before(next);
      cur.classList.add('banner-leaving');
      cur.addEventListener('animationend', () => cur.remove(), { once: true });
      setTimeout(() => cur.remove(), 1200);
    }
    if (state.isTvKaraokeOpen) syncTvBanner();
  };
  img.onerror = () => {
    if (trackBanner && state.currentTrack) {
      setTrackArt(state.currentTrack, { banner: undefined });
      updateRightPanelBanner(thumbUrl);
    } else {
      banner.style.opacity = '0';
      if (state.isTvKaraokeOpen) syncTvBanner();
    }
  };
  if (state.isTvKaraokeOpen) syncTvBanner();
}

function updatePlaylistDetailBanner(thumbUrl) {
  const banner = document.getElementById('playlist-header-banner');
  if (!banner) return;
  if (!getAdv('banners', true)) {
    banner.style.display = 'none';
    return;
  }
  banner.style.display = '';
  const bannerImg = banner.querySelector('.banner-image') || banner;
  const globalMedia = localStorage.getItem('eclipse_banner_media');
  const mediaToUse = globalMedia || thumbUrl;

  if (!mediaToUse) {
    banner.style.opacity = '0';
    bannerImg.style.backgroundImage = 'none';
    const vid = banner.querySelector('video.banner-video');
    if (vid) vid.remove();
    return;
  }

  const isVideo = /\.(mp4|webm)($|\?)/i.test(mediaToUse);
  if (isVideo) {
    bannerImg.style.backgroundImage = 'none';
    let vid = banner.querySelector('video.banner-video');
    if (!vid) {
      vid = document.createElement('video');
      vid.className = 'banner-video';
      vid.autoplay = true;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      banner.appendChild(vid);
    }
    if (vid.src !== mediaToUse) {
      vid.src = mediaToUse;
      vid.play().catch(() => {});
    }
    banner.style.opacity = '1';
    return;
  }

  const vid = banner.querySelector('video.banner-video');
  if (vid) vid.remove();

  const img = new Image();
  img.src = mediaToUse;
  img.onload = () => {
    bannerImg.style.backgroundImage = `url("${mediaToUse}")`;
    banner.style.opacity = '1';
  };
  img.onerror = () => {
    banner.style.opacity = '0';
  };
}

function flipAnimate(elements, mutateFn, duration = 380) {
  const validElements = (elements || []).filter(item => item && item.getBoundingClientRect);
  const firstRects = new Map();
  validElements.forEach(item => {
    firstRects.set(item, item.getBoundingClientRect());
  });

  validElements.forEach(item => {
    item.style.transition = 'none';
    item.style.transform = 'none';
  });

  if (typeof mutateFn === 'function') {
    mutateFn();
  }

  const animatingElements = [];
  validElements.forEach(item => {
    const first = firstRects.get(item);
    const last = item.getBoundingClientRect();
    if (!first || !last) return;
    if ((first.width === 0 && first.height === 0) || (last.width === 0 && last.height === 0)) return;

    const dx = first.left - last.left;
    const dy = first.top - last.top;

    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      item.style.transform = `translate(${dx}px, ${dy}px)`;
      animatingElements.push(item);
    } else {
      item.style.transform = '';
      item.style.transition = '';
    }
  });

  if (animatingElements.length === 0) return;

  animatingElements.forEach(item => item.offsetHeight);

  requestAnimationFrame(() => {
    animatingElements.forEach(item => {
      item.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0, 0, 1)`;
      item.style.transform = '';

      let cleaned = false;
      const cleanUp = () => {
        if (cleaned) return;
        cleaned = true;
        item.removeEventListener('transitionend', onEnd);
        item.style.transition = '';
        item.style.transform = '';
      };
      const onEnd = (e) => {
        if (e.target !== item || e.propertyName !== 'transform') return;
        cleanUp();
      };
      item.addEventListener('transitionend', onEnd);
      setTimeout(cleanUp, duration + 50);
    });
  });
}

function applyStackedRadius(container, itemSelector, horizontal) {
  if (!container) return;
  const raw = Array.isArray(container) ? container : [...container.querySelectorAll(itemSelector)];
  const items = raw.filter((n) => n.getBoundingClientRect().height > 1 && getComputedStyle(n).display !== 'none');
  const stackClasses = ['stack-only', 'stack-first', 'stack-mid', 'stack-last'];
  items.forEach((n, i) => {
    const target = items.length === 1 ? 'stack-only' : i === 0 ? 'stack-first' : i === items.length - 1 ? 'stack-last' : 'stack-mid';
    const needH = !!horizontal;
    if (n.classList.contains('stack-h') !== needH) n.classList.toggle('stack-h', needH);
    stackClasses.forEach((cls) => {
      if (cls === target) {
        if (!n.classList.contains(cls)) n.classList.add(cls);
      } else {
        if (n.classList.contains(cls)) n.classList.remove(cls);
      }
    });
  });
}

function refreshStacks() {
  const sNav = document.querySelector('.sidebar-nav');
  if (sNav) {
    const all = [...sNav.querySelectorAll('.nav-item')];
    const visible = all.filter((n) => n.getBoundingClientRect().height > 1 && getComputedStyle(n).display !== 'none');
    if (all.length > 0 && visible.length === 0) {
      if (!stackRetry) {
        stackRetry = true;
        requestAnimationFrame(() => { stackRetry = false; refreshStacks(); });
      }
      return;
    }
    const div = sNav.querySelector('.rail-divider');
    if (div) {
      const divIdx = [...sNav.children].indexOf(div);
      applyStackedRadius(all.filter((n) => [...sNav.children].indexOf(n) < divIdx), null, false);
      applyStackedRadius(all.filter((n) => [...sNav.children].indexOf(n) > divIdx), null, false);
    } else {
      applyStackedRadius(all, null, false);
    }
  }
  applyStackedRadius(document.querySelector('.settings-nav'), '.settings-nav-btn', false);
  applyStackedRadius(document.getElementById('audio-tabs'), '.audio-tab', false);
}

function navIndicatorRadius(active) {
  const r = getComputedStyle(active).borderRadius;
  if (r && parseFloat(r) > 0) return r;
  return getComputedStyle(document.documentElement).getPropertyValue('--stack-mid').trim() || '14px';
}

function updateNavIndicator(animate) {
  refreshStacks();
  const ind = el.navActiveIndicator;
  if (!ind) return;
  const active = document.querySelector('.sidebar-nav .nav-item.active');
  if (!active || !active.offsetParent) { ind.classList.add('is-hidden'); return; }
  const nav = active.closest('.sidebar-nav');
  const nr = nav.getBoundingClientRect();
  const r = active.getBoundingClientRect();
  if (!r.height) return;
  const top = Math.round(r.top - nr.top + (r.height - 48) / 2);
  ind.classList.remove('is-hidden');
  clearTimeout(navIndicatorTimer);
  if (!animate || !navIndicatorReady) {
    ind.style.transition = 'opacity 0.2s ease';
    ind.style.height = '48px';
    ind.style.transform = `translateY(${top}px)`;
    ind.style.borderRadius = navIndicatorRadius(active);
    navIndicatorReady = true;
    return;
  }
  const curTop = new DOMMatrix(getComputedStyle(ind).transform).m42;
  const curH = ind.getBoundingClientRect().height || 48;
  const curBottom = curTop + curH;
  const newTop = Math.min(curTop, top);
  const newBottom = Math.max(curBottom, top + 48);
  ind.style.transition = 'transform 0.26s cubic-bezier(0.3, 0, 0.8, 0.15), height 0.26s cubic-bezier(0.3, 0, 0.8, 0.15), opacity 0.2s ease';
  ind.style.transform = `translateY(${newTop}px)`;
  ind.style.height = `${newBottom - newTop}px`;
  ind.style.borderRadius = '24px';
  navIndicatorTimer = setTimeout(() => {
    ind.style.transition = 'transform 0.34s cubic-bezier(0.2, 0, 0, 1), height 0.34s cubic-bezier(0.2, 0, 0, 1), border-radius 0.34s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s ease';
    ind.style.transform = `translateY(${top}px)`;
    ind.style.height = '48px';
    ind.style.borderRadius = navIndicatorRadius(active);
  }, 260);
}

function updateEngineWidthVar() {
  const container = document.querySelector('.platform-switch-container');
  if (!container) return;
  const isHidden = document.body.classList.contains('hide-engine-btns');
  if (isHidden) {
    document.documentElement.style.setProperty('--engine-w', '0px');
    document.documentElement.style.setProperty('--engine-gap', '0px');
  } else {
    const isCompact = document.body.classList.contains('compact-engine-btns');
    const w = isCompact ? 124 : (container.offsetWidth || 435);
    if (w > 0) {
      document.documentElement.style.setProperty('--engine-w', `${w}px`);
      document.documentElement.style.setProperty('--engine-gap', '16px');
    }
  }
}

function applyBannerFit(fit) {
  const root = document.documentElement;
  const val = fit || 'zoom';
  if (val === 'fit') {
    root.style.setProperty('--banner-fit', 'contain');
    root.style.setProperty('--banner-object-fit', 'contain');
    root.style.setProperty('--banner-scale', 'none');
  } else if (val === 'stretch') {
    root.style.setProperty('--banner-fit', '100% 100%');
    root.style.setProperty('--banner-object-fit', 'fill');
    root.style.setProperty('--banner-scale', 'none');
  } else {
    root.style.setProperty('--banner-fit', 'cover');
    root.style.setProperty('--banner-object-fit', 'cover');
    root.style.setProperty('--banner-scale', 'scale(1.06)');
  }
}

function syncBgVideoPlayback() {
  const v = document.querySelector('#custom-bg video');
  if (!v) return;
  const hidden = document.hidden || document.body.classList.contains('perf');
  if (hidden) v.pause(); else v.play().catch(() => {});
}

function currentUiAlpha() { return Number(document.getElementById('slider-ui-alpha').value); }

function setUiAlphaViaSlider(v) { const s = document.getElementById('slider-ui-alpha'); if (!s) return; s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); }

function onBackgroundChanged(kind, enabled) {
  if (!getAdv('ui_alpha_auto', true)) return;
  if (enabled) {
    const now = currentUiAlpha();
    if (now > 50) { localStorage.setItem('eclipse_ui_alpha_prev', String(now)); setUiAlphaViaSlider(50); localStorage.setItem('eclipse_ui_alpha_auto', '50'); localStorage.setItem('eclipse_ui_alpha_auto_kind', kind); }
  } else {
    // undo when the background that dimmed the interface goes away. Checking "no background at all" never
    // passed with the cover background on (the default), so removing a custom one left the UI at 50%.
    const autoKind = localStorage.getItem('eclipse_ui_alpha_auto_kind');
    if (autoKind ? autoKind !== kind : backgroundActive()) return;
    const auto = localStorage.getItem('eclipse_ui_alpha_auto'), prev = localStorage.getItem('eclipse_ui_alpha_prev');
    if (auto !== null && prev !== null && currentUiAlpha() === Number(auto)) setUiAlphaViaSlider(Number(prev));
    localStorage.removeItem('eclipse_ui_alpha_auto'); localStorage.removeItem('eclipse_ui_alpha_prev'); localStorage.removeItem('eclipse_ui_alpha_auto_kind');
  }
}

function applyMeshCfg(cfg, save = true) {
  meshCfg = cfg;
  const root = document.documentElement;
  root.style.setProperty('--mesh-p1x', `${cfg.p1.x}%`);
  root.style.setProperty('--mesh-p1y', `${cfg.p1.y}%`);
  root.style.setProperty('--mesh-p2x', `${cfg.p2.x}%`);
  root.style.setProperty('--mesh-p2y', `${cfg.p2.y}%`);
  const speedDur = cfg.speed > 0 ? `${(120 / (cfg.speed * 0.2 + 1)).toFixed(1)}s` : '0s';
  root.style.setProperty('--mesh-speed', speedDur);
  root.style.setProperty('--mesh-blur', `${cfg.blur}px`);

  const d1 = document.getElementById('mesh-dot-1');
  const d2 = document.getElementById('mesh-dot-2');
  if (d1) {
    d1.style.left = `${cfg.p1.x}%`;
    d1.style.top = `${cfg.p1.y}%`;
  }
  if (d2) {
    d2.style.left = `${cfg.p2.x}%`;
    d2.style.top = `${cfg.p2.y}%`;
  }

  const slSpeed = document.getElementById('slider-mesh-speed');
  const vlSpeed = document.getElementById('val-mesh-speed');
  if (slSpeed) slSpeed.value = cfg.speed;
  if (vlSpeed) I18N.text(vlSpeed, cfg.speed === 0 ? Tm('0 (static)') : Tm('{0}', cfg.speed));

  const slBlur = document.getElementById('slider-mesh-blur');
  const vlBlur = document.getElementById('val-mesh-blur');
  if (slBlur) slBlur.value = cfg.blur;
  if (vlBlur) vlBlur.textContent = `${cfg.blur}px`;

  if (save) {
    localStorage.setItem('eclipse_mesh_cfg', JSON.stringify(cfg));
  }
}

function openMeshModal() {
  if (!meshModal) return;
  const card = meshModal.querySelector('.settings-card') || meshModal;
  const previewBg = document.getElementById('mesh-preview-bg');
  const meshA = document.getElementById('bg-mesh-a');
  const meshB = document.getElementById('bg-mesh-b');
  const curBg = (activeMeshLayer === 'a' ? meshB : meshA)?.style.background || meshA?.style.background;
  if (previewBg && curBg) previewBg.style.background = curBg;

  applyMeshCfg(meshCfg, false);
  meshModal.classList.remove('hidden');
  requestAnimationFrame(() => {
    meshModal.classList.add('visible');
    if (window.LiquidMotion) {
      LiquidMotion.open(card, btnConfigureMesh, 'y');
    }
  });
}

function closeMeshModal() {
  if (!meshModal) return;
  const card = meshModal.querySelector('.settings-card') || meshModal;
  if (window.LiquidMotion) {
    LiquidMotion.close(card, () => {
      meshModal.classList.remove('visible');
      meshModal.classList.add('hidden');
    });
  } else {
    eclipseCloseModal(meshModal);
  }
}

function applyExplicitTag() {
  const on = localStorage.getItem('eclipse_show_explicit') !== '0';
  document.body.classList.toggle('hide-explicit-badges', !on);
  if (toggleExplicitTag) toggleExplicitTag.classList.toggle('active', on);
}

function applyNoHandCursor(on) {
  document.body.classList.toggle('no-hand-cursor', !!on);
}

function applyHighlightButtons(on) {
  document.body.classList.toggle('highlight-buttons', !!on);
}

// phones keep the plain cover: the animated ring doesn't fit the mini player and its loop costs battery
function m3cEnabled() { return !isPhoneApp && localStorage.getItem('eclipse_m3_cover') !== '0' && !document.body.classList.contains('perf'); }

function m3cInit() {
  m3c.canvas = document.getElementById('m3c-canvas');
  if (!m3c.canvas) return;
  const dpr = window.devicePixelRatio || 1;
  m3c.canvas.width = CANVAS_PX * dpr;
  m3c.canvas.height = CANVAS_PX * dpr;
  m3c.ctx = m3c.canvas.getContext('2d');
  m3c.ctx.scale(dpr, dpr);
  m3c.ctx.imageSmoothingEnabled = true;
  m3c.ctx.imageSmoothingQuality = 'high';
  m3c.img.onload = () => { m3c.imgReady = true; m3cDraw(performance.now()); };
  if (el.playbarArtwork && el.playbarArtwork.src) {
    m3cSetImage(el.playbarArtwork.src);
  } else if (state.currentTrack) {
    m3cSetImage(getTrackThumbUrl(state.currentTrack));
  }
  const wrap = document.getElementById('playbar-artwork-wrapper');
  if (wrap && !wrap._m3cHoverBound) {
    wrap._m3cHoverBound = true;
    wrap.addEventListener('mouseenter', () => {
      m3c.isHovered = true;
      m3cStart();
    });
    wrap.addEventListener('mouseleave', () => {
      m3c.isHovered = false;
      m3cStart();
    });
  }
  applyM3Cover();
}

function m3cSetImage(url) {
  m3c.imgReady = false;
  if (url) m3c.img.src = url;
}

function m3cShapeRadii(now) {
  const S = window.EclipseShapes;
  if (!S || !S.ready()) return null;
  if (!m3c.start) { m3c.start = now; m3c.from = 0; m3c.to = 0; }
  if (now - m3c.start >= S.HOLD_MS) { m3c.from = m3c.to; m3c.to = S.next(m3c.from); m3c.start = now; }
  const t = Math.min(1, (now - m3c.start) / S.MORPH_MS);
  return { a: S.profile(m3c.from), b: S.profile(m3c.to), e: S.ease(t) };
}

function m3cDraw(now) {
  const ctx = m3c.ctx;
  const S = window.EclipseShapes;
  if (!ctx || !S) return;
  const sh = m3cShapeRadii(now);
  if (!sh) return;
  const K = S.K;
  const hoverScale = 1 + m3c.hoverProgress * 0.16;
  const hoverLift = m3c.hoverProgress * 4;
  const cx = CANVAS_PX / 2;
  const cy = CANVAS_PX / 2 - hoverLift;
  const currentCover = COVER_PX * hoverScale;
  const scale = (currentCover / 2) / 160 * 1.02;
  const rot = (now / 36000) * Math.PI * 2;
  const radiusAt = (shapeAngle) => {
    const f = ((shapeAngle + Math.PI) / (Math.PI * 2)) * K;
    const i0 = ((Math.floor(f) % K) + K) % K;
    const i1 = (i0 + 1) % K;
    const w = f - Math.floor(f);
    const r0 = sh.a[i0] + (sh.b[i0] - sh.a[i0]) * sh.e;
    const r1 = sh.a[i1] + (sh.b[i1] - sh.a[i1]) * sh.e;
    return (r0 + (r1 - r0) * w) * scale;
  };
  ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
  ctx.save();
  ctx.beginPath();
  for (let k = 0; k <= K; k++) {
    const th = -Math.PI + (Math.PI * 2 * (k % K)) / K;
    const r = radiusAt(th);
    const x = cx + Math.cos(th + rot) * r;
    const y = cy + Math.sin(th + rot) * r;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();
  if (m3c.imgReady) {
    const iw = m3c.img.naturalWidth;
    const ih = m3c.img.naturalHeight;
    const side = Math.min(iw, ih);
    const imgSize = Math.ceil(currentCover * 1.06);
    ctx.drawImage(m3c.img, (iw - side) / 2, (ih - side) / 2, side, side, cx - imgSize / 2, cy - imgSize / 2, imgSize, imgSize);
  } else {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-surface-container-highest-solid') || '#444';
    ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);
  }
  ctx.restore();
  const audio = el.nativeAudio;
  const dur = audio && isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
  const p = dur ? Math.min(1, Math.max(0, audio.currentTime / dur)) : 0;
  // the theme color is cached and refreshed on theme changes, like the scrubber's: no style read per frame
  if (!cachedPrimaryColor) refreshCachedThemeColors();
  const primary = cachedPrimaryColor || '#d0bcff';
  const STEPS = 240;
  const ringPoint = (phi, wave) => {
    const r = radiusAt(phi - rot) + RING_GAP + RING_W / 2 + wave;
    return [cx + Math.cos(phi) * r, cy + Math.sin(phi) * r];
  };
  const startPhi = -Math.PI / 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = RING_W;
  ctx.setLineDash([0.1, 5.5]);
  ctx.strokeStyle = primary;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  const restFrom = Math.round(p * STEPS);
  for (let s = restFrom; s <= STEPS; s++) {
    const [x, y] = ringPoint(startPhi + (Math.PI * 2 * s) / STEPS, 0);
    if (s === restFrom) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  if (p > 0) {
    ctx.beginPath();
    const playedSteps = Math.max(2, Math.round(p * STEPS));
    for (let s = 0; s <= playedSteps; s++) {
      const phi = startPhi + (Math.PI * 2 * s) / STEPS;
      const [x, y] = ringPoint(phi, Math.sin(phi * 26 + m3c.phase) * 1.5);
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function m3cLoop(now) {
  m3c.raf = 0;
  if (!m3cEnabled() || document.hidden) return;

  const targetHover = m3c.isHovered ? 1 : 0;
  const diff = targetHover - m3c.hoverProgress;
  const isHoverAnimating = Math.abs(diff) > 0.002;
  if (isHoverAnimating) {
    m3c.hoverProgress += diff * 0.2;
  } else {
    m3c.hoverProgress = targetHover;
  }

  if (!state.isPlaying && !isHoverAnimating) {
    m3cDraw(now);
    return;
  }

  if (now - m3c.last >= 24) {
    m3c.last = now;
    if (state.isPlaying) m3c.phase += 0.18;
    m3cDraw(now);
  }
  m3c.raf = requestAnimationFrame(m3cLoop);
}

function m3cStart() { if (!m3c.raf) m3c.raf = requestAnimationFrame(m3cLoop); }

function applyM3Cover() {
  const on = m3cEnabled();
  document.body.classList.toggle('m3-cover-on', on);
  if (on) { m3cDraw(performance.now()); if (state.isPlaying || m3c.isHovered) m3cStart(); }
}

function storedPerfMode() { const v = localStorage.getItem('eclipse_perf_mode'); return v === '1' || v === 'true'; }

function applyPerfMode(on) {
  on = !!on || batterySaver;
  const was = document.body.classList.contains('perf');
  document.body.classList.toggle('perf', on);
  if (was !== on) window.dispatchEvent(new Event('eclipse:perf')); // a video on screen changes its size
  const isWavy = localStorage.getItem('eclipse_wavy_progress') !== 'false';
  document.body.classList.toggle('no-wavy', on ? true : !isWavy);
  syncBgVideoPlayback();
  applyM3Cover();
}

function applyCustomStyles() {
  document.querySelectorAll('style[data-eclipse-custom]').forEach((n) => n.remove());
  customThemes.filter((t) => t.enabled).forEach((t) => {
    const s = document.createElement('style');
    s.dataset.eclipseCustom = 'theme';
    s.dataset.themeId = t.id;
    s.textContent = t.css;
    document.head.appendChild(s);
  });
  const userCss = localStorage.getItem('eclipse_custom_css') || '';
  if (userCss.trim()) {
    const s = document.createElement('style');
    s.dataset.eclipseCustom = 'user';
    s.textContent = userCss;
    document.head.appendChild(s);
  }
  if (typeof refreshCachedThemeColors === 'function') refreshCachedThemeColors();
}

async function mountThemePreview(host, themeCss) {
  if (!window.electronAPI || !window.electronAPI.getAppCss) return;
  if (appCssCache === null) appCssCache = (await window.electronAPI.getAppCss()) || '';
  const rewrite = (css) => css
    .replace(/:root/g, ':host')
    .replace(/(^|[\s,{};])html(?![\w-])/g, '$1:host')
    .replace(/(^|[\s,{};])body(?![\w-])/g, '$1.ct-mini');
  const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
  root.textContent = '';
  const addStyle = (css) => {
    const styleEl = document.createElement('style');
    styleEl.textContent = css;
    root.appendChild(styleEl);
  };
  addStyle('.ct-mini{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;}');
  addStyle(rewrite(appCssCache));
  addStyle(rewrite(themeCss));
  const mini = document.createElement('div');
  mini.className = `ct-mini ${document.body.className}`;
  mini.style.width = `${window.innerWidth}px`;
  mini.style.height = `${window.innerHeight}px`;
  [...document.body.children].forEach((n) => {
    if (/^(SCRIPT|STYLE|LINK)$/.test(n.tagName) || n.classList.contains('modal-backdrop') || n.id === 'css-editor' || n.id === 'custom-bg') return;
    mini.appendChild(n.cloneNode(true));
  });
  mini.querySelectorAll('video, audio, canvas, iframe').forEach((n) => n.remove());
  root.appendChild(mini);
  const fit = () => { const w = host.clientWidth; if (w) mini.style.transform = `scale(${w / window.innerWidth})`; };
  new ResizeObserver(fit).observe(host);
  fit();
}

function renderThemeCards() {
  const list = document.getElementById('custom-themes-list');
  if (!list) return;
  list.innerHTML = '';
  if (!customThemes.length) {
    const empty = document.createElement('div');
    empty.className = 'ct-empty';
    I18N.text(empty, 'No themes yet. Click Add and choose a .css file.');
    empty.dataset.i18n = '';
    list.appendChild(empty);
    return;
  }
  customThemes.forEach((t) => {
    const card = document.createElement('div');
    card.className = 'ct-card';
    card.innerHTML = '<div class="ct-preview"></div><div class="ct-info"><div class="ct-name"></div><div class="ct-meta"></div></div><button class="btn-icon-pill ct-remove" title="Remove" data-i18n-attr="title"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button><button class="effect-switch-btn"><span class="thumb"></span></button>';
    card.querySelector('.ct-name').textContent = t.name;
    card.querySelector('.ct-meta').textContent = [t.author && `by ${t.author}`, t.description].filter(Boolean).join(' · ');
    const preview = card.querySelector('.ct-preview');
    preview.style.aspectRatio = `${window.innerWidth} / ${window.innerHeight}`;
    const toggle = card.querySelector('.effect-switch-btn');
    toggle.classList.toggle('active', !!t.enabled);
    toggle.addEventListener('click', () => {
      t.enabled = !t.enabled;
      toggle.classList.toggle('active', t.enabled);
      window.electronAPI.setThemeEnabled(t.id, t.enabled);
      applyCustomStyles();
    });
    card.querySelector('.ct-remove').addEventListener('click', () => {
      window.electronAPI.removeTheme(t.id);
      customThemes = customThemes.filter((x) => x.id !== t.id);
      applyCustomStyles();
      renderThemeCards();
      eclipseShowToast(Tm('Theme removed'), 'info');
    });
    list.appendChild(card);
    mountThemePreview(preview, t.css);
  });
}

async function loadCustomThemes() {
  if (!window.electronAPI || !window.electronAPI.listThemes) {
    applyCustomStyles();
    return;
  }
  customThemes = await window.electronAPI.listThemes();
  applyCustomStyles();
  renderThemeCards();
}

function loadMonaco() {
  if (window.monaco) return Promise.resolve(window.monaco);
  if (cssEditorLoading) return cssEditorLoading;
  cssEditorLoading = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'vendor/monaco/vs/editor/editor.main.css';
    document.head.appendChild(link);
    const s = document.createElement('script');
    s.src = 'vendor/monaco/vs/loader.js';
    s.onload = () => {
      window.require.config({ paths: { vs: 'vendor/monaco/vs' } });
      window.require(['vs/editor/editor.main'], () => resolve(window.monaco), reject);
    };
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return cssEditorLoading;
}

function defineRiffMonacoTheme(monaco) {
  const cs = getComputedStyle(document.documentElement);
  const hex = (name, fallback) => { const v = cs.getPropertyValue(name).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback; };
  const bg = hex('--md-sys-color-surface-container-lowest-solid', '#141218');
  const high = hex('--md-sys-color-surface-container-high-solid', '#2b2930');
  const primary = hex('--md-sys-color-primary', '#d0bcff');
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  monaco.editor.defineTheme('eclipse', { base: lum(bg) < 0.5 ? 'vs-dark' : 'vs', inherit: true, rules: [], colors: { 'editor.background': bg, 'editorGutter.background': bg, 'minimap.background': bg, 'editor.lineHighlightBackground': high, 'editorCursor.foreground': primary, 'editor.selectionBackground': primary + '55' } });
  monaco.editor.setTheme('eclipse');
}

function getCoverDominantColors(url) {
  if (!url) return Promise.resolve(['rgb(80, 80, 120)', 'rgb(120, 80, 100)']);
  if (dominantColorsCache.has(url)) {
    return Promise.resolve(dominantColorsCache.get(url));
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;

        const buckets = new Map();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const brightness = (r * 299 + g * 587 + b * 114) / 1000;
          if (brightness < 30 || brightness > 230) continue;

          const qr = Math.round(r / 32) * 32;
          const qg = Math.round(g / 32) * 32;
          const qb = Math.round(b / 32) * 32;
          const key = `${qr},${qg},${qb}`;
          buckets.set(key, (buckets.get(key) || 0) + 1);
        }

        const sorted = Array.from(buckets.entries()).sort((a, b) => b[1] - a[1]);
        const c1 = sorted[0] ? `rgb(${sorted[0][0]})` : 'rgb(80, 100, 140)';
        const c2 = sorted[1] ? `rgb(${sorted[1][0]})` : sorted[0] ? `rgb(${sorted[0][0]})` : 'rgb(140, 80, 100)';

        const result = [c1, c2];
        dominantColorsCache.set(url, result);
        capMap(dominantColorsCache, 300);
        canvas.width = 0;
        canvas.height = 0;
        img.onload = null;
        img.onerror = null;
        img.src = '';
        resolve(result);
      } catch (e) {
        const fallback = ['rgb(80, 100, 140)', 'rgb(140, 80, 100)'];
        dominantColorsCache.set(url, fallback);
        img.onload = null;
        img.onerror = null;
        resolve(fallback);
      }
    };
    img.onerror = () => {
      if (img.crossOrigin) {
        img.crossOrigin = null;
        img.src = url;
        return;
      }
      const fallback = ['rgb(80, 100, 140)', 'rgb(140, 80, 100)'];
      dominantColorsCache.set(url, fallback);
      img.onload = null;
      img.onerror = null;
      resolve(fallback);
    };
    img.src = url;
  });
}

// A round glow that fades like a blurred one (what blur(80px) saturate(1.8) made of a plain gradient)
function ambientGlow(color, at) {
  const [r, g, b] = (String(color).match(/\d+/g) || [80, 100, 140]).map(Number);
  const lum = 0.213 * r + 0.715 * g + 0.072 * b;
  const rgb = [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, lum + (v - lum) * 1.8)))).join(', ');
  const stops = [[0.73, 0], [0.64, 18], [0.42, 36], [0.18, 55], [0.06, 68], [0, 84]].map(([a, p]) => `rgba(${rgb}, ${a}) ${p}%`);
  return `radial-gradient(circle 550px at ${at}, ${stops.join(', ')})`;
}

async function setHomeAmbient(url) {
  const box = document.getElementById('home-ambient');
  if (!box) return;
  const layers = box.querySelectorAll('.home-ambient-layer');
  if (!url) {
    currentAmbientUrl = null;
    layers.forEach(l => {
      l.classList.remove('on');
      l.style.background = '';
    });
    return;
  }
  currentAmbientUrl = url;
  try {
    const [c1, c2] = await getCoverDominantColors(url);
    if (currentAmbientUrl !== url) return;
    const next = layers[ambientIdx ^ 1];
    const prev = layers[ambientIdx];
    const gradient = `${ambientGlow(c1, '28% 35%')}, ${ambientGlow(c2, '72% 65%')}`;
    if (next) {
      next.style.backgroundImage = 'none';
      next.style.background = gradient;
      next.classList.add('on');
    }
    if (prev) {
      prev.classList.remove('on');
    }
    ambientIdx ^= 1;
  } catch (e) {
    console.warn('Ambient error:', e);
  }
}

function syncHomeAmbientVisibility() {
  // the home page's banner stayed above the search results and pushed the songs off a phone's screen
  if (el.viewDiscover && el.searchResultsContainer) el.viewDiscover.classList.toggle('showing-results', !el.searchResultsContainer.classList.contains('hidden'));
  const ambient = document.getElementById('home-ambient');
  if (!ambient) return;
  const isDiscoverActive = state.currentView === 'discover' && el.viewDiscover && el.viewDiscover.classList.contains('active');
  const isSearchShowing = el.searchResultsContainer && !el.searchResultsContainer.classList.contains('hidden');
  const isDiscoverEmptyShowing = el.discoverEmpty && !el.discoverEmpty.classList.contains('hidden');
  const hasModes = typeof availableModes === 'function' ? availableModes().length > 0 : true;
  const isAmbientEnabled = getAdv('my_wave_ambient', true);

  const shouldShow = isDiscoverActive && !isSearchShowing && isDiscoverEmptyShowing && hasModes && isAmbientEnabled;
  ambient.classList.toggle('ambient-hidden', !shouldShow);
  ambient.style.display = shouldShow ? '' : 'none';
}

async function updateAmbientLight(ambientEl, thumbnailUrl) {
  let url = '';
  if (typeof thumbnailUrl === 'string') {
    url = thumbnailUrl;
  } else if (typeof ambientEl === 'string') {
    if (ambientEl === 'my-wave-ambient-light' || ambientEl === 'jump-ambient-light') {
      url = typeof thumbnailUrl === 'string' ? thumbnailUrl : '';
    } else {
      url = ambientEl;
    }
  } else if (ambientEl && typeof ambientEl === 'object' && typeof thumbnailUrl === 'string') {
    url = thumbnailUrl;
  }

  syncHomeAmbientVisibility();
  setHomeAmbient(url);
}

function buildCommandPaletteRows(query) {
  const q = normalizeSearch(query);
  const rows = [];
  // actions are found by their name in the UI language or in English
  const actions = paletteActions().filter(a => !q || normalizeSearch(a.label).includes(q) || normalizeSearch(T(a.label)).includes(q));
  for (const action of actions) rows.push({ group: 'Actions', label: action.label, hint: action.hint, own: true, run: action.run });
  if (state.playlists.length) {
    const playlists = state.playlists
      .filter(p => p && typeof p.name === 'string' && (!q || normalizeSearch(p.name).includes(q)))
      .slice(0, q ? 5 : 3);
    for (const pl of playlists) {
      rows.push({ group: 'Playlists', label: pl.name, hint: Tf('{0} tracks', (pl.tracks || []).length), run: () => openPlaylistDetail(pl.id) });
    }
  }
  const seen = new Set();
  const playlistTracks = [];
  for (const pl of state.playlists) {
    if (pl && Array.isArray(pl.tracks)) playlistTracks.push(...pl.tracks);
  }
  const sources = [
    { group: 'Favorites', tracks: state.favorites },
    { group: 'In playlists', tracks: playlistTracks },
    { group: 'Queue', tracks: state.queue },
    { group: 'History', tracks: state.history },
    { group: 'Library', tracks: state.localTracks }
  ];
  for (const source of sources) {
    if (!Array.isArray(source.tracks)) continue;
    for (const track of source.tracks) {
      if (!track) continue;
      if (q && !matchesTrackQuery(track, q)) continue;
      const id = getTrackCanonicalId(track) || track.id;
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      rows.push({ group: source.group, label: track.title || 'Untitled', hint: track.artist || '', run: () => playTrack(track) });
      if (rows.length >= 24) break;
    }
    if (rows.length >= 24) break;
  }
  const trimmed = query.trim();
  if (trimmed) {
    rows.push({
      group: 'Online',
      label: Tf('Search for "{0}"', trimmed),
      hint: T('Discover'),
      run: () => {
        if (el.searchInput) el.searchInput.value = trimmed;
        performSearch(trimmed);
      }
    });
  }
  return rows;
}

function setPaletteIndex(index) {
  const rows = state.paletteRows || [];
  if (!rows.length) return;
  state.paletteIndex = Math.max(0, Math.min(rows.length - 1, index));
  const buttons = el.commandPaletteResults.querySelectorAll('.command-palette-row');
  buttons.forEach((btn, i) => btn.classList.toggle('active', i === state.paletteIndex));
  const active = buttons[state.paletteIndex];
  if (active) active.scrollIntoView({ block: 'nearest' });
}

function runPaletteRow(index) {
  const rows = state.paletteRows || [];
  const row = rows[index];
  if (!row) return;
  eclipseCloseModal(el.commandPalette);
  if (typeof row.run === 'function') row.run();
}

function renderCommandPalette(query) {
  if (!el.commandPaletteResults) return;
  const rows = buildCommandPaletteRows(query);
  state.paletteRows = rows;
  state.paletteIndex = 0;
  if (!rows.length) {
    el.commandPaletteResults.innerHTML = '<div class="command-palette-empty" data-i18n>No results</div>';
    return;
  }
  let html = '';
  let group = '';
  rows.forEach((row, i) => {
    const delay = Math.min(i, 10);
    if (row.group !== group) {
      group = row.group;
      html += `<div class="command-palette-group" style="--row-i:${delay}" data-i18n>${escapeHtml(group)}</div>`;
    }
    html += `<button type="button" class="command-palette-row${i === 0 ? ' active' : ''}" data-palette-index="${i}" style="--row-i:${delay}">
      <span class="command-palette-label"${row.own ? ' data-i18n' : ''}>${escapeHtml(row.label)}</span>
      <span class="command-palette-hint"${row.own ? ' data-i18n' : ''}>${escapeHtml(row.hint || '')}</span>
    </button>`;
  });
  el.commandPaletteResults.innerHTML = html;
  el.commandPaletteResults.querySelectorAll('[data-palette-index]').forEach((btn) => {
    btn.addEventListener('click', () => runPaletteRow(Number(btn.dataset.paletteIndex)));
    btn.addEventListener('mousemove', () => setPaletteIndex(Number(btn.dataset.paletteIndex)));
  });
}

async function loadPaletteLibrary() {
  if (Array.isArray(state.localTracks) && state.localTracks.length) return;
  try {
    const res = await fetch(`http://127.0.0.1:${state.serverPort}/api/library`);
    const tracks = await res.json();
    if (!Array.isArray(tracks)) return;
    state.localTracks = tracks;
    updateLocalBadge();
  } catch (e) {}
}

function openCommandPalette() {
  if (!el.commandPalette) return;
  el.commandPaletteInput.value = '';
  if (el.commandPaletteResults) el.commandPaletteResults.classList.add('entering');
  renderCommandPalette('');
  eclipseOpenModal(el.commandPalette);
  setTimeout(() => el.commandPaletteInput.focus(), 30);
  setTimeout(() => {
    if (el.commandPaletteResults) el.commandPaletteResults.classList.remove('entering');
  }, 420);
  loadPaletteLibrary().then(() => {
    if (el.commandPalette.classList.contains('visible')) renderCommandPalette(el.commandPaletteInput.value);
  });
}

function applyIconPack(pack) {
  if (!ICON_PACK_LABELS[pack]) pack = 'material';
  document.body.setAttribute('data-icon-pack', pack);
  const selectors = new Set([...Object.keys(ICON_PACKS.sf), ...Object.keys(ICON_PACKS.lucide), ...Object.keys(ICON_PACKS.solar)]);
  selectors.forEach((sel) => {
    const svg = document.querySelector(sel);
    if (!svg) return;
    if (svg.dataset.origSvg === undefined) svg.dataset.origSvg = svg.innerHTML;
    const shape = pack === 'material' ? svg.dataset.origSvg : (ICON_PACKS[pack] && ICON_PACKS[pack][sel]);
    if (shape !== undefined && svg.innerHTML !== shape) svg.innerHTML = shape;
  });
  const label = document.getElementById('icon-pack-label');
  if (label) I18N.text(label, ICON_PACK_LABELS[pack]);
  document.querySelectorAll('#icon-pack-menu .m3-dropdown-option').forEach((o) => o.classList.toggle('selected', o.dataset.value === pack));
}

function applyHomeAppIcon(val) {
  const src = homeIconSrc(val);
  const img = document.getElementById('nav-home-app-icon');
  const nav = document.getElementById('nav-discover');
  if (img) {
    if (src) img.src = src; else img.removeAttribute('src');
    img.classList.toggle('hidden', !src);
    img.onerror = src ? () => { if (img.getAttribute('src') === src) applyHomeAppIcon('classic'); } : null;
  }
  if (nav) nav.classList.toggle('has-app-icon', !!src);
  document.querySelectorAll('#app-icon-picker-grid .app-icon-option').forEach((b) => b.classList.toggle('active', b.dataset.icon === (src ? val : 'classic')));
}

function setHomeAppIcon(val) {
  localStorage.setItem('eclipse_app_icon', val);
  applyHomeAppIcon(val);
}

function extractCoverPalette(src) {
  const mono = [[22, 22, 26], [34, 34, 40], [48, 48, 56], [28, 28, 34], [42, 42, 50], [18, 18, 22], [58, 58, 68], [30, 30, 36], [40, 40, 46], [25, 25, 30]];
  if (!src) return Promise.resolve(mono);
  if (tvkPaletteCache.has(src)) return Promise.resolve(tvkPaletteCache.get(src));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      let out = mono;
      try {
        const c = document.createElement('canvas');
        c.width = 40;
        c.height = 40;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 40, 40);
        const data = ctx.getImageData(0, 0, 40, 40).data;
        const colorful = [];
        for (let i = 0; i < data.length; i += 8) {
          const hsl = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (hsl.l >= 12 && hsl.l <= 88 && hsl.s >= 18) colorful.push({ h: hsl.h, s: hsl.s, l: hsl.l, weight: (hsl.s / 100) * (1 - Math.abs(hsl.l - 50) / 55) });
        }
        if (colorful.length < 12) {
          out = [];
          for (let k = 0; k < 10; k++) { const v = 18 + Math.round((k / 9) * 52); out.push([v, v, Math.min(255, v + 3)]); }
        } else {
          colorful.sort((a, b) => b.weight - a.weight);
          const picked = [];
          for (let minHue = 22; picked.length < 6 && minHue >= 4; minHue -= 6) {
            for (const p of colorful) {
              if (picked.length >= 6) break;
              if (!picked.some((q) => Math.min(Math.abs(q.h - p.h), 360 - Math.abs(q.h - p.h)) < minHue && Math.abs(q.l - p.l) < 15)) picked.push(p);
            }
          }
          out = [];
          for (let i = 0; i < 10; i++) {
            const base = picked[i % picked.length];
            const shift = i >= picked.length ? (i % 2 === 0 ? 10 : -10) : 0;
            const rgb = hexToRgb(hslToHex(base.h, Math.max(35, Math.min(88, base.s)), Math.max(22, Math.min(56, base.l + shift))));
            out.push([rgb.r, rgb.g, rgb.b]);
          }
        }
      } catch (e) { out = mono; }
      if (tvkPaletteCache.size >= 80) tvkPaletteCache.delete(tvkPaletteCache.keys().next().value);
      tvkPaletteCache.set(src, out);
      resolve(out);
    };
    img.onerror = () => resolve(mono);
    img.src = src;
  });
}

function syncColorMixFallback() {
  if (typeof CSS === 'undefined' || !CSS.supports || CSS.supports('color', 'color-mix(in srgb, red 50%, transparent)')) return;
  const root = document.documentElement;
  root.classList.add('no-color-mix');
  try {
    const c = getComputedStyle(root).getPropertyValue('--md-sys-color-on-surface').trim();
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) {
      const n = parseInt(m[1], 16);
      root.style.setProperty('--lyric-unsung-fb', `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0.38)`);
    } else {
      const rgb = /(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(c);
      if (rgb) root.style.setProperty('--lyric-unsung-fb', `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0.38)`);
    }
  } catch (_) {}
}

// ---- banner effects for one song (Track art dialog): its own blur, opacity and fade ----
function trackBannerFx(art) {
  const fx = art && art.bannerFx;
  return fx && fx.enabled ? fx : null;
}

function applyTrackBannerFx(art) {
  const fx = trackBannerFx(art);
  for (const node of [document.getElementById('right-panel-banner'), document.getElementById('tv-bg')]) {
    if (!node) continue;
    node.classList.toggle('has-track-fx', !!fx);
    if (fx) {
      node.style.setProperty('--banner-blur', `${document.body.classList.contains('perf') ? 0 : fx.blur}px`);
      node.style.setProperty('--banner-opacity', String(fx.opacity / 100));
      node.style.setProperty('--banner-fade-base', `${fx.fade}%`);
    } else {
      node.style.removeProperty('--banner-blur');
      node.style.removeProperty('--banner-opacity');
      node.style.removeProperty('--banner-fade-base');
    }
  }
}

function renderTrackBannerFxControls(track, art) {
  const toggle = document.getElementById('btn-track-banner-custom-fx');
  const box = document.getElementById('track-banner-fx-controls');
  const sliders = { blur: document.getElementById('slider-track-banner-blur'), opacity: document.getElementById('slider-track-banner-opacity'), fade: document.getElementById('slider-track-banner-fade') };
  const vals = { blur: document.getElementById('val-track-banner-blur'), opacity: document.getElementById('val-track-banner-opacity'), fade: document.getElementById('val-track-banner-fade') };
  if (!toggle || !box) return;
  // a song without its own effects starts from the ones in Settings
  const global = {
    blur: parseInt(localStorage.getItem('eclipse_banner_blur') || '3', 10),
    opacity: parseInt(localStorage.getItem('eclipse_banner_opacity') || '100', 10),
    fade: parseInt(localStorage.getItem('eclipse_banner_fade') || '100', 10),
  };
  const fx = (art && art.bannerFx) || {};
  const cur = { blur: fx.blur !== undefined ? fx.blur : global.blur, opacity: fx.opacity !== undefined ? fx.opacity : global.opacity, fade: fx.fade !== undefined ? fx.fade : global.fade };
  const on = !!fx.enabled;
  const unit = { blur: 'px', opacity: '%', fade: '%' };
  toggle.classList.toggle('active', on);
  box.style.display = on ? 'flex' : 'none';
  for (const k of Object.keys(sliders)) {
    if (sliders[k]) sliders[k].value = cur[k];
    if (vals[k]) vals[k].textContent = `${cur[k]}${unit[k]}`;
  }
  const save = () => {
    const next = { enabled: toggle.classList.contains('active') };
    for (const k of Object.keys(sliders)) next[k] = sliders[k] ? parseInt(sliders[k].value, 10) : cur[k];
    setTrackArt(track, { bannerFx: next });
    if (state.currentTrack && isSameTrack(state.currentTrack, track)) applyTrackBannerFx(getTrackArt(track));
    if (state.isTvKaraokeOpen) syncTvBanner();
  };
  toggle.onclick = () => {
    const next = !toggle.classList.contains('active');
    toggle.classList.toggle('active', next);
    box.style.display = next ? 'flex' : 'none';
    save();
  };
  for (const k of Object.keys(sliders)) {
    if (!sliders[k]) continue;
    sliders[k].oninput = () => { if (vals[k]) vals[k].textContent = `${sliders[k].value}${unit[k]}`; save(); };
  }
}
