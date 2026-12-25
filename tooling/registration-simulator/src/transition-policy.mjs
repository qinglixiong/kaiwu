// 显式 Registration 状态转换策略：禁止任意事件直接写任意状态；revoked 为终态。
export const ALLOWED_TRANSITIONS = Object.freeze({
  pending: ['verifying', 'pending', 'suspended', 'rejected', 'revoked'],
  verifying: ['verified', 'retrying', 'pending', 'suspended', 'rejected', 'archived', 'stale', 'revoked'],
  retrying: ['verifying', 'stale', 'suspended', 'revoked'],
  verified: ['verifying', 'stale', 'suspended', 'archived', 'revoked'],
  stale: ['verifying', 'pending', 'suspended', 'revoked'],
  suspended: ['verifying', 'pending', 'revoked'],
  rejected: ['pending', 'revoked'],
  archived: ['verifying', 'pending', 'revoked'],
  revoked: [],
});

export function assertTransition(from, to) {
  if (from === to) return;
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    const e = new Error(`INVALID_TRANSITION:${from}->${to}`);
    e.code = 'INVALID_TRANSITION';
    throw e;
  }
}

export function isTerminal(status) {
  return status === 'revoked';
}
