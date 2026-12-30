/**
 * Select 可移植核心（S05 Portable Core）—— 纯状态机。
 *
 * 约束（见架构文档《平台可移植核心与宿主绑定架构》T10）：
 * - 不依赖 DOM、框架、浏览器全局、Node API 或平台仓库路径；
 * - 不读时钟、不访问全局、不触发 callback、不写 storage、不直接操作 DOM；
 * - effects 只表达已发生的语义通知，由绑定层在一次 transition 完成后按顺序交付。
 */

import {
  decideDismiss,
  decideTriggerClick,
  decideTriggerOpen,
  initialTriggerState,
  type TriggerState,
} from '../../../primitives/trigger-contract/index.ts';

export type SelectValue = string | number;

export interface SelectOption {
  readonly value: SelectValue;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}

export interface SelectModel {
  readonly options: readonly SelectOption[];
  readonly disabled: boolean;
}

export interface SelectState {
  readonly value: SelectValue | undefined;
  readonly open: boolean;
  readonly activeIndex: number;
}

export type SelectAction =
  | { readonly type: 'open' }
  | { readonly type: 'close' }
  | { readonly type: 'toggle' }
  | { readonly type: 'move'; readonly delta: number }
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'keydown'; readonly key: string }
  | { readonly type: 'set-value'; readonly value: SelectValue | undefined }
  | { readonly type: 'replace-options'; readonly options: readonly SelectOption[] }
  | { readonly type: 'dispose' };

export type SelectEffect =
  | { readonly type: 'value-changed'; readonly value: SelectValue }
  | { readonly type: 'open-changed'; readonly open: boolean };

export interface SelectTransition {
  readonly state: SelectState;
  readonly effects: readonly SelectEffect[];
  readonly handled: boolean;
}

export function isSelectValue(value: unknown): value is SelectValue {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

/**
 * 结构校验并规范化 options。空数组合法（核心允许空选项），非法结构抛出 TypeError。
 * 返回值是冻结的副本，调用方修改原数组不会影响核心状态。
 */
export function normalizeOptions(input: unknown): readonly SelectOption[] {
  if (!Array.isArray(input)) throw new TypeError('Select options 必须是数组');
  return Object.freeze(
    input.map((item: unknown): SelectOption => {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        throw new TypeError('Select 选项必须是 { value, label, disabled? }');
      }
      const record = item as Record<string, unknown>;
      if (!isSelectValue(record['value']) || typeof record['label'] !== 'string') {
        throw new TypeError('Select 选项必须是 { value, label, disabled? }（value 为 string | number，label 为 string）');
      }
      if (record['disabled'] !== undefined && typeof record['disabled'] !== 'boolean') {
        throw new TypeError('Select 选项 disabled 必须是布尔值');
      }
      return Object.freeze({
        value: record['value'],
        label: record['label'],
        ...(record['disabled'] === true ? { disabled: true } : {}),
      });
    }),
  );
}

export function createSelectModel(input: {
  options?: readonly SelectOption[] | unknown;
  disabled?: boolean | undefined;
} = {}): SelectModel {
  const options = normalizeOptions(input.options ?? []);
  if (input.disabled !== undefined && typeof input.disabled !== 'boolean') {
    throw new TypeError('Select model disabled 必须是布尔值');
  }
  return Object.freeze({ options, disabled: input.disabled === true });
}

export function indexOfValue(options: readonly SelectOption[], value: SelectValue | undefined): number {
  if (value === undefined) return -1;
  return options.findIndex((option) => option.value === value);
}

export function firstEnabledIndex(options: readonly SelectOption[]): number {
  return options.findIndex((option) => !option.disabled);
}

function nearestEnabledIndex(options: readonly SelectOption[], start: number): number {
  const length = options.length;
  if (length === 0) return -1;
  const normalized = Math.min(Math.max(start, 0), length - 1);
  if (!options[normalized]?.disabled) return normalized;
  for (let distance = 1; distance < length; distance++) {
    const forward = (normalized + distance) % length;
    if (!options[forward]?.disabled) return forward;
    const backward = (normalized - distance + length) % length;
    if (!options[backward]?.disabled) return backward;
  }
  return -1;
}

