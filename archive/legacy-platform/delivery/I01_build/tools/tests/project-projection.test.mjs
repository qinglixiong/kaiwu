import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, TIER_PROFILES, reportMarkdown, digestDirectory, selectAdapter, evaluateCompatibility } from '../project.mjs';
import { createReferenceAdapter, runConformance } from '../adapter-conformance.mjs';

const fixtureDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');
const readFixture = (n) => JSON.parse(fs.readFileSync(path.join(fixtureDir, n), 'utf8'));

const manifest = {
  schemaVersion: 'kaiwu.manifest/1',
  roles: [{ id: 'clerk', description: '店员' }],
  modules: [{ id: 'orders', required: true, useCases: ['order.create', 'order.refund'] }, { id: 'reports', required: false, useCases: ['report.daily'] }],
  entities: ['Order'],
  useCases: [{ id: 'order.create', module: 'orders', file: 'modules/orders/order.create.mjs' }, { id: 'order.refund', module: 'orders', file: 'modules/orders/order.refund.mjs' }, { id: 'report.daily', module: 'reports', file: 'modules/reports/report.daily.mjs' }],
  externalServices: [{ name: '支付网关', configKey: 'PAY_API_BASE', kind: 'http-request-response' }, { name: '打印插件', configKey: 'PRINT_WS', kind: 'server-side' }],
  dataScale: { rows: 10000, bytes: 1048576, growth: 'small' },
  consistency: { offline: true, realtime: true, delivery: 'at-least-once' },
  trustExpectation: 'shared', devices: ['desktop', 'shop-terminal'],
};
const useCases = [
  { id: 'order.create', module: 'orders', uses: ['DocumentStore:orders', 'PaymentGateway:pay', 'Notifier:notify'], conflictPolicy: 'server-rule' },
  { id: 'order.refund', module: 'orders', uses: ['DocumentStore:orders', 'PaymentGateway:pay', 'AuditLog:audit'], conflictPolicy: 'manual' },
  { id: 'report.daily', module: 'reports', uses: ['DocumentStore:orders', 'JobQueue:jobs', 'RealtimeChannel:board'], conflictPolicy: 'LWW' },
];

test('同源多档投影：G0/G1/G3/G4 核心零改动、用例全保留、无平台缺口、功能表含保真度与用户可见变化', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const before = digestDirectory(dir);
  for (const tier of ['G0', 'G1', 'G3', 'G4']) {
    const r = project({ manifest, useCases, target: TIER_PROFILES[tier] });
    assert.equal(r.coreModified, false);
    assert.equal(r.report.totals.modules, 2, `${tier} 不得裁可选模块`);
    assert.equal(r.report.totals.useCases, 3, `${tier} 不得裁用例`);
    assert.deepEqual(r.report.trimmed, []);
    assert.equal(r.report.totals.platformGaps, 0, `${tier} 已知端口不应有缺口`);
    for (const row of r.report.functionTable) { assert.ok(row.ports.length > 0); assert.ok(row.fidelity); assert.ok('userVisibleChange' in row); assert.equal(row.gap, false); }
    assert.ok(r.compositionRoot.includes('createCompositionRoot'));
    assert.ok(r.compositionRoot.includes('GENERATED'));
    assert.ok(!r.compositionRoot.includes('core is being rewritten'));
    // 同输入确定性
    assert.equal(project({ manifest, useCases, target: TIER_PROFILES[tier] }).compositionRoot, r.compositionRoot);
  }
  assert.equal(digestDirectory(dir), before, '投影不得改写任何业务/工具源码');
});

