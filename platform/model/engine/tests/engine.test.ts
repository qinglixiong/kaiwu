import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPlatformModelGraph } from '../../graph.ts';
import { modelRef } from '../../shared/index.ts';
import type { StoragePortSpec, ExternalPortSpec } from '../../backend/types.ts';
import { STORAGE_PORT_SPECS, EXTERNAL_PORT_SPECS } from '../../backend/spec.ts';
import { entityRowJsonSchema } from '../../backend/schema.ts';
import { DATA_ENTITY_SPECS } from '../../backend/spec.ts';
import { COMPONENT_SPECS } from '../../frontend/spec.ts';
import {
  solveComposition, evaluateConformance, generateSchemaTypeFile, generatePortInterface,
  generateComponentBindingContractTest,
} from '../index.ts';
import type { AppIntent } from '../../composition/types.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const baseIntent: AppIntent = {
  intentId: 't', deliveryForm: 'client-web', usageScope: 'personal-local',
  concurrentWriters: 'single', seoRequired: false, offlineNeed: 'none',
  publicAccess: false, hostingPreference: 'user-device',
};

test('约束求解引擎：单人本机场景选本地存储与客户端管线并给出人话理由', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const r = solveComposition(baseIntent, graph);
  assert.equal(r.ok, true, JSON.stringify(r.diagnostics));
  assert.equal(r.selection?.kind, 'web');
  if (r.selection?.kind === 'web') {
    assert.equal(r.selection.renderPipelineId, 'client-only-spa');
    assert.equal(r.selection.networkExposureId, 'local-only-on-device');
    assert.equal(r.selection.storagePortId, 'record-store');
    assert.equal(r.selection.renderer, 'react');
    assert.equal('renderMode' in r.selection, false);
  }
  assert.ok(r.reasons.length >= 4 && r.reasons.join('').includes('本机回环'));
});

test('约束求解引擎：实现层标为预留的渲染框架报 RENDERER_IMPLEMENTATION_RESERVED，绝不静默退回另一个框架', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  // 不依赖当前登记面：直接把实现层 Vue 渲染器标回 reserved，测引擎自身的判定逻辑。
  const patched = {
    nodes: graph.nodes.map((n) => n.meta.layer === 'realization' && n.meta.ref.kind === 'Renderer' && n.meta.ref.name === 'vue'
      ? { ...n, meta: { ...n.meta, status: 'reserved' as const } }
      : n),
    edges: graph.edges,
  };
  const r = solveComposition({ ...baseIntent, preferredRenderer: 'vue' }, patched);
  assert.equal(r.ok, false);
  assert.equal(r.selection, undefined);
  assert.ok(r.diagnostics.some((d) => d.code === 'RENDERER_IMPLEMENTATION_RESERVED'));
});

test('约束求解引擎：显式选 Vue 渲染器已可用，按指定落地不报预留位', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const r = solveComposition({ ...baseIntent, preferredRenderer: 'vue' }, graph);
  assert.equal(r.ok, true);
  assert.ok(r.selection !== undefined && 'renderer' in r.selection && r.selection.renderer === 'vue');
  assert.equal(r.diagnostics.some((d) => d.code === 'RENDERER_IMPLEMENTATION_RESERVED'), false);
});

test('约束求解引擎：多人协作暴露事务存储实现差距；开公网自有服务器证明公网≠云厂商且暴露 node-host 预留位', () => {
  const graph = buildPlatformModelGraph(repoRoot);

  const team = solveComposition({
    ...baseIntent, deliveryForm: 'fullstack-web', usageScope: 'public-service',
    concurrentWriters: 'multiple', publicAccess: true, hostingPreference: 'cloud-provider',
  }, graph);
  assert.equal(team.ok, true);
  assert.equal(team.selection?.kind, 'web');
  if (team.selection?.kind === 'web') {
    assert.equal(team.selection.renderPipelineId, 'server-render-per-request');
    assert.equal(team.selection.storagePortId, 'transactional-store');
  }
  assert.ok(team.plan.some((g) => g.actionKind === 'implement-realization' && g.targetRef.kind === 'StoragePort' && g.targetRef.name === 'transactional-store' && g.priority === 'P1'));
  assert.ok(!('implementationGaps' in team), '旧 implementationGaps 字段必须删除不留兼容壳');

  const selfHost = solveComposition({
    ...baseIntent, deliveryForm: 'fullstack-web', publicAccess: true, hostingPreference: 'self-hosted-server',
  }, graph);
  assert.equal(selfHost.ok, true);
  assert.equal(selfHost.selection?.kind, 'web');
  if (selfHost.selection?.kind === 'web') {
    assert.equal(selfHost.selection.networkExposureId, 'public-on-self-hosted');
  }
  const netNode = graph.nodes.find((n) => n.meta.ref.name === 'public-on-self-hosted')!.model as { reachability: string; hostingLocation: string };
  assert.equal(netNode.reachability, 'public-internet');
  assert.equal(netNode.hostingLocation, 'self-hosted-server');
  assert.ok(selfHost.plan.some((g) => g.actionKind === 'implement-realization' && g.targetRef.kind === 'RuntimeTopology' && g.relatedRefs.some((r) => r.kind === 'DeploymentTarget')));

  // 冲突约束：开公网却指定跑在个人设备上 → 明确拒绝并解释。
  const bad = solveComposition({ ...baseIntent, publicAccess: true, hostingPreference: 'user-device' }, graph);
  assert.equal(bad.ok, false);
  assert.ok(bad.diagnostics.some((d) => d.code === 'PUBLIC_ON_USER_DEVICE_CONFLICT'));
});

