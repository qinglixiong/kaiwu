export type ButtonVariant = 'solid' | 'plain' | 'text';
export type ButtonTone = 'brand' | 'danger' | 'success' | 'warning' | 'info';
export type ButtonSize = 'sm' | 'md' | 'lg';
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export interface ButtonState { readonly pressed: boolean; readonly loading: boolean; }
export interface ButtonProps {
  variant?: ButtonVariant; tone?: ButtonTone; size?: ButtonSize;
  type?: 'button' | 'submit' | 'reset'; disabled?: boolean; loading?: boolean;
  icon?: string; iconPosition?: 'start' | 'end'; label?: string; 'aria-label'?: string;
  title?: string; id?: string; name?: string; value?: string; form?: string;
  href?: string; target?: string; rel?: string;
  onClick?: (event: { id?: string; source: string }) => void;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export declare function Button(props?: Record<string, unknown>, label?: string | number): VNode;
export declare function createButtonController(props?: Record<string, unknown>): {
  readonly name: string; readonly protocol: string;
  getState(): ButtonState; subscribe(fn: (s: ButtonState) => void): () => void;
  dispatch(event: { type: string; [key: string]: unknown }): boolean;
  setProps(patch: Record<string, unknown>): void; destroy(): void;
};
export declare const buttonActions: {
  press(): { type: 'button/press' }; release(): { type: 'button/release' };
  loading(loading: boolean): { type: 'button/loading'; loading: boolean };
};
export declare function buttonReducer(state?: ButtonState, action?: { type?: string; loading?: boolean }): ButtonState;
export declare function selectButtonBusy(state: ButtonState, props?: Record<string, unknown>): boolean;
export interface ReactButtonApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
}
export type ReactButtonProps = ButtonProps & { children?: string | number };
export declare function toReactButtonNode(React: ReactButtonApi, node: unknown, key?: string | number): unknown;
export declare function createReactButtonBinding(React: ReactButtonApi): (props?: ReactButtonProps, label?: string | number) => unknown;
