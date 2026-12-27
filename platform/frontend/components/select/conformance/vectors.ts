/**
 * Select 共享 conformance vectors —— 核心、绑定控制器与真实宿主共用同一套期望。
 * 不在各宿主里维护第二份期望值，也不以截图/快照替代 state/effect 断言。
 */
import { createSelectModel, initialSelectState, transition } from '../src/core.ts';
import type {
  SelectAction,
  SelectEffect,
  SelectModel,
  SelectOption,
  SelectState,
  SelectValue,
} from '../src/core.ts';

export const SELECT_CONFORMANCE_SCHEMA = 'kaiwu.select-conformance/1';

export interface SelectVectorStep {
  readonly action: SelectAction;
  readonly expected: {
    readonly state: SelectState;
    readonly effects: readonly SelectEffect[];
    readonly handled: boolean;
  };
}

export interface SelectVector {
  readonly id: string;
  readonly description: string;
  readonly model: { readonly options: readonly SelectOption[]; readonly disabled?: boolean };
  readonly initialValue?: SelectValue;
  readonly expectedInitial?: SelectState;
  readonly steps: readonly SelectVectorStep[];
}

export interface ConformanceCheck {
  readonly id: string;
  readonly ok: boolean;
  readonly detail?: string;
}

export interface ConformanceReport {
  readonly schema: string;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly ok: boolean;
  readonly checks: readonly ConformanceCheck[];
}

const OPEN_TRUE: SelectEffect = { type: 'open-changed', open: true };
const OPEN_FALSE: SelectEffect = { type: 'open-changed', open: false };

function exp(state: SelectState, effects: readonly SelectEffect[], handled = true): SelectVectorStep['expected'] {
  return { state, effects, handled };
}

function step(action: SelectAction, expected: SelectVectorStep['expected']): SelectVectorStep {
  return { action, expected };
}

const A: SelectOption = { value: 'a', label: 'A' };
const B: SelectOption = { value: 'b', label: 'B' };
const C: SelectOption = { value: 'c', label: 'C' };
const B_DISABLED: SelectOption = { value: 'b', label: 'B', disabled: true };
const A_DISABLED: SelectOption = { value: 'a', label: 'A', disabled: true };
const B_ENABLED: SelectOption = { value: 'b', label: 'B' };

