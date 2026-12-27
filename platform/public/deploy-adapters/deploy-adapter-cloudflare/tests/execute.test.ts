import assert from 'node:assert/strict';
import test from 'node:test';
import { executeStep, plan } from '../src/index.ts';
import type { AdapterPlanStep, CloudflareHostResult, ExecuteStepContext } from '../src/index.ts';
import {
  DEPLOYMENT_ID,
  FakeHost,
  credentials,
  fullEnvConfig,
  fullPlanFixture,
  makeExecuteContext,
  profileView,
} from './helpers.ts';

function firstPlan() {
  const result = plan(fullPlanFixture.manifest, profileView, fullEnvConfig);
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error('plan fixture must succeed');
  return result.value;
}

test('executeStep 只转发该权限所需凭据并生成结构化宿主操作', async () => {
  const host = new FakeHost();
  const adapterPlan = firstPlan();
  const pagesStep = adapterPlan.steps[0];
  const workerStep = adapterPlan.steps[1];
  const routeStep = adapterPlan.steps[2];
  assert.ok(pagesStep !== undefined && workerStep !== undefined && routeStep !== undefined);

  const pagesResult = await executeStep(pagesStep, makeExecuteContext(host, { timeoutMs: 1234 }));
  assert.equal(pagesResult.ok, true);
  assert.equal(pagesResult.status, 'succeeded');
  assert.equal(pagesResult.createdResource?.resourceId, 'pages:kaiwu-cockpit-static');
  assert.equal(pagesResult.createdResource?.deploymentIdLabel, DEPLOYMENT_ID);
  assert.equal(pagesResult.createdResource?.kind, 'pages');
  assert.equal(typeof pagesResult.externalId, 'string');
  assert.deepEqual(host.calls[0]?.operation, {
    kind: 'pages.deploy',
    deploymentId: DEPLOYMENT_ID,
    projectName: 'kaiwu-cockpit-static',
    directory: 'dist/static',
  });
  assert.deepEqual(host.calls[0]?.credentials, { CLOUDFLARE_API_TOKEN: credentials.CLOUDFLARE_API_TOKEN });
  assert.equal(Object.hasOwn(host.calls[0]?.credentials ?? {}, 'UNRELATED_TOKEN'), false);
  assert.equal(host.calls[0]?.timeoutMs, 1234);

  const workerResult = await executeStep(workerStep, makeExecuteContext(host));
  assert.equal(workerResult.ok, true);
  assert.deepEqual(host.calls[1]?.operation, {
    kind: 'worker.deploy',
    deploymentId: DEPLOYMENT_ID,
    workerName: 'kaiwu-cockpit-worker',
    entryPath: 'dist/worker/index.js',
  });
  assert.equal(workerResult.createdResource?.kind, 'worker');

  const routeResult = await executeStep(routeStep, makeExecuteContext(host));
  assert.equal(routeResult.ok, true);
  assert.deepEqual(host.calls[2]?.operation, {
    kind: 'route.write',
    deploymentId: DEPLOYMENT_ID,
    workerName: 'kaiwu-cockpit-worker',
    pattern: 'app.example.com/*',
  });
  assert.equal(routeResult.createdResource?.kind, 'route');

  const serialized = JSON.stringify([pagesResult, workerResult, routeResult]);
  assert.equal(serialized.includes(credentials.CLOUDFLARE_API_TOKEN), false, '执行结果不得泄漏凭据值');
  assert.equal(JSON.stringify(host.calls.map((call) => Object.keys(call.credentials))).includes('UNRELATED_TOKEN'), false);
});

