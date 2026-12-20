// 覆盖层层级栈：后打开的在上层；Esc、外点、外焦点只由最上层处理。
// 行业做法（Radix DismissableLayer / Fluent）都是“按激活顺序，只有最上层可被关闭”，静态优先级不够。

export function createLayerStack() {
  const layers = [];

  function push(id, { kind = 'overlay', scope = null } = {}) {
    if (layers.some((l) => l.id === id)) throw new Error(`层已存在：${id}`);
    layers.push({ id, kind, scope });
    return api;
  }

  function pop(id) {
    const index = layers.findIndex((l) => l.id === id);
    if (index < 0) return null;
    return layers.splice(index, 1)[0];
  }

  function top() {
    return layers[layers.length - 1] || null;
  }

  function topScope() {
    const layer = top();
    return layer ? layer.scope : null;
  }

  function isTop(id) {
    const layer = top();
    return !!layer && layer.id === id;
  }

  function contains(id) {
    return layers.some((l) => l.id === id);
  }

  function depth() {
    return layers.length;
  }

  function ids() {
    return layers.map((l) => l.id);
  }

  const api = { push, pop, top, topScope, isTop, contains, depth, ids };
  return api;
}
