import type { Diagnostic, Result } from '../../../shared/types/index.js';

function failure(code: string, message: string): Result<unknown> {
  const diagnostic: Diagnostic = { code, severity: 'error', message };
  return { ok: false, diagnostics: [diagnostic] };
}

/** Parse JSON text without filesystem access or leaking source text in diagnostics. */
export function parseProjectManifest(source: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(source) as unknown, diagnostics: [] };
  } catch {
    return failure('INVALID_JSON', 'Project Manifest 不是有效的 JSON 文本。');
  }
}
