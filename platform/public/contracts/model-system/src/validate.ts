/** Pure, runtime-neutral structural validators (zero node:* / framework imports). */
import type { ModelControlledManifestDocument, ModelRealizationEntry, ProductModelDocument, RealizationsDocument, TargetConfig } from '../types/index.ts';

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

const TARGET_DIMENSIONS = [
  'framework',
  'renderMode',
  'storage',
  'deployTarget',
  'host',
  'client',
  'shellAdapter',
  'buildPreset',
] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function onlyKeys(v: Record<string, unknown>, allowed: readonly string[], label: string, errors: string[]): void {
  for (const k of Object.keys(v)) {
    if (!allowed.includes(k)) errors.push(`${label}: unknown property "${k}"`);
  }
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isSpecKey(v: unknown): v is string {
  return typeof v === 'string' && /^(frontend|backend|runtime|composition)\/[A-Z][A-Za-z0-9]*\/[a-z0-9][a-z0-9._-]*$/.test(v);
}

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function checkRealizationEntry(v: unknown, path: string, errors: string[]): void {
  if (!isRecord(v)) {
    errors.push(`${path}: must be an object`);
    return;
  }
  onlyKeys(v, ['id', 'slot', 'status', 'implements', 'entrypoint', 'summary', 'version', 'conformance'], path, errors);
  for (const field of ['id', 'slot', 'entrypoint', 'summary'] as const) {
    if (!nonEmptyString(v[field])) errors.push(`${path}.${field}: must be a non-empty string`);
  }
  if (v.status !== 'available' && v.status !== 'reserved') {
    errors.push(`${path}.status: must be "available" or "reserved"`);
  }
  if (!Array.isArray(v.implements) || v.implements.length === 0 || !v.implements.every(isSpecKey)) {
    errors.push(`${path}.implements: must be a non-empty array of group/kind/name strings`);
  } else if (new Set(v.implements).size !== v.implements.length) {
    errors.push(`${path}.implements: duplicate entries are not allowed`);
  }
  if (v.version !== undefined && (typeof v.version !== 'string' || !SEMVER_RE.test(v.version))) {
    errors.push(`${path}.version: must be a SemVer x.y.z string when present`);
  }
  if (v.conformance !== undefined) {
    if (!Array.isArray(v.conformance) || !v.conformance.every(nonEmptyString)) {
      errors.push(`${path}.conformance: must be an array of non-empty strings when present`);
    }
  }
}

export function validateRealizationsDocument(input: unknown): ValidationResult<RealizationsDocument> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['realizations document: must be an object'] };
  onlyKeys(input, ['schema', 'package', 'realizations'], 'realizations', errors);
  if (input.schema !== 'kaiwu.realizations/1') errors.push('realizations.schema: must be "kaiwu.realizations/1"');
  if (!nonEmptyString(input.package)) errors.push('realizations.package: must be a non-empty string');
  if (!Array.isArray(input.realizations)) {
    errors.push('realizations.realizations: must be an array');
  } else {
    input.realizations.forEach((item, idx) => checkRealizationEntry(item, `realizations[${idx}]`, errors));
  }
  return errors.length === 0
    ? { ok: true, value: input as RealizationsDocument }
    : { ok: false, errors };
}

export function validateTargetConfig(input: unknown): ValidationResult<TargetConfig> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['target config: must be an object'] };
  onlyKeys(input, ['schema', ...TARGET_DIMENSIONS, 'extensions'], 'targetConfig', errors);
  if (input.schema !== 'kaiwu.target-config/1') errors.push('targetConfig.schema: must be "kaiwu.target-config/1"');
  for (const d of TARGET_DIMENSIONS) {
    if (input[d] !== undefined && !nonEmptyString(input[d])) {
      errors.push(`targetConfig.${d}: must be a non-empty string when present`);
    }
  }
  if (input.extensions !== undefined && !isRecord(input.extensions)) {
    errors.push('targetConfig.extensions: must be an object when present');
  }
  return errors.length === 0
    ? { ok: true, value: input as TargetConfig }
    : { ok: false, errors };
}

