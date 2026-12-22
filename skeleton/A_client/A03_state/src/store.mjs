// A03 状态层 · 单一 store 内核（单向数据流）
// 标准来源：Redux 三原则（单一 store / 状态只读 / 纯 reducer）https://redux.js.org/understanding/thinking-in-redux/three-principles
//           React 纯函数约定 https://react.dev/learn/keeping-components-pure
// 本层只提供一种方案：一个 store、纯 reducer、选择器精确订阅、内置 thunk 异步入口；不造第二套 store。

/**
 * 创建端侧唯一 store。
 * @param {Function} reducer 根 reducer：(state, action) => nextState，必须纯、不可变更新
 * @param {unknown} [preloadedState] 预置状态（测试/水合用）；缺省用 INIT 动作求初值
 * @returns store：getState / dispatch / subscribe / select / replaceReducer
 */
export function createStore(reducer, preloadedState) {
  if (typeof reducer !== 'function') throw new TypeError('createStore 需要 reducer 函数');
  let currentReducer = reducer;
  let state = preloadedState === undefined
    ? currentReducer(undefined, { type: '@@store/INIT' })
    : preloadedState;
  let reducing = false;
  let dispatching = false;
  const listeners = new Set();

  function getState() {
    return state;
  }

  function dispatch(action) {
    if (typeof action === 'function') {
      // 唯一异步入口（thunk）：签名 (dispatch, getState) => unknown
      return action(dispatch, getState);
    }
    if (!action || typeof action !== 'object' || typeof action.type !== 'string' || !action.type) {
      throw new TypeError('dispatch 需要带 type 的普通动作对象或 thunk 函数');
    }
    if (reducing) throw new Error('reducer 执行期间不得再次 dispatch');
    if (dispatching) throw new Error('dispatch 期间不得再次 dispatch（请在 thunk 或订阅回调中派发）');
    dispatching = true;
    let changed;
    try {
      reducing = true;
      const prev = state;
      const next = currentReducer(state, action);
      if (next === undefined) throw new Error(`reducer 返回了 undefined（动作 ${action.type}）`);
      state = next;
      changed = !Object.is(prev, next);
    } finally {
      reducing = false;
      dispatching = false;
    }
    if (changed) {
      // 先快照再通知：订阅者在回调里退订不会影响本轮通知
      for (const listener of [...listeners]) listener();
    }
    return action;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('subscribe 需要监听函数');
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /**
   * 选择器订阅：仅当选择结果按 equals 判定发生变化时才通知（Zustand/useSyncExternalStore 同款精确订阅）。
   * @param {(state: unknown) => unknown} selector
   * @param {(value: unknown, prev: unknown) => void} listener
   * @param {{ equals?: (a: unknown, b: unknown) => boolean, immediate?: boolean }} [options]
   */
  function select(selector, listener, options = {}) {
    if (typeof selector !== 'function') throw new TypeError('select 需要选择器函数');
    if (typeof listener !== 'function') throw new TypeError('select 需要监听函数');
    const equals = options.equals ?? Object.is;
    let current = selector(getState());
    if (options.immediate) listener(current, undefined);
    return subscribe(() => {
      const next = selector(getState());
      if (equals(next, current)) return;
      const prev = current;
      current = next;
      listener(next, prev);
    });
  }

  function replaceReducer(nextReducer) {
    if (typeof nextReducer !== 'function') throw new TypeError('replaceReducer 需要 reducer 函数');
    currentReducer = nextReducer;
    dispatch({ type: '@@store/REPLACE' });
  }

  return { getState, dispatch, subscribe, select, replaceReducer };
}

/**
 * 合并多个切片 reducer：未变化的切片保持原引用，全部未变则返回原根状态（保证精确订阅不误报）。
 * @param {Record<string, Function>} reducers
 */
export function combineReducers(reducers) {
  const keys = Object.keys(reducers);
  for (const key of keys) {
    if (typeof reducers[key] !== 'function') throw new TypeError(`切片 reducer 必须是函数：${key}`);
  }
  return function combination(state = {}, action) {
    let hasChanged = false;
    const next = {};
    for (const key of keys) {
      const prevSlice = state[key];
      const nextSlice = reducers[key](prevSlice, action);
      if (nextSlice === undefined) throw new Error(`切片 reducer 返回了 undefined：${key}（动作 ${action?.type}）`);
      next[key] = nextSlice;
      if (!hasChanged && !Object.is(prevSlice, nextSlice)) hasChanged = true;
    }
    return hasChanged ? next : state;
  };
}

/**
 * 记忆化选择器（reselect 同款"输入不变不重算"）：仅缓存最近一次输入，防止派生数组/对象每次返回新引用。
 * @param {...Function} args 末尾是汇总函数，前面是输入选择器
 */
export function createSelector(...args) {
  // 支持两种写法：createSelector(a, b, combiner) 与 createSelector([a, b], combiner)
  let inputSelectors;
  let combiner;
  if (args.length === 2 && Array.isArray(args[0])) {
    inputSelectors = args[0];
    combiner = args[1];
  } else {
    combiner = args.pop();
    inputSelectors = args;
  }
  if (typeof combiner !== 'function' || inputSelectors.length === 0 || inputSelectors.some((f) => typeof f !== 'function')) {
    throw new TypeError('createSelector 需要输入选择器与汇总函数');
  }
  const argsList = inputSelectors;
  let lastInputs = null;
  let lastResult;
  let recomputations = 0;
  const selector = (state, ...rest) => {
    const inputs = argsList.map((input) => input(state, ...rest));
    if (lastInputs && rest.length === 0 && inputs.every((v, i) => Object.is(v, lastInputs[i]))) return lastResult;
    recomputations += 1;
    lastResult = combiner(...inputs);
    lastInputs = rest.length === 0 ? inputs : null;
    return lastResult;
  };
  selector.recomputations = () => recomputations;
  return selector;
}
