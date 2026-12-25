// A04 单测：离线队列 / 重放 / 冲突处理（队列存储与远端均为注入内存替身）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineUseCaseQueue, UseCaseError } from '../src/index.mjs';

/** 最小内存 DataSource 替身；可通过 shouldConflict 模拟 409 比较写冲突。 */
function memorySource(rows = [], { shouldConflict = false } = {}) {
  const map = new Map(rows.map((r) => [r.id, structuredClone(r)]));
  return {
    async get(id) {
      return map.has(id) ? structuredClone(map.get(id)) : null;
    },
    async list(query = {}) {
      const where = query.where ?? {};
      const rows = [...map.values()].filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
      return { rows: rows.map((r) => structuredClone(r)) };
    },
    async save(entity, options = {}) {
      const prev = map.get(entity.id);
      if (options.expectVersion != null && (!prev || prev.version !== options.expectVersion)) {
        const e = new Error('记录已被他人修改（版本不匹配）');
        e.status = 409;
        throw e;
      }
      if (shouldConflict) {
        const e = new Error('远端比较写冲突');
        e.status = 409;
        throw e;
      }
      map.set(entity.id, structuredClone(entity));
    },
    async remove(id) {
      map.delete(id);
    },
  };
}

function makeQueue({ remote } = {}) {
  return new OfflineUseCaseQueue({
    queueStore: memorySource([]),
    remote: remote ?? memorySource([]),
    now: () => 1_700_000_000_000,
  });
}

test('submit：入队命令并按 idempotencyKey 去重；形状非法抛 UseCaseError', async () => {
  const queue = makeQueue();
  const cmd = await queue.submit({ op: 'create', recordId: 'r1', payload: { title: '报价' }, idempotencyKey: 'k1' });
  assert.equal(cmd.status, 'pending');
  assert.equal(cmd.recordId, 'r1');

  const again = await queue.submit({ op: 'create', recordId: 'r1', payload: {}, idempotencyKey: 'k1' });
  assert.equal(again.id, cmd.id);

  await assert.rejects(() => queue.submit({ op: 'update', payload: {}, idempotencyKey: 'k2' }), UseCaseError);
  await assert.rejects(() => queue.submit({ op: 'create', recordId: 'r3', payload: [] }), UseCaseError);
});

test('replay：create/update/delete 成功后应用并出队', async () => {
  const remote = memorySource([{ id: 'r2', title: '旧标题', version: 1 }]);
  const queue = makeQueue({ remote });

  await queue.submit({ op: 'create', recordId: 'r1', payload: { title: 'Alpha' }, idempotencyKey: 'c1' });
  await queue.submit({ op: 'update', recordId: 'r2', payload: { title: 'Beta', version: 1 }, baseVersion: 1, idempotencyKey: 'c2' });
  await queue.submit({ op: 'delete', recordId: 'r1', idempotencyKey: 'c3' });

  const result = await queue.replay();
  assert.equal(result.applied.length, 3);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.failed.length, 0);

  const remaining = await queue.list();
  assert.equal(remaining.length, 0);
  assert.equal((await remote.get('r2')).title, 'Beta');
  assert.equal(await remote.get('r1'), null);
});

test('replay：远端 409 登记为开放冲突；其余失败标记 error 并保留队列', async () => {
  // 普通失败：500 → failed，命令标记 error
  const failing = memorySource([]);
  failing.save = async () => { const e = new Error('网络中断'); e.status = 500; throw e; };
  const queue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: failing, now: () => 1 });
  await queue.submit({ op: 'update', recordId: 'r9', payload: { title: 'x' }, baseVersion: 1, idempotencyKey: 'x1' });
  const result = await queue.replay();
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.failed.length, 1);
  const [cmd] = await queue.list();
  assert.equal(cmd.status, 'error');

  // 比较写冲突：409 → 开放冲突，命令标记 conflict
  const conflictRemote = memorySource([{ id: 'r9', version: 1 }], { shouldConflict: true });
  const queue2 = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: conflictRemote, now: () => 1 });
  await queue2.submit({ op: 'update', recordId: 'r9', payload: { title: 'y' }, baseVersion: 1, idempotencyKey: 'y1' });
  const result2 = await queue2.replay();
  assert.equal(result2.conflicts.length, 1);
  const conflicts = await queue2.openConflicts();
  assert.equal(conflicts[0].recordId, 'r9');
  const [cmd2] = await queue2.list();
  assert.equal(cmd2.status, 'conflict');
});

test('retryFailed：error 命令重置为 pending', async () => {
  const failing = memorySource([]);
  failing.save = async () => { const e = new Error('断网'); e.status = 500; throw e; };
  const queue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: failing, now: () => 1 });
  await queue.submit({ op: 'create', recordId: 'r5', payload: { a: 1 }, idempotencyKey: 'f1' });
  await queue.replay();
  assert.equal(await queue.pendingCount(), 1);

  const retried = await queue.retryFailed();
  assert.equal(retried, 1);
  const [cmd] = await queue.list();
  assert.equal(cmd.status, 'pending');
});

