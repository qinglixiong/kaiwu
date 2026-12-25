/**
 * F04 认证 · 可插拔 provider 端口测试。
 * - 注册表：登记阶段校验封闭词表/工厂/重复；未知 providerId fail-closed；
 * - 本地口令 provider（verified）经注册表出门面，过核心 Auth 契约断言；
 * - OIDC provider（planned）：未注入校验/交换端口时拒绝；注入 stub 后透传；描述符列缺口，不发外网请求。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, FakeRandom } from '#f07';
import {
  createDefaultAuthProviderRegistry, createAuthProviderRegistry,
  localPasswordProvider, oidcProvider,
  AuthProviderRegistryError, OidcProviderNotConfiguredError,
  buildSessionCookie,
} from '../src/index.mjs';

function baseOpts(extra = {}) {
  return {
    clock: new FakeClock(1_800_000_000_000),
    random: new FakeRandom(11),
    passwordIterations: 200,
    ...extra,
  };
}

test('注册表：重复 providerId / 非法 kind / 非法 status / 缺工厂均拒绝', () => {
  assert.throws(() => createAuthProviderRegistry([localPasswordProvider, localPasswordProvider]), AuthProviderRegistryError);
  assert.throws(() => createAuthProviderRegistry([{ providerId: 'x', kind: 'sso', status: 'verified', create: () => ({}) }]), AuthProviderRegistryError);
  assert.throws(() => createAuthProviderRegistry([{ providerId: 'x', kind: 'password', status: 'beta', create: () => ({}) }]), AuthProviderRegistryError);
  assert.throws(() => createAuthProviderRegistry([{ providerId: 'x', kind: 'password', status: 'verified' }]), AuthProviderRegistryError);
  const registry = createAuthProviderRegistry([localPasswordProvider]);
  assert.throws(() => registry.get('missing'), AuthProviderRegistryError);
});

test('默认注册表：本地口令 verified，OIDC planned；描述符快照不含工厂', () => {
  const registry = createDefaultAuthProviderRegistry();
  const list = registry.list();
  assert.equal(list.length, 2);
  const local = list.find((p) => p.providerId === 'local-password');
  const oidc = list.find((p) => p.providerId === 'oidc');
  assert.equal(local.status, 'verified');
  assert.equal(local.kind, 'password');
  assert.equal(oidc.status, 'planned');
  assert.equal(oidc.kind, 'oidc');
  assert.ok(!('create' in local) && !('create' in oidc));
});

test('本地口令 provider 经注册表出门面，过核心 Auth 契约（初始化/登录/会话/登出/权限）', async () => {
  const registry = createDefaultAuthProviderRegistry();
  const adapter = registry.createFacade('local-password', baseOpts());
  assert.equal(await adapter.hasUsers(), false);
  await adapter.initAdmin('admin', '123456');
  assert.equal(await adapter.hasUsers(), true);

  const login = await adapter.login('admin', '123456', {});
  assert.equal(login.status, 'ok');
  assert.ok(login.token.length >= 32);

  const session = await adapter.resolveSession(buildSessionCookie(login.token));
  assert.ok(session);
  assert.equal(session.role, 'admin');
  assert.equal(await adapter.can(session.userId, 'anything:at:all'), true);

  await adapter.logout(login.token);
  assert.equal(await adapter.resolveSession(buildSessionCookie(login.token)), null);
});

test('本地口令引擎可换（memory），经同一注册表工厂出同契约门面', async () => {
  const registry = createAuthProviderRegistry([localPasswordProvider]);
  const adapter = registry.createFacade('local-password', baseOpts({ engine: 'memory' }));
  await adapter.initAdmin('admin', '123456');
  const login = await adapter.login('admin', '123456', {});
  assert.equal(login.status, 'ok');
  assert.throws(
    () => registry.createFacade('local-password', baseOpts({ engine: 'sso' })),
    AuthProviderRegistryError,
  );
});

test('OIDC provider：planned 骨架，未注入 verifier/exchanger 时 fail-closed', async () => {
  const registry = createDefaultAuthProviderRegistry();
  const oidc = registry.createFacade('oidc');
  assert.equal(oidc.status, 'planned');
  assert.equal(oidc.supportsPasswordLogin, false);
  await assert.rejects(() => oidc.verifyIdToken({ idToken: 'x.y.z' }), OidcProviderNotConfiguredError);
  await assert.rejects(() => oidc.exchangeCode({ code: 'abc' }), OidcProviderNotConfiguredError);

  const desc = oidc.describe();
  assert.equal(desc.status, 'planned');
  assert.ok(desc.gaps.length >= 3);
  assert.deepEqual(desc.supportedFlows, ['authorization-code-pkce']);
});

test('OIDC provider：注入 stub verifier/exchanger 后结果透传（无外网依赖）', async () => {
  const verifier = { verify: async ({ idToken, nonce }) => ({ sub: 'u-1', idToken, nonce, aud: 'kaiwu' }) };
  const exchanger = { exchangeCode: async ({ code }) => ({ accessToken: `at-${code}`, idToken: 'new' }) };
  const oidc = oidcProvider.create({ verifier, exchanger });
  const claims = await oidc.verifyIdToken({ idToken: 'x.y.z', nonce: 'n1' });
  assert.deepEqual(claims, { sub: 'u-1', idToken: 'x.y.z', nonce: 'n1', aud: 'kaiwu' });
  const tokens = await oidc.exchangeCode({ code: 'code-9' });
  assert.deepEqual(tokens, { accessToken: 'at-code-9', idToken: 'new' });
});
