import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractRegistry, readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const registry = createContractRegistry(REPO);
const executionTarget = registry.validate('urn:kaiwu:schema:execution-target-reference:1');
const evidence = registry.validate('urn:kaiwu:schema:evidence-reference:1');
const result = registry.validate('urn:kaiwu:schema:conformance-result:1');

test('本地/远端 Execution Target、Conformance Evidence 和 Conformance Result 正向 fixtures 均通过', () => {
  for (const file of ['execution-target-local.json','execution-target-remote.json']) {
    assert.equal(executionTarget(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/valid/' + file)), true, file);
  }
  assert.equal(evidence(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/valid/evidence-conformance-passed.json')), true);
  assert.equal(evidence(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/valid/evidence-incomplete.json')), true);
  assert.equal(result(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/valid/conformance-result-passed.json')), true);
});

test('缺失 commit、digest 或 execution target digest 的 Evidence/Result 被拒绝', () => {
  for (const file of [
    'evidence-missing-commit.json',
    'evidence-missing-artifact-digest.json',
  ]) assert.equal(evidence(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/invalid/' + file)), false, file);
  assert.equal(executionTarget(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/invalid/execution-target-missing-environment-digest.json')), false);
  assert.equal(result(readContractFixture(REPO, 'platform/public/contracts/execution-evidence/fixtures/invalid/conformance-result-invalid-target.json')), false);
});
