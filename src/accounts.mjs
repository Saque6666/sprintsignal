// SprintSignal v3.0 — founder accounts (pairing-code sign-in).
// Adapted from the proven LRLink accounts.mjs pattern (same API shape:
// create / login / accountForToken / logout / count, scrypt-hashed
// pairing codes, 30-day sessions, rate-limited login). No passwords,
// no email provider. A founder creates an account, gets an account ID
// + pairing code (scrypt-hashed, shown once at creation), and signs in
// on any device with those two values. Sessions last 30 days. The
// pairing code is the credential and must be kept secret; a managed
// provider (OIDC / phone-OTP) is the production step.
//
// Persistence is injected ({ load, save }) so the server can back it
// with Vercel Blob (primary) + local file (dev) + memory fallback.
// This module never touches the filesystem or the network itself.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_ATTEMPT_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_ATTEMPT_MAX = 5;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makePairingCode(random = randomBytes) {
  const bytes = random(9);
  let code = '';
  for (let i = 0; i < 9; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${code.slice(0, 3)}-${code.slice(3, 6)}-${code.slice(6, 9)}`;
}

function hashCode(code, salt) {
  return scryptSync(code, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}

export function publicAccount(account) {
  return { id: account.id, displayName: account.displayName, role: account.role,
    createdAt: account.createdAt };
}

export class AccountStore {
  constructor({ load, save, now = () => Date.now() } = {}) {
    this._load = load || (async () => ({ accounts: {}, sessions: {} }));
    this._save = save || (async () => {});
    this.now = now;
    this._dataPromise = null;
    this.loginAttempts = new Map();
  }

  async _data() {
    if (!this._dataPromise) {
      this._dataPromise = this._load().then((d) => ({
        accounts: d?.accounts ?? {}, sessions: d?.sessions ?? {},
      })).catch(() => ({ accounts: {}, sessions: {} }));
    }
    return this._dataPromise;
  }

  async _persist(data) {
    try { await this._save(data); } catch { /* memory fallback already holds it */ }
  }

  /** Create an account. Returns { account, pairingCode, token } — code shown once. */
  async create({ displayName } = {}) {
    if (typeof displayName !== 'string' || !displayName.trim() || displayName.length > 60) {
      throw new Error('displayName is required (max 60 chars)');
    }
    const data = await this._data();
    const id = `ss_${randomBytes(6).toString('hex')}`;
    const pairingCode = makePairingCode();
    const salt = randomBytes(16).toString('hex');
    const account = {
      id, displayName: displayName.trim(), role: 'founder',
      createdAt: new Date(this.now()).toISOString(),
      codeSalt: salt, codeHash: hashCode(pairingCode, salt),
    };
    data.accounts[id] = account;
    const token = this._newSession(data, id);
    await this._persist(data);
    return { account: publicAccount(account), pairingCode, token };
  }

  _newSession(data, accountId) {
    const token = randomBytes(32).toString('hex');
    data.sessions[token] = { accountId, createdAt: new Date(this.now()).toISOString(),
      expiresAt: new Date(this.now() + SESSION_TTL_MS).toISOString() };
    return token;
  }

  _checkRateLimit(accountId) {
    const now = this.now();
    const attempts = (this.loginAttempts.get(accountId) ?? []).filter((t) => now - t < LOGIN_ATTEMPT_WINDOW_MS);
    if (attempts.length >= LOGIN_ATTEMPT_MAX) return false;
    attempts.push(now);
    this.loginAttempts.set(accountId, attempts);
    return true;
  }

  /** Sign in with account ID + pairing code. Returns { account, token } or { error }. */
  async login(accountId, pairingCode) {
    const data = await this._data();
    const account = data.accounts[accountId];
    if (!account) return { error: 'account not found' };
    if (!this._checkRateLimit(accountId)) return { error: 'too many attempts — wait 5 minutes', rateLimited: true };
    if (typeof pairingCode !== 'string') return { error: 'pairing code is required' };
    const presented = Buffer.from(hashCode(pairingCode.trim().toUpperCase(), account.codeSalt), 'hex');
    const expected = Buffer.from(account.codeHash, 'hex');
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
      return { error: 'pairing code did not match' };
    }
    const token = this._newSession(data, accountId);
    await this._persist(data);
    return { account: publicAccount(account), token };
  }

  async accountForToken(token) {
    if (!token) return null;
    const data = await this._data();
    const session = data.sessions[token];
    if (!session) return null;
    if (Date.parse(session.expiresAt) <= this.now()) {
      delete data.sessions[token];
      await this._persist(data);
      return null;
    }
    const account = data.accounts[session.accountId];
    return account ? publicAccount(account) : null;
  }

  async logout(token) {
    if (!token) return;
    const data = await this._data();
    delete data.sessions[token];
    await this._persist(data);
  }

  async count() {
    const data = await this._data();
    return Object.keys(data.accounts).length;
  }
}
