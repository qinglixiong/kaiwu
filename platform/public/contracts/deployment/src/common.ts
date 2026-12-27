import type { Diagnostic, Result } from '../../shared/types/index.js';

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function diagnostic(code: string, message: string, pointer?: string): Diagnostic {
  return {
    code,
    severity: 'error',
    message,
    ...(pointer === undefined ? {} : { pointer }),
  };
}

export function fail<T = never>(code: string, message: string, pointer?: string): Result<T> {
  return { ok: false, diagnostics: [diagnostic(code, message, pointer)] };
}

export function failMany<T = never>(diagnostics: Diagnostic[]): Result<T> {
  const unique = new Map<string, Diagnostic>();
  for (const item of diagnostics) unique.set((item.pointer ?? '') + '\0' + item.code + '\0' + item.message, item);
  return {
    ok: false,
    diagnostics: [...unique.values()].sort((a, b) =>
      compareText(a.pointer ?? '', b.pointer ?? '') || compareText(a.code, b.code) || compareText(a.message, b.message)),
  };
}

export function ok<T>(value: T, diagnostics: Diagnostic[] = []): Result<T> {
  return { ok: true, value, diagnostics };
}

export function firstCode<T>(result: Result<T>): string | undefined {
  return result.ok ? undefined : result.diagnostics[0]?.code;
}

export function parseInstant(value: string | Date): number | undefined {
  const parsed = typeof value === 'string' ? Date.parse(value) : value.getTime();
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function resolveNow(now: string | Date | undefined): number {
  if (now === undefined) return Date.now();
  const parsed = parseInstant(now);
  if (parsed === undefined) throw new Error('Invalid clock value');
  return parsed;
}

export function sameJson(a: unknown, b: unknown): boolean {
  // Deferred import avoids a module cycle; canonicalJson has no dependency on deployment types.
  return JSON.stringify(sortValue(a)) === JSON.stringify(sortValue(b));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortValue((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}
