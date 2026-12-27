import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkStepAuthorization,
  computeStepPlanDigest,
} from '../../../contracts/deployment/src/index.ts';
import { executeStep, getAdapterDescriptor, plan, planCleanup } from '../src/index.ts';
import type { AdapterPlan, ExecuteStepResource } from '../src/index.ts';
import {
  DEPLOYMENT_ID,
  FakeHost,
  credentials,
  executePlannedSteps,
  fullEnvConfig,
  fullPlanFixture,
  makeDeployAuthorization,
  makeExecuteContext,
  profileView,
} from './helpers.ts';

function mustPlan(adapterPlan: ReturnType<typeof plan>): AdapterPlan {
  assert.equal(adapterPlan.ok, true);
  if (!adapterPlan.ok) throw new Error('plan fixture must succeed');
  return adapterPlan.value;
}

test('fake-host：取消后下一步在边界停止且不调用宿主', async () => {
  const adapterPlan = mustPlan(plan(fullPlanFixture.manifest, profileView, fullEnvConfig));
  const controller = new AbortController();
  const host = new FakeHost([
    () => {
      controller.abort();
      return { status: 'succeeded', externalId: 'ext:pages' };
    },
  ]);
  const run = await executePlannedSteps(adapterPlan, { host, signal: controller.signal });
  assert.equal(run.results.length, 2);
  assert.equal(run.results[0]?.status, 'succeeded');
  assert.equal(run.results[1]?.status, 'cancelled');
  assert.equal(run.results[1]?.code, 'ADAPTER_CANCELLED');
  assert.equal(host.calls.length, 1, '取消后的步骤不得再调用宿主');
  assert.equal(run.createdResources.length, 1);
  assert.equal(run.createdResources[0]?.resourceId, 'pages:kaiwu-cockpit-static');
});

test('fake-host：第二步超时后停止，已创建资源可用于后续清理', async () => {
  const adapterPlan = mustPlan(plan(fullPlanFixture.manifest, profileView, fullEnvConfig));
  const host = new FakeHost([
    { status: 'succeeded' },
    Object.assign(new Error('host timed out'), { name: 'TimeoutError' }),
  ]);
  const run = await executePlannedSteps(adapterPlan, { host, timeoutMs: 500 });
  assert.equal(run.results.length, 2);
  assert.equal(run.results[0]?.status, 'succeeded');
  assert.equal(run.results[1]?.status, 'timed-out');
  assert.equal(run.results[1]?.code, 'ADAPTER_TIMEOUT');
  assert.equal(host.calls.length, 2, '超时后不得继续调用后续步骤');
  assert.equal(run.createdResources.length, 1);
  const cleanup = planCleanup(run.createdResources);
  assert.equal(cleanup.ok, true);
  if (cleanup.ok) {
    assert.deepEqual(cleanup.value.steps.map((step) => step.resourceId), ['pages:kaiwu-cockpit-static']);
  }
});

test('fake-host：宿主失败返回失败状态并保留已创建资源清单', async () => {
  const adapterPlan = mustPlan(plan(fullPlanFixture.manifest, profileView, fullEnvConfig));
  const host = new FakeHost([
    { status: 'succeeded' },
    { status: 'failed', message: 'simulated host provider error', retryable: true },
  ]);
  const run = await executePlannedSteps(adapterPlan, { host });
  assert.equal(run.results.length, 2);
  assert.equal(run.results[1]?.ok, false);
  assert.equal(run.results[1]?.status, 'failed');
  assert.equal(run.results[1]?.code, 'ADAPTER_HOST_FAILED');
  assert.equal(run.results[1]?.retryable, true);
  assert.equal(host.calls.length, 2);
  assert.equal(host.inventory.has('pages:kaiwu-cockpit-static'), true);
  assert.equal(host.inventory.has('worker:kaiwu-cockpit-worker'), false);
});