/** 打开时 activeIndex 对齐当前 value；value 不存在时取首个 enabled option，否则 -1。 */
export function alignActiveIndexForOpen(options: readonly SelectOption[], value: SelectValue | undefined): number {
  const found = indexOfValue(options, value);
  if (found >= 0) return found;
  return firstEnabledIndex(options);
}

/** 选择器只用到触发契约里的 closed / pinned 两态：open 映射为 pinned（level 恒为 0），从不调用 hover。 */
function triggerOf(open: boolean): TriggerState {
  return open ? { mode: 'pinned', level: 0 } : { mode: 'closed', level: -1 };
}

function isTriggerOpen(trigger: TriggerState): boolean {
  return trigger.mode !== 'closed';
}

/** 初始状态：空/有值/无效值都不预先高亮任意选项（无效值 activeIndex=-1）。 */
export function initialSelectState(model: SelectModel, value: SelectValue | undefined = undefined): SelectState {
  if (value !== undefined && !isSelectValue(value)) throw new TypeError('Select value 必须是 string | number | undefined');
  return Object.freeze({ value, open: isTriggerOpen(initialTriggerState()), activeIndex: indexOfValue(model.options, value) });
}

function openState(state: SelectState, model: SelectModel): SelectTransition {
  const activeIndex = alignActiveIndexForOpen(model.options, state.value);
  const opened = !state.open;
  const decision = decideTriggerOpen(triggerOf(state.open), 0);
  const nextOpen = isTriggerOpen(decision.next);
  const next = state.open === nextOpen && state.activeIndex === activeIndex
    ? state
    : Object.freeze({ ...state, open: nextOpen, activeIndex });
  return Object.freeze({
    state: next,
    effects: opened ? Object.freeze([Object.freeze({ type: 'open-changed' as const, open: true })]) : Object.freeze([]),
    handled: true,
  });
}

function closeState(state: SelectState): SelectTransition {
  const decision = decideDismiss(triggerOf(state.open));
  const nextOpen = isTriggerOpen(decision.next);
  if (nextOpen === state.open) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  return Object.freeze({
    state: Object.freeze({ ...state, open: nextOpen }),
    effects: Object.freeze([Object.freeze({ type: 'open-changed' as const, open: nextOpen })]),
    handled: true,
  });
}

function moveState(state: SelectState, model: SelectModel, delta: number): SelectTransition {
  if (!Number.isFinite(delta) || delta === 0) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  if (!state.open) return openState(state, model);
  const options = model.options;
  const length = options.length;
  if (length === 0) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  const step = delta > 0 ? 1 : -1;
  let cursor = state.activeIndex;
  if (cursor < 0 || cursor >= length) {
    cursor = step > 0 ? -1 : length;
  }
  for (let count = 0; count < length; count++) {
    cursor = (cursor + step + length) % length;
    if (!options[cursor]?.disabled) {
      if (cursor === state.activeIndex) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
      return Object.freeze({
        state: Object.freeze({ ...state, activeIndex: cursor }),
        effects: Object.freeze([]),
        handled: true,
      });
    }
  }
  return Object.freeze({ state, effects: Object.freeze([]), handled: true });
}

function selectState(state: SelectState, model: SelectModel, index: number): SelectTransition {
  if (!Number.isInteger(index)) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  const option = model.options[index];
  if (!option || option.disabled) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  const valueChanged = state.value !== option.value;
  const wasOpen = state.open;
  // 确认候选项后收起属于触发契约的显式关闭入口（decideDismiss），不另写关闭规则。
  const nextOpen = isTriggerOpen(decideDismiss(triggerOf(wasOpen)).next);
  const effects: SelectEffect[] = [];
  if (valueChanged) effects.push(Object.freeze({ type: 'value-changed' as const, value: option.value }));
  if (wasOpen && !nextOpen) effects.push(Object.freeze({ type: 'open-changed' as const, open: false }));
  if (!valueChanged && state.activeIndex === index && !wasOpen) {
    return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  }
  return Object.freeze({
    state: Object.freeze({ value: option.value, open: nextOpen, activeIndex: index }),
    effects: Object.freeze(effects),
    handled: true,
  });
}

