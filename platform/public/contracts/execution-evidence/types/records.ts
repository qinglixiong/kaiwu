/** Hand-authored structural types mirroring the normative execution-evidence and authorization-record JSON Schemas. */

export type ExecutionEvidenceResult = 'passed' | 'failed' | 'partial' | 'not-run' | 'inconclusive' | 'incomplete';

export type ExecutionEvidenceKind =
  | 'schema'
  | 'semantic'
  | 'test'
  | 'build'
  | 'runtime'
  | 'integration'
  | 'security'
  | 'run'
  | 'deploy'
  | 'review'
  | 'conformance';

export type CommandResultStatus = 'passed' | 'failed' | 'not-run';

export interface ExecutionCommandResult {
  readonly command: string;
  readonly status: CommandResultStatus;
  readonly exitCode?: number;
  readonly durationMs?: number;
  readonly outputDigest?: string;
  readonly summary?: string;
}

export type CiRunResult = 'passed' | 'failed' | 'pending' | 'cancelled' | 'skipped' | 'not-run';

export interface CiRun {
  readonly provider: string;
  readonly runId: string;
  readonly result: CiRunResult;
  readonly headSha?: string;
  readonly url?: string;
}

export interface EvidenceArtifact {
  readonly path: string;
  readonly digest: string;
}

export interface ExecutionEvidenceRecord {
  readonly schema: 'kaiwu.execution-evidence/1';
  readonly evidenceId: string;
  readonly evidenceKind: ExecutionEvidenceKind;
  readonly subjectRef: string;
  readonly subjectVersion?: string;
  readonly commitSha?: string;
  readonly result: ExecutionEvidenceResult;
  readonly executedAt?: string;
  readonly commands: readonly ExecutionCommandResult[];
  readonly ci?: CiRun;
  readonly unverified: readonly string[];
  readonly authorizationRef?: string;
  readonly artifacts?: readonly EvidenceArtifact[];
}

export type AuthorizationAction =
  | 'production-deploy'
  | 'paid-resource'
  | 'real-account'
  | 'external-send'
  | 'sensitive-permission'
  | 'irreversible-delete'
  | 'license-change'
  | 'data-migration'
  | 'other';

export interface AuthorizationActor {
  readonly kind: 'human' | 'agent' | 'service';
  readonly id: string;
  readonly displayName?: string;
}

export interface AuthorizationApprover {
  readonly id: string;
  readonly displayName?: string;
}

export interface AuthorizationScope {
  readonly resources: readonly string[];
  readonly actions: readonly string[];
  readonly environment?: string;
  readonly target?: string;
}

export interface AuthorizationRecord {
  readonly schema: 'kaiwu.authorization-record/1';
  readonly authorizationId: string;
  readonly action: AuthorizationAction;
  readonly actor: AuthorizationActor;
  readonly approvedBy: AuthorizationApprover;
  readonly scope: AuthorizationScope;
  readonly grantedAt: string;
  readonly expiresAt: string;
  readonly reason?: string;
  readonly evidenceRef?: string;
  readonly revokedAt?: string;
  readonly revocationReason?: string;
}
