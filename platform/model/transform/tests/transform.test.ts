import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffModelGraphs, findSpecForDimension, planModelTransformation } from '../index.ts';
import { loadPlatformModelGraph } from '../../context-slice/node.ts';
import { modelRef, realizationNode, specNode } from '../../shared/index.ts';
import type { ModelGraph, ModelNode } from '../../shared/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function baseGraph(): { graph: ModelGraph; nodeA: ModelNode<{ port: number }>; nodeB: ModelNode<{ port: number }> } {
  const s = specNode(
    {
      ref: modelRef('backend', 'StorageAdapterSpec', 'storage-spec'),
      label: '存储规范',
      summary: '存储接口规范',
      businessMeaning: '规定数据读写方式',
      useWhen: '存储接入时',
      source: { path: 'platform/model/backend/storage.ts' },
    },
    { version: 1 },
  );
  const a: ModelNode<{ port: number }> = realizationNode(
    {
      ref: modelRef('backend', 'StorageAdapter', 'file-store'),
      status: 'available',
      label: '文件存储',
      summary: '文件存储实现',
      businessMeaning: '本地文件持久化',
      useWhen: '默认场景',
      source: { path: 'platform/backend/adapters/file-store/index.ts' },
    },
    { port: 1 },
  );
  const b: ModelNode<{ port: number }> = realizationNode(
    {
      ref: modelRef('backend', 'StorageAdapter', 'sqlite-store'),
      status: 'available',
      label: 'SQLite 存储',
      summary: 'SQLite 实现',
      businessMeaning: '关系型本地数据库',
      useWhen: '需要 SQL 查询',
      source: { path: 'platform/backend/adapters/sqlite-store/index.ts' },
    },
    { port: 2 },
  );
  return { graph: { nodes: [s, a, b], edges: [{ from: a.meta.ref, to: s.meta.ref, relation: 'implements' }] }, nodeA: a, nodeB: b };
}

test('diffModelGraphs reports added, removed, changed meta/model fields and edge changes deterministically', () => {
  const { graph: before, nodeA } = baseGraph();
  const modified: ModelNode<{ port: number }> = { ...nodeA, model: { port: 9 }, meta: { ...nodeA.meta, summary: '改后的说明' } };
  const nextGraph: ModelGraph = {
    nodes: [before.nodes[0]!, modified],
    edges: [],
  };
  const diff = diffModelGraphs(before, nextGraph);
  assert.equal(diff.removed.length, 1);
  assert.equal(diff.removed[0]?.name, 'sqlite-store');
  assert.equal(diff.changed.length, 1);
  assert.deepEqual(diff.changed[0]?.changedFields, ['meta.summary', 'model']);
  assert.equal(diff.removedEdges.length, 1);
});

test('planModelTransformation maps TargetConfig dimension switch to controlled regeneration plan and keeps business code untouched', () => {
  const graph = loadPlatformModelGraph(REPO_ROOT);
  const res = planModelTransformation({
    graph,
    protectedPaths: ['src/domain/rules.ts'],
    targetConfigChange: {
      from: { schema: 'kaiwu.target-config/1', framework: 'react', renderMode: 'csr', storage: 'file-store' },
      to: { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'ssr', storage: 'sqlite-store' },
    },
  });
  assert.equal(res.plan.length, 3, '3 changed dimensions -> 3 PlanItems');
  assert.ok(res.plan.every((p) => p.actionKind === 'resolve-known-gap' && p.priority === 'P1'));
  assert.ok(res.plan.every((p) => p.why.includes('src/domain/rules.ts')));
  assert.ok(res.protectedUnaffected.includes('src/domain/rules.ts'));
  assert.ok(res.controlledChanges.some((c) => c.includes('framework') && c.includes('react') && c.includes('vue')));
  assert.ok(res.affectedRefs.length === 3);
  assert.equal(res.breaking, false, 'config switch regenerates controlled skeleton without breaking business code');

  const sqliteSpec = findSpecForDimension(graph, 'storage', 'sqlite-store');
  assert.ok(sqliteSpec, 'finds a real spec node for sqlite storage dimension');
});

test('planModelTransformation handles structural graph diffs without touching protected code claims', () => {
  const { graph } = baseGraph();
  const res = planModelTransformation({ graph, diff: diffModelGraphs(graph, { nodes: graph.nodes.slice(0, 1), edges: [] }) });
  assert.ok(res.plan.length > 0);
  assert.ok(res.protectedUnaffected.length > 0);
  assert.equal(res.breaking, true);
  // Determinism
  const res2 = planModelTransformation({ graph, diff: diffModelGraphs(graph, { nodes: graph.nodes.slice(0, 1), edges: [] }) });
  assert.equal(JSON.stringify(res), JSON.stringify(res2));
});
