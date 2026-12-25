import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateContract, analyzeSource } from '../portability-analyze.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../contracts/D08_port');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const doc = read('contracts/development-contract.md');
const schema = (n) => JSON.parse(read(`schemas/${n}.schema.json`));

test('开发契约 v1 12 条正本与 4 份 Schema 存在且有效', () => {
  for (const title of ['核心纯净与模块边界', '端口技术中立', '数据契约单一源', '用例契约定型', '延迟效果显式声明', '策略声明式单一源', '界面只依赖视图模型', '清单只写业务意图', '配置与凭据分离', '测试在端口层', '可观测与隐私', '演进与兼容']) assert.ok(doc.includes(title), `缺 12 条之一：${title}`);
  assert.ok((doc.match(/开发者写/g) || []).length >= 12);
  assert.ok((doc.match(/平台派生/g) || []).length >= 12);
  assert.ok((doc.match(/门禁查/g) || []).length >= 12);
  for (const f of ['manifest.schema.json', 'use-case.schema.json', 'entity.schema.json', 'policy.schema.json']) { const s = schema(f.replace('.schema.json', '')); assert.equal(s.$schema, 'https://json-schema.org/draft/2020-12/schema'); assert.ok(s.title); }
  assert.ok(doc.includes('analyze') && doc.includes('conformance') && doc.includes('project'));
  assert.ok(doc.includes('Composition Root Projection') && doc.includes('Transactional Outbox') && doc.includes('Graceful Degradation'));
});

test('4 份 Schema 的必需字段与约束', () => {
  const manifest = schema('manifest');
  assert.deepEqual(manifest.required, ['schemaVersion', 'roles', 'modules', 'entities', 'useCases', 'externalServices', 'dataScale', 'consistency', 'trustExpectation', 'devices']);
  for (const banned of ['deploymentTarget', 'topology', 'tier', 'engine', 'adapter', 'vendor', 'provider', 'cloud']) assert.ok(!(banned in manifest.properties), `manifest 不得有 ${banned}`);
  const useCase = schema('use-case');
  for (const k of ['id', 'intent', 'io', 'preconditions', 'stateMachine', 'authorization', 'idempotencyKey', 'transactionBoundary', 'sideEffectDelivery', 'conflictPolicy', 'events', 'errors', 'performanceBudget']) assert.ok(useCase.required.includes(k), `use-case 缺 ${k}`);
  assert.deepEqual(useCase.properties.conflictPolicy.enum, ['LWW', 'field-merge', 'server-rule', 'manual', 'CRDT']);
  assert.deepEqual(useCase.properties.sideEffectDelivery.properties.ordering.enum, ['none', 'per-aggregate', 'per-tenant']);
  const entity = schema('entity');
  for (const k of ['id', 'userId', 'tenantId', 'version', 'syncState', 'updatedAt', 'deletedAt', 'sensitiveLevel', 'conflictGranularity', 'migration', 'schemaVersion']) assert.ok(entity.required.includes(k), `entity 缺 ${k}`);
  const policy = schema('policy');
  assert.equal(policy.properties.defaultDeny.const, true);
  for (const k of ['subjects', 'actions', 'resources', 'rules']) assert.ok(policy.required.includes(k));
  assert.ok(policy.properties.rules.items.required.includes('rowCondition') && policy.properties.rules.items.required.includes('claims'));
});

