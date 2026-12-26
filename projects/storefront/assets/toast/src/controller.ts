// 无头组件控制器内核（01-controller-v1），竖切自 design-system/A02_interaction/src/headless/core.mjs
export const CONTROLLER_PROTOCOL = '01-controller-v1';
export interface Controller<State> {
  name: string;
  protocol: string;
  getState(): State;
  subscribe(fn: (state: State) => void): () => void;
  dispatch(event: { type: string; [key: string]: unknown }): boolean;
  setProps(patch: Record<string, unknown>): void;
  destroy(): void;
}
export function createStore<State>(initial: State) {
  let state = initial;
  const subs = new Set<(state: State) => void>();
  return {
    get: (): State => state,
    set(next: State): boolean {
      if (next === state) return false;
      state = next;
      for (const fn of [...subs]) fn(state);
      return true;
    },
    subscribe(fn: (state: State) => void): () => void {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
  };
}
export function defineController<State>(
  name: string,
  props: Record<string, unknown>,
  initial: (props: Record<string, unknown>) => State,
  reducer: (state: State, ev: Record<string, unknown>, props: Record<string, unknown>, helpers: { emit: (n: string, ...a: unknown[]) => void }) => { state?: State; emit?: Array<[string, ...unknown[]]>; handled?: boolean } | null,
  options: { sync?: (state: State, props: Record<string, unknown>) => State | null } = {},
): Controller<State> {
  let currentProps = { ...props };
  const store = createStore(initial(currentProps));
  let dead = false;
  const emit = (cbName: string, ...args: unknown[]) => {
    const cb = currentProps[cbName];
    if (typeof cb === 'function') (cb as (...a: unknown[]) => void)(...args);
  };
  return {
    name,
    protocol: CONTROLLER_PROTOCOL,
    getState: () => store.get(),
    subscribe: (fn) => store.subscribe(fn),
    dispatch(event) {
      if (dead || !event || typeof event.type !== 'string') return false;
      const out = reducer(store.get(), event, currentProps, { emit: (n, ...a) => emit(n, ...a) });
      if (!out) return false;
      let changed = false;
      if (out.state && out.state !== store.get()) changed = store.set(out.state);
      if (Array.isArray(out.emit)) for (const [n, ...a] of out.emit) emit(n, ...a);
      return changed || Boolean(out.handled);
    },
    setProps(patch: Record<string, unknown> = {}) {
      if (dead) return;
      currentProps = { ...currentProps, ...patch };
      if (options.sync) {
        const next = options.sync(store.get(), currentProps);
        if (next && next !== store.get()) store.set(next);
      }
    },
    destroy() { dead = true; },
  };
}

// A02 交互层 · Toast 无头交互控制器（关闭/受控 open；自动消失策略由宿主计时器调用 dismiss 实现）
import { initialToastState, toastActions, toastReducer } from './state.ts';

export function createToastController(props: Record<string, unknown> = {}) {
  const initial = (p: Record<string, unknown>) => toastReducer(initialToastState, toastActions.sync(p.open === undefined ? true : Boolean(p.open)));
  return defineController(
    'toast',
    props,
    initial,
    (state: { open: boolean }, ev: Record<string, unknown>, p: Record<string, unknown>, helpers: { emit: (n: string, ...a: unknown[]) => void }) => {
      const emit = (name: string, ...args: unknown[]) => helpers.emit(name, ...args);
      const controlled = p.open !== undefined;
      const isOpen = () => (controlled ? Boolean(p.open) : state.open);
      const close = (reason: unknown) => {
        if (!isOpen()) return { handled: true };
        emit('onOpenChange', false);
        emit('onClose', { reason: reason ?? 'dismiss' });
        if (controlled) return { handled: true };
        return { state: toastReducer(state, toastActions.close()), handled: true };
      };
      switch (ev.type) {
        case 'toast.close':
        case 'dismiss':
        case 'close':
          return close(ev.reason ?? 'dismiss');
        case 'toast.open':
          if (isOpen()) return { handled: true };
          emit('onOpenChange', true);
          if (controlled) return { handled: true };
          return { state: toastReducer(state, toastActions.open()), handled: true };
        default:
          return null;
      }
    },
    {
      sync: (state: { open: boolean }, p: Record<string, unknown>) => {
        if (p.open === undefined) return null;
        const next = toastReducer(state, toastActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}
