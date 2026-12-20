/**
 * F02 RPC 层单测：正常/边界/失败/确定性。
 * 运行：node --test F_infrastructure/F02_rpc/tests/rpc.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RpcError,
  RPC_STATUS,
  PROBLEM_CONTENT_TYPE,
  codeToHttpStatus,
  createRemoteClient,
  createRemoteService,
  fromProblem,
  httpStatusToCode,
  isRetryableCode,
  toProblem,
} from '../src/index.mjs';

const baseUrl = 'https://rpc.example.test';

function recorder(handler) {
  const calls = [];
  const transport = async (req) => {
    calls.push(req);
    return handler(req, calls.length);
  };
  return { calls, transport };
}

test('invoke 成功：POST {baseUrl}/{method}，JSON 信封 {method, params}，返回 {result}', async () => {
  const { calls, transport } = recorder(() => ({ status: 200, body: JSON.stringify({ result: { id: 'o1' } }) }));
  const client = createRemoteClient({ baseUrl: 'https://rpc.example.test/', transport, now: () => 1000 });
  const result = await client.invoke('orders.create', [{ sku: 'A' }, 2]);
  assert.deepEqual(result, { id: 'o1' });
  assert.equal(calls.length, 1);
  const req = calls[0];
  assert.equal(req.url, 'https://rpc.example.test/orders.create');
  assert.equal(req.method, 'POST');
  assert.equal(req.headers['content-type'], 'application/json');
  assert.equal(req.headers['x-request-id'], 'rpc-rs-1'); // 1000.toString(36) === 'rs'
  assert.equal(req.headers['x-rpc-attempt'], '1');
  assert.equal(req.headers['idempotency-key'], undefined);
  assert.deepEqual(JSON.parse(req.body), { method: 'orders.create', params: [{ sku: 'A' }, 2] });
});

test('错误归一：非 2xx 的 RFC 9457 problem 还原为 RpcError；无题体按 HTTP 状态映射', async () => {
  let response = { status: 404, body: JSON.stringify({ type: 'about:blank', title: 'NOT_FOUND', status: 404, detail: '订单不存在', code: 'NOT_FOUND' }) };
  const { transport } = recorder(() => response);
  const client = createRemoteClient({ baseUrl, transport });
  await assert.rejects(client.invoke('orders.get', ['x']), (e) => {
    assert.ok(e instanceof RpcError);
    assert.equal(e.code, 'NOT_FOUND');
    assert.equal(e.httpStatus, 404);
    assert.equal(e.message, '订单不存在');
    assert.equal(e.retryable, false);
    return true;
  });
  response = { status: 503, body: 'Service Unavailable' };
  await assert.rejects(client.invoke('orders.get', []), (e) => e.code === 'UNAVAILABLE' && e.retryable === true && e.httpStatus === 503);
  response = { status: 400, body: JSON.stringify({ title: 'Bad', status: 400 }) };
  await assert.rejects(client.invoke('orders.get', []), (e) => e.code === 'INVALID_ARGUMENT');
});

test('成功响应信封缺失或非 JSON → INTERNAL；传输层返回结构非法 → INTERNAL', async () => {
  let response = { status: 200, body: 'not json' };
  const { transport } = recorder(() => response);
  const client = createRemoteClient({ baseUrl, transport });
  await assert.rejects(client.invoke('orders.list', []), (e) => e.code === 'INTERNAL' && e.retryable === false);
  response = { status: 200, body: JSON.stringify({ ok: true }) };
  await assert.rejects(client.invoke('orders.list', []), (e) => e.code === 'INTERNAL');
  response = { ok: true };
  await assert.rejects(client.invoke('orders.list', []), (e) => e.code === 'INTERNAL');
});

test('Deadline：传输挂起超时 → DEADLINE_EXCEEDED，清理计时器，迟到拒绝不产生未处理异常', async () => {
  const cleared = [];
  const timers = { setTimeout: (fn) => { fn(); return { fake: true }; }, clearTimeout: (t) => cleared.push(t) };
  let lateReject;
  const transport = () => new Promise((_, reject) => { lateReject = reject; });
  const client = createRemoteClient({ baseUrl, transport, deadlineMs: 50, timers });
  await assert.rejects(client.invoke('orders.slow', []), (e) => e.code === 'DEADLINE_EXCEEDED' && e.httpStatus === 504);
  assert.equal(cleared.length, 1);
  assert.deepEqual(cleared[0], { fake: true });
  lateReject(new Error('late failure'));
  await new Promise((r) => setTimeout(r, 5));
});

test('正常完成时清理计时器；deadlineMs 可按调用覆盖', async () => {
  const cleared = [];
  const timers = { setTimeout: () => ({ id: 1 }), clearTimeout: (t) => cleared.push(t) };
  const transport = async () => ({ status: 200, body: { result: 'ok' } });
  const client = createRemoteClient({ baseUrl, transport, deadlineMs: 1000, timers });
  assert.equal(await client.invoke('orders.ping', []), 'ok');
  assert.equal(cleared.length, 1);
  await assert.rejects(client.invoke('orders.ping', [], { deadlineMs: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('重试：UNAVAILABLE 两次后成功，按指数退避等待，requestId 不变、attempt 递增', async () => {
  const sleeps = [];
  let n = 0;
  const { calls, transport } = recorder(() => {
    n += 1;
    if (n < 3) return { status: 503, body: '' };
    return { status: 200, body: { result: 42 } };
  });
  const client = createRemoteClient({
    baseUrl, transport,
    maxAttempts: 4,
    backoff: { initialMs: 100, maxMs: 250, multiplier: 2 },
    sleep: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(await client.invoke('orders.count', []), 42);
  assert.deepEqual(sleeps, [100, 200]);
  assert.deepEqual(calls.map((c) => c.headers['x-rpc-attempt']), ['1', '2', '3']);
  assert.equal(new Set(calls.map((c) => c.headers['x-request-id'])).size, 1);
});

test('重试耗尽抛出最后一次错误；退避不超过 maxBackoffMs；幂等键每次尝试都透传', async () => {
  const sleeps = [];
  const { calls, transport } = recorder(() => ({ status: 429, body: JSON.stringify({ title: 'RESOURCE_EXHAUSTED', status: 429, detail: '限流' }) }));
  const client = createRemoteClient({
    baseUrl, transport,
    maxAttempts: 4,
    backoff: { initialMs: 100, maxMs: 150, multiplier: 2 },
    sleep: async (ms) => { sleeps.push(ms); },
  });
  await assert.rejects(client.invoke('orders.create', [{}], { idempotencyKey: 'key-123' }), (e) => e.code === 'RESOURCE_EXHAUSTED');
  assert.deepEqual(sleeps, [100, 150, 150]);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map((c) => c.headers['idempotency-key']), ['key-123', 'key-123', 'key-123', 'key-123']);
});

test('不可重试错误（INVALID_ARGUMENT / NOT_FOUND）不重试', async () => {
  let hits = 0;
  const transport = async () => { hits += 1; return { status: 400, body: { code: 'INVALID_ARGUMENT', title: 'INVALID_ARGUMENT', status: 400, detail: 'bad' } }; };
  const client = createRemoteClient({ baseUrl, transport, maxAttempts: 3, sleep: async () => { throw new Error('不应等待'); } });
  await assert.rejects(client.invoke('orders.create', []), (e) => e.code === 'INVALID_ARGUMENT');
  assert.equal(hits, 1);
});

test('传输层抛网络错误 → 映射 UNAVAILABLE 并重试', async () => {
  let n = 0;
  const transport = async () => {
    n += 1;
    if (n === 1) throw new Error('ECONNRESET');
    return { status: 200, body: { result: 'recovered' } };
  };
  const client = createRemoteClient({ baseUrl, transport, maxAttempts: 2, sleep: async () => {} });
  assert.equal(await client.invoke('orders.ping', []), 'recovered');
  const alwaysFail = createRemoteClient({ baseUrl, transport: async () => { throw new Error('ETIMEDOUT'); }, maxAttempts: 1 });
  await assert.rejects(alwaysFail.invoke('orders.ping', []), (e) => e.code === 'UNAVAILABLE' && /ETIMEDOUT/.test(e.message));
});

test('参数校验：非法方法名、非数组参数、循环引用、超长/空幂等键均在发请求前报错', async () => {
  let hits = 0;
  const client = createRemoteClient({ baseUrl, transport: async () => { hits += 1; return { status: 200, body: { result: 1 } }; } });
  await assert.rejects(client.invoke('bad method', []), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(client.invoke('orders.x', 'nope'), (e) => e.code === 'INVALID_ARGUMENT');
  const circular = {};
  circular.self = circular;
  await assert.rejects(client.invoke('orders.x', [circular]), (e) => e.code === 'INVALID_ARGUMENT' && /JSON/.test(e.message));
  await assert.rejects(client.invoke('orders.x', [], { idempotencyKey: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(client.invoke('orders.x', [], { idempotencyKey: 'k'.repeat(256) }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.equal(hits, 0);
  // 255 字符边界合法
  assert.equal((await client.invoke('orders.x', [], { idempotencyKey: 'k'.repeat(255) })) !== undefined, true);
});

test('配置校验：非法 baseUrl/transport/deadlineMs/maxAttempts/backoff 抛 INVALID_ARGUMENT', () => {
  const transport = async () => ({ status: 200, body: { result: 1 } });
  const bad = (cfg) => assert.throws(() => createRemoteClient(cfg), (e) => e instanceof RpcError && e.code === 'INVALID_ARGUMENT');
  bad({ baseUrl: 'ftp://x', transport });
  bad({ baseUrl, transport: null });
  bad({ baseUrl, transport, deadlineMs: 0 });
  bad({ baseUrl, transport, maxAttempts: 0 });
  bad({ baseUrl, transport, backoff: { initialMs: 10, maxMs: 5 } });
  bad({ baseUrl, transport, backoff: { initialMs: 10, maxMs: 20, multiplier: 0.5 } });
});

test('Problem 序列化/反序列化闭环；状态码映射表', () => {
  const err = new RpcError('RESOURCE_EXHAUSTED', '太快了', { requestId: 'req-9', details: [{ field: 'q' }] });
  const problem = toProblem(err, { instance: '/rpc/orders.list' });
  assert.deepEqual(problem, {
    type: 'about:blank', title: 'RESOURCE_EXHAUSTED', status: 429, detail: '太快了', code: 'RESOURCE_EXHAUSTED',
    instance: '/rpc/orders.list', requestId: 'req-9', errors: [{ field: 'q' }],
  });
  assert.equal(PROBLEM_CONTENT_TYPE, 'application/problem+json');
  const back = fromProblem(problem);
  assert.equal(back.code, 'RESOURCE_EXHAUSTED');
  assert.equal(back.httpStatus, 429);
  assert.equal(back.requestId, 'req-9');
  assert.deepEqual(back.details, [{ field: 'q' }]);
  assert.equal(back.retryable, true);

  const unknown = toProblem(new Error('炸了'));
  assert.equal(unknown.code, 'INTERNAL');
  assert.equal(unknown.status, 500);
  assert.throws(() => fromProblem('nope'), (e) => e instanceof RpcError && e.code === 'UNKNOWN');

  assert.equal(codeToHttpStatus('NOT_FOUND'), 404);
  assert.equal(codeToHttpStatus('PERMISSION_DENIED'), 403);
  assert.equal(httpStatusToCode(403), 'PERMISSION_DENIED');
  assert.equal(httpStatusToCode(502), 'UNAVAILABLE');
  assert.equal(httpStatusToCode(504), 'DEADLINE_EXCEEDED');
  assert.equal(httpStatusToCode(418), 'UNKNOWN');
  assert.equal(isRetryableCode('UNAVAILABLE'), true);
  assert.equal(isRetryableCode('INVALID_ARGUMENT'), false);
  assert.ok(Object.isFrozen(RPC_STATUS));
});

test('createRemoteService：契约形状 Record<string, (...args) => Promise<unknown>>，支持本地名映射', async () => {
  const seen = [];
  const client = { invoke: async (method, args) => { seen.push([method, args]); return args.length; } };
  const service = createRemoteService(client, { create: 'orders.create', list: 'orders.list' });
  const p = service.create({ a: 1 }, 'x');
  assert.ok(p instanceof Promise);
  assert.equal(await p, 2);
  assert.equal(await service.list(), 0);
  assert.deepEqual(seen, [['orders.create', [{ a: 1 }, 'x']], ['orders.list', []]]);
  assert.ok(Object.isFrozen(service));
  assert.throws(() => createRemoteService(null, ['a']), (e) => e.code === 'INVALID_ARGUMENT');
  const arrSvc = createRemoteService(client, ['ping']);
  assert.equal(await arrSvc.ping(1), 1);
});

test('确定性：注入时钟与 requestId 递增可复现；每次调用 requestId 唯一', async () => {
  const ids = [];
  const transport = async (req) => { ids.push(req.headers['x-request-id']); return { status: 200, body: { result: null } }; };
  const client = createRemoteClient({ baseUrl, transport, now: () => 123456, requestIdPrefix: 't' });
  await client.invoke('a.b', []);
  await client.invoke('a.b', []);
  assert.deepEqual(ids, ['t-2n9c-1', 't-2n9c-2']); // 123456.toString(36) === '2n9c'
});