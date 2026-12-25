import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOutboundWebhookClient, assertSafeOutboundUrl, isPrivateAddress,
  verifyWebhook, IntegrationError,
} from '../src/index.mjs';

const PUBLIC_LOOKUP = async () => [{ address: '93.184.216.34', family: 4 }];

test('S29 出站 Webhook：私网/回环/元数据/非法协议与 DNS 解析私网全部拒绝', async () => {
  for (const url of [
    'http://127.0.0.1/hook', 'http://10.0.0.5/hook', 'http://172.16.0.1/hook', 'http://192.168.1.10/hook',
    'http://169.254.169.254/latest/meta-data', 'http://[::1]/hook', 'http://[fd00::1]/hook',
    'http://localhost/hook', 'http://foo.internal/hook', 'file:///etc/passwd', 'ftp://example.com/hook',
    'http://user:pass@example.com/hook',
  ]) {
    assert.throws(() => assertSafeOutboundUrl(url), (e) => e instanceof IntegrationError && e.code === 'WEBHOOK_URL_INVALID' || e.code === 'WEBHOOK_SSRF_BLOCKED', url);
  }
  assert.equal(isPrivateAddress('100.64.0.1'), true);
  assert.equal(isPrivateAddress('93.184.216.34'), false);
  assert.equal(isPrivateAddress('2606:2800:220:1:248:1893:25c8:1946'), false);

  let calls = 0;
  const client = createOutboundWebhookClient({
    fetchImpl: async () => { calls += 1; return new Response('ok', { status: 200 }); },
    lookup: async () => [{ address: '192.168.1.9', family: 4 }],
    now: () => 1700000000000,
  });
  await assert.rejects(
    () => client.send({ url: 'https://hooks.example.com/notify', payload: { a: 1 }, secret: 's3cr3t-value' }),
    (e) => e.code === 'WEBHOOK_SSRF_BLOCKED' && !String(e.message).includes('s3cr3t-value'),
  );
  assert.equal(calls, 0, '解析私网后不得发请求');
});

test('S29 出站 Webhook：签名可验、幂等重放、重定向逐跳复检与上限、超时、非 2xx', async () => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, init });
    return new Response('ok', { status: 200 });
  };
  const client = createOutboundWebhookClient({
    fetchImpl, lookup: PUBLIC_LOOKUP, now: () => 1700000000000, timeoutMs: 500, maxRedirects: 2,
  });
  const secret = 'whsec_test_secret_never_log';
  const result = await client.send({
    url: 'https://hooks.example.com/notify', payload: { orderId: 'o1', amount: 99 }, secret,
    id: 'evt-1', idempotencyKey: 'k1',
  });
  assert.equal(result.status, 200);
  assert.equal(result.replayed, false);
  const req = requests[0];
  assert.equal(req.init.redirect, 'manual');
  const headers = req.init.headers;
  const verified = verifyWebhook({
    id: headers['webhook-id'], timestamp: headers['webhook-timestamp'], payload: req.init.body,
    signature: headers['webhook-signature'], secret, now: () => 1700000000000,
  });
  assert.equal(verified.id, 'evt-1');
  assert.equal(JSON.stringify(req).includes(secret), false, 'secret 不应出现在请求/结果中');

  const replay = await client.send({
    url: 'https://hooks.example.com/notify', payload: { orderId: 'o1', amount: 99 }, secret,
    id: 'evt-1', idempotencyKey: 'k1',
  });
  assert.equal(replay.replayed, true);
  assert.equal(requests.length, 1, '幂等重放不重复外呼');

  // 重定向逐跳 SSRF 复检：公网跳到内网被拒
  const redirectToPrivate = createOutboundWebhookClient({
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } }),
    lookup: PUBLIC_LOOKUP, now: () => 1700000000000,
  });
  await assert.rejects(
    () => redirectToPrivate.send({ url: 'https://hooks.example.com/a', payload: {}, secret }),
    (e) => e.code === 'WEBHOOK_SSRF_BLOCKED',
  );
  // 超过重定向上限
  let redirects = 0;
  const tooMany = createOutboundWebhookClient({
    fetchImpl: async (url) => {
      redirects += 1;
      return new Response(null, { status: 307, headers: { location: `https://hooks.example.com/r${redirects}` } });
    },
    lookup: PUBLIC_LOOKUP, now: () => 1700000000000, maxRedirects: 2,
  });
  await assert.rejects(
    () => tooMany.send({ url: 'https://hooks.example.com/start', payload: {}, secret }),
    (e) => e.code === 'WEBHOOK_REDIRECT_LIMIT',
  );
  // 超时
  const slow = createOutboundWebhookClient({
    fetchImpl: (url, init) => new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }),
    lookup: PUBLIC_LOOKUP, now: () => 1700000000000, timeoutMs: 20,
  });
  await assert.rejects(
    () => slow.send({ url: 'https://hooks.example.com/slow', payload: {}, secret }),
    (e) => e.code === 'WEBHOOK_TIMEOUT' && e.retryable === true,
  );
  // 非 2xx
  const failing = createOutboundWebhookClient({
    fetchImpl: async () => new Response('err', { status: 503 }),
    lookup: PUBLIC_LOOKUP, now: () => 1700000000000,
  });
  await assert.rejects(
    () => failing.send({ url: 'https://hooks.example.com/fail', payload: {}, secret }),
    (e) => e.code === 'WEBHOOK_DELIVERY_FAILED' && e.details?.status === 503,
  );
});
