import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
const pages = ['public/index.html', ...fs.readdirSync(path.join(root, 'public/views')).map((f) => 'public/views/' + f)];

const FORBIDDEN = ['#a3e635', '#052e16', '#14532d', '#65a30d', '#f4f7ec', '#f7fee7', '#d9f99d', '#ecfccb', '#bef264', '#e7f3cf'];

test('design tokens: new palette present', () => {
  for (const hex of ['#0B1220', '#4F46E5', '#4338CA', '#EEF2FF', '#0891B2', '#059669', '#D97706', '#DC2626', '#475569', '#94A3B8', '#E2E8F0', '#1E293B', '#F1F5F9', '#818CF8', '#111A2E']) {
    assert.ok(css.includes(hex), `missing token ${hex}`);
  }
});

test('design tokens: no legacy green/lime hexes anywhere in public styles', () => {
  const lower = css.toLowerCase();
  for (const hex of FORBIDDEN) assert.ok(!lower.includes(hex), `legacy hex still present: ${hex}`);
  assert.doesNotMatch(css, /lime|forest|cream/i);
});

test('design tokens: no legacy hexes in any HTML page, app.js or manifest', () => {
  const files = [...pages, 'public/app.js', 'public/manifest.webmanifest', 'public/sw.js'];
  for (const f of files) {
    const body = fs.readFileSync(path.join(root, f), 'utf8').toLowerCase();
    for (const hex of FORBIDDEN) assert.ok(!body.includes(hex), `${f} still contains ${hex}`);
  }
});

test('primary button is solid indigo with white text', () => {
  assert.match(css, /\.btn\{[^}]*background:var\(--accent\)/);
  assert.match(css, /\.btn\{[^}]*color:#fff!important/);
  assert.match(css, /--accent:#4F46E5/);
  // Contrast: #4F46E5 on white = 6.29:1; hover #4338CA on white = 7.90:1.
  assert.match(css, /--accent-hover:#4338CA/);
  assert.doesNotMatch(css, /\.btn\.lime/);
});

test('light and dark theme blocks exist', () => {
  assert.match(css, /:root\{[^}]*--bg:#F8FAFC/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--bg:#0B1220/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--card:#111A2E/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--ink:#F1F5F9/);
  assert.match(css, /--accent:#818CF8/); // lightened indigo for text on dark
});

test('all pages reference styles.css with ?v=3.1.0 and ink theme-color', () => {
  assert.equal(pages.length, 25);
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.ok(html.includes('/styles.css?v=3.1.0'), `${p} missing styles.css?v=3.1.0`);
    assert.ok(html.includes('content="#0B1220"'), `${p} missing ink theme-color`);
    assert.doesNotMatch(html, /\?v=3\.0\.0/, p);
    assert.doesNotMatch(html, /btn lime/, p);
  }
});

test('hero is light ink-on-white with indigo eyebrow pill and one indigo CTA', () => {
  const home = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  assert.match(home, /<span class="accent">found<\/span>/);
  assert.doesNotMatch(home, /class="lime"/);
  assert.match(css, /\.hero\{[^}]*background:var\(--card\)/);
  assert.match(css, /\.pill\{[^}]*background:var\(--accent-soft\)/);
  assert.match(css, /\.hero \.btn\.ghost\{[^}]*color:var\(--ink\)/);
});

test('version 3.1.0 everywhere it is shown', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.1.0');
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  assert.ok(sw.includes('sprintsignal-v3.1.0'), 'service worker cache name');
  assert.doesNotMatch(sw, /3\.0\.0/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.theme_color, '#0B1220');
  assert.equal(manifest.background_color, '#0B1220');
  const server = fs.readFileSync(path.join(root, 'src/server.mjs'), 'utf8');
  assert.match(server, /const VERSION = '3\.1\.0'/);
});

test('typography and component tokens', () => {
  assert.match(css, /font-family:Inter,system-ui/);
  assert.match(css, /letter-spacing:-.02em/);
  assert.match(css, /line-height:1\.6/);
  assert.match(css, /--radius:12px/);
  assert.match(css, /--shadow:0 1px 3px rgba\(15,23,42,\.06\)/);
  assert.match(css, /\.side a\.active\{[^}]*background:var\(--accent-soft\)/);
  assert.match(css, /\.bar i\{[^}]*background:var\(--accent\)/);
  assert.match(css, /footer\{[^}]*background:#0B1220/);
  assert.match(css, /\.bottomnav\{[^}]*background:#0B1220/);
  assert.match(css, /\.top\{[^}]*backdrop-filter:blur\(12px\)/);
});
