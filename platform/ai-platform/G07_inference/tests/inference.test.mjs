/**
 * G07 模型托管与推理层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G07_inference/tests/inference.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InferenceError,
  MODEL_STATUSES,
  createInferenceScheduler,
  createModelRegistry,
} from '../src/index.mjs';

const tick = () => new Promise((r) => setImmediate(r));

function deferredRunner() {
  const calls = [];
  const runner = (ctx) => new Promise((resolve, reject) => {
    calls.push({ ctx, resolve, reject });
  });
  return { runner, calls };
}

test('模型注册表：注册/查询/状态切换/列表；重名冲突、参数上限与状态校验；返回副本隔离', () => {
  const reg = createModelRegistry();
  const m = reg.register('qwen2.5-7b-instruct', { contextWindow: 8192, maxOutputTokens: 2048, metadata: { gpu: 'A10' } });
  assert.deepEqual(m, { id: 'qwen2.5-7b-instruct', contextWindow: 8192, maxOutputTokens: 2048, status: 'available', metadata: { gpu: 'A10' } });
  assert.deepEqual(reg.register('tiny').contextWindow, 4096);
  assert.deepEqual(MODEL_STATUSES, ['available', 'unavailable', 'deprecated']);
  assert.equal(reg.has('tiny'), true);
  assert.deepEqual(reg.list().map((x) => x.id), ['qwen2.5-7b-instruct', 'tiny']);
  assert.equal(reg.get('missing'), null);

  const got = reg.get('tiny');
  got.metadata.hack = true;
  assert.deepEqual(reg.get('tiny').metadata, {});
  assert.equal(reg.setStatus('tiny', 'deprecated').status, 'deprecated');
  assert.throws(() => reg.resolve('tiny'), (e) => e instanceof InferenceError && e.code === 'MODEL_NOT_AVAILABLE');
  assert.throws(() => reg.get('nope') === null ? (() => { throw new InferenceError('MODEL_NOT_FOUND', ''); })() : null, (e) => e.code === 'MODEL_NOT_FOUND');
  assert.throws(() => reg.resolve('nope'), (e) => e.code === 'MODEL_NOT_FOUND');
  reg.setStatus('tiny', 'available');
  assert.equal(reg.resolve('tiny').status, 'available');

  assert.throws(() => reg.register('qwen2.5-7b-instruct'), (e) => e.code === 'MODEL_CONFLICT');
  assert.throws(() => reg.register('bad id!'), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { contextWindow: 100, maxOutputTokens: 200 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { contextWindow: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { status: 'weird' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { metadata: [] }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', null), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.setStatus('nope', 'available'), (e) => e.code === 'MODEL_NOT_FOUND');
  assert.throws(() => reg.setStatus('qwen2.5-7b-instruct', 'weird'), (e) => e.code === 'INVALID_ARGUMENT');
});

test('调度器：提交任务→runner 收到完整上下文→成功落地；id 按序号自增；get/stats 准确', async () => {
  let clock = 1000;
  const seen = [];
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 2, maxQueue: 4, now: () => clock });
  scheduler.models.register('m1', { contextWindow: 1000, maxOutputTokens: 100, metadata: { node: 'gpu-1' } });
  const a = scheduler.submit({ model: 'm1', input: '你好', maxTokens: 50, promptTokens: 10, priority: 1, metadata: { user: 'u1' } });
  assert.equal(a.id, 'job-1');
  assert.equal(a.status, 'running');
  assert.equal(a.submittedAt, 1000);
  assert.equal(a.startedAt, 1000);
  assert.equal(a.deadlineAt, undefined);
  const b = scheduler.submit({ model: 'm1', input: '再见' });
  assert.equal(b.id, 'job-2');
  assert.equal(scheduler.stats().running, 2);
  assert.equal(scheduler.stats().total, 2);
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].ctx.model, { id: 'm1', contextWindow: 1000, maxOutputTokens: 100, status: 'available', metadata: { node: 'gpu-1' } });
  assert.equal(calls[0].ctx.input, '你好');
  assert.equal(calls[0].ctx.maxTokens, 50);
  assert.equal(calls[0].ctx.promptTokens, 10);
  assert.deepEqual(calls[0].ctx.metadata, { user: 'u1' });
  assert.equal(calls[0].ctx.scheduledAt, 1000);
  assert.equal(calls[0].ctx.signal.aborted, false);
  assert.equal('maxTokens' in calls[1].ctx, false);

  clock = 1500;
  calls[0].resolve({ text: '回复一', tokens: 5 });
  const done = await scheduler.wait('job-1');
  assert.equal(done.status, 'succeeded');
  assert.deepEqual(done.result, { text: '回复一', tokens: 5 });
  assert.equal(done.finishedAt, 1500);
  assert.equal(scheduler.get('job-1').status, 'succeeded');
  assert.equal(scheduler.get('missing'), null);
  calls[1].resolve('ok');
  await scheduler.waitIdle();
  const st = scheduler.stats();
  assert.deepEqual({ ...st }, { queued: 0, running: 0, succeeded: 2, failed: 0, cancelled: 0, total: 2, maxConcurrent: 2, maxQueue: 4 });
});

test('调度顺序：并发满时高优先级先跑，同优先级按提交顺序 FCFS', async () => {
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 1, maxQueue: 8, idPrefix: 'r' });
  scheduler.models.register('m');
  const order = [];
  const ids = [];
  ids.push(scheduler.submit({ model: 'm', input: 'A', priority: 0 }).id); // 立即运行
  ids.push(scheduler.submit({ model: 'm', input: 'B', priority: 5 }).id);
  ids.push(scheduler.submit({ model: 'm', input: 'C', priority: 0 }).id);
  ids.push(scheduler.submit({ model: 'm', input: 'D', priority: 5 }).id);
  ids.push(scheduler.submit({ model: 'm', input: 'E', priority: 9 }).id);
  assert.deepEqual(ids, ['r-1', 'r-2', 'r-3', 'r-4', 'r-5']);
  assert.deepEqual([scheduler.get(ids[0]).status, scheduler.get(ids[1]).status], ['running', 'queued']);
  assert.equal(scheduler.stats().queued, 4);
  for (let i = 0; i < 5; i += 1) {
    await tick();
    const c = calls[i];
    order.push(c.ctx.input);
    if (i === 0) {
      const snap = scheduler.get(ids[1]);
      snap.priority = 999; // 返回的是副本，不改内部状态
      assert.equal(scheduler.get(ids[1]).priority, 5);
    }
    c.resolve(c.ctx.input);
    await tick();
    await tick();
  }
  assert.deepEqual(order, ['A', 'E', 'B', 'D', 'C']);
  await scheduler.waitIdle();
});

test('并发上限：同时在跑不超过 maxConcurrent；完成一个立刻补位；waitIdle 等全部结束', async () => {
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 2, maxQueue: 8 });
  scheduler.models.register('m');
  const a = scheduler.submit({ model: 'm', input: 'a' });
  const b = scheduler.submit({ model: 'm', input: 'b' });
  const c = scheduler.submit({ model: 'm', input: 'c' });
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual([a.id, b.id, c.id].map((id) => scheduler.get(id).status), ['running', 'running', 'queued']);
  assert.equal(scheduler.stats().running, 2);
  assert.equal(scheduler.stats().queued, 1);

  let idle = false;
  const idlePromise = scheduler.waitIdle().then(() => { idle = true; });
  calls[1].resolve('b-done');
  await tick();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].ctx.input, 'c');
  assert.equal(scheduler.stats().running, 2);
  assert.equal(idle, false);
  calls[0].resolve('a-done');
  calls[2].resolve('c-done');
  await idlePromise;
  assert.equal(idle, true);
  assert.equal(scheduler.stats().succeeded, 3);
});

test('排队上限：队列满时再提交抛 QUEUE_FULL；队列空位释放后可继续提交', async () => {
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 1, maxQueue: 1 });
  scheduler.models.register('m');
  const j1 = scheduler.submit({ model: 'm', input: '1' });
  scheduler.submit({ model: 'm', input: '2' });
  assert.throws(() => scheduler.submit({ model: 'm', input: '3' }), (e) => e instanceof InferenceError && e.code === 'QUEUE_FULL');
  await tick();
  calls[0].resolve('ok');
  await scheduler.wait(j1.id);
  await tick();
  assert.equal(calls.length, 2);
  // 现在 running=1、queued=0，又可以排 1 个
  const j3 = scheduler.submit({ model: 'm', input: '3' });
  assert.equal(j3.status, 'queued');
  calls[1].resolve('ok');
  await tick();
  calls[2].resolve('ok');
  await scheduler.waitIdle();
  assert.equal(scheduler.stats().succeeded, 3);
});

test('提交校验：模型未注册/不可用、maxTokens 超上限、上下文超窗、非法字段', async () => {
  const scheduler = createInferenceScheduler({ runner: () => 'ok', maxConcurrent: 1 });
  scheduler.models.register('big', { contextWindow: 1000, maxOutputTokens: 100 });
  scheduler.models.register('off', { status: 'unavailable' });
  assert.throws(() => scheduler.submit({ model: 'ghost', input: 'x' }), (e) => e.code === 'MODEL_NOT_FOUND');
  assert.throws(() => scheduler.submit({ model: 'off', input: 'x' }), (e) => e.code === 'MODEL_NOT_AVAILABLE');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', maxTokens: 101 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', promptTokens: 950 }), (e) => e.code === 'CONTEXT_TOO_LONG'); // 950 + 默认预留 100 > 1000
  scheduler.models.register('small', { contextWindow: 100, maxOutputTokens: 10 });
  assert.throws(() => scheduler.submit({ model: 'small', input: 'x', promptTokens: 95, maxTokens: 10 }), (e) => e.code === 'CONTEXT_TOO_LONG');
  const okJob = scheduler.submit({ model: 'small', input: 'x', promptTokens: 90, maxTokens: 10 }); // 正好 100
  assert.equal(okJob.status, 'running');
  await scheduler.waitIdle();

  assert.throws(() => scheduler.submit(), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: '', input: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', priority: 'high' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', deadlineMs: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', maxTokens: 1.5 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', promptTokens: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => scheduler.submit({ model: 'big', input: 'x', metadata: [] }), (e) => e.code === 'INVALID_ARGUMENT');

  assert.throws(() => createInferenceScheduler({}), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createInferenceScheduler({ runner: () => 1, maxConcurrent: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createInferenceScheduler({ runner: () => 1, maxQueue: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createInferenceScheduler({ runner: () => 1, now: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createInferenceScheduler({ runner: () => 1, models: {} }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('推理失败：runner 抛错→failed/INFERENCE_FAILED 并带原因；不阻塞后续排队任务', async () => {
  const calls = [];
  const scheduler = createInferenceScheduler({
    runner: (ctx) => {
      calls.push(ctx.input);
      if (ctx.input === 'bad') throw new Error('CUDA out of memory');
      return `ok:${ctx.input}`;
    },
    maxConcurrent: 1,
  });
  scheduler.models.register('m');
  const j1 = scheduler.submit({ model: 'm', input: 'bad' });
  const j2 = scheduler.submit({ model: 'm', input: 'good' });
  const r1 = await scheduler.wait(j1.id);
  const r2 = await scheduler.wait(j2.id);
  assert.equal(r1.status, 'failed');
  assert.deepEqual(r1.error, { code: 'INFERENCE_FAILED', message: 'CUDA out of memory' });
  assert.equal(r2.status, 'succeeded');
  assert.equal(r2.result, 'ok:good');
  assert.deepEqual(calls, ['bad', 'good']);
  assert.equal(scheduler.stats().failed, 1);
  assert.equal(scheduler.stats().succeeded, 1);
});

test('截止时间：runner 返回时已过期判 DEADLINE_EXCEEDED（即使成功也算失败）；排队期间已过期的不再启动', async () => {
  let clock = 0;
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 1, maxQueue: 4, now: () => clock });
  scheduler.models.register('m');
  const late = scheduler.submit({ model: 'm', input: 'late', deadlineMs: 100 });
  assert.equal(late.deadlineAt, 100);
  await tick();
  clock = 500;
  calls[0].resolve('虽然算出来了但已超时');
  const r = await scheduler.wait(late.id);
  assert.equal(r.status, 'failed');
  assert.equal(r.error.code, 'DEADLINE_EXCEEDED');
  assert.equal(r.aborted, true);
  assert.equal(r.finishedAt, 500);

  // 排队等待期间过期
  clock = 0;
  const s2 = createInferenceScheduler({ runner, maxConcurrent: 1, maxQueue: 4, now: () => clock });
  s2.models.register('m');
  const blocker = s2.submit({ model: 'm', input: 'blocker' });
  await tick();
  const expiring = s2.submit({ model: 'm', input: 'expiring', deadlineMs: 50 });
  assert.equal(expiring.deadlineAt, 50);
  clock = 200;
  calls[1].resolve('done');
  await s2.wait(blocker.id);
  const r2 = await s2.wait(expiring.id);
  assert.equal(r2.status, 'failed');
  assert.equal(r2.error.code, 'DEADLINE_EXCEEDED');
  assert.equal(r2.startedAt, 200);
  // runner 只为 blocker 和 late 调用过（expiring 没有进入 runner）
  assert.equal(calls.length, 2);
});

test('截止时间（真实定时器）：运行中到点自动中止，signal.aborted 为 true，runner 的迟到结果被忽略', async () => {
  let aborted = false;
  const scheduler = createInferenceScheduler({
    runner: (ctx) => new Promise((_, reject) => {
      ctx.signal.addEventListener('abort', () => {
        aborted = true;
        reject(new Error('runner aborted'));
      });
    }),
    maxConcurrent: 1,
  });
  scheduler.models.register('m');
  const j = scheduler.submit({ model: 'm', input: 'slow', deadlineMs: 20 });
  const r = await scheduler.wait(j.id);
  assert.equal(r.status, 'failed');
  assert.equal(r.error.code, 'DEADLINE_EXCEEDED');
  assert.equal(r.aborted, true);
  assert.equal(aborted, true);
  assert.equal(scheduler.stats().running, 0);
});

test('取消：排队中取消不再执行；运行中取消触发 abort 并忽略迟到结果；终态返回 false；不存在的任务抛 JOB_NOT_FOUND', async () => {
  const { runner, calls } = deferredRunner();
  const scheduler = createInferenceScheduler({ runner, maxConcurrent: 1, maxQueue: 4 });
  scheduler.models.register('m');
  const a = scheduler.submit({ model: 'm', input: 'a' });
  const b = scheduler.submit({ model: 'm', input: 'b' });
  await tick();
  assert.equal(scheduler.cancel(b.id), true);
  assert.equal((await scheduler.wait(b.id)).status, 'cancelled');
  assert.equal(scheduler.cancel(b.id), false);

  // 排队中的 c 在 a 结束后才启动；启动后再取消（运行中取消）
  let aborted = false;
  const c = scheduler.submit({ model: 'm', input: 'c' });
  await tick();
  assert.equal(calls.length, 1); // 只有 a 在跑（b 已取消，c 排队）
  calls[0].resolve('a-done');
  assert.equal((await scheduler.wait(a.id)).status, 'succeeded');
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].ctx.input, 'c');
  calls[1].ctx.signal.addEventListener('abort', () => { aborted = true; });
  assert.equal(scheduler.cancel(c.id), true);
  const rc = await scheduler.wait(c.id);
  assert.equal(rc.status, 'cancelled');
  assert.equal(aborted, true);
  calls[1].resolve('迟到结果');
  await tick();
  assert.equal(scheduler.get(c.id).status, 'cancelled');
  assert.equal(scheduler.get(c.id).result, undefined);
  assert.equal(scheduler.cancel(a.id), false);
  assert.throws(() => scheduler.cancel('missing'), (e) => e.code === 'JOB_NOT_FOUND');
  assert.throws(() => scheduler.wait('missing'), (e) => e.code === 'JOB_NOT_FOUND');
  await scheduler.waitIdle();
  const st = scheduler.stats();
  assert.equal(st.succeeded, 1);
  assert.equal(st.cancelled, 2);
  assert.equal(st.running, 0);
  assert.equal(st.queued, 0);
});

test('waitIdle 空队列立即完成；重复 wait 同一任务都拿到同一终态快照；快照与内部状态隔离', async () => {
  const scheduler = createInferenceScheduler({ runner: (ctx) => ({ echoed: ctx.input }), maxConcurrent: 2 });
  scheduler.models.register('m');
  assert.equal(await scheduler.waitIdle(), true);
  const j = scheduler.submit({ model: 'm', input: 'hello', metadata: { a: 1 } });
  const [r1, r2] = await Promise.all([scheduler.wait(j.id), scheduler.wait(j.id)]);
  assert.deepEqual(r1, r2);
  assert.deepEqual(r1.result, { echoed: 'hello' });
  r1.metadata.a = 99;
  r1.status = 'hacked';
  assert.equal(scheduler.get(j.id).metadata.a, 1);
  assert.equal(scheduler.get(j.id).status, 'succeeded');
  const again = await scheduler.wait(j.id);
  assert.equal(again.status, 'succeeded');
});