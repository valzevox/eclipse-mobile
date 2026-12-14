// The app shell (src/renderer) is split like eclipse-pc's renderer: modules/*.js (loaded first, in index.html order) + app.js.
// Tests that read the app's source read all of it, in the order the page loads it.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', 'src', 'renderer');

function appScriptFiles() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const files = [...html.matchAll(/<script src="(modules\/[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
  files.push('app.js');
  return files;
}

function readAppSource() {
  return appScriptFiles().map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
}

module.exports = { appScriptFiles, readAppSource };