test('步骤、上下文、操作与凭据非法时拒绝且不调用宿主', async () => {
  const host = new FakeHost();
  const adapterPlan = firstPlan();
  const pagesStep = adapterPlan.steps[0];
  assert.ok(pagesStep !== undefined);
  const base = makeExecuteContext(host);

  const invalidStep = await executeStep({ stepId: '', op: 'cf.pages.deploy' }, base);
  assert.equal(invalidStep.ok, false);
  assert.equal(invalidStep.code, 'ADAPTER_STEP_INVALID');

  const unknownOp = await executeStep({ stepId: 's1', op: 'cf.unknown' } as unknown as AdapterPlanStep, base);
  assert.equal(unknownOp.ok, false);
  assert.equal(unknownOp.code, 'UNKNOWN_PERMISSION');

  const invalidContext = await executeStep(pagesStep, { ...base, host: {} } as unknown as ExecuteStepContext);
  assert.equal(invalidContext.ok, false);
  assert.equal(invalidContext.code, 'ADAPTER_CONTEXT_INVALID');

  const missingCredential = await executeStep(pagesStep, makeExecuteContext(host, { credentials: {} }));
  assert.equal(missingCredential.ok, false);
  assert.equal(missingCredential.code, 'ADAPTER_CREDENTIAL_MISSING');

  const emptyCredential = await executeStep(pagesStep, makeExecuteContext(host, { credentials: { CLOUDFLARE_API_TOKEN: '' } }));
  assert.equal(emptyCredential.ok, false);
  assert.equal(emptyCredential.code, 'ADAPTER_CREDENTIAL_MISSING');

  const wrongResource = await executeStep(
    { ...pagesStep, resourceId: 'pages:other-project' },
    base,
  );
  assert.equal(wrongResource.ok, false);
  assert.equal(wrongResource.code, 'ADAPTER_STEP_RESOURCE_MISMATCH');

  const badEnv = await executeStep(pagesStep, makeExecuteContext(host, { envConfig: { artifactKinds: ['static-bundle'] } }));
  assert.equal(badEnv.ok, false);
  assert.equal(badEnv.code, 'ADAPTER_ENV_CONFIG_INVALID');

  const routeStep = adapterPlan.steps[2];
  assert.ok(routeStep !== undefined);
  const routeNotConfigured = await executeStep(
    { ...routeStep, resourceId: 'route:not-configured.example.com/*' },
    base,
  );
  assert.equal(routeNotConfigured.ok, false);
  assert.equal(routeNotConfigured.code, 'ADAPTER_STEP_RESOURCE_MISMATCH');

  assert.equal(host.calls.length, 0);
});

test('删除步骤必须携带与原 deploymentId 标签一致且匹配的资源', async () => {
  const host = new FakeHost();
  const base = makeExecuteContext(host);
  const deleteStep: AdapterPlanStep = { stepId: 'cleanup-1', op: 'cf.resource.delete', resourceId: 'worker:kaiwu-cockpit-worker' };

  const missingResource = await executeStep(deleteStep, base);
  assert.equal(missingResource.ok, false);
  assert.equal(missingResource.code, 'RESOURCE_NOT_OWNED_BY_DEPLOYMENT');

  const wrongLabel = await executeStep(deleteStep, makeExecuteContext(host, {
    resource: {
      resourceId: 'worker:kaiwu-cockpit-worker',
      kind: 'worker',
      deploymentIdLabel: 'dep_other',
    },
  }));
  assert.equal(wrongLabel.ok, false);
  assert.equal(wrongLabel.code, 'RESOURCE_NOT_OWNED_BY_DEPLOYMENT');

  const wrongKind = await executeStep(deleteStep, makeExecuteContext(host, {
    resource: {
      resourceId: 'worker:kaiwu-cockpit-worker',
      kind: 'pages',
      deploymentIdLabel: DEPLOYMENT_ID,
    },
  }));
  assert.equal(wrongKind.ok, false);
  assert.equal(wrongKind.code, 'RESOURCE_NOT_OWNED_BY_DEPLOYMENT');

  const malformed = await executeStep({ stepId: 'cleanup-x', op: 'cf.resource.delete', resourceId: 'database:main' }, base);
  assert.equal(malformed.ok, false);
  assert.equal(malformed.code, 'ADAPTER_STEP_RESOURCE_MISMATCH');

  assert.equal(host.calls.length, 0);

  const ok = await executeStep(deleteStep, makeExecuteContext(host, {
    resource: {
      resourceId: 'worker:kaiwu-cockpit-worker',
      kind: 'worker',
      deploymentIdLabel: DEPLOYMENT_ID,
    },
  }));
  assert.equal(ok.ok, true);
  assert.equal(ok.removedResourceId, 'worker:kaiwu-cockpit-worker');
  assert.deepEqual(host.calls[0]?.operation, {
    kind: 'worker.delete',
    deploymentId: DEPLOYMENT_ID,
    workerName: 'kaiwu-cockpit-worker',
  });
});

