import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bundledHostCapabilityRegistry,
  validateCapabilityKeysCatalog,
  validateFeatureKeysRegistry,
  validateHostCapabilityProfile,
  validateProtocolRegistry,
  validateSecurityConstraintRegistry,
} from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE = path.resolve(HERE, '..');

function readJson(relative: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(PACKAGE, relative), 'utf8')) as unknown;
}

test('bundled capability-keys.json and registries pass their normative schemas', () => {
  const registry = bundledHostCapabilityRegistry();
  assert.equal(registry.keyByKey.size, 10);
  assert.equal(registry.featureById.has('websocket'), true);
  assert.equal(registry.protocolByName.get('http')?.versionScheme, 'major-minor');
  assert.equal(registry.constraintByName.get('tls-min')?.valueType, 'semver');
  assert.equal(validateCapabilityKeysCatalog(readJson('capability-keys.json')).ok, true);
  assert.equal(validateFeatureKeysRegistry(readJson('registries/feature-keys.json')).ok, true);
  assert.equal(validateProtocolRegistry(readJson('registries/protocol-registry.json')).ok, true);
  assert.equal(validateSecurityConstraintRegistry(readJson('registries/security-constraint-registry.json')).ok, true);
});

test('first-version catalog keeps the single replicas data model', () => {
  const registry = bundledHostCapabilityRegistry();
  assert.equal(registry.keyByKey.has('compute.replicas'), false);
  assert.equal(registry.keyByKey.has('instances.maxReplicas'), false);
  const maxReplicas = registry.keyByKey.get('compute.maxReplicas');
  assert.equal(maxReplicas?.providedOnly, true);
  assert.deepEqual(maxReplicas?.subjects, []);
  assert.deepEqual(maxReplicas?.demandModes, []);
  const cpu = registry.keyByKey.get('compute.cpuMillis');
  assert.equal(cpu?.metrics, 'additive-time');
  assert.equal(cpu?.acceptUnverifiedBasis, false);
});

test('valid profile fixtures pass schema validation and carry a verifiable digest', () => {
  const cloudflare = readJson('fixtures/valid/host-capability-cloudflare.json');
  const measured = readJson('fixtures/valid/host-capability-measured.json');
  assert.equal(validateHostCapabilityProfile(cloudflare).ok, true);
  assert.equal(validateHostCapabilityProfile(measured).ok, true);
});

test('invalid profile fixtures are rejected structurally', () => {
  const missingDocumentedFlag = validateHostCapabilityProfile(readJson('fixtures/invalid/host-capability-documented-without-flag.json'));
  assert.equal(missingDocumentedFlag.ok, false);
  assert.equal(missingDocumentedFlag.diagnostics.some((item) => item.code === 'INVALID_HOST_CAPABILITY_SCHEMA'), true);
  const badState = validateHostCapabilityProfile(readJson('fixtures/invalid/host-capability-bad-state.json'));
  assert.equal(badState.ok, false);
});

test('duplicate profile entries and duplicate catalog keys are rejected', () => {
  const profile = readJson('fixtures/valid/host-capability-measured.json') as Record<string, unknown>;
  const withDuplicates = {
    ...profile,
    provides: [
      { key: 'compute.cpuMillis', state: 'supported', value: 50, unit: 'ms', basis: 'measured' },
      { key: 'compute.cpuMillis', state: 'supported', value: 60, unit: 'ms', basis: 'measured' },
    ],
  };
  const duplicateProfile = validateHostCapabilityProfile(withDuplicates);
  assert.equal(duplicateProfile.ok, false);
  assert.equal(duplicateProfile.diagnostics.some((item) => item.code === 'DUPLICATE_PROVIDE_KEY'), true);

  const catalog = readJson('capability-keys.json') as { schema: string; keys: unknown[] };
  const duplicateCatalog = validateCapabilityKeysCatalog({ schema: catalog.schema, keys: [...catalog.keys, catalog.keys[0]] });
  assert.equal(duplicateCatalog.ok, false);
  assert.equal(duplicateCatalog.diagnostics.some((item) => item.code === 'DUPLICATE_CAPABILITY_KEY'), true);
});

test('providedOnly keys cannot declare demand subjects or demand modes', () => {
  const invalidCatalog = readJson('fixtures/invalid/capability-keys-provided-only-with-subjects.json');
  assert.equal(validateCapabilityKeysCatalog(invalidCatalog).ok, false);
});

test('schemas/versions.json registers every normative schema as current', () => {
  const versions = readJson('schemas/versions.json') as {
    schema: string;
    schemas: Array<{ id: string; status: string; schemaFile: string; since: string }>;
    statuses: string[];
  };
  assert.equal(versions.schema, 'kaiwu.schema-versions/1');
  assert.deepEqual(versions.statuses, ['current', 'deprecated', 'removed']);
  const expectedIds = [
    'kaiwu.host-capability/1',
    'kaiwu.capability-keys/1',
    'kaiwu.feature-keys/1',
    'kaiwu.protocol-registry/1',
    'kaiwu.security-constraint-registry/1',
  ];
  assert.deepEqual(versions.schemas.map((entry) => entry.id).sort(), [...expectedIds].sort());
  for (const entry of versions.schemas) {
    assert.equal(entry.status, 'current');
    assert.equal(fs.existsSync(path.join(PACKAGE, 'schemas', entry.schemaFile)), true, entry.schemaFile);
    const schema = JSON.parse(fs.readFileSync(path.join(PACKAGE, 'schemas', entry.schemaFile), 'utf8')) as { $id?: string };
    assert.equal(typeof schema.$id, 'string');
  }
});