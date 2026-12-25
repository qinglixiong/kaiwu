/**
 * G03 模型接入层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G03_model_gateway/tests/model-gateway.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ModelGatewayError,
  assertChatRequest,
  createModelGateway,
  createOpenAICompatibleProvider,
  estimateCost,
  normalizeUsage,
} from '../src/index.mjs';

const okBody = (content, { model = 'm1', input = 10, output = 5, finish = 'stop' } = {}) => JSON.stringify({
  model,
  choices: [{ message: { role: 'assistant', content }, finish_reason: finish }],
  usage: { prompt_tokens: input, completion_tokens: output },
});

function openaiProvider(name, models, fetchImpl, extra = {}) {
  return createOpenAICompatibleProvider({ name, baseUrl: 'https://llm.example/v1', apiKey: 'sk-test', models, fetchImpl, ...extra });
}

test('assertChatRequest：messages 非空/角色合法/content 字符串；temperature 与 maxTokens 边界', () => {
  const valid = { messages: [{ role: 'user', content: '你好' }] };
  assert.equal(assertChatRequest(valid), valid);
  assert.doesNotThrow(() => assertChatRequest({ messages: [{ role: 'system', content: '' }], temperature: 0, maxTokens: 1 }));
  assert.doesNotThrow(() => assertChatRequest({ messages: [{ role: 'assistant', content: 'x' }], temperature: 2 }));
  const bad = (req) => assert.throws(() => assertChatRequest(req), (e) => e instanceof ModelGatewayError && e.code === 'INVALID_REQUEST');
  bad(null);
  bad({ messages: [] });
  bad({ messages: 'hi' });
  bad({ messages: [{ role: 'tool', content: 'x' }] });
  bad({ messages: [{ role: 'user', content: 1 }] });
  bad({ messages: [{ role: 'user', content: 'x' }], temperature: 2.1 });
  bad({ messages: [{ role: 'user', content: 'x' }], temperature: Number.NaN });
  bad({ messages: [{ role: 'user', content: 'x' }], maxTokens: 0 });
  bad({ messages: [{ role: 'user', content: 'x' }], maxTokens: 1.5 });
});

test('normalizeUsage 与 estimateCost：token 归一、费用按千 token 单价计算并保留 6 位', () => {
  assert.deepEqual(normalizeUsage({ prompt_tokens: 100, completion_tokens: 20 }), { inputTokens: 100, outputTokens: 20, totalTokens: 120 });
  assert.deepEqual(normalizeUsage({ inputTokens: 1, outputTokens: 2 }), { inputTokens: 1, outputTokens: 2, totalTokens: 3 });
  assert.deepEqual(normalizeUsage(undefined), { inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  assert.throws(() => normalizeUsage({ prompt_tokens: -1, completion_tokens: 0 }), (e) => e.code === 'INVALID_RESPONSE');
  assert.equal(estimateCost({ inputTokens: 1000, outputTokens: 500 }, { inputCostPer1k: 0.001, outputCostPer1k: 0.002 }), 0.002);
  assert.equal(estimateCost({ inputTokens: 333, outputTokens: 111 }, { inputCostPer1k: 0.15, outputCostPer1k: 0.6 }), 0.11655);
  assert.equal(estimateCost({ inputTokens: 10, outputTokens: 10 }, {}), 0);
});

test('OpenAI 兼容供应商：请求 URL/头/体与响应解析（content/usage/finishReason/model）', async () => {
  const calls = [];
  const provider = openaiProvider('openai', { 'gpt-x': { inputCostPer1k: 1, outputCostPer1k: 2 } }, async (url, init) => {
    calls.push({ url, init });
    return { status: 200, body: okBody('你好！', { model: 'gpt-x-2026', input: 12, output: 3, finish: 'length' }) };
  });
  assert.equal(provider.supports('gpt-x'), true);
  assert.equal(provider.supports('other'), false);
  assert.equal(provider.endpoint, 'https://llm.example/v1/chat/completions');
  const res = await provider.chat({ model: 'gpt-x', messages: [{ role: 'user', content: 'hi' }], temperature: 0.5, maxTokens: 64 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://llm.example/v1/chat/completions');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(calls[0].init.headers, { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer sk-test' });
  assert.deepEqual(JSON.parse(calls[0].init.body), { model: 'gpt-x', messages: [{ role: 'user', content: 'hi' }], temperature: 0.5, max_tokens: 64 });
  assert.deepEqual(res, {
    provider: 'openai', model: 'gpt-x-2026', content: '你好！', finishReason: 'length',
    usage: { inputTokens: 12, outputTokens: 3, totalTokens: 15 }, raw: undefined,
  });
  // 可选字段缺省时不发送
  await provider.chat({ model: 'gpt-x', messages: [{ role: 'user', content: 'a' }] });
  assert.deepEqual(Object.keys(JSON.parse(calls[1].init.body)).sort(), ['messages', 'model']);
  await assert.rejects(provider.chat({ model: 'nope', messages: [{ role: 'user', content: 'a' }] }), (e) => e.code === 'MODEL_NOT_SUPPORTED');
});

test('OpenAI 兼容供应商错误映射：429 限流带 retry-after、5xx 可重试、400/422 不可重试、401/403 鉴权失败、网络异常可重试', async () => {
  const make = (status, body, headers) => openaiProvider('p', ['m'], async () => ({ status, body, headers }));
  const req = { model: 'm', messages: [{ role: 'user', content: 'x' }] };

  await assert.rejects(make(429, JSON.stringify({ error: { message: 'slow down' } }), { 'retry-after': '2' }).chat(req), (e) => {
    assert.equal(e.code, 'RATE_LIMITED');
    assert.equal(e.retryable, true);
    assert.equal(e.status, 429);
    assert.equal(e.details.retryAfterMs, 2000);
    assert.match(e.message, /slow down/);
    return true;
  });
  await assert.rejects(make(429, { error: { message: 'x' } }).chat(req), (e) => e.code === 'RATE_LIMITED' && e.details === undefined);
  await assert.rejects(make(500, '').chat(req), (e) => e.code === 'PROVIDER_ERROR' && e.retryable === true && e.status === 500);
  await assert.rejects(make(503, '').chat(req), (e) => e.code === 'PROVIDER_ERROR' && e.retryable === true);
  await assert.rejects(make(400, JSON.stringify({ error: { message: 'bad param' } })).chat(req), (e) => e.code === 'INVALID_REQUEST' && e.retryable === false && /bad param/.test(e.message));
  await assert.rejects(make(422, '').chat(req), (e) => e.code === 'INVALID_REQUEST');
  await assert.rejects(make(401, '').chat(req), (e) => e.code === 'AUTH_FAILED' && e.retryable === false && e.status === 401);
  await assert.rejects(make(403, '').chat(req), (e) => e.code === 'AUTH_FAILED');
  await assert.rejects(make(404, '').chat(req), (e) => e.code === 'MODEL_NOT_SUPPORTED');
  await assert.rejects(make(418, '').chat(req), (e) => e.code === 'PROVIDER_ERROR' && e.retryable === false && e.status === 418);

  const netFail = openaiProvider('p', ['m'], async () => { throw new Error('ECONNRESET'); });
  await assert.rejects(netFail.chat(req), (e) => e.code === 'PROVIDER_ERROR' && e.retryable === true && /ECONNRESET/.test(e.message));
});

test('OpenAI 兼容供应商：坏响应（非 JSON/缺 choices/缺 content/缺状态码）→ INVALID_RESPONSE 或 PROVIDER_ERROR', async () => {
  const req = { model: 'm', messages: [{ role: 'user', content: 'x' }] };
  await assert.rejects(openaiProvider('p', ['m'], async () => ({ status: 200, body: 'not json' })).chat(req), (e) => e.code === 'INVALID_RESPONSE');
  await assert.rejects(openaiProvider('p', ['m'], async () => ({ status: 200, body: JSON.stringify({ choices: [] }) })).chat(req), (e) => e.code === 'INVALID_RESPONSE');
  await assert.rejects(openaiProvider('p', ['m'], async () => ({ status: 200, body: JSON.stringify({ choices: [{ message: {} }] }) })).chat(req), (e) => e.code === 'INVALID_RESPONSE');
  await assert.rejects(openaiProvider('p', ['m'], async () => ({ body: okBody('x') })).chat(req), (e) => e.code === 'INVALID_RESPONSE');
  // 支持 json() 风格的 response 对象
  const res = await openaiProvider('p', ['m'], async () => ({ status: 200, json: async () => JSON.parse(okBody('via json')) })).chat(req);
  assert.equal(res.content, 'via json');
});

test('供应商配置校验：缺 name/baseUrl/apiKey/models/fetch，以及模型单价非法', () => {
  const f = async () => ({ status: 200, body: okBody('x') });
  const bad = (cfg) => assert.throws(() => createOpenAICompatibleProvider(cfg), (e) => e instanceof ModelGatewayError && e.code === 'INVALID_CONFIG');
  bad({ name: '', apiKey: 'k', models: ['m'], fetchImpl: f });
  bad({ name: 'p', baseUrl: 'ftp://x', apiKey: 'k', models: ['m'], fetchImpl: f });
  bad({ name: 'p', apiKey: '', models: ['m'], fetchImpl: f });
  bad({ name: 'p', apiKey: 'k', fetchImpl: f });
  bad({ name: 'p', apiKey: 'k', models: ['m'], fetchImpl: null });
  bad({ name: 'p', apiKey: 'k', models: { m: { inputCostPer1k: -1 } }, fetchImpl: f });
  bad({ name: 'p', apiKey: 'k', models: { '': {} }, fetchImpl: f });
});

test('网关路由：按注册顺序选支持该模型的供应商；未知模型 → NO_PROVIDER；models() 汇总目录', async () => {
  const p1 = openaiProvider('p1', ['shared'], async () => ({ status: 200, body: okBody('from-p1', { model: 'shared' }) }));
  const p2 = openaiProvider('p2', { shared: { inputCostPer1k: 1, outputCostPer1k: 1 }, only2: {} }, async () => ({ status: 200, body: okBody('from-p2', { model: 'shared' }) }));
  const gw = createModelGateway({ providers: [p1, p2], now: () => 1000 });
  const res = await gw.chat({ model: 'shared', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(res.provider, 'p1');
  assert.equal(res.content, 'from-p1');
  assert.equal(res.fallbackUsed, false);
  assert.equal(await (await gw.chat({ messages: [{ role: 'user', content: 'hi' }] }, { model: 'only2' })).provider, 'p2');
  assert.deepEqual(Object.keys(gw.models()).sort(), ['only2', 'shared']);
  assert.equal(gw.models().shared.length, 2);
  await assert.rejects(gw.chat({ messages: [{ role: 'user', content: 'hi' }] }, { model: 'ghost' }), (e) => e.code === 'NO_PROVIDER');
  await assert.rejects(gw.chat({ messages: [{ role: 'user', content: 'hi' }] }), (e) => e.code === 'INVALID_REQUEST');
});

test('网关重试：同供应商可重试错误退避重试后成功；attempts 与 trail 正确', async () => {
  let n = 0;
  const sleeps = [];
  const provider = openaiProvider('p1', { m: {} }, async () => {
    n += 1;
    if (n === 1) return { status: 500, body: '' };
    if (n === 2) return { status: 429, body: JSON.stringify({ error: { message: 'limit' } }), headers: { 'retry-after': '1' } };
    return { status: 200, body: okBody('ok', { input: 100, output: 50 }) };
  });
  let clock = 0;
  const gw = createModelGateway({
    providers: [provider], maxAttempts: 3, backoff: { initialMs: 100, maxMs: 500, multiplier: 2 },
    now: () => { clock += 10; return clock; }, sleep: async (ms) => { sleeps.push(ms); },
  });
  const res = await gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  assert.equal(res.content, 'ok');
  assert.equal(res.attempts, 3);
  assert.equal(res.fallbackUsed, false);
  assert.deepEqual(res.trial.map((t) => [t.ok, t.error ?? null]), [[false, 'PROVIDER_ERROR'], [false, 'RATE_LIMITED'], [true, null]]);
  assert.deepEqual(sleeps, [100, 1000]); // 第二次等待取 max(退避 200, retry-after 1000)
  assert.equal(gw.log()[0].ok, true);
  assert.equal(gw.stats().succeeded, 1);
});

test('网关降级：主模型重试耗尽后切到 fallbacks 里的备用模型/供应商；fallbackUsed 与 requestedModel 正确', async () => {
  const primary = openaiProvider('primary', { 'big': {} }, async () => ({ status: 503, body: '' }));
  const backup = openaiProvider('backup', { 'small': { inputCostPer1k: 0.5, outputCostPer1k: 1 } }, async (url, init) => {
    assert.equal(JSON.parse(init.body).model, 'small');
    return { status: 200, body: okBody('backup answer', { model: 'small', input: 200, output: 100 }) };
  });
  const sleeps = [];
  const gw = createModelGateway({
    providers: [primary, backup],
    fallbacks: { big: ['small'] },
    maxAttempts: 2,
    backoff: { initialMs: 10, maxMs: 10, multiplier: 1 },
    now: () => 5,
    sleep: async (ms) => { sleeps.push(ms); },
  });
  const res = await gw.chat({ model: 'big', messages: [{ role: 'user', content: 'q' }] });
  assert.equal(res.provider, 'backup');
  assert.equal(res.model, 'small');
  assert.equal(res.requestedModel, 'big');
  assert.equal(res.fallbackUsed, true);
  assert.equal(res.attempts, 3); // 2 次 big + 1 次 small
  assert.equal(res.cost, 0.2); // 200/1000*0.5 + 100/1000*1 = 0.1 + 0.1
  assert.deepEqual(sleeps, [10]);
  assert.deepEqual(res.trial.map((t) => [t.provider, t.model, t.ok]), [['primary', 'big', false], ['primary', 'big', false], ['backup', 'small', true]]);
  // 调用级 fallbacks 参数同样生效
  const res2 = await gw.chat({ model: 'big', messages: [{ role: 'user', content: 'q' }] }, { fallbacks: ['small'], maxAttempts: 1 });
  assert.equal(res2.provider, 'backup');
});

test('网关失败路径：INVALID_REQUEST 立即抛不降级；AUTH_FAILED 不重试同供应商但可降级；全部失败 → ALL_PROVIDERS_FAILED 带 attempts', async () => {
  let badCalls = 0;
  let authCalls = 0;
  const p1 = openaiProvider('p1', { m: {}, other: {}, bad: {} }, async (url, init) => {
    const model = JSON.parse(init.body).model;
    if (model === 'bad') { badCalls += 1; return { status: 400, body: JSON.stringify({ error: { message: 'bad' } }) }; }
    authCalls += 1;
    return { status: 401, body: '' };
  });
  let backupCalls = 0;
  const p2 = openaiProvider('p2', ['m'], async () => { backupCalls += 1; return { status: 200, body: okBody('backup') }; });
  const gw = createModelGateway({
    providers: [p1, p2], fallbacks: { m: ['other'] }, maxAttempts: 3,
    now: () => 0, sleep: async () => { throw new Error('不应等待'); },
  });

  await assert.rejects(gw.chat({ model: 'bad', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'INVALID_REQUEST');
  assert.equal(badCalls, 1);
  await assert.rejects(gw.chat({ model: 'bad', messages: [{ role: 'user', content: 'x' }] }, { fallbacks: ['m'] }), (e) => e.code === 'INVALID_REQUEST');
  assert.equal(backupCalls, 0);

  // 目标顺序：先「同模型的其它供应商」(m→p2)，再「fallback 模型」(other→p1)。
  // p1 对 m 返回 401（不可重试，不重试同供应商），直接切换到 p2 的 m 成功。
  const res = await gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  assert.equal(res.provider, 'p2');
  assert.equal(res.fallbackUsed, true);
  assert.equal(authCalls, 1);
  assert.equal(backupCalls, 1);
  assert.deepEqual(res.trial.map((t) => [t.provider, t.model, t.ok]), [['p1', 'm', false], ['p2', 'm', true]]);

  const allFail = createModelGateway({
    providers: [openaiProvider('x', ['z'], async () => ({ status: 503, body: '' }))],
    maxAttempts: 1, now: () => 0, sleep: async () => {},
  });
  await assert.rejects(allFail.chat({ model: 'z', messages: [{ role: 'user', content: 'x' }] }), (e) => {
    assert.equal(e.code, 'ALL_PROVIDERS_FAILED');
    assert.deepEqual(e.details.attempts.map((t) => [t.provider, t.model, t.error]), [['x', 'z', 'PROVIDER_ERROR']]);
    return true;
  });
  const log = allFail.log();
  assert.equal(log.length, 1);
  assert.equal(log[0].ok, false);
  assert.equal(allFail.stats().failed, 1);
});

test('网关日志与统计：成功/失败记录、按 provider/ok 过滤、limit、返回副本、费用与 token 汇总', async () => {
  const p1 = openaiProvider('p1', { m: { inputCostPer1k: 1, outputCostPer1k: 2 } }, async () => ({ status: 200, body: okBody('a', { input: 1000, output: 500 }) }));
  const p2 = openaiProvider('p2', { n: { inputCostPer1k: 0.5, outputCostPer1k: 0.5 } }, async () => ({ status: 200, body: okBody('b', { input: 200, output: 0 }) }));
  const gw = createModelGateway({ providers: [p1, p2], now: () => 1000 });
  await gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  await gw.chat({ model: 'n', messages: [{ role: 'user', content: 'x' }] });
  const log = gw.log();
  assert.equal(log.length, 2);
  assert.deepEqual(log.map((r) => [r.id, r.requestedModel, r.provider, r.ok]), [['call-rs-1', 'm', 'p1', true], ['call-rs-2', 'n', 'p2', true]]);
  log[0].ok = false;
  assert.equal(gw.log()[0].ok, true);
  assert.equal(gw.log({ provider: 'p2' }).length, 1);
  assert.equal(gw.log({ limit: 1 })[0].provider, 'p2');
  assert.equal(gw.log({ limit: 0 }).length, 0);
  const stats = gw.stats();
  assert.equal(stats.calls, 2);
  assert.equal(stats.succeeded, 2);
  assert.equal(stats.totalTokens, 1700);
  assert.equal(stats.cost, 2.1); // 1*1 + 0.5*2 + 0.2*0.5 = 1 + 1 + 0.1
  assert.deepEqual(stats.byProvider.p1, { calls: 1, tokens: 1500, cost: 2 });
  assert.deepEqual(stats.byProvider.p2, { calls: 1, tokens: 200, cost: 0.1 });
});

test('网关配置与参数校验：providers 形状/重名/重试参数/fallbacks 类型/调用级参数', () => {
  const p = openaiProvider('p', ['m'], async () => ({ status: 200, body: okBody('x') }));
  const bad = (cfg) => assert.throws(() => createModelGateway(cfg), (e) => e instanceof ModelGatewayError);
  bad({});
  bad({ providers: [p, p] });
  bad({ providers: [{ name: 'x' }] });
  bad({ providers: [p], maxAttempts: 0 });
  bad({ providers: [p], backoff: { initialMs: 10, maxMs: 5 } });
  bad({ providers: [p], fallbacks: { m: 'not-array' } });
  bad({ providers: [p], maxRetryAfterMs: -1 });
  bad({ providers: [p], now: 1 });
  const gw = createModelGateway({ providers: [p] });
  return Promise.all([
    assert.rejects(gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] }, { maxAttempts: 0 }), (e) => e.code === 'INVALID_REQUEST'),
    assert.rejects(gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] }, { fallbacks: 'm' }), (e) => e.code === 'INVALID_REQUEST'),
    assert.rejects(gw.chat({ messages: [] }), (e) => e.code === 'INVALID_REQUEST'),
    assert.throws(() => gw.log({ limit: -1 }), (e) => e.code === 'INVALID_REQUEST'),
  ]);
});

test('确定性：注入时钟与 id 前缀 → 相同输入得到相同 callId 与零延迟日志', async () => {
  const provider = openaiProvider('p', ['m'], async () => ({ status: 200, body: okBody('x') }));
  const gw = createModelGateway({ providers: [provider], now: () => 5000, idPrefix: 'gw' });
  const r1 = await gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  const r2 = await gw.chat({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  assert.deepEqual([r1.callId, r2.callId], ['gw-3uw-1', 'gw-3uw-2']);
  const log = gw.log();
  assert.ok(log.every((r) => r.startedAt === 5000 && r.finishedAt === 5000));
});