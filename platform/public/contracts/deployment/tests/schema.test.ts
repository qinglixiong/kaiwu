import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type {
  CleanupPlan,
  DeploymentAuthorization,
  DeploymentManifest,
  ReleaseManifest,
} from '../src/index.ts';
import {
  appendDeploymentEvent,
  computeBindingDigest,
  computeCleanupPlanDigest,
  computeDeploymentManifestDigest,
  computeEventDigest,
  computeReleaseManifestDigest,
  computeStepPlanDigest,
  validateCleanupPlan,
  validateDeployAdapterDescriptor,
  validateDeploymentAuthorization,
  validateDeploymentManifest,
  validateReleaseManifest,
  verifyBindingDigest,
  verifyCleanupPlanDigest,
  verifyDeploymentManifestDigest,
  verifyEventDigest,
  verifyReleaseManifestDigest,
} from '../src/index.ts';
import {
  T0,
  T1,
  adapterRef,
  appendOk,
  authBoundDraft,
  createdResources,
  deploySteps,
  digest,
  errorCode,
  errorCodes,
  makeAdapter,
  makeCleanupAuthorization,
  makeCleanupPlan,
  makeDeployAuthorization,
  makeDeployRequestDraft,
  makeDeploymentManifest,
  makeReleaseManifest,
} from './helpers.ts';

function fixture(relative: string): unknown {
  return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8')) as unknown;
}

test('schema fixtures: valid manifests and adapter descriptor validate', () => {
  const release = validateReleaseManifest(fixture('../fixtures/valid/release-manifest.json'));
  assert.equal(release.ok, true, release.ok ? '' : JSON.stringify(release.diagnostics));
  const manifest = validateDeploymentManifest(fixture('../fixtures/valid/deployment-manifest.json'));
  assert.equal(manifest.ok, true, manifest.ok ? '' : JSON.stringify(manifest.diagnostics));
  const cleanup = validateCleanupPlan(fixture('../fixtures/valid/cleanup-plan.json'));
  assert.equal(cleanup.ok, true, cleanup.ok ? '' : JSON.stringify(cleanup.diagnostics));
  const adapter = validateDeployAdapterDescriptor(fixture('../fixtures/valid/adapter-descriptor.json'));
  assert.equal(adapter.ok, true, adapter.ok ? '' : JSON.stringify(adapter.diagnostics));
  const auth = validateDeploymentAuthorization(fixture('../fixtures/valid/deployment-authorization.json'), { now: T1 });
  assert.equal(auth.ok, true, auth.ok ? '' : JSON.stringify(auth.diagnostics));
});

test('schema fixtures: invalid fixtures fail with the declared contract code', () => {
  const expected: Array<[string, string]> = [
    ['release-digest-mismatch.json', 'RELEASE_DIGEST_MISMATCH'],
    ['deployment-manifest-digest-mismatch.json', 'MANIFEST_DIGEST_MISMATCH'],
    ['cleanup-plan-digest-mismatch.json', 'CLEANUP_PLAN_DIGEST_MISMATCH'],
    ['authorization-binding-digest-mismatch.json', 'AUTH_BINDING_MISMATCH'],
    ['authorization-cleanup-with-deploy-field.json', 'EVENT_FIELD_NOT_APPLICABLE'],
    ['adapter-missing-credential-coverage.json', 'CREDENTIAL_COVERAGE_MISSING'],
  ];
  for (const [file, code] of expected) {
    const value = fixture(`../fixtures/invalid/${file}`);
    let codes: string[] = [];
    if (file.startsWith('release')) codes = errorCodes(validateReleaseManifest(value));
    else if (file.startsWith('deployment-manifest')) codes = errorCodes(validateDeploymentManifest(value));
    else if (file.startsWith('cleanup')) codes = errorCodes(validateCleanupPlan(value));
    else if (file.startsWith('authorization')) codes = errorCodes(validateDeploymentAuthorization(value, { now: T1 }));
    else codes = errorCodes(validateDeployAdapterDescriptor(value));
    assert.ok(codes.includes(code), `${file} expected ${code}, got ${codes.join(',')}`);
  }
});