/** 所有向量必须在 core、controller、React/Vue 宿主上产生一致的规范结果。 */
export const SELECT_VECTORS: readonly SelectVector[] = [
  {
    id: 'initial-empty',
    description: '初始空值/打开时对齐首个 enabled 项/关闭',
    model: { options: [A, B] },
    expectedInitial: { value: undefined, open: false, activeIndex: -1 },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'close' }, exp({ value: undefined, open: false, activeIndex: 0 }, [OPEN_FALSE])),
    ],
  },
  {
    id: 'initial-valid',
    description: '初始有效值的 activeIndex 对齐',
    model: { options: [A, B, C] },
    initialValue: 'b',
    expectedInitial: { value: 'b', open: false, activeIndex: 1 },
    steps: [
      step({ type: 'open' }, exp({ value: 'b', open: true, activeIndex: 1 }, [OPEN_TRUE])),
    ],
  },
  {
    id: 'initial-invalid',
    description: '初始无效值不被替换；打开时取首个 enabled 项',
    model: { options: [A, B] },
    initialValue: 'z',
    expectedInitial: { value: 'z', open: false, activeIndex: -1 },
    steps: [
      step({ type: 'open' }, exp({ value: 'z', open: true, activeIndex: 0 }, [OPEN_TRUE])),
    ],
  },
  {
    id: 'empty-options',
    description: '空 options：可打开但无活动项、不可选择、不崩溃',
    model: { options: [] },
    expectedInitial: { value: undefined, open: false, activeIndex: -1 },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: -1 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
      step({ type: 'select', index: 0 }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
      step({ type: 'close' }, exp({ value: undefined, open: false, activeIndex: -1 }, [OPEN_FALSE])),
    ],
  },
  {
    id: 'disabled-component',
    description: 'disabled 组件：用户 action 全为 handled no-op；受控更新仍生效',
    model: { options: [A, B], disabled: true },
    initialValue: 'a',
    expectedInitial: { value: 'a', open: false, activeIndex: 0 },
    steps: [
      step({ type: 'open' }, exp({ value: 'a', open: false, activeIndex: 0 }, [])),
      step({ type: 'toggle' }, exp({ value: 'a', open: false, activeIndex: 0 }, [])),
      step({ type: 'move', delta: 1 }, exp({ value: 'a', open: false, activeIndex: 0 }, [])),
      step({ type: 'select', index: 1 }, exp({ value: 'a', open: false, activeIndex: 0 }, [])),
      step({ type: 'keydown', key: 'ArrowDown' }, exp({ value: 'a', open: false, activeIndex: 0 }, [])),
      step({ type: 'set-value', value: 'b' }, exp({ value: 'b', open: false, activeIndex: 1 }, [])),
      step({ type: 'replace-options', options: [A, B] }, exp({ value: 'b', open: false, activeIndex: 1 }, [])),
    ],
  },
  {
    id: 'single-option',
    description: '单项：上下移动均停留、Enter 选择',
    model: { options: [{ value: 'only', label: 'Only' }] },
    expectedInitial: { value: undefined, open: false, activeIndex: -1 },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: 0 }, [])),
      step({ type: 'move', delta: -1 }, exp({ value: undefined, open: true, activeIndex: 0 }, [])),
      step(
        { type: 'keydown', key: 'Enter' },
        exp({ value: 'only', open: false, activeIndex: 0 }, [{ type: 'value-changed', value: 'only' }, OPEN_FALSE]),
      ),
    ],
  },
  {
    id: 'all-disabled',
    description: '全部 disabled：打开后 activeIndex=-1，移动/选择不生效',
    model: { options: [A_DISABLED, { value: 'b', label: 'B', disabled: true }] },
    expectedInitial: { value: undefined, open: false, activeIndex: -1 },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: -1 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
      step({ type: 'select', index: 0 }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
      step({ type: 'keydown', key: 'Enter' }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
    ],
  },
  {
    id: 'wrap-next-prev',
    description: 'next/previous 循环环绕',
    model: { options: [A, B, C] },
    initialValue: 'a',
    steps: [
      step({ type: 'open' }, exp({ value: 'a', open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: 'a', open: true, activeIndex: 1 }, [])),
      step({ type: 'move', delta: 1 }, exp({ value: 'a', open: true, activeIndex: 2 }, [])),
      step({ type: 'move', delta: 1 }, exp({ value: 'a', open: true, activeIndex: 0 }, [])),
      step({ type: 'move', delta: -1 }, exp({ value: 'a', open: true, activeIndex: 2 }, [])),
    ],
  },
  {
    id: 'skip-disabled',
    description: '活动项跳过 disabled 选项',
    model: { options: [A, B_DISABLED, C] },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: 2 }, [])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: 0 }, [])),
      step({ type: 'move', delta: -1 }, exp({ value: undefined, open: true, activeIndex: 2 }, [])),
    ],
  },
  {
    id: 'enter-select',
    description: 'Enter 选择活动项：先 value-changed 后 open-changed',
    model: { options: [A, B] },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step(
        { type: 'keydown', key: 'Enter' },
        exp({ value: 'a', open: false, activeIndex: 0 }, [{ type: 'value-changed', value: 'a' }, OPEN_FALSE]),
      ),
    ],
  },
  {
    id: 'space-select',
    description: 'Space 选择活动项',
    model: { options: [A, B] },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: 1 }, [])),
      step(
        { type: 'keydown', key: ' ' },
        exp({ value: 'b', open: false, activeIndex: 1 }, [{ type: 'value-changed', value: 'b' }, OPEN_FALSE]),
      ),
    ],
  },
  {
    id: 'escape-close',
    description: 'Escape 关闭但不清空值；重复 Escape 幂等无 effect',
    model: { options: [A, B, C] },
    initialValue: 'c',
    steps: [
      step({ type: 'open' }, exp({ value: 'c', open: true, activeIndex: 2 }, [OPEN_TRUE])),
      step({ type: 'keydown', key: 'Escape' }, exp({ value: 'c', open: false, activeIndex: 2 }, [OPEN_FALSE])),
      step({ type: 'keydown', key: 'Escape' }, exp({ value: 'c', open: false, activeIndex: 2 }, [])),
    ],
  },
  {
    id: 'effect-order-same-value',
    description: 'effect 顺序固定；选择同值时只通知关闭',
    model: { options: [A, B] },
    initialValue: 'a',
    steps: [
      step({ type: 'open' }, exp({ value: 'a', open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'select', index: 0 }, exp({ value: 'a', open: false, activeIndex: 0 }, [OPEN_FALSE])),
      step({ type: 'open' }, exp({ value: 'a', open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step(
        { type: 'select', index: 1 },
        exp({ value: 'b', open: false, activeIndex: 1 }, [{ type: 'value-changed', value: 'b' }, OPEN_FALSE]),
      ),
    ],
  },
  {
    id: 'controlled-set-value',
    description: 'set-value 是受控 props 更新，不产生 value-changed',
    model: { options: [A, B, C] },
    steps: [
      step({ type: 'set-value', value: 'c' }, exp({ value: 'c', open: false, activeIndex: 2 }, [])),
      step({ type: 'set-value', value: undefined }, exp({ value: undefined, open: false, activeIndex: -1 }, [])),
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
    ],
  },
  {
    id: 'replace-options-value-removed',
    description: 'options 更新后现有值消失：保留值、activeIndex=-1、不产生 value effect',
    model: { options: [A, B, C] },
    initialValue: 'b',
    steps: [
      step({ type: 'replace-options', options: [A, C] }, exp({ value: 'b', open: false, activeIndex: -1 }, [])),
      step({ type: 'open' }, exp({ value: 'b', open: true, activeIndex: 0 }, [OPEN_TRUE])),
    ],
  },
  {
    id: 'replace-options-active-disabled',
    description: '活动项被禁用时重定位到最近 enabled 项；值仍存在时对齐值',
    model: { options: [A, B, C] },
    initialValue: 'b',
    steps: [
      step({ type: 'open' }, exp({ value: 'b', open: true, activeIndex: 1 }, [OPEN_TRUE])),
      step({ type: 'replace-options', options: [A, B_DISABLED, C] }, exp({ value: 'b', open: true, activeIndex: 2 }, [])),
      step({ type: 'replace-options', options: [A, B_ENABLED, C] }, exp({ value: 'b', open: true, activeIndex: 1 }, [])),
    ],
  },
  {
    id: 'replace-options-without-value',
    description: '无 value 时，活动项被禁用则重定位到最近 enabled 项',
    model: { options: [A, B, C] },
    steps: [
      step({ type: 'open' }, exp({ value: undefined, open: true, activeIndex: 0 }, [OPEN_TRUE])),
      step({ type: 'move', delta: 1 }, exp({ value: undefined, open: true, activeIndex: 1 }, [])),
      step({ type: 'replace-options', options: [A, B_DISABLED, C] }, exp({ value: undefined, open: true, activeIndex: 2 }, [])),
      step({ type: 'replace-options', options: [A_DISABLED, B_DISABLED] }, exp({ value: undefined, open: true, activeIndex: -1 }, [])),
    ],
  },
  {
    id: 'replace-options-all-disabled-value',
    description: '值存在但所有项 disabled：activeIndex=-1',
    model: { options: [A, B] },
    initialValue: 'b',
    steps: [
      step({ type: 'replace-options', options: [A_DISABLED, { value: 'b', label: 'B', disabled: true }] }, exp({ value: 'b', open: false, activeIndex: -1 }, [])),
    ],
  },
  {
    id: 'repeated-actions',
    description: '连续重复 action：toggle 幂等边界与重复 select 无额外 effect',
    model: { options: [A, B, C] },
    initialValue: 'b',
    steps: [
      step({ type: 'toggle' }, exp({ value: 'b', open: true, activeIndex: 1 }, [OPEN_TRUE])),
      step({ type: 'toggle' }, exp({ value: 'b', open: false, activeIndex: 1 }, [OPEN_FALSE])),
      step({ type: 'toggle' }, exp({ value: 'b', open: true, activeIndex: 1 }, [OPEN_TRUE])),
      step({ type: 'select', index: 1 }, exp({ value: 'b', open: false, activeIndex: 1 }, [OPEN_FALSE])),
      step({ type: 'select', index: 2 }, exp({ value: 'c', open: false, activeIndex: 2 }, [{ type: 'value-changed', value: 'c' }])),
      step({ type: 'select', index: 2 }, exp({ value: 'c', open: false, activeIndex: 2 }, [])),
    ],
  },
  {
    id: 'keydown-arrows',
    description: '键盘方向键、循环与 Enter 选择',
    model: { options: [A, B, C] },
    initialValue: 'c',
    steps: [
      step({ type: 'keydown', key: 'ArrowDown' }, exp({ value: 'c', open: true, activeIndex: 2 }, [OPEN_TRUE])),
      step({ type: 'keydown', key: 'ArrowUp' }, exp({ value: 'c', open: true, activeIndex: 1 }, [])),
      step({ type: 'keydown', key: 'ArrowDown' }, exp({ value: 'c', open: true, activeIndex: 2 }, [])),
      step({ type: 'keydown', key: 'ArrowDown' }, exp({ value: 'c', open: true, activeIndex: 0 }, [])),
      step(
        { type: 'keydown', key: 'Enter' },
        exp({ value: 'a', open: false, activeIndex: 0 }, [{ type: 'value-changed', value: 'a' }, OPEN_FALSE]),
      ),
    ],
  },
  {
    id: 'unknown-key-and-dispose',
    description: '未知按键不处理；dispose 幂等且不改状态',
    model: { options: [A] },
    steps: [
      step({ type: 'keydown', key: 'Tab' }, { state: { value: undefined, open: false, activeIndex: -1 }, effects: [], handled: false }),
      step({ type: 'dispose' }, exp({ value: undefined, open: false, activeIndex: -1 }, [])),
      step({ type: 'dispose' }, exp({ value: undefined, open: false, activeIndex: -1 }, [])),
    ],
  },
];

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export interface CoreConformanceApi {
  createSelectModel: typeof createSelectModel;
  initialSelectState: typeof initialSelectState;
  transition: typeof transition;
}

const DEFAULT_CORE: CoreConformanceApi = { createSelectModel, initialSelectState, transition };

export function runSelectCoreConformance(api: CoreConformanceApi = DEFAULT_CORE): ConformanceReport {
  const checks: ConformanceCheck[] = [];
  for (const vector of SELECT_VECTORS) {
    let model: SelectModel;
    let state: SelectState;
    try {
      model = api.createSelectModel({ options: vector.model.options, disabled: vector.model.disabled });
      state = api.initialSelectState(model, vector.initialValue);
      if (vector.expectedInitial && !sameJson(state, vector.expectedInitial)) {
        checks.push({ id: `${vector.id}:initial`, ok: false, detail: `state=${JSON.stringify(state)}` });
      }
      vector.steps.forEach((entry, index) => {
        const result = api.transition(state, model, entry.action);
        state = result.state;
        // model 由调用方（宿主 props）拥有；replace-options 生效后后续步骤使用新 options。
        if (entry.action.type === 'replace-options') {
          model = api.createSelectModel({ options: entry.action.options, disabled: vector.model.disabled });
        }
        const actual = { state: result.state, effects: result.effects, handled: result.handled };
        const ok = sameJson(actual, entry.expected);
        checks.push({
          id: `${vector.id}:step-${index + 1}`,
          ok,
          ...(ok ? {} : { detail: `expected=${JSON.stringify(entry.expected)} actual=${JSON.stringify(actual)}` }),
        });
      });
    } catch (error) {
      checks.push({ id: `${vector.id}:exception`, ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }
  const passed = checks.filter((check) => check.ok).length;
  return {
    schema: SELECT_CONFORMANCE_SCHEMA,
    total: checks.length,
    passed,
    failed: checks.length - passed,
    ok: passed === checks.length,
    checks,
  };
}

/* -------------------------------------------------------------------------- */
/* 真实宿主场景（React / Vue 共用同一组 DOM 可观察结果）                       */
/* -------------------------------------------------------------------------- */

export type HostOp =
  | { readonly type: 'click-trigger' }
  | { readonly type: 'key'; readonly key: string }
  | { readonly type: 'click-option'; readonly index: number }
  | { readonly type: 'set-props'; readonly patch: { value?: SelectValue; options?: readonly SelectOption[]; disabled?: boolean } }
  | { readonly type: 'unmount' }
  | { readonly type: 'remount' };

export interface HostObservation {
  readonly mounted?: boolean;
  readonly open: boolean;
  readonly value: SelectValue | undefined;
  readonly activeIndex: number;
  readonly selectedLabel: string | null;
  readonly effects: readonly SelectEffect[];
}

export interface HostScenarioStep {
  readonly op: HostOp;
  readonly expected: HostObservation;
}

export interface HostScenario {
  readonly id: string;
  readonly description: string;
  readonly props: { readonly options: readonly SelectOption[]; readonly value?: SelectValue; readonly disabled?: boolean };
  readonly steps: readonly HostScenarioStep[];
}

function obs(
  open: boolean,
  value: SelectValue | undefined,
  activeIndex: number,
  selectedLabel: string | null,
  effects: readonly SelectEffect[],
  mounted = true,
): HostObservation {
  return { mounted, open, value, activeIndex, selectedLabel, effects };
}

export const SELECT_HOST_SCENARIOS: readonly HostScenario[] = [
  {
    id: 'keyboard-skip-select',
    description: '键盘：ArrowDown 打开、跳过 disabled、Enter 选择并关闭',
    props: { options: [A, B_DISABLED, C] },
    steps: [
      { op: { type: 'key', key: 'ArrowDown' }, expected: obs(true, undefined, 0, null, [OPEN_TRUE]) },
      { op: { type: 'key', key: 'ArrowDown' }, expected: obs(true, undefined, 2, null, []) },
      { op: { type: 'key', key: 'Enter' }, expected: obs(false, 'c', 2, 'C', [{ type: 'value-changed', value: 'c' }, OPEN_FALSE]) },
    ],
  },
  {
    id: 'pointer-select',
    description: '指针：点击触发器打开，点击选项提交并关闭',
    props: { options: [A, B, C] },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, undefined, 0, null, [OPEN_TRUE]) },
      { op: { type: 'click-option', index: 2 }, expected: obs(false, 'c', 2, 'C', [{ type: 'value-changed', value: 'c' }, OPEN_FALSE]) },
    ],
  },
  {
    id: 'escape-close',
    description: 'Escape 关闭但不清空值',
    props: { options: [A, B, C], value: 'b' },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, 'b', 1, 'B', [OPEN_TRUE]) },
      { op: { type: 'key', key: 'Escape' }, expected: obs(false, 'b', 1, 'B', [OPEN_FALSE]) },
    ],
  },
  {
    id: 'disabled-noop',
    description: 'disabled：点击与按键均为 no-op、无 effect',
    props: { options: [A, B], disabled: true },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(false, undefined, -1, null, []) },
      { op: { type: 'key', key: 'ArrowDown' }, expected: obs(false, undefined, -1, null, []) },
    ],
  },
  {
    id: 'controlled-props',
    description: '受控 props：value 更新不产生 effect；options 更新重定位活动项',
    props: { options: [A, B, C], value: 'a' },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, 'a', 0, 'A', [OPEN_TRUE]) },
      { op: { type: 'set-props', patch: { value: 'c' } }, expected: obs(true, 'c', 2, 'C', []) },
      { op: { type: 'set-props', patch: { options: [A, C] } }, expected: obs(true, 'c', 1, 'C', []) },
      { op: { type: 'click-option', index: 0 }, expected: obs(false, 'a', 0, 'A', [{ type: 'value-changed', value: 'a' }, OPEN_FALSE]) },
    ],
  },
  {
    id: 'effect-order-same-value',
    description: 'effect 顺序：select 先 value-changed 再 open-changed；同值只通知关闭',
    props: { options: [A, B], value: 'a' },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, 'a', 0, 'A', [OPEN_TRUE]) },
      { op: { type: 'click-option', index: 0 }, expected: obs(false, 'a', 0, 'A', [OPEN_FALSE]) },
      { op: { type: 'click-trigger' }, expected: obs(true, 'a', 0, 'A', [OPEN_TRUE]) },
      { op: { type: 'click-option', index: 1 }, expected: obs(false, 'b', 1, 'B', [{ type: 'value-changed', value: 'b' }, OPEN_FALSE]) },
    ],
  },
  {
    id: 'unmount-remount',
    description: 'mount/unmount/re-mount：清理幂等、重新挂载回到初始状态',
    props: { options: [A, B], value: 'a' },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, 'a', 0, 'A', [OPEN_TRUE]) },
      { op: { type: 'unmount' }, expected: obs(false, undefined, -1, null, [], false) },
      { op: { type: 'remount' }, expected: obs(false, 'a', 0, 'A', []) },
      { op: { type: 'click-trigger' }, expected: obs(true, 'a', 0, 'A', [OPEN_TRUE]) },
    ],
  },
  {
    id: 'empty-options',
    description: '空 options：可打开但无活动项',
    props: { options: [] },
    steps: [
      { op: { type: 'click-trigger' }, expected: obs(true, undefined, -1, null, [OPEN_TRUE]) },
    ],
  },
];