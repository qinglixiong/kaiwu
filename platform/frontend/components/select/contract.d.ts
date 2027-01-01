export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type SelectSize = 'sm' | 'md' | 'lg';
export interface SelectOption { value: string | number; label: string; disabled?: boolean; }
export interface SelectProps {
  options?: SelectOption[]; value?: string | number; placeholder?: string; size?: SelectSize;
  searchable?: boolean; searchPlaceholder?: string; onSearch?: (query: string) => void;
  open?: boolean; disabled?: boolean; invalid?: boolean; name?: string; id?: string; label?: string;
  'aria-label'?: string;
  onChange?: (value: string | number) => void;
  onOpenChange?: (open: boolean) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export interface SelectBehaviorState { value: string | number | undefined; open: boolean; activeIndex: number; }
export declare function Select(props?: SelectProps, content?: unknown): VNode;
export declare function createSelectBehavior(props?: SelectProps): {
  getState(): SelectBehaviorState;
  setProps(patch: SelectProps): SelectBehaviorState;
  toProps(): SelectProps;
  dispatch(event: { type: string; key?: string; delta?: number; index?: number; value?: unknown }): boolean;
};

export interface ReactSelectApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?(initial: unknown): { current: unknown };
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useSyncExternalStore?(subscribe: (onStoreChange: () => void) => () => void, getSnapshot: () => unknown, getServerSnapshot?: () => unknown): unknown;
  useId?(): string;
}
export type ReactSelectProps = SelectProps & { id?: string; label?: string; placeholder?: string; size?: SelectSize; invalid?: boolean; name?: string; 'aria-label'?: string; };
export declare function toReactSelectNode(React: ReactSelectApi, node: unknown, key?: number | string): unknown;
export declare function createReactSelectBinding(React: ReactSelectApi): (props?: ReactSelectProps) => unknown;
export interface VueSelectApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
  useId?(): string;
}
export type VueSelectProps = SelectProps & { id?: string; label?: string; placeholder?: string; size?: SelectSize; invalid?: boolean; name?: string; 'aria-label'?: string; };
export declare function toVueSelectNode(Vue: VueSelectApi, node: unknown): unknown;
export declare function createVueSelectBinding(Vue: VueSelectApi): unknown;
