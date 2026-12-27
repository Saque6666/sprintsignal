import test from 'node:test';
import assert from 'node:assert/strict';
import {
  audit, auditVisibility, citationTracking, competitorCompare, probeSite, searchWeb,
  parseDuckDuckGoHtml, parseBingRss, parseCompetitors, measuredProfileFromProbe,
  validateCitationEntry, addCitationLogEntry, citationLogStats, citationQueries,
} from '../src/engine.mjs';

// ---- mock fetch: routes by URL, never touches the network ----
const resp = (status, body, url = '') => ({ status, ok: status >= 200 && status < 300, url, text: async () => body });
const ddgResult = (url, title) => `<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&amp;rut=abc">${title}</a>`;
const ddgHtml = (items) => `<html><body><div class="results">${items.map(([u, t]) => ddgResult(u, t)).join('')}</div></body></html>`;
const bingRss = (items) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>${items.map(([u, t]) => `<item><title>${t}</title><link>${u}</link></item>`).join('')}</channel></rss>`;
const ANOMALY = '<html><body><div class="anomaly-modal__box">bot check</div></body></html>';

const BRAND_HOME = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication"}</script></head>
<body><a href="/docs">Docs</a><a href="/blog">Blog</a><a href="/pricing">Pricing</a>
<script type="application/ld+json">{"@type":"FAQPage"}</script><p>Testimonial from a happy customer</p></body></html>`;

const STRONG_HOME = `<html><head><script type="application/ld+json">{"@context":"https://schema.org"}</script></head>
<body><a href="/docs">Docs</a><a href="/blog">Blog</a><a href="/pricing">Pricing</a><a href="/security">Security</a>
<a href="/case-studies/acme">Case study</a><p>Testimonial one</p><p>Testimonial two</p>
<iframe src="https://www.youtube.com/embed/demo"></iframe></body></html>`;
const BARE_HOME = '<html><body><p>Hello, we sell software.</p></body></html>';

function siteFetch(sites) {
  return async (url) => {
    const u = String(url);
    if (u.startsWith('https://html.duckduckgo.com/html/')) {
      const q = new URL(u).searchParams.get('q') || '';
      if (q.includes('official website')) return resp(200, ddgHtml([])); // no such rival found
      if (q.includes('best')) return resp(200, ddgHtml([
        ['https://other.example.com/a', 'Other tool'],
        ['https://acme-agents.example.com/', 'Acme Agents — AI support agent'],
        ['https://www.intercom.com/', 'Intercom Fin — support'],
      ]));
      return resp(200, ddgHtml([
        ['https://www.intercom.com/', 'Intercom Fin — support'],
        ['https://other.example.com/b', 'Another tool'],
      ]));
    }
    if (u.startsWith('https://www.bing.com/search')) return resp(200, bingRss([]));
    const hit = sites?.[u];
    if (hit) return resp(hit.status, hit.body ?? '', u);
    return resp(404, '', u);
  };
}

const BRAND_SITES = {
  'https://acme-agents.example.com/': { status: 200, body: BRAND_HOME },
  'https://acme-agents.example.com/llms.txt': { status: 200, body: '# Acme Agents\n' },
  'https://acme-agents.example.com/robots.txt': { status: 200, body: 'User-agent: *\n' },
  'https://acme-agents.example.com/sitemap.xml': { status: 404, body: '' },
};

const PROFILE = {
  name: 'Acme Agents', website: 'https://acme-agents.example.com',
  category: 'AI support agent for Shopify stores', icp: 'Shopify stores doing $50k-$500k/mo with 2-10 support staff',
  competitors: ['Intercom Fin'],
};

test('cited=true only when the brand appears in fetched results', async () => {
  const c = await citationTracking(PROFILE, { fetchImpl: siteFetch(BRAND_SITES) });
  assert.equal(c.measured, true);
  assert.equal(c.checks.length, 6, '5 buyer questions + brand query');
  assert.equal(c.queries.length, 5);
  const best = c.checks.find((x) => x.query.includes('best'));
  assert.equal(best.status, 'ok');
  assert.equal(best.brandCited, true);
  assert.equal(best.position, 2);
  assert.equal(best.evidenceUrl, 'https://acme-agents.example.com/');
  assert.equal(best.source, 'duckduckgo');
  const others = c.checks.filter((x) => !x.query.includes('best'));
  for (const o of others) { assert.equal(o.brandCited, false, o.query); assert.equal(o.position, null, o.query); }
  assert.equal(c.citedCount, 1);
  assert.equal(c.shareOfVoice, 17); // 1 of 6 live checks
  assert.ok(best.rivalsCited.some((r) => r.name === 'Intercom Fin' && r.position === 3));
  assert.ok(!('mock' in c));
  assert.ok(c.method.includes('not a live answer') || c.method.includes('NOT a live answer'));
});

