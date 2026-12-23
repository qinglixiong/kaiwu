/**
 * F04 令牌治理 · 哈希存库 / 只列前缀 / 按哈希撤销 / 明文只读一次 / scope / 过期 / 懒升级。
 * 口径对齐 OWASP 令牌实践与旧地基 token-governance 测试剧本。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeRandom } from '#f07';
import {
  createBearerToken, hashToken, createTokenRecordStore, TOKEN_SCOPES,
} from '../src/index.mjs';

const clock = { now: () => 1000 };

test('令牌：落库哈希、明文只读一次、列表只给前缀、撤销按哈希生效', () => {
  const random = new FakeRandom(3);
  const store = createTokenRecordStore();
  const { plaintext, record } = createBearerToken({
    random, note: 'CI', scope: 'write', createdAt: 1000, expiresAt: 9_000_000,
  });
  store.save(record);

  const rows = store.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].token, hashToken(plaintext));
  assert.notEqual(rows[0].prefix, plaintext);
  assert.equal(rows[0].scope, 'write');

  const hit = store.resolve(plaintext, clock);
  assert.equal(hit?.note, 'CI');
  assert.equal(hit?.lastUsedAt, 1000);

  const listed = store.list();
  assert.ok(listed[0].token.startsWith('sha256:'));
  assert.ok(String(listed[0].prefix).endsWith('…'));

  assert.equal(store.revoke(listed[0].token), true);
  assert.equal(store.resolve(plaintext, clock), null);
});

test('令牌：历史明文行首次使用后原地升级为哈希；只读范围可读', () => {
  const store = createTokenRecordStore();
  const legacy = 'kai-legacy-plain-secret-value';
  store.save({
    id: 'legacy-1', token: legacy, prefix: 'legacy…', note: '旧',
    scope: 'read', userId: null, createdAt: 1000, expiresAt: 9_000_000,
    lastUsedAt: null, revoked: 0,
  });
  const hit = store.resolve(legacy, clock);
  assert.equal(hit?.scope, 'read');
  const rows = store.list();
  assert.equal(rows[0].token, hashToken(legacy));
  assert.ok(store.resolve(legacy, clock), '升级后凭明文仍可解析');
});

test('令牌：过期与非法范围拒绝', () => {
  const random = new FakeRandom(5);
  const store = createTokenRecordStore();
  const { plaintext, record } = createBearerToken({
    random, note: 'exp', scope: 'read', createdAt: 1000, expiresAt: 2000,
  });
  store.save(record);
  const past = { now: () => 3000 };
  assert.equal(store.resolve(plaintext, past), null);

  assert.throws(
    () => createBearerToken({ random, scope: 'admin' }),
    /令牌范围非法/,
  );
  assert.deepEqual(TOKEN_SCOPES, ['read', 'write']);
});
