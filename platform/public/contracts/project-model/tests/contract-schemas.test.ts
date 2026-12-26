import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SCHEMAS = path.join(ROOT, 'schemas');
const FIXTURES = path.join(ROOT, 'fixtures');
const load = (file: string): any => JSON.parse(fs.readFileSync(path.join(SCHEMAS, file), 'utf8'));
const fixture = (file: string): any => JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);

const cases = [
  ['project.schema.json', 'project.valid.json'],
  ['workspace.schema.json', 'workspace.valid.json'],
  ['capability-contract.schema.json', 'capability-contract.valid.json'],
  ['conformance-suite.schema.json', 'conformance-suite.valid.json'],
] as const;

test('所有规范 Schema 均通过 Draft 2020-12 元 Schema 校验并可编译', () => {
  for (const [schemaFile] of cases) {
    const schema = load(schemaFile);
    assert.equal(ajv.validateSchema(schema), true, schemaFile + ': ' + JSON.stringify(ajv.errors));
    assert.doesNotThrow(() => ajv.compile(schema), schemaFile);
  }
});

test('Project / Workspace / Capability / Conformance 正向 fixtures 全部通过', () => {
  for (const [schemaFile, fixtureFile] of cases) {
    const validate = ajv.compile(load(schemaFile));
    assert.equal(validate(fixture(fixtureFile)), true, schemaFile + ': ' + JSON.stringify(validate.errors));
  }
});

test('Project Manifest 拒绝旧 schema、错误 UUIDv7、额外字段和非 POSIX 路径', () => {
  const validate = ajv.compile(load('project.schema.json'));
  const base = fixture('project.valid.json');
  for (const invalid of [
    { ...base, schema: 'kaiwu.product/3' },
    { ...base, projectId: '018f47b2-8d31-4a2c-8f10-4d5a6b7c8d90' },
    { ...base, unexpected: true },
    { ...base, locations: [{ locationId: 'src', kind: 'source', path: '../outside', required: true, include: ['**/*'], exclude: [] }] },
  ]) assert.equal(validate(invalid), false);
});

test('Capability Contract 拒绝未声明字段、非法语义枚举和缺少幂等声明', () => {
  const validate = ajv.compile(load('capability-contract.schema.json'));
  const base = fixture('capability-contract.valid.json');
  assert.equal(validate({ ...base, runtimeImplementation: 'node' }), false);
  const badMode = structuredClone(base);
  badMode.operations[0].mode = 'background-promise';
  assert.equal(validate(badMode), false);
  const noIdempotency = structuredClone(base);
  delete noIdempotency.operations[0].idempotency;
  assert.equal(validate(noIdempotency), false);
});

test('Conformance Suite 必须使用结构化向量和显式、精确比较规则', () => {
  const validate = ajv.compile(load('conformance-suite.schema.json'));
  const base = fixture('conformance-suite.valid.json');
  assert.equal(validate(base), true);
  const bad = structuredClone(base);
  bad.cases[0].comparisonProfile.numericComparison = 'epsilon';
  assert.equal(validate(bad), false);
  const executable = structuredClone(base);
  executable.cases[0].assertion = '() => true';
  assert.equal(validate(executable), false);
});
