import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractAjv } from '../../test-utils/ajv.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const REPO = path.resolve(ROOT, '../../../../../');
const load = (relative: string): any => JSON.parse(fs.readFileSync(path.join(REPO, relative), 'utf8'));
const local = (relative: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
const schemaPaths = [
  'platform/public/contracts/project-model/schemas/common.schema.json',
  'platform/public/contracts/project-model/schemas/project.schema.json',
  'platform/public/contracts/project-model/schemas/workspace.schema.json',
  'platform/public/contracts/capability-contract/schemas/common.schema.json',
  'platform/public/contracts/capability-contract/schemas/capability-contract.schema.json',
  'platform/public/contracts/capability-contract/schemas/conformance-suite.schema.json',
  'platform/public/contracts/project-context-snapshot/schemas/project-context-snapshot.schema.json',
  'platform/public/contracts/execution-evidence/schemas/execution-target-reference.schema.json',
  'platform/public/contracts/execution-evidence/schemas/evidence-reference.schema.json',
  'platform/public/contracts/execution-evidence/schemas/conformance-result.schema.json',
];
const schemas = schemaPaths.map(load);
const ajv = createContractAjv();
for (const schema of schemas) ajv.addSchema(schema);

test('S03/S04/S12/S13 根 Schema 均通过 Draft 2020-12 meta-validation 并可编译', () => {
  for (const schema of schemas) {
    assert.equal(ajv.validateSchema(schema), true, schema.$id + ': ' + JSON.stringify(ajv.errors));
    assert.ok(ajv.getSchema(schema.$id), schema.$id + ' 未注册/编译');
  }
});

test('S03 Project 与 Workspace 最小正向 fixtures 通过', () => {
  assert.equal(ajv.getSchema('urn:kaiwu:schema:project:1')!(local('../fixtures/project.valid.json')), true);
  assert.equal(ajv.getSchema('urn:kaiwu:schema:workspace:1')!(local('../fixtures/workspace.valid.json')), true);
});

test('S04 Capability Contract 与 Conformance Suite 正向 fixtures 通过', () => {
  const cap = load('platform/public/contracts/capability-contract/fixtures/capability-contract.valid.json');
  const suite = load('platform/public/contracts/capability-contract/fixtures/conformance-suite.valid.json');
  assert.equal(ajv.getSchema('urn:kaiwu:schema:capability-contract:1')!(cap), true);
  assert.equal(ajv.getSchema('urn:kaiwu:schema:conformance-suite:1')!(suite), true);
});

test('S03/S04 结构 Schema 拒绝错误版本、UUID、额外字段、路径和行为枚举', () => {
  const project = local('../fixtures/project.valid.json');
  const validateProject = ajv.getSchema('urn:kaiwu:schema:project:1')!;
  assert.equal(validateProject({ ...project, schema: 'kaiwu.product/3' }), false);
  assert.equal(validateProject({ ...project, projectId: '018f47b2-8d31-4a2c-8f10-4d5a6b7c8d90' }), false);
  assert.equal(validateProject({ ...project, unknown: true }), false);
  const badPath = { ...project, locations: [{ locationId: 'src', kind: 'source', path: '../escape', required: true, include: ['**/*'], exclude: [] }] };
  assert.equal(validateProject(badPath), false);
  const capability = load('platform/public/contracts/capability-contract/fixtures/capability-contract.valid.json');
  capability.operations[0].mode = 'background-promise';
  assert.equal(ajv.getSchema('urn:kaiwu:schema:capability-contract:1')!(capability), false);
});

test('S12 Snapshot 正向与负向 fixtures 通过预期判定', () => {
  const validate = ajv.getSchema('urn:kaiwu:schema:project-context-snapshot:1')!;
  const good = load('platform/public/contracts/project-context-snapshot/fixtures/valid/task-scoped-snapshot.json');
  assert.equal(validate(good), true);
  assert.equal(validate(load('platform/public/contracts/project-context-snapshot/fixtures/invalid/snapshot-missing-task-scope.json')), false);
  assert.equal(validate(load('platform/public/contracts/project-context-snapshot/fixtures/invalid/snapshot-invalid-entry-owner.json')), false);
});

test('S13 Execution Target / Evidence / Conformance Result 正向与负向 fixtures 通过预期判定', () => {
  const target = ajv.getSchema('urn:kaiwu:schema:execution-target-reference:1')!;
  const evidence = ajv.getSchema('urn:kaiwu:schema:evidence-reference:1')!;
  const result = ajv.getSchema('urn:kaiwu:schema:conformance-result:1')!;
  assert.equal(target(load('platform/public/contracts/execution-evidence/fixtures/valid/execution-target-local.json')), true);
  assert.equal(evidence(load('platform/public/contracts/execution-evidence/fixtures/valid/evidence-conformance-passed.json')), true);
  assert.equal(result(load('platform/public/contracts/execution-evidence/fixtures/valid/conformance-result-passed.json')), true);
  assert.equal(target(load('platform/public/contracts/execution-evidence/fixtures/invalid/execution-target-missing-environment-digest.json')), false);
  assert.equal(evidence(load('platform/public/contracts/execution-evidence/fixtures/invalid/evidence-missing-commit.json')), false);
  assert.equal(evidence(load('platform/public/contracts/execution-evidence/fixtures/invalid/evidence-missing-artifact-digest.json')), false);
});
