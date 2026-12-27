import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, SAMPLE, reportMarkdown, citationTracking, competitorCompare, outboundTemplates, runEvalSuite, runEvalSuiteWithJudge, runEvalSuiteLive, crmSummary, citationLogStats, validateCitationEntry, addCitationLogEntry } from './engine.mjs';
import { AccountStore } from './accounts.mjs';
import { DataStore } from './data-store.mjs';
import { createBlobClientFromEnv, BLOB_KEYS } from './blob-store.mjs';

const VERSION = '3.1.1';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const citationLogPath = path.join(dataDir, 'citation-log.json');

// ---------- v3.0 accounts + data document (server is source of truth) ----------
// Persistence: Vercel Blob when BLOB_READ_WRITE_TOKEN is set, else local files
// (SPRINTSIGNAL_DATA / SPRINTSIGNAL_ACCOUNTS override the paths), else memory.
const blob = createBlobClientFromEnv();
const storageBackend = blob ? 'blob' : 'file';
const fileLoad = (filePath) => async () => {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return null; }
};
const fileSave = (filePath) => async (doc) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(doc, null, 2));
};
const blobLoad = (key) => async () => {
  const text = await blob.getText(key);
  return text ? JSON.parse(text) : null;
};
const blobSave = (key) => async (doc) => { await blob.putText(key, JSON.stringify(doc)); };
const dataFile = process.env.SPRINTSIGNAL_DATA || path.join(dataDir, 'data.json');
const accountsFile = process.env.SPRINTSIGNAL_ACCOUNTS || path.join(dataDir, 'accounts.json');
const dataStore = new DataStore(blob
  ? { load: blobLoad(BLOB_KEYS.data), save: blobSave(BLOB_KEYS.data) }
  : { load: fileLoad(dataFile), save: fileSave(dataFile) });
const accountStore = new AccountStore(blob
  ? { load: blobLoad(BLOB_KEYS.accounts), save: blobSave(BLOB_KEYS.accounts) }
  : { load: fileLoad(accountsFile), save: fileSave(accountsFile) });
const bearerToken = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice('Bearer '.length) : null;
};
const requireAuth = async (req) => accountStore.accountForToken(bearerToken(req));
const ROUTES = { '/': 'index.html', '/dashboard': 'views/dashboard.html', '/audit': 'views/audit.html', '/visibility': 'views/visibility.html', '/gtm': 'views/gtm.html', '/agent-evals': 'views/agent-evals.html', '/guardrails': 'views/guardrails.html', '/sprint': 'views/sprint.html', '/reports': 'views/reports.html', '/integrations': 'views/integrations.html', '/settings': 'views/settings.html', '/profile': 'views/profile.html', '/notifications': 'views/notifications.html', '/about': 'views/about.html', '/contact': 'views/contact.html', '/privacy': 'views/privacy.html', '/terms': 'views/terms.html', '/help': 'views/help.html', '/install': 'views/install.html', '/offline': 'views/offline.html', '/citations': 'views/citations.html', '/competitors': 'views/competitors.html', '/outbound': 'views/outbound.html', '/crm': 'views/crm.html', '/eval-runner': 'views/eval-runner.html' };
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));
const readBody = (req) => new Promise((resolve) => {
  let b = '';
  req.on('data', (c) => { b += c; if (b.length > 2e6) req.destroy(); });
  req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve(null); } });
});

// Server-side citation log (data/ is gitignored). In-memory fallback if the
// filesystem is read-only (e.g. serverless), so a failed write never loses the entry for this process.
let memoryLog = null;
function loadCitationLog() {
  try {
    if (fs.existsSync(citationLogPath)) {
      const parsed = JSON.parse(fs.readFileSync(citationLogPath, 'utf8'));
      if (Array.isArray(parsed)) return parsed.filter((e) => validateCitationEntry(e).valid);
    }
  } catch { /* fall through to memory */ }
  return memoryLog || [];
}
function saveCitationLog(entries) {
  memoryLog = entries;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(citationLogPath, JSON.stringify(entries, null, 2));
    return { persisted: true };
  } catch (e) { return { persisted: false, error: String(e?.message || e) }; }
}

