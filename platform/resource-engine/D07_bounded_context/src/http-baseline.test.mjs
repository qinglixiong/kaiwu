/**
 * HTTP 基线纯函数：安全头（CSP/HSTS）、同源判定、限流计数、CSV 公式转义。
 * 这些是"每个部署、每个项目都吃同一份"的机制，改错会全线受影响，因此单独锁行为。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { securityHeaders, HTTP_CSP } from './http-security.mjs';
import { crossOrigin, hostOrigin } from './http-origin.mjs';
import { consumeRate } from './rate-limit.mjs';
import { toCsv } from './csv.mjs';
test('安全头：CSP 恒定，HSTS 只在 https 下发', () => {
    const plain = securityHeaders(false);
    assert.equal(plain['content-security-policy'], HTTP_CSP);
    assert.equal(plain['strict-transport-security'], undefined);
    assert.equal(plain['x-content-type-options'], 'nosniff');
    const secure = securityHeaders(true);
    assert.match(String(secure['strict-transport-security']), /max-age=\d+/);
    assert.match(HTTP_CSP, /default-src 'self'/);
    assert.match(HTTP_CSP, /frame-ancestors 'self'/);
});
test('同源判定：同源放行、跨站识别、无 Origin 不阻断、host 推导来源', () => {
    const same = { host: 'example.com', origin: 'https://example.com' };
    assert.equal(crossOrigin(same), undefined);
    assert.equal(hostOrigin(same), 'https://example.com');
    assert.equal(crossOrigin({ host: 'example.com', origin: 'https://evil.com' }), 'https://evil.com');
    assert.equal(crossOrigin({ host: 'example.com', origin: 'null' }), 'null');
    assert.equal(crossOrigin({ host: 'example.com' }), undefined);
    // 反代场景：X-Forwarded-* 决定自身来源
    const proxied = { 'x-forwarded-host': 'app.example.com', 'x-forwarded-proto': 'https', origin: 'https://app.example.com' };
    assert.equal(crossOrigin(proxied), undefined);
});
test('限流：窗口内计数、超限拒绝、窗口滚动后恢复', () => {
    let state = consumeRate(undefined, 1000, 2, 60_000);
    assert.equal(state.allowed, true);
    state = consumeRate(state.state, 1500, 2, 60_000);
    assert.equal(state.allowed, true);
    const denied = consumeRate(state.state, 1600, 2, 60_000);
    assert.equal(denied.allowed, false);
    assert.ok(denied.retryAfterSec > 0);
    const nextWindow = consumeRate(denied.state, 1000 + 60_000, 2, 60_000);
    assert.equal(nextWindow.allowed, true);
});
test('CSV：公式注入前置单引号，数字负号保持原样', () => {
    const csv = toCsv(['a', 'b'], [['=1+1', -1], ['@cmd', '+2'], ['normal', 3]]);
    const lines = csv.split('\n');
    assert.equal(lines[1], `'=1+1,-1`);
    assert.equal(lines[2], `'@cmd,'+2`);
    assert.equal(lines[3], 'normal,3');
});
