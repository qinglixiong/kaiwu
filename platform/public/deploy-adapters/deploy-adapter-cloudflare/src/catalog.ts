/**
 * 适配器描述与目录常量：只读 `adapter.json` 这一层事实源。
 * 身份、版本、宿主类别、权限与凭据需求都不在代码里另抄一份，改声明即改全部。
 */
import type {
  AdapterDescriptor,
  AdapterRef,
  ArtifactKind,
  PermissionDefinition,
  PermissionId,
} from './types.ts';
import descriptorJson from '../adapter.json' with { type: 'json' };

export const ADAPTER_DESCRIPTOR = descriptorJson as unknown as AdapterDescriptor;

export const ADAPTER_ID: string = ADAPTER_DESCRIPTOR.adapterId;
export const ADAPTER_VERSION: string = ADAPTER_DESCRIPTOR.version;
export const HOST_KIND: string = ADAPTER_DESCRIPTOR.hostKind;

export const ACCEPTS_ARTIFACT_KINDS = ADAPTER_DESCRIPTOR.acceptsArtifactKinds as readonly ArtifactKind[];

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = ADAPTER_DESCRIPTOR.permissionCatalog;

export const CREDENTIAL_REQUIREMENTS = ADAPTER_DESCRIPTOR.credentialRequirements;

/** 破坏性权限由权限目录派生：声明里 destructive 为真即进这条清单。 */
export const DESTRUCTIVE_PERMISSIONS: readonly PermissionId[] = PERMISSION_CATALOG
  .filter((permission) => permission.destructive)
  .map((permission) => permission.id as PermissionId);

export function getAdapterRef(): AdapterRef {
  return { assetId: ADAPTER_ID, version: ADAPTER_VERSION };
}

export function getAdapterDescriptor(): AdapterDescriptor {
  return structuredClone(ADAPTER_DESCRIPTOR);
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
