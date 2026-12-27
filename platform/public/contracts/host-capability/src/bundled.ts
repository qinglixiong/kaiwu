import capabilityKeysJson from '../capability-keys.json' with { type: 'json' };
import featureKeysJson from '../registries/feature-keys.json' with { type: 'json' };
import protocolRegistryJson from '../registries/protocol-registry.json' with { type: 'json' };
import securityConstraintRegistryJson from '../registries/security-constraint-registry.json' with { type: 'json' };
import type { CapabilityKeysCatalog, FeatureKeysRegistry, ProtocolRegistry, SecurityConstraintRegistry } from '../types/index.js';
import { createHostCapabilityRegistry } from './registry.ts';
import type { HostCapabilityRegistry } from './registry.ts';

export const capabilityKeysCatalog = capabilityKeysJson as unknown as CapabilityKeysCatalog;
export const featureKeysRegistry = featureKeysJson as unknown as FeatureKeysRegistry;
export const protocolRegistry = protocolRegistryJson as unknown as ProtocolRegistry;
export const securityConstraintRegistry = securityConstraintRegistryJson as unknown as SecurityConstraintRegistry;

/**
 * Load the registries shipped inside this contract package. Package admission and tests pin the
 * bundled sources; a consumer that needs custom data should call createHostCapabilityRegistry.
 */
export function bundledHostCapabilityRegistry(): HostCapabilityRegistry {
  const result = createHostCapabilityRegistry({
    capabilityKeys: capabilityKeysJson,
    featureKeys: featureKeysJson,
    protocols: protocolRegistryJson,
    securityConstraints: securityConstraintRegistryJson,
  });
  if (!result.ok) {
    throw new Error('Bundled host-capability registries are invalid: ' + result.diagnostics.map((item) => item.code).join(', '));
  }
  return result.value;
}

export { validateHostCapabilityProfile } from './validate.ts';