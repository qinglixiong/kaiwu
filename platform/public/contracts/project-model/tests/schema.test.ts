import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractRegistry, readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const registry = createContractRegistry(REPO);
const project = registry.validate('urn:kaiwu:schema:project:1');
const workspace = registry.validate('urn:kaiwu:schema:workspace:1');

test('所有注册 Schema 均符合 Draft 2020-12 meta-schema', () => {
  for (const schema of registry.schemas) assert.equal(registry.ajv.validateSchema(schema), true, schema.$id);
});

test('Project 与 Workspace 的最小、多语言、同仓和多仓正向 fixtures 均通过', () => {
  for (const file of [
    'project-model/fixtures/valid/project-minimal.json',
    'project-model/fixtures/valid/project-multilingual.json',
  ]) assert.equal(project(readContractFixture(REPO, 'platform/public/contracts/' + file)), true, file);
  for (const file of [
    'project-model/fixtures/valid/workspace-monorepo.json',
    'project-model/fixtures/valid/workspace-multirepo.json',
  ]) assert.equal(workspace(readContractFixture(REPO, 'platform/public/contracts/' + file)), true, file);
});

test('Project 与 Workspace 的结构性反向 fixtures 均被拒绝', () => {
  for (const file of [
    'project-model/fixtures/invalid/project-missing-id.json',
    'project-model/fixtures/invalid/project-invalid-kind.json',
    'project-model/fixtures/invalid/project-unknown-property.json',
    'project-model/fixtures/invalid/project-invalid-source-policy.json',
  ]) assert.equal(project(readContractFixture(REPO, 'platform/public/contracts/' + file)), false, file);
  assert.equal(workspace(readContractFixture(REPO, 'platform/public/contracts/project-model/fixtures/invalid/workspace-invalid-member.json')), false);
});
