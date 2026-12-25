import test from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler } from '../src/scheduler.mjs';
import { createMemoryRecordPort } from '../src/records.mjs';

function fakeClock(start = 0) {
  let now = start;
  return {
    now: () => now,
    set: (ms) => { now = ms; },
    advance: (ms) => { now += ms; },
  };
}

test('间隔作业：到期 tick 执行成功并写记录；未到期不重复触发', async () => {
  const clock = fakeClock(0);
  const calls = [];
  const scheduler = createScheduler({
    clock,
    jobs: [{ name: 'flush', schedule: { intervalMs: 1000 }, handler: () => calls.push(clock.now()) }],
  });

  await scheduler.tick();
  assert.equal(calls.length, 1, '登记后首个 tick 到期执行一次');

  clock.advance(500);
  await scheduler.tick();
  assert.equal(calls.length, 1, '未到间隔不再次执行');

  clock.advance(500);
  await scheduler.tick();
  assert.equal(calls.length, 2, '到达间隔后第二次执行');

  const runs = scheduler.listRuns('flush');
  assert.equal(runs.length, 2);
  assert.ok(runs.every((r) => r.outcome === 'success'));
});

test('cron 作业：命中分钟执行，同一分钟内不重复触发', async () => {
  const clock = fakeClock(Date.UTC(2026, 11, 23, 10, 30, 0));
  const calls = [];
  const scheduler = createScheduler({
    clock,
    jobs: [{ name: 'report', schedule: { cron: '30 10 * * *' }, handler: () => calls.push(clock.now()) }],
  });

  await scheduler.tick();
  assert.equal(calls.length, 1);

  clock.advance(30_000); // 同一分钟内
  await scheduler.tick();
  assert.equal(calls.length, 1, '同一分钟不重复触发');

  clock.advance(90_000); // 进入下一分钟且不命中
  await scheduler.tick();
  assert.equal(calls.length, 1);
});

test('失败重试：退避到期前等待，退避后再次尝试；超过最大尝试记 failure', async () => {
  const clock = fakeClock(0);
  let attempts = 0;
  const scheduler = createScheduler({
    clock,
    jobs: [{
      name: 'sync',
      schedule: { intervalMs: 1000 },
      retry: { maxAttempts: 2, backoffMs: 100 },
      handler: () => { attempts += 1; throw new Error('下游不可用'); },
    }],
  });

  await scheduler.tick();
  assert.equal(attempts, 1);
  let runs = scheduler.listRuns('sync');
  assert.equal(runs[0].outcome, 'retry');
  assert.equal(scheduler.statusOf('sync'), 'waiting');

  clock.advance(50);
  await scheduler.tick();
  assert.equal(attempts, 1, '退避未到期不重试');

  clock.advance(50);
  await scheduler.tick();
  assert.equal(attempts, 2);
  runs = scheduler.listRuns('sync');
  assert.equal(runs[1].outcome, 'failure');
  assert.equal(scheduler.statusOf('sync'), 'idle');
});

test('runNow 手动触发：绕过到期判断，ctx.manual 置真', async () => {
  const clock = fakeClock(5000);
  const ctxs = [];
  const scheduler = createScheduler({
    clock,
    jobs: [{ name: 'once', schedule: { intervalMs: 60_000 }, handler: (ctx) => ctxs.push(ctx) }],
  });

  await scheduler.runNow('once');
  assert.equal(ctxs.length, 1);
  assert.equal(ctxs[0].manual, true);
  assert.equal(ctxs[0].name, 'once');
  assert.equal(scheduler.listRuns('once')[0].outcome, 'success');
});

test('记录端口可注入：自定义端口接管运行记录', async () => {
  const clock = fakeClock(0);
  const sink = [];
  const records = { add: (e) => sink.push(e), list: (name) => sink.filter((r) => !name || r.jobName === name) };
  const scheduler = createScheduler({
    clock,
    records,
    jobs: [{ name: 'export', schedule: { intervalMs: 1000 }, handler: () => undefined }],
  });
  await scheduler.tick();
  assert.equal(sink.length, 1);
  assert.equal(scheduler.listRuns('export').length, 1);
  assert.equal(createMemoryRecordPort().list().length, 0);
});

test('登记校验：缺时钟 / 重名 / 缺 handler / 非法 schedule 均报错', async () => {
  assert.throws(() => createScheduler({}), /时钟端口/);
  const clock = fakeClock(0);
  assert.throws(() => createScheduler({ clock, jobs: [{ name: 'x', handler: () => undefined }] }), /schedule/);
  const scheduler = createScheduler({ clock });
  scheduler.register({ name: 'dup', schedule: { intervalMs: 10 }, handler: () => undefined });
  assert.throws(() => scheduler.register({ name: 'dup', schedule: { intervalMs: 10 }, handler: () => undefined }), /重复登记/);
  assert.throws(() => scheduler.register({ name: 'nohandler', schedule: { intervalMs: 10 } }), /handler/);
  assert.throws(() => scheduler.register({ name: 'bad', schedule: { intervalMs: 0 }, handler: () => undefined }), /正整数/);
  assert.throws(() => scheduler.register({ name: 'retry0', schedule: { intervalMs: 10 }, retry: { maxAttempts: 0 }, handler: () => undefined }), /maxAttempts/);
  assert.throws(() => scheduler.register({ name: 'retryNeg', schedule: { intervalMs: 10 }, retry: { maxAttempts: -1 }, handler: () => undefined }), /maxAttempts/);
  assert.throws(() => scheduler.register({ name: 'backoffNeg', schedule: { intervalMs: 10 }, retry: { backoffMs: -1 }, handler: () => undefined }), /backoffMs/);
  await assert.rejects(() => scheduler.runNow('ghost'), /未知作业/);
});
