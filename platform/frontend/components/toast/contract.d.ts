export type ToastTone = 'brand' | 'success' | 'warning' | 'danger' | 'info';
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export interface ToastState { readonly open: boolean; }
export interface ToastProps {
  tone?: ToastTone; title?: string; open?: boolean; dismissible?: boolean;
  icon?: string; id?: string; onClose?: (info?: { reason?: string }) => void;
  onOpenChange?: (open: boolean) => void;
}
export declare function Toast(props?: Record<string, unknown>, content?: string): VNode;
export declare function createToastController(props?: Record<string, unknown>): {
  readonly name: string; readonly protocol: string;
  getState(): ToastState; subscribe(fn: (s: ToastState) => void): () => void;
  dispatch(event: { type: string; reason?: string }): boolean;
  setProps(patch: Record<string, unknown>): void; destroy(): void;
};
export declare function toastReducer(state?: ToastState, action?: { type?: string; open?: boolean }): ToastState;
export declare const toastActions: {
  close(): { type: 'toast/close' }; open(): { type: 'toast/open' };
  sync(open: boolean): { type: 'toast/sync'; open: boolean };
};
export interface ToastTimers {
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}
export declare function createAutoDismiss(
  dispatch: (event: { type: string; reason?: string }) => boolean,
  ms: number,
  timers?: ToastTimers,
): () => void;
export declare function createToastManager(options?: ToastTimers & {
  maxVisible?: number;
  autoDismissMs?: number;
  createController?: (props: Record<string, unknown>) => {
    getState(): ToastState;
    dispatch(event: { type: string; reason?: string }): boolean;
    destroy(): void;
  };
}): {
  push(props?: Record<string, unknown>): { id: string; controller: { getState(): ToastState; dispatch(event: { type: string; reason?: string }): boolean; destroy(): void }; cancel: () => void };
  dismiss(id: string, reason?: string): boolean;
  list(): Array<{ id: string; state: ToastState }>;
};
