// A03 状态层 · Toast 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export interface ToastState { readonly open: boolean; }
export interface ToastAction { type?: string; open?: boolean; }
export const initialToastState: ToastState = Object.freeze({ open: true });

export function toastReducer(state: ToastState = initialToastState, action: ToastAction = {}): ToastState {
  switch (action?.type) {
    case 'toast/close':
      return state.open ? { open: false } : state;
    case 'toast/open':
      return state.open ? state : { open: true };
    case 'toast/sync': {
      const open = Boolean(action.open);
      return state.open === open ? state : { open };
    }
    default:
      return state;
  }
}

export const toastActions = Object.freeze({
  close: (): ToastAction => ({ type: 'toast/close' }),
  open: (): ToastAction => ({ type: 'toast/open' }),
  sync: (open: boolean): ToastAction => ({ type: 'toast/sync', open: Boolean(open) }),
});

export interface ToastTimers {
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

/** 可选轻量自动消失策略：计时器可注入，不进入静态序列化器，cancel 可撤销 */
export function createAutoDismiss(
  dispatch: (event: { type: string; reason?: string }) => boolean,
  ms: number,
  timers: ToastTimers = {},
): () => void {
  let handle: unknown = null;
  if (ms > 0 && typeof timers.setTimeout === 'function') {
    handle = timers.setTimeout(() => { handle = null; dispatch({ type: 'dismiss', reason: 'timeout' }); }, ms);
  }
  return () => {
    if (handle !== null && typeof timers.clearTimeout === 'function') timers.clearTimeout(handle);
    handle = null;
  };
}

export interface ToastManagerOptions extends ToastTimers {
  maxVisible?: number;
  autoDismissMs?: number;
  createController?: (props: Record<string, unknown>) => {
    getState(): ToastState;
    dispatch(event: { type: string; reason?: string }): boolean;
    destroy(): void;
  };
}

/** 多实例管理器：默认同时仅保留一条（对齐 A01 不堆叠语义），可配置 maxVisible */
export function createToastManager(options: ToastManagerOptions = {}) {
  const maxVisible = Math.max(1, options.maxVisible ?? 1);
  const items: Array<{ id: string; controller: ReturnType<NonNullable<ToastManagerOptions['createController']>>; cancel: () => void }> = [];
  let seq = 0;
  const remove = (id: string) => {
    const idx = items.findIndex((it) => it.id === id);
    const item = items[idx];
    if (item) { item.cancel(); items.splice(idx, 1); }
  };
  return {
    push(props: Record<string, unknown> = {}) {
      const oldest = items[0];
      if (items.length >= maxVisible && oldest) remove(oldest.id);
      const id = typeof props.id === 'string' && props.id ? props.id : `toast-${++seq}`;
      const controller = (options.createController ?? (() => {
        const state = { open: true };
        return {
          getState: () => state,
          dispatch: (ev: { type: string; reason?: string }) => {
            if (ev.type === 'dismiss' || ev.type === 'close') { state.open = false; if (typeof props.onClose === 'function') (props.onClose as (e: unknown) => void)({ reason: ev.reason ?? 'dismiss' }); return true; }
            return false;
          },
          destroy: () => {},
        };
      }))({ ...props, id });
      const cancel = createAutoDismiss((ev) => controller.dispatch(ev), Number(options.autoDismissMs ?? 0), options);
      items.push({ id, controller, cancel });
      return { id, controller, cancel };
    },
    dismiss(id: string, reason = 'api') {
      const found = items.find((it) => it.id === id);
      if (!found) return false;
      found.controller.dispatch({ type: 'dismiss', reason });
      remove(id);
      return true;
    },
    list: () => items.map(({ id, controller }) => ({ id, state: controller.getState() })),
  };
}
