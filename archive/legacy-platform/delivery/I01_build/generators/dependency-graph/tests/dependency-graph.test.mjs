import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA,
  buildDependencyGraph,
  renderDependencyGraph,
  buildIndex,
  collectSpecifiers,
  aggregateSystemEdges,
} from '../build.mjs';
import { evaluateSystemEdges, evaluateProjectEdges, diffArtifactText } from '../../../../../governance/J03_rules/门禁/检查依赖图.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const genDir = path.resolve(here, '..');
const platformRoot = path.resolve(here, '..', '..', '..', '..', '..');
const repoRoot = path.resolve(platformRoot, '..');
const graphFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/dependency-graph.json');

const graph = buildDependencyGraph({ repoRoot });

function assertSorted(arr, keyFn) {
  const keys = arr.map(keyFn);
  const sorted = [...keys].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(keys, sorted, '边数组必须确定性排序');
}

test('图结构：schema/note/generatedBy 与 15 系统、83 层、7 项目节点齐全', () => {
  assert.equal(graph.schema, SCHEMA);
  assert.equal(graph.schema, 'kaiwu.dependency-graph/1');
  assert.ok(graph.note.includes('勿手改'));
  assert.equal(graph.generatedBy.generator, 'dependency-graph');
  assert.equal(graph.nodes.systems.length, 15);
  for (const s of graph.nodes.systems) {
    assert.ok(s.id, '系统缺 id');
    assert.ok(/^\d+\.\d+\.\d+$/.test(s.version), `${s.id} 缺 SemVer version`);
    assert.ok(['production', 'experimental', 'deprecated'].includes(s.lifecycle));
    assert.ok(['runtime', 'tooling'].includes(s.consumption));
    assert.equal(typeof s.facade, 'boolean');
  }
  assert.equal(Object.keys(graph.nodes.layers).length, 83);
  for (const [code, sys] of Object.entries(graph.nodes.layers)) {
    assert.match(code, /^[A-J]\d{2}$/);
    assert.ok(graph.nodes.systems.some((s) => s.id === sys), `层 ${code} 归属未知系统 ${sys}`);
  }
  assert.equal(graph.nodes.projects.length, 7);
  for (const p of graph.nodes.projects) {
    assert.ok(p.id);
    assert.ok(['host', 'standalone'].includes(p.runtime));
    assert.ok(Array.isArray(p.systems));
    assert.ok('recipe' in p, '项目节点必须带 recipe 字段（未声明为 null）');
  }
});

test('边数组：字段完整、计数为正、字典序确定、summary 与明细一致', () => {
  for (const e of graph.layerEdges) {
    assert.match(e.from, /^[A-J]\d{2}$/);
    assert.match(e.to, /^[A-J]\d{2}$/);
    assert.ok(Number.isInteger(e.count) && e.count > 0);
  }
  for (const e of graph.systemEdges) {
    assert.ok(graph.nodes.systems.some((s) => s.id === e.from));
    assert.ok(graph.nodes.systems.some((s) => s.id === e.to));
    assert.notEqual(e.from, e.to, 'systemEdges 必须排除同系统边');
    assert.ok(e.count > 0);
  }
  for (const e of graph.projectEdges) {
    assert.ok(e.project);
    assert.ok(e.alias.startsWith('#'));
    assert.ok(e.count > 0);
    if (e.system) assert.ok(graph.nodes.systems.some((s) => s.id === e.system));
  }
  assertSorted(graph.layerEdges, (e) => `${e.from}>${e.to}`);
  assertSorted(graph.systemEdges, (e) => `${e.from}>${e.to}`);
  assertSorted(graph.projectEdges, (e) => `${e.project}\u0000${e.alias}`);
  const sum = (arr) => arr.reduce((n, e) => n + e.count, 0);
  assert.equal(graph.summary.layerEdges, graph.layerEdges.length);
  assert.equal(graph.summary.systemEdges, graph.systemEdges.length);
  assert.equal(graph.summary.projectEdges, graph.projectEdges.length);
  assert.equal(graph.summary.layerEdgeOccurrences, sum(graph.layerEdges));
  assert.equal(graph.summary.systemEdgeOccurrences, sum(graph.systemEdges));
  assert.equal(graph.summary.projectEdgeOccurrences, sum(graph.projectEdges));
});

test('确定性：同输入两次构建与渲染逐字节一致（无时间戳/随机序）', () => {
  const again = buildDependencyGraph({ repoRoot });
  assert.deepEqual(again, graph);
  assert.equal(renderDependencyGraph(again), renderDependencyGraph(graph));
});

test('specifier 提取：只认 import/export/import()，注释与 CSS 色值不混入', () => {
  const src = [
    "import x from '#d06';",
    "import('#a01');",
    "export * from '#b07';",
    "// import y from " + "'#z99';",
    "const color = '#b91c1c';",
    "/* import z from '#f01'; */",
  ].join('\n');
  assert.deepEqual([...collectSpecifiers(src)].sort(), ['#a01', '#b07', '#d06']);
});

test('aggregateSystemEdges：跨系统聚合求和，同系统边排除', () => {
  const layerToSystem = new Map([
    ['D06', 'resource-engine'],
    ['E04', 'data'],
    ['A01', 'app-shell'],
  ]);
  const layerEdges = [
    { from: 'D06', to: 'E04', count: 2 },
    { from: 'D06', to: 'E04', count: 1 },
    { from: 'A01', to: 'A01', count: 3 },
  ];
  assert.deepEqual(aggregateSystemEdges(layerEdges, layerToSystem), [
    { from: 'resource-engine', to: 'data', count: 3 },
  ]);
});

