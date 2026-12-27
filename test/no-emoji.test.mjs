import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = ['public/index.html', ...fs.readdirSync(path.join(root, 'public/views')).map((f) => 'public/views/' + f)];
const jsFiles = ['public/app.js', 'public/engine.mjs'];

// Pictographic emoji / dingbats that render in colour on phones (blue person,
// red chart, teal satellite, green flask, …). Plain text glyphs ✓ (U+2713) and
// ✗ (U+2717) are monochrome and inherit the surrounding colour, so they are
// excluded from the banned range below.
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{2712}\u{2714}-\u{2716}\u{2718}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;

test('no coloured emoji in any page or client JS', () => {
  for (const f of [...pages, ...jsFiles]) {
    const body = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(body, EMOJI, `${f} still contains a coloured emoji`);
  }
});

test('header profile button is a black/gold SVG, not the blue person emoji', () => {
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.ok(!html.includes('👤'), `${p} still has the blue person emoji`);
    assert.ok(html.includes('aria-label="Profile"'), `${p} missing profile button`);
    assert.ok(html.includes('<circle cx="12" cy="8" r="4" fill="#0A0A0A"'), `${p} profile icon is not the black/gold SVG`);
    assert.ok(html.includes('fill="#C9A227"'), `${p} profile icon missing gold`);
  }
});

test('footer logo is the black + gold bars mark, not the red chart emoji', () => {
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.ok(!html.includes('📈'), `${p} still has the red chart emoji in the footer`);
    assert.ok(html.includes('class="footlogo"'), `${p} footer logo is not the black + gold mark`);
  }
  const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
  assert.ok(css.includes('.footlogo'), 'missing .footlogo styles');
});
