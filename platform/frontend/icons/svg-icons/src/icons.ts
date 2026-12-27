// 语义命名 SVG 图标查表（零依赖纯函数）。真源：lucide 1.96.0（ISC），全量 2537 个随包落盘。
export interface IconEntry { name: string; file: string; category: string; usage?: string; keywords?: string[]; }
export interface IconCatalog {
  grid: number;
  stroke: number;
  fill: string;
  color: string;
  /** 语义别名 → lucide 正式名，例如 close → x */
  aliases?: Record<string, string>;
  icons: IconEntry[];
}
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }

/** 精确名优先；缺省时走 aliases（如 close → x）。返回条目里 name 为解析后的正式名。 */
export function findIcon(catalog: IconCatalog, name: string): IconEntry | null {
  const direct = catalog.icons.find((i) => i.name === name);
  if (direct) return direct;
  const target = catalog.aliases?.[name];
  if (!target) return null;
  return catalog.icons.find((i) => i.name === target) ?? null;
}

export function iconsByCategory(catalog: IconCatalog, category: string): IconEntry[] {
  return catalog.icons.filter((i) => i.category === category);
}

/** 解析别名后的正式图标名；非法名抛错，未知名抛错（不再静默返回空图标）。 */
export function resolveIconName(catalog: IconCatalog, name: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new TypeError('非法图标名：' + name);
  const hit = findIcon(catalog, name);
  if (!hit) throw new RangeError('未收录的图标名：' + name);
  return hit.name;
}

export function iconUseVNode(name: string, size: 'sm' | 'md' = 'sm', tone = 'inherit'): VNode {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new TypeError('非法图标名：' + name);
  return {
    tag: 'svg',
    props: { class: 'hs-icon', 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true', focusable: 'false' },
    children: [{ tag: 'use', props: { href: '#icon-' + name } }],
  };
}
