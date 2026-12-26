import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { CapabilityContract } from '../../../capability-contract/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { analyzeProjectManifest } from './analyze.ts';

/** Caller-supplied Capability Contract set; this module never searches the filesystem or the network. */
export interface ProjectCapabilityLinkOptions {
  readonly contracts: readonly CapabilityContract[];
}

export type ProjectCapabilityLinkStatus = 'resolved' | 'missing' | 'version-mismatch';

export interface ProjectCapabilityLinkReference {
  readonly refId: string;
  readonly capabilityId: string;
  readonly contractVersion: string;
  readonly role: 'provides' | 'consumes';
  readonly status: ProjectCapabilityLinkStatus;
  readonly moduleIds: readonly string[];
}

/**
 * Link report of one Project: identity, version, role, status and the referencing Modules only.
 * Capability Contract bodies (`operations`, `types`, `stateModel`, ...) are never copied here, so the
 * Project Manifest stays the single owner of references and S04 stays the single owner of semantics.
 */
export interface ProjectCapabilityLinkReport {
  readonly projectId: string;
  readonly references: readonly ProjectCapabilityLinkReference[];
  readonly provides: readonly string[];
  readonly consumes: readonly string[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function contractKey(capabilityId: string, contractVersion: string): string {
  return `${capabilityId}@${contractVersion}`;
}

/**
 * Validate the S03 × S04 boundary of one Project Manifest against an explicit Capability Contract set:
 * every declared `capabilityRefs` entry must resolve to a contract with the exact declared version, and
 * duplicate `(capabilityId, contractVersion)` inputs are rejected so "which contract won" never depends
 * on input order.
 *
 * Reference integrity inside a single manifest (dangling `refId`, `provides`/`consumes` direction) is
 * owned by `analyzeProjectManifest` and reused here instead of being re-implemented.
 */
export function validateProjectCapabilityLinks(
  manifest: ProjectManifest,
  options: ProjectCapabilityLinkOptions,
): Result<ProjectCapabilityLinkReport> {
  const analysis = analyzeProjectManifest(manifest);
  if (!analysis.ok) return { ok: false, diagnostics: analysis.diagnostics };

  const diagnostics: Diagnostic[] = [];

  const availableVersions = new Map<string, Set<string>>();
  const seenContracts = new Map<string, number>();
  options.contracts.forEach((contract, index) => {
    const key = contractKey(contract.capabilityId, contract.contractVersion);
    const previousIndex = seenContracts.get(key);
    if (previousIndex !== undefined) {
      diagnostics.push({
        code: 'DUPLICATE_CAPABILITY_CONTRACT_INPUT',
        severity: 'error',
        pointer: `/contracts/${index}`,
        subjectRef: contract.capabilityId,
        message: `Capability Contract 输入重复：${key} 已由 /contracts/${previousIndex} 提供，请只传入一次。`,
      });
      return;
    }
    seenContracts.set(key, index);
    const versions = availableVersions.get(contract.capabilityId) ?? new Set<string>();
    versions.add(contract.contractVersion);
    availableVersions.set(contract.capabilityId, versions);
  });

  const moduleIdsByRef = new Map<string, string[]>();
  for (const module of manifest.modules) {
    for (const refId of [...module.provides, ...module.consumes]) {
      const list = moduleIdsByRef.get(refId) ?? [];
      if (!list.includes(module.moduleId)) list.push(module.moduleId);
      moduleIdsByRef.set(refId, list);
    }
  }

  const references: ProjectCapabilityLinkReference[] = [];
  manifest.capabilityRefs.forEach((reference, index) => {
    const versions = availableVersions.get(reference.capabilityId);
    let status: ProjectCapabilityLinkStatus;
    if (versions === undefined) {
      status = 'missing';
      diagnostics.push({
        code: 'CAPABILITY_LINK_CONTRACT_MISSING',
        severity: 'error',
        pointer: `/capabilityRefs/${index}`,
        subjectRef: reference.refId,
        message: `capabilityRefs 引用的能力契约 ${contractKey(reference.capabilityId, reference.contractVersion)} 未在传入的 contracts 中提供。`,
      });
    } else if (!versions.has(reference.contractVersion)) {
      status = 'version-mismatch';
      diagnostics.push({
        code: 'CAPABILITY_LINK_VERSION_MISMATCH',
        severity: 'error',
        pointer: `/capabilityRefs/${index}`,
        subjectRef: reference.refId,
        message: `capabilityRefs 期望 ${reference.capabilityId}@${reference.contractVersion}，实际可用版本：${[...versions].sort(compareText).join(', ')}。`,
      });
    } else {
      status = 'resolved';
    }

    references.push({
      refId: reference.refId,
      capabilityId: reference.capabilityId,
      contractVersion: reference.contractVersion,
      role: reference.role,
      status,
      moduleIds: [...(moduleIdsByRef.get(reference.refId) ?? [])].sort(compareText),
    });
  });

  references.sort((a, b) => compareText(a.refId, b.refId));
  const sorted = sortDiagnostics(diagnostics);
  if (sorted.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sorted };
  }

  const resolvedRoles = (role: ProjectCapabilityLinkReference['role']): readonly string[] =>
    [...new Set(references.filter((reference) => reference.role === role).map((reference) => reference.capabilityId))].sort(compareText);

  return {
    ok: true,
    value: deepFreeze({
      projectId: manifest.projectId,
      references,
      provides: resolvedRoles('provides'),
      consumes: resolvedRoles('consumes'),
    } satisfies ProjectCapabilityLinkReport),
    diagnostics: sorted,
  };
}
