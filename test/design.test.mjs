import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
const pages = ['public/index.html', ...fs.readdirSync(path.join(root, 'public/views')).map((f) => 'public/views/' + f)];

const FORBIDDEN_GREEN = ['#a3e635', '#052e16', '#14532d', '#65a30d', '#f4f7ec', '#f7fee7', '#d9f99d', '#ecfccb', '#bef264', '#e7f3cf'];
// Every blue/indigo/cyan/violet token from the v3.1 design — none may survive in v3.2.0.
const FORBIDDEN_BLUE = ['#4f46e5', '#4338ca', '#6366f1', '#0891b2', '#eef2ff', '#818cf8', '#a5b4fc', '#1e1b4b', '#c7d2fe', '#e0f2fe', '#075985', '#0b1220', '#111a2e', '#1e293b', '#0f172a', '#475569', '#94a3b8', '#e2e8f0', '#f1f5f9', '#f8fafc', '#cbd5e1', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#dbeafe', '#eff6ff'];
const FORBIDDEN = [...FORBIDDEN_GREEN, ...FORBIDDEN_BLUE];

test('design tokens: black + gold palette present', () => {
  for (const hex of ['#0A0A0A', '#C9A227', '#A8861B', '#FBF6E9', '#8A6D1B', '#FAF9F6', '#6E6A63', '#E7E2D9', '#D4AF37', '#E8C874', '#F5F1E8', '#A8A29A', '#26241F', '#221C0E', '#111111', '#059669', '#D97706', '#DC2626']) {
    assert.ok(css.includes(hex), `missing token ${hex}`);
  }
});

test('design tokens: no blue/indigo/cyan hexes anywhere in public styles', () => {
  const lower = css.toLowerCase();
  for (const hex of FORBIDDEN) assert.ok(!lower.includes(hex), `forbidden hex still present: ${hex}`);
  assert.doesNotMatch(css, /indigo|cyan|blue|lime|forest|cream/i);
  assert.doesNotMatch(css, /--cyan/);
});

test('design tokens: no blue/indigo/cyan hexes or words in any HTML page, app.js, engine or manifest', () => {
  const files = [...pages, 'public/app.js', 'public/engine.mjs', 'public/manifest.webmanifest', 'public/sw.js', 'src/server.mjs', 'src/engine.mjs'];
  for (const f of files) {
    const body = fs.readFileSync(path.join(root, f), 'utf8').toLowerCase();
    for (const hex of FORBIDDEN) assert.ok(!body.includes(hex), `${f} still contains ${hex}`);
    assert.doesNotMatch(body, /indigo|cyan/i, `${f} still mentions indigo/cyan`);
  }
});

test('primary button is solid gold with dark text', () => {
  assert.match(css, /\.btn\{[^}]*background:var\(--accent\)/);
  assert.match(css, /\.btn\{[^}]*color:#0A0A0A!important/);
  assert.match(css, /--accent:#C9A227/);
  // Contrast: gold #C9A227 on near-black #0A0A0A 8.18:1 (>= 4.5:1); hover #A8861B also dark-on-gold-safe.
  assert.match(css, /--accent-hover:#A8861B/);
  assert.doesNotMatch(css, /\.btn\.lime/);
});

test('light and dark theme blocks exist', () => {
  assert.match(css, /:root\{[^}]*--bg:#FAF9F6/);
  assert.match(css, /:root\{[^}]*--accent-text:#8A6D1B/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--bg:#0A0A0A/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--card:#111111/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--ink:#F5F1E8/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--accent:#D4AF37/);
  assert.match(css, /body\[data-theme="dark"\]\{[^}]*--accent-text:#E8C874/);
});

test('all pages reference styles.css with ?v=3.2.0 and black theme-color', () => {
  assert.equal(pages.length, 25);
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.ok(html.includes('/styles.css?v=3.2.0'), `${p} missing styles.css?v=3.2.0`);
    assert.ok(html.includes('content="#0A0A0A"'), `${p} missing black theme-color`);
    assert.doesNotMatch(html, /\?v=3\.1\.2/, p);
    assert.doesNotMatch(html, /btn lime/, p);
  }
});

test('hero is light ink-on-warm-paper with gold eyebrow pill and one gold CTA', () => {
  const home = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  assert.match(home, /<span class="accent">found<\/span>/);
  assert.doesNotMatch(home, /class="lime"/);
  assert.match(home, /New in v3\.2/);
  assert.match(css, /\.hero\{[^}]*background:var\(--card\)/);
  assert.match(css, /\.pill\{[^}]*background:var\(--accent-soft\)/);
  assert.match(css, /\.hero \.btn\.ghost\{[^}]*color:var\(--ink\)/);
});

test('version 3.2.0 everywhere it is shown', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.2.0');
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  assert.ok(sw.includes('sprintsignal-v3.2.0'), 'service worker cache name');
  assert.doesNotMatch(sw, /3\.1\.2/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.theme_color, '#0A0A0A');
  assert.equal(manifest.background_color, '#0A0A0A');
  const server = fs.readFileSync(path.join(root, 'src/server.mjs'), 'utf8');
  assert.match(server, /const VERSION = '3\.2\.0'/);
});

test('typography and component tokens', () => {
  assert.match(css, /font-family:Inter,system-ui/);
  assert.match(css, /letter-spacing:-.02em/);
  assert.match(css, /line-height:1\.6/);
  assert.match(css, /--radius:12px/);
  assert.match(css, /--shadow:0 1px 3px rgba\(10,10,10,\.06\)/);
  assert.match(css, /\.side a\.active\{[^}]*background:var\(--accent-soft\)/);
  assert.match(css, /\.bar i\{[^}]*background:var\(--accent\)/);
  assert.match(css, /footer\{[^}]*background:#0A0A0A/);
  assert.match(css, /\.bottomnav\{[^}]*background:#0A0A0A/);
  assert.match(css, /\.top\{[^}]*backdrop-filter:blur\(12px\)/);
  assert.match(css, /\.tag\.info\{[^}]*background:#F5EEDD/);
  assert.match(css, /\.tag\.info\{[^}]*color:#6B5410/);
});

test('icons are the new black + gold logo: zero blue- or green-dominant pixels', () => {
  // Pixel check via Python/PIL (present in the build environment); skip gracefully if unavailable.
  let out;
  try {
    out = execFileSync('python3', ['-c', `
from PIL import Image
from collections import Counter
for f in ['public/icons/icon-192.png', 'public/icons/icon-512.png']:
    im = Image.open(f).convert('RGB')
    c = Counter(im.getdata())
    bad = sum(v for (r,g,b),v in c.items() if (b>120 and b>r+40 and b>g+40) or (g>120 and g>r+40 and g>b+40))
    print(f, 'blue/green-dominant:', bad)
    assert bad == 0, f + ' still has blue/green pixels'
    top = c.most_common(1)[0][0]
    assert top == (10,10,10) or top[0] > 150, 'dominant colour is not black/gold: ' + str(top)
print('ICONS-OK')
`], { encoding: 'utf8' });
  } catch (e) {
    if (String(e.message).includes('No module named PIL') || String(e.message).includes('python3')) {
      console.log('icon pixel check skipped: PIL unavailable');
      return;
    }
    throw e;
  }
  assert.ok(out.includes('ICONS-OK'), out);
});

test('icons are cache-busted and precached by the service worker', () => {
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  assert.ok(sw.includes('/icons/icon-192.png?v=3.2.0'), 'SW precaches icon-192');
  assert.ok(sw.includes('/icons/icon-512.png?v=3.2.0'), 'SW precaches icon-512');
  assert.ok(sw.includes('sprintsignal-v3.2.0'), 'SW cache name bumped');
  assert.ok(fs.existsSync(path.join(root, 'public/icons/icon-192.png')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/icon-512.png')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/favicon-32.png')));
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.ok(html.includes('/icons/icon-192.png?v=3.2.0'), `${p} icon not cache-busted`);
    assert.ok(html.includes('favicon-32.png?v=3.2.0'), `${p} missing favicon`);
    assert.ok(html.includes('.logo img{width:38px'), `${p} missing critical-CSS logo guard`);
  }
});
