import type { FromSchema } from 'json-schema-to-ts';
import {
  CapabilityContractCommonSchema,
  ConformanceResultSchema,
  EvidenceReferenceSchema,
  ExecutionTargetReferenceSchema,
  ProjectModelCommonSchema,
  ProjectSchema,
} from './schema-literals.generated.ts';

type References = [
  typeof ExecutionTargetReferenceSchema,
  typeof EvidenceReferenceSchema,
  typeof ProjectSchema,
  typeof ProjectModelCommonSchema,
  typeof CapabilityContractCommonSchema,
];
export type ExecutionTargetReference = FromSchema<typeof ExecutionTargetReferenceSchema, { references: References }>;
export type EvidenceReference = FromSchema<typeof EvidenceReferenceSchema, { references: References }>;
export type ConformanceResult = FromSchema<typeof ConformanceResultSchema, { references: References }>;
