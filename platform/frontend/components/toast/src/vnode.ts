// 框架无关 VNode 协议（01-vnode-v1），竖切自 app-shell/A01_view/src/headless/vnode.mjs
export type VNode = { tag: string; props: Record<string, unknown>; children: VNode[] };
export const VNODE_PROTOCOL = '01-vnode-v1';
export const cls = (...xs: Array<string | false | null | undefined>): string => xs.filter(Boolean).join(' ');
export const h = (tag: string, props: Record<string, unknown> = {}, children?: unknown): VNode => {
  const node: VNode = { tag, props, children: [] };
  if (children !== undefined && children !== null) {
    const list = (Array.isArray(children) ? children : [children]).filter((c) => c !== undefined && c !== null && c !== false);
    node.children = list as VNode[];
  }
  return node;
};
export const portal = (children: unknown): VNode => ({ tag: '#portal', props: {}, children: [].concat(children as []).flat().filter(Boolean) as VNode[] });
export const fragment = (children: unknown): VNode => ({ tag: '#fragment', props: {}, children: [].concat(children as []).flat().filter(Boolean) as VNode[] });
export const text = (value: unknown): string => (value === undefined || value === null || value === false ? '' : String(value));
export const iconVNode = (name: string, size = 'sm', tone = 'inherit', extra: Record<string, unknown> = {}): VNode =>
  h('svg', { class: cls('hs-icon', String(extra.className ?? '')), 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' }, h('use', { href: '#icon-' + name }));