export function validateProductModelDocument(input: unknown): ValidationResult<ProductModelDocument> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['productModel: must be an object'] };
  onlyKeys(input, ['schema', 'id', 'title', 'delivery', 'target', 'acceptance', 'domain'], 'productModel', errors);
  if (input.schema !== 'kaiwu.product-model/1') errors.push('productModel.schema: must be "kaiwu.product-model/1"');
  for (const f of ['id', 'title'] as const) {
    if (!nonEmptyString(input[f])) errors.push(`productModel.${f}: must be a non-empty string`);
  }
  if (!isRecord(input.delivery)) {
    errors.push('productModel.delivery: must be an object');
  } else {
    const d = input.delivery;
    onlyKeys(d, ['kind', 'pages', 'protectedPaths'], 'delivery', errors);
    if (!nonEmptyString(d.kind)) errors.push('delivery.kind: must be a non-empty string');
    if (!Array.isArray(d.pages)) {
      errors.push('delivery.pages: must be an array');
    } else {
      d.pages.forEach((p, i) => {
        if (!isRecord(p)) {
          errors.push(`delivery.pages[${i}]: must be an object`);
          return;
        }
        onlyKeys(p, ['id', 'path', 'title', 'purpose', 'sections'], `delivery.pages[${i}]`, errors);
        for (const f of ['id', 'path', 'title', 'purpose'] as const) {
          if (!nonEmptyString(p[f])) errors.push(`delivery.pages[${i}].${f}: must be a non-empty string`);
        }
        if (p.sections !== undefined && (!Array.isArray(p.sections) || !p.sections.every(nonEmptyString))) {
          errors.push(`delivery.pages[${i}].sections: must be an array of non-empty strings`);
        }
      });
    }
    if (d.protectedPaths !== undefined && (!Array.isArray(d.protectedPaths) || !d.protectedPaths.every(nonEmptyString))) {
      errors.push('delivery.protectedPaths: must be an array of non-empty strings');
    } else if (Array.isArray(d.protectedPaths) && new Set(d.protectedPaths).size !== d.protectedPaths.length) {
      errors.push('delivery.protectedPaths: duplicate paths are not allowed');
    }
  }
  const t = validateTargetConfig(input.target);
  if (!t.ok) errors.push(...t.errors.map((e) => `productModel.target -> ${e}`));
  if (!isRecord(input.acceptance)) {
    errors.push('productModel.acceptance: must be an object');
  } else {
    onlyKeys(input.acceptance, ['goals'], 'acceptance', errors);
    if (!Array.isArray(input.acceptance.goals) || input.acceptance.goals.length === 0 || !input.acceptance.goals.every(nonEmptyString)) {
      errors.push('acceptance.goals: must be a non-empty array of non-empty strings');
    }
  }
  if (input.domain !== undefined) {
    if (!isRecord(input.domain)) {
      errors.push('productModel.domain: must be an object when present');
    } else {
      onlyKeys(input.domain, ['entities'], 'domain', errors);
      if (!Array.isArray(input.domain.entities)) {
        errors.push('domain.entities: must be an array');
      } else {
        input.domain.entities.forEach((ent, i) => {
          if (!isRecord(ent)) {
            errors.push(`domain.entities[${i}]: must be an object`);
            return;
          }
          onlyKeys(ent, ['name', 'rowSchema', 'invariants'], `domain.entities[${i}]`, errors);
          if (!nonEmptyString(ent.name)) errors.push(`domain.entities[${i}].name: must be a non-empty string`);
          if (!isRecord(ent.rowSchema)) errors.push(`domain.entities[${i}].rowSchema: must be a JSON Schema object`);
          if (!Array.isArray(ent.invariants) || !ent.invariants.every(nonEmptyString)) {
            errors.push(`domain.entities[${i}].invariants: must be an array of non-empty strings`);
          }
        });
      }
    }
  }
  return errors.length === 0
    ? { ok: true, value: input as ProductModelDocument }
    : { ok: false, errors };
}

/** Pure structural validator for `kaiwu.model-controlled/1`; sha256/path rules mirror the JSON Schema. */
export function validateModelControlledManifest(input: unknown): ValidationResult<ModelControlledManifestDocument> {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['manifest: must be an object'] };
  onlyKeys(input, ['schema', 'targetConfig', 'files'], 'manifest', errors);
  if (input.schema !== 'kaiwu.model-controlled/1') errors.push('manifest.schema: must be "kaiwu.model-controlled/1"');
  const target = validateTargetConfig(input.targetConfig);
  if (!target.ok) errors.push(...target.errors.map((e) => `manifest.targetConfig -> ${e}`));
  if (!Array.isArray(input.files)) {
    errors.push('manifest.files: must be an array');
  } else {
    const seen = new Set<string>();
    input.files.forEach((f, i) => {
      if (!isRecord(f)) {
        errors.push(`manifest.files[${i}]: must be an object`);
        return;
      }
      onlyKeys(f, ['path', 'sha256'], `manifest.files[${i}]`, errors);
      if (!nonEmptyString(f.path) || !f.path.startsWith('.kaiwu/generated/')) {
        errors.push(`manifest.files[${i}].path: must be a non-empty path under .kaiwu/generated/`);
      } else {
        const segs = f.path.split('/');
        if (segs.some((s) => s === '' || s === '.' || s === '..') || f.path.includes('\\') || f.path.includes('\0') || !f.path.endsWith('.ts')) {
          errors.push(`manifest.files[${i}].path: must be a safe posix .ts path without dot segments`);
        }
        if (seen.has(f.path)) errors.push(`manifest.files[${i}].path: duplicate path "${f.path}"`);
        seen.add(f.path);
      }
      if (typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) {
        errors.push(`manifest.files[${i}].sha256: must be 64 lowercase hex chars`);
      }
    });
  }
  return errors.length === 0
    ? { ok: true, value: input as unknown as ModelControlledManifestDocument }
    : { ok: false, errors };
}
