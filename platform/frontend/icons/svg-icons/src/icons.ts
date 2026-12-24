// 语义命名 SVG 图标查表（零依赖纯函数），竖切自 design-system/A10_design_system/icons/index.json
export interface IconEntry { name: string; file: string; category: string; usage: string; keywords?: string[]; }
export interface IconCatalog { grid: number; stroke: number; fill: string; color: string; icons: IconEntry[]; }
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export function findIcon(catalog: IconCatalog, name: string): IconEntry | null {
  return catalog.icons.find((i) => i.name === name) ?? null;
}
export function iconsByCategory(catalog: IconCatalog, category: string): IconEntry[] {
  return catalog.icons.filter((i) => i.category === category);
}
export function iconUseVNode(name: string, size: 'sm' | 'md' = 'sm', tone = 'inherit'): VNode {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new TypeError('非法图标名：' + name);
  return {
    tag: 'svg',
    props: { class: 'hs-icon', 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' },
    children: [{ tag: 'use', props: { href: '#icon-' + name } }],
  };
}
