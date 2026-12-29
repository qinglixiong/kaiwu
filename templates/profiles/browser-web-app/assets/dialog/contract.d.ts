export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type DialogSize = 'sm' | 'md' | 'lg';
export interface DialogProps {
  open?: boolean; title?: string; size?: DialogSize; closable?: boolean; dismissible?: boolean;
  footer?: unknown; id?: string; 'aria-label'?: string; focusReturnTo?: string;
  onClose?: (info?: { reason?: string }) => void;
  onOpenChange?: (open: boolean) => void;
}
export interface DialogBehaviorState { open: boolean; reason: string | null; openCount: number; closeCount: number; }
export declare function Dialog(props?: DialogProps, content?: unknown): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare function createDialogBehavior(props?: DialogProps, options?: {
  focusSelector?: string;
  onOpen?: (state: DialogBehaviorState) => void;
  onClose?: (state: DialogBehaviorState) => void;
}): {
  getState(): DialogBehaviorState;
  setProps(patch: DialogProps): DialogBehaviorState;
  focusDirective(): { action: 'focus-first' | 'restore-focus'; selector: string | null; container?: string };
  toProps(): DialogProps;
  dispatch(event: { type: string; key?: string; reason?: string }): boolean;
};
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';

export interface ReactDialogApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useId?(): string;
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
}
export type ReactDialogProps = Omit<DialogProps, 'footer'> & { children?: unknown; footer?: unknown };
export declare function toReactDialogNode(React: ReactDialogApi, node: unknown, key?: string | number): unknown;
export declare function createReactDialogBinding(React: ReactDialogApi): (props?: ReactDialogProps) => unknown;