test('门禁(b)：dependsOn 直连覆盖系统边', () => {
  const index = buildIndex({
    entities: [
      { kind: 'System', metadata: { name: 'a' }, spec: { dependsOn: ['system:kaiwu/b'], consumesApis: [] } },
      { kind: 'System', metadata: { name: 'b' }, spec: { dependsOn: [], consumesApis: [] } },
    ],
  });
  const r = evaluateSystemEdges([{ from: 'a', to: 'b', count: 1 }], index);
  assert.equal(r.errors.length, 0);
  assert.equal(r.covered, 1);
});

test('门禁(b)：consumesApis 按 API 实体 owner 归属覆盖系统边', () => {
  const index = buildIndex({
    entities: [
      { kind: 'System', metadata: { name: 'c' }, spec: { dependsOn: [], consumesApis: ['api:b/x'] } },
      { kind: 'System', metadata: { name: 'b' }, spec: { dependsOn: [], consumesApis: [] } },
      { kind: 'API', metadata: { name: 'b/x' }, spec: { owner: 'system:kaiwu/b' } },
    ],
  });
  const r = evaluateSystemEdges([{ from: 'c', to: 'b', count: 2 }], index);
  assert.equal(r.errors.length, 0);
  assert.equal(r.covered, 1);
});

test('门禁(b)：未声明覆盖的系统边判红；无法解析的 consumesApis 如实报错', () => {
  const index = buildIndex({
    entities: [
      { kind: 'System', metadata: { name: 'a' }, spec: { dependsOn: [], consumesApis: [] } },
      { kind: 'System', metadata: { name: 'c' }, spec: { dependsOn: [], consumesApis: ['api:missing/x'] } },
      { kind: 'System', metadata: { name: 'b' }, spec: { dependsOn: [], consumesApis: [] } },
    ],
  });
  const uncovered = evaluateSystemEdges([{ from: 'a', to: 'b', count: 1 }], index);
  assert.equal(uncovered.errors.length, 1);
  assert.match(uncovered.errors[0], /未被.*覆盖/);

  const unresolved = evaluateSystemEdges([{ from: 'c', to: 'b', count: 1 }], index);
  assert.ok(unresolved.errors.some((e) => e.includes('无法解析到 API 实体')));
});

test('门禁(c)：门面边界四种情形', () => {
  const index = buildIndex({
    entities: [
      { kind: 'System', metadata: { name: 'facade-sys', annotations: { 'kaiwu.dev/system-entry': 'platform/facade-sys/index.mjs' } }, spec: {} },
      { kind: 'System', metadata: { name: 'exp-sys' }, spec: {} },
      { kind: 'Component', metadata: { name: 'c1' }, spec: { layer: 'A01', system: 'facade-sys' } },
      { kind: 'Component', metadata: { name: 'c2' }, spec: { layer: 'A03', system: 'exp-sys' } },
    ],
  });
  const okPlatform = evaluateProjectEdges([{ project: 'p', alias: '#platform/facade-sys', system: 'facade-sys', count: 1 }], index);
  assert.equal(okPlatform.errors.length, 0);
  assert.equal(okPlatform.compliant, 1);

  const facadeLayer = evaluateProjectEdges([{ project: 'p', alias: '#a01', system: 'facade-sys', count: 1 }], index);
  assert.equal(facadeLayer.errors.length, 1);
  assert.match(facadeLayer.errors[0], /必须改用 #platform\/facade-sys/);

  const noFacadePlatform = evaluateProjectEdges([{ project: 'p', alias: '#platform/exp-sys', system: 'exp-sys', count: 1 }], index);
  assert.equal(noFacadePlatform.errors.length, 1);
  assert.match(noFacadePlatform.errors[0], /无系统门面/);

  const noFacadeLayer = evaluateProjectEdges([{ project: 'p', alias: '#a03', system: 'exp-sys', count: 1 }], index);
  assert.equal(noFacadeLayer.errors.length, 0);
  assert.equal(noFacadeLayer.compliant, 1);

  const unknownLayer = evaluateProjectEdges([{ project: 'p', alias: '#z99', system: null, count: 1 }], index);
  assert.equal(unknownLayer.errors.length, 1);
});

test('门禁纯函数对真实图：27 条系统边全覆盖、25 条项目边合规', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
  const index = buildIndex(catalog);
  const sys = evaluateSystemEdges(graph.systemEdges, index);
  assert.deepEqual(sys.errors, []);
  assert.equal(sys.covered, graph.systemEdges.length);
  const proj = evaluateProjectEdges(graph.projectEdges, index);
  assert.deepEqual(proj.errors, []);
  assert.equal(proj.compliant, graph.projectEdges.length);
  assert.equal(proj.facadeCount, 8);
});

test('门禁(a)：生成物缺失/过期判红，一致放行', () => {
  const fresh = renderDependencyGraph(graph);
  assert.equal(diffArtifactText(null, fresh).length, 1);
  assert.match(diffArtifactText(null, fresh)[0], /缺生成物/);
  assert.equal(diffArtifactText('{ stale: true }', fresh).length, 1);
  assert.match(diffArtifactText('{ stale: true }', fresh)[0], /不一致/);
  assert.deepEqual(diffArtifactText(fresh, fresh), []);
});

test('生成物 --check 与门禁进程在真实仓库上通过', () => {
  const gen = spawnSync(process.execPath, [path.join(genDir, 'build.mjs'), '--check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(gen.status, 0, gen.stderr || gen.stdout);
  const gate = spawnSync(process.execPath, [path.join(platformRoot, 'governance/J03_rules/门禁/检查依赖图.mjs')], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(gate.status, 0, gate.stderr || gate.stdout);
  assert.ok(fs.existsSync(graphFile));
});
