import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractRegistry, readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const registry = createContractRegistry(REPO);
const capability = registry.validate('urn:kaiwu:schema:capability-contract:1');
const suite = registry.validate('urn:kaiwu:schema:conformance-suite:1');

test('无状态、有状态、Effect/Port 能力契约和基础 Conformance Suite 正向 fixtures 均通过', () => {
  for (const file of [
    'capability-contract/fixtures/valid/capability-stateless.json',
    'capability-contract/fixtures/valid/capability-stateful.json',
    'capability-contract/fixtures/valid/capability-with-effects.json',
  ]) assert.equal(capability(readContractFixture(REPO, 'platform/public/contracts/' + file)), true, file);
  assert.equal(suite(readContractFixture(REPO, 'platform/public/contracts/capability-contract/fixtures/valid/conformance-suite-basic.json')), true);
});

test('Capability Contract 与 Conformance Suite 结构性反向 fixtures 均被拒绝', () => {
  for (const file of [
    'capability-contract/fixtures/invalid/capability-missing-version.json',
    'capability-contract/fixtures/invalid/capability-invalid-operation.json',
    'capability-contract/fixtures/invalid/capability-invalid-state-model.json',
    'capability-contract/fixtures/invalid/capability-invalid-effect-kind.json',
  ]) assert.equal(capability(readContractFixture(REPO, 'platform/public/contracts/' + file)), false, file);
  assert.equal(suite(readContractFixture(REPO, 'platform/public/contracts/capability-contract/fixtures/invalid/conformance-suite-invalid-case.json')), false, 'missing both output and error');
  assert.equal(suite(readContractFixture(REPO, 'platform/public/contracts/capability-contract/fixtures/invalid/conformance-suite-output-and-error.json')), false, 'output and error are mutually exclusive');
});
