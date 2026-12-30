import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeModelFragments, modelRef, targetsOf, validateModelGraph } from '../../shared/index.ts';
import { loadFrontendModelFragment } from '../../frontend/load.ts';
import { loadBackendModelFragment } from '../../backend/load.ts';
import { loadRuntimeModelFragment } from '../../runtime/load.ts';
import { loadCompositionModelFragment } from '../load.ts';
import { runCompositionEngine } from '../engine.ts';
import type { CompositionSpec } from '../types.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function fullGraph() {
  return composeModelFragments(
    loadFrontendModelFragment(repoRoot),
    loadBackendModelFragment(repoRoot),
    loadRuntimeModelFragment(repoRoot),
    loadCompositionModelFragment(repoRoot),
  );
}

test('D5 组合域片段内部闭合一性零错误；Profile 8 份、模板根去重、无 renderMode 的非页面工程如实为 null', () => {
  const f = loadCompositionModelFragment(repoRoot);
  assert.deepEqual(validateModelGraph({ nodes: f.nodes, edges: f.edges }), []);
  for (const n of f.nodes) assert.equal(fs.existsSync(path.join(repoRoot, n.meta.source.path)), true, n.meta.source.path);

  const profiles = f.nodes.filter((n) => n.meta.ref.kind === 'Profile');
  assert.equal(profiles.length, 8);
  const cli = profiles.find((p) => p.meta.ref.name === 'cli')!.model as { renderMode: string | null };
  assert.equal(cli.renderMode, null);

  const graph = { nodes: f.nodes, edges: f.edges };
  const tplTargets = targetsOf(graph, modelRef('composition', 'Profile', 'full-stack-web-app'), 'composes').map((n) => n.meta.ref.name);
  assert.deepEqual(tplTargets, ['full-stack-web-app']);
});

test('D5 Composition Engine 正例：SSR + React + sqlite + Cloudflare 组合成功且长驻事实准确', () => {
  const spec: CompositionSpec = {
    name: 'crm-app', renderMode: 'ssr', renderer: 'react', storageAdapterId: 'sqlite-store', deploymentTargetId: 'cloudflare', publicAccess: true, multiUserWrite: true,
  };
  const r = runCompositionEngine(spec, fullGraph());
  assert.equal(r.ok, true);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(r.resolved, { renderMode: 'ssr', host: 'node-http', client: 'react', renderer: 'react' });
  assert.equal(r.hostLongRunning, true);
  assert.equal(r.storageMechanism, 'sqlite');
  assert.equal(r.deploymentPublicByDefault, true);
});

test('D5 Composition Engine 反例 1：选 Vue 渲染框架时报保留位冲突（RENDERER_RESERVED + CLIENT_RUNTIME_RESERVED）', () => {
  const r = runCompositionEngine({ name: 'v', renderMode: 'ssr', renderer: 'vue' }, fullGraph());
  assert.equal(r.ok, false);
  const codes = r.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('RENDERER_RESERVED'));
  assert.ok(codes.includes('CLIENT_RUNTIME_RESERVED'));
});

test('D5 Composition Engine 反例 2：纯静态 + 多人实时写数据报冲突，且 hostLongRunning 为 false', () => {
  const r = runCompositionEngine({ name: 'bad', renderMode: 'static', renderer: 'react', multiUserWrite: true, storageAdapterId: 'sqlite-store' }, fullGraph());
  assert.equal(r.ok, false);
  assert.ok(r.diagnostics.some((d) => d.code === 'STATIC_MULTI_USER_WRITE_CONFLICT'));
  assert.equal(r.hostLongRunning, false);
});

test('D5 Composition Engine 公网校准：node-host 开公网给出"不一定云厂商"的说明，同时如实标出部署适配器保留位', () => {
  const r = runCompositionEngine({ name: 'own', renderMode: 'ssr', renderer: 'react', deploymentTargetId: 'node-host', publicAccess: true }, fullGraph());
  assert.ok(r.diagnostics.some((d) => d.code === 'DEPLOYMENT_TARGET_RESERVED' && d.severity === 'error'));
  const netWarn = r.diagnostics.find((d) => d.code === 'PUBLIC_ACCESS_NETWORK_CONFIG');
  assert.ok(netWarn && netWarn.message.includes('不等于必须买云厂商'));
});
