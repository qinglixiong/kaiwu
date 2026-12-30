import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertValidModelGraph, modelRef, reachableFrom, RELATION_KINDS, validateModelGraph,
} from '../shared/index.ts';
import { buildPlatformModelGraph, summarizePlatformModelGraph } from '../graph.ts';
import { runCompositionEngine } from '../composition/engine.ts';
import type { CompositionSpec } from '../composition/types.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('D6 全平台模型图严格闭合：所有跨域引用解析到真实节点，validateModelGraph 零诊断', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  assert.deepEqual(validateModelGraph(graph, { strictReferences: true }), []);
  const summary = summarizePlatformModelGraph(graph);
  for (const g of ['frontend', 'backend', 'runtime', 'composition']) assert.ok(summary.nodesByGroup[g]! > 0, `${g} 域为空`);
  assert.ok(graph.edges.some((e) => e.from.group === 'runtime' && e.from.kind === 'AppShape' && e.to.group === 'frontend' && e.relation === 'rendersWith'));
});

test('D6 跨域可达性：从 AppShape/ssr 出发可遍历到宿主、渲染时机、页面渲染框架与客户端运行时', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const reached = reachableFrom(graph, modelRef('runtime', 'AppShape', 'ssr')).map((n) => `${n.meta.ref.kind}:${n.meta.ref.name}`);
  for (const expected of ['HostRuntime:node-http', 'RenderMode:ssr', 'Renderer:react', 'ClientRuntime:react']) {
    assert.ok(reached.includes(expected), `不可达 ${expected}（实际：${reached.join(', ')}）`);
  }
});

test('D6 组合规格落成图节点后，七种关系动词（composes/binds/implements/requires/rendersWith/deploysTo/storesIn）全部被真实使用', () => {
  const specs: CompositionSpec[] = [
    {
      name: 'demo-crm', renderMode: 'ssr', renderer: 'react', themeId: 'cockpit-theme', shellId: 'console',
      storageAdapterId: 'sqlite-store', deploymentTargetId: 'cloudflare', publicAccess: true,
    },
  ];
  const graph = buildPlatformModelGraph(repoRoot, { specs });
  const summary = summarizePlatformModelGraph(graph);
  assert.deepEqual(summary.unusedRelationKinds, [], `未使用的关系：${summary.unusedRelationKinds.join(', ')}（全 ${RELATION_KINDS.join(', ')}）`);
  assert.deepEqual(validateModelGraph(graph), []);

  const specNode = graph.nodes.find((n) => n.meta.ref.kind === 'CompositionSpec' && n.meta.ref.name === 'demo-crm');
  assert.ok(specNode);
});

test('D6 篡改跨域边指向不存在节点会被闭合守卫当场抓出', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const corrupted = {
    nodes: graph.nodes,
    edges: [...graph.edges, { from: modelRef('runtime', 'AppShape', 'ssr'), to: modelRef('frontend', 'Renderer', 'not-exist'), relation: 'rendersWith' as const }],
  };
  assert.throws(() => assertValidModelGraph(corrupted), /DANGLING_EDGE_TARGET/);
});
