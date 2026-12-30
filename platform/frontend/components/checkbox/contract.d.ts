export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type CheckboxSize = 'sm' | 'md' | 'lg';
export type CheckboxContent = VNode | string | number | ReadonlyArray<VNode | string | number>;
export interface CheckboxChangeInfo { checked: boolean; value?: string; }
export interface CheckboxProps {
  name?: string; value?: string; checked?: boolean; disabled?: boolean; invalid?: boolean; required?: boolean;
  id?: string; size?: CheckboxSize; label?: string; hint?: string; error?: string;
  'aria-label'?: string;
  onChange?: (info: CheckboxChangeInfo) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export declare function Checkbox(props?: CheckboxProps, content?: CheckboxContent): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';

export interface ReactReactCheckboxApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useId?(): string;
}
export type ReactReactCheckboxProps = CheckboxProps & { children?: unknown };
export declare function toReactCheckboxNode(React: ReactReactCheckboxApi, node: unknown, key?: string | number): unknown;
export declare function createReactCheckboxBinding(React: ReactReactCheckboxApi): (props?: ReactReactCheckboxProps) => unknown;
