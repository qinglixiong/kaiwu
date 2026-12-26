// Public package entry for project-model: runtime-neutral core + Node I/O loaders.
// No per-module compatibility shims are provided; new runtime-neutral consumers should import ./core/index.ts.
export * from './core/index.ts';
export { generateUuidV7 } from './node/identity.ts';
export type { UuidV7Options } from './node/identity.ts';
export { loadProjectManifest } from './node/load.ts';
export { resolveProjectLocations } from './node/locations.ts';
export type { ProjectLocationResolutionOptions, ResolvedLocations, ResolvedLocation, ResolvedLocationFile, ResolvedSourceFile } from './node/locations.ts';
export { projectRootExclusions, resolveWorkspace } from './node/workspace-resolver.ts';
export type {
  ResolveWorkspaceOptions,
  ResolvedWorkspace,
  ResolvedWorkspaceMember,
  ResolvedWorkspaceProject,
} from './node/workspace-resolver.ts';
