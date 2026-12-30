export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type InputType = 'text' | 'email' | 'password' | 'search' | 'number' | 'tel' | 'url' | 'date';
export type InputSize = 'sm' | 'md' | 'lg';
export interface InputProps {
  type?: InputType; size?: InputSize; value?: string | number; placeholder?: string;
  name?: string; id?: string; label?: string; hint?: string; error?: string;
  disabled?: boolean; readonly?: boolean; invalid?: boolean; required?: boolean; multiline?: boolean;
  autocomplete?: string; 'aria-label'?: string; min?: number | string; max?: number | string; step?: number | string;
  validate?: (value: string) => string | null;
  onChange?: (info: { value: string; source?: string }) => void;
  onBlur?: (info: { value: string; error: string | null }) => void;
  onCommit?: (info: { value: string; source?: string }) => void;
  onClear?: () => void;
  onKeydown?: (event: { key?: string }) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export interface InputBehaviorState { value: string; touched: boolean; error: string | null; focused: boolean; }
export declare function Input(props?: InputProps, content?: string | number): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare function createInputBehavior(props?: InputProps, options?: { validate?: (value: string) => string | null }): {
  getState(): InputBehaviorState;
  setProps(patch: InputProps): InputBehaviorState;
  toProps(): InputProps;
  dispatch(event: { type: string; value?: unknown; key?: string; source?: string }): boolean;
};
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';

export interface ReactInputApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useId?(): string;
}
export type ReactInputProps = InputProps & { children?: string | number };
export declare function toReactInputNode(React: ReactInputApi, node: unknown, key?: string | number): unknown;
export declare function createReactInputBinding(React: ReactInputApi): (props?: ReactInputProps) => unknown;
