import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCleanupPlanDigest,
  computeStepPlanDigest,
  digestJson,
  validateCleanupPlan,
  validateDeploymentManifest,
} from '../../../contracts/deployment/src/index.ts';
import { ADAPTER_ID, ADAPTER_VERSION, plan, planCleanup } from '../src/index.ts';
import type { AdapterEnvConfig, CleanupResourceInput } from '../src/index.ts';
import {
  cleanupResourcesFixture,
  fullPlanFixture,
  makeManifest,
  profileView,
  readJsonAsset,
} from './helpers.ts';
import type { PlanFixture } from './helpers.ts';

test('static-bundle 仅规划 Pages 步骤，worker-bundle 仅规划 Worker 步骤', () => {
  const manifest = makeManifest();
  const staticEnv: AdapterEnvConfig = {
    artifactKinds: ['static-bundle'],
    paths: { staticBundle: 'dist/static' },
    projects: { pagesProject: 'kaiwu-cockpit-static' },
  };
  const staticPlan = plan(manifest, profileView, staticEnv);
  assert.equal(staticPlan.ok, true);
  if (staticPlan.ok) {
    assert.deepEqual(staticPlan.value.steps, [
      { stepId: 'deploy-pages', op: 'cf.pages.deploy', resourceId: 'pages:kaiwu-cockpit-static' },
    ]);
    assert.deepEqual(staticPlan.value.resources, [{ resourceId: 'pages:kaiwu-cockpit-static', kind: 'pages' }]);
    assert.deepEqual(staticPlan.value.permissions, ['cf.pages.deploy']);
  }

  const workerEnv: AdapterEnvConfig = {
    artifactKinds: ['worker-bundle'],
    paths: { workerBundle: 'dist/worker/index.js' },
    projects: { workerName: 'kaiwu-cockpit-worker' },
  };
  const workerPlan = plan(manifest, profileView, workerEnv);
  assert.equal(workerPlan.ok, true);
  if (workerPlan.ok) {
    assert.deepEqual(workerPlan.value.steps, [
      { stepId: 'deploy-worker', op: 'cf.worker.deploy', resourceId: 'worker:kaiwu-cockpit-worker' },
    ]);
    assert.deepEqual(workerPlan.value.resources, [{ resourceId: 'worker:kaiwu-cockpit-worker', kind: 'worker' }]);
  }
});

test('artifactKinds 输入顺序不影响步骤顺序；routes 保持环境配置顺序', () => {
  const manifest = makeManifest();
  const env: AdapterEnvConfig = {
    artifactKinds: ['worker-bundle', 'static-bundle'],
    routes: ['z.example.com/*', 'a.example.com/*'],
    paths: { staticBundle: 'dist/static', workerBundle: 'dist/worker/index.js' },
    projects: { pagesProject: 'kaiwu-cockpit-static', workerName: 'kaiwu-cockpit-worker' },
  };
  const result = plan(manifest, profileView, env);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.steps.map((step) => step.stepId), [
    'deploy-pages',
    'deploy-worker',
    'write-route-1',
    'write-route-2',
  ]);
  assert.deepEqual(result.value.steps.map((step) => step.op), [
    'cf.pages.deploy',
    'cf.worker.deploy',
    'cf.route.write',
    'cf.route.write',
  ]);
  assert.deepEqual(result.value.steps.slice(2).map((step) => step.resourceId), [
    'route:z.example.com/*',
    'route:a.example.com/*',
  ]);
});

test('完整样例：Pages + Worker + Route，回滚清单复用同形态步骤且 mode=rollback', () => {
  const full = plan(fullPlanFixture.manifest, profileView, fullPlanFixture.envConfig);
  assert.equal(full.ok, true);
  const rollbackFixture = readJsonAsset<PlanFixture>('fixtures/valid/plan-rollback.json');
  assert.equal(validateDeploymentManifest(rollbackFixture.manifest).ok, true);
  const rollback = plan(rollbackFixture.manifest, profileView, rollbackFixture.envConfig);
  assert.equal(rollback.ok, true);
  if (!full.ok || !rollback.ok) return;
  assert.equal(full.value.mode, 'deploy');
  assert.equal(rollback.value.mode, 'rollback');
  assert.deepEqual(rollback.value.steps, full.value.steps);
  assert.deepEqual(rollback.value.permissions, ['cf.pages.deploy', 'cf.worker.deploy', 'cf.route.write']);
  assert.equal(full.value.steps.some((step) => step.op === 'cf.resource.delete'), false);
  assert.equal(rollback.value.steps.some((step) => step.op === 'cf.resource.delete'), false);
  assert.deepEqual(full.value.resources.map((resource) => resource.kind), ['pages', 'worker', 'route']);
});

test('清理规划按 route -> worker -> pages 排序，输入顺序变化结果一致', () => {
  const reversed = [...cleanupResourcesFixture].reverse();
  const a = planCleanup(cleanupResourcesFixture);
  const b = planCleanup(reversed);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  if (!a.ok || !b.ok) return;
  assert.deepEqual(a.value, b.value);
  assert.deepEqual(a.value.resources.map((resource) => resource.kind), ['route', 'worker', 'pages']);
  assert.deepEqual(a.value.steps, [
    { stepId: 'cleanup-1', op: 'cf.resource.delete', resourceId: 'route:app.example.com/*' },
    { stepId: 'cleanup-2', op: 'cf.resource.delete', resourceId: 'worker:kaiwu-cockpit-worker' },
    { stepId: 'cleanup-3', op: 'cf.resource.delete', resourceId: 'pages:kaiwu-cockpit-static' },
  ]);
  assert.deepEqual(computeStepPlanDigest(a.value.steps), computeStepPlanDigest(b.value.steps));
});

test('清理规划结果可装配为合法 CleanupPlan 并通过契约归属校验', () => {
  const cleanup = planCleanup(cleanupResourcesFixture as readonly CleanupResourceInput[]);
  assert.equal(cleanup.ok, true);
  if (!cleanup.ok) return;
  const manifest = fullPlanFixture.manifest;
  const terminalEventDigest = digestJson({ event: 'terminal-succeeded', deploymentId: 'dep_cloudflare_1' });
  const base = {
    schema: 'kaiwu.cleanup-plan/1',
    cleanupPlanId: 'cplan_t13_cleanup_1',
    compiledAt: '2026-12-28T00:10:00.000Z',
    compilerVersion: 'kaiwu-delivery-compiler/0.1.0',
    cleanupOf: {
      deploymentId: 'dep_cloudflare_1',
      terminalEventDigest,
      deploymentManifestDigest: manifest.deploymentManifestDigest,
    },
    target: manifest.target,
    environment: manifest.environment,
    adapter: { assetId: ADAPTER_ID, version: ADAPTER_VERSION },
    resources: cleanup.value.resources,
    steps: cleanup.value.steps,
  };
  const cleanupPlan = { ...base, cleanupPlanDigest: computeCleanupPlanDigest(base) };
  const validated = validateCleanupPlan(cleanupPlan, {
    original: {
      deploymentId: 'dep_cloudflare_1',
      terminalStatus: 'succeeded',
      terminalEventDigest,
      deploymentManifestDigest: manifest.deploymentManifestDigest,
      createdResources: cleanupResourcesFixture.map((resource) => ({ ...resource, deploymentId: 'dep_cloudflare_1' })),
    },
  });
  assert.equal(validated.ok, true, JSON.stringify(validated.ok ? [] : validated.diagnostics));
});