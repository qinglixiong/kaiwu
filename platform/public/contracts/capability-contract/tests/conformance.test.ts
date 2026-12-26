import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateConformanceCase, validateSuiteAgainstContract } from '../src/conformance.ts';
import type { ConformanceCase } from '../src/conformance.ts';
import { validateCapabilityContract, validateConformanceSuite } from '../src/validate.ts';
import type { CapabilityContract, ConformanceSuite } from '../types/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../fixtures');

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES, relativePath), 'utf8')) as unknown;
}

function loadContract(relativePath: string): CapabilityContract {
  const validated = validateCapabilityContract(readJson(relativePath));
  assert.equal(validated.ok, true, relativePath);
  if (!validated.ok) throw new Error('unreachable');
  return validated.value;
}

function loadSuite(): ConformanceSuite {
  const validated = validateConformanceSuite(readJson('valid/conformance-suite-basic.json'));
  assert.equal(validated.ok, true);
  if (!validated.ok) throw new Error('unreachable');
  return validated.value;
}

function mutateSuite(change: (suite: Record<string, unknown>) => void): ConformanceSuite {
  const clone = structuredClone(loadSuite()) as unknown as Record<string, unknown>;
  change(clone);
  return clone as unknown as ConformanceSuite;
}

function firstCase(suite: ConformanceSuite): ConformanceCase {
  const testCase = suite.cases[0];
  assert.notEqual(testCase, undefined);
  return testCase as ConformanceCase;
}

const ECHO = 'valid/capability-stateless.json';

test('规范 suite 与对应 contract 匹配通过，并返回排序后的 caseIds', () => {
  const result = validateSuiteAgainstContract(loadContract(ECHO), loadSuite());
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  assert.deepEqual(result.value.caseIds, ['echo-ok']);
  assert.equal(result.value.capabilityId, 'kaiwu.example.echo');
  assert.equal(result.value.contractVersion, '1.0.0');
  assert.equal(Object.isFrozen(result.value), true);
});

test('capabilityId 或 contractVersion 不匹配分别报错', () => {
  const wrongCapability = validateSuiteAgainstContract(loadContract('valid/capability-stateful.json'), loadSuite());
  assert.equal(wrongCapability.ok, false);
  assert.equal(wrongCapability.diagnostics[0]?.code, 'SUITE_CAPABILITY_MISMATCH');
  assert.equal(wrongCapability.diagnostics[0]?.pointer, '/capabilityRef/capabilityId');

  const versionMismatch = mutateSuite((suite) => {
    (suite.capabilityRef as { contractVersion: string }).contractVersion = '2.0.0';
  });
  const result = validateSuiteAgainstContract(loadContract(ECHO), versionMismatch);
  assert.equal(result.ok, false);
  const codes = result.diagnostics.map((diagnostic) => diagnostic.code);
  assert.equal(codes.includes('SUITE_CONTRACT_VERSION_MISMATCH'), true);
});

test('未知 operation / error / state / event / effect 引用被逐项检出', () => {
  const suite = mutateSuite((value) => {
    const cases = value.cases as Record<string, unknown>[];
    const base = structuredClone(cases[0]!);
    base.caseId = 'echo-broken';
    base.operationRef = 'unknown-operation';
    (base.given as Record<string, unknown>).initialState = 'unknown-state';
    base.then = { errorCode: 'UNKNOWN_ERROR', finalState: 'unknown-final' };
    (base.then as Record<string, unknown>).emittedEvents = [{ id: 'unknown-event', payload: null }];
    (base.then as Record<string, unknown>).effectsObserved = ['unknown-effect'];
    cases.push(base);
  });
  const result = validateSuiteAgainstContract(loadContract(ECHO), suite);
  assert.equal(result.ok, false);
  const codes = result.diagnostics.map((diagnostic) => diagnostic.code);
  for (const code of [
    'UNKNOWN_OPERATION_REF',
    'UNEXPECTED_INITIAL_STATE',
    'UNKNOWN_ERROR_REF',
    'UNEXPECTED_FINAL_STATE',
    'UNKNOWN_EVENT_REF',
    'UNKNOWN_EFFECT_REF',
  ]) {
    assert.equal(codes.includes(code), true, `${code} 缺失：${codes.join(', ')}`);
  }
});

test('重复 caseId 与 contract 侧引用未知 case 均被检出', () => {
  const duplicate = mutateSuite((value) => {
    const cases = value.cases as Record<string, unknown>[];
    cases.push(structuredClone(cases[0]!));
  });
  const duplicateResult = validateSuiteAgainstContract(loadContract(ECHO), duplicate);
  assert.equal(duplicateResult.ok, false);
  assert.equal(
    duplicateResult.diagnostics.some((diagnostic) => diagnostic.code === 'DUPLICATE_CONFORMANCE_CASE_ID'),
    true,
  );

  const orphanReference = mutateSuite((value) => {
    const cases = value.cases as { caseId: string }[];
    cases[0]!.caseId = 'echo-renamed';
  });
  const orphanResult = validateSuiteAgainstContract(loadContract(ECHO), orphanReference);
  assert.equal(orphanResult.ok, false);
  assert.equal(
    orphanResult.diagnostics.some((diagnostic) => diagnostic.code === 'UNKNOWN_CONFORMANCE_CASE'),
    true,
  );
});

