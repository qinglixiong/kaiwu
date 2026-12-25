export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type SelectSize = 'sm' | 'md' | 'lg';
export interface SelectOption { value: string | number; label: string; disabled?: boolean; }
export interface SelectProps {
  options?: SelectOption[]; value?: string | number; placeholder?: string; size?: SelectSize;
  open?: boolean; disabled?: boolean; invalid?: boolean; name?: string; id?: string; label?: string;
  'aria-label'?: string;
  onChange?: (value: string | number) => void;
  onOpenChange?: (open: boolean) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export interface SelectBehaviorState { value: string | number | undefined; open: boolean; activeIndex: number; }
export declare function Select(props?: SelectProps, content?: unknown): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare function createSelectBehavior(props?: SelectProps): {
  getState(): SelectBehaviorState;
  setProps(patch: SelectProps): SelectBehaviorState;
  toProps(): SelectProps;
  dispatch(event: { type: string; key?: string; delta?: number; index?: number; value?: unknown }): boolean;
};
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';
