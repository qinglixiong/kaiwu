import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NETWORK_EXPOSURE_SPECS, RENDER_PIPELINE_SPECS, loadRuntimeRealizationFragment,
  loadRuntimeSpecificationFragment, validateNetworkExposure,
  type DeploymentTargetRealization, type RenderPipelineSpec,
} from '../index.ts';
import { assertValidModelGraph, implementationsOf, modelRef } from '../../shared/index.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('渲染管线按正交特征建模：4 种规范管线维度独立，流式岛屿管线即使 0 实现也在规范层完整存在', () => {
  assert.equal(RENDER_PIPELINE_SPECS.length, 4);
  const streaming = RENDER_PIPELINE_SPECS.find((r) => r.pipelineId === 'streaming-islands') as RenderPipelineSpec;
  assert.equal(streaming.streaming, true);
  assert.equal(streaming.hydration, 'partial-islands');
  assert.equal(streaming.serverRenderAtRequest, true);

  const spec = loadRuntimeSpecificationFragment();
  assertValidModelGraph({ nodes: spec.nodes, edges: spec.edges });
});

test('网络暴露正交解耦：开公网跑在自有服务器(public-internet + self-hosted-server)合法，且强制 TLS', () => {
  const publicSelfHosted = NETWORK_EXPOSURE_SPECS.find((n) => n.exposureId === 'public-on-self-hosted')!;
  assert.equal(publicSelfHosted.reachability, 'public-internet');
  assert.equal(publicSelfHosted.hostingLocation, 'self-hosted-server');
  assert.equal(publicSelfHosted.requiresTls, true);
  assert.deepEqual(validateNetworkExposure(publicSelfHosted), []);

  // 公网不配 HTTPS 会被安全校验拦截。
  assert.ok(validateNetworkExposure({ reachability: 'public-internet', requiresTls: false, requiresPublicAuthz: false }).length === 1);
});

test('运行与部署实现层如实反映登记表与成熟度：node-http 长驻可用，cloudflare 为 fake-host-verified 含真实账号 knownGaps，node-host reserved', () => {
  const spec = loadRuntimeSpecificationFragment();
  const real = loadRuntimeRealizationFragment(repoRoot);
  const graph = assertValidModelGraph({ nodes: [...spec.nodes, ...real.nodes], edges: [...spec.edges, ...real.edges] });

  assert.equal(implementationsOf(graph, modelRef('runtime', 'RuntimeTopology', 'node-server-process')).length >= 1, true);
  const cf = graph.nodes.find((n) => n.meta.ref.kind === 'DeploymentTarget' && n.meta.ref.name === 'cloudflare')!.model as DeploymentTargetRealization;
  assert.equal(cf.status, 'available');
  assert.equal(cf.maturityLevel, 'fake-host-verified');
  assert.ok(cf.knownGaps.some((g) => g.includes('真实 Cloudflare')));

  const nodeHost = graph.nodes.find((n) => n.meta.ref.kind === 'DeploymentTarget' && n.meta.ref.name === 'node-host')!.model as DeploymentTargetRealization;
  assert.equal(nodeHost.status, 'reserved');
  assert.equal(nodeHost.supportedHostingLocations[0], 'self-hosted-server');
});
