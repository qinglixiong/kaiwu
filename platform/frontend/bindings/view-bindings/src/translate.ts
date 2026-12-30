// A08 渲染与平台绑定层 · VNode 到宿主节点的纯翻译器（无控制器/无状态，可单独用于任何绑定）

export interface ReactApi {
  Fragment?: unknown;
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  cloneElement?(element: object, props: Record<string, unknown>): unknown;
  isValidElement?(value: unknown): boolean;
  useRef?(initial: unknown): { current: unknown };
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useSyncExternalStore?(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => unknown,
    getServerSnapshot?: () => unknown,
  ): unknown;
}

export interface VueApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  Teleport?: unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
}

const REACT_EVENT: Readonly<Record<string, string>> = {
  click: 'onClick', dblclick: 'onDoubleClick', keydown: 'onKeyDown', keyup: 'onKeyUp', keypress: 'onKeyPress',
  input: 'onInput', change: 'onChange', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit', scroll: 'onScroll',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointermove: 'onPointerMove', pointerenter: 'onPointerEnter',
  pointerleave: 'onPointerLeave', pointerover: 'onPointerOver', pointerout: 'onPointerOut', mousedown: 'onMouseDown', mouseup: 'onMouseUp', mouseenter: 'onMouseEnter',
  mouseleave: 'onMouseLeave', contextmenu: 'onContextMenu',
};
const ATTR_ALIAS: Readonly<Record<string, string>> = {
  for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', autocomplete: 'autoComplete',
  colspan: 'colSpan', rowspan: 'rowSpan', maxlength: 'maxLength', minlength: 'minLength',
};
const isEventProp = (k: string): boolean => k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function reactEventName(domProp: string): string {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp.charAt(2).toUpperCase() + domProp.slice(3));
}

function styleToObject(style: unknown): unknown {
  if (!style || typeof style !== 'string') return style;
  return Object.fromEntries(style.split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [rawKey = '', ...rest] = s.split(':');
    const key = rawKey.trim();
    const value = rest.join(':').trim();
    return [key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_match: string, c: string) => c.toUpperCase()), value];
  }));
}

function wrapKey(React: ReactApi, node: unknown, key: number): unknown {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return node;
  if (React.isValidElement && React.isValidElement(node) && typeof node === 'object') {
    const element = node as { key?: unknown };
    if (element.key === null && React.cloneElement) return React.cloneElement(node, { key });
  }
  return node;
}

export function toReact(React: ReactApi, vnode: unknown, opts: Record<string, unknown> = {}): unknown {
  const rootMerge = typeof opts['rootMerge'] === 'function'
    ? (opts['rootMerge'] as (props: Record<string, unknown>) => Record<string, unknown>)
    : null;
  const controlMerge = typeof opts['controlMerge'] === 'function'
    ? (opts['controlMerge'] as (props: Record<string, unknown>) => Record<string, unknown>)
    : null;
  const childOpts = rootMerge ? { ...opts, rootMerge: undefined } : opts;
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return vnode;
  if (isRecord(vnode) && typeof vnode['$$typeof'] === 'symbol') return vnode;
  if (Array.isArray(vnode)) {
    const list: unknown[] = vnode;
    return list.map((c, i) => wrapKey(React, toReact(React, c, childOpts), i));
  }
  const record = vnode as Record<string, unknown>;
  const tag = record['tag'];
  const props = isRecord(record['props']) ? record['props'] : {};
  const children: unknown[] = Array.isArray(record['children']) ? record['children'] : [];
  const kids = children.map((c, i) => wrapKey(React, toReact(React, c, childOpts), i));
  if (tag === '#fragment') return React.createElement(React.Fragment, null, ...kids);
  if (tag === '#portal') {
    const el = React.createElement(React.Fragment, null, ...kids);
    const createPortal = opts['createPortal'];
    if (typeof createPortal === 'function') {
      return (createPortal as (element: unknown, container: unknown) => unknown)(el, opts['portalContainer'] ?? null);
    }
    return el;
  }
  const rp: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') { rp['className'] = v; continue; }
    if (isEventProp(k) && typeof v === 'function') { rp[reactEventName(k)] = v; continue; }
    if (k === 'style') { rp['style'] = styleToObject(v); continue; }
    const alias = ATTR_ALIAS[k];
    if (alias) { rp[alias] = v; continue; }
    rp[k] = v;
  }
  if ((tag === 'input' || tag === 'textarea') && 'value' in rp && typeof rp['onChange'] !== 'function') {
    rp['onChange'] = typeof rp['onInput'] === 'function' ? rp['onInput'] : () => {};
  }
  const rootKey = opts['key'];
  if (rootKey !== undefined && rootKey !== null) rp['key'] = rootKey;
  const merged = tag === 'input' || tag === 'textarea' || tag === 'select'
    ? (controlMerge ? controlMerge(rp) : rp)
    : (rootMerge ? rootMerge(rp) : rp);
  return React.createElement(tag, merged, ...kids);
}

const VUE_ATTR_ALIAS: Readonly<Record<string, string>> = { class: 'class', for: 'for', tabindex: 'tabindex' };

export function toVue(VueApi: VueApi, vnode: unknown, opts: Record<string, unknown> = {}): unknown {
  const { h, Teleport } = VueApi;
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return vnode;
  if (Array.isArray(vnode)) {
    const list: unknown[] = vnode;
    return list.map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  }
  const record = vnode as Record<string, unknown>;
  const tag = record['tag'];
  const props = isRecord(record['props']) ? record['props'] : {};
  const children: unknown[] = Array.isArray(record['children']) ? record['children'] : [];
  const kids = children.map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  if (tag === '#fragment') return h('template', {}, kids);
  if (tag === '#portal') {
    const target = opts['portalContainer'] ?? 'body';
    return Teleport ? h(Teleport, { to: typeof target === 'string' ? target : 'body' }, kids) : h('template', {}, kids);
  }
  const vp: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') { vp['class'] = v; continue; }
    if (k === 'style') { vp['style'] = v; continue; }
    if (k === 'for') { vp['for'] = v; continue; }
    const alias = VUE_ATTR_ALIAS[k];
    if (alias) { vp[alias] = v; continue; }
    vp[k] = v;
  }
  return h(tag, vp, kids);
}

/** 纯函数：在 VNode 树（或根节点）上映射 props，供 toVue 之前改写事件载荷/合并根属性，不修改原节点。 */
export function mapVNode(node: unknown, mapProps: (tag: string, props: Record<string, unknown>) => Record<string, unknown>, rootOnly = false): unknown {
  if (!isRecord(node) || typeof node['tag'] !== 'string') return node;
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const nextChildren = rootOnly ? children : children.map((c) => mapVNode(c, mapProps, false));
  const props = isRecord(node['props']) ? node['props'] : {};
  return { ...node, props: mapProps(node['tag'], props), children: nextChildren };
}
