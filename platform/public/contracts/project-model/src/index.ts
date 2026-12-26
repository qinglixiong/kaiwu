export { generateUuidV7 } from './identity.ts';
export type { UuidV7Options } from './identity.ts';
export { analyzeProjectManifest } from './analyze.ts';
export type { ProjectGraph, ProjectGraphEdge, ProjectGraphNode } from './graph.ts';
export { loadProjectManifest } from './load.ts';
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
} from './budget.ts';
export { resolveProjectLocations } from './locations.ts';
export type { ProjectLocationResolutionOptions, ResolvedLocations, ResolvedLocation, ResolvedLocationFile, ResolvedSourceFile } from './locations.ts';
export { analyzeWorkspaceManifest, parseWorkspaceManifest, validateWorkspaceManifest } from './workspace-manifest.ts';
export type { WorkspaceManifestAnalysis, WorkspaceProjectMembership } from './workspace-manifest.ts';
export { projectRootExclusions, resolveWorkspace } from './workspace-resolver.ts';
export type {
  ResolveWorkspaceOptions,
  ResolvedWorkspace,
  ResolvedWorkspaceMember,
  ResolvedWorkspaceProject,
  WorkspaceResolutionBudget,
} from './workspace-resolver.ts';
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