test('resolveConflict：server 采纳远端出队；local 按本地 payload 比较写；非法策略抛错', async () => {
  const remote = memorySource([{ id: 'r7', title: '远端', version: 2 }]);
  const queue = makeQueue({ remote });
  await queue.submit({ op: 'update', recordId: 'r7', payload: { title: '本地', version: 2 }, baseVersion: 2, idempotencyKey: 's1' });

  const resolved = await queue.resolveConflict({ conflictId: (await queue.list())[0].id, strategy: 'server' });
  assert.equal(resolved.resolved, true);
  assert.equal((await queue.list()).length, 0);

  await assert.rejects(
    () => queue.resolveConflict({ conflictId: 'nope', strategy: 'server' }),
    UseCaseError,
  );
  await assert.rejects(
    () => queue.resolveConflict({ conflictId: 'x', strategy: 'rebase' }),
    UseCaseError,
  );
});

test('内置 local/merge：local 本地覆盖回写；merge 用调用方合并结果回写', async () => {
  const remoteLocal = memorySource([{ id: 'r8', title: '远端', tags: ['a'], version: 2 }]);
  const localQueue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: remoteLocal, now: () => 1 });
  await localQueue.submit({ op: 'update', recordId: 'r8', payload: { title: '本地' }, baseVersion: 2, idempotencyKey: 'l1' });
  const localRes = await localQueue.resolveConflict({ conflictId: (await localQueue.list())[0].id, strategy: 'local' });
  assert.equal(localRes.strategy, 'local');
  assert.deepEqual(await remoteLocal.get('r8'), { id: 'r8', title: '本地' });

  const remoteMerge = memorySource([{ id: 'r8', title: '远端', tags: ['a'], version: 2 }]);
  const mergeQueue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: remoteMerge, now: () => 1 });
  await mergeQueue.submit({ op: 'update', recordId: 'r8', payload: { title: '本地' }, baseVersion: 2, idempotencyKey: 'm1' });
  const mergeRes = await mergeQueue.resolveConflict({
    conflictId: (await mergeQueue.list())[0].id,
    strategy: 'merge',
    payload: { title: '合并', tags: ['a', 'b'] },
  });
  assert.equal(mergeRes.strategy, 'merge');
  assert.deepEqual(await remoteMerge.get('r8'), { id: 'r8', title: '合并', tags: ['a', 'b'] });
});

test('可插拔 conflictResolver：插件返回合并记录回写；返回未知策略显式报错', async () => {
  const remote = memorySource([{ id: 'r9', title: '远端', tags: ['a'], version: 2 }]);
  const resolver = {
    async resolve({ remoteRecord, localPayload }) {
      return { strategy: 'merge', record: { ...remoteRecord, ...localPayload, tags: [...remoteRecord.tags, 'b'] } };
    },
  };
  const queue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote, now: () => 1, conflictResolver: resolver });
  await queue.submit({ op: 'update', recordId: 'r9', payload: { title: '本地' }, baseVersion: 2, idempotencyKey: 'p1' });
  const resolved = await queue.resolveConflict({ conflictId: (await queue.list())[0].id });
  assert.equal(resolved.strategy, 'merge');
  assert.deepEqual(await remote.get('r9'), { id: 'r9', title: '本地', tags: ['a', 'b'], version: 2 });
  assert.equal((await queue.list()).length, 0);

  const badResolver = { async resolve() { return { strategy: 'lww' }; } };
  const queue2 = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote, conflictResolver: badResolver });
  await queue2.submit({ op: 'update', recordId: 'r9', payload: { title: 'x' }, baseVersion: 2, idempotencyKey: 'p2' });
  const badId = (await queue2.list())[0].id;
  await assert.rejects(
    () => queue2.resolveConflict({ conflictId: badId }),
    UseCaseError,
  );
});

test('clear：清空全部待重放/冲突命令，返回清除条数', async () => {
  const failing = memorySource([]);
  failing.save = async () => { const e = new Error('断网'); e.status = 500; throw e; };
  const queue = new OfflineUseCaseQueue({ queueStore: memorySource([]), remote: failing, now: () => 1 });
  await queue.submit({ op: 'create', recordId: 'r1', payload: { a: 1 }, idempotencyKey: 'c1' });
  await queue.submit({ op: 'create', recordId: 'r2', payload: { a: 2 }, idempotencyKey: 'c2' });
  await queue.replay();
  assert.equal(await queue.pendingCount(), 2);
  const cleared = await queue.clear();
  assert.equal(cleared, 2);
  assert.equal((await queue.list()).length, 0);
});
