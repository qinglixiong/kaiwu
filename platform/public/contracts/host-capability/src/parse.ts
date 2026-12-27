import type { Diagnostic, Result } from '../../shared/types/index.js';

function parseJson(source: string, code: string, label: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(source) as unknown, diagnostics: [] };
  } catch {
    const diagnostic: Diagnostic = {
      code,
      severity: 'error',
      message: `${label} 不是有效的 JSON 文本。`,
    };
    return { ok: false, diagnostics: [diagnostic] };
  }
}

export function parseHostCapabilityProfile(source: string): Result<unknown> {
  return parseJson(source, 'INVALID_HOST_CAPABILITY_JSON', 'Host Capability Profile');
}

export function parseCapabilityKeysCatalog(source: string): Result<unknown> {
  return parseJson(source, 'INVALID_CAPABILITY_KEYS_JSON', 'Capability Keys Catalog');
}

export function parseFeatureKeysRegistry(source: string): Result<unknown> {
  return parseJson(source, 'INVALID_FEATURE_KEYS_JSON', 'Feature Keys Registry');
}

export function parseProtocolRegistry(source: string): Result<unknown> {
  return parseJson(source, 'INVALID_PROTOCOL_REGISTRY_JSON', 'Protocol Registry');
}

export function parseSecurityConstraintRegistry(source: string): Result<unknown> {
  return parseJson(source, 'INVALID_SECURITY_CONSTRAINT_REGISTRY_JSON', 'Security Constraint Registry');
}