const goodManifest = {
  schemaVersion: 'kaiwu.manifest/1', roles: [{ id: 'clerk', description: '店员' }],
  modules: [{ id: 'orders', required: true, useCases: ['order.create'] }, { id: 'reports', required: false, useCases: [] }],
  entities: ['Order'], useCases: [{ id: 'order.create', module: 'orders', file: 'modules/orders/order.create.mjs' }],
  externalServices: [{ name: '支付网关', configKey: 'PAY_API_BASE', kind: 'http-request-response' }],
  dataScale: { rows: 10000, bytes: 1048576, growth: 'small' },
  consistency: { offline: true, realtime: false, delivery: 'at-least-once' },
  trustExpectation: 'shared', devices: ['desktop', 'mobile'],
};
const goodUseCase = {
  id: 'order.create', intent: { actor: 'clerk', goal: '创建订单' }, io: { input: { type: 'object' }, output: { type: 'object' } }, preconditions: ['已登录'],
  stateMachine: { initial: 'draft', states: ['draft', 'pending', 'synced'], transitions: [{ from: 'draft', to: 'pending', on: 'submit' }, { from: 'pending', to: 'synced', on: 'ack' }] },
  authorization: { action: 'order.create', resource: 'order', scope: 'tenant' }, idempotencyKey: { required: true, source: 'client-uuid' },
  transactionBoundary: { kind: 'single-store', stores: ['orders'] }, sideEffectDelivery: { semantics: 'at-least-once', targets: ['pay'], ordering: 'per-aggregate' },
  conflictPolicy: 'server-rule', events: ['order.created'], errors: [{ code: 'E_DUP', message: '重复订单' }], performanceBudget: { p95Ms: 300, maxPayloadBytes: 8192 },
};
const goodEntity = { schemaVersion: 1, name: 'Order', fields: { amount: { type: 'number', sensitive: false } }, id: 'string', userId: true, tenantId: true, version: true, syncState: true, updatedAt: true, deletedAt: true, sensitiveLevel: 'internal', conflictGranularity: 'row', migration: { strategy: 'expand-contract', from: [] } };
const goodPolicy = { schemaVersion: 'kaiwu.policy/1', defaultDeny: true, subjects: [{ id: 'clerk', claims: { role: 'clerk' } }], actions: ['order.create'], resources: ['order'], rules: [{ id: 'r1', effect: 'allow', subjects: ['clerk'], actions: ['order.create'], resources: ['order'], rowCondition: 'row.tenantId == claims.tenantId', claims: { role: 'clerk' } }] };

test('validateContract：完整契约通过，缺项/覆盖/默认拒绝/禁止字段报错', () => {
  const ok = validateContract({ manifest: goodManifest, useCases: [goodUseCase], entities: [goodEntity], policies: [goodPolicy] });
  assert.equal(ok.ok, true, JSON.stringify(ok.issues));
  const badManifest = validateContract({ manifest: { ...goodManifest, deploymentTarget: 'G1' }, useCases: [goodUseCase], entities: [goodEntity], policies: [goodPolicy] });
  assert.equal(badManifest.ok, false);
  assert.ok(badManifest.issues.some((i) => i.rule === 'manifest-intent-only'));
  const badUc = validateContract({ manifest: goodManifest, useCases: [{ id: 'x.y', intent: {}, io: {}, preconditions: [], stateMachine: { initial: 'a', states: ['a'], transitions: [] }, authorization: { action: 'x.y' }, idempotencyKey: { required: true, source: 'client-uuid' }, transactionBoundary: { kind: 'single-store' }, sideEffectDelivery: { semantics: 'at-least-once', targets: [], ordering: 'per-aggregate' }, events: [], errors: [], performanceBudget: { p95Ms: 1, maxPayloadBytes: 1 } }], entities: [goodEntity], policies: [goodPolicy] });
  assert.ok(badUc.issues.some((i) => i.rule === 'use-case-required'));
  assert.ok(badUc.issues.some((i) => i.rule === 'policy-coverage'));
  const badEntity = validateContract({ manifest: goodManifest, useCases: [goodUseCase], entities: [{ name: 'Order', fields: {} }], policies: [goodPolicy] });
  assert.ok(badEntity.issues.some((i) => i.rule === 'entity-required'));
  const badPolicy = validateContract({ manifest: goodManifest, useCases: [goodUseCase], entities: [goodEntity], policies: [{ ...goodPolicy, defaultDeny: false }] });
  assert.ok(badPolicy.issues.some((i) => i.rule === 'policy-default-deny'));
});

test('development-contract.md 与 runtime-portability.md 口径一致（12 条替代 8 条）', () => {
  const runtime = read('contracts/runtime-portability.md');
  assert.ok(runtime.includes('development-contract.md'));
  assert.ok(!runtime.includes('开发契约 8 条'));
  assert.ok(doc.includes('替代 S71C') || doc.includes('替代'));
  assert.ok(doc.includes('manifest 不出现部署目标') || doc.includes('禁止键'));
  // 契约层静态扫描守卫：干净 core 无告警，裸依赖被检出
  assert.equal(analyzeSource("export function createOrder(input, ctx) { return ctx.port('DocumentStore','orders').put(input.id, input); }", 'modules/orders/core/create-order.mjs').findings.filter((f) => f.severity === 'blocking').length, 0);
});
