// A08 渲染与平台绑定层 · VNode 到宿主节点的纯翻译器（无控制器/无状态，可单独用于任何绑定）

const REACT_EVENT = {
  click: 'onClick', dblclick: 'onDoubleClick', keydown: 'onKeyDown', keyup: 'onKeyUp', keypress: 'onKeyPress',
  input: 'onInput', change: 'onChange', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit', scroll: 'onScroll',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointermove: 'onPointerMove', pointerenter: 'onPointerEnter',
  pointerleave: 'onPointerLeave', mousedown: 'onMouseDown', mouseup: 'onMouseUp', mouseenter: 'onMouseEnter',
  mouseleave: 'onMouseLeave', contextmenu: 'onContextMenu',
};
const ATTR_ALIAS = { for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', autocomplete: 'autoComplete', colspan: 'colSpan', rowspan: 'rowSpan', maxlength: 'maxLength', minlength: 'minLength' };
const isEventProp = (k) => k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90;

export function reactEventName(domProp: string): string {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp[2].toUpperCase() + domProp.slice(3));
}

function styleToObject(style: unknown): unknown {
  if (!style || typeof style !== 'string') return style;
  return Object.fromEntries(style.split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...v] = s.split(':'); return [k.trim().startsWith('--') ? k.trim() : k.trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v.join(':').trim()]; }));
}

function wrapKey(React: any, node: any, key: number): any {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return node;
  if (React.isValidElement && React.isValidElement(node) && node.key === null) return React.cloneElement(node, { key });
  return node;
}

export function toReact(React: any, vnode: any, opts: Record<string, unknown> = {}): any {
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

const VUE_ATTR_ALIAS = { class: 'class', for: 'for', tabindex: 'tabindex' };

export function toVue(VueApi: any, vnode: any, opts: Record<string, unknown> = {}): any {
  const { h, Teleport } = VueApi;
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return vnode;
  if (Array.isArray(vnode)) return vnode.map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  const { tag, props = {}, children = [] } = vnode;
  const kids = (children ?? []).map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  if (tag === '#fragment') return h('template', {}, kids);
  if (tag === '#portal') {
    const target = opts.portalContainer ?? 'body';
    return Teleport ? h(Teleport, { to: typeof target === 'string' ? target : 'body' }, kids) : h('template', {}, kids);
  }
  const vp = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') { vp.class = v; continue; }
    if (k === 'style') { vp.style = typeof v === 'string' ? v : v; continue; }
    if (k === 'for') { vp.for = v; continue; }
    if (VUE_ATTR_ALIAS[k]) { vp[k] = v; continue; }
    vp[k] = v;
  }
  return h(tag, vp, kids);
}
