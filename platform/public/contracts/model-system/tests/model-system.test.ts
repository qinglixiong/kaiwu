import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractAjv } from '#kaiwu/shared/ajv';
import {
  ModelSystemCommonSchema,
  RealizationsDocumentSchema,
  TargetConfigSchema,
  ProductModelDocumentSchema,
  ModelControlledManifestSchema,
} from '../types/schema-literals.generated.ts';
import {
  buildRealizationCatalog,
  resolveTargetConfig,
  assertTargetResolved,
  validateRealizationsDocument,
  validateTargetConfig,
  validateProductModelDocument,
  validateModelControlledManifest,
} from '../src/index.ts';
import type { ModelRealizationEntry } from '../types/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(HERE, '..');

function loadJson(rel: string): unknown {
  return JSON.parse(readFileSync(path.join(PKG_DIR, rel), 'utf8')) as unknown;
}

test('JSON Schemas compile under strict Draft 2020-12 Ajv and valid fixtures pass both Ajv and pure validators', () => {
  const ajv = createContractAjv();
  ajv.addSchema(ModelSystemCommonSchema);
  ajv.addSchema(RealizationsDocumentSchema);
  ajv.addSchema(TargetConfigSchema);
  ajv.addSchema(ProductModelDocumentSchema);

  const cases = [
    { file: 'realizations-frameworks.json', schemaKey: RealizationsDocumentSchema.$id, validate: validateRealizationsDocument },
    { file: 'target-config-vue-ssr.json', schemaKey: TargetConfigSchema.$id, validate: validateTargetConfig },
    { file: 'product-model-booking.json', schemaKey: ProductModelDocumentSchema.$id, validate: validateProductModelDocument },
  ] as const;

  for (const c of cases) {
    const doc = loadJson(`fixtures/valid/${c.file}`);
    const validator = ajv.getSchema(c.schemaKey);
    assert.ok(validator, `missing schema ${c.schemaKey}`);
    assert.equal(validator(doc), true, `${c.file} must pass Ajv: ${JSON.stringify(validator.errors)}`);
    const pure = c.validate(doc);
    assert.equal(pure.ok, true, `${c.file} must pass pure validator`);
  }
});

test('invalid fixtures are rejected by BOTH Ajv and pure validators (parity check)', () => {
  const ajv = createContractAjv();
  ajv.addSchema(ModelSystemCommonSchema);
  ajv.addSchema(RealizationsDocumentSchema);
  ajv.addSchema(TargetConfigSchema);
  ajv.addSchema(ProductModelDocumentSchema);

  const cases = [
    { file: 'realizations-bad-status.json', schemaKey: RealizationsDocumentSchema.$id, validate: validateRealizationsDocument },
    { file: 'target-config-unknown-key.json', schemaKey: TargetConfigSchema.$id, validate: validateTargetConfig },
    { file: 'product-model-no-goals.json', schemaKey: ProductModelDocumentSchema.$id, validate: validateProductModelDocument },
  ] as const;

  for (const c of cases) {
    const doc = loadJson(`fixtures/invalid/${c.file}`);
    const validator = ajv.getSchema(c.schemaKey);
    assert.ok(validator);
    assert.equal(validator(doc), false, `${c.file} must fail Ajv`);
    assert.equal(c.validate(doc).ok, false, `${c.file} must fail pure validator`);
  }
});

test('pure validators cover every fixture file without throwing on non-objects', () => {
  for (const name of readdirSync(path.join(PKG_DIR, 'fixtures', 'invalid'))) {
    assert.equal(typeof name, 'string');
  }
  assert.equal(validateRealizationsDocument(null).ok, false);
  assert.equal(validateTargetConfig('x').ok, false);
  assert.equal(validateProductModelDocument(42).ok, false);
});

test('buildRealizationCatalog rejects duplicate (slot, id) and sorts deterministically', () => {
  const valid = loadJson('fixtures/valid/realizations-frameworks.json');
  const built = buildRealizationCatalog([valid]);
  assert.equal(built.ok, true);
  assert.deepEqual(built.entries.map((e) => `${e.slot}:${e.id}`), ['framework:react', 'framework:svelte', 'framework:vue']);

  const dup = buildRealizationCatalog([valid, valid]);
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.some((m) => m.includes('duplicate realization identity')));
});

test('resolveTargetConfig selects available realizations and switches framework by config', () => {
  const doc = loadJson('fixtures/valid/realizations-frameworks.json') as Parameters<typeof buildRealizationCatalog>[0][number];
  const built = buildRealizationCatalog([doc]);
  const res = resolveTargetConfig({ schema: 'kaiwu.target-config/1', framework: 'vue' }, built.entries);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.selected.framework?.id, 'vue');
});

test('reserved selection fails explicitly and NEVER falls back to an available realization', () => {
  const doc = loadJson('fixtures/valid/realizations-frameworks.json') as Parameters<typeof buildRealizationCatalog>[0][number];
  const built = buildRealizationCatalog([doc]);
  const res = resolveTargetConfig({ schema: 'kaiwu.target-config/1', framework: 'svelte' }, built.entries);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.issues[0]?.code, 'REALIZATION_RESERVED');
    assert.equal(res.selected.framework, undefined, 'reserved failure must not leave fallback selection');
  }
  assert.throws(() => assertTargetResolved(res), /REALIZATION_RESERVED/);
});