test('各档适配器选择不同但功能保留：G0 本地等价/延后，G1 用①类 HTTP，G3 出站未实测保守降级并告知，G4 精确', () => {
  const g0 = project({ manifest, useCases, target: TIER_PROFILES.G0 }).report;
  const g1 = project({ manifest, useCases, target: TIER_PROFILES.G1 }).report;
  const g3 = project({ manifest, useCases, target: TIER_PROFILES.G3 }).report;
  const g4 = project({ manifest, useCases, target: TIER_PROFILES.G4 }).report;
  const find = (r, uc, port) => r.functionTable.find((x) => x.useCase === uc).ports.find((p) => p.port === port);
  assert.equal(find(g0, 'order.create', 'DocumentStore').adapter, 'local-collection');
  assert.equal(find(g0, 'order.create', 'PaymentGateway').adapter, 'ledger-pending-sync');
  assert.equal(find(g0, 'order.create', 'PaymentGateway').fidelity, 'deferred');
  assert.match(find(g0, 'order.create', 'PaymentGateway').userVisibleChange, /待同步/);
  assert.equal(find(g1, 'order.create', 'DocumentStore').adapter, 'http-document-store');
  assert.equal(find(g1, 'order.create', 'PaymentGateway').adapter, 'http-payment-gateway');
  assert.ok(g1.riskAdvisory.some((x) => x.includes('凭据') && x.includes('升级选项')), 'secrets=false 需风险告知与升级选项');
  // G3 热铁盒 network.outbound=null：不猜，保守降级且明确告知
  assert.equal(find(g3, 'order.create', 'DocumentStore').adapter, 'local-collection');
  assert.ok(g3.riskAdvisory.some((x) => x.includes('network.outbound 未实测')));
  assert.ok(g3.riskAdvisory.some((x) => x.includes('热铁盒')));
  // G4 常驻：精确适配器
  assert.equal(find(g4, 'order.create', 'DocumentStore').adapter, 'http-document-store');
  assert.equal(find(g4, 'order.create', 'PaymentGateway').fidelity, 'exact');
});

test('平台缺口只记缺配方不裁功能；显式 retainModules 才裁剪；报告可读', () => {
  const ucGap = [...useCases, { id: 'x.special', module: 'orders', uses: ['QuantumStore:q'] }];
  const r = project({ manifest, useCases: ucGap, target: TIER_PROFILES.G0 });
  assert.equal(r.report.totals.useCases, 4);
  assert.equal(r.report.totals.platformGaps, 1);
  assert.match(r.report.platformGaps[0].message, /平台缺口：缺降级配方/);
  const trimmed = project({ manifest, useCases, target: TIER_PROFILES.G0, retainModules: ['orders'] });
  assert.deepEqual(trimmed.report.trimmed, ['reports']);
  assert.equal(trimmed.report.totals.useCases, 2);
  const md = reportMarkdown(r);
  assert.match(md, /功能 × 档位实现表/);
  assert.match(md, /运行环境风险告知/);
  assert.match(md, /平台缺口/);
  assert.equal(selectAdapter('Notifier', TIER_PROFILES.G0.capabilityProfile).adapter, 'outbox-notify');
});

