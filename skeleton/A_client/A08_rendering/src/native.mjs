// A08 渲染与平台绑定层 · React Native 薄宿主绑定（调用方注入 RN 的 React 与 View/Text/Pressable/TextInput/ScrollView）
// 复用同一份行为内核与渲染模型，仅把 DOM 标签映射为 RN 原语；样式类由平台主题表按 class→style 映射（不把 CSS 带进 RN）。
import { createComponentController, renderHeadless, HEADLESS_NAMES } from './runtime.mjs';

export const RN_TAG_MAP = Object.freeze({
  div: 'View', span: 'Text', p: 'Text', h1: 'Text', h2: 'Text', h3: 'Text', h4: 'Text', strong: 'Text', em: 'Text',
  button: 'Pressable', input: 'TextInput', textarea: 'TextInput', pre: 'Text', code: 'Text', label: 'Text',
  ul: 'View', ol: 'View', li: 'View', nav: 'View', table: 'View', thead: 'View', tbody: 'View', tr: 'View', th: 'View', td: 'View', svg: 'View', use: 'View',
});

/** 把 A01 VNode 转成 RN 元素树；opts.primitives 至少含 View/Text/Pressable/TextInput；opts.styleOf(className) 可按类名映射样式。 */
export function toReactNative(RN, vnode, opts = {}) {
  const prim = opts.primitives ?? RN;
  return mapNode(RN, vnode, prim, opts);
}
function mapNode(RN, vnode, prim, opts) {
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode);
  if (Array.isArray(vnode)) return vnode.map((c) => mapNode(RN, c, prim, opts)).filter((c) => c !== null);
  const { tag, props = {}, children = [] } = vnode;
  const kids = (children ?? []).map((c) => mapNode(RN, c, prim, opts)).filter((c) => c !== null);
  if (tag === '#fragment' || tag === '#portal') return kids.length === 1 ? kids[0] : kids;
  const mapped = RN_TAG_MAP[tag] ?? 'View';
  const Comp = prim[mapped] ?? RN[mapped] ?? prim.View;
  const rp = {};
  const cls = [];
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k === 'class') { cls.push(v); continue; }
    if (k === 'style') { rp.style = [opts.styleOf ? null : undefined, v].filter(Boolean); continue; }
    if (k === 'onClick' && typeof v === 'function' && mapped === 'Pressable') { rp.onPress = v; continue; }
    if (k === 'onInput' && typeof v === 'function' && mapped === 'TextInput') { rp.onChangeText = (t) => v({ target: { value: t } }); continue; }
    if (k === 'onChange' && typeof v === 'function' && mapped === 'TextInput') { rp.onChange = () => {}; continue; }
    if (k === 'onKeydown' || k === 'onKeyDown') { if (typeof v === 'function') rp.onKeyPress = (e) => v({ key: e?.nativeEvent?.key ?? e?.key, shiftKey: e?.shiftKey }); continue; }
    if (k === 'href' || k === 'class' || k === 'for') continue;
    if (k === 'hidden') { rp.style = [...(rp.style ?? []), v ? { display: 'none' } : null].filter(Boolean); continue; }
    if (k === 'disabled' && mapped === 'Pressable') { rp.disabled = Boolean(v); continue; }
    rp[k] = v;
  }
  const mappedStyle = opts.styleOf ? opts.styleOf(cls.filter(Boolean).join(' ')) : null;
  if (mappedStyle) rp.style = [rp.style, mappedStyle];
  if (cls.length) rp.accessibilityRole = rp.accessibilityRole ?? undefined;
  return RN.createElement(Comp, rp, ...kids);
}

/** 生成 RN 版薄组件：createReactNativeBindings({ React, View, Text, Pressable, TextInput }, { styleOf }) → bind(name) → 组件 */
export function createReactNativeBindings(RN, opts = {}) {
  const React = RN.React ?? RN;
  const prim = opts.primitives ?? RN;
  const cache = new Map();
  return function bind(name) {
    if (!HEADLESS_NAMES.includes(name)) throw new Error(`未知无头组件：${name}`);
    if (cache.has(name)) return cache.get(name);
    function NativeBound(props) {
      const ctrlRef = React.useRef(null);
      if (ctrlRef.current === null) ctrlRef.current = createComponentController(name, props);
      const ctrl = ctrlRef.current;
      const state = React.useSyncExternalStore(ctrl.subscribe, ctrl.getState, ctrl.getState);
      React.useEffect(() => { ctrl.setProps(props); });
      React.useEffect(() => () => ctrl.destroy(), []);
      const vnode = renderHeadless(name, { props, state, dispatch: (ev) => ctrl.dispatch(ev) });
      return toReactNative(RN, vnode, { ...opts, primitives: prim });
    }
    cache.set(name, NativeBound);
    return NativeBound;
  };
}
