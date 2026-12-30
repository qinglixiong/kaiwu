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

// A02 交互层 · Button 声明式组件的无头交互控制器（WAI-ARIA APG Button 模式）
// 行为只依赖 A03 状态模型与传入 props，不碰 DOM / 框架：
//   - 禁用或加载中阻止激活，但加载中不移除焦点；
//   - Enter 在 keydown 激活；Space 在 keydown 进入按压、keyup 激活（对齐 APG Button 键盘语义）；
//   - 受控 loading 变化经 setProps 同步，不复制状态源。
import { buttonActions, buttonReducer, initialButtonState, selectButtonBusy } from './state.ts';

export function createButtonController(props: Record<string, unknown> = {}) {
  const initial = () => buttonReducer(initialButtonState, buttonActions.loading(Boolean(props.loading)));
  return defineController(
    'button',
    props,
    initial,
    (state: { pressed: boolean; loading: boolean }, ev: Record<string, unknown>, p: Record<string, unknown>) => {
      const emitClick = (source: unknown): void => {
        const onClick = p['onClick'];
        if (typeof onClick === 'function') {
          (onClick as (info: { id: unknown; source: unknown }) => void)({ id: p['id'], source });
        }
      };
      const fire = (source: unknown) => {
        emitClick(source);
        return { handled: true };
      };
      const blocked = () => selectButtonBusy(state, p);
      switch (ev.type) {
        case 'press': {
          if (blocked()) return { handled: true };
          const next = buttonReducer(state, buttonActions.press());
          return next === state ? { handled: true } : { state: next, handled: true };
        }
        case 'release': {
          const wasPressed = state.pressed;
          const nextState = buttonReducer(state, buttonActions.release());
          if (blocked() || !wasPressed) return nextState === state ? { handled: true } : { state: nextState, handled: true };
          emitClick(ev.source ?? 'pointer');
          return nextState === state ? { handled: true } : { state: nextState, handled: true };
        }
        case 'button.activate':
        case 'activate': {
          if (blocked()) return { handled: true };
          return fire(ev.source ?? 'pointer');
        }
        case 'keydown': {
          const key = String(ev.key ?? '');
          if (key === 'Enter') return blocked() ? { handled: true } : fire('keyboard');
          if (key === ' ' || key === 'Spacebar') {
            if (blocked()) return { handled: true };
            const next = buttonReducer(state, buttonActions.press());
            return next === state ? { handled: true } : { state: next, handled: true };
          }
          return null;
        }
        case 'keyup': {
          const key = String(ev.key ?? '');
          if (key !== ' ' && key !== 'Spacebar') return null;
          const wasPressed = state.pressed;
          const nextState = buttonReducer(state, buttonActions.release());
          if (blocked() || !wasPressed) return nextState === state ? { handled: true } : { state: nextState, handled: true };
          emitClick('keyboard');
          return nextState === state ? { handled: true } : { state: nextState, handled: true };
        }
        case 'blur': {
          const nextState = buttonReducer(state, buttonActions.release());
          return nextState === state ? null : { state: nextState };
        }
        default:
          return null;
      }
    },
    {
      sync: (state: { pressed: boolean; loading: boolean }, p: Record<string, unknown>) => {
        const next = buttonReducer(state, buttonActions.loading(Boolean(p.loading)));
        return next === state ? null : next;
      },
    },
  );
}
