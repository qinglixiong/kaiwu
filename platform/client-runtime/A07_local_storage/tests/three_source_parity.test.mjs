// 对照测试：同一端侧用例在 memory / http / local 三数据源结果一致
// 口径：contracts/D08_port/contracts/data-source.md——切部署形态＝换一个实现本接口的适配器，业务零改动。
// memory 与 http 来自 A06 数据访问层；local 为本层本地适配器；三侧喂同一份种子，跑同一套用例后逐行比对。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDataSource, HttpDataSource, createMockFetch } from '#a06';
import { createLocalStorageDataSource } from '../src/index.mjs';

const FIELDS = ['id', 'projectId', 'title', 'at', 'pinned'];

const seed = () => [
  { id: 'n1', projectId: 'p1', title: 'Alpha 报价', at: 100, pinned: true },
  { id: 'n2', projectId: 'p1', title: 'Beta 施工', at: 200, pinned: false },
  { id: 'n3', projectId: 'p2', title: 'Gamma 报价', at: 300, pinned: false },
];

/** 内存版 localStorage 替身。 */
function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

/** 同一端侧用例：新增一条 → 改一条 → 删一条；返回全量与过滤排序结果。 */
async function runUseCase(ds) {
  await ds.save({ id: 'n4', projectId: 'p1', title: 'Delta 报价', at: 150, pinned: true });
  await ds.save({ id: 'n2', projectId: 'p1', title: 'Beta 施工·改', at: 200, pinned: false });
  await ds.remove('n3');

  const all = await ds.list({ orderBy: { field: 'at', direction: 'asc' } });
  const filtered = await ds.list({
    where: { projectId: 'p1' },
    orderBy: { field: 'at', direction: 'desc' },
    limit: 2,
  });
  return { all: all.rows, filtered: filtered.rows };
}

function buildSources() {
  const memory = createMemoryDataSource({ rows: seed(), fields: FIELDS });
  const http = new HttpDataSource({
    baseUrl: 'http://mock',
    resource: 'notes',
    fetchImpl: createMockFetch({ notes: memory }),
  });
  const local = createLocalStorageDataSource({ storage: makeStorage(), rows: seed(), fields: FIELDS });
  return { memory, http, local };
}

function strip(row) {
  const { version, ...rest } = row;
  return rest;
}

test('三数据源跑同一用例：全量列表与过滤排序结果逐行一致', async () => {
  const { memory, http, local } = buildSources();

  const memResult = await runUseCase(memory);
  const httpResult = await runUseCase(http);
  const localResult = await runUseCase(local);

  for (const [label, result] of [['memory', memResult], ['http', httpResult], ['local', localResult]]) {
    assert.deepEqual(result.all.map(strip), memResult.all.map(strip), `${label} 全量应与 memory 一致`);
    assert.deepEqual(result.filtered.map(strip), memResult.filtered.map(strip), `${label} 过滤排序应与 memory 一致`);
  }

  assert.deepEqual(memResult.all.map((r) => r.id), ['n1', 'n4', 'n2']);
  assert.deepEqual(memResult.filtered.map((r) => r.id), ['n2', 'n4']);
});

test('三数据源单实体读写口径一致：get 命中与未命中一致', async () => {
  const { memory, http, local } = buildSources();
  for (const ds of [memory, http, local]) {
    assert.deepEqual(strip(await ds.get('n1')), strip(await memory.get('n1')));
    assert.equal(await ds.get('missing'), null);
  }
});
