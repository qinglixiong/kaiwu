/** 平台统一触发契约：closed / hover / pinned 三态迁移的唯一实现。
 * 无框架、无 DOM；函数本身就是唯一源，浏览器内联的 TRIGGER_STATE_MACHINE 由这些函数的
 * 源码投影而来（toString），因此 TS 侧直接调用与浏览器内联永远是同一份实现，不维护第二份副本。
 *
 * 防的事故：浮层在 hover 已开时点击被误关、pinned 态被指针离开或宿主异步重绘悄悄收起、
 * 不同浮层组件各自实现一套开关导致行为不一致。
 * 退出条件：所有消费方迁移到替代公共原语且平台桶零引用后删除。
 */
import type { TriggerDecision, TriggerState } from '../contract.d.ts';

export function initialTriggerState(): TriggerState {
  return { mode: 'closed', level: -1 };
}

export function decideTriggerHover(state: TriggerState, level: number): TriggerDecision {
  if (state.mode !== 'closed') return { next: state, action: 'none' };
  return { next: { mode: 'hover', level }, action: 'open' };
}

/** 幂等打开：closed → pinned；已钉住同层保持不动；其余切换到该层（select 的程序化打开走这里）。 */
export function decideTriggerOpen(state: TriggerState, level: number): TriggerDecision {
  if (state.mode === 'pinned' && state.level === level) return { next: state, action: 'none' };
  return { next: { mode: 'pinned', level }, action: state.mode === 'closed' ? 'open' : 'switch' };
}

export function decideTriggerClick(state: TriggerState, level: number): TriggerDecision {
  if (state.mode === 'hover' && state.level === level) {
    return { next: { mode: 'pinned', level }, action: 'promote' };
  }
  if (state.mode === 'pinned' && state.level === level) {
    return { next: initialTriggerState(), action: 'close' };
  }
  return { next: { mode: 'pinned', level }, action: 'switch' };
}

export function decidePointerLeave(state: TriggerState): TriggerDecision {
  if (state.mode !== 'hover') return { next: state, action: 'none' };
  return { next: initialTriggerState(), action: 'close' };
}

export function decideDismiss(state: TriggerState): TriggerDecision {
  if (state.mode === 'closed') return { next: state, action: 'none' };
  return { next: initialTriggerState(), action: 'close' };
}

const TRIGGER_FUNCTIONS = [
  initialTriggerState,
  decideTriggerHover,
  decideTriggerOpen,
  decideTriggerClick,
  decidePointerLeave,
  decideDismiss,
] as const;

/** 浏览器运行时的内联片段：由上面同一批函数投影，不手写第二份。 */
export const TRIGGER_STATE_MACHINE: string = TRIGGER_FUNCTIONS.map((fn) => fn.toString()).join('\n');
