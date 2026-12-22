import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfflineState, reduceOffline, pendingCountOf, openConflictCountOf } from '#a03';

test('S31 A03 离线状态：队列去重、同步成功/失败/冲突与解决', () => {
  let s = createOfflineState();
  assert.equal(s.online, true);
  s = reduceOffline(s, { type: 'network-offline' });
  assert.equal(s.online, false);
  assert.throws(() => reduceOffline(s, { type: 'enqueue', op: 'create', resource: 'orders', payload: {} }), /idempotencyKey/);
  s = reduceOffline(s, { type: 'enqueue', idempotencyKey: 'k1', op: 'create', resource: 'orders', payload: { code: 'A' } });
  s = reduceOffline(s, { type: 'enqueue', idempotencyKey: 'k1', op: 'create', resource: 'orders', payload: { code: 'A' } });
  s = reduceOffline(s, { type: 'enqueue', idempotencyKey: 'k2', op: 'update', resource: 'orders', id: 'o1', payload: { code: 'B' }, baseVersion: 1 });
  s = reduceOffline(s, { type: 'enqueue', idempotencyKey: 'k3', op: 'update', resource: 'orders', id: 'o2', payload: { code: 'C' }, baseVersion: 1 });
  assert.equal(s.queue.length, 3);
  assert.equal(pendingCountOf(s), 3);
  s = reduceOffline(s, { type: 'sync-start' });
  assert.equal(s.syncing, true);
  s = reduceOffline(s, { type: 'sync-result', cursor: 200, results: [
    { idempotencyKey: 'k1', status: 'ok' }, { idempotencyKey: 'k2', status: 'ok' }, { idempotencyKey: 'k3', status: 'error', code: 'X', message: '校验失败' },
  ], conflicts: [{ conflictId: 'c1', idempotencyKey: 'k2', code: 'OFFLINE_CONFLICT' }] });
  assert.equal(s.syncing, false);
  assert.equal(s.cursor, 200);
  assert.equal(s.queue.length, 1);
  assert.equal(s.queue[0].status, 'error');
  assert.equal(openConflictCountOf(s), 1);
  s = reduceOffline(s, { type: 'retry-failed' });
  assert.equal(s.queue[0].status, 'pending');
  s = reduceOffline(s, { type: 'resolve-conflict', conflictId: 'c1', strategy: 'server' });
  assert.equal(openConflictCountOf(s), 0);
  s = reduceOffline(s, { type: 'network-online' });
  assert.equal(s.online, true);
});
