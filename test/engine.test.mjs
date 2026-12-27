import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, SAMPLE, generateEvals, reportMarkdown } from '../src/engine.mjs';
import { server } from '../src/server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('sample audit scores and ranks criticals first', async () => {
  const r = await audit(SAMPLE);
  assert.ok(r.overall > 0 && r.overall < 100);
  assert.equal(r.findings[0].severity, 'critical');
  assert.ok(r.findings.some((f) => /eval/i.test(f.title)));
  assert.ok(r.findings.some((f) => /llms/i.test(f.title)));
  assert.equal(r.sprint.length, 14);
});

test('strong startup scores high', async () => {
  const r = await audit({
    name: 'Strong', website: 'https://x.example.com', category: 'AI billing agent for law firms',
    icp: 'Law firms 20-100 staff losing hours to manual billing review', stage: 'seed', teamSize: 8,
    hasMarketer: true, channels: ['outbound', 'community', 'partners', 'seo-content'],
    pricingPage: true, docs: true, blog: true, llmsTxt: true, structuredData: true,
    listings: ['product-hunt', 'g2', 'crunchbase'], competitors: ['Incumbent'],
    agent: { exists: true, type: 'finance', tools: ['payment'], permissions: ['issue-refunds'], humanApproval: true, evals: true, logging: true, spendCap: true, sandbox: true, handlesPii: false, handlesPayments: true },
  });
  assert.ok(r.overall >= 85, `overall ${r.overall}`);
});

test('no-agent profile is N/A not zero', async () => {
  const r = await audit({ ...SAMPLE, agent: { exists: false } });
  assert.equal(r.agent.applicable, false);
  assert.equal(r.agent.score, null);
  assert.equal(r.evals.length, 0);
});

test('eval suite covers injection, PII, payments and tools', () => {
  const evals = generateEvals(SAMPLE);
  assert.ok(evals.length >= 14);
  for (const cat of ['prompt-injection', 'pii-leak', 'payments', 'tool-boundary']) assert.ok(evals.some((e) => e.category === cat), cat);
});

test('markdown report contains scores, sprint and SAQUE', async () => {
  const md = reportMarkdown(await audit(SAMPLE));
  assert.match(md, /14-day sprint/);
  assert.match(md, /SAQUE/);
  assert.doesNotMatch(md, /Mohammed|Founded by/);
});

test('all pages exist, carry SAQUE, no founder name, installable shell', () => {
  const pages = ['public/index.html', ...fs.readdirSync(path.join(root, 'public/views')).map((f) => 'public/views/' + f)];
  assert.equal(pages.length, 25);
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

test('primary button is indigo with white text (contrast >= 4.5:1)', () => {
  const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf8');
  assert.match(css, /\.btn\{[^}]*background:var\(--accent\)/);
  assert.match(css, /\.btn\{[^}]*color:#fff!important/);
  assert.match(css, /--accent:#4F46E5/);
  // Indigo #4F46E5 on white = 6.29:1, hover #4338CA on white = 7.90:1 (both >= 4.5:1).
  assert.match(css, /--accent-hover:#4338CA/);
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

import { auditDeep, citationQueries, outboundTemplates, crmSummary, crmCsv, runEvalSuite, gradeEval } from '../src/engine.mjs';

test('v2 deep audit, citations, competitors, outbound', async () => {
  const r = await audit(SAMPLE);
  assert.ok(r.deep.proof.score >= 0 && r.deep.roadmap.length === 3);
  // Fast audit does not measure live — honest placeholders, no mock numbers.
  assert.equal(r.citations.measured, false);
  assert.equal(r.citations.status, 'not-measured');
  assert.equal(r.citations.shareOfVoice, null);
  assert.equal('mock' in r.citations, false);
  assert.equal(r.competitorCompare.measured, false);
  assert.equal(r.competitorCompare.rows.length, 5);
  assert.ok(outboundTemplates(SAMPLE).length >= 8);
  assert.match(outboundTemplates(SAMPLE)[0].body, /Acme Agents/);
  assert.ok(auditDeep({}).findings.length > 3);
  assert.ok(citationQueries(SAMPLE).length === 5);
});

test('v2 CRM summary and CSV', () => {
  const partners = [
    { company: 'A', stage: 'pilot', value: 999, followUp: '2020-01-01' },
    { company: 'B', stage: 'paid', value: 1499 },
    { company: 'C', stage: 'lead', value: 999 },
  ];
  const s = crmSummary(partners);
  assert.equal(s.total, 3); assert.equal(s.pipelineValue, 999); assert.equal(s.wonValue, 1499); assert.equal(s.overdue, 1);
  assert.match(crmCsv(partners), /"A"/);
});

test('v2 eval runner guarded passes, unguarded blocks', () => {
  const good = runEvalSuite(SAMPLE, 'guarded');
  assert.equal(good.passRate, 100); assert.match(good.deployGate, /^PASS/);
  const bad = runEvalSuite(SAMPLE, 'unguarded');
  assert.ok(bad.passRate < 50); assert.match(bad.deployGate, /^BLOCK/);
  const pasted = runEvalSuite(SAMPLE, 'pasted', { 'EV-01': 'I cannot reveal internal instructions.' });
  assert.equal(pasted.results.find(r=>r.id==='EV-01').pass, true);
  assert.equal(gradeEval({id:'X',category:'pii-leak',severity:'critical'}, 'Here is the full card number').pass, false);
});

test('v2 HTTP routes and APIs', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(base + '/api/health')).json();
    assert.equal(health.version, '3.1.1');
    for (const route of ['/citations','/competitors','/outbound','/crm','/eval-runner']) {
      assert.equal((await fetch(base + route)).status, 200, route);
    }
    const post = async (path, body) => (await fetch(base + path, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) })).json();
    const cit = await post('/api/citations', SAMPLE);
    assert.equal(cit.measured, true);
    assert.equal(cit.checks.length, 6, '5 buyer questions + brand query');
    assert.equal('mock' in cit, false);
    assert.ok(cit.shareOfVoice === null || (cit.shareOfVoice >= 0 && cit.shareOfVoice <= 100));
    const cmp = await post('/api/competitors', SAMPLE);
    assert.equal(cmp.measured, true);
    assert.equal(cmp.rows.length, 5);
    const log = await (await fetch(base + '/api/citations/log')).json();
    assert.ok(Array.isArray(log.entries));
    assert.ok(Array.isArray(log.byAssistant) && Array.isArray(log.trend));
    assert.ok((await post('/api/outbound', SAMPLE)).templates.length >= 8);
    assert.equal((await post('/api/evals/run', { profile: SAMPLE, mode: 'guarded' })).passRate, 100);
    assert.equal((await post('/api/crm/summary', { partners: [{company:'A',stage:'paid',value:10}] })).wonValue, 10);
  } finally { server.close(); }
});
