import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractRegistry, readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const registry = createContractRegistry(REPO);
const validate = registry.validate('urn:kaiwu:schema:project-context-snapshot:1');

test('task-scoped Project Context Snapshot 正向 fixture 通过', () => {
  assert.equal(validate(readContractFixture(REPO, 'platform/public/contracts/project-context-snapshot/fixtures/valid/task-scoped-snapshot.json')), true);
});

test('缺失 task scope 或错误 owner 的 Snapshot 反向 fixtures 被拒绝', () => {
  const missingTaskScope = readContractFixture<Record<string, unknown>>(
    REPO,
    'platform/public/contracts/project-context-snapshot/fixtures/valid/task-scoped-snapshot.json',
  );
  delete missingTaskScope.taskScopeRef;
  assert.equal(validate(missingTaskScope), false, 'missing taskScopeRef');

  const invalidOwner = readContractFixture(
    REPO,
    'platform/public/contracts/project-context-snapshot/fixtures/invalid/snapshot-invalid-entry-owner.json',
  );
  assert.equal(validate(invalidOwner), false, 'invalid entry owner');
});
