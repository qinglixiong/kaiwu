/** Public validation API for kaiwu.execution-evidence/1 and kaiwu.authorization-record/1. */
export {
  checkAuthorizationRecord,
  checkExecutionEvidence,
  validateAuthorizationRecordSchema,
  validateExecutionEvidenceSchema,
} from './validate.ts';
export type { ValidationOptions } from './validate.ts';
export type * from '../types/index.js';
