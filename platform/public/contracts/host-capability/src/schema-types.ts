import type {
  CapabilityKeysCatalog,
  FeatureKeysRegistry,
  HostCapabilityProfile,
  ProtocolRegistry,
  SecurityConstraintRegistry,
} from '../types/index.js';

/** Schema-derived aliases used by the runtime semantic layer. */
export type HostCapabilityProvideEntry = HostCapabilityProfile['provides'][number];
export type HostCapabilityFeatureEntry = HostCapabilityProfile['features'][number];
export type HostCapabilityProtocolEntry = HostCapabilityProfile['protocols'][number];
export type HostCapabilitySecurityEntry = HostCapabilityProfile['security'][number];
export type CapabilityKeyEntry = CapabilityKeysCatalog['keys'][number];
export type FeatureKeyEntry = FeatureKeysRegistry['features'][number];
export type ProtocolEntry = ProtocolRegistry['protocols'][number];
export type SecurityConstraintEntry = SecurityConstraintRegistry['constraints'][number];