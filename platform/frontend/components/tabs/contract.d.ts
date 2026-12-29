export interface TabsItem { id: string; label: string; count?: number; disabled?: boolean; }
export interface TabsProps {
  key: string;
  items: readonly TabsItem[];
  value?: string;
  ariaLabel: string;
  level?: 'primary' | 'secondary';
  inline?: boolean;
  disablePicker?: boolean;
}
export interface TabsState { active: string; pickerOpen: boolean; focusIndex: number; }
export declare function resolveActive(props: Pick<TabsProps, 'items' | 'value'>): string;
export declare function initialState(props: Pick<TabsProps, 'items' | 'value'>): TabsState;
export declare function selectTab(state: TabsState, items: readonly TabsItem[], id: string): TabsState;
export declare function togglePicker(state: TabsState, open?: boolean): TabsState;
export declare function moveFocus(state: TabsState, items: readonly TabsItem[], key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End'): TabsState;
export declare function renderTabs(props: TabsProps): string;
export declare const TABS_RUNTIME: string;

export interface ReactTabsApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}
export type ReactTabsProps = Omit<TabsProps, 'key'> & {
  tabsKey: string;
  onChange?: (value: string) => void;
  onReselect?: (key: string) => void;
};
export declare function createReactTabsBinding(React: ReactTabsApi): (props: ReactTabsProps) => unknown;