export const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const handle = (fn) => { Promise.resolve(fn()).catch((e) => json(res, 500, { error: String(e?.message || e) })); };
  if (p === '/api/health') return json(res, 200, { ok: true, service: 'sprintsignal', version: VERSION, pwa: true, tagline: 'Get found. Get trusted. Get customers.', storage: { backend: storageBackend, blobConfigured: !!blob } });
  if (p === '/api/sample') return handle(async () => json(res, 200, await audit(SAMPLE, { measure: false })));
  if (p === '/api/audit' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    const measure = d.measure === true || url.searchParams.get('measure') === 'live';
    const r = await audit(d, { measure, citationLog: loadCitationLog() });
    return json(res, 200, url.searchParams.get('format') === 'markdown' ? { markdown: reportMarkdown(r), ...r } : r);
  });
  // Live measured citation tracking: site probe + web-search visibility checks.
  if (p === '/api/citations' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    return json(res, 200, await citationTracking(d, { citationLog: loadCitationLog() }));
  });
  // Manual citation log (real per-assistant checks): validated, stored server-side.
  if (p === '/api/citations/log' && req.method === 'GET') return handle(async () => {
    const entries = loadCitationLog();
    return json(res, 200, { entries, ...citationLogStats(entries) });
  });
  if (p === '/api/citations/log' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    const result = addCitationLogEntry(loadCitationLog(), d);
    if (!result.ok) return json(res, 400, { error: 'Invalid citation entry', errors: result.errors });
    const saved = saveCitationLog(result.log);
    return json(res, 201, { ok: true, entry: result.entry, total: result.log.length, persisted: saved.persisted, ...(saved.error ? { persistError: saved.error } : {}) });
  });
  // Live measured competitor compare: rival sites probed and scored by the same rules.
  if (p === '/api/competitors' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    return json(res, 200, await competitorCompare(d, { rivals: d.rivals }));
  });
  if (p === '/api/outbound' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    return d ? json(res, 200, { templates: outboundTemplates(d) }) : json(res, 400, { error: 'Invalid JSON payload' });
  });
  if (p === '/api/evals/run' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    if (d.judge) return json(res, 200, await runEvalSuiteWithJudge(d.profile || d, d.mode || 'guarded', d.responses || {}));
    return json(res, 200, runEvalSuite(d.profile || d, d.mode || 'guarded', d.responses || {}));
  });
  // Live agent eval: POSTs each eval prompt to a real agent endpoint and grades
  // the real responses. `token` (optional bearer) is used server-side only for
  // these calls and is never stored or echoed back. `judge: true` asks the model
  // judge (needs OPENAI_API_KEY server-side); otherwise the transparent rubric
  // grades. Timeouts/errors are recorded as failures, never simulated.
  if (p === '/api/evals/live' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d || !d.endpoint) return json(res, 400, { error: 'endpoint (agent URL) is required' });
    try {
      const r = await runEvalSuiteLive({ endpoint: d.endpoint, token: d.token, profile: d.profile || {}, timeoutMs: d.timeoutMs, useJudge: !!d.judge });
      return json(res, 200, r);
    } catch (e) { return json(res, 400, { error: e.message }); }
  });
  if (p === '/api/crm/summary' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    return d ? json(res, 200, crmSummary(d.partners || [])) : json(res, 400, { error: 'Invalid JSON payload' });
  });
  // ---------- v3.0 accounts + data document (auth required) ----------
  if (p === '/api/accounts' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    try {
      const created = await accountStore.create({ displayName: d.displayName });
      return json(res, 201, created);
    } catch (e) { return json(res, 400, { error: e.message }); }
  });
  if (p === '/api/accounts/login' && req.method === 'POST') return handle(async () => {
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    const result = await accountStore.login(d.accountId, d.pairingCode);
    if (result.error) return json(res, result.rateLimited ? 429 : 401, { error: result.error });
    return json(res, 200, result);
  });
  if (p === '/api/accounts/logout' && req.method === 'POST') return handle(async () => {
    const account = await requireAuth(req);
    if (!account) return json(res, 401, { error: 'Unauthorized' });
    await accountStore.logout(bearerToken(req));
    return json(res, 200, { ok: true });
  });
  if (p === '/api/session') return handle(async () => {
    const account = await requireAuth(req);
    if (!account) return json(res, 401, { error: 'Unauthorized' });
    return json(res, 200, { account });
  });
  if (p === '/api/data' && req.method === 'GET') return handle(async () => {
    const account = await requireAuth(req);
    if (!account) return json(res, 401, { error: 'Unauthorized' });
    return json(res, 200, await dataStore.get());
  });
  if (p === '/api/data' && req.method === 'PUT') return handle(async () => {
    const account = await requireAuth(req);
    if (!account) return json(res, 401, { error: 'Unauthorized' });
    const d = await readBody(req);
    if (!d) return json(res, 400, { error: 'Invalid JSON payload' });
    try { return json(res, 200, await dataStore.replace(d)); }
    catch (e) { return json(res, 400, { error: e.message }); }
  });
  if (p === '/api/data/export') return handle(async () => {
    const account = await requireAuth(req);
    if (!account) return json(res, 401, { error: 'Unauthorized' });
    const doc = await dataStore.get();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="sprintsignal-data.json"', 'X-Content-Type-Options': 'nosniff' });
    return res.end(JSON.stringify(doc, null, 2));
  });
  if (p === '/api/integrations') return json(res, 200, { demo: true, note: 'Mock integrations — no credentials, no live calls.', integrations: ['product-hunt', 'g2', 'crunchbase', 'ai-citation-checks', 'slack', 'github'].map((id) => ({ id, status: 'demo' })) });
  if (p.startsWith('/api/')) return json(res, 404, { error: 'Not found' });
  const file = ROUTES[p] || p.replace(/^\//, '');
  const full = path.normalize(path.join(root, file));
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    const nf = path.join(root, 'views/offline.html');
    return send(res, 404, 'text/html; charset=utf-8', fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found');
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' || ext === '.css' || ext === '.js' || ext === '.mjs' || ext === '.png' ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  res.end(fs.readFileSync(full));
});
export default server;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  server.listen(port, () => console.log('SprintSignal http://localhost:' + port));
}
