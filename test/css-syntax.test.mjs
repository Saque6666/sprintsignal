import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');

// Regression test for v3.1.1: the stylesheet header comment was unclosed
// ("No legacy palette. *" instead of "*/"), so browsers treated the entire
// design system — :root, body, .top, .hero, .btn, .card, .grid, sidebar —
// as one giant comment up to line 57 and rendered the site unstyled.
// Textual "token present" checks did NOT catch it, because the tokens were
// still in the file — just inside a comment. This test parses like a browser.

function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      // An unclosed comment swallows the rest of the file in a browser.
      if (end === -1) return out;
      i = end + 2;
    } else {
      out += src[i];
      i += 1;
    }
  }
  return out;
}

test('stylesheet comments are balanced (no unclosed comment)', () => {
  const opens = (css.match(/\/\*/g) || []).length;
  const closes = (css.match(/\*\//g) || []).length;
  assert.equal(opens, closes, `unbalanced CSS comments: ${opens} opens vs ${closes} closes`);
});

test('design system survives comment-stripping, as a browser sees it', () => {
  const visible = stripComments(css);
  // These rules must be live CSS, not swallowed inside a comment.
  for (const rule of [':root{', 'body{', '.top{', '.hero', '.btn{', '.card', '.grid', '.side']) {
    assert.ok(visible.includes(rule), `rule ${rule} is missing after comment-stripping — likely inside an unclosed comment`);
  }
  assert.ok(visible.includes('--ink:#0B1220'), ':root --ink token not visible to browser');
  assert.ok(visible.includes('--accent:#4F46E5'), ':root --accent token not visible to browser');
});

test('stylesheet braces and parens are balanced', () => {
  const visible = stripComments(css);
  const count = (s, c) => [...s].filter((ch) => ch === c).length;
  assert.equal(count(visible, '{'), count(visible, '}'), 'unbalanced braces');
  assert.equal(count(visible, '('), count(visible, ')'), 'unbalanced parens');
  assert.ok(!visible.includes('/*'), 'stray comment opener survived stripping');
});
