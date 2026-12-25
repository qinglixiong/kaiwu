/**
 * H06 幂等 · 幂等键记录测试：重放同结果、异体冲突、在途 409、结果深拷贝。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIdempotencyStore, IdempotencyKeyError, IdempotencyConflictError,
} from '../src/index.mjs';

test('首次执行落结果；重放返回同一结果且不再执行生产者', async () => {
  const store = createIdempotencyStore();
  let calls = 0;
  const producer = async () => ({ orderId: 'o-1', total: 99 });
  const first = await store.resolve('idem-1', producer, { requestHash: 'h1' });
  calls++;
  const second = await store.resolve('idem-1', async () => { calls++; return { orderId: 'o-2' }; });
  assert.deepEqual(first, { orderId: 'o-1', total: 99 });
  assert.deepEqual(second, { orderId: 'o-1', total: 99 });
  assert.equal(calls, 1, '生产者只执行一次');
});

test('同键异体拒绝覆盖；同体返回既有记录', () => {
  const store = createIdempotencyStore();
  store.begin('k-1', { requestHash: 'body-a' });
  assert.throws(() => store.begin('k-1', { requestHash: 'body-b' }), IdempotencyConflictError);
  const existing = store.begin('k-1', { requestHash: 'body-a' });
  assert.equal(existing.status, 'pending');
});

test('在途记录重复提交返回冲突（409 语义），不二次执行', async () => {
  const store = createIdempotencyStore();
  store.begin('k-2', { requestHash: 'h' });
  await assert.rejects(() => store.resolve('k-2', async () => 'should-not-run'), IdempotencyConflictError);
});

test('完成结果深拷贝：外部改写不污染已落记录', async () => {
  const store = createIdempotencyStore();
  const result = { items: ['a'], meta: { v: 1 } };
  await store.resolve('k-3', async () => result);
  result.items.push('b');
  result.meta.v = 99;
  const replayed = await store.resolve('k-3', async () => { throw new Error('重放不应执行'); });
  assert.deepEqual(replayed, { items: ['a'], meta: { v: 1 } });
});

test('键校验：空键/超长键拒绝；不存在记录读取为 null', () => {
  const store = createIdempotencyStore();
  assert.throws(() => store.begin(''), IdempotencyKeyError);
  assert.throws(() => store.begin('x'.repeat(129)), IdempotencyKeyError);
  assert.equal(store.get('missing'), null);
  assert.throws(() => store.complete('missing', {}), IdempotencyKeyError);
});

test('存储端口可注入：load/upsert 经自定义存储收发', () => {
  const backing = new Map();
  const store = createIdempotencyStore({
    storage: {
      load: (key) => backing.get(key) || null,
      upsert: (record) => { backing.set(record.key, record); return record; },
    },
  });
  store.begin('k-4', { requestHash: 'h' });
  assert.ok(backing.has('k-4'));
  assert.equal(store.get('k-4').status, 'pending');
});
