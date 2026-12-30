import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlatformModelGraph } from '../graph.ts';
import { buildContextSlice } from '../context-slice/index.ts';
import { diffModelGraphs, findSpecForDimension } from '../transform/index.ts';
import { summarizeVerification } from '../verification/index.ts';
import { runModelVerificationSuite } from '../verification/node.ts';
import type { ModelEdge, ModelGraph, ModelNode } from '../shared/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function cloneWithRef(base: ModelNode, group: 'frontend' | 'runtime' | 'backend' | 'composition', kind: string, name: string, model: unknown): ModelNode {
  return { meta: { ...base.meta, ref: { group, kind, name } }, model };
}

test('ContextSlice：relations 过滤同样作用于最终输出 edges，且含 allowedRelations 外内部边时不混入', () => {
  const baseGraph = buildPlatformModelGraph(REPO_ROOT);
  const tpl = baseGraph.nodes.find((n) => n.meta.layer === 'specification')!;
  const a = cloneWithRef(tpl, 'frontend', 'RenderFramework', 'slice-a', { title: 'A' });
  const b = cloneWithRef(tpl, 'frontend', 'RenderFramework', 'slice-b', { title: 'B' });
  const c = cloneWithRef(tpl, 'frontend', 'RenderFramework', 'slice-c', { title: 'C' });
  const ab: ModelEdge = { from: a.meta.ref, to: b.meta.ref, relation: 'composes' };
  // B 先经 composes 被纳入切片，C 经 uses 也被纳入，若 edges 不按 allowedRelations 过滤就会漏出 implements 边
  const bcImpl: ModelEdge = { from: b.meta.ref, to: c.meta.ref, relation: 'implements' };
  const acUses: ModelEdge = { from: a.meta.ref, to: c.meta.ref, relation: 'requires' };
  const graph: ModelGraph = { nodes: [a, b, c], edges: [ab, bcImpl, acUses] };

  const slice = buildContextSlice(graph, { roots: [a.meta.ref], relations: ['composes', 'requires'], maxDepth: 3, includeConformancePlan: false });
  assert.equal(slice.nodes.length, 3);
  const rels = slice.edges.map((e) => e.relation).sort();
  assert.deepEqual(rels, ['composes', 'requires'], '输出 edges 只含 relations 允许的关系，不夹带 implements');
});

test('ContextSlice：悬空边（指向图中不存在的节点）不崩溃，缺失引用如实进入 missingRefs', () => {
  const baseGraph = buildPlatformModelGraph(REPO_ROOT);
  const tpl = baseGraph.nodes.find((n) => n.meta.layer === 'specification')!;
  const a = cloneWithRef(tpl, 'frontend', 'RenderFramework', 'dangling-root', { title: 'A' });
  const ghost = { group: 'backend', kind: 'MissingSpec', name: 'ghost-spec' } as const;
  const ghostEdge: ModelEdge = { from: a.meta.ref, to: ghost, relation: 'implements' };
  const graph: ModelGraph = { nodes: [a], edges: [ghostEdge] };
  const slice = buildContextSlice(graph, { roots: [a.meta.ref], maxDepth: 3, includeConformancePlan: false });
  assert.equal(slice.nodes.length, 1);
  assert.ok(slice.missingRefs.some((r) => r.kind === 'MissingSpec' && r.name === 'ghost-spec'));
});

test('Transform：canonical JSON 使属性插入顺序不同但内容相同的节点不产生假 changed', () => {
  const baseGraph = buildPlatformModelGraph(REPO_ROOT);
  const tpl = baseGraph.nodes.find((n) => n.meta.layer === 'specification')!;
  const beforeNode = cloneWithRef(tpl, 'frontend', 'RenderFramework', 'order-test', { alpha: 1, beta: { x: 2, y: 3 } });
  const afterNode = { meta: { ...beforeNode.meta }, model: { beta: { y: 3, x: 2 }, alpha: 1 } };
  const diff = diffModelGraphs({ nodes: [beforeNode], edges: [] }, { nodes: [afterNode], edges: [] });
  assert.equal(diff.changed.length, 0, '键顺序差异不算模型变更');

  const realChanged = { meta: { ...beforeNode.meta }, model: { alpha: 2, beta: { x: 2, y: 3 } } };
  assert.equal(diffModelGraphs({ nodes: [beforeNode], edges: [] }, { nodes: [realChanged], edges: [] }).changed.length, 1);
});

test('Transform：buildPreset 通过选中实现的 implements 边定位真实 PIM 规范节点（而非不存在的 BuildPresetSpec kind）', () => {
  const graph = buildPlatformModelGraph(REPO_ROOT);
  const ref = findSpecForDimension(graph, 'buildPreset', 'esbuild');
  assert.ok(ref, '找到 buildPreset 对应规范节点');
  const found = graph.nodes.find((n) => n.meta.ref.group === ref!.group && n.meta.ref.kind === ref!.kind && n.meta.ref.name === ref!.name);
  assert.ok(found);
  assert.equal(found!.meta.layer, 'specification');
  assert.equal(ref!.group, 'runtime', 'buildPreset implements 指向 runtime 域规范而非不存在的 BuildPresetSpec');
});

test('Verification：空验证集 ok=false 且 status=not-run（不假绿）；registry 检查能抓出不存在的 entrypoint', async () => {
  const empty = summarizeVerification([]);
  assert.equal(empty.ok, false);
  assert.equal(empty.status, 'not-run');
  assert.deepEqual(empty.counts, { passed: 0, failed: 0, skipped: 0 });

  const fakeRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-reg-verify-')));
  try {
    fs.mkdirSync(path.join(fakeRoot, 'platform/backend/adapters/ghost-store'), { recursive: true });
    fs.writeFileSync(path.join(fakeRoot, 'platform/backend/adapters/ghost-store/realizations.json'), JSON.stringify({
      schema: 'kaiwu.realizations/1',
      package: 'pkg-a',
      realizations: [{
        id: 'ghost-storage',
        slot: 'storage',
        status: 'available',
        implements: ['backend/StoragePort/record-store'],
        entrypoint: 'pkg-a/does-not-exist.ts',
        summary: '不存在的入口文件',
      }],
    }));
    const report = await runModelVerificationSuite({ scanRepoRoot: fakeRoot });
    assert.equal(report.ok, false);
    assert.ok(report.checks.some((c) => c.kind === 'registry' && c.status === 'failed' && c.summary.includes('入口文件不存在')));
  } finally {
    fs.rmSync(fakeRoot, { recursive: true, force: true });
  }
});
