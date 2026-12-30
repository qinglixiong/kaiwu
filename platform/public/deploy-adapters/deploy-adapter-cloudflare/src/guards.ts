import type { ResourceKind } from './types.ts';

const RESOURCE_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const RESOURCE_ID_RE = /^(pages|worker|route):(.+)$/;
const RESOURCE_KINDS: readonly ResourceKind[] = ['pages', 'worker', 'route'];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isResourceKind(value: unknown): value is ResourceKind {
  return typeof value === 'string' && (RESOURCE_KINDS as readonly string[]).includes(value);
}

export function isResourceName(value: unknown): value is string {
  return typeof value === 'string' && RESOURCE_NAME_RE.test(value);
}

export function isSafeRoutePattern(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && /^\S+$/.test(value);
}

export function parseResourceId(resourceId: string): { kind: ResourceKind; name: string } | undefined {
  const match = RESOURCE_ID_RE.exec(resourceId);
  if (match === null) return undefined;
  const rawKind = match[1];
  const name = match[2];
  if (!isResourceKind(rawKind) || name === undefined || name.length === 0) return undefined;
  if (rawKind === 'route') {
    if (!isSafeRoutePattern(name)) return undefined;
  } else if (!isResourceName(name)) {
    return undefined;
  }
  return { kind: rawKind, name };
}
