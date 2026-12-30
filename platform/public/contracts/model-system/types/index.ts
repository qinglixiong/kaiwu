/** Public model-system types inferred from normative JSON Schemas (no duplicated hand-written fields). */
import type { RealizationsDocument } from './schema-literals.generated.js';

export type {
  ModelSystemCommon as ModelSystemCommonSchemaType,
  RealizationsDocument,
  TargetConfig,
  ProductModelDocument,
  ModelControlledManifestDocument,
} from './schema-literals.generated.js';

export type ModelRealizationEntry = RealizationsDocument['realizations'][number];
