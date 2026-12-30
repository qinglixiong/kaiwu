export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type SwitchSize = 'sm' | 'md' | 'lg';
export type SwitchContent = VNode | string | number | ReadonlyArray<VNode | string | number>;
export interface SwitchChangeInfo { checked: boolean; value?: string; }
export interface SwitchProps {
  name?: string; value?: string; checked?: boolean; disabled?: boolean; invalid?: boolean; required?: boolean;
  id?: string; size?: SwitchSize; label?: string; checkedLabel?: string; uncheckedLabel?: string; hint?: string; error?: string;
  'aria-label'?: string;
  onChange?: (info: SwitchChangeInfo) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export declare function Switch(props?: SwitchProps, content?: SwitchContent): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';

export interface ReactReactSwitchApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useId?(): string;
}
export type ReactReactSwitchProps = SwitchProps & { children?: unknown };
export declare function toReactSwitchNode(React: ReactReactSwitchApi, node: unknown, key?: string | number): unknown;
export declare function createReactSwitchBinding(React: ReactReactSwitchApi): (props?: ReactReactSwitchProps) => unknown;
