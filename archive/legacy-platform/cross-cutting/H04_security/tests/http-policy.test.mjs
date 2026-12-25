/**
 * H04 安全 · 安全头 / CORS / Origin 校验测试（纯策略，无框架无 IO）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeOrigin, buildSecurityHeaders, createCorsPolicy, checkOrigin,
  buildCorsHeaders, validateOrigin, HttpPolicyError,
} from '../src/index.mjs';

test('来源归一：http/https 保留主机端口；非 HTTP、带凭据、畸形来源拒绝', () => {
  assert.equal(normalizeOrigin('https://admin.example.com'), 'https://admin.example.com');
  assert.equal(normalizeOrigin('http://localhost:5173'), 'http://localhost:5173');
  assert.equal(normalizeOrigin('ftp://files.example.com'), null);
  assert.equal(normalizeOrigin('https://user:pass@example.com'), null);
  assert.equal(normalizeOrigin('not-a-url'), null);
  assert.equal(normalizeOrigin(''), null);
  assert.equal(normalizeOrigin(null), null);
});

test('安全头：默认四项；HSTS 仅 Secure 上下文下发；非法 frameOptions 拒绝；CSP 指令拼接', () => {
  const headers = buildSecurityHeaders();
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  assert.equal(headers['Content-Security-Policy'], "default-src 'self'");
  assert.ok(!('Strict-Transport-Security' in headers));

  const secure = buildSecurityHeaders({ secure: true, frameOptions: 'SAMEORIGIN', cspDirectives: ["default-src 'self'", "img-src 'self' data:"] });
  assert.equal(secure['X-Frame-Options'], 'SAMEORIGIN');
  assert.equal(secure['Content-Security-Policy'], "default-src 'self'; img-src 'self' data:");
  assert.ok(secure['Strict-Transport-Security'].startsWith('max-age=31536000'));

  assert.throws(() => buildSecurityHeaders({ frameOptions: 'ALLOWALL' }), HttpPolicyError);
});

test('CORS 策略：凭证启用时不得通配；非法来源登记即拒；默认方法封闭', () => {
  assert.throws(
    () => createCorsPolicy({ allowedOrigins: ['*'], allowCredentials: true }),
    HttpPolicyError,
  );
  assert.throws(() => createCorsPolicy({ allowedOrigins: ['ftp://x'] }), HttpPolicyError);
  const policy = createCorsPolicy({ allowedOrigins: ['https://app.example.com'] });
  assert.deepEqual(policy.allowedMethods, ['GET', 'HEAD', 'POST']);
  assert.equal(policy.allowCredentials, false);
});

test('来源校验：白名单命中；通配放行；未匹配/空来源拒绝', () => {
  const policy = createCorsPolicy({ allowedOrigins: ['https://app.example.com', 'https://admin.example.com'] });
  assert.equal(checkOrigin('https://app.example.com', policy), true);
  assert.equal(checkOrigin('https://evil.example.com', policy), false);
  assert.equal(checkOrigin('', policy), false);
  assert.equal(checkOrigin(null, policy), false);

  const wildcard = createCorsPolicy({ allowedOrigins: ['*'] });
  assert.equal(checkOrigin('https://anything.example', wildcard), true);
});

test('CORS 响应头：命中回显具体来源；凭证模式不用通配；未匹配不出头', () => {
  const policy = createCorsPolicy({ allowedOrigins: ['https://app.example.com'], allowCredentials: true });
  const headers = buildCorsHeaders('https://app.example.com', policy);
  assert.equal(headers['Access-Control-Allow-Origin'], 'https://app.example.com');
  assert.equal(headers['Access-Control-Allow-Credentials'], 'true');
  assert.notEqual(headers['Access-Control-Allow-Origin'], '*');

  const wildcard = createCorsPolicy({ allowedOrigins: ['*'] });
  const wildcardHeaders = buildCorsHeaders('https://x.example', wildcard);
  assert.equal(wildcardHeaders['Access-Control-Allow-Origin'], '*');
  assert.equal(buildCorsHeaders('https://evil.example.com', policy), null);
});

test('validateOrigin：白名单内 true，跨域/空来源 false', () => {
  assert.equal(validateOrigin({ origin: 'https://app.example.com', allowedOrigins: ['https://app.example.com'] }), true);
  assert.equal(validateOrigin({ origin: 'https://other.example.com', allowedOrigins: ['https://app.example.com'] }), false);
  assert.equal(validateOrigin({ origin: '', allowedOrigins: ['https://app.example.com'] }), false);
});
