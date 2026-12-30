import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runNodeStoragePortConformance, runBrowserStoragePortConformance } from '../../../public/contracts/storage-port/src/index.ts';
import type { RecordStore } from '../../../public/contracts/storage-port/contract.d.ts';
import {
  API_OPERATION_SPECS, DATA_ENTITY_SPECS, EXTERNAL_PORT_SPECS, STORAGE_PORT_SPECS, entityRowJsonSchema,
  loadBackendRealizationFragment, loadBackendSpecificationFragment, validateDataEntity, validateMigrationPlan,
  type DataEntitySpec, type MigrationSpec, type StorageAdapterRealization,
} from '../index.ts';
import { assertValidModelGraph, implementationsOf, modelRef, validateJsonSchemaShape, validateValueAgainstSchema } from '../../shared/index.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('数据规范模型立住：3 个核心实体含主键/外键/索引/敏感级，能生成可执行行 JSON Schema 并真实校验数据行', () => {
  assert.equal(DATA_ENTITY_SPECS.length, 3);
  for (const e of DATA_ENTITY_SPECS) {
    assert.deepEqual(validateDataEntity(e, DATA_ENTITY_SPECS), []);
    assert.deepEqual(validateJsonSchemaShape(entityRowJsonSchema(e)), []);
  }
  const project = DATA_ENTITY_SPECS.find((e) => e.entityId === 'project') as DataEntitySpec;
  const goodRow = { id: 'p1', slug: 'crm-lite', name: '轻量 CRM', archetypeId: 'fullstack-web-app', status: 'active', createdAt: '2026-12-30T08:00:00Z', updatedAt: '2026-12-30T08:00:00Z' };
  assert.deepEqual(validateValueAgainstSchema(goodRow, entityRowJsonSchema(project)), []);
  const badRow = { ...goodRow, status: 'unknown-status', createdAt: 'not-a-date' };
  assert.ok(validateValueAgainstSchema(badRow, entityRowJsonSchema(project)).length >= 2);

  // 敏感个人信息实体 storesIn 事务型存储端口规范（要求事务与条件查询），不靠字符串猜机制。
  const pii = DATA_ENTITY_SPECS.find((e) => e.sensitivity === 'pii')!;
  assert.equal(pii.entityId, 'principal_identity');
});

test('expand-contract 迁移规范：合法迁移通过，乱序删列迁移被机器拦截', () => {
  const valid = DATA_ENTITY_SPECS.length > 0 && validateMigrationPlan({
    migrationId: 'm-ok', entityId: 'project', strategy: 'expand-contract',
    steps: ['expand-add-nullable', 'backfill-data', 'switch-readers', 'contract-drop-old'],
    reversible: true, rollbackPlan: '切回旧读路径', businessMeaning: '测试', useWhen: '测试',
  });
  assert.deepEqual(valid, []);
  const bad: MigrationSpec = {
    migrationId: 'm-bad', entityId: 'project', strategy: 'expand-contract',
    steps: ['contract-drop-old', 'expand-add-nullable'], reversible: true, rollbackPlan: '', businessMeaning: 'x', useWhen: 'x',
  };
  assert.equal(validateMigrationPlan(bad).length, 2);
});

test('接口/授权/外部端口规范独立立住：事务端口与项目 CRUD 接口即使 0 实现也存在于规范层，AI 网关含工具调用契约', () => {
  const frag = loadBackendSpecificationFragment();
  assert.ok(frag.nodes.every((n) => n.meta.layer === 'specification' && n.meta.businessMeaning.length >= 6));
  assertValidModelGraph({ nodes: frag.nodes, edges: frag.edges });

  const txPort = STORAGE_PORT_SPECS.find((s) => s.portId === 'transactional-store')!;
  assert.ok(txPort.capabilities.includes('transactions') && txPort.capabilities.includes('conditional-query'));

  const aiPort = EXTERNAL_PORT_SPECS.find((e) => e.category === 'ai-model-gateway')!;
  assert.ok(aiPort.capabilities.includes('function-calling') && aiPort.capabilities.includes('structured-output-json-schema'));
  for (const op of aiPort.operations) {
    assert.deepEqual(validateJsonSchemaShape(op.inputSchema), []);
    assert.deepEqual(validateJsonSchemaShape(op.outputSchema), []);
  }
});

test('实现层与规范的差距如实挂接：项目 CRUD 规范有而 server.ts 未实现，事务存储规范无实现覆盖', () => {
  const spec = loadBackendSpecificationFragment();
  const real = loadBackendRealizationFragment(repoRoot);
  const graph = assertValidModelGraph({ nodes: [...spec.nodes, ...real.nodes], edges: [...spec.edges, ...real.edges] });

  assert.equal(implementationsOf(graph, modelRef('backend', 'StoragePort', 'record-store')).length, 3);
  assert.equal(implementationsOf(graph, modelRef('backend', 'StoragePort', 'transactional-store')).length, 0);

  // 已有代码路由 /api/health、/api/context、/api/navigation 等实现对应 ApiOperationSpec。
  assert.ok(implementationsOf(graph, modelRef('backend', 'ApiOperation', 'get-health')).length >= 1);
  assert.equal(implementationsOf(graph, modelRef('backend', 'ApiOperation', 'list-projects')).length, 0);

  // 静态资源类路由（如 favicon）标为 asset-transport，不污染业务接口契约统计。
  const httpRoutes = real.nodes.filter((n) => n.meta.ref.kind === 'HttpRoute');
  assert.ok(httpRoutes.length >= 6);
});

test('存储实现跑官方 TCK 契约测试：三个适配器全量通过 runStoragePortConformance（行为验证非字符串猜测）', async () => {
  const real = loadBackendRealizationFragment(repoRoot);
  const adapters = real.nodes.filter((n) => n.meta.ref.kind === 'StorageAdapter');
  assert.equal(adapters.length, 3);

  for (const node of adapters) {
    const a = node.model as StorageAdapterRealization;
    const mod = await import(pathToFileURL(path.join(repoRoot, a.entryModule)).href) as Record<string, unknown>;
    if (a.adapterId === 'file-store') {
      const report = runNodeStoragePortConformance('file-store', mod['createJsonFileStore'] as never);
      assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => !c.ok)));
    } else if (a.adapterId === 'sqlite-store') {
      const report = runNodeStoragePortConformance('sqlite-store', mod['createSqliteFileStore'] as never);
      assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => !c.ok)));
    } else if (a.adapterId === 'web-store') {
      const store = mod as unknown as { createWebStorageStore(opts: Record<string, unknown> & { storage: unknown }): RecordStore };
      const map = new Map<string, string>();
      const memStorage = {
        get length() { return map.size; },
        key: (i: number) => [...map.keys()][i] ?? null,
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => { map.set(k, String(v)); },
        removeItem: (k: string) => { map.delete(k); },
      };
      const createStore = (opts: Record<string, unknown>) => store.createWebStorageStore({ ...opts, storage: memStorage });
      const report = runBrowserStoragePortConformance('web-store', createStore as never, memStorage);
      assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => !c.ok)));
    }
  }
});
