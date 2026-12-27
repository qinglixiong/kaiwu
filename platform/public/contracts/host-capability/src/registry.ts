import type { Diagnostic, Result } from '../../shared/types/index.js';
import type {
  CapabilityKeysCatalog,
  FeatureKeysRegistry,
  HostCapabilityProfile,
  ProtocolRegistry,
  SecurityConstraintRegistry,
} from '../types/index.js';
import type {
  CapabilityKeyEntry,
  FeatureKeyEntry,
  HostCapabilityFeatureEntry,
  HostCapabilityProtocolEntry,
  HostCapabilityProvideEntry,
  HostCapabilitySecurityEntry,
  ProtocolEntry,
  SecurityConstraintEntry,
} from './schema-types.ts';
import {
  validateCapabilityKeysCatalog,
  validateFeatureKeysRegistry,
  validateHostCapabilityProfile,
  validateProtocolRegistry,
  validateSecurityConstraintRegistry,
} from './validate.ts';

export interface HostCapabilityRegistrySources {
  readonly capabilityKeys: unknown;
  readonly featureKeys: unknown;
  readonly protocols: unknown;
  readonly securityConstraints: unknown;
}

export interface HostCapabilityRegistry {
  readonly capabilityKeys: CapabilityKeysCatalog;
  readonly featureKeys: FeatureKeysRegistry;
  readonly protocols: ProtocolRegistry;
  readonly securityConstraints: SecurityConstraintRegistry;
  readonly keyByKey: ReadonlyMap<string, CapabilityKeyEntry>;
  readonly featureById: ReadonlyMap<string, FeatureKeyEntry>;
  readonly protocolByName: ReadonlyMap<string, ProtocolEntry>;
  readonly constraintByName: ReadonlyMap<string, SecurityConstraintEntry>;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return [...diagnostics].sort((a, b) => compareText(a.pointer ?? '', b.pointer ?? '') || compareText(a.code, b.code) || compareText(a.message, b.message));
}

/** Validate and index the four registries owned by this package. Never reads the filesystem. */
export function createHostCapabilityRegistry(sources: HostCapabilityRegistrySources): Result<HostCapabilityRegistry> {
  const diagnostics: Diagnostic[] = [];
  const capabilityKeys = validateCapabilityKeysCatalog(sources.capabilityKeys);
  const featureKeys = validateFeatureKeysRegistry(sources.featureKeys);
  const protocols = validateProtocolRegistry(sources.protocols);
  const securityConstraints = validateSecurityConstraintRegistry(sources.securityConstraints);
  for (const result of [capabilityKeys, featureKeys, protocols, securityConstraints]) {
    if (!result.ok) diagnostics.push(...result.diagnostics);
  }
  if (!capabilityKeys.ok || !featureKeys.ok || !protocols.ok || !securityConstraints.ok) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  return {
    ok: true,
    diagnostics: [],
    value: {
      capabilityKeys: capabilityKeys.value,
      featureKeys: featureKeys.value,
      protocols: protocols.value,
      securityConstraints: securityConstraints.value,
      keyByKey: new Map(capabilityKeys.value.keys.map((entry) => [entry.key, entry])),
      featureById: new Map(featureKeys.value.features.map((entry) => [entry.id, entry])),
      protocolByName: new Map(protocols.value.protocols.map((entry) => [entry.protocol, entry])),
      constraintByName: new Map(securityConstraints.value.constraints.map((entry) => [entry.constraint, entry])),
    },
  };
}

export type { CapabilityKeyEntry, FeatureKeyEntry, HostCapabilityFeatureEntry, HostCapabilityProtocolEntry, HostCapabilityProvideEntry, HostCapabilitySecurityEntry, ProtocolEntry, SecurityConstraintEntry };
export type { HostCapabilityProfile };