test('约束求解引擎：CLI/组件库走非 Web 分支，结果对象结构上不含 renderMode/renderer/管线字段', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const cli = solveComposition({ ...baseIntent, deliveryForm: 'cli-tool' }, graph);
  assert.equal(cli.ok, true);
  assert.equal(cli.selection?.kind, 'cli');
  assert.ok(cli.selection && !('renderPipelineId' in cli.selection) && !('renderer' in cli.selection));
  if (cli.selection?.kind === 'cli') assert.equal(cli.selection.topologyId, 'build-tool-process');
});

test('Conformance/Plan 引擎：无契约业务路由报 ROUTE_WITHOUT_OPERATION_CONTRACT 且不污染薄规范；未实现接口契约进入整改计划', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const report = evaluateConformance(graph);
  assert.ok(report.summary.specificationNodes > 60);
  assert.ok(report.summary.availableRealizations > 0 && report.summary.reservedRealizations > 0);
  assert.ok(report.plan.some((p) => p.actionKind === 'implement-operation-route'));

  // 构造一条未在规范中声明的 /legacy-undeclared 业务路由，断言引擎报差距而非篡改规范。
  const fakeRouteRef = modelRef('backend', 'HttpRoute', 'POST-/legacy-undeclared');
  const fakeNode = {
    meta: {
      ref: fakeRouteRef, label: '未声明契约的历史接口', summary: 'test', businessMeaning: 'test', useWhen: 'test',
      layer: 'realization' as const, status: 'available' as const, source: { path: 'platform/app/local/server/http-api-server.ts' },
    },
    model: { routeId: 'x', method: 'POST', path: '/legacy-undeclared', routeKind: 'business-api' },
  };
  const merged = { nodes: [...graph.nodes, fakeNode], edges: graph.edges };
  const dirtyReport = evaluateConformance(merged);
  assert.ok(dirtyReport.issues.some((i) => i.code === 'ROUTE_WITHOUT_OPERATION_CONTRACT' && i.ref.name === 'POST-/legacy-undeclared'));
  assert.ok(dirtyReport.plan.some((p) => p.actionKind === 'define-operation-contract' && p.targetRef.name === 'POST-/legacy-undeclared'));
  // 薄规范模型本身未被修改（规范集合数量不变、且包含完整未实现接口规范）。
  assert.equal(merged.nodes.filter((n) => n.meta.ref.kind === 'ApiOperation').length, graph.nodes.filter((n) => n.meta.ref.kind === 'ApiOperation').length);
});

