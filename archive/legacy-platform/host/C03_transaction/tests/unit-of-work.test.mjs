/**
 * C03 事务边界单测：单 store 本地事务承诺；跨 store 不承诺分布式强一致并显式拒绝。
 * 全用假端口，不启数据库、不引框架。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createUnitOfWork, TransactionBoundaryError, TRANSACTION_BOUNDARY } from '../src/unit-of-work.mjs';

function createFakeSource(label, { withTransaction = true } = {}) {
  const rows = new Map();
  const source = {
    label,
    rows,
    async get(id) { return rows.has(id) ? { ...rows.get(id) } : null; },
    async save(entity) { rows.set(entity.id, { ...entity }); },
  };
  if (withTransaction) {
    source.transaction = async (work) => {
      const snapshot = new Map(rows);
      try {
        return await work(source);
      } catch (e) {
        rows.clear();
        for (const [k, v] of snapshot) rows.set(k, v);
        throw e;
      }
    };
  }
  return source;
}

function createRegistry(byName) {
  return {
    sourceOf(name) {
      if (!byName.has(name)) throw { code: 'STORE_NOT_FOUND', message: `未知 store：${name}` };
      return byName.get(name);
    },
  };
}

test('单 store：有 transaction 端口时，work 在本地事务内执行并随回滚撤销', async () => {
  const mem = createFakeSource('mem');
  const uow = createUnitOfWork({ registry: createRegistry(new Map([['mem', mem]])) });

  await uow.run('mem', async (tx) => { await tx.save({ id: 'a1', v: 1 }); });
  assert.deepEqual((await mem.get('a1')).v, 1);

  await assert.rejects(async () => {
    await uow.run('mem', async (tx) => {
      await tx.save({ id: 'a2', v: 2 });
      throw new Error('业务回滚');
    });
  }, /业务回滚/);
  assert.equal(await mem.get('a2'), null, '回滚后事务内写入不落库');
});

test('单 store：无 transaction 端口时按顺序执行，结果透传，不追加分布式保证', async () => {
  const plain = createFakeSource('plain', { withTransaction: false });
  const uow = createUnitOfWork({ registry: createRegistry(new Map([['plain', plain]])) });
  const out = await uow.run('plain', async (tx) => { await tx.save({ id: 'p1', v: 9 }); return 'ok'; });
  assert.equal(out, 'ok');
  assert.deepEqual((await plain.get('p1')).v, 9);
});

test('未知 store：注册表未登记即拒绝（不做隐式兜底）', async () => {
  const uow = createUnitOfWork({ registry: createRegistry(new Map()) });
  await assert.rejects(() => uow.run('ghost', () => {}), (e) => e.code === 'STORE_NOT_FOUND');
});

test('跨 store：显式拒绝伪分布式事务，work 不被执行', () => {
  const mem = createFakeSource('mem');
  const plain = createFakeSource('plain', { withTransaction: false });
  const uow = createUnitOfWork({ registry: createRegistry(new Map([['mem', mem], ['plain', plain]])) });
  let called = false;
  assert.throws(() => uow.transactAcross(['mem', 'plain'], () => { called = true; }), (e) => {
    assert.ok(e instanceof TransactionBoundaryError);
    assert.equal(e.code, 'CROSS_STORE_TRANSACTION_UNSUPPORTED');
    assert.deepEqual(e.details.stores, ['mem', 'plain']);
    return true;
  });
  assert.equal(called, false, '跨 store 事务 work 未执行');
});

test('边界声明：本地事务可承诺，分布式强一致不承诺', () => {
  assert.equal(TRANSACTION_BOUNDARY.localTransaction, true);
  assert.equal(TRANSACTION_BOUNDARY.distributedStrongConsistency, false);
  const uow = createUnitOfWork({ registry: createRegistry(new Map()) });
  assert.equal(uow.boundary.distributedStrongConsistency, false);
});
