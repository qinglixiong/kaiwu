import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  validateDeployAdapterDescriptor,
} from '../../../../public/contracts/deployment/src/validate.ts';
import {
  validateHostCapabilityProfile,
  verifyHostCapabilityProfileDigest,
} from '../../../../public/contracts/host-capability/src/index.ts';
import { ADAPTER_DESCRIPTOR, RESERVED_REASON, executeStep, planCleanup, plan } from '../src/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (name: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')) as Record<string, unknown>;

test('descriptor 符合 kaiwu.deploy-adapter/1：hostKind 是本机进程，只接静态产物，不要任何凭据', () => {
  const result = validateDeployAdapterDescriptor(readJson('adapter.json'));
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.diagnostics));
  const descriptor = ADAPTER_DESCRIPTOR;
  assert.equal(descriptor.adapterId, 'deploy-adapter-node-host');
  assert.equal(descriptor.hostKind, 'node/host-process');
  assert.deepEqual(descriptor.acceptsArtifactKinds, ['static-bundle']);
  assert.deepEqual(descriptor.credentialRequirements.map((item) => item.name), ['KAIWU_NODE_HOST_DEPLOY_ROOT']);
  assert.equal(descriptor.supportsDryRun, true);
  assert.equal(descriptor.supportsCancel, false);
});

test('host-capability 画像合法且摘要与自身重算一致', () => {
  const profile = readJson('host-capability.json');
  const validation = validateHostCapabilityProfile(profile);
  assert.equal(validation.ok, true, validation.ok ? '' : JSON.stringify(validation.diagnostics));
  assert.equal(verifyHostCapabilityProfileDigest(profile), true);
  assert.equal(profile.measuredAt, null);
});

test('保留位被调用即抛错，不静默返回失败', () => {
  assert.throws(() => plan({} as never, null, { artifactKinds: ['static-bundle'] }), new RegExp(RESERVED_REASON.slice(0, 20)));
  assert.throws(() => planCleanup([]), /保留位/);
  assert.rejects(() => executeStep({ stepId: 's1', op: 'node.fs.write' }, { dryRun: true, deploymentRoot: '/tmp/x' }), /保留位/);
});
