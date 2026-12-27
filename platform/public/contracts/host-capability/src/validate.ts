import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import commonSchemaJson from '../schemas/common.schema.json' with { type: 'json' };
import hostCapabilitySchemaJson from '../schemas/host-capability.schema.json' with { type: 'json' };
import capabilityKeysSchemaJson from '../schemas/capability-keys.schema.json' with { type: 'json' };
import featureKeysSchemaJson from '../schemas/feature-keys.schema.json' with { type: 'json' };
import protocolRegistrySchemaJson from '../schemas/protocol-registry.schema.json' with { type: 'json' };
import securityConstraintRegistrySchemaJson from '../schemas/security-constraint-registry.schema.json' with { type: 'json' };
import { createContractAjv } from '../../shared/src/ajv.ts';
import type { Diagnostic, Result } from '../../shared/types/index.js';
import type {
  CapabilityKeysCatalog,
  FeatureKeysRegistry,
  HostCapabilityProfile,
  ProtocolRegistry,
  SecurityConstraintRegistry,
} from '../types/index.js';

const ajv = createContractAjv();
ajv.addSchema(commonSchemaJson as AnySchema);
ajv.addSchema(hostCapabilitySchemaJson as AnySchema);
ajv.addSchema(capabilityKeysSchemaJson as AnySchema);
ajv.addSchema(featureKeysSchemaJson as AnySchema);
ajv.addSchema(protocolRegistrySchemaJson as AnySchema);
ajv.addSchema(securityConstraintRegistrySchemaJson as AnySchema);

function requireValidator(reference: string, label: string): ValidateFunction {
  const validator = ajv.getSchema(reference);
  if (validator === undefined) throw new Error(`${label} schema registration failed.`);
  return validator;
}

const validateHostProfileSchema = requireValidator('urn:kaiwu:schema:host-capability:1', 'Host Capability Profile');
const validateCapabilityKeysSchema = requireValidator('urn:kaiwu:schema:capability-keys:1', 'Capability Keys Catalog');
const validateFeatureKeysSchema = requireValidator('urn:kaiwu:schema:feature-keys:1', 'Feature Keys Registry');
const validateProtocolRegistrySchema = requireValidator('urn:kaiwu:schema:protocol-registry:1', 'Protocol Registry');
const validateSecurityConstraintRegistrySchema = requireValidator('urn:kaiwu:schema:security-constraint-registry:1', 'Security Constraint Registry');

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  return compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message);
}

