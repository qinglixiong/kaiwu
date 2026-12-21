/**
 * 动作 → 判定策略的解析（PEP 侧）：项目动作表、rpc 方法表与壳动作表的声明在这里归一成 `AccessPolicy`。
 * 缺声明 = 拒绝（missingPolicy 交给调用方记审计后 403），不按动作名猜权限。
 */
import type { AccessPolicy } from '@kernel/domain/policy.ts'
import type { ActionLevel } from './action-access.ts'
import { PROJECT_ACTION_ACCESS, RPC_METHOD_ACCESS } from './action-access.ts'
import { toPolicy } from './server-guard.ts'

export interface ResolvedProjectPolicy {
  policy: AccessPolicy
  auditAction: string
  targetArgs: Record<string, unknown>
  missingPolicy?: boolean
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

export function resolveProjectPolicy(action: string, level: ActionLevel, body: Record<string, unknown>): ResolvedProjectPolicy {
  if (action === 'rpc') {
    const method = str(body.method)
    const access = RPC_METHOD_ACCESS[method]
    if (!access) {
      return {
        policy: toPolicy({ level: 'authed', permission: null, audit: 'write' }),
        auditAction: `rpc.${method || '(empty)'}`, targetArgs: body, missingPolicy: true,
      }
    }
    const first = Array.isArray(body.args) ? body.args[0] : undefined
    return {
      policy: toPolicy({ level: 'authed', ...access }), auditAction: `rpc.${method}`,
      targetArgs: first && typeof first === 'object' ? first as Record<string, unknown> : body,
    }
  }
  const access = PROJECT_ACTION_ACCESS[action]
  if (!access) {
    return {
      policy: toPolicy({ level: 'manage', permission: null, audit: 'write' }),
      auditAction: action, targetArgs: body, missingPolicy: true,
    }
  }
  return { policy: toPolicy({ level, ...access }), auditAction: action, targetArgs: body }
}