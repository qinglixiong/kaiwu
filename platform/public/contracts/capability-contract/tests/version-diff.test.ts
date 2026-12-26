import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyContractDiff } from '../src/version-diff.ts';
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

test('完全相同的契约归类为 patch，且无变更原因', () => {
  const contract = loadContract('valid/capability-with-effects.json');
  const result = classifyContractDiff(contract, structuredClone(contract));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.classification, 'patch');
  assert.equal(result.value.advisory, true);
  assert.deepEqual(result.value.reasons, []);
  assert.equal(result.value.previousVersion, contract.contractVersion);
  assert.equal(result.value.nextVersion, contract.contractVersion);
});

test('仅 metadata 变化归类为 patch', () => {
  const next = mutate('valid/capability-stateless.json', (value) => {
    const metadata = value.metadata as { description?: string; title?: string };
    metadata.description = '更新后的描述文本。';
    value.contractVersion = '1.0.1';
  });
  const result = classifyContractDiff(loadContract('valid/capability-stateless.json'), next);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.classification, 'patch');
  assert.equal(result.value.reasons.some((reason) => reason.entity === 'metadata'), true);
  assert.equal(result.value.nextVersion, '1.0.1');
});

test('新增 operation 归类为 minor，删除 operation 归类为 major', () => {
  const added = mutate('valid/capability-with-effects.json', (value) => {
    const operations = value.operations as unknown[];
    const clone = structuredClone(operations[0]) as { id: string; conformanceCaseIds: string[] };
    clone.id = 'read-batch';
    clone.conformanceCaseIds = [];
    operations.push(clone);
  });
  const addedResult = classifyContractDiff(loadContract('valid/capability-with-effects.json'), added);
  assert.equal(addedResult.ok, true);
  if (!addedResult.ok) return;
  assert.equal(addedResult.value.classification, 'minor');
  const addReason = addedResult.value.reasons.find((reason) => reason.entity === 'operation');
  assert.equal(addReason?.change, 'added');
  assert.equal(addReason?.subject, 'read-batch');

  const removed = mutate('valid/capability-with-effects.json', (value) => {
    value.operations = [];
  });
  const removedResult = classifyContractDiff(loadContract('valid/capability-with-effects.json'), removed);
  assert.equal(removedResult.ok, true);
  if (!removedResult.ok) return;
  assert.equal(removedResult.value.classification, 'major');
  assert.equal(removedResult.value.reasons[0]?.classification, 'major');
  assert.equal(removedResult.value.reasons[0]?.change, 'removed');
});

test('error 的 retryable / stateChanged 变化归类为 major', () => {
  const next = mutate('valid/capability-with-effects.json', (value) => {
    const errors = value.errors as { retryable: boolean; stateChanged: string }[];
    errors[0]!.retryable = false;
    errors[0]!.stateChanged = 'possibly';
  });
  const result = classifyContractDiff(loadContract('valid/capability-with-effects.json'), next);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.classification, 'major');
  const errorReasons = result.value.reasons.filter((reason) => reason.entity === 'error');
  assert.equal(errorReasons.length >= 2, true);
});

test('新增 required port 为 major，新增 optional port 为 minor', () => {
  const requiredPort = mutate('valid/capability-with-effects.json', (value) => {
    const ports = value.ports as unknown[];
    ports.push({
      id: 'clock-port',
      purpose: '提供宿主时钟。',
      interfaceSchemaRef: '#/$defs/echoInput',
      required: true,
      failureModes: [],
      guarantees: [],
    });
  });
  const requiredResult = classifyContractDiff(loadContract('valid/capability-with-effects.json'), requiredPort);
  assert.equal(requiredResult.ok, true);
  if (!requiredResult.ok) return;
  assert.equal(requiredResult.value.classification, 'major');
  assert.equal(
    requiredResult.value.reasons.some((reason) => reason.entity === 'port' && reason.subject === 'clock-port' && reason.classification === 'major'),
    true,
  );

  const optionalPort = mutate('valid/capability-with-effects.json', (value) => {
    const ports = value.ports as unknown[];
    ports.push({
      id: 'trace-port',
      purpose: '可选链路追踪。',
      interfaceSchemaRef: '#/$defs/echoInput',
      required: false,
      failureModes: [],
      guarantees: [],
    });
  });
  const optionalResult = classifyContractDiff(loadContract('valid/capability-with-effects.json'), optionalPort);
  assert.equal(optionalResult.ok, true);
  if (!optionalResult.ok) return;
  assert.equal(optionalResult.value.classification, 'minor');
});

test('port 由可选升为必需、由必需降为可选分别 major / minor', () => {
  const tightened = mutate('valid/capability-with-effects.json', (value) => {
    const ports = value.ports as { required: boolean }[];
    ports[0]!.required = false;
  });
  const tightenedBase = classifyContractDiff(loadContract('valid/capability-with-effects.json'), tightened);
  assert.equal(tightenedBase.ok, true);
  if (!tightenedBase.ok) return;
  assert.equal(tightenedBase.value.classification, 'minor');

  const relaxed = classifyContractDiff(tightened, loadContract('valid/capability-with-effects.json'));
  assert.equal(relaxed.ok, true);
  if (!relaxed.ok) return;
  assert.equal(relaxed.value.classification, 'major');
});

test('状态机种类或 initial 变化归类为 major', () => {
  const next = mutate('valid/capability-stateful.json', (value) => {
    const stateModel = value.stateModel as { initial: string };
    stateModel.initial = 'open';
  });
  const result = classifyContractDiff(loadContract('valid/capability-stateful.json'), next);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.classification, 'major');
  assert.equal(result.value.reasons.some((reason) => reason.subject === 'initial'), true);
});

test('不同 capabilityId 直接失败（DIFF_CAPABILITY_MISMATCH）', () => {
  const result = classifyContractDiff(
    loadContract('valid/capability-stateless.json'),
    loadContract('valid/capability-stateful.json'),
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.diagnostics[0]?.code, 'DIFF_CAPABILITY_MISMATCH');
  assert.equal(result.diagnostics[0]?.severity, 'error');
});

test('reasons 按 major → minor → patch 排序，分类取最严一档', () => {
  const next = mutate('valid/capability-with-effects.json', (value) => {
    const metadata = value.metadata as { description?: string };
    metadata.description = '描述更新。';
    const operations = value.operations as unknown[];
    const extra = structuredClone(operations[0]) as { id: string; conformanceCaseIds: string[] };
    extra.id = 'read-stream';
    extra.conformanceCaseIds = [];
    operations.push(extra);
    const ports = value.ports as unknown[];
    ports.push({
      id: 'metering-port',
      purpose: '强制计量端口。',
      interfaceSchemaRef: '#/$defs/echoInput',
      required: true,
      failureModes: [],
      guarantees: [],
    });
  });
  const result = classifyContractDiff(loadContract('valid/capability-with-effects.json'), next);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const ranks = result.value.reasons.map((reason) => ({ patch: 0, minor: 1, major: 2 }[reason.classification]));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => b - a));
  assert.equal(result.value.classification, 'major');
});
