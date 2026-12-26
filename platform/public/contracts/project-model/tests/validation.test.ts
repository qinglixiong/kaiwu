import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProjectManifest } from '../src/core/parse.ts';
import { validateProjectManifest } from '../src/core/validate.ts';
import { readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

test('parseProjectManifest parses JSON without filesystem access', () => {
  const result = parseProjectManifest('{"schema":"kaiwu.project/1"}');
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value, { schema: 'kaiwu.project/1' });
});

test('parseProjectManifest returns a safe diagnostic for malformed JSON', () => {
  const result = parseProjectManifest('{"secret":"DO_NOT_LEAK"} trailing');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.diagnostics[0]?.code, 'INVALID_JSON');
    assert.equal(result.diagnostics[0]?.message.includes('DO_NOT_LEAK'), false);
    assert.equal('value' in result, false);
  }
});

test('validateProjectManifest accepts valid Project fixtures', () => {
  for (const fixture of ['project-minimal.json', 'project-multilingual.json']) {
    const value = readContractFixture(REPO, 'platform/public/contracts/project-model/fixtures/valid/' + fixture);
    const result = validateProjectManifest(value);
    assert.equal(result.ok, true, fixture);
    if (result.ok) assert.deepEqual(result.diagnostics, []);
  }
});

test('validateProjectManifest rejects invalid structures and returns all stable diagnostics', () => {
  const value = readContractFixture<Record<string, unknown>>(REPO, 'platform/public/contracts/project-model/fixtures/valid/project-minimal.json');
  const invalidValue = { ...value, name: 42, kind: 'invalid-kind', unexpected: true };
  const result = validateProjectManifest(invalidValue);
  const repeated = validateProjectManifest(invalidValue);
  assert.deepEqual(result, repeated);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.length >= 3);
    assert.ok(result.diagnostics.some((diagnostic) => diagnostic.pointer === '/name'));
    assert.ok(result.diagnostics.some((diagnostic) => diagnostic.pointer === '/kind'));
    assert.ok(result.diagnostics.some((diagnostic) => diagnostic.pointer === '/unexpected'));
    const sorted = [...result.diagnostics].sort((a, b) =>
      (a.pointer ?? '') < (b.pointer ?? '') ? -1 : (a.pointer ?? '') > (b.pointer ?? '') ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : a.message < b.message ? -1 : a.message > b.message ? 1 : 0);
    assert.deepEqual(result.diagnostics, sorted);
    assert.equal('value' in result, false);
  }
});
