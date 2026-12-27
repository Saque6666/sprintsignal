import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountStore, makePairingCode, publicAccount, SESSION_TTL_MS } from '../src/accounts.mjs';

// In-memory persistence backing (stands in for Blob/file in unit tests).
function memoryBacking(initial = { accounts: {}, sessions: {} }) {
  let doc = JSON.parse(JSON.stringify(initial));
  return {
    load: async () => JSON.parse(JSON.stringify(doc)),
    save: async (d) => { doc = JSON.parse(JSON.stringify(d)); },
    peek: () => doc,
  };
}

test('create returns account + pairing code (shown once) + token', async () => {
  const backing = memoryBacking();
  const store = new AccountStore(backing);
  const { account, pairingCode, token } = await store.create({ displayName: 'Acme Founder' });
  assert.match(account.id, /^ss_[0-9a-f]{12}$/);
  assert.equal(account.displayName, 'Acme Founder');
  assert.equal(account.role, 'founder');
  assert.match(pairingCode, /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.equal(typeof token, 'string');
  assert.ok(token.length >= 32);
  // Public account never leaks the code hash/salt.
  assert.equal(account.codeHash, undefined);
  assert.equal(account.codeSalt, undefined);
  assert.equal(await store.count(), 1);
  // The stored record does hold a scrypt hash, not the code itself.
  const stored = backing.peek().accounts[account.id];
  assert.ok(stored.codeHash && stored.codeHash !== pairingCode);
  assert.ok(stored.codeSalt);
});

test('create rejects a missing or over-long displayName', async () => {
  const store = new AccountStore(memoryBacking());
  await assert.rejects(() => store.create({}), /displayName is required/);
  await assert.rejects(() => store.create({ displayName: '   ' }), /displayName is required/);
  await assert.rejects(() => store.create({ displayName: 'x'.repeat(61) }), /displayName is required/);
});

test('login succeeds with the right code, fails with the wrong one or unknown id', async () => {
  const store = new AccountStore(memoryBacking());
  const { account, pairingCode } = await store.create({ displayName: 'Founder' });
  const ok = await store.login(account.id, pairingCode);
  assert.equal(ok.account.id, account.id);
  assert.ok(ok.token);
  // Code is case-insensitive and tolerates surrounding spaces.
  const ok2 = await store.login(account.id, `  ${pairingCode.toLowerCase()} `);
  assert.ok(ok2.token);
  const wrong = await store.login(account.id, 'AAA-AAA-AAA');
  assert.equal(wrong.error, 'pairing code did not match');
  assert.equal(wrong.token, undefined);
  assert.equal((await store.login('ss_nonexistent', pairingCode)).error, 'account not found');
  assert.equal((await store.login(account.id)).error, 'pairing code is required');
});

test('login is rate-limited after 5 failed attempts in 5 minutes', async () => {
  let now = Date.now();
  const store = new AccountStore({ ...memoryBacking(), now: () => now });
  const { account, pairingCode } = await store.create({ displayName: 'Founder' });
  for (let i = 0; i < 5; i++) {
    const r = await store.login(account.id, 'WRONG-CODE-1');
    assert.equal(r.error, 'pairing code did not match', `attempt ${i + 1}`);
  }
  const limited = await store.login(account.id, pairingCode);
  assert.equal(limited.rateLimited, true);
  assert.match(limited.error, /too many attempts/);
  // Window passes → the correct code works again.
  now += 5 * 60 * 1000 + 1;
  const ok = await store.login(account.id, pairingCode);
  assert.ok(ok.token);
});

test('sessions last 30 days, then expire; logout revokes immediately', async () => {
  let now = Date.now();
  const store = new AccountStore({ ...memoryBacking(), now: () => now });
  const { account, token } = await store.create({ displayName: 'Founder' });
  assert.equal((await store.accountForToken(token)).id, account.id);
  assert.equal(await store.accountForToken('nope'), null);
  assert.equal(await store.accountForToken(''), null);

  // 29 days in: still valid.
  now += 29 * 24 * 60 * 60 * 1000;
  assert.ok(await store.accountForToken(token));
  // Past the 30-day TTL: expired and cleaned up.
  now += 2 * 24 * 60 * 60 * 1000;
  assert.equal(await store.accountForToken(token), null);
  // Logout path: fresh session, then revoke.
  const created = await store.create({ displayName: 'Logout Check' });
  assert.ok(await store.accountForToken(created.token));
  await store.logout(created.token);
  assert.equal(await store.accountForToken(created.token), null);
  // Session TTL constant is 30 days.
  assert.equal(SESSION_TTL_MS, 30 * 24 * 60 * 60 * 1000);
});

test('accounts survive a store restart via injected load/save (mock persistence)', async () => {
  const backing = memoryBacking();
  const first = new AccountStore(backing);
  const { account, pairingCode, token } = await first.create({ displayName: 'Persistent' });
  // New store instance, same backing (as if a new serverless invocation).
  const second = new AccountStore(backing);
  assert.equal(await second.count(), 1);
  assert.equal((await second.accountForToken(token)).id, account.id);
  const relogin = await second.login(account.id, pairingCode);
  assert.ok(relogin.token);
});

test('makePairingCode produces the XXX-XXX-XXX shape; publicAccount strips secrets', () => {
  assert.match(makePairingCode(), /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  const pub = publicAccount({ id: 'ss_1', displayName: 'A', role: 'founder', createdAt: '2026-01-01', codeSalt: 's', codeHash: 'h' });
  assert.deepEqual(Object.keys(pub).sort(), ['createdAt', 'displayName', 'id', 'role']);
});
