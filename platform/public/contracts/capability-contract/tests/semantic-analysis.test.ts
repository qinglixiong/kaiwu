import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeCapabilityContract } from '../src/analyze.ts';
import { validateCapabilityContract } from '../src/validate.ts';
import type { CapabilityContract } from '../types/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../fixtures');

function loadContract(relativePath: string): CapabilityContract {
  const parsed = JSON.parse(readFileSync(path.join(FIXTURES, relativePath), 'utf8')) as unknown;
  const validated = validateCapabilityContract(parsed);
  assert.equal(validated.ok, true, relativePath);
  if (!validated.ok) throw new Error('unreachable');
  return validated.value;
}

function mutate(relativePath: string, change: (contract: Record<string, unknown>) => void): CapabilityContract {
  const clone = structuredClone(loadContract(relativePath)) as unknown as Record<string, unknown>;
  change(clone);
  return clone as unknown as CapabilityContract;
}

function codes(diagnostics: readonly { code: string }[]): string[] {
  return diagnostics.map((diagnostic) => diagnostic.code);
}

test('三份规范夹具语义分析均无 error', () => {
  for (const file of [
    'valid/capability-stateless.json',
    'valid/capability-stateful.json',
    'valid/capability-with-effects.json',
  ]) {
    const result = analyzeCapabilityContract(loadContract(file));
    assert.equal(result.ok, true, `${file}: ${JSON.stringify(result.diagnostics)}`);
    assert.deepEqual(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'), []);
  }
});

test('重复 ID 被逐类检出（operation / type / state / transition）', () => {
  const contract = mutate('valid/capability-stateful.json', (value) => {
    const operations = value.operations as unknown[];
    operations.push(structuredClone(operations[0]));
    const types = value.types as unknown[];
    types.push(structuredClone(types[0]));
    const stateModel = value.stateModel as { states: unknown[]; transitions: unknown[] };
    stateModel.states.push(structuredClone(stateModel.states[0]));
    stateModel.transitions.push(structuredClone(stateModel.transitions[0]));
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  const duplicated = codes(result.diagnostics).filter((code) => code === 'DUPLICATE_CONTRACT_ID');
  assert.equal(duplicated.length, 4);
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.pointer),
    [...result.diagnostics.map((diagnostic) => diagnostic.pointer)].sort(),
  );
  for (const diagnostic of result.diagnostics) assert.equal(typeof diagnostic.subjectRef, 'string');
});

test('悬空引用被逐类检出（error / effect / event / operation / state）', () => {
  const contract = mutate('valid/capability-with-effects.json', (value) => {
    const operations = value.operations as { errors: string[]; effects: string[] }[];
    operations[0]!.errors.push('NOT_DECLARED');
    operations[0]!.effects.push('not-declared-effect');
    const events = value.events as unknown[];
    events.push({
      id: 'upstream-refreshed',
      payloadSchemaRef: '#/$defs/echoOutput',
      delivery: 'at-least-once',
      ordering: 'unordered',
      occurredAt: 'producer',
      correlationRequired: false,
      causationRequired: false,
      producerOperationIds: ['not-declared-operation'],
      replay: 'not-replayable',
      classification: 'public',
    });
    const invariants = value.invariants as unknown[];
    invariants.push({
      id: 'state-scope',
      statement: '状态必须来自已声明集合。',
      scope: 'state',
      operationIds: [],
      stateIds: ['not-declared-state'],
      eventIds: [],
      verification: 'human-review',
      caseIds: [],
    });
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  const found = codes(result.diagnostics);
  for (const code of ['UNKNOWN_ERROR_REF', 'UNKNOWN_EFFECT_REF', 'UNKNOWN_OPERATION_REF', 'UNKNOWN_STATE_REF']) {
    assert.equal(found.includes(code), true, `缺少 ${code}：${found.join(', ')}`);
  }
});

test('transition 的 from/to/trigger/emittedEvents/effects 悬空引用被检出', () => {
  const contract = mutate('valid/capability-stateful.json', (value) => {
    const stateModel = value.stateModel as { transitions: Record<string, unknown>[] };
    const transition = stateModel.transitions[0]!;
    transition.from = 'unknown-from';
    transition.to = 'unknown-to';
    transition.trigger = { kind: 'event', id: 'unknown-event' };
    transition.emittedEvents = ['unknown-event'];
    transition.effects = ['unknown-effect'];
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  const found = codes(result.diagnostics);
  assert.equal(found.filter((code) => code === 'UNKNOWN_STATE_REF').length, 2);
  assert.equal(found.filter((code) => code === 'UNKNOWN_EVENT_REF').length, 2);
  assert.equal(found.includes('UNKNOWN_EFFECT_REF'), true);
});

test('initial 缺失报 error，不可达状态报 warning', () => {
  const missingInitial = mutate('valid/capability-stateful.json', (value) => {
    const stateModel = value.stateModel as { initial: string };
    stateModel.initial = 'missing-state';
  });
  const missingResult = analyzeCapabilityContract(missingInitial);
  assert.equal(missingResult.ok, false);
  const initial = missingResult.diagnostics.find((diagnostic) => diagnostic.code === 'UNKNOWN_STATE_REF' && diagnostic.pointer === '/stateModel/initial');
  assert.equal(initial?.severity, 'error');
  assert.equal(initial?.subjectRef, 'missing-state');

  const orphan = mutate('valid/capability-stateful.json', (value) => {
    const stateModel = value.stateModel as { states: unknown[] };
    stateModel.states.push({ id: 'orphan', terminal: true });
  });
  const orphanResult = analyzeCapabilityContract(orphan);
  assert.equal(orphanResult.ok, true, '不可达状态是 warning，不阻断');
  const unreachable = orphanResult.diagnostics.find((diagnostic) => diagnostic.code === 'UNREACHABLE_STATE');
  assert.equal(unreachable?.severity, 'warning');
  assert.equal(unreachable?.subjectRef, 'orphan');
  assert.equal(unreachable?.pointer, '/stateModel/states/2');
});

test('非包内 schemaRef（http/https）被拒绝', () => {
  const contract = mutate('valid/capability-stateless.json', (value) => {
    const operations = value.operations as { inputSchemaRef: string }[];
    operations[0]!.inputSchemaRef = 'https://example.com/schema.json#/input';
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'NON_LOCAL_SCHEMA_REF');
  assert.equal(diagnostic?.pointer, '/operations/0/inputSchemaRef');
  assert.equal(diagnostic?.subjectRef, 'https://example.com/schema.json#/input');
});

test('retryable 状态变化错误与非幂等副作用分别给出 warning', () => {
  const contract = mutate('valid/capability-with-effects.json', (value) => {
    const errors = value.errors as { stateChanged: string }[];
    errors[0]!.stateChanged = 'possibly';
    const operations = value.operations as { idempotency: Record<string, unknown> }[];
    operations[0]!.idempotency = { mode: 'none', duplicateRequest: 'reject' };
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, true, 'warning 不阻断分析');
  const found = codes(result.diagnostics);
  assert.equal(found.includes('RETRYABLE_STATE_CHANGING_ERROR'), true);
  assert.equal(found.includes('RETRYABLE_NON_IDEMPOTENT_EFFECT'), true);
  for (const diagnostic of result.diagnostics) assert.equal(diagnostic.subjectRef !== undefined, true);
});

test('invariant scope 缺少目标集合被报告', () => {
  const contract = mutate('valid/capability-stateless.json', (value) => {
    const invariants = value.invariants as unknown[];
    invariants.push({
      id: 'operation-scope-empty',
      statement: 'operation 级不变式必须点名 operation。',
      scope: 'operation',
      operationIds: [],
      stateIds: [],
      eventIds: [],
      verification: 'human-review',
      caseIds: [],
    });
  });
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  assert.equal(codes(result.diagnostics).includes('INVARIANT_SCOPE_WITHOUT_TARGET'), true);
});

test('portable + deterministic 与 clock/random 副作用冲突被报告', () => {
  const contract = mutate('valid/capability-with-effects.json', (value) => {
    const effects = value.effects as unknown[];
    effects.push({
      id: 'clock-read',
      kind: 'clock',
      access: 'read',
      scope: 'host',
      dataClassification: 'public',
      authorization: 'none',
      reversible: true,
      description: '读取宿主时钟。',
    });
  });
  const portability = (contract as unknown as { portability: { deterministic: boolean } }).portability;
  assert.equal(portability.deterministic, true);
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'PORTABILITY_DETERMINISM_CONFLICT');
  assert.equal(diagnostic?.pointer, '/portability/deterministic');
});

test('一次失败收集多条可恢复 diagnostics，结果深层冻结且不改输入', () => {
  const contract = mutate('valid/capability-stateful.json', (value) => {
    const operations = value.operations as { errors: string[]; effects: string[] }[];
    operations[0]!.errors.push('MISSING_A');
    operations[0]!.effects.push('missing-a');
    const types = value.types as { schemaRef: string }[];
    types[0]!.schemaRef = 'http://example.com/x.json';
  });
  const snapshot = JSON.stringify(contract);
  const result = analyzeCapabilityContract(contract);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.length >= 3, true);
  assert.equal(JSON.stringify(contract), snapshot);
  assert.equal(Object.isFrozen(result.diagnostics), false, 'diagnostics 数组本身可变，便于调用方拼接');

  const ok = analyzeCapabilityContract(loadContract('valid/capability-stateless.json'));
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(Object.isFrozen(ok.value), true);
  assert.equal(Object.isFrozen(ok.value.operations), true);
});
