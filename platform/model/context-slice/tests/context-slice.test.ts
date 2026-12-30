import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContextSlice, renderContextSliceMarkdown } from '../index.ts';
import { buildContextSliceMarkdownFromRepo, loadPlatformModelGraph } from '../node.ts';
import {
  modelEdge,
  modelRef,
  realizationNode,
  specNode,
} from '../../shared/index.ts';
import type { ModelGraph, ModelNode } from '../../shared/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function makeMiniGraph(): ModelGraph {
  const specStorage = specNode(
    {
      ref: modelRef('backend', 'StorageAdapterSpec', 'json-storage'),
      label: '存储适配规范',
      summary: '定义存储读写契约',
      businessMeaning: '规定数据怎么存取',
      useWhen: '接入持久化时',
      source: { path: 'platform/model/backend/storage.ts' },
    },
    { fields: ['get', 'set', 'delete'] },
  );
  const specPage = specNode(
    {
      ref: modelRef('frontend', 'PageSpec', 'home'),
      label: '首页规范',
      summary: '首页结构与区块规范',
      businessMeaning: '定义首页展示什么',
      useWhen: '开发首页时',
      source: { path: 'platform/model/frontend/page.ts' },
    },
    { sections: ['hero'] },
  );
  const realFile: ModelNode<{ driver: string }> = realizationNode(
    {
      ref: modelRef('backend', 'StorageAdapter', 'file-store'),
      status: 'available',
      label: '文件存储实现',
      summary: 'JSON 文件存储适配器',
      businessMeaning: '把数据存到本地文件',
      useWhen: '小规模或本地开发',
      source: { path: 'platform/backend/adapters/file-store/index.ts' },
    },
    { driver: 'fs' },
  );
  const realCloud: ModelNode<{ driver: string }> = realizationNode(
    {
      ref: modelRef('backend', 'StorageAdapter', 'cloud-store'),
      status: 'reserved',
      label: '云数据库实现（预留）',
      summary: '云数据库预留位置',
      businessMeaning: '未来接云数据库的位置',
      useWhen: '云数据库实现完成后',
      source: { path: 'platform/backend/adapters/cloud-store' },
    },
    { driver: 'cloud' },
  );
  const unrelated = specNode(
    {
      ref: modelRef('runtime', 'DeploySpec', 'unrelated'),
      label: '无关部署规范',
      summary: '与存储无关的部署',
      businessMeaning: '别的领域',
      useWhen: '不相关',
      source: { path: 'platform/model/runtime/deploy.ts' },
    },
    { region: 'global' },
  );

  return {
    nodes: [specStorage, specPage, realFile, realCloud, unrelated],
    edges: [
      modelEdge(specPage.meta.ref, 'storesIn', specStorage.meta.ref),
      { from: realFile.meta.ref, to: specStorage.meta.ref, relation: 'implements' },
      { from: realCloud.meta.ref, to: specStorage.meta.ref, relation: 'implements' },
    ],
  };
}

test('buildContextSlice slices minimal subgraph and separates available from reserved implementations', () => {
  const g = makeMiniGraph();
  const slice = buildContextSlice(g, {
    roots: [modelRef('frontend', 'PageSpec', 'home')],
    maxDepth: 3,
  });
  const keys = slice.nodes.map((n) => n.ref.name);
  assert.ok(keys.includes('home'), 'root page included');
  assert.ok(keys.includes('json-storage'), 'storage spec reached across domain');
  assert.ok(keys.includes('file-store'), 'available realization reached via reverse implements');
  assert.ok(!keys.includes('unrelated'), 'unrelated branch excluded (minimality)');

  assert.deepEqual(slice.availableImplementations.map((r) => r.ref.name), ['file-store']);
  assert.deepEqual(slice.reservedImplementations.map((r) => r.ref.name), ['cloud-store']);
  assert.ok(slice.availableImplementations.every((r) => r.ref.name !== 'cloud-store'));

  // Deterministic serialization
  const again = buildContextSlice(g, {
    roots: [modelRef('frontend', 'PageSpec', 'home')],
    maxDepth: 3,
  });
  assert.equal(JSON.stringify(slice), JSON.stringify(again));

  const md = renderContextSliceMarkdown(slice);
  assert.ok(md.includes('platform/backend/adapters/file-store/index.ts'));
  assert.ok(md.includes('没有可用实现'));
  assert.ok(md.includes('预留位'));
  assert.ok(md.includes('StorageAdapterSpec/json-storage'));
});

test('buildContextSlice records missing root refs and honors relations filter and maxDepth', () => {
  const g = makeMiniGraph();
  const slice = buildContextSlice(g, {
    roots: [modelRef('frontend', 'MissingKind', 'ghost')],
    maxDepth: 1,
  });
  assert.equal(slice.missingRefs.length, 1);
  assert.equal(slice.missingRefs[0]?.name, 'ghost');

  const noImplements = buildContextSlice(g, {
    roots: [modelRef('backend', 'StorageAdapterSpec', 'json-storage')],
    relations: ['composes'],
  });
  assert.equal(noImplements.nodes.length, 1);
  assert.equal(noImplements.externalReferences.length, 0);
});

test('Context Slice on real full platform graph includes real specs/implementations and produces readable markdown for external AI', () => {
  const graph = loadPlatformModelGraph(REPO_ROOT);
  assert.ok(graph.nodes.length > 50, `expected >50 real model nodes, got ${graph.nodes.length}`);
  const roots = graph.nodes.filter((n) => n.meta.layer === 'specification').slice(0, 2).map((n) => n.meta.ref);
  const { slice, markdown } = buildContextSliceMarkdownFromRepo(REPO_ROOT, { roots, maxDepth: 2 });
  assert.ok(slice.nodes.length >= roots.length);
  assert.ok(slice.availableImplementations.length + slice.reservedImplementations.length >= 0);
  assert.ok(markdown.length > 300);
  assert.ok(markdown.includes('可直接使用的实现'));
  assert.ok(markdown.includes('不绑死') || markdown.includes('不必按本模型重写业务'));
});
