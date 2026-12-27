import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostCapabilityRegistry, bundledHostCapabilityRegistry } from '../src/index.ts';

test('bundled registry resolves all four registries and provides deterministic maps', () => {
  const registry = bundledHostCapabilityRegistry();
  assert.equal(registry.capabilityKeys.schema, 'kaiwu.capability-keys/1');
  assert.equal(registry.featureKeys.schema, 'kaiwu.feature-keys/1');
  assert.equal(registry.protocols.schema, 'kaiwu.protocol-registry/1');
  assert.equal(registry.securityConstraints.schema, 'kaiwu.security-constraint-registry/1');
  assert.equal(registry.keyByKey.get('storage.quotaBytes')?.subjects.includes('pool'), true);
  assert.equal(registry.constraintByName.get('hsts')?.valueType, 'string');
});

test('createHostCapabilityRegistry rejects schema-invalid sources', () => {
  const registry = bundledHostCapabilityRegistry();
  const result = createHostCapabilityRegistry({
    capabilityKeys: { schema: 'kaiwu.capability-keys/1', keys: [{ key: 'broken' }] },
    featureKeys: registry.featureKeys,
    protocols: registry.protocols,
    securityConstraints: registry.securityConstraints,
  });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'INVALID_CAPABILITY_KEYS_SCHEMA'), true);
});

test('createHostCapabilityRegistry rejects duplicate identifiers across registries', () => {
  const registry = bundledHostCapabilityRegistry();
  const dupFeatures = { schema: 'kaiwu.feature-keys/1', features: [...registry.featureKeys.features, registry.featureKeys.features[0]] };
  const result = createHostCapabilityRegistry({
    capabilityKeys: registry.capabilityKeys,
    featureKeys: dupFeatures,
    protocols: registry.protocols,
    securityConstraints: registry.securityConstraints,
  });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'DUPLICATE_FEATURE_ID'), true);
});