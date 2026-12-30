import type { ErrorObject } from 'ajv';
import type { Diagnostic } from '../types/index.js';
export type { Diagnostic, Result } from '../types/index.js';

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 诊断排序口径唯一：指针 → code → message。 */
export function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  return compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message);
}

export function sortDiagnostics<T extends Diagnostic>(diagnostics: T[]): T[] {
  return diagnostics.sort(compareDiagnostics);
}

/** 由 AJV 错误推出 JSON Pointer（required / additionalProperties 补字段名并转义）。 */
export function diagnosticPointer(error: ErrorObject): string | undefined {
  let pointer = error.instancePath;
  const params = error.params as Record<string, unknown>;
  const property = error.keyword === 'required'
    ? params.missingProperty
    : error.keyword === 'additionalProperties'
      ? params.additionalProperty
      : undefined;
  if (typeof property === 'string') {
    pointer += '/' + property.replace(/~/g, '~0').replace(/\//g, '~1');
  }
  return pointer || undefined;
}