test('EV-10 / SM-23: business object digest excludes its own digest field and detects content tampering', () => {
  const release = makeReleaseManifest();
  assert.equal(verifyReleaseManifestDigest(release), true);
  assert.equal(computeReleaseManifestDigest(release), release.releaseDigest);
  const releaseTampered: ReleaseManifest = { ...release, artifacts: [{ ...release.artifacts[0]!, sizeBytes: 2048 }] };
  assert.equal(verifyReleaseManifestDigest(releaseTampered), false);
  assert.equal(errorCode(validateReleaseManifest(releaseTampered)), 'RELEASE_DIGEST_MISMATCH');

  const manifest = makeDeploymentManifest();
  assert.equal(verifyDeploymentManifestDigest(manifest), true);
  assert.equal(computeDeploymentManifestDigest(manifest), manifest.deploymentManifestDigest);
  const manifestTampered: DeploymentManifest = { ...manifest, environment: 'production' };
  assert.equal(verifyDeploymentManifestDigest(manifestTampered), false);
  assert.equal(errorCode(validateDeploymentManifest(manifestTampered)), 'MANIFEST_DIGEST_MISMATCH');

  const plan = makeCleanupPlan();
  assert.equal(verifyCleanupPlanDigest(plan), true);
  assert.equal(computeCleanupPlanDigest(plan), plan.cleanupPlanDigest);
  const planTampered: CleanupPlan = { ...plan, resources: [{ ...plan.resources[0]!, kind: 'database' }] };
  assert.equal(verifyCleanupPlanDigest(planTampered), false);
  assert.equal(errorCode(validateCleanupPlan(planTampered)), 'CLEANUP_PLAN_DIGEST_MISMATCH');

  const auth = makeDeployAuthorization();
  assert.equal(verifyBindingDigest(auth.binding), true);
  const bindingWithoutDigest = { ...auth.binding } as Record<string, unknown>;
  delete bindingWithoutDigest.bindingDigest;
  assert.equal(computeBindingDigest(bindingWithoutDigest), auth.binding.bindingDigest);

  const steps = deploySteps();
  assert.equal(computeStepPlanDigest(steps), digestOfSteps(steps));
  assert.notEqual(computeStepPlanDigest(steps), computeStepPlanDigest([...steps, { stepId: 's3', op: 'write' }]));
});

function digestOfSteps(steps: ReturnType<typeof deploySteps>): string {
  return computeStepPlanDigest(steps);
}

test('schema semantic: release host requirement unknown keys fail closed', () => {
  const withUnknownKey = makeReleaseManifest({
    hostRequirements: {
      resourceDemands: [{ key: 'compute.unknownKey', necessity: 'required', amount: 1, unit: 'count', mode: 'sustained', subject: 'deployment', scope: 'per-deployment' }],
      features: [],
      protocols: [],
      securityRequirements: [],
      securityAdvisories: [],
    },
  });
  assert.ok(errorCodes(validateReleaseManifest(withUnknownKey)).includes('RES_UNKNOWN_KEY'));

  const withUnknownFeature = makeReleaseManifest({
    hostRequirements: { resourceDemands: [], features: ['unknown-feature'], protocols: [], securityRequirements: [], securityAdvisories: [] },
  });
  assert.ok(errorCodes(validateReleaseManifest(withUnknownFeature)).includes('RES_UNKNOWN_FEATURE'));

  const withUnknownProtocol = makeReleaseManifest({
    hostRequirements: { resourceDemands: [], features: [], protocols: [{ protocol: 'grpc-unknown', minVersion: '1.0' }], securityRequirements: [], securityAdvisories: [] },
  });
  assert.ok(errorCodes(validateReleaseManifest(withUnknownProtocol)).includes('RES_UNKNOWN_PROTOCOL'));

  const withUnknownConstraint = makeReleaseManifest({
    hostRequirements: { resourceDemands: [], features: [], protocols: [], securityRequirements: [{ constraint: 'unknown-constraint', value: true }], securityAdvisories: [] },
  });
  assert.ok(errorCodes(validateReleaseManifest(withUnknownConstraint)).includes('RES_UNKNOWN_SECURITY_CONSTRAINT'));
});