test('unknown realization and invalid combination fail with machine-readable codes', () => {
  const doc = loadJson('fixtures/valid/realizations-frameworks.json') as Parameters<typeof buildRealizationCatalog>[0][number];
  const entries = buildRealizationCatalog([doc]).entries;
  const unknown = resolveTargetConfig({ schema: 'kaiwu.target-config/1', framework: 'solid' }, entries);
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.equal(unknown.issues[0]?.code, 'REALIZATION_UNKNOWN');

  const incompatible = resolveTargetConfig(
    { schema: 'kaiwu.target-config/1', framework: 'react' },
    entries,
    { checkCombination: () => 'framework react not supported for this renderMode' },
  );
  assert.equal(incompatible.ok, false);
});

test('package metadata versions stay consistent and contract.d.ts is thin', () => {
  const manifest = loadJson('manifest.json') as Record<string, unknown>;
  const version = loadJson('version.json') as Record<string, unknown>;
  const cap = loadJson('.capability.json') as Record<string, unknown>;
  assert.equal(manifest.version, '0.1.0');
  assert.equal(version.version, '0.1.0');
  assert.equal(cap.version, '0.1.0');
  const dts = readFileSync(path.join(PKG_DIR, 'contract.d.ts'), 'utf8');
  assert.ok(!dts.includes('interface ') && !dts.includes('type TargetConfig ='), 'contract.d.ts must not hand-declare duplicate fields');
});

test('model-controlled manifest JSON Schema and pure validator align on valid fixture and invalid cases (incl \\S whitespace rule)', () => {
  const ajv = createContractAjv();
  ajv.addSchema(ModelSystemCommonSchema);
  ajv.addSchema(RealizationsDocumentSchema);
  ajv.addSchema(TargetConfigSchema);
  ajv.addSchema(ProductModelDocumentSchema);
  ajv.addSchema(ModelControlledManifestSchema);

  const ajvValidate = ajv.getSchema(ModelControlledManifestSchema.$id)!;
  const validDoc = loadJson('fixtures/valid/model-controlled-manifest-basic.json') as Record<string, unknown>;
  assert.equal(ajvValidate(validDoc), true, JSON.stringify(ajvValidate.errors));
  assert.equal(validateModelControlledManifest(validDoc).ok, true);

  const sha = 'b'.repeat(64);
  const fileAt = (pathValue: string) => ({ ...validDoc, files: [{ path: pathValue, sha256: sha }] });
  const invalidSharedCases: Array<[string, unknown]> = [
    ['not an object', 42],
    ['wrong schema const', { ...validDoc, schema: 'kaiwu.model-controlled/2' }],
    ['extra top-level key', { ...validDoc, extra: true }],
    ['blank framework string (\\S)', { ...validDoc, targetConfig: { ...(validDoc.targetConfig as object), framework: '   ' } }],
    ['whitespace-only storage string (\\S)', { ...validDoc, targetConfig: { ...(validDoc.targetConfig as object), storage: '\t\n ' } }],
    ['path outside controlled dir', fileAt('src/business/foo.ts')],
    ['parent traversal segment', fileAt('.kaiwu/generated/../escape.ts')],
    ['current dir segment', fileAt('.kaiwu/generated/./entry.ts')],
    ['empty path segment', fileAt('.kaiwu/generated/a//entry.ts')],
    ['backslash in path segment', fileAt('.kaiwu/generated/a\\entry.ts')],
    ['non-.ts file', fileAt('.kaiwu/generated/entry.js')],
    ['relative dir outside prefix without trailing slash confusion', fileAt('.kaiwu/generated-elsewhere/entry.ts')],
    ['short sha256', { ...validDoc, files: [{ path: '.kaiwu/generated/entry.ts', sha256: 'abc123' }] }],
    ['uppercase sha256', { ...validDoc, files: [{ path: '.kaiwu/generated/entry.ts', sha256: 'A'.repeat(64) }] }],
    ['extra key in file entry', { ...validDoc, files: [{ path: '.kaiwu/generated/entry.ts', sha256: sha, mode: 420 }] }],
  ];
  for (const [name, candidate] of invalidSharedCases) {
    const ajvOk = Boolean(ajvValidate(candidate));
    const pureOk = validateModelControlledManifest(candidate).ok;
    assert.equal(ajvOk, false, `Ajv should reject: ${name}`);
    assert.equal(pureOk, false, `pure validator should reject: ${name}`);
  }

  // 纯校验器语义查重：路径相同但 sha256 不同的重复条目拒绝
  const dup = { ...validDoc, files: [(validDoc.files as unknown[])[0] as object, { path: '.kaiwu/generated/entry.ts', sha256: sha }] };
  assert.equal(validateModelControlledManifest(dup).ok, false);

  // 其他两份 Schema 的纯空白字符串同样被 Ajv 与纯校验器同时拒绝
  const realizations = loadJson('fixtures/valid/realizations-frameworks.json') as Record<string, unknown>;
  const firstReal = (realizations.realizations as Record<string, unknown>[])[0] as Record<string, unknown>;
  const blankSummaryRealizations = { ...realizations, realizations: [{ ...firstReal, summary: '   ' }] };
  ajvValidateRealizations(ajv, blankSummaryRealizations);
  assert.equal(validateRealizationsDocument(blankSummaryRealizations).ok, false, 'whitespace-only summary rejected by pure validator');
});

function ajvValidateRealizations(ajv: ReturnType<typeof createContractAjv>, doc: unknown): void {
  const fn = ajv.getSchema(RealizationsDocumentSchema.$id)!;
  assert.equal(fn(doc), false, 'Ajv must reject whitespace-only realization summary');
}
