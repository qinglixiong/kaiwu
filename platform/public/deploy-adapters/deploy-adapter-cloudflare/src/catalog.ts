import type {
  AdapterDescriptor,
  AdapterRef,
  ArtifactKind,
  CredentialRequirement,
  PermissionDefinition,
  PermissionId,
} from './types.ts';

export const ADAPTER_ID = 'deploy-adapter-cloudflare';
export const ADAPTER_VERSION = '0.1.0';
export const HOST_KIND = 'cloudflare/pages+workers';

export const ACCEPTS_ARTIFACT_KINDS: readonly ArtifactKind[] = ['static-bundle', 'worker-bundle'];

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  { id: 'cf.pages.deploy', destructive: false, scope: 'account' },
  { id: 'cf.worker.deploy', destructive: false, scope: 'account' },
  { id: 'cf.route.write', destructive: false, scope: 'zone' },
  { id: 'cf.resource.delete', destructive: true, scope: 'created-by-this-deployment' },
];

export const CREDENTIAL_REQUIREMENTS: readonly CredentialRequirement[] = [
  {
    name: 'CLOUDFLARE_API_TOKEN',
    forPermissions: PERMISSION_CATALOG.map((permission) => permission.id),
  },
];

export const DESTRUCTIVE_PERMISSIONS: readonly PermissionId[] = ['cf.resource.delete'];

export function getAdapterRef(): AdapterRef {
  return { assetId: ADAPTER_ID, version: ADAPTER_VERSION };
}

export function getAdapterDescriptor(): AdapterDescriptor {
  return {
    schema: 'kaiwu.deploy-adapter/1',
    adapterId: ADAPTER_ID,
    version: ADAPTER_VERSION,
    hostKind: HOST_KIND,
    hostCapabilityProfile: { path: 'host-capability.json', schema: 'kaiwu.host-capability/1' },
    acceptsArtifactKinds: [...ACCEPTS_ARTIFACT_KINDS],
    automation: ['cli'],
    permissionCatalog: PERMISSION_CATALOG.map((permission) => ({ ...permission })),
    credentialRequirements: CREDENTIAL_REQUIREMENTS.map((requirement) => ({
      name: requirement.name,
      forPermissions: [...requirement.forPermissions],
    })),
    supportsDryRun: true,
    supportsCancel: true,
  };
}

export function getPermissionDefinition(id: string): PermissionDefinition | undefined {
  return PERMISSION_CATALOG.find((permission) => permission.id === id);
}

export function isArtifactKind(value: unknown): value is ArtifactKind {
  return typeof value === 'string' && (ACCEPTS_ARTIFACT_KINDS as readonly string[]).includes(value);
}

export function getCredentialNamesForPermission(op: string): readonly string[] {
  return CREDENTIAL_REQUIREMENTS
    .filter((requirement) => requirement.forPermissions.includes(op))
    .map((requirement) => requirement.name);
}