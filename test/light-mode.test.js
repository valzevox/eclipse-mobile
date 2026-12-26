// Light mode: colours written by hand must follow the theme (--ink-rgb, --bar-rgb), or text turns white on white.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'mobile.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test('white by hand is only used over pictures, in Pure Black and in the variable itself', () => {
  const bad = rules.filter((r) => /rgba\(\s*255\s*,\s*255\s*,\s*255|(^|[\s;])color:\s*#fff(fff)?\b/i.test(r.body.replace(/var\([^;]*\)/g, '')) && !/hero-|pure-black|body\.canvas-video #tv-karaoke/.test(r.sel)); // the last one: words over a playing clip
  assert.deepEqual(bad.map((r) => r.sel), []);
});

test('the bars use the theme glass, and light mode turns both colours around', () => {
  for (const bar of ['html.is-mobile .playbar', 'html.is-mobile .sidebar']) {
    assert.ok(rules.some((r) => r.sel === bar && r.body.includes('rgba(var(--bar-rgb)')), bar);
  }
  const light = rules.find((r) => r.sel === 'body.theme-light' && r.body.includes('--ink-rgb'));
  assert.match(light.body, /--ink-rgb: 28, 27, 31; --bar-rgb: 250/);
});

test('Pure Black leaves light mode alone', () => {
  const black = rules.filter((r) => r.sel.includes('pure-black-mode'));
  assert.ok(black.length >= 3);
  for (const r of black) for (const s of r.sel.split(',')) assert.match(s, /body:not\(\.theme-light\)/);
});

test('old WebViews get the unsung lyrics colour again when the theme changes', () => {
  const theme = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'modules', 'theme.js'), 'utf8');
  const apply = theme.slice(theme.indexOf('function applyTheme('), theme.indexOf('onEffectiveModeChanged(mode);', theme.indexOf('function applyTheme(')));
  assert.match(apply, /classList\.toggle\('theme-light'[\s\S]*syncColorMixFallback\(\)/);
});
