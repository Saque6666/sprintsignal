import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DataStore, emptyData, sanitizeData, DATA_KEYS } from '../src/data-store.mjs';
import { createBlobClient } from '../src/blob-store.mjs';

// --- mock Blob client: a Map standing in for the Vercel Blob store ---
function mockBlob() {
  const map = new Map();
  return {
    map,
    async getText(key) { return map.has(key) ? map.get(key) : null; },
    async putText(key, text) { map.set(key, text); return { pathname: key }; },
  };
}

const sampleDoc = () => ({
  profile: { name: 'Acme Agents', website: 'https://acme.example.com' },
  audits: [{ overall: 72, date: '2026-12-27' }],
  sprintProgress: { 1: true, 2: false },
  partners: [{ company: 'Northwind', stage: 'pilot', value: 999 }],
  citationLog: [{ date: '2026-12-27', assistant: 'ChatGPT', query: 'best billing agent?', cited: true }],
  evalRuns: [{ date: '2026-12-27', passRate: 100, deployGate: 'PASS' }],
  activityLog: [{ ts: '2026-12-27T00:00:00Z', type: 'audit' }],
});

test('empty document has every v3 key with safe defaults', () => {
  const d = emptyData();
  assert.equal(d.version, 3);
  assert.deepEqual(Object.keys(d).sort(), [...DATA_KEYS, 'version'].sort());
  assert.equal(d.profile, null);
  assert.deepEqual(d.audits, []);
  assert.deepEqual(d.sprintProgress, {});
});

test('sanitize drops unknown keys, coerces bad types, caps lists', () => {
  const dirty = {
    ...sampleDoc(),
    audits: Array.from({ length: 150 }, (_, i) => ({ id: i })),
    partners: Array.from({ length: 600 }, (_, i) => ({ company: `C${i}` })),
    citationLog: 'not-an-array',
    sprintProgress: [1, 2],
    profile: 'not-an-object',
    injected: { evil: true },
    version: 99,
  };
  const clean = sanitizeData(dirty);
  assert.equal(clean.version, 3);
  assert.equal(clean.injected, undefined);
  assert.equal(clean.audits.length, 100);
  assert.equal(clean.partners.length, 500);
  assert.deepEqual(clean.citationLog, []);
  assert.deepEqual(clean.sprintProgress, {});
  assert.equal(clean.profile, null);
  assert.equal(clean.evalRuns.length, 1);
});

test('replace stores the document and get returns it; non-objects throw', async () => {
  let saved = null;
  const store = new DataStore({
    load: async () => null,
    save: async (doc) => { saved = doc; },
  });
  assert.deepEqual(await store.get(), emptyData());
  const stored = await store.replace(sampleDoc());
  assert.equal(stored.profile.name, 'Acme Agents');
  assert.equal(saved.profile.name, 'Acme Agents');
  assert.deepEqual(await store.get(), stored);
  await assert.rejects(() => store.replace(null), /must be a JSON object/);
  await assert.rejects(() => store.replace([1, 2]), /must be a JSON object/);
  await assert.rejects(() => store.replace('nope'), /must be a JSON object/);
});

test('data persists across store restarts via mock Blob load/save', async () => {
  const blob = mockBlob();
  const load = async () => { const t = await blob.getText('sprintsignal/data.json'); return t ? JSON.parse(t) : null; };
  const save = async (doc) => { await blob.putText('sprintsignal/data.json', JSON.stringify(doc)); };
  const first = new DataStore({ load, save });
  await first.replace(sampleDoc());
  assert.ok(blob.map.has('sprintsignal/data.json'));
  // New store instance, same mock Blob (as if a new serverless invocation).
  const second = new DataStore({ load, save });
  const loaded = await second.get();
  assert.equal(loaded.profile.name, 'Acme Agents');
  assert.equal(loaded.partners[0].company, 'Northwind');
  assert.equal(loaded.citationLog[0].assistant, 'ChatGPT');
  assert.equal(loaded.evalRuns[0].passRate, 100);
});

test('missing Blob document (404) starts empty; corrupt JSON starts empty', async () => {
  const blob = mockBlob();
  const store = new DataStore({
    load: async () => { const t = await blob.getText('sprintsignal/data.json'); return t ? JSON.parse(t) : null; },
    save: async () => {},
  });
  assert.deepEqual(await store.get(), emptyData());
  blob.map.set('sprintsignal/data.json', '{not json');
  const corrupt = new DataStore({
    load: async () => JSON.parse(await blob.getText('sprintsignal/data.json')),
    save: async () => {},
  });
  assert.deepEqual(await corrupt.get(), emptyData());
});

test('blob client is null without a token; parseStoreId handles token shapes', async () => {
  assert.equal(createBlobClient({ token: null }), null);
  assert.equal(createBlobClient({ token: '' }), null);
  assert.equal(createBlobClient({ token: 'vercel_blob_rw_c03Rn5C7Al10kq1A_test' }).storeId, 'c03Rn5C7Al10kq1A');
  // A fetch-backed client round-trips through a mock fetch impl.
  const seen = [];
  const fakeFetch = async (url, opts) => {
    seen.push({ url, method: opts.method });
    if (opts.method === 'PUT') return { ok: true, json: async () => ({ pathname: 'sprintsignal/data.json' }) };
    return { status: 404, ok: false, text: async () => 'not found' };
  };
  const client = createBlobClient({ token: 'vercel_blob_rw_teststore_abcdef', fetchImpl: fakeFetch });
  assert.equal(client.tokenPresent, true);
  await client.putText('sprintsignal/data.json', '{"a":1}');
  assert.equal(await client.getText('sprintsignal/data.json'), null); // 404 → null
  assert.ok(seen.some((s) => s.url.includes('vercel.com/api/blob')));
  assert.ok(seen.some((s) => s.url.includes('teststore.private.blob.vercel-storage.com')));
});