test('取消信号、宿主状态与异常映射为可恢复状态，并在失败消息中脱敏', async () => {
  const adapterPlan = firstPlan();
  const pagesStep = adapterPlan.steps[0];
  assert.ok(pagesStep !== undefined);
  const controller = new AbortController();
  controller.abort();
  const preAbortedHost = new FakeHost();
  const preAborted = await executeStep(pagesStep, makeExecuteContext(preAbortedHost, { signal: controller.signal }));
  assert.equal(preAborted.status, 'cancelled');
  assert.equal(preAborted.code, 'ADAPTER_CANCELLED');
  assert.equal(preAbortedHost.calls.length, 0);

  const cases: Array<{ name: string; outcome: CloudflareHostResult | Error; status: string; code: string }> = [
    { name: 'failed', outcome: { status: 'failed', message: `token=${credentials.CLOUDFLARE_API_TOKEN} failed`, retryable: true }, status: 'failed', code: 'ADAPTER_HOST_FAILED' },
    { name: 'unknown', outcome: { status: 'unknown' }, status: 'unknown', code: 'ADAPTER_HOST_OUTCOME_UNKNOWN' },
    { name: 'cancelled', outcome: { status: 'cancelled' }, status: 'cancelled', code: 'ADAPTER_CANCELLED' },
    { name: 'timed-out', outcome: { status: 'timed-out' }, status: 'timed-out', code: 'ADAPTER_TIMEOUT' },
    { name: 'AbortError', outcome: Object.assign(new Error('aborted'), { name: 'AbortError' }), status: 'cancelled', code: 'ADAPTER_CANCELLED' },
    { name: 'TimeoutError', outcome: Object.assign(new Error('timed out'), { name: 'TimeoutError' }), status: 'timed-out', code: 'ADAPTER_TIMEOUT' },
    { name: 'generic error', outcome: new Error(`boom ${credentials.CLOUDFLARE_API_TOKEN}`), status: 'failed', code: 'ADAPTER_HOST_ERROR' },
  ];
  for (const item of cases) {
    const host = new FakeHost([item.outcome]);
    const result = await executeStep(pagesStep, makeExecuteContext(host));
    assert.equal(result.ok, false, item.name);
    assert.equal(result.status, item.status, item.name);
    assert.equal(result.code, item.code, item.name);
    assert.equal(JSON.stringify(result).includes(credentials.CLOUDFLARE_API_TOKEN), false, `${item.name} 结果不得泄漏凭据`);
    if (result.message !== undefined) {
      assert.equal(result.message.includes(credentials.CLOUDFLARE_API_TOKEN), false, `${item.name} 消息必须脱敏`);
    }
  }

  const invalidHostResult = new FakeHost([
    (() => ({ status: 'bogus' })) as unknown as CloudflareHostResult,
  ]);
  const invalidResult = await executeStep(pagesStep, makeExecuteContext(invalidHostResult));
  assert.equal(invalidResult.ok, false);
  assert.equal(invalidResult.code, 'ADAPTER_HOST_INVALID_RESULT');
});