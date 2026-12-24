export interface IconEntry { name: string; file: string; category: string; usage: string; keywords?: string[]; }
export interface IconCatalog { grid: number; stroke: number; fill: string; color: string; icons: IconEntry[]; }
export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export declare function findIcon(catalog: IconCatalog, name: string): IconEntry | null;
export declare function iconsByCategory(catalog: IconCatalog, category: string): IconEntry[];
export declare function iconUseVNode(name: string, size?: 'sm' | 'md', tone?: string): VNode;
