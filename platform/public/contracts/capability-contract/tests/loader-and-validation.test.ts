import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeCapabilityContract } from '../src/analyze.ts';
import { parseCapabilityContract, parseConformanceSuite } from '../src/parse.ts';
import { validateCapabilityContract, validateConformanceSuite } from '../src/validate.ts';
import type { CapabilityContract, ConformanceSuite } from '../types/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../fixtures');

function readFixture(relativePath: string): string {
  return readFileSync(path.join(FIXTURES, relativePath), 'utf8');
}

function loadContract(relativePath: string): CapabilityContract {
  const parsed = parseCapabilityContract(readFixture(relativePath));
  assert.equal(parsed.ok, true, relativePath);
  if (!parsed.ok) throw new Error('unreachable');
  const validated = validateCapabilityContract(parsed.value);
  assert.equal(validated.ok, true, relativePath);
  if (!validated.ok) throw new Error('unreachable');
  return validated.value;
}

function loadSuite(relativePath: string): ConformanceSuite {
  const parsed = parseConformanceSuite(readFixture(relativePath));
  assert.equal(parsed.ok, true, relativePath);
  if (!parsed.ok) throw new Error('unreachable');
  const validated = validateConformanceSuite(parsed.value);
  assert.equal(validated.ok, true, relativePath);
  if (!validated.ok) throw new Error('unreachable');
  return validated.value;
}

const VALID_CONTRACTS = [
  'valid/capability-stateless.json',
  'valid/capability-stateful.json',
  'valid/capability-with-effects.json',
] as const;

test('parse 拒绝非法 JSON，且诊断不回显源文本', () => {
  const contract = parseCapabilityContract('{ "schema": ');
  assert.equal(contract.ok, false);
  if (contract.ok) return;
  assert.equal(contract.diagnostics.length, 1);
  assert.equal(contract.diagnostics[0]?.code, 'INVALID_CAPABILITY_JSON');
  assert.equal(contract.diagnostics[0]?.severity, 'error');
  assert.equal(contract.diagnostics[0]?.message.includes('schema'), false);

  const suite = parseConformanceSuite('not json at all');
  assert.equal(suite.ok, false);
  if (suite.ok) return;
  assert.equal(suite.diagnostics[0]?.code, 'INVALID_CONFORMANCE_SUITE_JSON');
  assert.equal(suite.diagnostics[0]?.message.includes('not json at all'), false);
});

test('parse → validate → analyze 对三份规范夹具全部通过', () => {
  for (const file of VALID_CONTRACTS) {
    const contract = loadContract(file);
    const analyzed = analyzeCapabilityContract(contract);
    assert.equal(analyzed.ok, true, `${file} 语义分析应通过：${JSON.stringify(analyzed.diagnostics)}`);
  }
});

test('三份规范夹具的索引与契约声明一致且已排序', () => {
  const stateless = loadContract('valid/capability-stateless.json');
  const statelessIndex = analyzeCapabilityContract(stateless);
  assert.equal(statelessIndex.ok, true);
  if (!statelessIndex.ok) return;
  assert.equal(statelessIndex.value.capabilityId, stateless.capabilityId);
  assert.equal(statelessIndex.value.contractVersion, stateless.contractVersion);
  assert.deepEqual(statelessIndex.value.operations, ['echo']);
  assert.deepEqual(statelessIndex.value.states, []);

  const stateful = loadContract('valid/capability-stateful.json');
  const statefulIndex = analyzeCapabilityContract(stateful);
  assert.equal(statefulIndex.ok, true);
  if (!statefulIndex.ok) return;
  assert.deepEqual(statefulIndex.value.states, ['closed', 'open']);
  assert.equal(statefulIndex.value.transitions.length, stateful.stateModel.kind === 'finite-state' ? stateful.stateModel.transitions.length : 0);
});

test('validate 拒绝 Invalid fixtures，并给出稳定排序的 pointer', () => {
  for (const file of [
    'invalid/capability-missing-version.json',
    'invalid/capability-invalid-operation.json',
    'invalid/capability-invalid-state-model.json',
    'invalid/capability-invalid-effect-kind.json',
  ]) {
    const parsed = parseCapabilityContract(readFixture(file));
    assert.equal(parsed.ok, true, file);
    if (!parsed.ok) return;
    const validated = validateCapabilityContract(parsed.value);
    assert.equal(validated.ok, false, file);
    if (validated.ok) return;
    assert.equal(validated.diagnostics.length > 0, true, file);
    for (const diagnostic of validated.diagnostics) {
      assert.equal(diagnostic.code, 'INVALID_CAPABILITY_SCHEMA');
      assert.equal(diagnostic.severity, 'error');
      assert.equal(typeof diagnostic.remediation, 'string');
    }
    const pointers = validated.diagnostics.map((diagnostic) => diagnostic.pointer ?? '');
    assert.deepEqual(pointers, [...pointers].sort());
  }
});

test('validate 同时报出多个结构错误（不在首个错误处中断）', () => {
  const parsed = parseCapabilityContract(readFixture('valid/capability-stateless.json'));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const broken = structuredClone(parsed.value) as Record<string, unknown>;
  delete broken.contractVersion;
  broken.unexpectedField = true;
  const validated = validateCapabilityContract(broken);
  assert.equal(validated.ok, false);
  if (validated.ok) return;
  assert.equal(validated.diagnostics.length >= 2, true);
  assert.equal(
    validated.diagnostics.some((diagnostic) => diagnostic.pointer === '/contractVersion'),
    true,
  );
});

test('Conformance Suite 的正向/反向夹具分别被接受与拒绝', () => {
  const suite = loadSuite('valid/conformance-suite-basic.json');
  assert.equal(suite.capabilityRef.capabilityId, 'kaiwu.example.echo');

  for (const file of [
    'invalid/conformance-suite-invalid-case.json',
    'invalid/conformance-suite-output-and-error.json',
  ]) {
    const parsed = parseConformanceSuite(readFixture(file));
    assert.equal(parsed.ok, true, file);
    if (!parsed.ok) return;
    const validated = validateConformanceSuite(parsed.value);
    assert.equal(validated.ok, false, file);
    if (validated.ok) return;
    assert.equal(validated.diagnostics[0]?.code, 'INVALID_CONFORMANCE_SUITE_SCHEMA');
  }
});
