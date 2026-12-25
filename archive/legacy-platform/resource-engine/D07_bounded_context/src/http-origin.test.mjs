/**
 * 请求来源推导（通用 Web 能力）：Origin 优先，其次反代头，再次 Host；只接受 http/https 合法来源。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveRequestOrigin } from './http-origin.mjs';
test('Origin 头优先，且去掉路径只留协议+主机', () => {
    assert.equal(deriveRequestOrigin({ origin: 'https://console.example.com:8443/some/path', host: 'evil.test' }), 'https://console.example.com:8443');
    assert.equal(deriveRequestOrigin(new Headers({ Origin: 'http://localhost:5173' })), 'http://localhost:5173');
});
test('Origin 为 null 或非法协议直接拒绝（不回落 Host，防钓鱼跳转）', () => {
    assert.equal(deriveRequestOrigin({ origin: 'null', host: 'good.example.com' }), undefined);
    assert.equal(deriveRequestOrigin({ origin: 'javascript:alert(1)', host: 'good.example.com' }), undefined);
    assert.equal(deriveRequestOrigin({ origin: 'ftp://good.example.com' }), undefined);
    assert.equal(deriveRequestOrigin({ origin: 'https://user:pass@good.example.com' }), undefined);
});
test('无反代头时回退 Host + 协议缺省 http；经反代时用 X-Forwarded-*', () => {
    assert.equal(deriveRequestOrigin({ host: 'localhost:18090' }), 'http://localhost:18090');
    assert.equal(deriveRequestOrigin({ host: 'app.example.com', 'x-forwarded-proto': 'https' }), 'https://app.example.com');
    assert.equal(deriveRequestOrigin({ host: 'app.example.com' }), 'https://app.example.com');
    assert.equal(deriveRequestOrigin({ 'x-forwarded-host': 'app.example.com, proxy.internal', 'x-forwarded-proto': 'https, http' }), 'https://app.example.com');
    // 有 X-Forwarded-Host 时优先于 Host；无协议头缺省 https（反代场景）
    assert.equal(deriveRequestOrigin({ 'x-forwarded-host': 'new.example.com', host: 'old.example.com' }), 'https://new.example.com');
});
test('非法 Host / 空头返回 undefined', () => {
    assert.equal(deriveRequestOrigin({}), undefined);
    assert.equal(deriveRequestOrigin({ host: 'bad host/' }), undefined);
    assert.equal(deriveRequestOrigin({ host: 'evil.com@good.com' }), undefined);
    assert.equal(deriveRequestOrigin({ host: 'x'.repeat(300) + '.com' }), undefined);
    assert.equal(deriveRequestOrigin({ 'x-forwarded-host': 'ok.example.com', 'x-forwarded-proto': 'ftp' }), undefined);
});
