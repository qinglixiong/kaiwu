// 显式 Registration 状态转换策略：禁止任意事件直接写任意状态；revoked 为终态。
import type { RegistrationStatus } from '../../shared/contract-types.ts';

const TRANSITIONS: Record<RegistrationStatus, readonly RegistrationStatus[]> = {
  pending: ['verifying', 'pending', 'suspended', 'rejected', 'revoked'],
  verifying: ['verified', 'retrying', 'pending', 'suspended', 'rejected', 'archived', 'stale', 'revoked'],
  retrying: ['verifying', 'stale', 'suspended', 'revoked'],
  verified: ['verifying', 'stale', 'suspended', 'archived', 'revoked'],
  stale: ['verifying', 'pending', 'suspended', 'revoked'],
  suspended: ['verifying', 'pending', 'revoked'],
  rejected: ['pending', 'revoked'],
  archived: ['verifying', 'pending', 'revoked'],
  revoked: [],
};

export const ALLOWED_TRANSITIONS: Readonly<Record<RegistrationStatus, readonly RegistrationStatus[]>> = Object.freeze(TRANSITIONS);

const isRegistrationStatus = (v: string): v is RegistrationStatus => Object.prototype.hasOwnProperty.call(ALLOWED_TRANSITIONS, v);

export function assertTransition(from: string, to: string): void {
  if (from === to) return;
  const allowed = isRegistrationStatus(from) ? ALLOWED_TRANSITIONS[from] : undefined;
  if (!allowed?.includes(to as RegistrationStatus)) {
    const e = Object.assign(new Error(`INVALID_TRANSITION:${from}->${to}`), { code: 'INVALID_TRANSITION' });
    throw e;
  }
}

export function isTerminal(status: string): boolean {
  return status === 'revoked';
}
