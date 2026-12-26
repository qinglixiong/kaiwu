import type { FromSchema } from 'json-schema-to-ts';
import { CapabilityContractCommonSchema, CapabilityContractSchema, ConformanceSuiteSchema } from './schema-literals.generated.ts';

export type CapabilityContract = FromSchema<typeof CapabilityContractSchema, { references: [typeof CapabilityContractCommonSchema] }>;
export type ConformanceSuite = FromSchema<typeof ConformanceSuiteSchema, { references: [typeof CapabilityContractCommonSchema] }>;