test('fake-host：授权拒绝由 harness 契约拦截，适配器与宿主均不被调用', async () => {
  const adapterPlan = mustPlan(plan(fullPlanFixture.manifest, profileView, fullEnvConfig));
  const host = new FakeHost();
  const descriptor = getAdapterDescriptor();
  const now = '2026-12-28T00:05:00.000Z';
  const limitedAuth = makeDeployAuthorization(fullPlanFixture.manifest, adapterPlan.steps, {
    permissions: ['cf.pages.deploy'],
    destructiveOps: [],
  });
  const workerStep = adapterPlan.steps[1];
  assert.ok(workerStep !== undefined);
  const denied = checkStepAuthorization(limitedAuth, workerStep, {
    now,
    adapter: descriptor as never,
    expectedSteps: adapterPlan.steps,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.diagnostics[0]?.code, 'OP_NOT_AUTHORIZED');
  assert.equal(host.calls.length, 0);

  const expiredAuth = makeDeployAuthorization(fullPlanFixture.manifest, adapterPlan.steps, {
    expiresAt: '2026-12-28T00:04:00.000Z',
    grantedAt: '2026-12-28T00:00:00.000Z',
  });
  const expired = checkStepAuthorization(expiredAuth, workerStep, {
    now,
    adapter: descriptor as never,
    expectedSteps: adapterPlan.steps,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.diagnostics[0]?.code, 'AUTH_EXPIRED');
  assert.equal(host.calls.length, 0);

  const validAuth = makeDeployAuthorization(fullPlanFixture.manifest, adapterPlan.steps);
  const pagesStep = adapterPlan.steps[0];
  assert.ok(pagesStep !== undefined);
  const allowed = checkStepAuthorization(validAuth, pagesStep, {
    now,
    adapter: descriptor as never,
    expectedSteps: adapterPlan.steps,
  });
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    const result = await executeStep(pagesStep, makeExecuteContext(host));
    assert.equal(result.ok, true);
    assert.equal(host.calls.length, 1);
  }
});

test('fake-host：清理失败保留未完成资源并可重试恢复', async () => {
  const adapterPlan = mustPlan(plan(fullPlanFixture.manifest, profileView, fullEnvConfig));
  const deployHost = new FakeHost();
  const deploy = await executePlannedSteps(adapterPlan, { host: deployHost });
  assert.equal(deploy.results.length, 3);
  assert.equal(deploy.results.every((result) => result.ok), true);
  assert.equal(deployHost.inventory.size, 3);
  const resources = new Map<string, ExecuteStepResource>(
    deploy.createdResources.map((resource) => [resource.resourceId, resource]),
  );
  const cleanup = planCleanup(deploy.createdResources);
  assert.equal(cleanup.ok, true);
  if (!cleanup.ok) return;

  assert.ok(cleanup.value.steps.length === 3);
  assert.equal(cleanup.value.steps.every((step) => computeStepPlanDigest([step]).startsWith('sha256:')), true);

  const cleanupHost = new FakeHost([
    { status: 'succeeded' },
    { status: 'failed', message: 'simulated cleanup failure', retryable: true },
  ]);
  for (const [resourceId, resource] of deployHost.inventory) cleanupHost.inventory.set(resourceId, resource);
  const ctxFor = (resourceId: string) => {
    const resource = resources.get(resourceId);
    assert.ok(resource !== undefined, `缺少资源 ${resourceId}`);
    return makeExecuteContext(cleanupHost, { resource, envConfig: fullEnvConfig });
  };
  const first = await executeStep(cleanup.value.steps[0]!, ctxFor(cleanup.value.steps[0]!.resourceId));
  assert.equal(first.ok, true);
  assert.equal(first.removedResourceId, 'route:app.example.com/*');
  assert.equal(cleanupHost.inventory.has('route:app.example.com/*'), false);

  const failed = await executeStep(cleanup.value.steps[1]!, ctxFor(cleanup.value.steps[1]!.resourceId));
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'ADAPTER_HOST_FAILED');
  assert.equal(failed.retryable, true);
  assert.equal(cleanupHost.inventory.has('worker:kaiwu-cockpit-worker'), true, '清理失败资源必须保留');
  assert.equal(cleanupHost.calls.length, 2, '失败后停止，不继续删除后续资源');

  cleanupHost.outcomes.push({ status: 'succeeded' }, { status: 'succeeded' });
  const retried = await executeStep(cleanup.value.steps[1]!, ctxFor(cleanup.value.steps[1]!.resourceId));
  assert.equal(retried.ok, true);
  assert.equal(retried.removedResourceId, 'worker:kaiwu-cockpit-worker');
  const last = await executeStep(cleanup.value.steps[2]!, ctxFor(cleanup.value.steps[2]!.resourceId));
  assert.equal(last.ok, true);
  assert.equal(last.removedResourceId, 'pages:kaiwu-cockpit-static');
  assert.equal(cleanupHost.inventory.size, 0);
});

test('fake-host：回滚步骤失败后可对已创建的部分资源执行清理恢复', async () => {
  const rollbackPlan = mustPlan(plan(
    { ...fullPlanFixture.manifest, kind: 'rollback' },
    profileView,
    fullEnvConfig,
  ));
  assert.equal(rollbackPlan.mode, 'rollback');
  const host = new FakeHost([
    { status: 'succeeded', externalId: 'ext:rollback-pages' },
    { status: 'failed', message: 'simulated rollback worker failure' },
  ]);
  const run = await executePlannedSteps(rollbackPlan, { host });
  assert.equal(run.results.length, 2);
  assert.equal(run.results[0]?.status, 'succeeded');
  assert.equal(run.results[1]?.status, 'failed');
  assert.equal(run.results[1]?.op, 'cf.worker.deploy');
  assert.equal(run.createdResources.length, 1);
  assert.equal(run.createdResources[0]?.resourceId, 'pages:kaiwu-cockpit-static');
  assert.equal(host.calls.length, 2);

  const cleanup = planCleanup(run.createdResources);
  assert.equal(cleanup.ok, true);
  if (!cleanup.ok) return;
  assert.deepEqual(cleanup.value.steps.map((step) => step.resourceId), ['pages:kaiwu-cockpit-static']);
  const cleanupHost = new FakeHost();
  const remaining = new Map<string, ExecuteStepResource>(
    run.createdResources.map((resource) => [resource.resourceId, resource]),
  );
  for (const step of cleanup.value.steps) {
    const resource = remaining.get(step.resourceId);
    assert.ok(resource !== undefined, `缺少资源 ${step.resourceId}`);
    const result = await executeStep(step, makeExecuteContext(cleanupHost, {
      resource,
      credentials,
    }));
    assert.equal(result.ok, true);
  }
  assert.equal(cleanupHost.inventory.size, 0);
  assert.equal(cleanupHost.calls[0]?.operation.kind, 'pages.delete');
  assert.equal(DEPLOYMENT_ID, cleanupHost.calls[0]?.operation.deploymentId);
});