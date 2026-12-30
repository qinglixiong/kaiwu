import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidModelGraph,
  composeModelFragments,
  compositionCycles,
  edgesFrom,
  edgesTo,
  equalModelRef,
  implementationsOf,
  implementationEdge,
  indexGraph,
  modelEdge,
  modelRef,
  modelRefKey,
  parseModelRef,
  realizationNode,
  reachableFrom,
  sourcesOf,
  specNode,
  specificationsOf,
  targetsOf,
  validateModelGraph,
  validateValueAgainstSchema,
  type ModelEdge,
  type ModelFragment,
  type ModelGraph,
  type ModelGroup,
  type ModelNode,
  type ModelStatus,
} from '../index.ts';

function node(group: ModelGroup, kind: string, name: string, status: ModelStatus = 'available', layer: 'specification' | 'realization' = 'specification'): ModelNode {
  const input = {
    ref: modelRef(group, kind, name),
    label: `${name} 标签`,
    summary: `${kind} 的结构说明`,
    businessMeaning: '帮助用户理解业务含义',
    useWhen: '按需选择',
    source: { path: `platform/model/${group}/spec.ts`, selector: `${kind}:${name}` },
  };
  return layer === 'specification'
    ? specNode(input, { id: name })
    : realizationNode({ ...input, status, source: { path: `platform/app/${name}/index.ts` } }, { id: name });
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
    nodes: [node('frontend', 'Shell', 'app-shell'), node('frontend', 'Component', 'button'), node('frontend', 'RenderFramework', 'react')],
    edges: [
      modelEdge(modelRef('frontend', 'Shell', 'app-shell'), 'composes', modelRef('frontend', 'Component', 'button')),
      modelEdge(modelRef('frontend', 'Shell', 'app-shell'), 'rendersWith', modelRef('frontend', 'RenderFramework', 'react')),
    ],
  };
  const backend: ModelFragment = { group: 'backend', nodes: [node('backend', 'StorageAdapter', 'file-store')], edges: [] };
  const runtime: ModelFragment = { group: 'runtime', nodes: [node('runtime', 'HostRuntime', 'node-http')], edges: [] };
  const graph = assertValidModelGraph(composeModelFragments(frontend, backend, runtime));
  assert.equal(graph.nodes.length, 5);
  assert.equal(targetsOf(graph, modelRef('frontend', 'Shell', 'app-shell'), 'composes')[0]?.meta.ref.name, 'button');
  assert.equal(sourcesOf(graph, modelRef('frontend', 'Component', 'button'), 'composes')[0]?.meta.ref.name, 'app-shell');
  assert.equal(edgesFrom(graph, modelRef('frontend', 'Shell', 'app-shell')).length, 2);
  assert.equal(edgesTo(graph, modelRef('frontend', 'Component', 'button')).length, 1);
  assert.deepEqual(reachableFrom(graph, modelRef('frontend', 'Shell', 'app-shell')).map((n) => n.meta.ref.name).sort(), ['button', 'react']);
  assert.deepEqual(indexGraph(graph).counts, { frontend: 3, backend: 1, runtime: 1, composition: 0 });
});

test('composes 循环组合必须报 COMPOSITION_CYCLE 且不可静默通过', () => {
  const a = modelRef('frontend', 'Component', 'a');
  const b = modelRef('frontend', 'Component', 'b');
  const c = modelRef('frontend', 'Component', 'c');
  const graph: ModelGraph = {
    nodes: [node('frontend', 'Component', 'a'), node('frontend', 'Component', 'b'), node('frontend', 'Component', 'c')],
    edges: [
      modelEdge(a, 'composes', b),
      modelEdge(b, 'composes', c),
      modelEdge(c, 'composes', a),
    ],
  };
  assert.equal(compositionCycles(graph).length, 1);
  assert.ok(codes(graph).includes('COMPOSITION_CYCLE'));
  assert.throws(() => assertValidModelGraph(graph), /COMPOSITION_CYCLE/);
});

