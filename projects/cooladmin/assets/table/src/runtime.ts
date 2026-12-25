// Table 能力资产 · VNode 与转义（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs）
// 随包自包含，不引用平台运行时；协议 01-vnode-v1。
// A01 视图层 · 框架无关 VNode 协议（01-vnode-v1）
//   vnode = { tag, props?, children? } | { tag: '#portal', children } | { tag: '#fragment', children }
//   - props 用 DOM 属性名（class/for/tabindex/aria-*/data-*/style）；style 为对象
//   - 事件写在 props 里：on<DOM事件名>（如 onClick / onKeydown / onInput / onPointerenter），值是 (event) => void；
//     采用「on + 首字母大写 + 其余小写」的稳定拼写（Vue/Web Components 原生一致，React 宿主映射为 onKeyDown 等）
//   - 不出现任何框架词（React/Vue/hook/jsx），宿主 A08 负责翻译成真实宿主节点。
export const VNODE_PROTOCOL = '01-vnode-v1';

export const cls = (...xs) => xs.filter(Boolean).join(' ');
export const h = (tag, props = {}, children) => {
  const node = { tag, props };
  if (children !== undefined && children !== null) node.children = (Array.isArray(children) ? children : [children]).filter((c) => c !== undefined && c !== null && c !== false);
  return node;
};
export const portal = (children) => ({ tag: '#portal', props: {}, children: [].concat(children).flat().filter(Boolean) });
export const fragment = (children) => ({ tag: '#fragment', props: {}, children: [].concat(children).flat().filter(Boolean) });
export const text = (value) => (value === undefined || value === null || value === false ? '' : String(value));
export const iconVNode = (name, size = 'sm', tone = 'inherit', extra = {}) =>
  h('svg', { class: cls('hs-icon', extra.className), 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' }, h('use', { href: `#icon-${name}` }));
const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML 实体转义（唯一出口，禁止各调用点自行拼接转义） */
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
