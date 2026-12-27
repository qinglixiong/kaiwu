import { createHash } from 'node:crypto';
import { canonicalJson } from '../canonical.ts';

/** SHA-256 helpers for objects whose own digest field is excluded before hashing. */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function digestText(text: string): string {
  return 'sha256:' + sha256Hex(text);
}

export function digestJson(value: unknown): string {
  return digestText(canonicalJson(value));
}

/**
 * Compute the digest of a JSON object excluding the named digest field itself.
 * This is the single rule for every business object carrying its own digest
 * (releaseManifest, deploymentManifest, cleanupPlan, hostCapabilityProfile, authorization binding).
 */
export function digestObjectExcludingField(value: Readonly<Record<string, unknown>>, field: string): string {
  const clone: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key !== field) clone[key] = child;
  }
  return digestJson(clone);
}

/** `profileDigest = sha256(RFC8785(profile − profileDigest))`. */
export function computeProfileDigest(profile: Readonly<Record<string, unknown>>): string {
  return digestObjectExcludingField(profile, 'profileDigest');
}

/** Verify a Host Capability Profile's self-excluded digest. Never mutates the input. */
export function verifyHostCapabilityProfileDigest(profile: Readonly<Record<string, unknown>>): boolean {
  const declared = profile.profileDigest;
  if (typeof declared !== 'string') return false;
  try {
    return computeProfileDigest(profile) === declared;
  } catch {
    return false;
  }
}