import { createHash } from 'node:crypto';
import { canonicalJson } from '../../host-capability/src/canonical.ts';
import type {
  AuthorizationBinding,
  CleanupPlan,
  DeploymentEvent,
  DeploymentEventEnvelope,
  DeploymentManifest,
  Digest,
  ReleaseManifest,
  StepRef,
  CleanupPreauthorization,
} from '../types/index.js';

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function digestText(text: string): string {
  return 'sha256:' + sha256Hex(text);
}

export function digestJson(value: unknown): Digest {
  return digestText(canonicalJson(value)) as Digest;
}

/**
 * Business object digest rule: sha256(RFC8785(object excluding its own digest field)).
 * Never mutates the input.
 */
export function digestObjectExcludingField(value: object, field: string): Digest {
  const record = value as Record<string, unknown>;
  const clone: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    if (key !== field) clone[key] = child;
  }
  return digestJson(clone);
}

export function computeReleaseManifestDigest(value: object): Digest {
  return digestObjectExcludingField(value, 'releaseDigest');
}

export function verifyReleaseManifestDigest(value: ReleaseManifest | object): boolean {
  const declared = (value as { releaseDigest?: unknown }).releaseDigest;
  if (typeof declared !== 'string') return false;
  try { return computeReleaseManifestDigest(value) === declared; } catch { return false; }
}

export function computeDeploymentManifestDigest(value: object): Digest {
  return digestObjectExcludingField(value, 'deploymentManifestDigest');
}

export function verifyDeploymentManifestDigest(value: DeploymentManifest | object): boolean {
  const declared = (value as { deploymentManifestDigest?: unknown }).deploymentManifestDigest;
  if (typeof declared !== 'string') return false;
  try { return computeDeploymentManifestDigest(value) === declared; } catch { return false; }
}

export function computeCleanupPlanDigest(value: object): Digest {
  return digestObjectExcludingField(value, 'cleanupPlanDigest');
}

export function verifyCleanupPlanDigest(value: CleanupPlan | object): boolean {
  const declared = (value as { cleanupPlanDigest?: unknown }).cleanupPlanDigest;
  if (typeof declared !== 'string') return false;
  try { return computeCleanupPlanDigest(value) === declared; } catch { return false; }
}

/** Binding digest covers the complete binding object excluding bindingDigest itself. */
export function computeBindingDigest(binding: object): Digest {
  return digestObjectExcludingField(binding, 'bindingDigest');
}

export function verifyBindingDigest(binding: AuthorizationBinding | object): boolean {
  const declared = (binding as { bindingDigest?: unknown }).bindingDigest;
  if (typeof declared !== 'string') return false;
  try { return computeBindingDigest(binding) === declared; } catch { return false; }
}

/** stepPlanDigest covers only the normalized steps array (not the envelope or manifest). */
export function computeStepPlanDigest(steps: readonly StepRef[]): Digest {
  return digestJson(steps as unknown[]);
}

/**
 * Event digest rule: sha256(RFC8785(event excluding eventDigest)), including seq/prevEventDigest.
 * SHA-256/RFC8785 self-referential protection: eventDigest is excluded before hashing.
 */
export function computeEventDigest(event: Omit<DeploymentEventEnvelope, 'eventDigest'> | object): Digest {
  return digestObjectExcludingField(event, 'eventDigest');
}

export function verifyEventDigest(event: DeploymentEvent | object): boolean {
  const declared = (event as { eventDigest?: unknown }).eventDigest;
  if (typeof declared !== 'string') return false;
  try { return computeEventDigest(event) === declared; } catch { return false; }
}

/**
 * Cleanup preauthorization sub-clause expiry guard:
 * parent cleanup.expiresAt must not exceed parent binding.expiresAt.
 */
export function cleanupPreauthWithinParent(
  cleanup: CleanupPreauthorization | { onFailure: false },
  parentExpiresAt: string,
): boolean {
  if (cleanup.onFailure !== true) return true;
  const cleanupMs = Date.parse(cleanup.expiresAt);
  const parentMs = Date.parse(parentExpiresAt);
  if (!Number.isFinite(cleanupMs) || !Number.isFinite(parentMs)) return false;
  return cleanupMs <= parentMs;
}
