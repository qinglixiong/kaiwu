import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineResourceContract, contractDraftFromTable, renderContractSource, lintContract, formatLintReport,
  analyzeContractImpact, deriveContractBundle, defineContractVersion, assertContractUsable, diffContractVersions,
  defineModuleManifest, validateModuleGraph, composeModules, moduleManifestDigest, ModuleGraphError,
} from '../src/index.mjs';

test('S31 B07 契约 DX：表格草案→lint→影响→派生包→版本废弃窗口', () => {
  const table = `| 字段 | 名称 | 类型 | 必填 | 唯一 | 敏感 | 加密 | 查询 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| code | 单号 | 字符串 | 是 | 是 | | | like |
| phone | 手机 | 字符串 | 是 | | 是 | 是 | |
| amount | 金额 | 数字 | 是 | | | | range |
| status | 状态 | 枚举 | 是 | | | | eq |
| ownerId | 归属人 | 字符串 | | | | | eq |`;
  const draft = contractDraftFromTable(table, { name: 'orders', title: '订单', softDelete: true });
  assert.deepEqual(draft.fields.map((f) => f.name), ['code', 'phone', 'amount', 'status', 'ownerId']);
  assert.equal(draft.fields.find((f) => f.name === 'phone').encrypted, true);
  assert.equal(draft.fields.find((f) => f.name === 'amount').type, 'number');
  const withEnum = { ...draft, fields: draft.fields.map((f) => f.name === 'status' ? { ...f, enum: ['draft', 'paid'] } : f) };
  const lint = lintContract(withEnum, { contracts: [withEnum], tests: ['orders_e2e.test.mjs'] });
  assert.equal(lint.ok, true, formatLintReport(lint));
  assert.equal(lint.issues.some((i) => i.code === 'INDEX_SUGGESTION'), true);
  const badLint = lintContract({ ...withEnum, fields: withEnum.fields.map((f) => f.name === 'phone' ? { ...f, encrypted: false } : f) }, { tests: ['orders.test.mjs'] });
  assert.equal(badLint.ok, false);
  assert.ok(badLint.issues.some((i) => i.code === 'SENSITIVE_ENCRYPTION_REQUIRED'));
  assert.ok(renderContractSource(withEnum).includes("from '#b07'"));

  const contract = defineResourceContract(withEnum);
  const impact = analyzeContractImpact(contract, { resource: 'orders', field: 'amount', kind: 'remove' });
  assert.equal(impact.breaking, true);
  for (const p of ['openapi', 'ui', 'ai', 'migration', 'tests', 'sdk', 'reports', 'automations', 'subscriptions']) assert.ok(impact.affected.includes(p), p);
  const bundle = deriveContractBundle(contract);
  assert.equal(bundle.migration.table, 'orders');
  assert.ok(bundle.migration.columns.some((c) => c.name === 'phone' && c.encrypted === true));
  assert.ok(bundle.openApi.paths['/api/orders/list']);
  assert.ok(bundle.sdk.includes('createOrdersClient'));
  assert.ok(bundle.aiTools.some((t) => t.name === 'orders_add' && t.requiresApproval === true));
  assert.ok(bundle.tests.some((t) => t.includes('phone')));
  assert.equal(bundle.jsonSchema.properties.phone['x-encrypted'], true);

  const meta = defineContractVersion({ contract, version: '1.1.0', deprecated: true, replacement: 'v2-orders', sunsetAt: '2027-06-30' }, { today: '2026-12-21' });
  assert.equal(assertContractUsable(meta, { today: '2026-12-21' }), true);
  assert.throws(() => assertContractUsable(meta, { today: '2027-07-01' }), (e) => e.code === 'CONTRACT_SUNSET');
  assert.throws(() => defineContractVersion({ contract, deprecated: true, sunsetAt: '2027-01-01' }, { today: '2026-12-21' }), (e) => e.code === 'DEPRECATION_REPLACEMENT_REQUIRED');
  assert.throws(() => defineContractVersion({ contract, deprecated: true, replacement: 'x', sunsetAt: '2028-12-30' }, { today: '2026-12-21' }), (e) => e.code === 'DEPRECATION_WINDOW_TOO_LONG');
  const next = defineResourceContract({ ...withEnum, fields: [...withEnum.fields, { name: 'note', label: '备注', type: 'text' }] });
  const diff = diffContractVersions(contract, next);
  assert.equal(diff.compatible, true);
  assert.ok(diff.additive.some((d) => d.kind === 'field-added'));
});

test('S31 B07 模块清单：DAG 排序、循环/缺依赖/资源冲突负例', () => {
  const c1 = defineResourceContract({ name: 'orders', title: '订单', fields: [{ name: 'code', label: '单号', type: 'string' }] });
  const core = defineModuleManifest({ name: 'core', title: '核心', resources: [c1], permissions: ['orders:list'] });
  const app = defineModuleManifest({ name: 'app', dependsOn: ['core'], resources: ['customers'], menus: [{ id: 'm1', title: '客户' }], featureFlags: ['app.v2'] });
  const composed = composeModules([app, core]);
  assert.deepEqual(composed.order, ['core', 'app']);
  assert.deepEqual(composed.resources, ['orders', 'customers']);
  assert.ok(moduleManifestDigest(core).startsWith('m-'));
  const cyc = validateModuleGraph([
    defineModuleManifest({ name: 'a', dependsOn: ['b'] }),
    defineModuleManifest({ name: 'b', dependsOn: ['a'] }),
  ]);
  assert.equal(cyc.ok, false);
  assert.ok(cyc.errors.some((e) => e.code === 'MODULE_CYCLE'));
  assert.throws(() => composeModules([
    defineModuleManifest({ name: 'a', dependsOn: ['missing'] }),
  ]), (e) => e instanceof ModuleGraphError && e.code === 'MODULE_DEP_MISSING');
  const conflict = validateModuleGraph([
    defineModuleManifest({ name: 'a', resources: ['orders'] }),
    defineModuleManifest({ name: 'b', resources: ['orders'] }),
  ]);
  assert.ok(conflict.errors.some((e) => e.code === 'MODULE_RESOURCE_CONFLICT'));
});
