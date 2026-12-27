// SprintSignal v3.0 — Vercel Blob storage adapter (zero dependencies).
// Adapted from the proven LRLink blob-store.mjs pattern (same REST
// contract, SprintSignal keys — no LRLink-specific keys copied).
//
// Transport mirrors the @vercel/blob SDK (v3) REST contract exactly:
//   PUT  https://vercel.com/api/blob/?pathname=<key>
//        headers: authorization Bearer <BLOB_READ_WRITE_TOKEN>,
//        x-api-version: 13, x-vercel-blob-store-id, x-vercel-blob-access:
//        private, x-content-type, x-add-random-suffix: 0,
//        x-allow-overwrite: 1 (documents are rewritten on every save)
//   GET  https://<storeId>.private.blob.vercel-storage.com/<key>
//        with authorization Bearer <token> (404 → null)
// The store ID is parsed from the token itself
// (`vercel_blob_rw_<storeId>_…`, leading `store_` stripped).
// The token comes from BLOB_READ_WRITE_TOKEN (auto-provisioned by
// Vercel when the store is linked to the project — never hard-code it).
//
// Honest limits:
// - Writes are last-write-wins on one JSON document per collection.
//   Fine for a single-founder account; a multi-writer production
//   deployment wants a real database (Postgres) instead.
// - A Blob PUT is a full-document rewrite, so very large documents
//   get slower; the data document is capped on save (see data-store.mjs).
// - If BLOB_READ_WRITE_TOKEN is absent the adapter is null and the
//   server falls back to file storage (local dev) or memory.
const API_BASE = 'https://vercel.com/api/blob';
const API_VERSION = '13';

export function parseStoreIdFromToken(token) {
  if (!token || typeof token !== 'string') return '';
  const parts = token.split('_');
  const raw = parts[3] || '';
  return raw.startsWith('store_') ? raw.slice('store_'.length) : raw;
}

export function createBlobClient({ token, fetchImpl = globalThis.fetch } = {}) {
  if (!token) return null;
  const storeId = parseStoreIdFromToken(token);
  if (!storeId) return null;
  const put = async (key, data, contentType = 'application/octet-stream') => {
    const params = new URLSearchParams({ pathname: key });
    const headers = {
      authorization: `Bearer ${token}`,
      'x-api-version': API_VERSION,
      'x-vercel-blob-store-id': storeId,
      'x-api-blob-request-id': `${storeId}:${Date.now()}:${Math.random().toString(16).slice(2)}`,
      'x-api-blob-request-attempt': '0',
      'x-vercel-blob-access': 'private',
      'x-content-type': contentType,
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
    };
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchImpl(`${API_BASE}/?${params.toString()}`, {
        method: 'PUT', headers: { ...headers, 'x-api-blob-request-attempt': String(attempt) }, body: data,
      });
      if (res.ok) {
        const out = await res.json().catch(() => ({}));
        return { url: out.url || null, downloadUrl: out.downloadUrl || null, pathname: out.pathname || key };
      }
      const text = await res.text().catch(() => '');
      lastErr = new Error(`blob put ${key} failed (${res.status}): ${text.slice(0, 200)}`);
      if (res.status < 500 && res.status !== 429) break;
    }
    throw lastErr;
  };
  return {
    tokenPresent: true,
    storeId,
    put,
    async putText(key, text) {
      return put(key, text, 'application/json; charset=utf-8');
    },
    async get(key) {
      const url = `https://${storeId}.private.blob.vercel-storage.com/${encodeURIComponent(key).replaceAll('%2F', '/')}`;
      const res = await fetchImpl(url, { method: 'GET', headers: { authorization: `Bearer ${token}` } });
      if (res.status === 404) return null;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`blob get ${key} failed (${res.status}): ${text.slice(0, 200)}`);
      }
      return Buffer.from(await res.arrayBuffer());
    },
    async getText(key) {
      const buf = await this.get(key);
      return buf === null ? null : buf.toString('utf8');
    },
  };
}

export function createBlobClientFromEnv(env = process.env, fetchImpl = globalThis.fetch) {
  return createBlobClient({ token: env.BLOB_READ_WRITE_TOKEN || null, fetchImpl });
}

export const BLOB_KEYS = {
  accounts: 'sprintsignal/accounts.json',
  data: 'sprintsignal/data.json',
};
