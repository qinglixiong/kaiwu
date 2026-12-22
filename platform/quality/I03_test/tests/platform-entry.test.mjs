// 系统门面试点契约测试（ADR-0046）：#platform/<system> 只投影已登记门面，且与层正门同一份实现。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b07 from '#b07';
import * as contracts from '#platform/contracts';
import * as e02 from '#e02';
import * as data from '#platform/data';

test('contracts 系统门面：解析到 B07 层正门同一实现', async () => {
  assert.equal(typeof contracts.defineResourceContract, 'function');
  assert.equal(contracts.defineResourceContract, b07.defineResourceContract);
  assert.equal(contracts.ACTION_ERROR_SCHEMA, b07.ACTION_ERROR_SCHEMA);
});

test('data 系统门面：按层命名空间导出，与层正门同一实现', async () => {
  for (const ns of ['repository', 'orm', 'cache', 'persistence', 'readModel', 'eventStore', 'searchIndex', 'migration', 'replication']) {
    assert.equal(typeof data[ns], 'object', `data.${ns} 应是命名空间对象`);
  }
  assert.deepEqual(Object.keys(data.orm).sort(), Object.keys(e02).sort());
});

test('未登记为门面的系统被 Node 原生拒绝（无影子入口）', () => {
  assert.throws(() => import.meta.resolve('#platform/host'), /ERR_PACKAGE_IMPORT_NOT_DEFINED|Cannot find/);
});
