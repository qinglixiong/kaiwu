/**
 * G06 Agent 与工具编排层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G06_agent/tests/agent.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AgentError,
  assertArgs,
  createAgentRunner,
  createToolRegistry,
  validateArgs,
} from '../src/index.mjs';

const WEATHER_SCHEMA = {
  type: 'object',
  required: ['city'],
  additionalProperties: false,
  properties: {
    city: { type: 'string', minLength: 1 },
    days: { type: 'integer', minimum: 1, maximum: 7 },
    unit: { type: 'string', enum: ['c', 'f'] },
    tags: { type: 'array', items: { type: 'string' }, maxItems: 2 },
  },
};

function makeTools() {
  const reg = createToolRegistry();
  reg.register('get_price', {
    description: '查询商品报价',
    parameters: {
      type: 'object',
      required: ['name'],
      additionalProperties: false,
      properties: { name: { type: 'string', minLength: 1 } },
    },
    handler: ({ name }) => ({ name, price: 168 }),
  });
  reg.register('add', {
    description: '两数相加',
    parameters: { type: 'object', required: ['a', 'b'], properties: { a: { type: 'number' }, b: { type: 'number' } } },
    handler: async ({ a, b }) => a + b,
  });
  reg.register('refund', {
    description: '发起退款（需人工审批）',
    parameters: { type: 'object', required: ['orderId', 'amount'], properties: { orderId: { type: 'string' }, amount: { type: 'number', minimum: 0 } } },
    requiresApproval: true,
    handler: ({ orderId, amount }) => ({ refunded: true, orderId, amount }),
  });
  return reg;
}

function scriptedModel(responses) {
  const requests = [];
  return {
    requests,
    chat: async (req) => {
      requests.push(req);
      const next = responses.shift();
      if (!next) throw new Error('模型脚本已耗尽');
      return typeof next === 'function' ? next(req) : next;
    },
  };
}

test('validateArgs：类型/必填/额外字段/enum/范围/长度/数组元素，错误路径精确定位', () => {
  assert.deepEqual(validateArgs(WEATHER_SCHEMA, { city: '遵义', days: 3, unit: 'c', tags: ['a'] }), { valid: true, errors: [] });
  const r1 = validateArgs(WEATHER_SCHEMA, { days: 3 });
  assert.equal(r1.valid, false);
  assert.deepEqual(r1.errors, [{ path: 'city', message: '必填字段缺失' }]);
  const r2 = validateArgs(WEATHER_SCHEMA, { city: '遵义', extra: 1 });
  assert.deepEqual(r2.errors, [{ path: 'extra', message: '不允许的额外字段' }]);
  const r3 = validateArgs(WEATHER_SCHEMA, { city: '', days: 0, unit: 'k', tags: ['a', 'b', 'c'] });
  assert.equal(r3.valid, false);
  assert.deepEqual(r3.errors.map((e) => e.path).sort(), ['city', 'days', 'tags', 'unit'].sort());
  const r4 = validateArgs(WEATHER_SCHEMA, { city: 'x', days: 2.5, tags: ['a', 1] });
  assert.deepEqual(r4.errors.map((e) => e.path).sort(), ['days', 'tags[1]'].sort());
  assert.deepEqual(validateArgs({ type: 'string' }, 1).errors[0].message, '期望类型 string，实际 integer');
  assert.equal(validateArgs({ type: 'number' }, 1).valid, true);
  assert.equal(validateArgs({ type: ['string', 'null'] }, null).valid, true);
  assert.throws(() => validateArgs(null, {}), (e) => e instanceof AgentError && e.code === 'INVALID_ARGUMENT');
  assert.throws(() => assertArgs(WEATHER_SCHEMA, {}, '调用 get_weather'), (e) => e.code === 'ARGS_INVALID' && /city/.test(e.message) && e.details.errors.length === 1);
  assert.deepEqual(assertArgs(WEATHER_SCHEMA, { city: '遵义' }), { city: '遵义' });
});

test('工具注册表：注册校验、重名冲突、定义输出为 OpenAI tools 格式、返回副本隔离', () => {
  const reg = makeTools();
  assert.deepEqual(reg.names(), ['get_price', 'add', 'refund']);
  assert.equal(reg.has('add'), true);
  assert.equal(reg.has('nope'), false);
  const defs = reg.definitions();
  assert.equal(defs.length, 3);
  assert.deepEqual(Object.keys(defs[0]), ['type', 'function']);
  assert.equal(defs[0].type, 'function');
  assert.deepEqual(Object.keys(defs[0].function), ['name', 'description', 'parameters']);
  assert.deepEqual(defs[0].function.parameters.required, ['name']);
  defs[0].function.parameters.required.push('hack');
  assert.deepEqual(reg.definitions()[0].function.parameters.required, ['name']);

  assert.throws(() => reg.register('add', { description: 'x', parameters: { type: 'object' }, handler: () => 1 }), (e) => e.code === 'TOOL_CONFLICT');
  assert.throws(() => reg.register('bad name!', { description: 'x', parameters: { type: 'object' }, handler: () => 1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { description: ' ', parameters: { type: 'object' }, handler: () => 1 }), (e) => e.code === 'TOOL_INVALID');
  assert.throws(() => reg.register('x', { description: 'd', parameters: { type: 'string' }, handler: () => 1 }), (e) => e.code === 'TOOL_INVALID');
  assert.throws(() => reg.register('x', { description: 'd', parameters: { type: 'object' } }), (e) => e.code === 'TOOL_INVALID');
  assert.throws(() => reg.register('x', null), (e) => e.code === 'TOOL_INVALID');
  assert.throws(() => reg.register('x', { description: 'd', parameters: { type: 'object' }, handler: () => 1, requiresApproval: 'yes' }), (e) => e.code === 'TOOL_INVALID');
});

test('工具执行：同步/异步 handler；参数不合法→ARGS_INVALID；未注册→TOOL_NOT_FOUND；handler 抛错→TOOL_FAILED 带原因', async () => {
  const reg = makeTools();
  assert.deepEqual(await reg.execute('get_price', { name: 'BV2.5 铜线' }), { name: 'BV2.5 铜线', price: 168 });
  assert.equal(await reg.execute('add', { a: 2, b: 3 }), 5);
  await assert.rejects(() => reg.execute('get_price', {}), (e) => e.code === 'ARGS_INVALID' && e.details.errors[0].path === 'name');
  await assert.rejects(() => reg.execute('missing', {}), (e) => e.code === 'TOOL_NOT_FOUND');
  reg.register('boom', { description: '总是失败', parameters: { type: 'object' }, handler: () => { throw new Error('底层爆炸'); } });
  await assert.rejects(() => reg.execute('boom', {}), (e) => e.code === 'TOOL_FAILED' && /底层爆炸/.test(e.message) && e.details.tool === 'boom');
  assert.equal(reg.get('missing'), null);
  const got = reg.get('add');
  got.parameters.required.push('x');
  assert.deepEqual(reg.get('add').parameters.required, ['a', 'b']);
});

test('编排循环：先调工具再出最终答案——请求消息序列、工具定义、返回结构与 trace 全链路正确', async () => {
  const reg = makeTools();
  const model = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'get_price', arguments: { name: 'BV2.5 铜线' } }] },
    { role: 'assistant', content: 'BV2.5 铜线报价 168 元。' },
  ]);
  const runner = createAgentRunner({ model, tools: reg });
  const out = await runner.run({ user: '铜线多少钱' });
  assert.equal(out.status, 'completed');
  assert.equal(out.output, 'BV2.5 铜线报价 168 元。');
  assert.equal(out.steps, 2);
  assert.equal(out.trace.length, 1);
  assert.deepEqual({ ...out.trace[0], result: undefined }, { step: 1, id: 'c1', name: 'get_price', arguments: { name: 'BV2.5 铜线' }, status: 'ok', result: undefined });
  assert.equal(out.trace[0].result.price, 168);

  // 第 1 次请求：只有用户消息，带 3 个工具定义
  assert.equal(model.requests.length, 2);
  assert.deepEqual(model.requests[0].messages, [{ role: 'user', content: '铜线多少钱' }]);
  assert.equal(model.requests[0].tools.length, 3);
  assert.equal(model.requests[0].step, 1);
  // 第 2 次请求：user → assistant(带 toolCalls) → tool(结果)
  const m2 = model.requests[1].messages;
  assert.deepEqual(m2.map((m) => m.role), ['user', 'assistant', 'tool']);
  assert.equal(m2[1].toolCalls[0].id, 'c1');
  assert.equal(m2[2].toolCallId, 'c1');
  assert.equal(m2[2].name, 'get_price');
  assert.equal(m2[2].content, '{"name":"BV2.5 铜线","price":168}');
  // 最终消息里有最终回答
  assert.deepEqual(out.messages.at(-1), { role: 'assistant', content: 'BV2.5 铜线报价 168 元。' });
});

test('编排循环：兼容 OpenAI 原始响应形状（choices[0].message.tool_calls + arguments 为 JSON 字符串），支持异步工具', async () => {
  const reg = makeTools();
  const model = scriptedModel([
    {
      choices: [{
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'call_x', type: 'function', function: { name: 'add', arguments: '{"a": 2, "b": 3}' } }],
        },
      }],
    },
    { choices: [{ message: { role: 'assistant', content: '结果是 5' } }] },
  ]);
  const out = await createAgentRunner({ model, tools: reg }).run({ user: '2+3 等于几' });
  assert.equal(out.status, 'completed');
  assert.equal(out.output, '结果是 5');
  assert.equal(out.trace[0].status, 'ok');
  assert.equal(out.trace[0].result, 5);
  assert.equal(out.messages.find((m) => m.role === 'tool').content, '5');
});

test('可恢复错误：未知工具、参数不合法、工具抛错、arguments 空串都不中断循环，错误回传模型后可自愈', async () => {
  const reg = makeTools();
  reg.register('boom', { description: '失败工具', parameters: { type: 'object' }, handler: () => { throw new Error('库存服务不可用'); } });
  const model = scriptedModel([
    {
      role: 'assistant',
      content: '',
      toolCalls: [
        { id: 'c1', name: 'ghost_tool', arguments: {} },
        { id: 'c2', name: 'get_price', arguments: {} },
        { id: 'c3', name: 'boom', arguments: {} },
        { id: 'c4', name: 'add', arguments: '' },
      ],
    },
    { role: 'assistant', content: '抱歉，工具暂时不可用。' },
  ]);
  const out = await createAgentRunner({ model, tools: reg }).run({ user: '查价' });
  assert.equal(out.status, 'completed');
  assert.deepEqual(out.trace.map((t) => [t.id, t.status, t.error?.code]), [
    ['c1', 'error', 'TOOL_NOT_FOUND'],
    ['c2', 'error', 'ARGS_INVALID'],
    ['c3', 'error', 'TOOL_FAILED'],
    ['c4', 'error', 'ARGS_INVALID'],
  ]);
  const toolMsgs = out.messages.filter((m) => m.role === 'tool');
  assert.equal(toolMsgs.length, 4);
  assert.match(toolMsgs[0].content, /^错误\[TOOL_NOT_FOUND\]/);
  assert.match(toolMsgs[1].content, /^错误\[ARGS_INVALID\].*name/);
  assert.match(toolMsgs[2].content, /^错误\[TOOL_FAILED\].*库存服务不可用/);
  assert.match(toolMsgs[3].content, /^错误\[ARGS_INVALID\]/); // 空串 arguments 解析为 {}，缺必填 a/b
  assert.equal(out.steps, 2);
  assert.equal(out.output, '抱歉，工具暂时不可用。');
});

test('人工审批：approve 返回 true 才执行；返回 false 则拒绝且 handler 不被调用、模型收到 APPROVAL_DENIED', async () => {
  const reg = makeTools();
  let called = 0;
  reg.register('refund2', {
    description: '退款',
    parameters: { type: 'object', required: ['orderId'], properties: { orderId: { type: 'string' } } },
    requiresApproval: true,
    handler: () => { called += 1; return 'ok'; },
  });
  const seen = [];
  const model = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'r1', name: 'refund', arguments: { orderId: 'A1', amount: 50 } }] },
    { role: 'assistant', content: '退款已提交' },
  ]);
  const out = await createAgentRunner({ model, tools: reg }).run({
    user: '给订单 A1 退款 50',
    approve: async (call, ctx) => { seen.push({ call, ctx }); return { approved: true, by: '店长' }; },
  });
  assert.equal(out.status, 'completed');
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].call, { id: 'r1', name: 'refund', arguments: { orderId: 'A1', amount: 50 } });
  assert.equal(seen[0].ctx.step, 1);
  assert.equal(seen[0].ctx.tool.name, 'refund');
  assert.equal(seen[0].ctx.tool.requiresApproval, true);
  assert.equal(out.trace[0].status, 'ok');
  assert.equal(out.trace[0].approval, 'approved');
  assert.deepEqual(out.trace[0].result, { refunded: true, orderId: 'A1', amount: 50 });

  // 拒绝路径
  const model2 = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'r2', name: 'refund2', arguments: { orderId: 'A2' } }] },
    { role: 'assistant', content: '退款未通过审批，已告知客户' },
  ]);
  const out2 = await createAgentRunner({ model: model2, tools: reg }).run({ user: '退款', approve: () => false });
  assert.equal(out2.status, 'completed');
  assert.equal(called, 0);
  assert.equal(out2.trace[0].status, 'denied');
  assert.equal(out2.trace[0].approval, 'denied');
  assert.equal(out2.trace[0].error.code, 'APPROVAL_DENIED');
  const deniedMsg = out2.messages.find((m) => m.role === 'tool');
  assert.match(deniedMsg.content, /^错误\[APPROVAL_DENIED\]/);
  assert.equal(out2.output, '退款未通过审批，已告知客户');
  // 无需审批的工具不触发 approve
  let approveCalls = 0;
  const model3 = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'p1', name: 'get_price', arguments: { name: '螺丝' } }] },
    { role: 'assistant', content: '0.12 元' },
  ]);
  await createAgentRunner({ model: model3, tools: reg }).run({ user: 'x', approve: () => { approveCalls += 1; return true; } });
  assert.equal(approveCalls, 0);
});

test('人工审批：需要审批但未提供 approve 函数 → 挂起返回 awaiting_approval，不执行任何工具，可带着审批函数重跑恢复', async () => {
  const reg = makeTools();
  let executed = 0;
  reg.register('danger', {
    description: '危险操作',
    parameters: { type: 'object' },
    requiresApproval: true,
    handler: () => { executed += 1; return 'done'; },
  });
  const first = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'd1', name: 'danger', arguments: {} }, { id: 'p1', name: 'get_price', arguments: { name: '螺丝' } }] },
  ]);
  const runner = createAgentRunner({ model: first, tools: reg });
  const paused = await runner.run({ user: '执行危险操作' });
  assert.equal(paused.status, 'awaiting_approval');
  assert.equal(executed, 0);
  assert.equal(paused.steps, 1);
  assert.deepEqual(paused.pending, [{ id: 'd1', name: 'danger', arguments: {} }]);
  assert.deepEqual(paused.trace, []);
  // 挂起时消息末尾是带 toolCalls 的 assistant，不含任何 tool 结果
  assert.equal(paused.messages.at(-1).role, 'assistant');
  assert.equal(paused.messages.at(-1).toolCalls.length, 2);
  assert.equal(paused.messages.filter((m) => m.role === 'tool').length, 0);

  // 继续：必须带 approve 函数；先执行挂起批次，再进入下一步循环
  await assert.rejects(() => runner.resume(paused, {}), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.resume({ status: 'completed' }, { approve: () => true }), (e) => e.code === 'INVALID_ARGUMENT');
  const cont = scriptedModel([{ role: 'assistant', content: '已完成' }]);
  const resumer = createAgentRunner({ model: cont, tools: reg });
  const resumed = await resumer.resume(paused, { approve: () => true });
  assert.equal(resumed.status, 'completed');
  assert.equal(executed, 1);
  assert.deepEqual(resumed.trace.map((t) => [t.id, t.status, t.approval]), [['d1', 'ok', 'approved'], ['p1', 'ok', undefined]]);
  assert.equal(resumed.steps, 2);
  assert.equal(cont.requests.length, 1);
  assert.deepEqual(cont.requests[0].messages.filter((m) => m.role === 'tool').map((m) => m.toolCallId), ['d1', 'p1']);
  assert.equal(cont.requests[0].step, 2);

  // 挂起 → 审批被拒：拒绝结果回传模型，模型可给最终回答
  const paused2 = await createAgentRunner({
    model: scriptedModel([{ role: 'assistant', content: '', toolCalls: [{ id: 'd2', name: 'danger', arguments: {} }] }]),
    tools: reg,
  }).run({ user: '再来' });
  assert.equal(paused2.status, 'awaiting_approval');
  const resumed2 = await createAgentRunner({ model: scriptedModel([{ role: 'assistant', content: '已取消' }]), tools: reg }).resume(paused2, { approve: () => false });
  assert.equal(resumed2.status, 'completed');
  assert.equal(executed, 1);
  assert.equal(resumed2.trace[0].status, 'denied');
  assert.equal(resumed2.output, '已取消');
});

test('步数上限：模型连续请求工具时在 maxSteps 停止并返回 max_steps；单次调用可覆盖 maxSteps', async () => {
  const reg = makeTools();
  let n = 0;
  const loopModel = {
    chat: () => {
      n += 1;
      return { role: 'assistant', content: '', toolCalls: [{ id: `c${n}`, name: 'get_price', arguments: { name: `商品${n}` } }] };
    },
  };
  const runner = createAgentRunner({ model: loopModel, tools: reg, maxSteps: 3 });
  const out = await runner.run({ user: '无限查价' });
  assert.equal(out.status, 'max_steps');
  assert.equal(out.steps, 3);
  assert.equal(out.trace.length, 3);
  assert.equal(n, 3);
  const out2 = await createAgentRunner({ model: loopModel, tools: reg, maxSteps: 8 }).run({ user: 'x', maxSteps: 2 });
  assert.equal(out2.status, 'max_steps');
  assert.equal(out2.trace.length, 2);
  assert.equal(n, 5);
});

test('工具结果截断：长结果按 maxToolResultChars 截断并带 …[truncated] 标记', async () => {
  const reg = createToolRegistry();
  reg.register('big', { description: '返回长文本', parameters: { type: 'object' }, handler: () => 'x'.repeat(100) });
  const model = scriptedModel([
    { role: 'assistant', content: '', toolCalls: [{ id: 'b1', name: 'big', arguments: {} }] },
    { role: 'assistant', content: '好' },
  ]);
  const out = await createAgentRunner({ model, tools: reg, maxToolResultChars: 10 }).run({ user: 'x' });
  const toolMsg = out.messages.find((m) => m.role === 'tool');
  assert.equal(toolMsg.content, 'xxxxxxxxxx…[truncated]');
  assert.equal(out.trace[0].result.length, 100); // trace 保留完整结果
});

test('参数与异常校验：配置非法、消息非法、模型抛错→MODEL_ERROR、审批函数抛错→APPROVAL_ERROR、坏响应→MODEL_ERROR', async () => {
  const reg = makeTools();
  const okModel = scriptedModel([{ role: 'assistant', content: 'ok' }]);
  assert.throws(() => createAgentRunner({ tools: reg }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createAgentRunner({ model: okModel }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createAgentRunner({ model: okModel, tools: reg, maxSteps: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createAgentRunner({ model: okModel, tools: reg, maxToolResultChars: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  const runner = createAgentRunner({ model: scriptedModel([{ role: 'assistant', content: 'ok' }]), tools: reg });
  await assert.rejects(() => runner.run({}), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ user: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ user: 'x', messages: [{ role: 'user', content: 'x' }] }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ messages: [] }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ messages: [{ role: 'hacker', content: 'x' }] }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ messages: [{ role: 'user' }] }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ user: 'x', approve: 'yes' }), (e) => e.code === 'INVALID_ARGUMENT');
  await assert.rejects(() => runner.run({ user: 'x', maxSteps: 0 }), (e) => e.code === 'INVALID_ARGUMENT');

  const throwing = createAgentRunner({ model: { chat: () => { throw new Error('网关 503'); } }, tools: reg });
  await assert.rejects(() => throwing.run({ user: 'x' }), (e) => e.code === 'MODEL_ERROR' && /网关 503/.test(e.message));
  const badArgs = createAgentRunner({ model: { chat: () => ({ content: '', toolCalls: [{ name: 'add', arguments: '{bad json' }] }) }, tools: reg });
  await assert.rejects(() => badArgs.run({ user: 'x' }), (e) => e.code === 'MODEL_ERROR');
  const badShape = createAgentRunner({ model: { chat: () => 'not object' }, tools: reg });
  await assert.rejects(() => badShape.run({ user: 'x' }), (e) => e.code === 'MODEL_ERROR');
  const noName = createAgentRunner({ model: { chat: () => ({ content: '', toolCalls: [{ arguments: {} }] }) }, tools: reg });
  await assert.rejects(() => noName.run({ user: 'x' }), (e) => e.code === 'MODEL_ERROR');

  const approveBoom = createAgentRunner({
    model: scriptedModel([{ role: 'assistant', content: '', toolCalls: [{ id: 'r1', name: 'refund', arguments: { orderId: 'A1', amount: 1 } }] }]),
    tools: reg,
  });
  await assert.rejects(() => approveBoom.run({ user: 'x', approve: () => { throw new Error('审批服务掉线'); } }), (e) => e.code === 'APPROVAL_ERROR' && /审批服务掉线/.test(e.message));
});

test('缺省 toolCall id 自动补 call_i；多工具批次按序执行并保持结果顺序；传入 messages 不被原地篡改；端到端确定性', async () => {
  const reg = makeTools();
  const runOnce = async () => {
    const model = scriptedModel([
      { role: 'assistant', content: '查询中', toolCalls: [{ name: 'get_price', arguments: { name: 'A' } }, { name: 'add', arguments: { a: 1, b: 2 } }] },
      { role: 'assistant', content: '完成' },
    ]);
    const seed = [{ role: 'system', content: '你是导购' }, { role: 'user', content: '查价' }];
    const out = await createAgentRunner({ model, tools: reg }).run({ messages: seed });
    return { out, seed };
  };
  const a = await runOnce();
  const b = await runOnce();
  assert.deepEqual(a.out, b.out);
  assert.deepEqual(a.seed, [{ role: 'system', content: '你是导购' }, { role: 'user', content: '查价' }]);
  assert.deepEqual(a.out.trace.map((t) => [t.id, t.name, t.status]), [['call_0', 'get_price', 'ok'], ['call_1', 'add', 'ok']]);
  assert.deepEqual(a.out.messages.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m.content]), [['call_0', '{"name":"A","price":168}'], ['call_1', '3']]);
});