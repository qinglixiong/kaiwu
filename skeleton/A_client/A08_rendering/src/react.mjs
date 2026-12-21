// A08 渲染与平台绑定层 · React 薄宿主绑定（不把 React 带进地基：由调用方注入 React 实例）
// 绑定只做三件事：VNode → React 元素、props 同步进控制器、useSyncExternalStore 订阅状态。
import { createComponentController, renderHeadless, componentContract, HEADLESS_NAMES } from './runtime.mjs';

const REACT_EVENT = {
  click: 'onClick', dblclick: 'onDoubleClick', keydown: 'onKeyDown', keyup: 'onKeyUp', keypress: 'onKeyPress',
  input: 'onInput', change: 'onChange', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit', scroll: 'onScroll',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointermove: 'onPointerMove', pointerenter: 'onPointerEnter',
  pointerleave: 'onPointerLeave', mousedown: 'onMouseDown', mouseup: 'onMouseUp', mouseenter: 'onMouseEnter',
  mouseleave: 'onMouseLeave', contextmenu: 'onContextMenu',
};
const ATTR_ALIAS = { for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', autocomplete: 'autoComplete', colspan: 'colSpan', rowspan: 'rowSpan', maxlength: 'maxLength', minlength: 'minLength' };
const isEventProp = (k) => k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90;

export function reactEventName(domProp) {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp[2].toUpperCase() + domProp.slice(3));
}

function styleToObject(style) {
  if (!style || typeof style !== 'string') return style;
  return Object.fromEntries(style.split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...v] = s.split(':'); return [k.trim().startsWith('--') ? k.trim() : k.trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v.join(':').trim()]; }));
}

export function toReact(React, vnode, opts = {}) {
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return vnode;
  if (Array.isArray(vnode)) return vnode.map((c, i) => wrapKey(React, toReact(React, c, opts), i));
  const { tag, props = {}, children = [] } = vnode;
  const kids = (children ?? []).map((c, i) => wrapKey(React, toReact(React, c, opts), i));
  if (tag === '#fragment') return React.createElement(React.Fragment, null, ...kids);
  if (tag === '#portal') {
    const el = React.createElement(React.Fragment, null, ...kids);
    return typeof opts.createPortal === 'function' ? opts.createPortal(el, opts.portalContainer ?? null) : el;
  }
  const rp = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') { rp.className = v; continue; }
    if (isEventProp(k) && typeof v === 'function') { rp[reactEventName(k)] = v; continue; }
    if (k === 'style') { rp.style = styleToObject(v); continue; }
    if (ATTR_ALIAS[k]) { rp[ATTR_ALIAS[k]] = v; continue; }
    rp[k] = v;
  }
  if ((tag === 'input' || tag === 'textarea') && 'value' in rp && typeof rp.onChange !== 'function') {
    rp.onChange = typeof rp.onInput === 'function' ? rp.onInput : () => {};
  }
  return React.createElement(tag, rp, ...kids);
}
function wrapKey(React, node, key) {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return node;
  if (React.isValidElement && React.isValidElement(node) && node.key === null) return React.cloneElement(node, { key });
  return node;
}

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
