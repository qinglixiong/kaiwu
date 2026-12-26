// Compatibility entry: keeps all historical exports available. New runtime-neutral consumers should import from ./core/index.ts.
export * from './core/index.ts';
export { generateUuidV7 } from './identity.ts';
export type { UuidV7Options } from './identity.ts';
export { loadProjectManifest } from './load.ts';
export { resolveProjectLocations } from './locations.ts';
export type { ProjectLocationResolutionOptions, ResolvedLocations, ResolvedLocation, ResolvedLocationFile, ResolvedSourceFile } from './locations.ts';
export { projectRootExclusions, resolveWorkspace } from './workspace-resolver.ts';
export type {
  ResolveWorkspaceOptions,
  ResolvedWorkspace,
  ResolvedWorkspaceMember,
  ResolvedWorkspaceProject,
} from './workspace-resolver.ts';
