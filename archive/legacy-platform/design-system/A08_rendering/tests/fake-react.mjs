// A08 测试辅助：最小假 React（createElement / hooks 渲染循环），只为验证薄绑定接线，不模拟 React 内部实现。
export function createFakeReact() {
  const Fragment = Symbol('Fragment');
  const ELEM = Symbol('el');
  let current = null;
  const React = {
    Fragment,
    createElement(type, props, ...children) { return { $$typeof: ELEM, type, props: props ?? {}, children: children.flat() }; },
    isValidElement(x) { return Boolean(x && x.$$typeof === ELEM); },
    cloneElement(el, extra) { return { ...el, props: { ...el.props, ...extra } }; },
    useRef(init) { const i = current.idx++; if (!(i in current.hooks)) current.hooks[i] = { current: init }; return current.hooks[i]; },
    useSyncExternalStore(sub, get) {
      const i = current.idx++;
      if (!(i in current.hooks)) {
        const slot = { get, unsub: null };
        current.hooks[i] = slot;
        slot.unsub = sub(() => { scheduled = true; });
      }
      return get();
    },
    useEffect(fn, deps) {
      const i = current.idx++;
      const prev = current.hooks[i];
      const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((d, k) => Object.is(d, prev.deps[k]));
      if (prev && prev.deps === undefined && deps === undefined) { /* 无 deps：每次渲染都执行 */ }
      if (prev && !deps) { current.pending.push({ slot: prev, fn }); return; }
      if (prev && same) return;
      const slot = prev ?? { cleanup: null };
      current.hooks[i] = slot;
      slot.deps = deps;
      current.pending.push({ slot, fn });
    },
  };
  let scheduled = false;
  function makeRoot(Component, props) {
    const inst = { hooks: [], props: { ...props }, tree: null };
    function renderOnce() {
      const pending = [];
      current = { hooks: inst.hooks, idx: 0, pending };
      let tree;
      try { tree = Component(inst.props); } finally { current = null; }
      for (const { slot, fn } of pending) { slot.cleanup?.(); slot.cleanup = fn() ?? null; }
      inst.tree = tree;
      return tree;
    }
    function drain() {
      let n = 0;
      do { scheduled = false; renderOnce(); } while (scheduled && ++n < 12);
      return inst.tree;
    }
    drain();
    return {
      get tree() { return inst.tree; },
      rerender(next) { inst.props = { ...inst.props, ...next }; return drain(); },
      act() { return drain(); },
      unmount() { for (const s of inst.hooks) s?.cleanup?.(); },
    };
  }
  React.mount = makeRoot;
  return React;
}
