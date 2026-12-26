import type { VNodeChild, VNode, IconVNodeExtra } from './types.d.ts';
export type { VNodeChild, VNode, IconVNodeExtra } from './types.d.ts';

// Table 能力资产 · VNode 与转义（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs）
// 随包自包含，不引用平台运行时；协议 01-vnode-v1。
// A01 视图层 · 框架无关 VNode 协议（01-vnode-v1）
//   vnode = { tag, props?, children? } | { tag: '#portal', children } | { tag: '#fragment', children }
//   - props 用 DOM 属性名（class/for/tabindex/aria-*/data-*/style）；style 为对象
//   - 事件写在 props 里：on<DOM事件名>（如 onClick / onKeydown / onInput / onPointerenter），值是 (event) => void；
//     采用「on + 首字母大写 + 其余小写」的稳定拼写（Vue/Web Components 原生一致，React 宿主映射为 onKeyDown 等）
//   - 不出现任何框架词（React/Vue/hook/jsx），宿主 A08 负责翻译成真实宿主节点。
export const VNODE_PROTOCOL = '01-vnode-v1';

export const cls = (...xs: Array<string | false | null | undefined>): string => xs.filter(Boolean).join(' ');

function isChildValue(value: unknown): value is VNodeChild {
  return value !== undefined && value !== null && value !== false;
}

export const h = (tag: string, props: Record<string, unknown> = {}, children?: unknown): VNode => {
  const node: VNode = { tag, props };
  if (children !== undefined && children !== null) {
    const list: unknown[] = Array.isArray(children) ? children : [children];
    node.children = list.filter(isChildValue);
  }
  return node;
};

function flattenChildren(children: unknown): VNodeChild[] {
  const list: unknown[] = Array.isArray(children) ? children.flat(Infinity) : [children];
  return list.filter(isChildValue);
}

export const portal = (children: unknown): VNode => ({ tag: '#portal', props: {}, children: flattenChildren(children) });
export const fragment = (children: unknown): VNode => ({ tag: '#fragment', props: {}, children: flattenChildren(children) });
export const text = (value: unknown): string => (value === undefined || value === null || value === false ? '' : String(value));

export const iconVNode = (
  name: string,
  size = 'sm',
  tone = 'inherit',
  extra: IconVNodeExtra = {},
): VNode =>
  h(
    'svg',
    { class: cls('hs-icon', extra.className), 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' },
    h('use', { href: `#icon-${name}` }),
  );

const ESCAPE_MAP: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML 实体转义（唯一出口，禁止各调用点自行拼接转义） */
export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch] ?? ch);
