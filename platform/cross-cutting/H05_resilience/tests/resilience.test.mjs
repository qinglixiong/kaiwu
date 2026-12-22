/** H05 韧性单测：退避确定性/熔断状态机/超时/fallback（注入 clock/sleep/rng，无真实等待）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { retry, withTimeout, createBreaker, withFallback, TimeoutError, BreakerOpenError } from '../src/index.mjs';

test('重试退避序列确定（jitter=0）且成功即停', async () => {
  const delays = [];
  let calls = 0;
  const v = await retry(async () => {
    calls++;
    if (calls < 3) throw new Error('transient');
    return 'ok';
  }, { attempts: 5, baseMs: 50, factor: 2, sleep: async (ms) => { delays.push(ms); } });
  assert.equal(v, 'ok');
  assert.deepEqual(delays, [50, 100]);
});

test('重试耗尽抛最后一个错误；retryOn 否决即停', async () => {
  await assert.rejects(retry(async () => { throw new Error('always'); }, { attempts: 3, sleep: async () => {} }), /always/);
  let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new Error('fatal'); }, { attempts: 5, retryOn: () => false, sleep: async () => {} }), /fatal/);
  assert.equal(calls, 1);
});

test('抖动退避落在 [base*(1-j), base*(1+j)]（rng 注入）', async () => {
  const delays = [];
  await assert.rejects(retry(async () => { throw new Error('x'); }, { attempts: 2, baseMs: 100, jitter: 0.5, rng: () => 1, sleep: async (ms) => { delays.push(ms); } }), /x/);
  assert.deepEqual(delays, [150]);
});

test('熔断：阈值开→reset 后半开→成功闭', async () => {
  let t = 0;
  const b = createBreaker({ failureThreshold: 2, resetMs: 100, now: () => t });
  const fail = async () => { throw new Error('down'); };
  await assert.rejects(b.exec(fail));
  await assert.rejects(b.exec(fail));
  assert.equal(b.state, 'open');
  await assert.rejects(b.exec(async () => 'x'), BreakerOpenError);
  t = 100;
  assert.equal(await b.exec(async () => 'probe'), 'probe');
  assert.equal(b.state, 'closed');
});

test('熔断：半开失败回 open；半开饱和拒绝', async () => {
  let t = 0;
  const b = createBreaker({ failureThreshold: 1, resetMs: 10, halfOpenMax: 1, now: () => t });
  await assert.rejects(b.exec(async () => { throw new Error('d'); }));
  t = 10;
  let release;
  const gate = new Promise((_res, rej) => { release = rej; });
  const p1 = b.exec(() => gate);
  await assert.rejects(b.exec(async () => 'x'), BreakerOpenError);
  release(new Error('probe fail'));
  await assert.rejects(p1, /probe fail/);
  assert.equal(b.state, 'open');
});

test('超时抛 TimeoutError 且 abort 信号送达', async () => {
  let aborted = false;
  await assert.rejects(withTimeout((sig) => new Promise((res, rej) => {
    sig.addEventListener('abort', () => { aborted = true; rej(new Error('cancelled')); });
  }), 20), TimeoutError);
  assert.ok(aborted);
});

test('fallback 仅在主路径失败时启用', async () => {
  assert.equal(await withFallback(async () => 'main', async () => 'fb'), 'main');
  assert.equal(await withFallback(async () => { throw new Error('x'); }, async () => 'fb'), 'fb');
});