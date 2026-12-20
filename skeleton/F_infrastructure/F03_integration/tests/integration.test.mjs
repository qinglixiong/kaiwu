/**
 * F03 集成层单测：正常/边界/失败/确定性。
 * 运行：node --test F_infrastructure/F03_integration/tests/integration.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  IntegrationError,
  MAX_IDEMPOTENCY_KEY_LENGTH,
  createIdempotencyGuard,
  createIntegrationAdapter,
  createMemorySeenStore,
  createWebhookReceiver,
  signWebhook,
  stableStringify,
  verifyWebhook,
} from '../src/index.mjs';

const SECRET = 'whsec_test_secret';

test('stableStringify：对象键排序结果稳定，数组保持顺序，undefined 键忽略', () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: [3, 1] } }), '{"a":{"c":[3,1],"d":2},"b":1}');
  assert.equal(stableStringify({ a: 1, b: undefined }), '{"a":1}');
  assert.equal(stableStringify([1, 'x', null]), '[1,"x",null]');
  assert.equal(stableStringify('s'), '"s"');
});

test('幂等守卫：同键同参重放首次结果（返回克隆）；同键不同参 IDEMPOTENCY_CONFLICT；失败不缓存', async () => {
  let clock = 0;
  const guard = createIdempotencyGuard({ now: () => clock, ttlMs: 1000 });
  let calls = 0;
  const exec = async () => { calls += 1; return { n: calls, nested: { ok: true } }; };
  const first = await guard.run('k1', { a: 1, b: 2 }, exec);
  assert.deepEqual(first, { result: { n: 1, nested: { ok: true } }, replayed: false });
  const second = await guard.run('k1', { b: 2, a: 1 }, exec); // 键顺序不同 → 同指纹
  assert.equal(second.replayed, true);
  assert.deepEqual(second.result, { n: 1, nested: { ok: true } });
  assert.equal(calls, 1);
  second.result.nested.ok = false; // 缓存克隆隔离
  assert.equal((await guard.run('k1', { a: 1, b: 2 }, exec)).result.nested.ok, true);

  await assert.rejects(guard.run('k1', { a: 1, b: 3 }, exec), (e) => e instanceof IntegrationError && e.code === 'IDEMPOTENCY_CONFLICT');
  assert.equal(calls, 1);

  await assert.rejects(guard.run('k2', { x: 1 }, async () => { calls += 1; throw new Error('上游临时失败'); }), /上游临时失败/);
  const retried = await guard.run('k2', { x: 1 }, exec);
  assert.equal(retried.replayed, false);
  assert.equal(retried.result.n, 3);
});

test('幂等守卫：TTL 过期后同键重新执行；键长度/类型校验；非法配置报错', async () => {
  let clock = 0;
  const guard = createIdempotencyGuard({ now: () => clock, ttlMs: 500 });
  let calls = 0;
  const exec = async () => ++calls;
  assert.deepEqual(await guard.run('k', null, exec), { result: 1, replayed: false });
  clock = 499;
  assert.deepEqual(await guard.run('k', null, exec), { result: 1, replayed: true });
  clock = 500;
  assert.deepEqual(await guard.run('k', null, exec), { result: 2, replayed: false });
  assert.equal(guard.size(), 1);

  await assert.rejects(guard.run('', null, exec), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(guard.run('x'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1), null, exec), (e) => e.code === 'INVALID_ARGUMENT');
  assert.equal((await guard.run('x'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH), null, exec)).result, 3);
  await assert.rejects(guard.run('k', null, 'not-fn'), (e) => e.code === 'INVALID_ARGUMENT');

  const circular = {};
  circular.self = circular;
  await assert.rejects(guard.run('k-circ', circular, exec), (e) => e.code === 'INVALID_ARGUMENT');

  assert.throws(() => createIdempotencyGuard({ ttlMs: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createIdempotencyGuard({ now: null }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createIdempotencyGuard({ store: {} }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('防腐适配器：请求/响应双向翻译，只暴露本地 DTO，不泄漏厂商原始结构', async () => {
  const seenExternal = [];
  const adapter = createIntegrationAdapter({
    name: 'payments',
    call: async (req) => {
      seenExternal.push(req);
      return { status_code: 'SUCCEEDED', charge_ref: 'ch_1', amount_cents: req.amount_cents, secret_debug: 'vendor-only' };
    },
    translateRequest: (input) => ({ amount_cents: Math.round(input.amount * 100), currency: input.currency ?? 'CNY' }),
    translateResponse: (raw) => ({ paid: raw.status_code === 'SUCCEEDED', reference: raw.charge_ref, amount: raw.amount_cents / 100 }),
  });
  const { result, replayed } = await adapter.execute({ amount: 12.5 });
  assert.equal(replayed, false);
  assert.deepEqual(result, { paid: true, reference: 'ch_1', amount: 12.5 });
  assert.equal('secret_debug' in result, false);
  assert.deepEqual(seenExternal, [{ amount_cents: 1250, currency: 'CNY' }]);
  assert.equal(adapter.name, 'payments');
});

test('防腐适配器：错误统一为 IntegrationError；translateError 未返回 IntegrationError 时兜底包装', async () => {
  const adapter = createIntegrationAdapter({
    name: 'sms',
    call: async () => { const e = new Error('vendor 429'); e.vendorCode = 'RATE_LIMIT'; throw e; },
    translateError: (err) => new IntegrationError(err.vendorCode === 'RATE_LIMIT' ? 'RATE_LIMITED' : 'UPSTREAM_ERROR', err.message, { retryable: true, provider: 'sms', cause: err }),
  });
  await assert.rejects(adapter.execute({}), (e) => e instanceof IntegrationError && e.code === 'RATE_LIMITED' && e.retryable === true && e.provider === 'sms');

  const brokenTranslate = createIntegrationAdapter({
    name: 'bad', call: async () => { throw new Error('x'); }, translateError: () => ({ not: 'an error' }),
  });
  await assert.rejects(brokenTranslate.execute({}), (e) => e.code === 'UPSTREAM_ERROR');

  const noTranslate = createIntegrationAdapter({ name: 'plain', call: async () => { const e = new Error('timeout'); e.code = 'ETIMEDOUT'; throw e; } });
  await assert.rejects(noTranslate.execute({}), (e) => e.code === 'UPSTREAM_ERROR' && e.retryable === true && /timeout/.test(e.message));

  const badReq = createIntegrationAdapter({ name: 'badreq', call: async () => ({}), translateRequest: () => { throw new Error('字段缺失'); } });
  await assert.rejects(badReq.execute({}), (e) => e.code === 'INVALID_REQUEST');

  const badResp = createIntegrationAdapter({ name: 'badresp', call: async () => 'raw', translateResponse: () => { throw new Error('形状不符'); } });
  await assert.rejects(badResp.execute({}), (e) => e.code === 'TRANSLATION_FAILED');
});

test('防腐适配器：带幂等键重放、冲突、失败可重试；无幂等键每次执行', async () => {
  let calls = 0;
  let failedOnce = false;
  const adapter = createIntegrationAdapter({
    name: 'shipping',
    call: async (req) => {
      calls += 1;
      if (req.fail && !failedOnce) { failedOnce = true; throw new Error('network'); }
      return { tracking: `T${calls}`, to: req.to };
    },
    translateRequest: (x) => ({ ...x }),
    translateResponse: (raw) => ({ tracking: raw.tracking, to: raw.to }),
  });
  const a = await adapter.execute({ to: '遵义' }, { idempotencyKey: 'ship-1' });
  const b = await adapter.execute({ to: '遵义' }, { idempotencyKey: 'ship-1' });
  assert.deepEqual(a, { result: { tracking: 'T1', to: '遵义' }, replayed: false });
  assert.deepEqual(b, { result: { tracking: 'T1', to: '遵义' }, replayed: true });
  assert.equal(calls, 1);
  await assert.rejects(adapter.execute({ to: '贵阳' }, { idempotencyKey: 'ship-1' }), (e) => e.code === 'IDEMPOTENCY_CONFLICT');
  await assert.rejects(adapter.execute({ to: '贵阳', fail: true }, { idempotencyKey: 'ship-2' }), (e) => e.code === 'UPSTREAM_ERROR');
  const retried = await adapter.execute({ to: '贵阳', fail: true }, { idempotencyKey: 'ship-2' });
  assert.equal(retried.replayed, false);
  assert.equal(retried.result.tracking, 'T3');
  await adapter.execute({ to: 'A' });
  await adapter.execute({ to: 'A' });
  assert.equal(calls, 5);
});

test('防腐适配器：配置校验', () => {
  const call = async () => ({});
  const bad = (cfg) => assert.throws(() => createIntegrationAdapter(cfg), (e) => e instanceof IntegrationError && e.code === 'INVALID_ARGUMENT');
  bad({ name: '', call });
  bad({ name: 'x' });
  bad({ name: 'x', call, translateRequest: 1 });
  bad({ name: 'x', call, translateError: 1 });
  bad({ name: 'x', call, idempotency: {} });
});

test('Webhook 签名：与 Standard Webhooks 公式独立复算一致，确定性、支持 Buffer/字符串 payload', () => {
  const id = 'msg_1';
  const ts = 1700000000;
  const payload = '{"event":"order.paid"}';
  const expected = `v1,${createHmac('sha256', SECRET).update(`${id}.${ts}.${payload}`).digest('base64')}`;
  assert.equal(signWebhook({ id, timestamp: ts, payload, secret: SECRET }), expected);
  assert.equal(signWebhook({ id, timestamp: ts, payload, secret: SECRET }), expected);
  assert.equal(signWebhook({ id, timestamp: ts, payload: Buffer.from(payload), secret: SECRET }), expected);
  assert.throws(() => signWebhook({ id: '', timestamp: ts, payload, secret: SECRET }), (e) => e.code === 'WEBHOOK_SECRET_INVALID');
  assert.throws(() => signWebhook({ id, timestamp: 1.5, payload, secret: SECRET }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => signWebhook({ id, timestamp: ts, payload, secret: '' }), (e) => e.code === 'WEBHOOK_SECRET_INVALID');
});

test('Webhook 验签：正常通过；篡改 payload/timestamp/secret 均失败', () => {
  const id = 'msg_2';
  const ts = 1700000000;
  const payload = '{"ok":true}';
  const signature = signWebhook({ id, timestamp: ts, payload, secret: SECRET });
  const now = () => (ts + 10) * 1000;
  const ok = verifyWebhook({ id, timestamp: String(ts), payload, signature, secret: SECRET, now });
  assert.deepEqual(ok, { id, timestamp: ts, payload });

  const fail = (overrides) => assert.throws(
    () => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now, ...overrides }),
    (e) => e instanceof IntegrationError && e.code === 'WEBHOOK_SIGNATURE_INVALID',
  );
  fail({ payload: '{"ok":false}' });
  fail({ timestamp: ts + 1 });
  fail({ secret: 'whsec_other' });
  fail({ id: 'msg_other' });
  fail({ signature: 'v1,notbase64!!!' });
});

test('Webhook 验签：缺头/非法时间戳 → WEBHOOK_REQUIRED_HEADERS；时间窗越界 → WEBHOOK_TIMESTAMP_OUT_OF_TOLERANCE；边界值合法', () => {
  const id = 'msg_3';
  const ts = 1700000000;
  const payload = 'p';
  const signature = signWebhook({ id, timestamp: ts, payload, secret: SECRET });
  const missing = (overrides) => assert.throws(
    () => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now: () => ts * 1000, ...overrides }),
    (e) => e.code === 'WEBHOOK_REQUIRED_HEADERS',
  );
  missing({ id: '' });
  missing({ timestamp: undefined });
  missing({ timestamp: 'abc' });
  missing({ signature: '' });
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: '' , now: () => ts * 1000 }), (e) => e.code === 'WEBHOOK_SECRET_INVALID');

  // 默认容忍 300s
  assert.doesNotThrow(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now: () => (ts + 300) * 1000 }));
  assert.doesNotThrow(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now: () => (ts - 300) * 1000 }));
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now: () => (ts + 301) * 1000 }), (e) => e.code === 'WEBHOOK_TIMESTAMP_OUT_OF_TOLERANCE');
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, now: () => (ts - 301) * 1000 }), (e) => e.code === 'WEBHOOK_TIMESTAMP_OUT_OF_TOLERANCE');
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature, secret: SECRET, toleranceSec: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('Webhook 验签：多签名空格分隔，任一 v1 匹配即通过；非 v1 版本忽略；空签名串拒绝', () => {
  const id = 'msg_4';
  const ts = 1700000000;
  const payload = 'x';
  const signature = signWebhook({ id, timestamp: ts, payload, secret: SECRET });
  const now = () => ts * 1000;
  const multi = `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= v0,${signature.slice(3)} ${signature}`;
  assert.equal(verifyWebhook({ id, timestamp: ts, payload, signature: multi, secret: SECRET, now }).id, id);
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature: `v0,${signature.slice(3)}`, secret: SECRET, now }), (e) => e.code === 'WEBHOOK_SIGNATURE_INVALID');
  assert.throws(() => verifyWebhook({ id, timestamp: ts, payload, signature: '   ', secret: SECRET, now }), (e) => e.code === 'WEBHOOK_REQUIRED_HEADERS');
});

test('Webhook 接收器：头大小写不敏感；按 webhook id 去重只处理一次；handler 失败可重投', async () => {
  const ts = 1700000000;
  const now = () => ts * 1000;
  let failFirst = true;
  const handled = [];
  const receiver = createWebhookReceiver({
    secret: SECRET,
    now,
    handler: async (event) => {
      if (failFirst) { failFirst = false; throw new Error('处理失败'); }
      handled.push(event.id);
      return { counted: handled.length };
    },
  });
  const payload = '{"type":"order.paid"}';
  const id = 'evt_1';
  const headers = {
    'Webhook-Id': id,
    'Webhook-Timestamp': String(ts),
    'Webhook-Signature': signWebhook({ id, timestamp: ts, payload, secret: SECRET }),
  };
  await assert.rejects(receiver.receive({ headers, payload }), /处理失败/);
  const first = await receiver.receive({ headers, payload }); // 失败未标记 → 重投会被处理
  assert.deepEqual(first, { status: 'processed', id, result: { counted: 1 } });
  assert.deepEqual(await receiver.receive({ headers, payload }), { status: 'duplicate', id });
  assert.deepEqual(handled, ['evt_1']);

  // 不同 id 正常处理
  const headers2 = { ...headers, 'Webhook-Id': 'evt_2', 'Webhook-Signature': signWebhook({ id: 'evt_2', timestamp: ts, payload, secret: SECRET }) };
  assert.equal((await receiver.receive({ headers: headers2, payload })).status, 'processed');

  await assert.rejects(receiver.receive({ headers: null, payload }), (e) => e.code === 'WEBHOOK_REQUIRED_HEADERS');
  assert.throws(() => createWebhookReceiver({ secret: '' }), (e) => e.code === 'WEBHOOK_SECRET_INVALID');
  assert.throws(() => createWebhookReceiver({ secret: SECRET }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('Webhook 接收器：可注入自定义去重存储与接收时时钟覆盖', async () => {
  const ts = 1700000000;
  const keys = [];
  const customSeen = {
    async has(k) { return keys.includes(k); },
    async mark(k) { keys.push(k); },
  };
  const receiver = createWebhookReceiver({
    secret: SECRET,
    now: () => 0, // 默认时钟过期，但 receive 时用覆盖时钟
    seenStore: customSeen,
    handler: async () => 'ok',
  });
  const payload = 'p';
  const id = 'evt_override';
  const headers = {
    'webhook-id': id,
    'webhook-timestamp': String(ts),
    'webhook-signature': signWebhook({ id, timestamp: ts, payload, secret: SECRET }),
  };
  const r = await receiver.receive({ headers, payload, now: () => ts * 1000 });
  assert.deepEqual(r, { status: 'processed', id, result: 'ok' });
  assert.deepEqual(keys, ['evt_override']);
  const mem = createMemorySeenStore();
  assert.equal(await mem.has('a'), false);
  await mem.mark('a');
  assert.equal(await mem.has('a'), true);
});