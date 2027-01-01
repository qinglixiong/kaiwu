/**
 * 驾驶舱资产样式栈：一份注册表同时表达「URL 路由」与「加载顺序」。
 *
 * 以前这里是两张手写表（URL→文件映射、加载顺序清单），同一份事实写两遍，新增资产必须两处都改、漏一处就 404。
 * 现在只有一张有序注册表：顺序即依赖顺序，路由与各外壳样式栈都从它派生。
 *
 * 未登记不能被悄悄漏掉：`platform/tools/tests/asset-stylesheets.test.ts` 扫描 platform/frontend 下各资产的 appearance 目录，
 * 任何没有出现在注册表里的样式文件都会失败。
 */

/** 某条外壳专属样式：`scope` 缺省表示进入所有布局的公共栈。 */
type StylesheetScope = 'console' | 'topnav' | 'partition';

interface StylesheetEntry {
  /** 对外 URL（浏览器与静态导出共用）。 */
  readonly url: string;
  /** 相对 `platform/frontend` 的资产文件。 */
  readonly file: string;
  readonly scope?: StylesheetScope;
}

/** 有序列注册表：令牌 → 主题 → 基础 → 组件 → 模板 → 外壳。顺序即样式覆盖顺序。 */
const STYLESHEETS: readonly StylesheetEntry[] = Object.freeze([
  { url: '/assets/tokens.css', file: 'tokens/cockpit-tokens/appearance/tokens.css' },
  { url: '/assets/base.css', file: 'tokens/cockpit-tokens/appearance/base.css' },
  { url: '/assets/texture.css', file: 'tokens/cockpit-tokens/appearance/texture.css' },
  { url: '/assets/shell-geometry.css', file: 'tokens/cockpit-tokens/appearance/shell-geometry.generated.css' },
  { url: '/assets/theme.css', file: 'themes/cockpit-theme/appearance/theme.css' },
  { url: '/assets/theme-paper.css', file: 'themes/paper-theme/appearance/theme.css' },
  { url: '/assets/theme-indigo.css', file: 'themes/indigo-theme/appearance/theme.css' },
  { url: '/assets/surface.css', file: 'primitives/base-primitives/appearance/surface.css' },
  { url: '/assets/base-button.css', file: 'primitives/base-primitives/appearance/button.css' },
  { url: '/assets/button.css', file: 'components/button/appearance/look.css' },
  { url: '/assets/input.css', file: 'components/input/appearance/look.css' },
  { url: '/assets/select.css', file: 'components/select/appearance/look.css' },
  { url: '/assets/checkbox.css', file: 'components/checkbox/appearance/look.css' },
  { url: '/assets/switch.css', file: 'components/switch/appearance/look.css' },
  { url: '/assets/row.css', file: 'primitives/base-primitives/appearance/row.css' },
  { url: '/assets/table.css', file: 'components/table/appearance/look.css' },
  { url: '/assets/dialog.css', file: 'components/dialog/appearance/look.css' },
  { url: '/assets/toast.css', file: 'components/toast/appearance/look.css' },
  { url: '/assets/tabs.css', file: 'components/tabs/appearance/look.css' },
  { url: '/assets/cascade-dropdown.css', file: 'components/cascade-dropdown/appearance/look.css' },
  { url: '/assets/template-list.css', file: 'templates/list/appearance/look.css' },
  { url: '/assets/icon.css', file: 'icons/svg-icons/appearance/icon.css' },
  { url: '/assets/shell.css', file: 'shells/implementations/console/appearance/shell.css', scope: 'console' },
  { url: '/assets/topnav-shell.css', file: 'shells/implementations/topnav/appearance/shell.css', scope: 'topnav' },
  { url: '/assets/partition-shell.css', file: 'shells/implementations/partition/appearance/shell.css', scope: 'partition' },
]);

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
