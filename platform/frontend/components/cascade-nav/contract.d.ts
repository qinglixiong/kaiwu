export interface CascadeOption {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly badge?: string;
}
export interface CascadeLevelDef {
  readonly id: string;
  readonly ariaLabel: string;
  readonly action: 'browse' | 'open';
  readonly options: (parentPath: readonly string[]) => readonly CascadeOption[];
}
export interface CascadeState {
  readonly browse: readonly string[];
  readonly open: readonly string[];
  readonly openedAt: number;
}
export interface CascadeLevelView {
  readonly id: string;
  readonly ariaLabel: string;
  readonly action: 'browse' | 'open';
  readonly options: readonly CascadeOption[];
  readonly selected: string;
  readonly honest: boolean;
  readonly opened: string;
}
export interface CascadeView {
  readonly levels: readonly CascadeLevelView[];
  readonly state: CascadeState;
  readonly openPath: readonly string[];
}
export declare function initialCascadeState(levels: readonly CascadeLevelDef[], initialSelected?: readonly string[]): CascadeState;
export declare function selectCascade(state: CascadeState, levels: readonly CascadeLevelDef[], levelIndex: number, optionId: string): CascadeState;
export declare function selectBrowse(state: CascadeState, levels: readonly CascadeLevelDef[], levelIndex: number, optionId: string): CascadeState;
export declare function resolveCascade(levels: readonly CascadeLevelDef[], state: CascadeState): CascadeView;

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
export declare function createReactCascadeNavBinding(React: ReactCascadeNavApi): ReactCascadeNavHook;