test('unavailable search yields no invented score', async () => {
  const failing = async () => { throw new Error('network down'); };
  const c = await citationTracking(PROFILE, { fetchImpl: failing });
  assert.equal(c.measured, true);
  assert.equal(c.status, 'unavailable');
  assert.equal(c.shareOfVoice, null);
  assert.equal(c.citedCount, 0);
  assert.equal(c.measuredChecks, 0);
  for (const check of c.checks) {
    assert.equal(check.status, 'unavailable', check.query);
    assert.equal(check.brandCited, null);
    assert.equal(check.position, null);
  }
  assert.ok(c.errors.length > 0);
});

test('DuckDuckGo bot-check falls back to Bing and records the source', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.startsWith('https://html.duckduckgo.com/html/')) return resp(200, ANOMALY);
    if (u.startsWith('https://www.bing.com/search')) return resp(200, bingRss([
      ['https://acme-agents.example.com/', 'Acme Agents — AI support agent'],
      ['https://other.example.com/a', 'Other tool'],
    ]));
    return resp(404, '');
  };
  const s = await searchWeb('best AI support agent', { fetchImpl });
  assert.equal(s.status, 'ok');
  assert.equal(s.source, 'bing');
  assert.equal(s.fallback, true);
  assert.equal(s.results[0].position, 1);
  assert.equal(s.results[0].url, 'https://acme-agents.example.com/');
  const parsed = parseDuckDuckGoHtml(ANOMALY);
  assert.equal(parsed.length, 0);
  assert.equal(parseBingRss(bingRss([['https://x.example.com/', 'X']])).length, 1);
});

test('probeSite records llms.txt, schema.org, FAQ and sitemap truthfully', async () => {
  const probe = await probeSite('https://acme-agents.example.com', { fetchImpl: siteFetch(BRAND_SITES) });
  assert.equal(probe.ok, true);
  assert.equal(probe.llmsTxt.exists, true);
  assert.equal(probe.llmsTxt.status, 200);
  assert.equal(probe.robotsTxt.exists, true);
  assert.equal(probe.sitemap.exists, false);
  assert.equal(probe.homepage.hasSchema, true);
  assert.equal(probe.homepage.hasFaq, true);
  assert.equal(probe.homepage.hasDocsLink, true);
  assert.equal(probe.homepage.hasPricingLink, true);
  assert.ok(probe.citableSurface.includes('llms.txt'));
  assert.ok(probe.citableSurface.includes('schema.org structured data'));
  const missing = await probeSite('https://no-such-site.example.com', { fetchImpl: siteFetch({}) });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'unavailable');
});

test('rival scores differ when rival sites differ — same rules, measured evidence', async () => {
  const sites = {
    'https://strong-rival.example.com/': { status: 200, body: STRONG_HOME },
    'https://strong-rival.example.com/llms.txt': { status: 200, body: '# Strong\n' },
    'https://strong-rival.example.com/robots.txt': { status: 200, body: '' },
    'https://strong-rival.example.com/sitemap.xml': { status: 200, body: '<urlset/>' },
    'https://bare-rival.example.com/': { status: 200, body: BARE_HOME },
    'https://bare-rival.example.com/llms.txt': { status: 404, body: '' },
    'https://bare-rival.example.com/robots.txt': { status: 404, body: '' },
    'https://bare-rival.example.com/sitemap.xml': { status: 404, body: '' },
  };
  const cmp = await competitorCompare(
    { ...PROFILE, competitors: ['Strong Rival | https://strong-rival.example.com', 'Bare Rival | https://bare-rival.example.com'] },
    { fetchImpl: siteFetch(sites) },
  );
  assert.equal(cmp.measured, true);
  assert.equal(cmp.rows.length, 5);
  const vis = cmp.rows.find((r) => r.dimension === 'AI visibility');
  const strong = vis.rivals.find((r) => r.name === 'Strong Rival');
  const bare = vis.rivals.find((r) => r.name === 'Bare Rival');
  assert.equal(strong.measured, true);
  assert.equal(bare.measured, true);
  assert.ok(strong.score > bare.score, `strong ${strong.score} vs bare ${bare.score}`);
  assert.equal(strong.score, 80); // website + llms.txt + schema + docs + blog, no listings measured
  assert.equal(bare.score, 10); // website only
  assert.equal(strong.evidence.llmsTxt, true);
  assert.equal(bare.evidence.llmsTxt, false);
  const proof = cmp.rows.find((r) => r.dimension === 'Proof');
  assert.ok(proof.rivals.find((r) => r.name === 'Strong Rival').score > proof.rivals.find((r) => r.name === 'Bare Rival').score);
  const gtm = cmp.rows.find((r) => r.dimension === 'GTM readiness');
  for (const r of gtm.rivals) { assert.equal(r.score, null); assert.equal(r.measured, false); }
  const strongAvg = cmp.rivals.find((r) => r.name === 'Strong Rival');
  assert.ok(strongAvg.average > cmp.rivals.find((r) => r.name === 'Bare Rival').average);
  // Scores equal the same audit rules applied to the measured profile — not estimates.
  const strongProbe = await probeSite('https://strong-rival.example.com', { fetchImpl: siteFetch(sites) });
  assert.equal(auditVisibility(measuredProfileFromProbe('Strong Rival', 'https://strong-rival.example.com', strongProbe)).score, strong.score);
  assert.deepEqual(parseCompetitors(['A | https://a.example.com', 'B']), [{ name: 'A', website: 'https://a.example.com' }, { name: 'B', website: null }]);
});

