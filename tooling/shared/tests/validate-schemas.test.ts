// I01 开发契约 Schema 校验器单测：4 份 Schema 自身合法性、子集关键字、CLI 与 fixtures 样例
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA_NAMES, DRAFT, SUPPORTED_KEYWORDS, loadSchema, validateSchemaDefinition,
  validate, useCaseBindingSchema, selfTest, runCi,
} from '../validate-schemas.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOLS = path.resolve(HERE, '..');
const CLI = path.join(TOOLS, 'validate-schemas.ts');
const FIXTURES = path.join(TOOLS, 'fixtures');

test('D08_port Schema（含开发者平台契约）均通过自身合法性校验且覆盖实际关键字', () => {
  assert.deepEqual(SCHEMA_NAMES, [
    'manifest', 'use-case', 'entity', 'policy',
    'kaiwu-project', 'asset', 'catalog', 'kaiwu-assets-lock', 'provenance',
    'repository-verification', 'project-registration', 'publication-decision',
    'workflow-identity', 'registration-intent-request', 'registration-intent-response',
    'registration-status', 'verification-attempt', 'catalog-sync', 'api-error',
    'github-installation-grant', 'repository-facts', 'webhook-delivery',
  ]);
  for (const name of SCHEMA_NAMES) {
    const schema = loadSchema(name);
    assert.equal(schema.$schema, DRAFT);
    assert.ok(schema.$id && schema.title);
    assert.equal(validateSchemaDefinition(schema).length, 0, `${name} Schema 自身非法`);
  }
  for (const k of ['type', 'required', 'properties', 'additionalProperties', 'items', 'const', 'enum', 'minItems', 'minProperties', 'minimum', 'pattern', 'minLength']) {
    assert.ok(SUPPORTED_KEYWORDS.has(k));
  }
});

test('validate 覆盖 4 份 Schema 实际用到的全部约束关键字', () => {
  const schema = {
    $schema: DRAFT, $id: 'test/subset', title: 'subset', type: 'object', additionalProperties: false,
    required: ['id', 'kind', 'count', 'label', 'map', 'items', 'flag'],
    properties: {
      id: { type: 'string', pattern: '^[a-z][a-z0-9]*(\\.[a-z0-9-]+)+$', minLength: 3 },
      kind: { enum: ['a', 'b'] },
      count: { type: 'integer', minimum: 1 },
      label: { const: 'kaiwu' },
      map: { type: 'object', minProperties: 1, additionalProperties: { type: 'number', minimum: 0 } },
      items: { type: 'array', minItems: 1, items: { type: 'string' } },
      flag: { type: 'boolean' },
    },
  };
  assert.equal(validateSchemaDefinition(schema).length, 0);
  const good = { id: 'order.create', kind: 'a', count: 2, label: 'kaiwu', map: { x: 1.5 }, items: ['ok'], flag: false };
  assert.deepEqual(validate(good, schema), []);
  const bad = [
    { ...good, extra: 1 }, { ...good, id: 'Order.create' }, { ...good, id: 'ab' },
    { ...good, kind: 'c' }, { ...good, count: 0 }, { ...good, count: 1.5 },
    { ...good, label: 'mit' }, { ...good, map: {} }, { ...good, map: { x: -1 } },
    { ...good, items: [] }, { ...good, items: [1] }, { ...good, flag: 'yes' },
  ];
  for (const inst of bad) assert.ok(validate(inst, schema).length > 0, `应拦截 ${JSON.stringify(inst)}`);
  const { id, ...rest } = good;
  assert.ok(validate(rest, schema).some((e) => e.includes('缺少必填字段 id')));
  assert.ok(validateSchemaDefinition({ ...schema, unsupported: true }).some((e) => e.includes('unsupported')));
  assert.ok(validateSchemaDefinition({ ...schema, properties: { x: { pattern: '[' } } }).length > 0);
});

test('fixtures/manifest.json 与 use-cases.json 符合契约且用例 id 一致', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'manifest.json'), 'utf8')) as { useCases: Array<{ id: string }> };
  const bindings = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'use-cases.json'), 'utf8')) as Array<{ id: string }>;
  assert.deepEqual(validate(manifest, loadSchema('manifest')), []);
  assert.equal(validateSchemaDefinition(useCaseBindingSchema(), '$', 'array').length, 0);
  assert.deepEqual(validate(bindings, useCaseBindingSchema()), []);
  assert.deepEqual(new Set(bindings.map((b) => b.id)), new Set(manifest.useCases.map((u) => u.id)));
  assert.equal(selfTest(), undefined);
  assert.equal(runCi(), true);
});

test('CLI --file/--schema、--self-test、--ci 与非法输入退出码', () => {
  const manifest = path.join(FIXTURES, 'manifest.json');
  const ok = spawnSync(process.execPath, [CLI, '--file', manifest, '--schema', 'manifest'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /符合 manifest\.schema\.json/);

  const st = spawnSync(process.execPath, [CLI, '--self-test'], { encoding: 'utf8' });
  assert.equal(st.status, 0, st.stderr);
  const ci = spawnSync(process.execPath, [CLI, '--ci'], { encoding: 'utf8' });
  assert.equal(ci.status, 0, ci.stderr);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-schema-'));
  try {
    const bad = path.join(tmp, 'bad.json');
    fs.writeFileSync(bad, JSON.stringify({ schemaVersion: 'other', deploymentTarget: 'G1' }));
    const r = spawnSync(process.execPath, [CLI, '--file', bad, '--schema', 'manifest'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /schemaVersion|不允许额外字段/);
    const unknown = spawnSync(process.execPath, [CLI, '--file', manifest, '--schema', '../entity'], { encoding: 'utf8' });
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /未知 Schema/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
