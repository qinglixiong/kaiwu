/** Public runtime-neutral model-system API (zero node:* / framework dependencies). */
export {
  ModelSystemCommonSchema,
  RealizationsDocumentSchema,
  TargetConfigSchema,
  ProductModelDocumentSchema,
  ModelControlledManifestSchema,
} from '../types/schema-literals.generated.ts';
export type {
  ModelSystemCommonSchemaType,
  ModelRealizationEntry,
  ProductModelDocument,
  RealizationsDocument,
  TargetConfig,
  ModelControlledManifestDocument,
} from '../types/index.ts';
export type { ValidationResult } from './validate.ts';
export {
  validateRealizationsDocument,
  validateTargetConfig,
  validateProductModelDocument,
  validateModelControlledManifest,
} from './validate.ts';
export {
  TARGET_CONFIG_DIMENSIONS,
  buildRealizationCatalog,
  resolveTargetConfig,
  assertTargetResolved,
} from './registry.ts';
export type {
  RealizationCatalogResult,
  TargetConfigDimension,
  TargetResolution,
  TargetResolutionIssue,
  TargetResolutionOptions,
} from './registry.ts';