test('分层不变量：实现只能 implements 规范、同层关系不跨层、规范不依赖预留位也不指向实现源码', () => {
  const specComp = modelRef('frontend', 'Component', 'button');
  const realComp = modelRef('frontend', 'ComponentBinding', 'button-react');
  const specNodes = [node('frontend', 'Component', 'button'), node('frontend', 'ComponentBinding', 'button-react', 'available', 'realization')];

  const good = assertValidModelGraph({ nodes: specNodes, edges: [implementationEdge(realComp, specComp)] });
  assert.equal(implementationsOf(good, specComp)[0]?.meta.ref.name, 'button-react');
  assert.equal(specificationsOf(good, realComp)[0]?.meta.ref.name, 'button');

  const reversed: ModelGraph = { nodes: specNodes, edges: [{ from: specComp, to: realComp, relation: 'implements' }] };
  assert.ok(codes(reversed).includes('IMPLEMENTS_LAYER_MISMATCH'));

  const crossBind: ModelGraph = { nodes: specNodes, edges: [{ from: specComp, to: realComp, relation: 'binds' }] };
  assert.ok(codes(crossBind).includes('LAYER_MISMATCH'));

  const realRequiresReserved: ModelGraph = {
    nodes: [node('backend', 'StoragePort', 'kv', 'available', 'realization'), node('backend', 'StorageAdapter', 'future', 'reserved', 'realization')],
    edges: [{ from: modelRef('backend', 'StoragePort', 'kv'), to: modelRef('backend', 'StorageAdapter', 'future'), relation: 'requires' }],
  };
  assert.ok(codes(realRequiresReserved).includes('RESERVED_REQUIREMENT'));

  const badSpecSource = specNode(
    {
      ref: modelRef('backend', 'ApiOperation', 'list-users'),
      label: '查用户', summary: '查用户', businessMeaning: '查用户', useWhen: '查用户时',
      source: { path: 'platform/backend/src/server.ts' },
    },
    { path: '/api/users' },
  );
  assert.ok(codes({ nodes: [badSpecSource], edges: [] }).includes('SPEC_IMPLEMENTATION_SOURCE'));

  const reservedSpec = { ...node('frontend', 'Component', 'ghost'), meta: { ...node('frontend', 'Component', 'ghost').meta, status: 'reserved' as const } };
  assert.ok(codes({ nodes: [reservedSpec], edges: [] }).includes('SPEC_STATUS_RESERVED'));

  const okBinds: ModelGraph = {
    nodes: [node('frontend', 'Component', 'button'), node('frontend', 'Slot', 'actions')],
    edges: [modelEdge(modelRef('frontend', 'Component', 'button'), 'binds', modelRef('frontend', 'Slot', 'actions'))],
  };
  assert.deepEqual(validateModelGraph(okBinds), []);
});

test('悬空边、重复边、自环、关系领域串味、元数据越界路径全部被拦截', () => {
  const ghost: ModelGraph = {
    nodes: [node('runtime', 'DeploymentTarget', 'cf')],
    edges: [
      { from: modelRef('runtime', 'DeploymentTarget', 'cf'), to: modelRef('runtime', 'DeploymentTarget', 'ghost'), relation: 'deploysTo' },
      { from: modelRef('backend', 'StorageAdapter', 'ghost-store'), to: modelRef('runtime', 'DeploymentTarget', 'cf'), relation: 'storesIn' },
    ],
  };
  assert.ok(codes(ghost).includes('DANGLING_EDGE_TARGET'));
  assert.ok(codes(ghost).includes('DANGLING_EDGE_SOURCE'));

  const dup: ModelEdge = modelEdge(modelRef('frontend', 'Component', 'button'), 'deploysTo', modelRef('frontend', 'Shell', 'app-shell'));
  const mismatch: ModelGraph = {
    nodes: [node('frontend', 'Component', 'button'), node('frontend', 'Shell', 'app-shell')],
    edges: [dup, dup, modelEdge(modelRef('frontend', 'Component', 'button'), 'requires', modelRef('frontend', 'Component', 'button'))],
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

test('JSON Schema 校验器：对象必填/类型/枚举/嵌套数组/ref 引用真实生效', () => {
  const schema = {
    type: 'object' as const,
    required: ['id', 'status', 'tags'],
    additionalProperties: false,
    $defs: { tag: { type: 'string' as const, minLength: 1 } },
    properties: {
      id: { type: 'string' as const },
      status: { type: 'string' as const, enum: ['open', 'closed'] },
      tags: { type: 'array' as const, items: { $ref: '#/$defs/tag' } },
    },
  };
  assert.deepEqual(validateValueAgainstSchema({ id: 'a1', status: 'open', tags: ['x'] }, schema), []);
  const errs = validateValueAgainstSchema({ id: 12, status: 'bad', tags: [''], extra: 1 }, schema);
  assert.equal(errs.length, 4);
  assert.ok(errs.some((e) => e.includes('$.id')));
  assert.ok(errs.some((e) => e.includes('枚举')));
});
