/**
 * 统一整改计划契约（Plan Contract）：规范期望（PIM）与代码实现（PSM）差距的唯一机器可读载体。
 * Conformance 合规引擎与 Composition 形态求解引擎共同产出 PlanItem[]，禁止各自发明不同形状的目标差距结构。
 */
import { modelRefKey } from './ref.ts';
import type { ModelRef } from './types.ts';

export type PlanActionKind =
  | 'implement-realization'
  | 'define-operation-contract'
  | 'implement-operation-route'
  | 'resolve-known-gap';

export interface PlanItem {
  readonly id: string;
  readonly actionKind: PlanActionKind;
  readonly priority: 'P1' | 'P2';
  readonly targetRef: ModelRef;
  readonly relatedRefs: readonly ModelRef[];
  readonly title: string;
  readonly why: string;
}

export interface PlanItemInput {
  readonly id: string;
  readonly actionKind: PlanActionKind;
  readonly priority: 'P1' | 'P2';
  readonly targetRef: ModelRef;
  readonly relatedRefs?: readonly ModelRef[];
  readonly title: string;
  readonly why: string;
}

export function createPlanItem(input: PlanItemInput): PlanItem {
  return {
    id: input.id,
    actionKind: input.actionKind,
    priority: input.priority,
    targetRef: input.targetRef,
    relatedRefs: input.relatedRefs ?? [],
    title: input.title,
    why: input.why,
  };
}

/** 纯代码点比较：不依赖运行环境的 locale 排序规则，保证跨机器字节级确定性。 */
export function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 按 id 去重（保留首个），再按 P1 优先、id 字典序稳定排序。 */
export function normalizePlanItems(items: readonly PlanItem[]): PlanItem[] {
  const seen = new Set<string>();
  const deduped: PlanItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    deduped.push(item);
  }
  deduped.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'P1' ? -1 : 1;
    return compareCodePoints(a.id, b.id);
  });
  return deduped;
}

export function planTargetKey(item: PlanItem): string {
  return modelRefKey(item.targetRef);
}
