// Builds the iOS web bundle into www/: Eclipse's desktop frontend (src/renderer) + src/server/server.js running in-app.
import { build, transformSync } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfoScript } from '../tools/build-info.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');
const shim = (n) => join(root, 'mobile', 'shims', `${n}.js`);
const renderer = join(root, 'src', 'renderer');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// Only first-party Eclipse modules (inside repo and outside node_modules) swap to mobile shims.
const swapLocal = {
  name: 'eclipse-ios-swaps',
  setup(b) {
    // src/server and src/shared reach these as ./x, ../shared/x or ../server/x (same layout as eclipse-pc)
    b.onResolve({ filter: /^\.\.?\/(?:(?:\.\.\/)*(?:shared|server)\/)?(platform|tools|logger|audio-output)$/ }, (a) => {
      const normImporter = (a.importer || '').replace(/\\/g, '/');
      const normRoot = root.replace(/\\/g, '/');
      const isFirstParty = normImporter.startsWith(normRoot) && !normImporter.includes('/node_modules/');
      return isFirstParty ? { path: shim(a.path.split('/').pop()) } : undefined;
    });
  },
};

const result = await build({
  entryPoints: [join(root, 'mobile', 'bridge.js')],
  outfile: join(out, 'mobile-bridge.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['safari16'],
  minify: true,
  sourcemap: (process.argv.includes('--debug') || process.env.ECLIPSE_DEBUG === '1') ? 'linked' : false,
  legalComments: 'none',
  alias: {
    fs: shim('fs'), http: shim('http'), https: shim('https'), child_process: shim('child_process'),
    os: shim('os'), url: shim('url'), string_decoder: shim('string_decoder'), crypto: shim('crypto'),
    electron: shim('electron'), zlib: shim('zlib'), dns: shim('dns'), net: shim('net'), path: 'path-browserify', events: 'events', buffer: 'buffer',
  },
  inject: [join(root, 'mobile', 'globals.js')],
  define: { 'process.env.NODE_ENV': '"production"', 'require.main': 'undefined' },
  plugins: [swapLocal],
  metafile: process.argv.includes('--debug') || process.env.ECLIPSE_DEBUG === '1',
  logLevel: 'warning',
});

if ((process.argv.includes('--debug') || process.env.ECLIPSE_DEBUG === '1') && result.metafile) {
  writeFileSync(join(out, 'meta.json'), JSON.stringify(result.metafile));
}

// Same layout as eclipse-pc's renderer: app shell at the root, everything else in its feature folder
for (const f of ['styles.css']) cpSync(join(renderer, f), join(out, f));
// the renderer reaches the repo's assets/ as ../../assets/ (like eclipse-pc); in www/ they sit next to index.html
const wwwAssets = (text) => text.split('../../assets/').join('assets/');
writeFileSync(join(out, 'app.js'), wwwAssets(readFileSync(join(renderer, 'app.js'), 'utf8')));
for (const d of ['audio', 'automix', 'modules', 'lyrics', 'library', 'mv', 'ui', 'features']) cpSync(join(renderer, d), join(out, d), { recursive: true });
// iOS or Android is read at runtime; CI fills in the commit and run number
const infoJs = buildInfoScript('android');
writeFileSync(join(renderer, 'build-info.js'), infoJs);
writeFileSync(join(out, 'build-info.js'), infoJs);
cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });
cpSync(join(root, 'mobile', 'mobile.css'), join(out, 'mobile.css'));
cpSync(join(root, 'mobile', 'mobile-ui.js'), join(out, 'mobile-ui.js'));
cpSync(join(root, 'mobile', 'mini-island.js'), join(out, 'mini-island.js'));

// profiles-core.js stays the first script: everything after it (mobile-bridge.js too) sees the open profile's storage
let html = wwwAssets(readFileSync(join(renderer, 'index.html'), 'utf8'));
// browser scripts the page shares with src/server (../shared/x.js, like eclipse-pc) go to www/shared/
mkdirSync(join(out, 'shared'), { recursive: true });
for (const m of html.matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"><\/script>/g)) cpSync(join(root, 'src', 'shared', m[1]), join(out, 'shared', m[1]));
html = html.split('<script src="../shared/').join('<script src="shared/');
html = html
  .replace('<meta name="viewport"', '<meta name="viewport-desktop"')
  .replace('<head>', '<head>\n  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">')
  .replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="mobile.css">')
  .replace('<script src="audio/audio.js"></script>', '<script src="mobile-bridge.js"></script>\n  <script src="audio/audio.js"></script>')
  .replace('<script src="app.js"></script>', '<script src="app.js"></script>\n  <script src="mobile-ui.js"></script>\n  <script src="mini-island.js"></script>');
writeFileSync(join(out, 'index.html'), html);

// The WebView keeps the text of every script in memory, and twice as much for one with a single letter outside Latin-1:
// no comments, and such letters as \u escapes. Names and lines stay readable for the error log.
const ascii = (js, name) => {
  if (/\\[^\x00-\x7f]/.test(js)) throw new Error(`${name}: a backslash in front of a non-ASCII letter`);
  // esbuild leaves the letters inside regular expressions as they are; \u works there too
  return js.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
};
for (const f of readdirSync(out, { recursive: true })) {
  if (!/\.js$/.test(f) || /^assets/.test(f)) continue;
  const js = readFileSync(join(out, f), 'utf8');
  writeFileSync(join(out, f), ascii(f === 'mobile-bridge.js' ? js : transformSync(js, { charset: 'ascii', legalComments: 'none', logLevel: 'warning' }).code, f));
}
console.log('www/ ready');
