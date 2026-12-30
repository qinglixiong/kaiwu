/**
 * cascade-nav 的 Vue 宿主绑定（组合式函数）：本包不渲染 DOM，把纯状态机接到 Vue shallowRef。
 */
import { initialCascadeState, selectCascade, selectBrowse, resolveCascade } from '../cascade.ts';
import type { CascadeLevelDef, CascadeState, CascadeView } from '../cascade.ts';

export interface VueCascadeNavApi {
  shallowRef?(value: unknown): { value: unknown };
}

export interface VueCascadeNavResult {
  readonly state: CascadeState;
  readonly view: CascadeView;
  readonly openPath: readonly string[];
  select(levelIndex: number, optionId: string): void;
  browse(levelIndex: number, optionId: string): void;
  reset(): void;
}

export type VueCascadeNavComposable = (levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]) => VueCascadeNavResult;

/** 创建注入 Vue 运行时的 useCascadeNav 组合式函数；返回带响应式 getter 的结果对象，模板/render 中读取即追踪。 */
export function createVueCascadeNavBinding(Vue: VueCascadeNavApi): VueCascadeNavComposable {
  if (!Vue || typeof Vue.shallowRef !== 'function') throw new TypeError('createVueCascadeNavBinding 需要 Vue.shallowRef');
  const shallowRef = Vue.shallowRef.bind(Vue);
  return function useCascadeNav(levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]): VueCascadeNavResult {
    if (!Array.isArray(levels) || levels.length === 0) throw new TypeError('useCascadeNav 至少需要一级声明');
    const stateRef = shallowRef(initialCascadeState(levels, initialSelected)) as { value: CascadeState };
    return {
      get state() { return stateRef.value; },
      get view() { return resolveCascade(levels, stateRef.value); },
      get openPath() { return resolveCascade(levels, stateRef.value).openPath; },
      select(levelIndex: number, optionId: string): void { stateRef.value = selectCascade(stateRef.value, levels, levelIndex, optionId); },
      browse(levelIndex: number, optionId: string): void { stateRef.value = selectBrowse(stateRef.value, levels, levelIndex, optionId); },
      reset(): void { stateRef.value = initialCascadeState(levels, initialSelected); },
    };
  };
}