test('Codegen 引擎：生成的 Schema 类型、Port 接口与契约测试骨架通过真实 tsc --noEmit --strict 零错误编译', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-codegen-'));
  try {
    const projectEntity = DATA_ENTITY_SPECS.find((e) => e.entityId === 'project')!;
    const files: Record<string, string> = {
      'project-row.ts': generateSchemaTypeFile(entityRowJsonSchema(projectEntity), 'ProjectRow'),
      'storage-port.ts': STORAGE_PORT_SPECS.map((p: StoragePortSpec) => generatePortInterface(p)).join('\n'),
      'ai-port.ts': EXTERNAL_PORT_SPECS.filter((p: ExternalPortSpec) => p.portId === 'external.ai-model-gateway').map(generatePortInterface).join('\n'),
    };
    for (const [name, code] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), code);
    const compCodes = COMPONENT_SPECS.slice(0, 3).map((c, idx) => {
      const code = generateComponentBindingContractTest(c, 'vue');
      fs.writeFileSync(path.join(dir, `comp-tck-${idx}.ts`), code);
      return code;
    });

    const allFiles = [...Object.keys(files).map((f) => path.join(dir, f)), ...compCodes.map((_, idx) => path.join(dir, `comp-tck-${idx}.ts`))];
    const tscBin = path.join(repoRoot, 'node_modules/typescript/bin/tsc');
    const r = spawnSync(process.execPath, [
      tscBin, '--noEmit', '--ignoreConfig', '--strict', '--skipLibCheck', '--target', 'ES2022',
      '--types', 'node', '--typeRoots', path.join(repoRoot, 'node_modules/@types'), ...allFiles,
    ], { encoding: 'utf8' });
    assert.equal(r.status, 0, `tsc failed:\n${r.stdout}\n${r.stderr}\nfiles:\n${Object.values(files).join('\n---\n')}`);

    assert.ok(files['storage-port.ts']!.includes('export interface TransactionalStorePort'));
    assert.ok(files['ai-port.ts']!.includes('export interface AiModelGatewayPort') && files['ai-port.ts']!.includes('completeChat(') && files['ai-port.ts']!.includes('"json_schema"'));
    assert.ok(compCodes.every((code) => code.includes("from 'node:test'")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('批次 A 治误报与全覆盖：代码已有的槽位/语义令牌/外壳均有 available 实现挂接，所有 0 可用规范都进入统一 Plan 且结果确定性稳定', async () => {
  const { projectLearningJourney } = await import('../../learning-journey.ts');
  const { implementationsOf, modelRefKey } = await import('../../shared/index.ts');
  const graph = buildPlatformModelGraph(repoRoot);

  for (const kind of ['ShellSlot', 'DesignToken', 'Shell']) {
    const specs = graph.nodes.filter((n) => n.meta.layer === 'specification' && n.meta.ref.kind === kind);
    assert.ok(specs.length > 0);
    for (const spec of specs) {
      const avail = implementationsOf(graph, spec.meta.ref).filter((i) => i.meta.status === 'available');
      assert.ok(avail.length >= 1, `${kind}/${spec.meta.ref.name} 在代码中已存在，应有 available 实现挂接`);
    }
  }

  const journey = projectLearningJourney(graph);
  const slotItems = journey.stages.flatMap((st) => st.items).filter((it) => it.kind === 'ShellSlot');
  assert.equal(slotItems.length, 12);
  assert.ok(slotItems.every((it) => !it.implementationNote.includes('暂无实现')));
  const themeItem = journey.stages.flatMap((st) => st.items).find((it) => it.kind === 'Theme');
  assert.equal(themeItem?.themeId, 'cockpit-theme');

  const report = evaluateConformance(graph);
  const zeroAvailSpecs = graph.nodes.filter((n) =>
    n.meta.layer === 'specification' && implementationsOf(graph, n.meta.ref).every((i) => i.meta.status !== 'available'),
  );
  assert.equal(report.summary.specsWithoutAvailableRealization, zeroAvailSpecs.length);
  for (const spec of zeroAvailSpecs) {
    assert.ok(report.plan.some((p) => modelRefKey(p.targetRef) === modelRefKey(spec.meta.ref)),
      `零可用实现的规范 ${modelRefKey(spec.meta.ref)} 必须进入整改 Plan`);
  }

  const report2 = evaluateConformance(graph);
  assert.deepEqual(report2.plan, report.plan, '两次运行 Plan 必须字节级确定一致');

  // 仅把某个组件 Vue 绑定改成 reserved 的图：Component 规则必须识别 available 缺失，不能被 reserved 绑定蒙蔽。
  const mutatedNodes = graph.nodes.map((n) => {
    if (n.meta.ref.group === 'frontend' && n.meta.ref.kind === 'ComponentBinding' && (n.model as { framework?: string }).framework === 'vue') {
      return { ...n, meta: { ...n.meta, status: 'reserved' as const } };
    }
    return n;
  });
  const mutatedReport = evaluateConformance({ nodes: mutatedNodes, edges: graph.edges });
  assert.ok(mutatedReport.issues.some((i) => i.code === 'COMPONENT_FRAMEWORK_BINDING_MISSING'), '全为 reserved 的绑定不能被当作 available 满足规范');
});
