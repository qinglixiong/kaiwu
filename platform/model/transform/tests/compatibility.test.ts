import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessSchemaCompatibility, planModelTransformation } from '../index.ts';
import { loadPlatformModelGraph } from '../../context-slice/node.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('assessSchemaCompatibility distinguishes compatible / potentially-breaking / breaking / unknown with reasons', () => {
  const base = {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' }, note: { type: 'string', minLength: 1 } },
  };
  assert.equal(assessSchemaCompatibility(base, structuredClone(base)).level, 'compatible');
  assert.equal(
    assessSchemaCompatibility(base, { ...base, properties: { ...base.properties, extra: { type: 'string' } } }).level,
    'compatible',
    'adding optional property is compatible',
  );
  const reqAdded = assessSchemaCompatibility(base, { ...base, required: ['id', 'note'] });
  assert.equal(reqAdded.level, 'potentially-breaking');
  assert.ok(reqAdded.reasons.some((r) => r.includes('note')));
  assert.equal(
    assessSchemaCompatibility(base, { ...base, properties: { ...base.properties, note: { type: 'string', minLength: 5 } } }).level,
    'potentially-breaking',
  );
  const removed = assessSchemaCompatibility(base, { ...base, properties: { id: { type: 'string' } } });
  assert.equal(removed.level, 'breaking');
  assert.equal(assessSchemaCompatibility(base, { type: 'string' }).level, 'breaking');
  assert.equal(
    assessSchemaCompatibility({ type: 'string', enum: ['a', 'b'] }, { type: 'string', enum: ['a'] }).level,
    'breaking',
  );
  const complex = assessSchemaCompatibility(
    { oneOf: [{ type: 'string' }, { type: 'number' }] },
    { oneOf: [{ type: 'string' }, { type: 'integer' }] },
  );
  assert.equal(complex.level, 'unknown');
  assert.ok(complex.reasons.length > 0);
  // unknown 优先于局部 breaking：有复杂未判明结构时不冒充确定结论
  assert.equal(assessSchemaCompatibility({ oneOf: [{ type: 'string' }] }, { type: 'number' }).level, 'unknown');
});

test('planModelTransformation with schemaChange surfaces compatibility and only flips breaking on breaking level', () => {
  const graph = loadPlatformModelGraph(REPO_ROOT);
  const ok = planModelTransformation({
    graph,
    schemaChange: { previous: { type: 'object', properties: { a: { type: 'string' } } }, next: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } } },
  });
  assert.equal(ok.compatibility?.level, 'compatible');
  assert.equal(ok.breaking, false);

  const bad = planModelTransformation({
    graph,
    schemaChange: { previous: { type: 'object', properties: { a: { type: 'string' } } }, next: { type: 'object', properties: {} } },
  });
  assert.equal(bad.compatibility?.level, 'breaking');
  assert.equal(bad.breaking, true);

  const noSchemaChange = planModelTransformation({ graph });
  assert.equal(noSchemaChange.compatibility, undefined, 'omits compatibility field when schemaChange not supplied');
});