test('cleanup plan ownership: resources must be subset of original createdResourceIds and tagged with deploymentId', () => {
  const plan = makeCleanupPlan({ resources: [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' }] });
  const original = {
    deploymentId: 'dep_1',
    terminalStatus: 'failed',
    terminalEventDigest: plan.cleanupOf.terminalEventDigest,
    deploymentManifestDigest: plan.cleanupOf.deploymentManifestDigest,
    createdResources: createdResources('dep_1', ['res-1']),
  };
  assert.equal(validateCleanupPlan(plan, { original }).ok, true);

  const extraResource = makeCleanupPlan({
    resources: [
      { resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' },
      { resourceId: 'res-2', kind: 'container', deploymentIdLabel: 'dep_1' },
    ],
  });
  const extraResult = validateCleanupPlan(extraResource, { original });
  assert.ok(errorCodes(extraResult).includes('RESOURCE_NOT_OWNED_BY_DEPLOYMENT'));

  const wrongLabel = makeCleanupPlan({
    resources: [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_other' }],
  });
  assert.ok(errorCodes(validateCleanupPlan(wrongLabel, { original })).includes('RESOURCE_NOT_OWNED_BY_DEPLOYMENT'));

  const notTerminal = validateCleanupPlan(plan, { original: { ...original, terminalStatus: 'started' } });
  assert.ok(errorCodes(notTerminal).includes('CLEANUP_NOT_AUTHORIZED'));

  const wrongTriple = validateCleanupPlan(plan, { original: { ...original, terminalEventDigest: digest('different') } });
  assert.ok(errorCodes(wrongTriple).includes('CLEANUP_OF_MISMATCH'));
});

test('adapter descriptor: duplicate permission ids and uncovered permissions are rejected', () => {
  const valid = makeAdapter();
  assert.equal(validateDeployAdapterDescriptor(valid).ok, true);

  const duplicate = makeAdapter({
    permissionCatalog: [
      { id: 'write', destructive: false, scope: 'deployment' },
      { id: 'write', destructive: false, scope: 'deployment' },
    ],
    credentialRequirements: [{ name: 'token', forPermissions: ['write'] }],
  });
  assert.ok(errorCodes(validateDeployAdapterDescriptor(duplicate)).includes('DUPLICATE_PERMISSION_ID'));

  const uncovered = makeAdapter({
    permissionCatalog: [
      { id: 'write', destructive: false, scope: 'deployment' },
      { id: 'delete', destructive: true, scope: 'resource' },
    ],
    credentialRequirements: [{ name: 'token', forPermissions: ['write'] }],
  });
  assert.ok(errorCodes(validateDeployAdapterDescriptor(uncovered)).includes('CREDENTIAL_COVERAGE_MISSING'));
});

test('authorization schema: cleanup binding rejects deployment fields and missing cleanupPlanDigest', () => {
  const auth = makeCleanupAuthorization();
  const withDeployField = JSON.parse(JSON.stringify(auth)) as DeploymentAuthorization;
  (withDeployField.binding as unknown as Record<string, unknown>).deploymentManifestDigest = digest('x');
  assert.equal(errorCode(validateDeploymentAuthorization(withDeployField, { now: T1 })), 'EVENT_FIELD_NOT_APPLICABLE');

  const missingPlanDigest = JSON.parse(JSON.stringify(auth)) as DeploymentAuthorization;
  delete (missingPlanDigest.binding as unknown as Record<string, unknown>).cleanupPlanDigest;
  assert.equal(errorCode(validateDeploymentAuthorization(missingPlanDigest, { now: T1 })), 'INVALID_SCHEMA');
});

test('rollback authorization binding requires rollbackOf; valid rollback binding validates', () => {
  const auth = makeDeployAuthorization({ kind: 'rollback', rollbackOf: 'dep_old' });
  assert.equal(auth.binding.kind, 'rollback');
  assert.equal(validateDeploymentAuthorization(auth, { now: T1 }).ok, true);

  const withoutRollbackOf = JSON.parse(JSON.stringify(auth)) as DeploymentAuthorization;
  delete (withoutRollbackOf.binding as unknown as Record<string, unknown>).rollbackOf;
  assert.equal(errorCode(validateDeploymentAuthorization(withoutRollbackOf, { now: T1 })), 'INVALID_SCHEMA');
});

test('event sealing helper: eventDigest covers envelope and data but excludes eventDigest itself', () => {
  const auth = makeDeployAuthorization();
  let events: ReturnType<typeof appendOk>['events'] = [];
  events = appendOk(appendDeploymentEvent(events, makeDeployRequestDraft(), { now: T0 })).events;
  events = appendOk(appendDeploymentEvent(events, authBoundDraft(auth, T1), { now: T1, authorization: auth })).events;
  const first = events[0]!;
  assert.equal(verifyEventDigest(first), true);
  const withoutDigest = { ...first } as Record<string, unknown>;
  delete withoutDigest.eventDigest;
  assert.equal(computeEventDigest(withoutDigest), first.eventDigest);
  const tampered = { ...first, data: { ...first.data, environment: 'production' } };
  assert.equal(verifyEventDigest(tampered), false);
  const changedPrev = { ...first, prevEventDigest: digest('different-prev') };
  assert.notEqual(computeEventDigest(changedPrev), first.eventDigest);
  assert.equal(adapterRef().assetId, 'cloud-adapter');
  assert.equal(T0 < T1, true);
});
