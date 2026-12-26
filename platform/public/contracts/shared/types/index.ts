/** Shared structural types. Result is an API envelope, not a persisted JSON record. */
import type { Diagnostic } from './schema-literals.generated.js';

export type { Diagnostic, SourceReference } from './schema-literals.generated.js';

export type Result<T> =
  | { ok: true; value: T; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] };
