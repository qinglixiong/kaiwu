/** 统一应用图标出口（第二层）：只消费 svg-icons 公开资产（目录 + SVG 源 + sprite），不维护第二套图形或字符映射。
 *  Bottom 状态等组件契约使用语义 iconId（如 sync-done），这里只做“语义名 → 图标库正式名”的接线。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveIconName, type IconCatalog } from '../frontend/icons/svg-icons/src/icons.ts';
import { loadSprite } from '../frontend/icons/svg-icons/src/sprite-node.ts';
import { trackPath } from './fs-track.ts';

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

const catalogCache = new Map<string, IconCatalog>();

function catalogPath(frontendDir: string): string {
  return path.join(frontendDir, 'icons/svg-icons/data/index.json');
}

function appIconCatalog(frontendDir: string): IconCatalog {
  // 目录内容是图标解析的唯一依据；登记后，图标库改动会连带让复用它的渲染结果失效。
  trackPath(catalogPath(frontendDir));
  let catalog = catalogCache.get(frontendDir);
  if (!catalog) {
    catalog = JSON.parse(fs.readFileSync(catalogPath(frontendDir), 'utf8')) as IconCatalog;
    catalogCache.set(frontendDir, catalog);
  }
  return catalog;
}

/** 把模块/状态契约里的 iconId 解析为 svg-icons 中真实存在的正式名；未知名称直接报错，不静默产出空图标。 */
export function resolveAppIconName(iconId: string, frontendDir: string = DEFAULT_FRONTEND_DIR): string {
  const mapped = SEMANTIC_ICON_NAMES[iconId] ?? iconId;
  return resolveIconName(appIconCatalog(frontendDir), mapped);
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
  // 逐个登记雪碧源文件：SVG 内容改动同样要让复用这份标记的渲染结果失效。
  for (const name of names) trackPath(path.join(svgDir, name + '.svg'));
  return loadSprite(svgDir, names);
}