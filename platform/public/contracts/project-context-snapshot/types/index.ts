import type { FromSchema } from 'json-schema-to-ts';
import { CapabilityContractCommonSchema, ProjectContextSnapshotSchema, ProjectModelCommonSchema } from './schema-literals.generated.ts';

export type ProjectContextSnapshot = FromSchema<
  typeof ProjectContextSnapshotSchema,
  { references: [typeof ProjectModelCommonSchema, typeof CapabilityContractCommonSchema] }
>;
