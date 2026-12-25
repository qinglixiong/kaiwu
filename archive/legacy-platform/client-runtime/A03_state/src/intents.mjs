// A03 状态层 · A02 意图到状态动作的翻译（A03 只消费意图，不接触 DOM 事件）
// 意图 id 与载荷字段形状来自 A02 冻结契约 dist/interaction-contracts.json（只读），测试会核对每个被消费的 id 都存在。
// 不归状态层的意图（dialog/tabs/toast/navigation…）返回空数组，由用例层 A04 消费。

import { formActions, selectionActions } from './actions.mjs';

const stateIntents = {
  'input.change': (p) => [formActions.change(p.field, p.value, p.composing === true)],
  'input.commit': (p) => [formActions.commit(p.field, p.value)],
  'input.clear': (p) => [formActions.clear(p.field)],
  'input.paste': (p) => [formActions.paste(p.field, p.text, p.truncated === true)],
  'select.change': (p) => [formActions.change(p.field, p.value == null ? '' : String(p.value))],
  'form.reset': () => [formActions.reset()],
  'table.row.select': (p) => [selectionActions.toggle(p.rowId, p.additive === true)],
  'table.row.focus': (p) => [selectionActions.focus(p.rowId)],
};

/**
 * 把一条 A02 意图翻译成零到多条 A03 状态动作。
 * @param {{ id: string, payload?: Record<string, unknown> }} intent
 * @returns {Array<{type: string, payload?: unknown}>}
 */
export function intentToActions(intent) {
  if (!intent || typeof intent.id !== 'string') return [];
  const map = stateIntents[intent.id];
  if (!map) return [];
  return map(intent.payload ?? {});
}

/** 状态层消费的意图 id 清单（测试用来与 A02 契约比对） */
export const STATE_INTENT_IDS = Object.freeze(Object.keys(stateIntents));

/** 订阅 A02 分发包：把每条意图翻译后派发进 store，返回退订函数 */
export function connectIntents(store, subscribeToIntents) {
  return subscribeToIntents((intent) => {
    for (const action of intentToActions(intent)) store.dispatch(action);
  });
}
