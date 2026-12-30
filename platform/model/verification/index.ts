/**
 * Verification 纯聚合层：把 Schema 校验、模型图不变量、共址实现注册表校验、存储 TCK 与 HTTP 契约探针的结果
 * 汇总成一份机器可读报告，并把失败项统一映射为 PlanItem[] 修复清单。
 *
 * 本文件零 node:* / 零 IO；执行器见 ./node.ts。
 */
import { compareCodePoints, createPlanItem, modelRefKey, normalizePlanItems } from '../shared/index.ts';
import type { ModelRef, PlanItem } from '../shared/index.ts';

export const MODEL_VERIFICATION_SCHEMA = 'kaiwu.model-verification/1' as const;

export type VerificationCheckKind = 'schema' | 'graph' | 'conformance' | 'probe' | 'tck' | 'registry';

export interface ModelVerificationCheck {
  readonly id: string;
  readonly kind: VerificationCheckKind;
  readonly target: string;
  readonly status: 'passed' | 'failed' | 'skipped';
  readonly summary: string;
  readonly details?: unknown;
  /** 失败时关联的模型引用（用于生成精确的 PlanItem.targetRef）。 */
  readonly relatedRef?: ModelRef;
}

export interface ModelVerificationReport {
  readonly schema: typeof MODEL_VERIFICATION_SCHEMA;
  /** 只有实际执行且 0 失败才算 true；空验证集一律 false，杜绝「什么都没测却放行」。 */
  readonly ok: boolean;
  readonly status: 'passed' | 'failed' | 'not-run';
  readonly counts: { readonly passed: number; readonly failed: number; readonly skipped: number };
  readonly checks: readonly ModelVerificationCheck[];
  readonly planItems: readonly PlanItem[];
}

export function checkSortKey(c: ModelVerificationCheck): string {
  return `${c.kind}|${c.id}|${c.target}`;
}

export function planItemForCheck(c: ModelVerificationCheck): PlanItem | null {
  if (c.status !== 'failed') return null;
  const fallbackRef: ModelRef = { group: 'composition', kind: 'VerificationTarget', name: 'verification-suite' };
  const targetRef = c.relatedRef ?? fallbackRef;
  const actionKind = c.kind === 'graph' || c.kind === 'schema' || c.kind === 'registry'
    ? 'resolve-known-gap'
    : 'implement-realization';
  return createPlanItem({
    id: `verification:${c.kind}:${c.id}:${c.target}`.replace(/\s+/g, '-'),
    actionKind,
    priority: c.kind === 'graph' || c.kind === 'schema' ? 'P1' : 'P2',
    targetRef,
    title: `修复验证未通过项：${c.target}`,
    why: `[${c.kind}] ${c.summary}（相关模型：${modelRefKey(targetRef)}）。修复后重新运行同一验证探针/TCK，不要跳过检查或删测试。`,
  });
}

export function summarizeVerification(checks: readonly ModelVerificationCheck[]): ModelVerificationReport {
  const sorted = [...checks].sort((a, b) => compareCodePoints(checkSortKey(a), checkSortKey(b)));
  const counts = {
    passed: sorted.filter((c) => c.status === 'passed').length,
    failed: sorted.filter((c) => c.status === 'failed').length,
    skipped: sorted.filter((c) => c.status === 'skipped').length,
  };
  const planItems = normalizePlanItems(
    sorted.map((c) => planItemForCheck(c)).filter((p): p is PlanItem => p !== null),
  );
  return {
    schema: MODEL_VERIFICATION_SCHEMA,
    ok: counts.failed === 0 && counts.passed > 0,
    status: counts.failed > 0 ? 'failed' : counts.passed > 0 ? 'passed' : 'not-run',
    counts,
    checks: sorted,
    planItems,
  };
}
