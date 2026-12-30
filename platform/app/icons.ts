/** 统一应用图标出口（第二层）：只消费 svg-icons 公开资产（目录 + SVG 源 + sprite），不维护第二套图形或字符映射。
 *  Bottom 状态等组件契约使用语义 iconId（如 sync-done），这里只做“语义名 → 图标库正式名”的接线。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IconCatalog } from '../frontend/icons/svg-icons/src/icons.ts';
import { spriteMarkup, svgToSymbol } from '../frontend/icons/svg-icons/src/sprite.ts';
import { memoized, trackReadText } from './fs-track.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FRONTEND_DIR = path.resolve(HERE, '../frontend');

/** 语义 iconId → lucide 正式图标名；只映射语义，不复制图形。 */
const SEMANTIC_ICON_NAMES: Readonly<Record<string, string>> = Object.freeze({
  'plug-connected': 'plug',
  'plug-connecting': 'plug-zap',
  'plug-offline': 'unplug',
  'plug-unknown': 'plug',
  'sync-done': 'circle-check',
  'sync-running': 'refresh-cw',
  'sync-queued': 'list-todo',
  'sync-conflict': 'circle-alert',
  'sync-stale': 'circle-alert',
  'sync-offline': 'circle-x',
  'task-failed': 'circle-x',
  'task-pending': 'circle-alert',
  'task-running': 'loader-circle',
  'task-idle': 'circle-dot',
  'health-ok': 'activity',
  'health-degraded': 'triangle-alert',
  'health-down': 'circle-x',
  'security-alert': 'shield-alert',
});

function catalogPath(frontendDir: string): string {
  return path.join(frontendDir, 'icons/svg-icons/data/index.json');
}

function appIconCatalog(frontendDir: string): IconCatalog {
  // 走 fs-track 统一缓存与失效：目录文件改动即重读，内层命中时把目录依赖上抛给外层派生。
  return memoized(`icon-catalog:${catalogPath(frontendDir)}`, () =>
    JSON.parse(trackReadText(catalogPath(frontendDir))) as IconCatalog,
  );
}

interface IconIndex {
  /** 正式名与别名 → 正式名（与 findIcon 的「精确名优先、其次别名」完全同序）。 */
  readonly byInput: ReadonlyMap<string, string>;
  /** 按原始 iconId 缓存解析结果；键为已不可变的 catalog 实例，目录换实例即自然重算。 */
  readonly resolvedByIconId: Map<string, string>;
}

const indexByCatalog = new WeakMap<IconCatalog, IconIndex>();

function iconIndex(catalog: IconCatalog): IconIndex {
  const hit = indexByCatalog.get(catalog);
  if (hit !== undefined) return hit;
  const exact = new Map<string, string>();
  for (const entry of catalog.icons) if (!exact.has(entry.name)) exact.set(entry.name, entry.name);
  for (const [alias, target] of Object.entries(catalog.aliases ?? {})) {
    const resolved = exact.get(target);
    if (resolved !== undefined && !exact.has(alias)) exact.set(alias, resolved);
  }
  const index: IconIndex = { byInput: exact, resolvedByIconId: new Map() };
  indexByCatalog.set(catalog, index);
  return index;
}

/** 把模块/状态契约里的 iconId 解析为 svg-icons 中真实存在的正式名；未知名称直接报错，不静默产出空图标。 */
export function resolveAppIconName(iconId: string, frontendDir: string = DEFAULT_FRONTEND_DIR): string {
  const index = iconIndex(appIconCatalog(frontendDir));
  const cached = index.resolvedByIconId.get(iconId);
  if (cached !== undefined) return cached;
  const mapped = SEMANTIC_ICON_NAMES[iconId] ?? iconId;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(mapped)) throw new TypeError('非法图标名：' + mapped);
  const found = index.byInput.get(mapped);
  if (found === undefined) throw new RangeError('未收录的图标名：' + mapped);
  index.resolvedByIconId.set(iconId, found);
  return found;
}

export type AppIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type AppIconTone = 'primary' | 'secondary' | 'tertiary' | 'brand' | 'danger';

export interface AppIconOptions {
  size?: AppIconSize;
  tone?: AppIconTone;
  className?: string;
  /** 测试或发布包资源根；缺省按仓库开发态定位 platform/frontend。 */
  frontendDir?: string;
}

/** 渲染标准 SVG 图标节点：统一挂 .kw-icon，图形来自同文档内联的 svg-icons sprite。 */
export function renderIcon(iconId: string, options: AppIconOptions = {}): string {
  const frontendDir = options.frontendDir ?? DEFAULT_FRONTEND_DIR;
  const name = resolveAppIconName(iconId, frontendDir);
  const size = options.size ?? 'md';
  const className = options.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`;
  const tone = options.tone === undefined ? '' : ` data-tone="${options.tone}"`;
  return `<svg class="${className}" data-size="${size}"${tone} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`;
}

/** 为页面实际使用的 iconId 生成内联 sprite（只打包用到的 symbol，不内联全量 2537 个）。 */
export function renderIconSprite(iconIds: readonly string[], frontendDir: string = DEFAULT_FRONTEND_DIR): string {
  const names = [...new Set(iconIds.map((iconId) => resolveAppIconName(iconId, frontendDir)))].sort();
  const svgDir = path.join(frontendDir, 'icons/svg-icons/appearance/svg');
  // 雪碧图按「排序后的正式名集合」复用；逐个 trackReadText 登记 SVG 源文件依赖，命中时上抛给外层文档派生。
  return memoized(`icon-sprite:${svgDir}:${names.join(',')}`, () => {
    const symbols = names.map((name) => {
      const file = path.join(svgDir, name + '.svg');
      if (!fs.existsSync(file)) throw new RangeError('图标文件缺失：' + name);
      return svgToSymbol(name, trackReadText(file));
    });
    return spriteMarkup(symbols);
  });
}
