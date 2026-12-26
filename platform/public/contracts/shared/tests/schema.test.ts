import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractRegistry, readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const registry = createContractRegistry(REPO);
const diagnostic = registry.validate('urn:kaiwu:schema:diagnostic:1');
const sourceReference = registry.validate('urn:kaiwu:schema:source-reference:1');

test('所有注册 Schema 均符合 Draft 2020-12 meta-schema', () => {
  for (const schema of registry.schemas) assert.equal(registry.ajv.validateSchema(schema), true, schema.$id);
});

test('Shared Diagnostic 与 SourceReference 正向 fixtures 通过', () => {
  assert.equal(diagnostic(readContractFixture(REPO, 'platform/public/contracts/shared/fixtures/valid/diagnostic.json')), true);
  assert.equal(sourceReference(readContractFixture(REPO, 'platform/public/contracts/shared/fixtures/valid/source-reference.json')), true);
});

test('Shared Diagnostic 与 SourceReference 反向 fixtures 被拒绝', () => {
  assert.equal(diagnostic(readContractFixture(REPO, 'platform/public/contracts/shared/fixtures/invalid/diagnostic-invalid-severity.json')), false);
  assert.equal(diagnostic(readContractFixture(REPO, 'platform/public/contracts/shared/fixtures/invalid/diagnostic-invalid-code.json')), false);
  assert.equal(sourceReference(readContractFixture(REPO, 'platform/public/contracts/shared/fixtures/invalid/source-reference-missing-revision-digest.json')), false);
});