test('evaluateConformanceCase 通过：输出与事件完全一致', () => {
  const testCase = firstCase(loadSuite());
  const result = evaluateConformanceCase(testCase, { output: { value: 'hello' } });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  assert.equal(result.value.passed, true);
  assert.equal(result.value.caseId, 'echo-ok');
  assert.equal(result.value.operationRef, 'echo');
});

test('evaluateConformanceCase 检出输出差异并给出首个差异 pointer', () => {
  const testCase = firstCase(loadSuite());
  const result = evaluateConformanceCase(testCase, { output: { value: 'goodbye' } });
  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'CONFORMANCE_OUTPUT_MISMATCH');
  assert.equal(diagnostic?.pointer, '/then/output/value');

  const extraMember = evaluateConformanceCase(testCase, { output: { value: 'hello', extra: true } });
  assert.equal(extraMember.ok, false);
  assert.equal(extraMember.diagnostics[0]?.pointer, '/then/output');
});

test('evaluateConformanceCase 区分缺失成员与 null', () => {
  const testCase = firstCase(loadSuite());
  const withNull = evaluateConformanceCase(testCase, { output: { value: null } });
  assert.equal(withNull.ok, false);
  assert.equal(withNull.diagnostics[0]?.code, 'CONFORMANCE_OUTPUT_MISMATCH');
});

test('期望错误但实际成功、期望成功但实际错误均被检出', () => {
  const errorCase = structuredClone(firstCase(loadSuite())) as unknown as Record<string, unknown>;
  errorCase.then = { errorCode: 'BOOM' };
  const asError = errorCase as unknown as ConformanceCase;

  const passed = evaluateConformanceCase(asError, { errorCode: 'BOOM' });
  assert.equal(passed.ok, true, JSON.stringify(passed.diagnostics));

  const wrongCode = evaluateConformanceCase(asError, { errorCode: 'OTHER' });
  assert.equal(wrongCode.ok, false);
  assert.equal(wrongCode.diagnostics[0]?.code, 'CONFORMANCE_ERROR_CODE_MISMATCH');

  const unexpectedOutput = evaluateConformanceCase(asError, { errorCode: 'BOOM', output: { value: 'x' } });
  assert.equal(unexpectedOutput.ok, false);
  assert.equal(unexpectedOutput.diagnostics[0]?.code, 'CONFORMANCE_UNEXPECTED_OUTPUT');

  const expectedSuccess = evaluateConformanceCase(firstCase(loadSuite()), { errorCode: 'BOOM' });
  assert.equal(expectedSuccess.ok, false);
  assert.equal(expectedSuccess.diagnostics[0]?.code, 'CONFORMANCE_ERROR_CODE_MISMATCH');
});

test('events / payload / effects / finalState 差异分别被检出', () => {
  const richCase = structuredClone(firstCase(loadSuite())) as unknown as Record<string, unknown>;
  richCase.then = {
    output: { value: 'hello' },
    finalState: 'open',
    emittedEvents: [{ id: 'session-opened', payload: { value: 'hello' } }],
    effectsObserved: ['network-read'],
  };
  const testCase = richCase as unknown as ConformanceCase;

  const passed = evaluateConformanceCase(testCase, {
    output: { value: 'hello' },
    finalState: 'open',
    emittedEvents: [{ id: 'session-opened', payload: { value: 'hello' } }],
    effectsObserved: ['network-read'],
  });
  assert.equal(passed.ok, true, JSON.stringify(passed.diagnostics));

  const missingEvent = evaluateConformanceCase(testCase, {
    output: { value: 'hello' },
    finalState: 'open',
    emittedEvents: [],
    effectsObserved: ['network-read'],
  });
  assert.equal(missingEvent.ok, false);
  assert.equal(missingEvent.diagnostics.some((item) => item.code === 'CONFORMANCE_EVENTS_MISMATCH'), true);

  const payloadDiff = evaluateConformanceCase(testCase, {
    output: { value: 'hello' },
    finalState: 'open',
    emittedEvents: [{ id: 'session-opened', payload: { value: 'goodbye' } }],
    effectsObserved: ['network-read'],
  });
  assert.equal(payloadDiff.ok, false);
  assert.equal(payloadDiff.diagnostics[0]?.code, 'CONFORMANCE_EVENT_PAYLOAD_MISMATCH');

  const effectsDiff = evaluateConformanceCase(testCase, {
    output: { value: 'hello' },
    finalState: 'open',
    emittedEvents: [{ id: 'session-opened', payload: { value: 'hello' } }],
    effectsObserved: [],
  });
  assert.equal(effectsDiff.ok, false);
  assert.equal(effectsDiff.diagnostics.some((item) => item.code === 'CONFORMANCE_EFFECTS_MISMATCH'), true);

  const stateDiff = evaluateConformanceCase(testCase, {
    output: { value: 'hello' },
    finalState: 'closed',
    emittedEvents: [{ id: 'session-opened', payload: { value: 'hello' } }],
    effectsObserved: ['network-read'],
  });
  assert.equal(stateDiff.ok, false);
  assert.equal(stateDiff.diagnostics.some((item) => item.code === 'CONFORMANCE_FINAL_STATE_MISMATCH'), true);
});