// --- HTTP integration: accounts + data endpoints end to end ---
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sprintsignal-v3-'));
process.env.SPRINTSIGNAL_DATA = path.join(tmpDir, 'data.json');
process.env.SPRINTSIGNAL_ACCOUNTS = path.join(tmpDir, 'accounts.json');
const { server } = await import('../src/server.mjs');

const req = async (base, p, { method = 'GET', body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* non-JSON (export is JSON too) */ }
  return { status: res.status, headers: res.headers, body: parsed, text };
};

test('HTTP: accounts + data flow end to end', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // Health reports v3 and the file backend (no Blob token in tests).
    const health = await req(base, '/api/health');
    assert.equal(health.body.version, '3.0.0');
    assert.equal(health.body.storage.backend, 'file');
    assert.equal(health.body.storage.blobConfigured, false);

    // Data endpoints require auth.
    assert.equal((await req(base, '/api/data')).status, 401);
    assert.equal((await req(base, '/api/data', { token: 'bogus' })).status, 401);
    assert.equal((await req(base, '/api/session')).status, 401);

    // Create an account: 201, pairing code shown once, token issued.
    const created = await req(base, '/api/accounts', { method: 'POST', body: { displayName: 'Acme Founder' } });
    assert.equal(created.status, 201, created.text);
    assert.match(created.body.account.id, /^ss_/);
    assert.match(created.body.pairingCode, /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
    assert.ok(created.body.token);
    const { account, pairingCode, token } = created.body;

    // Session works with the creation token.
    const session = await req(base, '/api/session', { token });
    assert.equal(session.status, 200);
    assert.equal(session.body.account.id, account.id);

    // Login with the pairing code issues a second token; wrong code is 401.
    const login = await req(base, '/api/accounts/login', { method: 'POST', body: { accountId: account.id, pairingCode } });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    assert.equal((await req(base, '/api/accounts/login', { method: 'POST', body: { accountId: account.id, pairingCode: 'AAA-AAA-AAA' } })).status, 401);
    assert.equal((await req(base, '/api/accounts/login', { method: 'POST', body: { accountId: 'ss_nope', pairingCode } })).status, 401);
    assert.equal((await req(base, '/api/accounts', { method: 'POST', body: {} })).status, 400);

    // PUT data, then GET it back — server is source of truth.
    const doc = sampleDoc();
    const put = await req(base, '/api/data', { method: 'PUT', body: doc, token });
    assert.equal(put.status, 200, put.text);
    assert.equal(put.body.profile.name, 'Acme Agents');
    assert.equal(put.body.version, 3);
    const got = await req(base, '/api/data', { token });
    assert.deepEqual(got.body, put.body);
    // Data landed in the local file fallback too.
    assert.ok(fs.existsSync(process.env.SPRINTSIGNAL_DATA));
    assert.equal(JSON.parse(fs.readFileSync(process.env.SPRINTSIGNAL_DATA, 'utf8')).partners[0].company, 'Northwind');

    // Export downloads the same document as an attachment.
    const exp = await req(base, '/api/data/export', { token });
    assert.equal(exp.status, 200);
    assert.match(exp.headers.get('content-disposition') || '', /attachment; filename="sprintsignal-data\.json"/);
    assert.equal(JSON.parse(exp.text).profile.name, 'Acme Agents');
    assert.equal((await req(base, '/api/data/export')).status, 401);

    // Logout revokes the token.
    assert.equal((await req(base, '/api/accounts/logout', { method: 'POST', token })).status, 200);
    assert.equal((await req(base, '/api/session', { token })).status, 401);
    assert.equal((await req(base, '/api/data', { token })).status, 401);
  } finally { server.close(); }
});

test('HTTP: login rate limit returns 429 after 5 bad attempts', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const created = await req(base, '/api/accounts', { method: 'POST', body: { displayName: 'Rate Limit' } });
    const id = created.body.account.id;
    for (let i = 0; i < 5; i++) {
      assert.equal((await req(base, '/api/accounts/login', { method: 'POST', body: { accountId: id, pairingCode: 'AAA-AAA-AAA' } })).status, 401);
    }
    const sixth = await req(base, '/api/accounts/login', { method: 'POST', body: { accountId: id, pairingCode: created.body.pairingCode } });
    assert.equal(sixth.status, 429);
    assert.match(sixth.body.error, /too many attempts/);
  } finally { server.close(); }
});

test('HTTP: existing public endpoints still work unchanged (v3)', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const sample = await req(base, '/api/sample');
    assert.ok(sample.body.overall > 0);
    assert.equal(sample.body.sprint.length, 14);
    const audit = await req(base, '/api/audit', { method: 'POST', body: sample.body.profile });
    assert.ok(audit.body.overall > 0);
    assert.equal((await req(base, '/api/integrations')).body.demo, true);
    assert.equal((await req(base, '/')).status, 200);
    assert.equal((await req(base, '/api/nope')).status, 404);
  } finally { server.close(); }
});
