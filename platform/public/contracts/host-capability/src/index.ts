export { canonicalJson } from './canonical.ts';
export { computeProfileDigest, digestJson, digestObjectExcludingField, digestText, sha256Hex, verifyHostCapabilityProfileDigest } from './node/digest.ts';
export {
  parseCapabilityKeysCatalog,
  parseFeatureKeysRegistry,
  parseHostCapabilityProfile,
  parseProtocolRegistry,
  parseSecurityConstraintRegistry,
} from './parse.ts';
export {
  validateCapabilityKeysCatalog,
  validateFeatureKeysRegistry,
  validateHostCapabilityProfile,
  validateProtocolRegistry,
  validateSecurityConstraintRegistry,
} from './validate.ts';
export { createHostCapabilityRegistry } from './registry.ts';
export type { HostCapabilityRegistry, HostCapabilityRegistrySources } from './registry.ts';
export {
  bundledHostCapabilityRegistry,
  capabilityKeysCatalog,
  featureKeysRegistry,
  protocolRegistry,
  securityConstraintRegistry,
} from './bundled.ts';
export { computeCompatibility } from './compat.ts';
export type {
  Basis,
  CallEdge,
  CapabilityState,
  CompatibilityAdvisory,
  CompatibilityOptions,
  CompatibilityOutcome,
  CompatibilityReasonCode,
  CompatibilityReport,
  CompatibilityRequest,
  CompatibilityResultEntry,
  CompatibilityWarning,
  DemandMode,
  DemandScope,
  DemandSubject,
  EntryPoint,
  HostRequirements,
  InputRejectCode,
  Necessity,
  ProvidedView,
  Relation,
  RequirementOutcome,
  ResourceDemand,
  RuntimeComponent,
  RuntimeDefinition,
  SharedPool,
} from './compat.ts';
export type {
  CapabilityKeyEntry,
  FeatureKeyEntry,
  HostCapabilityFeatureEntry,
  HostCapabilityProtocolEntry,
  HostCapabilityProvideEntry,
  HostCapabilitySecurityEntry,
  ProtocolEntry,
  SecurityConstraintEntry,
} from './schema-types.ts';
export type {
  CapabilityKeysCatalog,
  FeatureKeysRegistry,
  HostCapabilityProfile,
  ProtocolRegistry,
  SecurityConstraintRegistry,
} from '../types/index.js';