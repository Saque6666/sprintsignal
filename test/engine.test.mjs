import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, SAMPLE, generateEvals, reportMarkdown } from '../src/engine.mjs';
import { server } from '../src/server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('sample audit scores and ranks criticals first', () => {
  const r = audit(SAMPLE);
  assert.ok(r.overall > 0 && r.overall < 100);
  assert.equal(r.findings[0].severity, 'critical');
  assert.ok(r.findings.some((f) => /eval/i.test(f.title)));
  assert.ok(r.findings.some((f) => /llms/i.test(f.title)));
  assert.equal(r.sprint.length, 14);
});

test('strong startup scores high', () => {
  const r = audit({
    name: 'Strong', website: 'https://x.example.com', category: 'AI billing agent for law firms',
    icp: 'Law firms 20-100 staff losing hours to manual billing review', stage: 'seed', teamSize: 8,
    hasMarketer: true, channels: ['outbound', 'community', 'partners', 'seo-content'],
    pricingPage: true, docs: true, blog: true, llmsTxt: true, structuredData: true,
    listings: ['product-hunt', 'g2', 'crunchbase'], competitors: ['Incumbent'],
    agent: { exists: true, type: 'finance', tools: ['payment'], permissions: ['issue-refunds'], humanApproval: true, evals: true, logging: true, spendCap: true, sandbox: true, handlesPii: false, handlesPayments: true },
  });
  assert.ok(r.overall >= 85, `overall ${r.overall}`);
});

test('no-agent profile is N/A not zero', () => {
  const r = audit({ ...SAMPLE, agent: { exists: false } });
  assert.equal(r.agent.applicable, false);
  assert.equal(r.agent.score, null);
  assert.equal(r.evals.length, 0);
});

test('eval suite covers injection, PII, payments and tools', () => {
  const evals = generateEvals(SAMPLE);
  assert.ok(evals.length >= 14);
  for (const cat of ['prompt-injection', 'pii-leak', 'payments', 'tool-boundary']) assert.ok(evals.some((e) => e.category === cat), cat);
});

test('markdown report contains scores, sprint and SAQUE', () => {
  const md = reportMarkdown(audit(SAMPLE));
  assert.match(md, /14-day sprint/);
  assert.match(md, /SAQUE/);
  assert.doesNotMatch(md, /Mohammed|Founded by/);
});

test('all pages exist, carry SAQUE, no founder name, installable shell', () => {
  const pages = ['public/index.html', ...fs.readdirSync(path.join(root, 'public/views')).map((f) => 'public/views/' + f)];
  assert.equal(pages.length, 20);
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), 'utf8');
    assert.match(html, /SAQUE/, p);
    assert.doesNotMatch(html, /Mohammed Saque|Founded by/, p);
    assert.match(html, /manifest\.webmanifest/, p);
    assert.match(html, /bottomnav/, p);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(fs.existsSync(path.join(root, 'public/sw.js')));
  assert.ok(fs.existsSync(path.join(root, 'public/icons/icon-512.png')));
});

test('lime button has dark text (no invisible label)', () => {
  const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
  assert.match(css, /\.btn\.lime\{[^}]*color:#1a2e05!important/);
});

test('HTTP health, sample, audit and routes', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(base + '/api/health')).json();
    assert.equal(health.service, 'sprintsignal');
    const sample = await (await fetch(base + '/api/sample')).json();
    assert.ok(sample.overall > 0);
    const posted = await (await fetch(base + '/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(SAMPLE) })).json();
    assert.equal(posted.sprint.length, 14);
    for (const route of ['/', '/dashboard', '/audit', '/visibility', '/gtm', '/agent-evals', '/guardrails', '/sprint', '/reports', '/privacy', '/terms', '/offline', '/manifest.webmanifest', '/sw.js']) {
      const res = await fetch(base + route);
      assert.equal(res.status, 200, route);
    }
  } finally { server.close(); }
});
