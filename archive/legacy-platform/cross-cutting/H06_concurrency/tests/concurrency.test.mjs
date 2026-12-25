/** H06 并发单测：上限峰值/FIFO/错误不卡/单飞/键控/令牌桶。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLimit, createSingleFlight, createKeyedMutex, createTokenBucket } from '../src/index.mjs';

const tick = () => new Promise((r) => setTimeout(r, 5));

test('并发上限峰值不超过 n 且全部完成', async () => {
  const limit = createLimit(3);
  let peak = 0;
  let cur = 0;
  const jobs = Array.from({ length: 20 }, (_, i) => limit(async () => {
    cur++; peak = Math.max(peak, cur);
    await tick();
    cur--;
    return i;
  }));
  const out = await Promise.all(jobs);
  assert.equal(peak, 3);
  assert.deepEqual(out, Array.from({ length: 20 }, (_, i) => i));
});

test('FIFO 顺序启动；抛错不卡队列', async () => {
  const limit = createLimit(1);
  const order = [];
  const p1 = limit(async () => { order.push(1); throw new Error('boom'); });
  const p2 = limit(async () => { order.push(2); return 2; });
  await assert.rejects(p1, /boom/);
  assert.equal(await p2, 2);
  assert.deepEqual(order, [1, 2]);
});

test('单飞：同键并发只执行一次；失败后可重试', async () => {
  const sf = createSingleFlight();
  let calls = 0;
  const fn = async () => { calls++; await tick(); return calls; };
  const [a, b] = await Promise.all([sf('k', fn), sf('k', fn)]);
  assert.equal(a, b);
  assert.equal(calls, 1);
  await assert.rejects(sf('k2', async () => { throw new Error('x'); }), /x/);
  assert.equal(await sf('k2', async () => 'retry'), 'retry');
});

test('键控互斥：同键串行、跨键并行', async () => {
  const mu = createKeyedMutex();
  const seq = [];
  const slow = (tag) => async () => { seq.push(`${tag}:start`); await tick(); seq.push(`${tag}:end`); };
  await Promise.all([mu('a', slow('a1')), mu('a', slow('a2')), mu('b', slow('b1'))]);
  const a1s = seq.indexOf('a1:start'), a1e = seq.indexOf('a1:end'), a2s = seq.indexOf('a2:start');
  assert.ok(a1s < a1e && a1e < a2s, seq.join(','));
  assert.ok(seq.indexOf('b1:start') < a2s, '跨键应并行');
});

test('令牌桶：容量临界与匀速回填（now 注入）', () => {
  let t = 0;
  const bucket = createTokenBucket({ capacity: 2, refillPerSec: 1, now: () => t });
  assert.ok(bucket.tryTake());
  assert.ok(bucket.tryTake());
  assert.equal(bucket.tryTake(), false);
  t = 1000;
  assert.ok(bucket.tryTake());
  assert.equal(bucket.tryTake(), false);
  t = 5000;
  assert.ok(bucket.tokens <= 2);
});