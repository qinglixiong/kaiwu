import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidModelGraph,
  composeModelFragments,
  compositionCycles,
  edgesFrom,
  edgesTo,
  equalModelRef,
  indexGraph,
  modelRef,
  modelRefKey,
  parseModelRef,
  reachableFrom,
  sourcesOf,
  targetsOf,
  validateModelGraph,
  type ModelFragment,
  type ModelGraph,
  type ModelNode,
} from '../index.ts';

function node(group: 'frontend' | 'backend' | 'runtime' | 'composition', kind: string, name: string, status: 'available' | 'reserved' = 'available'): ModelNode {
  return {
    meta: {
      ref: modelRef(group, kind, name),
      status,
      label: `${name} 标签`,
      summary: `${kind} 的结构说明`,
      source: { path: `platform/model/${group}/index.ts`, selector: `${kind}:${name}` },
    },
    model: { id: name },
  };
}

function codes(graph: ModelGraph): string[] {
  return validateModelGraph(graph).map((d) => d.code);
}

test('ModelRef 编码与解析往返一致，非法标识拒绝解析', () => {
  const ref = modelRef('frontend', 'Component', 'button');
  assert.equal(modelRefKey(ref), 'frontend/Component/button');
  assert.deepEqual(parseModelRef(modelRefKey(ref)), ref);
  assert.equal(equalModelRef(ref, parseModelRef('frontend/Component/button')), true);
  assert.throws(() => parseModelRef('frontend/button'), /三段/);
  assert.throws(() => parseModelRef('unknown/Component/button'), /未知|三段/);
  assert.throws(() => parseModelRef('frontend/component/button'), /非法模型引用名称/);
  assert.throws(() => parseModelRef('frontend/Component/Button'), /非法模型引用名称/);
});

test('多领域片段组装与关系查询：targetsOf / sourcesOf / reachableFrom / 分组计数', () => {
  const frontend: ModelFragment = {
    group: 'frontend',
    nodes: [node('frontend', 'Shell', 'app-shell'), node('frontend', 'Component', 'button'), node('frontend', 'Renderer', 'react')],
    edges: [
      { from: modelRef('frontend', 'Shell', 'app-shell'), to: modelRef('frontend', 'Component', 'button'), relation: 'composes' },
      { from: modelRef('frontend', 'Shell', 'app-shell'), to: modelRef('frontend', 'Renderer', 'react'), relation: 'rendersWith' },
    ],
  };
  const backend: ModelFragment = {
    group: 'backend',
    nodes: [node('backend', 'StorageAdapter', 'file-store')],
    edges: [],
  };
  const runtime: ModelFragment = {
    group: 'runtime',
    nodes: [node('runtime', 'HostRuntime', 'node-http')],
    edges: [],
  };
  const graph = assertValidModelGraph(composeModelFragments(frontend, backend, runtime));
  assert.equal(graph.nodes.length, 5);
  assert.equal(targetsOf(graph, modelRef('frontend', 'Shell', 'app-shell'), 'composes')[0]?.meta.ref.name, 'button');
  assert.equal(sourcesOf(graph, modelRef('frontend', 'Component', 'button'), 'composes')[0]?.meta.ref.name, 'app-shell');
  assert.equal(edgesFrom(graph, modelRef('frontend', 'Shell', 'app-shell')).length, 2);
  assert.equal(edgesTo(graph, modelRef('frontend', 'Component', 'button')).length, 1);
  assert.deepEqual(reachableFrom(graph, modelRef('frontend', 'Shell', 'app-shell')).map((n) => n.meta.ref.name).sort(), ['button', 'react']);
  assert.deepEqual(indexGraph(graph).counts, { frontend: 3, backend: 1, runtime: 1, composition: 0 });
});

test('验收例子 1：composes 循环组合必须报 COMPOSITION_CYCLE 且不可静默通过', () => {
  const a = modelRef('frontend', 'Component', 'a');
  const b = modelRef('frontend', 'Component', 'b');
  const c = modelRef('frontend', 'Component', 'c');
  const graph: ModelGraph = {
    nodes: [node('frontend', 'Component', 'a'), node('frontend', 'Component', 'b'), node('frontend', 'Component', 'c')],
    edges: [
      { from: a, to: b, relation: 'composes' },
      { from: b, to: c, relation: 'composes' },
      { from: c, to: a, relation: 'composes' },
    ],
  };
  const cycle = compositionCycles(graph);
  assert.equal(cycle.length, 1);
  assert.deepEqual(cycle[0], [a, b, c]);
  assert.ok(codes(graph).includes('COMPOSITION_CYCLE'));
  assert.throws(() => assertValidModelGraph(graph), /COMPOSITION_CYCLE/);
});

test('验收例子 2：available requires reserved 报错；binds reserved 绑定槽位允许', () => {
  const nodes = [node('runtime', 'AppShape', 'ssr-node', 'available'), node('runtime', 'HostRuntime', 'worker', 'reserved')];
  const bad: ModelGraph = { nodes, edges: [{ from: modelRef('runtime', 'AppShape', 'ssr-node'), to: modelRef('runtime', 'HostRuntime', 'worker'), relation: 'requires' }] };
  assert.ok(codes(bad).includes('RESERVED_REQUIREMENT'));

  const compNodes = [node('frontend', 'Component', 'button', 'available'), node('frontend', 'Binding', 'vue', 'reserved')];
  const okBinds: ModelGraph = { nodes: compNodes, edges: [{ from: modelRef('frontend', 'Component', 'button'), to: modelRef('frontend', 'Binding', 'vue'), relation: 'binds' }] };
  assert.deepEqual(validateModelGraph(okBinds), []);
});

test('验收例子 3：悬空边、重复边、自环、关系领域串味、元数据越界路径全部被拦截', () => {
  const ghost: ModelGraph = {
    nodes: [node('runtime', 'DeploymentTarget', 'cf', 'available')],
    edges: [
      { from: modelRef('runtime', 'DeploymentTarget', 'cf'), to: modelRef('runtime', 'DeploymentTarget', 'ghost'), relation: 'deploysTo' },
      { from: modelRef('backend', 'StorageAdapter', 'ghost-store'), to: modelRef('runtime', 'DeploymentTarget', 'cf'), relation: 'storesIn' },
    ],
  };
  assert.ok(codes(ghost).includes('DANGLING_EDGE_TARGET'));
  assert.ok(codes(ghost).includes('DANGLING_EDGE_SOURCE'));

  const mismatch: ModelGraph = {
    nodes: [node('frontend', 'Component', 'button'), node('frontend', 'Shell', 'app-shell')],
    edges: [
      { from: modelRef('frontend', 'Component', 'button'), to: modelRef('frontend', 'Shell', 'app-shell'), relation: 'deploysTo' },
      { from: modelRef('frontend', 'Component', 'button'), to: modelRef('frontend', 'Shell', 'app-shell'), relation: 'deploysTo' },
      { from: modelRef('frontend', 'Component', 'button'), to: modelRef('frontend', 'Component', 'button'), relation: 'requires' },
    ],
  };
  const got = codes(mismatch);
  assert.ok(got.includes('RELATION_GROUP_MISMATCH'));
  assert.ok(got.includes('DUPLICATE_EDGE'));
  assert.ok(got.includes('SELF_RELATION'));

  const badMeta = node('frontend', 'Component', 'escape');
  (badMeta.meta.source as { path: string }).path = '../outside';
  assert.ok(codes({ nodes: [badMeta, badMeta], edges: [] }).includes('INVALID_META'));
  assert.ok(codes({ nodes: [badMeta, badMeta], edges: [] }).includes('DUPLICATE_REF'));
});
