import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelRef, targetsOf, validateModelGraph } from '../../shared/index.ts';
import { loadRuntimeModelFragment } from '../load.ts';
import type { DeploymentTargetModel, HostRuntimeModel } from '../types.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('D4 运行域模型片段严格闭合零错误，SourceRef 真实存在', () => {
  const f = loadRuntimeModelFragment(repoRoot);
  assert.deepEqual(validateModelGraph({ nodes: f.nodes, edges: f.edges }), []);
  for (const n of f.nodes) {
    assert.equal(n.meta.ref.group, 'runtime');
    assert.equal(fs.existsSync(path.join(repoRoot, n.meta.source.path)), true, n.meta.source.path);
  }
});

test('D4 宿主运行时：node-http 长驻、static-export 非长驻、worker 为保留位；AppShape 组合边连真实宿主', () => {
  const f = loadRuntimeModelFragment(repoRoot);
  const graph = { nodes: f.nodes, edges: f.edges };
  const host = (name: string) => f.nodes.find((n) => n.meta.ref.kind === 'HostRuntime' && n.meta.ref.name === name)!;
  assert.equal((host('node-http').model as HostRuntimeModel).longRunning, true);
  assert.equal((host('static-export').model as HostRuntimeModel).longRunning, false);
  assert.equal(host('worker').meta.status, 'reserved');

  const ssrHosts = targetsOf(graph, modelRef('runtime', 'AppShape', 'ssr'), 'composes').map((n) => n.meta.ref.name);
  assert.deepEqual(ssrHosts, ['node-http']);
  const staticHosts = targetsOf(graph, modelRef('runtime', 'AppShape', 'static'), 'composes').map((n) => n.meta.ref.name);
  assert.deepEqual(staticHosts, ['static-export']);
});

test('D4 部署目标：区分"云厂商边缘托管"与"开公网但跑在自有主机"，保留位状态来自 manifest maturity', () => {
  const f = loadRuntimeModelFragment(repoRoot);
  const cf = f.nodes.find((n) => n.meta.ref.kind === 'DeploymentTarget' && n.meta.ref.name === 'cloudflare')!;
  const node = f.nodes.find((n) => n.meta.ref.kind === 'DeploymentTarget' && n.meta.ref.name === 'node-host')!;
  const cfm = cf.model as DeploymentTargetModel;
  const nm = node.model as DeploymentTargetModel;
  assert.equal(cfm.infrastructureClass, 'cloud-provider');
  assert.equal(cfm.publicByDefault, true);
  assert.equal(cf.meta.status, 'available');
  assert.equal(nm.infrastructureClass, 'self-host-process');
  assert.equal(nm.publicByDefault, false);
  assert.equal(node.meta.status, 'reserved');
  assert.ok(node.meta.summary.includes('不等于必须放在云厂商'));
});

test('D4 发布物与环境契约：发布资产数与磁盘资产清单分开统计，环境为开放字符串标签', () => {
  const f = loadRuntimeModelFragment(repoRoot);
  const rel = f.nodes.find((n) => n.meta.ref.kind === 'Release')!.model as { assetCount: number; profileCount: number };
  const relJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'platform/releases/manifest.json'), 'utf8')) as { assets: unknown[]; profiles: unknown[] };
  assert.equal(rel.assetCount, relJson.assets.length);
  assert.equal(rel.profileCount, relJson.profiles.length);

  const env = f.nodes.find((n) => n.meta.ref.kind === 'Environment')!.model as { openEnum: boolean; examples: string[] };
  assert.equal(env.openEnum, true);
  assert.ok(env.examples.includes('staging'));
});
