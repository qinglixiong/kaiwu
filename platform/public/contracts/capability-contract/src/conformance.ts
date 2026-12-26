import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { CapabilityContract, ConformanceSuite } from '../types/index.js';
import { finiteStateModel } from './schema-types.ts';
import type {
  CapabilityEvent,
  CapabilityInvariant,
  CapabilityOperation,
  CapabilityState,
} from './schema-types.ts';

export type ConformanceCase = ConformanceSuite['cases'][number];
export type ConformanceThen = ConformanceCase['then'];

/** Data-only actual result produced by an S13 isolated runner; never executable assertions. */
export interface ConformanceActualResult {
  readonly output?: unknown;
  readonly errorCode?: string;
  readonly finalState?: string;
  readonly emittedEvents?: readonly { readonly id: string; readonly payload: unknown }[];
  readonly effectsObserved?: readonly string[];
}

export interface ConformanceSuiteValidation {
  readonly capabilityId: string;
  readonly contractVersion: string;
  readonly suiteId: string;
  readonly suiteVersion: string;
  readonly caseIds: readonly string[];
}

export interface ConformanceCaseEvaluation {
  readonly caseId: string;
  readonly operationRef: string;
  readonly passed: boolean;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function describe(value: unknown): string {
  const text = JSON.stringify(value);
  if (text === undefined) return String(value);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/**
 * Compare two JSON values under the declared comparison profile: object key order ignored, array
 * order preserved, numbers compared exactly, and an absent member kept distinct from `null`.
 * Returns the pointer of the first difference, or undefined when the values match.
 */
function firstDifference(expected: unknown, actual: unknown, pointer: string): string | undefined {
  if (expected === actual) return undefined;
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual)) return pointer;
    if (expected.length !== actual.length) return `${pointer}/length`;
    for (let index = 0; index < expected.length; index += 1) {
      const diff = firstDifference(expected[index], actual[index], `${pointer}/${index}`);
      if (diff !== undefined) return diff;
    }
    return undefined;
  }
  if (typeof expected === 'object' && expected !== null && typeof actual === 'object' && actual !== null) {
    const expectedKeys = Object.keys(expected as Record<string, unknown>).sort(compareText);
    const actualKeys = Object.keys(actual as Record<string, unknown>).sort(compareText);
    if (expectedKeys.join('\u0000') !== actualKeys.join('\u0000')) return pointer;
    for (const key of expectedKeys) {
      const diff = firstDifference(
        (expected as Record<string, unknown>)[key],
        (actual as Record<string, unknown>)[key],
        `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
      );
      if (diff !== undefined) return diff;
    }
    return undefined;
  }
  return pointer;
}

/**
 * Validate a Conformance Suite against its Capability Contract: version identity, case uniqueness and
 * every data-only reference (operation, state, error, event, effect, referenced case id).
 */
export function validateSuiteAgainstContract(
  contract: CapabilityContract,
  suite: ConformanceSuite,
): Result<ConformanceSuiteValidation> {
  const diagnostics: Diagnostic[] = [];
  const add = (code: string, pointer: string, message: string, subjectRef?: string): void => {
    diagnostics.push({
      code,
      severity: 'error',
      pointer,
      message,
      ...(subjectRef === undefined ? {} : { subjectRef }),
    });
  };

  if (suite.capabilityRef.capabilityId !== contract.capabilityId) {
    add('SUITE_CAPABILITY_MISMATCH', '/capabilityRef/capabilityId',
      `suite 绑定 ${suite.capabilityRef.capabilityId}，contract 为 ${contract.capabilityId}。`);
  }
  if (suite.capabilityRef.contractVersion !== contract.contractVersion) {
    add('SUITE_CONTRACT_VERSION_MISMATCH', '/capabilityRef/contractVersion',
      `suite 绑定契约版本 ${suite.capabilityRef.contractVersion}，contract 为 ${contract.contractVersion}。`);
  }

  const operationIds = new Set(contract.operations.map((item: CapabilityOperation) => item.id));
  const eventIds = new Set(contract.events.map((item: CapabilityEvent) => item.id));
  const errorCodes = new Set(contract.errors.map((item: CapabilityContract['errors'][number]) => item.code));
  const effectIds = new Set(contract.effects.map((item: CapabilityContract['effects'][number]) => item.id));
  const model = finiteStateModel(contract.stateModel);
  const stateIds = new Set((model?.states ?? []).map((item: CapabilityState) => item.id));
  const finiteState = model !== undefined;

  const caseIds = new Set<string>();
  suite.cases.forEach((testCase: ConformanceCase, index: number) => {
    const base = `/cases/${index}`;
    if (caseIds.has(testCase.caseId)) {
      add('DUPLICATE_CONFORMANCE_CASE_ID', `${base}/caseId`, `重复的 caseId：${testCase.caseId}`, testCase.caseId);
    } else {
      caseIds.add(testCase.caseId);
    }

    if (!operationIds.has(testCase.operationRef)) {
      add('UNKNOWN_OPERATION_REF', `${base}/operationRef`, `case 引用了未定义的 operation：${testCase.operationRef}`, testCase.operationRef);
    }
    if (testCase.given.initialState !== undefined) {
      if (!finiteState) {
        add('UNEXPECTED_INITIAL_STATE', `${base}/given/initialState`, 'contract 的 stateModel.kind 为 none，但 case 声明了 initialState。', testCase.given.initialState);
      } else if (!stateIds.has(testCase.given.initialState)) {
        add('UNKNOWN_STATE_REF', `${base}/given/initialState`, `case 引用了未定义的 state：${testCase.given.initialState}`, testCase.given.initialState);
      }
    }
    if (testCase.then.errorCode !== undefined && !errorCodes.has(testCase.then.errorCode)) {
      add('UNKNOWN_ERROR_REF', `${base}/then/errorCode`, `case 引用了未定义的 error：${testCase.then.errorCode}`, testCase.then.errorCode);
    }
    if (testCase.then.finalState !== undefined) {
      if (!finiteState) {
        add('UNEXPECTED_FINAL_STATE', `${base}/then/finalState`, 'contract 的 stateModel.kind 为 none，但 case 声明了 finalState。', testCase.then.finalState);
      } else if (!stateIds.has(testCase.then.finalState)) {
        add('UNKNOWN_STATE_REF', `${base}/then/finalState`, `case 引用了未定义的 state：${testCase.then.finalState}`, testCase.then.finalState);
      }
    }
    (testCase.then.emittedEvents ?? []).forEach((event: { readonly id: string }, eventIndex: number) => {
      if (!eventIds.has(event.id)) {
        add('UNKNOWN_EVENT_REF', `${base}/then/emittedEvents/${eventIndex}/id`, `case 引用了未定义的 event：${event.id}`, event.id);
      }
    });
    (testCase.then.effectsObserved ?? []).forEach((effectId: string, effectIndex: number) => {
      if (!effectIds.has(effectId)) {
        add('UNKNOWN_EFFECT_REF', `${base}/then/effectsObserved/${effectIndex}`, `case 引用了未定义的 effect：${effectId}`, effectId);
      }
    });
  });

  contract.operations.forEach((operation: CapabilityOperation, index: number) => {
    operation.conformanceCaseIds.forEach((caseId: string, caseIndex: number) => {
      if (!caseIds.has(caseId)) {
        add('UNKNOWN_CONFORMANCE_CASE', `/operations/${index}/conformanceCaseIds/${caseIndex}`, `operation ${operation.id} 引用了 suite 中不存在的 case：${caseId}`, caseId);
      }
    });
  });
  contract.invariants.forEach((invariant: CapabilityInvariant, index: number) => {
    invariant.caseIds.forEach((caseId: string, caseIndex: number) => {
      if (!caseIds.has(caseId)) {
        add('UNKNOWN_CONFORMANCE_CASE', `/invariants/${index}/caseIds/${caseIndex}`, `invariant ${invariant.id} 引用了 suite 中不存在的 case：${caseId}`, caseId);
      }
    });
  });

  const sorted = sortDiagnostics(diagnostics);
  if (sorted.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sorted };
  }

  return {
    ok: true,
    value: deepFreeze({
      capabilityId: contract.capabilityId,
      contractVersion: contract.contractVersion,
      suiteId: suite.suiteId,
      suiteVersion: suite.suiteVersion,
      caseIds: [...caseIds].sort(compareText),
    } satisfies ConformanceSuiteValidation),
    diagnostics: sorted,
  };
}

/**
 * Compare an expected conformance case against a data-only actual result using the case's declared
 * comparison profile. No code is executed and no fixture, network or filesystem access happens here.
 */
export function evaluateConformanceCase(
  expected: ConformanceCase,
  actual: ConformanceActualResult,
): Result<ConformanceCaseEvaluation> {
  const diagnostics: Diagnostic[] = [];
  const add = (code: string, pointer: string, message: string): void => {
    diagnostics.push({ code, severity: 'error', pointer, message });
  };

  const expectsError = expected.then.errorCode !== undefined;
  if (expectsError) {
    if (actual.errorCode !== expected.then.errorCode) {
      add('CONFORMANCE_ERROR_CODE_MISMATCH', '/then/errorCode',
        `期望错误 ${expected.then.errorCode}，实际为 ${actual.errorCode ?? '未返回错误'}。`);
    }
    if (actual.output !== undefined && expected.then.output === undefined) {
      add('CONFORMANCE_UNEXPECTED_OUTPUT', '/then/output', 'case 期望错误，但实际结果同时返回了 output。');
    }
  } else if (actual.errorCode !== undefined) {
    add('CONFORMANCE_ERROR_CODE_MISMATCH', '/then/errorCode', `case 期望成功输出，实际返回错误 ${actual.errorCode}。`);
  } else {
    const diff = firstDifference(expected.then.output, actual.output, '/then/output');
    if (diff !== undefined) {
      add('CONFORMANCE_OUTPUT_MISMATCH', diff,
        `输出在 ${diff} 处不匹配：期望 ${describe(expected.then.output)}，实际 ${describe(actual.output)}。`);
    }
  }

  if (expected.then.finalState !== undefined) {
    if (actual.finalState !== expected.then.finalState) {
      add('CONFORMANCE_FINAL_STATE_MISMATCH', '/then/finalState',
        `期望终态 ${expected.then.finalState}，实际为 ${actual.finalState ?? '未声明'}。`);
    }
  } else if (actual.finalState !== undefined) {
    add('CONFORMANCE_FINAL_STATE_MISMATCH', '/then/finalState', `case 未声明终态，实际返回 ${actual.finalState}。`);
  }

  const expectedEvents = expected.then.emittedEvents ?? [];
  const actualEvents = actual.emittedEvents ?? [];
  if (expectedEvents.length !== actualEvents.length) {
    add('CONFORMANCE_EVENTS_MISMATCH', '/then/emittedEvents',
      `期望 ${expectedEvents.length} 个事件，实际 ${actualEvents.length} 个。`);
  } else {
    expectedEvents.forEach((event: { readonly id: string; readonly payload: unknown }, index: number) => {
      const observed = actualEvents[index];
      if (observed === undefined || observed.id !== event.id) {
        add('CONFORMANCE_EVENTS_MISMATCH', `/then/emittedEvents/${index}`,
          `第 ${index} 个事件期望 ${event.id}，实际为 ${observed?.id ?? '缺失'}。`);
        return;
      }
      const diff = firstDifference(event.payload, observed.payload, `/then/emittedEvents/${index}/payload`);
      if (diff !== undefined) {
        add('CONFORMANCE_EVENT_PAYLOAD_MISMATCH', diff, `事件 ${event.id} 的 payload 在 ${diff} 处不匹配。`);
      }
    });
  }

  const expectedEffects = expected.then.effectsObserved ?? [];
  const actualEffects = actual.effectsObserved ?? [];
  if (expectedEffects.join('\u0000') !== actualEffects.join('\u0000')) {
    add('CONFORMANCE_EFFECTS_MISMATCH', '/then/effectsObserved',
      `期望副作用 ${describe(expectedEffects)}，实际 ${describe(actualEffects)}。`);
  }

  const sorted = sortDiagnostics(diagnostics);
  if (sorted.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sorted };
  }

  return {
    ok: true,
    value: deepFreeze({
      caseId: expected.caseId,
      operationRef: expected.operationRef,
      passed: true,
    } satisfies ConformanceCaseEvaluation),
    diagnostics: sorted,
  };
}
