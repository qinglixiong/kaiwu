/**
 * Runtime-neutral core subpath for project-model.
 * Every file under src/core/ must stay free of node:* and Node builtin imports;
 * scripts/check-core-imports.ts enforces this boundary.
 */
export { analyzeProjectManifest } from './analyze.ts';
export type { ProjectGraph, ProjectGraphEdge, ProjectGraphNode } from './graph.ts';
export { parseProjectManifest } from './parse.ts';
export { validateProjectManifest } from './validate.ts';
export {
  canConsumeBudget,
  consumeBudget,
  createBudgetUsage,
  isBudgetUsageValid,
  isResolutionBudgetValid,
} from './budget.ts';
export type {
  BudgetUsage,
  LocationResolutionBudget,
  ResolutionBudget,
  WorkspaceResolutionBudget,
} from './budget.ts';
export { analyzeWorkspaceManifest, parseWorkspaceManifest, validateWorkspaceManifest } from './workspace-manifest.ts';
export type { WorkspaceManifestAnalysis, WorkspaceProjectMembership } from './workspace-manifest.ts';
export type { WorkspaceDependencyEdge, WorkspaceGraph, WorkspaceModuleIdentity } from './workspace-graph.ts';
export { projectEngineeringFacts } from './projection.ts';
export type {
  EngineeringFactsCapabilityRef,
  EngineeringFactsCommand,
  EngineeringFactsLocation,
  EngineeringFactsModule,
  EngineeringFactsPackage,
  EngineeringFactsProject,
  EngineeringFactsProjection,
  EngineeringFactsProvenance,
  EngineeringFactsSourcePolicy,
  ProjectProjectionOptions,
} from './projection.ts';
export { validateProjectCapabilityLinks } from './capability-links.ts';
export type {
  ProjectCapabilityLinkOptions,
  ProjectCapabilityLinkReference,
  ProjectCapabilityLinkReport,
  ProjectCapabilityLinkStatus,
} from './capability-links.ts';
export { compilePortableGlob, matchesLocationPatterns } from './location-glob.ts';
export type { PortableGlob } from './location-glob.ts';
export { caseFoldPathSegment, parseProjectRelativePath } from './location-path.ts';
export type { ParsedProjectPath } from './location-path.ts';
export { PROJECT_SCHEMA_VERSIONS, CURRENT_PROJECT_SCHEMA, supportedProjectSchemas, negotiateProjectSchema } from './schema-versions.ts';
export type { ProjectSchemaStatus, ProjectSchemaVersionEntry, SchemaNegotiation } from './schema-versions.ts';