test('unresolved rival is reported unmeasured, never estimated', async () => {
  const cmp = await competitorCompare(
    { ...PROFILE, competitors: ['Ghost Corp'] },
    { fetchImpl: siteFetch({}) }, // search returns no results for the rival
  );
  const ghost = cmp.rivals.find((r) => r.name === 'Ghost Corp');
  assert.equal(ghost.measured, false);
  assert.equal(ghost.status, 'unresolved');
  assert.equal(ghost.average, null);
  for (const row of cmp.rows) {
    const cell = row.rivals.find((r) => r.name === 'Ghost Corp');
    assert.equal(cell.score, null);
    assert.equal(cell.measured, false);
  }
});

test('manual citation log validates entries and drives byAssistant + trend', () => {
  assert.equal(validateCitationEntry({}).valid, false);
  assert.equal(validateCitationEntry({ assistant: 'ChatGPT', query: 'q', cited: 'yes' }).valid, false);
  assert.equal(validateCitationEntry({ assistant: 'ChatGPT', query: 'q', cited: true, position: 0 }).valid, false);
  assert.equal(validateCitationEntry({ assistant: 'ChatGPT', query: 'q', cited: true, sourceUrl: 'not-a-url' }).valid, false);
  const bad = addCitationLogEntry([], { assistant: 'ChatGPT', query: '', cited: true });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
  const now = new Date().toISOString();
  let log = [];
  const r1 = addCitationLogEntry(log, { assistant: 'ChatGPT', query: 'best AI support agent?', cited: true, position: 1, sourceUrl: 'https://chatgpt.com/share/x', checkedAt: now, note: 'cited first' });
  assert.equal(r1.ok, true);
  log = r1.log;
  const r2 = addCitationLogEntry(log, { assistant: 'Claude', query: 'best AI support agent?', cited: false, position: null, checkedAt: now });
  log = r2.log;
  assert.equal(log.length, 2);
  const stats = citationLogStats(log);
  const gpt = stats.byAssistant.find((a) => a.assistant === 'ChatGPT');
  assert.deepEqual([gpt.cited, gpt.total, gpt.share], [1, 1, 100]);
  const claude = stats.byAssistant.find((a) => a.assistant === 'Claude');
  assert.deepEqual([claude.cited, claude.total, claude.share], [0, 1, 0]);
  assert.equal(stats.byAssistant.find((a) => a.assistant === 'Perplexity').total, 0);
  assert.equal(stats.byAssistant.find((a) => a.assistant === 'Perplexity').share, null);
  const thisWeek = stats.trend[stats.trend.length - 1];
  assert.equal(thisWeek.entries, 2);
  assert.equal(thisWeek.share, 50);
});

test('citationTracking folds the manual log into byAssistant and trend', async () => {
  const now = new Date().toISOString();
  const log = [
    { assistant: 'Perplexity', query: 'best AI support agent?', cited: true, position: 2, sourceUrl: 'https://www.perplexity.ai/search/x', checkedAt: now, note: '' },
    { assistant: 'Perplexity', query: 'alternatives?', cited: false, position: null, sourceUrl: null, checkedAt: now, note: '' },
  ];
  const c = await citationTracking(PROFILE, { fetchImpl: siteFetch(BRAND_SITES), citationLog: log });
  assert.equal(c.logEntries, 2);
  const perp = c.byAssistant.find((a) => a.assistant === 'Perplexity');
  assert.deepEqual([perp.cited, perp.total, perp.share], [1, 2, 50]);
});

test('audit() without measure makes no network calls and shows no mock', async () => {
  const throwing = async () => { throw new Error('must not be called'); };
  const r = await audit(PROFILE, { measure: false, fetchImpl: throwing });
  assert.equal(r.citations.measured, false);
  assert.equal(r.citations.status, 'not-measured');
  assert.equal(r.citations.shareOfVoice, null);
  assert.equal(r.competitorCompare.measured, false);
  assert.equal('mock' in r.citations, false);
  assert.equal(r.citations.mock, undefined);
  assert.ok(r.overall > 0);
});

test('audit() with measure:true returns measured citations and competitors', async () => {
  const r = await audit(
    { ...PROFILE, competitors: ['Strong Rival | https://strong-rival.example.com'] },
    { measure: true, fetchImpl: siteFetch({ ...BRAND_SITES, 'https://strong-rival.example.com/': { status: 200, body: STRONG_HOME }, 'https://strong-rival.example.com/llms.txt': { status: 200, body: '' }, 'https://strong-rival.example.com/robots.txt': { status: 200, body: '' }, 'https://strong-rival.example.com/sitemap.xml': { status: 404, body: '' } }) },
  );
  assert.equal(r.citations.measured, true);
  assert.equal(r.citations.shareOfVoice, 17);
  assert.equal(r.competitorCompare.measured, true);
  assert.equal(r.competitorCompare.rows.length, 5);
  assert.equal(citationQueries(PROFILE).length, 5);
});
