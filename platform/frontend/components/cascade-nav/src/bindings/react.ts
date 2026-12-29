/**
 * cascade-nav 的 React 宿主绑定：本包不渲染 DOM，绑定以 Hook 形式把纯状态机接到 React 状态。
 * 注入 React API，不 import React，不打包框架；状态迁移仍全部走 selectCascade / selectBrowse / resolveCascade。
 */
import { initialCascadeState, selectCascade, selectBrowse, resolveCascade } from '../cascade.ts';
import type { CascadeLevelDef, CascadeState, CascadeView } from '../cascade.ts';

export interface ReactCascadeNavApi {
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useMemo?<T>(factory: () => T, deps?: readonly unknown[]): T;
}

export interface ReactCascadeNavResult {
  readonly state: CascadeState;
  readonly view: CascadeView;
  readonly openPath: readonly string[];
  select(levelIndex: number, optionId: string): void;
  browse(levelIndex: number, optionId: string): void;
  reset(): void;
}

export type ReactCascadeNavHook = (levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]) => ReactCascadeNavResult;

/** 创建注入 React 运行时的 useCascadeNav Hook。 */
export function createReactCascadeNavBinding(React: ReactCascadeNavApi): ReactCascadeNavHook {
  if (!React || typeof React.useState !== 'function') {
    throw new TypeError('createReactCascadeNavBinding 需要 React.useState');
  }
  const useState = React.useState.bind(React);
  const useMemo = React.useMemo?.bind(React);

  return function useCascadeNav(levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]): ReactCascadeNavResult {
    if (!Array.isArray(levels) || levels.length === 0) throw new TypeError('useCascadeNav 至少需要一级声明');
    const [state, setState] = useState<CascadeState>(() => initialCascadeState(levels, initialSelected));
    const computeView = (): CascadeView => resolveCascade(levels, state);
    const view = useMemo ? useMemo(computeView, [levels, state]) : computeView();
    return {
      state,
      view,
      openPath: view.openPath,
      select(levelIndex: number, optionId: string): void {
        setState((prev) => selectCascade(prev, levels, levelIndex, optionId));
      },
      browse(levelIndex: number, optionId: string): void {
        setState((prev) => selectBrowse(prev, levels, levelIndex, optionId));
      },
      reset(): void {
        setState(initialCascadeState(levels, initialSelected));
      },
    };
  };
}