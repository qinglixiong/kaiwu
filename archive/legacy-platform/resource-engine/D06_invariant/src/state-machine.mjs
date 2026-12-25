/**
 * D06 不变量与规则层 · 状态迁移守卫（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Vernon《Implementing DDD》状态机模式——合法状态迁移是业务不变量，
 * 非法迁移失败关闭（默认拒绝），同状态视为幂等允许。
 * 迁移源：foundation/kernel/domain/state-machine.ts（语义一致，错误改为具名 InvariantViolation）。
 */
import { InvariantViolation } from './invariant.mjs';

/** 是否允许 from → to；同状态视为允许（幂等）；未声明状态一律拒绝。 */
export function canTransition(transitions, from, to) {
  if (from === to) return true;
  const allowed = transitions?.[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

/** 不合法立即抛 InvariantViolation；合法静默通过。 */
export function assertTransition(transitions, from, to, label = '状态迁移') {
  if (!canTransition(transitions, from, to)) {
    throw new InvariantViolation('STATE_TRANSITION_ILLEGAL', `${label}不允许：${from} → ${to}`, {
      from,
      to,
      allowed: Array.isArray(transitions?.[from]) ? [...transitions[from]] : [],
    });
  }
  return to;
}

/** 纯迁移：合法返回 to，非法抛错（不修改任何状态）。 */
export function nextState(transitions, from, to, label = '状态迁移') {
  return assertTransition(transitions, from, to, label);
}

/**
 * 小型状态机持有器：把「当前状态」封装在一处，所有迁移走同一守卫。
 * transitions 在创建时拷贝并冻结，外部后续改动不影响已建状态机。
 */
export function createStateMachine({ transitions, initial, label = '状态迁移' }) {
  if (!transitions || typeof transitions !== 'object') throw new TypeError('createStateMachine 需要 transitions 对象');
  if (typeof initial !== 'string' || !initial) throw new TypeError('createStateMachine 需要 initial 状态');
  const table = Object.freeze(Object.fromEntries(
    Object.entries(transitions).map(([from, targets]) => [from, Object.freeze([...targets])]),
  ));
  let state = initial;
  return Object.freeze({
    get state() { return state; },
    can(to) { return canTransition(table, state, to); },
    is(...states) { return states.includes(state); },
    transition(to) {
      assertTransition(table, state, to, label);
      state = to;
      return state;
    },
    allowed() { return [...(table[state] ?? [])]; },
  });
}
