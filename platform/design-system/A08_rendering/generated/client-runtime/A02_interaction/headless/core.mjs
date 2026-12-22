// A02 交互层 · 无头组件控制器内核（零依赖纯逻辑：不碰 DOM、不碰任何框架、不读时钟/随机数）。
// 统一控制器协议（01-controller-v1）：
//   { name, getState(), subscribe(fn) -> 取消订阅, dispatch(event) -> bool, setProps(patch), destroy() }
// 受控/非受控双模式规则（行业标准）：
//   - props 里给了受控字段（如 value/checked/open/sort/selectedKeys…）→ 状态跟随 props，事件只回调不自行改源；
//   - 没给 → 控制器内部维护；两者互不打架，宿主通过 setProps 同步新 props。

export const CONTROLLER_PROTOCOL = '01-controller-v1';

export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(next) {
      if (next === state) return false;
      state = next;
      for (const fn of [...subs]) fn(state);
      return true;
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

/** 控制器脚手架：reducer(state, event, props) → { state?, emit?: [cbName, args][] } | null */
export function defineController(name, props, initial, reducer, options = {}) {
  let currentProps = { ...props };
  const store = createStore(initial(currentProps));
  let dead = false;
  const emit = (cbName, ...args) => {
    const cb = currentProps[cbName];
    if (typeof cb === 'function') cb(...args);
  };
  const ctrl = {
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
    setProps(patch = {}) {
      if (dead) return;
      currentProps = { ...currentProps, ...patch };
      if (options.sync) {
        const next = options.sync(store.get(), currentProps);
        if (next && next !== store.get()) store.set(next);
      }
    },
    destroy() {
      dead = true;
    },
  };
  return ctrl;
}

