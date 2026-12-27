export interface IconEntry { name: string; file: string; category: string; usage?: string; keywords?: string[]; }
export interface IconCatalog {
  grid: number;
  stroke: number;
  fill: string;
  color: string;
  aliases?: Record<string, string>;
  icons: IconEntry[];
}
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export declare function findIcon(catalog: IconCatalog, name: string): IconEntry | null;
export declare function iconsByCategory(catalog: IconCatalog, category: string): IconEntry[];
export declare function resolveIconName(catalog: IconCatalog, name: string): string;
export declare function iconUseVNode(name: string, size?: 'sm' | 'md', tone?: string): VNode;

// sprite：组件用 <use href="#icon-name">，宿主必须把用到的 symbol 内联进同一文档。
export declare function svgToSymbol(name: string, raw: string): string;
export declare function spriteMarkup(symbols: readonly string[]): string;
export declare function collectUsedIcons(html: string): string[];
// Node 侧（构建期 / 服务端）：src/sprite-node.ts
export declare function loadSprite(svgDir: string, names: readonly string[]): string;
export declare function loadFullSprite(svgDir: string): string;
