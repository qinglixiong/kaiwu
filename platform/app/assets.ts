/**
 * 驾驶舱资产样式栈：由各资产自己的 `manifest.json` 派生，平台侧不存清单。
 *
 * 每个资产在 `appearance.stylesheets` 里声明「这份 css 对外是哪个 URL、在栈里排第几」，
 * `kind: "layouts"` 的资产用 capability 自动落到对应外壳的栈（console / topnav / partition）。
 * 平台只做两件事：扫 `platform/frontend/**\/manifest.json`、按 order 拼装。
 * 新增一个带样式的资产＝在自己的 manifest 里写一行，不需要改这份代码。
 *
 * 未声明不能被悄悄漏掉：`platform/tools/tests/asset-stylesheets.test.ts` 扫描 platform/frontend 下各资产的
 * appearance 目录，任何 css 没有出现在派生注册表里都会失败。
 */
import fs from 'node:fs';
import path from 'node:path';
import { trackReadText } from './fs-track.ts';

/** 某条外壳专属样式：`scope` 缺省表示进入所有布局的公共栈。 */
export type StylesheetScope = 'console' | 'topnav' | 'partition';

export interface StylesheetEntry {
  /** 对外 URL（浏览器与静态导出共用）。 */
  readonly url: string;
  /** 相对 `platform/frontend` 的资产文件。 */
  readonly file: string;
  /** 栈内位置：小的先加载，顺序即样式覆盖顺序。 */
  readonly order: number;
  readonly scope?: StylesheetScope;
}

const FRONTEND_DIR = path.resolve(import.meta.dirname, '../frontend');

function manifestPaths(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) manifestPaths(full, out);
    else if (entry.name === 'manifest.json') out.push(full);
  }
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface ManifestAppearance {
  readonly scope?: StylesheetScope;
  readonly stylesheets: readonly { url: string; file: string; order: number }[];
}

function appearanceOf(manifest: Record<string, unknown>): ManifestAppearance | null {
  const appearance = manifest.appearance;
  if (!isRecord(appearance)) return null;
  const raw = appearance.stylesheets;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const stylesheets = raw.flatMap((item): { url: string; file: string; order: number }[] => {
    if (!isRecord(item)) return [];
    const { url, file, order } = item;
    if (typeof url !== 'string' || typeof file !== 'string' || typeof order !== 'number') return [];
    return [{ url, file, order }];
  });
  const scope = appearance.scope;
  const kind = manifest.kind;
  const capability = manifest.capability;
  // 外壳实现的皮肤属于「实现」：scope 由 capability 决定，不要求每个资产手写一遍。
  const derivedScope: StylesheetScope | undefined = typeof scope === 'string'
    ? (scope as StylesheetScope)
    : kind === 'layouts' && typeof capability === 'string'
      ? (capability as StylesheetScope)
      : undefined;
  return { ...(derivedScope === undefined ? {} : { scope: derivedScope }), stylesheets };
}

/** 派生注册表：顺序只由资产声明的 order 决定，扫描顺序不影响结果。 */
function deriveStylesheets(root: string = FRONTEND_DIR): readonly StylesheetEntry[] {
  const entries: StylesheetEntry[] = [];
  for (const manifestPath of manifestPaths(root)) {
    let manifest: unknown;
    try {
      manifest = JSON.parse(trackReadText(manifestPath)) as unknown;
    } catch {
      continue;
    }
    if (!isRecord(manifest)) continue;
    const appearance = appearanceOf(manifest);
    if (appearance === null) continue;
    const assetDir = path.dirname(manifestPath);
    for (const stylesheet of appearance.stylesheets) {
      entries.push({
        url: stylesheet.url,
        file: path.relative(root, path.join(assetDir, stylesheet.file)).split(path.sep).join('/'),
        order: stylesheet.order,
        ...(appearance.scope === undefined ? {} : { scope: appearance.scope }),
      });
    }
  }
  return Object.freeze(entries.slice().sort((a, b) => a.order - b.order));
}

/** 有序列注册表：令牌 → 主题 → 基础 → 组件 → 模板 → 外壳。顺序即样式覆盖顺序。 */
const STYLESHEETS: readonly StylesheetEntry[] = deriveStylesheets();

/** 公共样式（不含任何外壳布局样式），顺序即注册表顺序。 */
export const COMMON_STYLESHEETS: readonly string[] = Object.freeze(
  STYLESHEETS.filter((entry) => entry.scope === undefined).map((entry) => entry.url),
);

/** 组件预览样式栈：令牌、基础与组件外观，不含任何外壳布局样式。 */
export const ASSET_COMPONENT_STYLESHEETS: readonly string[] = Object.freeze([...COMMON_STYLESHEETS]);

const scoped = (scope: StylesheetScope): readonly string[] => Object.freeze(
  STYLESHEETS.filter((entry) => entry.scope === undefined || entry.scope === scope).map((entry) => entry.url),
);

/** 侧边导航外壳样式栈（保留 /assets/shell.css 兼容既有预览与测试）。 */
export const ASSET_STYLESHEETS: readonly string[] = scoped('console');

/** 顶栏导航外壳样式栈。 */
export const TOPNAV_ASSET_STYLESHEETS: readonly string[] = scoped('topnav');

/** 分区外壳样式栈：13 种形态共用一份皮肤（几何来自各自的布局声明）。 */
export const PARTITION_ASSET_STYLESHEETS: readonly string[] = scoped('partition');

/**
 * 外壳实现 id → 壳样式栈。
 *
 * 皮肤属于「实现」不属于「形态」：13 种形态里 11 种由 partition 实现、1 种 console、1 种 topnav，
 * 形态经 `shells/forms/*.json` 的 `implementation` 字段落到实现，再由这里取皮肤。
 */
export const LAYOUT_STYLESHEETS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  console: ASSET_STYLESHEETS,
  topnav: TOPNAV_ASSET_STYLESHEETS,
  partition: PARTITION_ASSET_STYLESHEETS,
});

/**
 * 形态资产（`shells/forms/<id>`）的样式栈：placement 由 partition 提供，
 * 槽位里的部件是 console 的实现，两套皮肤都要。
 */
export const FORM_LAYOUT_STYLESHEETS: readonly string[] = Object.freeze([
  ...new Set([...scoped('partition'), ...scoped('console')]),
]);

export function layoutStylesheets(layoutId: string, frontendDir?: string): readonly string[] {
  const registered = LAYOUT_STYLESHEETS[layoutId];
  if (registered) return registered;
  return frontendDir === undefined ? ASSET_STYLESHEETS : FORM_LAYOUT_STYLESHEETS;
}

/** URL → 资产文件；服务器与静态导出共用同一份派生结果。 */
export const ASSET_ROUTES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(STYLESHEETS.map((entry) => [entry.url, entry.file])),
);

/** 注册表快照（供校验使用，保持顺序）。 */
export const ASSET_STYLESHEET_REGISTRY: readonly StylesheetEntry[] = STYLESHEETS;
