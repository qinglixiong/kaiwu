import type { FromSchema } from 'json-schema-to-ts';
import { ProjectModelCommonSchema, ProjectSchema, WorkspaceSchema } from './schema-literals.generated.ts';

export type ProjectManifest = FromSchema<typeof ProjectSchema, { references: [typeof ProjectModelCommonSchema] }>;
export type WorkspaceManifest = FromSchema<typeof WorkspaceSchema, { references: [typeof ProjectModelCommonSchema] }>;