function setValueState(state: SelectState, model: SelectModel, value: SelectValue | undefined): SelectTransition {
  if (value !== undefined && !isSelectValue(value)) throw new TypeError('Select set-value 必须是 string | number | undefined');
  const activeIndex = indexOfValue(model.options, value);
  if (state.value === value && state.activeIndex === activeIndex) {
    return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  }
  return Object.freeze({
    state: Object.freeze({ ...state, value, activeIndex }),
    effects: Object.freeze([]),
    handled: true,
  });
}

function replaceOptionsState(state: SelectState, model: SelectModel, input: unknown): SelectTransition {
  const options = normalizeOptions(input);
  let activeIndex: number;
  if (state.value !== undefined) {
    const valueIndex = indexOfValue(options, state.value);
    if (valueIndex === -1) {
      // 现有值消失：保留值但不静默选中其他选项，也不产生 value effect。
      activeIndex = -1;
    } else if (options[valueIndex]?.disabled) {
      activeIndex = nearestEnabledIndex(options, valueIndex);
    } else {
      activeIndex = valueIndex;
    }
  } else if (options.length === 0) {
    activeIndex = -1;
  } else {
    const start = state.activeIndex < 0 ? 0 : Math.min(state.activeIndex, options.length - 1);
    activeIndex = nearestEnabledIndex(options, start);
  }
  const nextModel = Object.freeze({ options, disabled: model.disabled });
  void nextModel;
  if (activeIndex === state.activeIndex) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  return Object.freeze({
    state: Object.freeze({ ...state, activeIndex }),
    effects: Object.freeze([]),
    handled: true,
  });
}

/**
 * 纯转移：transition(state, model, action) -> { state, effects, handled }。
 * 相同规范输入必须产生相同输出。
 */
export function transition(state: SelectState, model: SelectModel, action: SelectAction): SelectTransition {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
    throw new TypeError('Select action 必须是带 type 的对象');
  }
  const isControlledUpdate = action.type === 'set-value' || action.type === 'replace-options' || action.type === 'dispose';
  if (model.disabled && !isControlledUpdate) {
    // disabled 组件：所有会改变 state 的用户 action 均为 handled no-op。
    return Object.freeze({ state, effects: Object.freeze([]), handled: true });
  }
  switch (action.type) {
    case 'open':
      return openState(state, model);
    case 'close':
      return closeState(state);
    case 'toggle': {
      const decision = decideTriggerClick(triggerOf(state.open), 0);
      return decision.action === 'close' ? closeState(state) : openState(state, model);
    }
    case 'move':
      return moveState(state, model, action.delta);
    case 'select':
      return selectState(state, model, action.index);
    case 'keydown': {
      const key = String(action.key ?? '');
      if (key === 'Escape') return closeState(state);
      if (key === 'ArrowDown') return moveState(state, model, 1);
      if (key === 'ArrowUp') return moveState(state, model, -1);
      if (key === 'Enter' || key === ' ' || key === 'Space') {
        if (!state.open) return openState(state, model);
        const active = model.options[state.activeIndex];
        if (!active || active.disabled) return Object.freeze({ state, effects: Object.freeze([]), handled: true });
        return selectState(state, model, state.activeIndex);
      }
      return Object.freeze({ state, effects: Object.freeze([]), handled: false });
    }
    case 'set-value':
      return setValueState(state, model, action.value);
    case 'replace-options':
      return replaceOptionsState(state, model, action.options);
    case 'dispose':
      // core 不持有宿主资源；重复 dispose 安全，状态不变。
      return Object.freeze({ state, effects: Object.freeze([]), handled: true });
    default:
      return Object.freeze({ state, effects: Object.freeze([]), handled: false });
  }
}