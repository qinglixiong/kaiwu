import type { Result } from '../../shared/types/index.js';

function failure<T>(code: string, message: string): Result<T> {
  return { ok: false, diagnostics: [{ code, severity: 'error', message }] };
}

/** Parse Capability Contract JSON text without echoing the source in diagnostics. */
export function parseCapabilityContract(source: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(source) as unknown, diagnostics: [] };
  } catch {
    return failure('INVALID_CAPABILITY_JSON', 'Capability Contract 不是有效的 JSON 文本。');
  }
}

/** Parse Conformance Suite JSON text without echoing the source in diagnostics. */
export function parseConformanceSuite(source: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(source) as unknown, diagnostics: [] };
  } catch {
    return failure('INVALID_CONFORMANCE_SUITE_JSON', 'Conformance Suite 不是有效的 JSON 文本。');
  }
}
