// I03 跨层测试 · 换 store 业务 0 改动演示
// 做法：同一份业务文件 todo_business.mjs（只认 DataSource 端口）原样跑在三个不同 store 上：
//   1) A06 内存 mock（开发先接）
//   2) I03 SQLite 基准适配器（真 SQL 下推）
//   3) A06 HttpDataSource → B07 wire mock → 内存源（模拟接远程后端；也可换 SQL 源）
// 判据：三个 store 业务结果逐字段一致；业务文件执行前后 sha256 不变；业务文件不出现任何具体适配器引用。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createMemoryDataSource, HttpDataSource, createMockFetch } from '../../../A_client/A06_data_access/src/index.mjs';
import { runBusinessFlow } from './todo_business.mjs';
import { createSqliteDataSource } from './sqlite_baseline_source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const businessFile = path.join(here, 'todo_business.mjs');
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

const TODO_COLUMNS = [
  { field: 'id', type: 'TEXT' },
  { field: 'title', type: 'TEXT' },
  { field: 'done', type: 'INTEGER', bool: true },
  { field: 'priority', type: 'INTEGER' },
  { field: 'createdAt', type: 'INTEGER' },
  { field: 'version', type: 'INTEGER' },
];
const TODO_FIELDS = TODO_COLUMNS.map((c) => c.field);

const stores = {
  '内存 mock': () => createMemoryDataSource({ fields: TODO_FIELDS, versioned: true }),
  'SQLite 下推': () => createSqliteDataSource({ table: 'todos', columns: TODO_COLUMNS }),
  '远程 wire（mock 后端）': () => new HttpDataSource({
    baseUrl: 'http://b07.mock',
    resource: 'todos',
    fetchImpl: createMockFetch({ todos: createMemoryDataSource({ fields: TODO_FIELDS, versioned: true }) }),
  }),
  '远程 wire（SQL 后端）': () => new HttpDataSource({
    baseUrl: 'http://b07.mock',
    resource: 'todos',
    fetchImpl: createMockFetch({ todos: createSqliteDataSource({ table: 'todos', columns: TODO_COLUMNS }) }),
  }),
};

test('换 store 业务 0 改动：同一业务函数跑 4 种 store，结果完全一致且业务文件哈希不变', async () => {
  const before = sha256(fs.readFileSync(businessFile, 'utf8'));
  const results = {};
  for (const [name, make] of Object.entries(stores)) {
    results[name] = await runBusinessFlow(make());
  }
  const names = Object.keys(results);
  // 远程 wire 走 JSON：值为 undefined 的可选字段（如 nextCursor）不落盘，按 JSON 口径归一后比较
  const normalize = (value) => JSON.parse(JSON.stringify(value));
  const baseline = normalize(results[names[0]]);
  for (const name of names.slice(1)) {
    assert.deepEqual(normalize(results[name]), baseline, `store「${name}」与「${names[0]}」业务结果不一致`);
  }
  // 关键断言：结果本身确实是完整业务流（防止两边都空转）
  assert.deepEqual(baseline.created.rows.map((r) => r.id), ['b1', 'b2']);
  assert.equal(baseline.got.title, '采购铜线');
  assert.deepEqual(baseline.filtered.rows.map((r) => r.id), ['b1']);
  assert.deepEqual(baseline.queryPages, { page1: [{ id: 'b1', title: '采购铜线' }], hasNext: false, page2: [] });
  assert.deepEqual(baseline.keys, ['b1']);
  assert.deepEqual(baseline.conflict, { name: 'ConflictError', status: 409 });
  assert.equal(baseline.afterUpdate.title, '采购铜线 2.5 平方');
  assert.equal(baseline.afterUpdate.version, 2);
  assert.equal(baseline.afterConflict.title, '采购铜线 2.5 平方', '冲突写入不得覆盖别人的修改');
  assert.deepEqual(baseline.finalList.rows.map((r) => r.id), ['b1']);

  const after = sha256(fs.readFileSync(businessFile, 'utf8'));
  assert.equal(after, before, '业务文件执行前后必须逐字节一致（0 改动）');
});

test('业务 0 改动可机判：业务文件不 import 任何具体 store/端口实现', () => {
  const text = fs.readFileSync(businessFile, 'utf8');
  assert.equal(/^\s*import\s/m.test(text), false, '业务夹具不应有任何 import（只通过参数拿 DataSource 端口）');
  for (const banned of ['createMemoryDataSource', 'HttpDataSource', 'createMockFetch', 'createSqliteDataSource', 'node:sqlite', 'fetch(', 'localStorage', 'document.']) {
    assert.equal(text.includes(banned), false, `业务文件出现具体实现痕迹：${banned}`);
  }
});

test('换 store 只换注入对象：业务调用序列（方法名/参数）对 store 透明', async () => {
  // 记录业务层对端口的调用序列：三种 store 上应完全相同（证明业务没有"看 store 类型"分支）
  function traced(inner) {
    const calls = [];
    const proxy = {};
    for (const method of ['get', 'list', 'save', 'remove', 'select', 'selectGrouped', 'selectKeys', 'aggregate']) {
      proxy[method] = (arg, options) => {
        calls.push([method, arg === undefined ? null : arg, options === undefined ? null : options]);
        return inner[method](arg, options);
      };
    }
    return { proxy, calls };
  }
  const sequences = {};
  for (const name of ['内存 mock', 'SQLite 下推']) {
    const inner = stores[name]();
    const { proxy, calls } = traced(inner);
    await runBusinessFlow(proxy);
    sequences[name] = calls;
  }
  assert.deepEqual(sequences['SQLite 下推'], sequences['内存 mock']);
});