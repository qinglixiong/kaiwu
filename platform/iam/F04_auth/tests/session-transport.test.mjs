/**
 * F04 认证 · 会话传输策略测试（同源 / 跨站 Cookie / Bearer 可选策略；不替业务拍板）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_COOKIE,
  SESSION_TRANSPORT_MODES,
  createSessionTransportPolicy, parseBearerToken, extractSessionCredential,
  buildSessionCookieHeader, requiresOriginCheck, describeSessionTransportPolicy,
  SessionTransportPolicyError,
} from '../src/index.mjs';

test('策略校验：未知模式拒绝；cross-site 必须 Secure；SameSite 封闭词表', () => {
  assert.throws(() => createSessionTransportPolicy({ mode: 'split' }), SessionTransportPolicyError);
  assert.throws(
    () => createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: false }),
    /Secure/,
  );
  assert.throws(
    () => createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: true, sameSite: 'Lax' }),
    /SameSite 必须为 None/,
  );
  assert.throws(
    () => createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.SAME_ORIGIN, sameSite: 'Wildcard' }),
    /非法 SameSite/,
  );
  const cross = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: true });
  assert.equal(cross.sameSite, 'None');
  assert.equal(cross.httpOnly, true);
  const same = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.SAME_ORIGIN });
  assert.equal(same.sameSite, 'Lax');
});

test('Bearer 解析：方案不区分大小写；空令牌/非法方案返回 null', () => {
  assert.equal(parseBearerToken('Bearer abc123'), 'abc123');
  assert.equal(parseBearerToken('bearer xyz'), 'xyz');
  assert.equal(parseBearerToken('Basic abc'), null);
  assert.equal(parseBearerToken(''), null);
  assert.equal(parseBearerToken(null), null);
});

test('凭据提取：按策略走 Cookie 或 Bearer；错通道不混用', () => {
  const cross = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: true });
  const viaCookie = extractSessionCredential({ cookieHeader: `${AUTH_COOKIE}=tok-1`, authorizationHeader: 'Bearer x' }, cross);
  assert.deepEqual(viaCookie, { token: 'tok-1', via: 'cookie' });

  const bearer = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.BEARER });
  const viaBearer = extractSessionCredential({ cookieHeader: `${AUTH_COOKIE}=tok-1`, authorizationHeader: 'Bearer tok-2' }, bearer);
  assert.deepEqual(viaBearer, { token: 'tok-2', via: 'bearer' });

  assert.equal(extractSessionCredential({ cookieHeader: 'other=1' }, cross), null);
  assert.equal(extractSessionCredential({ authorizationHeader: 'Basic abc' }, bearer), null);
});

test('Set-Cookie 头：HttpOnly + SameSite；Secure 按策略下发；空令牌拒绝', () => {
  const cross = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: true });
  const header = buildSessionCookieHeader('tok-9', cross);
  assert.ok(header.includes(`${AUTH_COOKIE}=tok-9`));
  assert.ok(header.includes('HttpOnly'));
  assert.ok(header.includes('SameSite=None'));
  assert.ok(header.includes('Secure'));

  const same = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.SAME_ORIGIN });
  const sameHeader = buildSessionCookieHeader('tok-8', same);
  assert.ok(sameHeader.includes('SameSite=Lax'));
  assert.ok(!sameHeader.includes('Secure'));

  assert.throws(() => buildSessionCookieHeader('', cross), SessionTransportPolicyError);
});

test('CSRF Origin 校验：Cookie 传输需要，Bearer 不需要；快照可读', () => {
  const same = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.SAME_ORIGIN });
  const cross = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.CROSS_SITE, secure: true });
  const bearer = createSessionTransportPolicy({ mode: SESSION_TRANSPORT_MODES.BEARER });
  assert.equal(requiresOriginCheck(same), true);
  assert.equal(requiresOriginCheck(cross), true);
  assert.equal(requiresOriginCheck(bearer), false);

  const desc = describeSessionTransportPolicy(cross);
  assert.deepEqual(desc, {
    mode: 'cross-site',
    cookieName: AUTH_COOKIE,
    secure: true,
    sameSite: 'None',
    httpOnly: true,
    originCheckRequired: true,
  });
});
