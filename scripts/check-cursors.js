#!/usr/bin/env node
// Enforces that the whole site uses the cursor pack (public/assets/cursors.css).  Run: npm run check:cursors
// Fails (exit 1) when it finds
//   1. a raw cursor keyword/url, e.g.  cursor:pointer  or  el.style.cursor = 'wait'   (use var(--cur-pointer, pointer))
//   2. an HTML page, or a page template inside api/*.js, that doesn't load /assets/cursors.css
// `cursor:none` and `cursor:inherit` are allowed.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'tools', 'scripts']);
const SKIP_FILES = new Set(['public/assets/cursors.css', 'public/assets/cursors.js']);
const EXT = /\.(html|css|js|json)$/;
const RAW_DECL = /cursor\s*:\s*(?!var\(|none\b|inherit\b)[^\s;}"'`)]+/gi;
const RAW_JS = /\.style\s*(?:\.cursor|\[\s*['"]cursor['"]\s*\])\s*=(?!\s*['"`](?:none|inherit)['"`])/gi;
const LINK = '/assets/cursors.css';

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); }
    else if (EXT.test(e.name) && !SKIP_FILES.has(rel)) files.push(rel);
  }
})(root);

const problems = [];
const lineOf = (s, i) => s.slice(0, i).split('\n').length;
const snippet = (s, i) => s.slice(Math.max(0, i - 25), i + 55).replace(/\s+/g, ' ');

for (const rel of files) {
  const s = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const re of [RAW_DECL, RAW_JS]) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(s));) problems.push(`${rel}:${lineOf(s, m.index)}  raw cursor  …${snippet(s, m.index)}…`);
  }
  if (rel.endsWith('.html') && !s.includes(LINK)) problems.push(`${rel}  does not load ${LINK}`);
  // templates that build whole pages in server code must load it too
  if (rel.startsWith('api/') && rel.endsWith('.js')) {
    const pages = (s.match(/<!doctype html>/gi) || []).length;
    const links = s.split(LINK).length - 1;
    if (pages > links) problems.push(`${rel}  has ${pages} page template(s) but only ${links} load ${LINK}`);
  }
}

if (problems.length) {
  console.error('Cursor pack check FAILED:\n  ' + problems.join('\n  '));
  console.error('\nUse var(--cur-<keyword>, <keyword>) for cursors and load /assets/cursors.css on every page (see README, "Cursors").');
  process.exit(1);
}
console.log(`Cursor pack check passed (${files.length} files scanned).`);
