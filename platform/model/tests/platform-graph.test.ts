import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlatformModelGraph, summarizePlatformModelGraph, projectLearningJourney } from '../index.ts';
import { assertValidModelGraph, specificationsOf, modelRef } from '../shared/index.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('全平台目标态模型图：PIM/PSM 分层严格闭合、implements 方向正确、跨域关系矩阵零错误', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  assertValidModelGraph(graph, { strictReferences: true });

  const s = summarizePlatformModelGraph(graph);
  assert.ok(s.specificationNodes >= 80, `specification 节点应 >=80，实得 ${s.specificationNodes}`);
  assert.ok(s.realizationNodes >= 60, `realization 节点应 >=60，实得 ${s.realizationNodes}`);
  assert.equal(s.unusedRelationKinds.includes('implements'), false);
  assert.equal(s.unusedRelationKinds.includes('deploysTo'), false);
  assert.equal(s.unusedRelationKinds.includes('storesIn'), false);

  for (const e of graph.edges.filter((e) => e.relation === 'implements')) {
    assert.equal(graph.nodes.find((n) => n.meta.ref.group === e.from.group && n.meta.ref.kind === e.from.kind && n.meta.ref.name === e.from.name)?.meta.layer, 'realization');
    assert.equal(graph.nodes.find((n) => n.meta.ref.group === e.to.group && n.meta.ref.kind === e.to.kind && n.meta.ref.name === e.to.name)?.meta.layer, 'specification');
  }

  // 规范层 ApiOperation 节点完整存在，不因现有宿主未实现 /api/projects 而缺失。
  const healthRoute = graph.nodes.find((n) => n.meta.ref.kind === 'HttpRoute' && n.meta.ref.name.includes('health'));
  assert.ok(healthRoute);
  const apiSpec = specificationsOf(graph, healthRoute!.meta.ref).map((n) => n.meta.ref.name);
  assert.ok(apiSpec.includes('get-health'), `health 路由应实现 get-health 规范，实得 ${apiSpec}`);
  const createProject = graph.nodes.find((n) => n.meta.ref.kind === 'ApiOperation' && n.meta.ref.name === 'create-project');
  assert.ok(createProject && createProject.meta.layer === 'specification');
});

test('教学主线投影：按小白最易上手的 6 步顺序输出规范节点，并同时展示真实实现成熟度', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const j = projectLearningJourney(graph);
  assert.deepEqual(j.stages.map((s) => s.id), [
    'appearance', 'skeleton', 'interaction-and-framework', 'data-and-backend', 'runtime-and-cloud', 'package-and-release',
  ]);
  for (const stage of j.stages) {
    assert.ok(stage.items.length > 0, `${stage.id} 不应为空`);
    assert.ok(stage.items.every((i) => i.status === 'available' && i.ref.group.length > 0 && i.implementationNote.includes('实现层')));
  }
  const pkg = j.stages.find((s) => s.id === 'package-and-release')!;
  assert.ok(pkg.items.some((i) => i.name === 'fullstack-web-app' && i.implementationNote.includes('可用')));
});
