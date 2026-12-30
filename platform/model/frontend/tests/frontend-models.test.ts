import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelRef, modelRefKey, targetsOf, validateModelGraph } from '../../shared/index.ts';
import { loadFrontendModelFragment } from '../load.ts';
import type { ComponentModel } from '../types.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('D2 前端模型片段：严格闭合一性零错误，全部 SourceRef 在仓库真实存在', () => {
  const fragment = loadFrontendModelFragment(repoRoot);
  const graph = { nodes: fragment.nodes, edges: fragment.edges };
  assert.deepEqual(validateModelGraph(graph), []);

  for (const node of fragment.nodes) {
    const abs = path.join(repoRoot, node.meta.source.path);
    assert.equal(fs.existsSync(abs), true, `SourceRef 不存在：${node.meta.source.path}`);
  }
  assert.equal(fragment.nodes.every((n) => n.meta.ref.group === 'frontend'), true);
});

test('D2 结构位覆盖：槽位 12、外壳适配器 3（2 保留）、渲染框架 2（vue 保留）、客户端运行时 2、渲染时机 3', () => {
  const fragment = loadFrontendModelFragment(repoRoot);
  const byKind = (kind: string) => fragment.nodes.filter((n) => n.meta.ref.kind === kind);
  assert.equal(byKind('ShellSlot').length, 12);
  assert.equal(byKind('Component').length, 11);

  const adapters = byKind('ShellAdapter');
  assert.equal(adapters.length, 3);
  assert.deepEqual(adapters.filter((a) => a.meta.status === 'reserved').map((a) => a.meta.ref.name).sort(), ['iframe', 'web-component']);

  const renderers = byKind('Renderer');
  assert.equal(renderers.length, 2);
  assert.equal(renderers.find((r) => r.meta.ref.name === 'vue')?.meta.status, 'reserved');
  assert.equal(renderers.find((r) => r.meta.ref.name === 'react')?.meta.status, 'available');

  assert.equal(byKind('ClientRuntime').length, 2);
  assert.equal(byKind('RenderMode').length, 3);
  assert.equal(byKind('Shell').length, 2);
});

test('D2 绑定状态由真实源文件导出决定，不手抄：当前 select-vue 可用、button-vue 保留，且绑定边齐全', () => {
  const fragment = loadFrontendModelFragment(repoRoot);
  const graph = { nodes: fragment.nodes, edges: fragment.edges };
  const bindings = fragment.nodes.filter((n) => n.meta.ref.kind === 'ComponentBinding');
  assert.equal(bindings.length, 22); // 11 组件 × react/vue

  assert.equal(bindings.find((b) => b.meta.ref.name === 'select-vue')?.meta.status, 'available');
  assert.equal(bindings.find((b) => b.meta.ref.name === 'button-vue')?.meta.status, 'reserved');
  assert.equal(bindings.find((b) => b.meta.ref.name === 'button-react')?.meta.status, 'available');

  const buttonRef = modelRef('frontend', 'Component', 'button');
  const targets = targetsOf(graph, buttonRef, 'binds').map((n) => n.meta.ref.name).sort();
  assert.deepEqual(targets, ['button-react', 'button-vue']);
  const comp = fragment.nodes.find((n) => modelRefKey(n.meta.ref) === modelRefKey(buttonRef));
  const model = comp?.model as ComponentModel;
  assert.equal(model.bindings.find((b) => b.framework === 'vue')?.status, 'reserved');
});

test('D2 组合与依赖关系：页面模板组合已存在的槽位、外壳绑定外壳适配器、包依赖 requires 指向真实包节点', () => {
  const fragment = loadFrontendModelFragment(repoRoot);
  const graph = { nodes: fragment.nodes, edges: fragment.edges };
  const tplSlots = targetsOf(graph, modelRef('frontend', 'PageTemplate', 'list'), 'composes').map((n) => n.meta.ref.name).sort();
  assert.deepEqual(tplSlots, ['footer', 'page-header']);

  const shellAdapterTargets = targetsOf(graph, modelRef('frontend', 'Shell', 'console'), 'binds');
  assert.equal(shellAdapterTargets.some((n) => n.meta.ref.kind === 'ShellAdapter' && n.meta.ref.name === 'native'), true);

  const buttonRequires = targetsOf(graph, modelRef('frontend', 'Component', 'button'), 'requires').map((n) => n.meta.ref.name).sort();
  assert.deepEqual(buttonRequires, ['view-bindings', 'view-runtime']);
});
