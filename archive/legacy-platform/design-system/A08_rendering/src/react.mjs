// A08 渲染与平台绑定层 · React 薄宿主绑定（不把 React 带进地基：由调用方注入 React 实例）
// 绑定只做三件事：VNode → React 元素、props 同步进控制器、useSyncExternalStore 订阅状态。
import { createComponentController, renderHeadless, componentContract, HEADLESS_NAMES } from './runtime.mjs';

import { toReact, reactEventName } from './vnode-translators.mjs';
export { toReact, reactEventName };

export function createReactBindings(React, opts = {}) {
  if (!React || typeof React.createElement !== 'function' || typeof React.useSyncExternalStore !== 'function') {
    throw new Error('createReactBindings 需要注入 React 18+ 实例（含 useSyncExternalStore）');
  }
  const cache = new Map();
  function bind(name) {
    if (!HEADLESS_NAMES.includes(name)) throw new Error(`未知无头组件：${name}`);
    if (cache.has(name)) return cache.get(name);
    const def = componentContract(name);
    function Bound(props) {
      const ctrlRef = React.useRef(null);
      if (ctrlRef.current === null) ctrlRef.current = createComponentController(name, props);
      const ctrl = ctrlRef.current;
      const state = React.useSyncExternalStore(ctrl.subscribe, ctrl.getState, ctrl.getState);
      React.useEffect(() => { ctrl.setProps(props); });
      React.useEffect(() => () => ctrl.destroy(), []);
      const vnode = renderHeadless(name, { props, state, dispatch: (ev) => ctrl.dispatch(ev) });
      return toReact(React, vnode, opts);
    }
    Bound.displayName = `Headless(${def.zh ?? name})`;
    cache.set(name, Bound);
    return Bound;
  }
  return bind;
}