test('热铁盒最小闭环（fixtures）：四件输出齐全、unknown 不判 compatible、降级不裁功能、风险告知不阻断、0 人工改码', async () => {
  const manifest = readFixture('manifest.json');
  const cases = readFixture('use-cases.json');
  const target = readFixture('hotbox-profile.json');
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const before = digestDirectory(dir);
  const r = project({ manifest, useCases: cases, target });
  assert.equal(digestDirectory(dir), before, '0 人工改码：投影不得改写业务或工具源码');
  assert.equal(r.coreModified, false);
  assert.equal(r.report.coreModified, false);
  assert.equal(r.report.blocking, false);

  // ① 端口实例 → 适配器绑定表
  assert.ok(r.portBindings.length >= cases.length + manifest.externalServices.length);
  const httpExt = r.portBindings.filter((b) => b.kind === 'http-request-response');
  assert.equal(httpExt.length, 2);
  for (const b of httpExt) {
    assert.equal(b.tierIndependent, true, 'HTTP 请求-响应类标 tier-independent');
    assert.deepEqual(b.requires, { outboundHttp: true }, '仅要求 outboundHttp');
    assert.equal(b.compatibility, 'unknown', 'unknown 不得判 compatible');
    assert.equal(b.degraded, true);
    assert.match(b.adapter, /outbox-http-pending/);
  }
  assert.equal(r.report.totals.unknownCompatibilities, httpExt.length);
  assert.equal(evaluateCompatibility({ outboundHttp: true }, target.capabilityProfile).compatibility, 'unknown');
  const local = r.portBindings.find((b) => b.instance === 'orders');
  assert.equal(local.adapter, 'local-collection');
  assert.equal(local.compatibility, 'compatible', '本地配方不依赖未实测能力');
  assert.equal(r.portBindings.find((b) => b.instance === 'daily').adapter, 'on-open-catchup');

  // ② composition root 绑定描述（只生成绑定）
  assert.match(r.compositionRoot, /createCompositionRoot/);
  assert.equal(r.compositionRootBindings.coreModified, false);
  assert.equal(r.compositionRootBindings.bindings.length, r.portBindings.length);
  assert.equal(r.compositionRootBindings.deferralExecutor.enabled, true);
  assert.equal(r.compositionRootBindings.statusComponent.label, '待同步/离线');

  // ③ 功能 × 档位实现表（封闭保真度词表 + 用户可见变化 + 功能不消失）
  assert.equal(r.report.totals.useCases, 3);
  assert.deepEqual(r.report.trimmed, []);
  const vocabulary = new Set(['exact', 'local-equivalent', 'deferred', 'approximated']);
  for (const row of r.report.functionTable) {
    assert.ok(vocabulary.has(row.fidelity), `保真度须在封闭词表内：${row.fidelity}`);
    assert.equal(row.retained, true);
    assert.ok(row.userVisibleChange.length > 0);
    assert.ok(row.ports.some((p) => p.compatibility === 'unknown'));
  }
  assert.equal(r.report.functionTable.find((x) => x.useCase === 'order.create').fidelity, 'deferred');
  assert.ok(r.report.totals.degraded >= 2);

  // ④ 风险告知（具体位置/能力/后果/可选做法，不阻断）+ 平台缺口清单
  assert.ok(r.report.riskAdvisories.length >= 2);
  for (const a of r.report.riskAdvisories) {
    assert.ok(a.location && a.capability && a.consequence && a.options.length);
    assert.equal(a.blocking, false);
  }
  assert.ok(r.report.riskAdvisories.some((a) => a.location.includes('DATA_API_BASE')));
  assert.ok(r.report.riskAdvisories.some((a) => a.location.includes('network.outbound')));
  assert.deepEqual(r.report.platformGaps, []);
  const md = reportMarkdown(r);
  for (const section of ['端口实例 → 适配器绑定表', '功能 × 档位实现表', '运行环境风险告知（不阻断）', '平台缺口']) assert.ok(md.includes(section));

  // 与 adapter-conformance.mjs 打通：G3 参考适配器在同一画像上全过
  for (const port of ['DocumentStore', 'PaymentGateway', 'Scheduler', 'Notifier', 'RpcEndpoint']) {
    const adapter = createReferenceAdapter(port, 'G3', target.capabilityProfile);
    const cr = await runConformance(port, adapter);
    assert.ok(cr.results.every((x) => x.ok), `G3 ${port} 一致性通过`);
  }
});

test('探针回填 outboundHttp=true 后 HTTP 请求-响应类判 compatible，仍不裁功能/不改 core', () => {
  const manifest = readFixture('manifest.json');
  const cases = readFixture('use-cases.json');
  const target = readFixture('hotbox-profile.json');
  const probed = { ...target, id: 'G3-hotbox-probed', capabilityProfile: { ...target.capabilityProfile, 'network.outbound': true } };
  const r = project({ manifest, useCases: cases, target: probed });
  const httpExt = r.portBindings.filter((b) => b.kind === 'http-request-response');
  assert.equal(httpExt.length, 2);
  for (const b of httpExt) {
    assert.equal(b.tierIndependent, true);
    assert.deepEqual(b.requires, { outboundHttp: true });
    assert.equal(b.compatibility, 'compatible');
    assert.equal(b.adapter, 'http-request-response-client');
    assert.equal(b.fidelity, 'exact');
    assert.equal(b.path, 'static + function + external-http-data');
  }
  assert.equal(r.report.totals.useCases, 3);
  assert.equal(r.coreModified, false);
  assert.equal(r.report.blocking, false);
  assert.equal(r.portBindings.find((b) => b.instance === 'daily').adapter, 'on-open-catchup', '后台未实测仍保守降级');
});

test('平台缺口记平台待办、不归咎项目、不裁用例', () => {
  const manifest = readFixture('manifest.json');
  const cases = [...readFixture('use-cases.json'), { id: 'device.print', module: 'orders', uses: ['HardwarePrinter:receipt'], conflictPolicy: 'LWW' }];
  const r = project({ manifest, useCases: cases, target: readFixture('hotbox-profile.json') });
  assert.equal(r.report.totals.useCases, 4, '平台缺口不裁功能');
  assert.equal(r.report.platformGaps.length, 1);
  assert.equal(r.report.platformGaps[0].owner, 'platform');
  assert.equal(r.report.platformGaps[0].projectAction, 'none');
  assert.match(r.report.platformGaps[0].message, /平台缺口：缺降级配方（端口 receipt 在档位 G3-hotbox）/);
  assert.equal(r.report.functionTable.find((x) => x.useCase === 'device.print').retained, true);
  assert.equal(r.coreModified, false);
});
