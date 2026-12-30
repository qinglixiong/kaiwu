export { analyzeCapabilityContract } from './analyze.ts';
export type { CapabilityContractIndex } from './analyze.ts';
export { evaluateConformanceCase, validateSuiteAgainstContract } from './conformance.ts';
export type {
  ConformanceActualResult,
  ConformanceCaseEvaluation,
  ConformanceSuiteValidation,
} from './conformance.ts';
export { parseCapabilityContract, parseConformanceSuite } from './parse.ts';
export { validateCapabilityContract, validateConformanceSuite } from './validate.ts';
export { classifyContractDiff } from './version-diff.ts';
export type {
  ContractDiffChange,
  ContractDiffClassification,
  ContractDiffEntity,
  ContractDiffReason,
  ContractDiffReport,
} from './version-diff.ts';
export type { CapabilityContract } from '../types/index.js';
