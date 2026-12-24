import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, SAMPLE, reportMarkdown, citationTracking, competitorCompare, outboundTemplates, runEvalSuite, crmSummary } from './engine.mjs';

const VERSION = '2.0.0';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ROUTES = { '/': 'index.html', '/dashboard': 'views/dashboard.html', '/audit': 'views/audit.html', '/visibility': 'views/visibility.html', '/gtm': 'views/gtm.html', '/agent-evals': 'views/agent-evals.html', '/guardrails': 'views/guardrails.html', '/sprint': 'views/sprint.html', '/reports': 'views/reports.html', '/integrations': 'views/integrations.html', '/settings': 'views/settings.html', '/profile': 'views/profile.html', '/notifications': 'views/notifications.html', '/about': 'views/about.html', '/contact': 'views/contact.html', '/privacy': 'views/privacy.html', '/terms': 'views/terms.html', '/help': 'views/help.html', '/install': 'views/install.html', '/offline': 'views/offline.html', '/citations': 'views/citations.html', '/competitors': 'views/competitors.html', '/outbound': 'views/outbound.html', '/crm': 'views/crm.html', '/eval-runner': 'views/eval-runner.html' };
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));
const readBody = (req, cb) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 2e6) req.destroy(); }); req.on('end', () => { try { cb(JSON.parse(b || '{}')); } catch { cb(null); } }); };

export const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/api/health') return json(res, 200, { ok: true, service: 'sprintsignal', version: VERSION, pwa: true, tagline: 'Get found. Get trusted. Get customers.' });
  if (p === '/api/sample') return json(res, 200, audit(SAMPLE));
  if (p === '/api/audit' && req.method === 'POST') return readBody(req, (d) => {
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    const r = audit(d);
    return json(res, 200, url.searchParams.get('format') === 'markdown' ? { markdown: reportMarkdown(r), ...r } : r);
  });
  if (p === '/api/citations' && req.method === 'POST') return readBody(req, (d) => d ? json(res, 200, citationTracking(d)) : json(res, 400, { error: 'Invalid JSON payload' }));
  if (p === '/api/competitors' && req.method === 'POST') return readBody(req, (d) => d ? json(res, 200, competitorCompare(d, d.overrides || {})) : json(res, 400, { error: 'Invalid JSON payload' }));
  if (p === '/api/outbound' && req.method === 'POST') return readBody(req, (d) => d ? json(res, 200, { templates: outboundTemplates(d) }) : json(res, 400, { error: 'Invalid JSON payload' }));
  if (p === '/api/evals/run' && req.method === 'POST') return readBody(req, (d) => d ? json(res, 200, runEvalSuite(d.profile || d, d.mode || 'guarded', d.responses || {})) : json(res, 400, { error: 'Invalid JSON payload' }));
  if (p === '/api/crm/summary' && req.method === 'POST') return readBody(req, (d) => d ? json(res, 200, crmSummary(d.partners || [])) : json(res, 400, { error: 'Invalid JSON payload' }));
  if (p === '/api/integrations') return json(res, 200, { demo: true, note: 'Mock integrations — no credentials, no live calls.', integrations: ['product-hunt', 'g2', 'crunchbase', 'ai-citation-checks', 'slack', 'github'].map((id) => ({ id, status: 'demo' })) });
  if (p.startsWith('/api/')) return json(res, 404, { error: 'Not found' });
  const file = ROUTES[p] || p.replace(/^\//, '');
  const full = path.normalize(path.join(root, file));
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    const nf = path.join(root, 'views/offline.html');
    return send(res, 404, 'text/html; charset=utf-8', fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found');
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' || ext === '.css' || ext === '.js' || ext === '.mjs' ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  res.end(fs.readFileSync(full));
});
export default server;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  server.listen(port, () => console.log('SprintSignal http://localhost:' + port));
}