function diagnosticPointer(error: ErrorObject): string | undefined {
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

function diagnosticMessage(error: ErrorObject): string {
  switch (error.keyword) {
    case 'required': return '缺少必填字段。';
    case 'additionalProperties': return '包含契约未定义的字段。';
    case 'type': return '字段类型不符合契约。';
    case 'enum':
    case 'const': return '字段值不符合契约。';
    case 'pattern': return '字段格式不符合契约。';
    default: return '字段不符合契约（' + error.keyword + '）。';
  }
}

function schemaDiagnostics(errors: readonly ErrorObject[] | null | undefined, code: string, remediation: string): Diagnostic[] {
  return (errors ?? []).map((error): Diagnostic => {
    const pointer = diagnosticPointer(error);
    return {
      code,
      severity: 'error',
      message: diagnosticMessage(error),
      ...(pointer === undefined ? {} : { pointer }),
      remediation,
    };
  }).sort(compareDiagnostics);
}

function failure(diagnostics: Diagnostic[]): { ok: false; diagnostics: Diagnostic[] } {
  return { ok: false, diagnostics: [...diagnostics].sort(compareDiagnostics) };
}

function duplicateDiagnostics(items: readonly unknown[], label: string, field: string, code: string): Diagnostic[] {
  const seen = new Set<string>();
  const diagnostics: Diagnostic[] = [];
  items.forEach((item, index) => {
    if (typeof item !== 'object' || item === null) return;
    const id = (item as Record<string, unknown>)[field];
    if (typeof id !== 'string') return;
    if (seen.has(id)) {
      diagnostics.push({
        code,
        severity: 'error',
        message: `${label}重复：${id}`,
        pointer: `/${label}/${index}/${field}`,
        remediation: `移除重复条目或合并为单一定义（${id}）。`,
      });
      return;
    }
    seen.add(id);
  });
  return diagnostics;
}

/** Structural validation only against kaiwu.host-capability/1, plus entry uniqueness. */
export function validateHostCapabilityProfile(value: unknown): Result<HostCapabilityProfile> {
  if (!validateHostProfileSchema(value)) {
    return failure(schemaDiagnostics(validateHostProfileSchema.errors, 'INVALID_HOST_CAPABILITY_SCHEMA', '请按照 kaiwu.host-capability/1 契约修正对应字段。'));
  }
  const profile = value as HostCapabilityProfile;
  const duplicates = [
    ...duplicateDiagnostics(profile.provides, 'provides', 'key', 'DUPLICATE_PROVIDE_KEY'),
    ...duplicateDiagnostics(profile.features, 'features', 'id', 'DUPLICATE_FEATURE_ID'),
    ...duplicateDiagnostics(profile.protocols, 'protocols', 'protocol', 'DUPLICATE_PROTOCOL_ID'),
    ...duplicateDiagnostics(profile.security, 'security', 'constraint', 'DUPLICATE_SECURITY_CONSTRAINT'),
  ];
  if (duplicates.length) return failure(duplicates);
  return { ok: true, value: profile, diagnostics: [] };
}

/** Structural validation only against kaiwu.capability-keys/1, plus key uniqueness. */
export function validateCapabilityKeysCatalog(value: unknown): Result<CapabilityKeysCatalog> {
  if (!validateCapabilityKeysSchema(value)) {
    return failure(schemaDiagnostics(validateCapabilityKeysSchema.errors, 'INVALID_CAPABILITY_KEYS_SCHEMA', '请按照 kaiwu.capability-keys/1 契约修正对应字段。'));
  }
  const catalog = value as CapabilityKeysCatalog;
  const duplicates = duplicateDiagnostics(catalog.keys, 'keys', 'key', 'DUPLICATE_CAPABILITY_KEY');
  if (duplicates.length) return failure(duplicates);
  return { ok: true, value: catalog, diagnostics: [] };
}

/** Structural validation only against kaiwu.feature-keys/1, plus id uniqueness. */
export function validateFeatureKeysRegistry(value: unknown): Result<FeatureKeysRegistry> {
  if (!validateFeatureKeysSchema(value)) {
    return failure(schemaDiagnostics(validateFeatureKeysSchema.errors, 'INVALID_FEATURE_KEYS_SCHEMA', '请按照 kaiwu.feature-keys/1 契约修正对应字段。'));
  }
  const registry = value as FeatureKeysRegistry;
  const duplicates = duplicateDiagnostics(registry.features, 'features', 'id', 'DUPLICATE_FEATURE_ID');
  if (duplicates.length) return failure(duplicates);
  return { ok: true, value: registry, diagnostics: [] };
}

/** Structural validation only against kaiwu.protocol-registry/1, plus protocol uniqueness. */
export function validateProtocolRegistry(value: unknown): Result<ProtocolRegistry> {
  if (!validateProtocolRegistrySchema(value)) {
    return failure(schemaDiagnostics(validateProtocolRegistrySchema.errors, 'INVALID_PROTOCOL_REGISTRY_SCHEMA', '请按照 kaiwu.protocol-registry/1 契约修正对应字段。'));
  }
  const registry = value as ProtocolRegistry;
  const duplicates = duplicateDiagnostics(registry.protocols, 'protocols', 'protocol', 'DUPLICATE_PROTOCOL_ID');
  if (duplicates.length) return failure(duplicates);
  return { ok: true, value: registry, diagnostics: [] };
}

/** Structural validation only against kaiwu.security-constraint-registry/1, plus constraint uniqueness. */
export function validateSecurityConstraintRegistry(value: unknown): Result<SecurityConstraintRegistry> {
  if (!validateSecurityConstraintRegistrySchema(value)) {
    return failure(schemaDiagnostics(validateSecurityConstraintRegistrySchema.errors, 'INVALID_SECURITY_CONSTRAINT_REGISTRY_SCHEMA', '请按照 kaiwu.security-constraint-registry/1 契约修正对应字段。'));
  }
  const registry = value as SecurityConstraintRegistry;
  const duplicates = duplicateDiagnostics(registry.constraints, 'constraints', 'constraint', 'DUPLICATE_SECURITY_CONSTRAINT');
  if (duplicates.length) return failure(duplicates);
  return { ok: true, value: registry, diagnostics: [] };
}