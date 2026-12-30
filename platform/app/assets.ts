/** 驾驶舱资产栈（加载顺序即依赖顺序）：统一应用与资产预览共用同一份路由映射，避免两处漂移。 */
const COMMON_STYLESHEETS: readonly string[] = Object.freeze([
  '/assets/tokens.css',
  '/assets/base.css',
  '/assets/texture.css',
  '/assets/shell-geometry.css',
  '/assets/theme.css',
  '/assets/surface.css',
  '/assets/base-button.css',
  '/assets/button.css',
  '/assets/input.css',
  '/assets/select.css',
  '/assets/checkbox.css',
  '/assets/switch.css',
  '/assets/row.css',
  '/assets/table.css',
  '/assets/dialog.css',
  '/assets/toast.css',
  '/assets/tabs.css',
  '/assets/cascade-dropdown.css',
  '/assets/template-list.css',
  '/assets/icon.css',
]);

/** 组件预览样式栈：令牌、基础与组件外观，不含任何外壳布局样式。 */
export const ASSET_COMPONENT_STYLESHEETS: readonly string[] = Object.freeze([
  ...COMMON_STYLESHEETS,
]);

/** Console 五区布局样式栈（保留 /assets/shell.css 兼容既有预览与测试）。 */
export const ASSET_STYLESHEETS: readonly string[] = Object.freeze([
  ...COMMON_STYLESHEETS,
  '/assets/shell.css',
]);

/** 顶栏 + 内容区布局样式栈。 */
export const TOPNAV_ASSET_STYLESHEETS: readonly string[] = Object.freeze([
  ...COMMON_STYLESHEETS,
  '/assets/topnav-shell.css',
]);

/** 布局 id → 壳样式栈；新增布局在组合根登记样式入口。 */
export const LAYOUT_STYLESHEETS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  console: ASSET_STYLESHEETS,
  topnav: TOPNAV_ASSET_STYLESHEETS,
});

export function layoutStylesheets(layoutId: string): readonly string[] {
  return LAYOUT_STYLESHEETS[layoutId] ?? ASSET_STYLESHEETS;
}

export const ASSET_ROUTES: Readonly<Record<string, string>> = Object.freeze({
  '/assets/tokens.css': 'tokens/cockpit-tokens/appearance/tokens.css',
  '/assets/base.css': 'tokens/cockpit-tokens/appearance/base.css',
  '/assets/texture.css': 'tokens/cockpit-tokens/appearance/texture.css',
  '/assets/shell-geometry.css': 'tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
  '/assets/theme.css': 'themes/cockpit-theme/appearance/theme.css',
  '/assets/surface.css': 'primitives/base-primitives/appearance/surface.css',
  '/assets/base-button.css': 'primitives/base-primitives/appearance/button.css',
  '/assets/button.css': 'components/button/appearance/look.css',
  '/assets/input.css': 'components/input/appearance/look.css',
  '/assets/select.css': 'components/select/appearance/look.css',
  '/assets/checkbox.css': 'components/checkbox/appearance/look.css',
  '/assets/switch.css': 'components/switch/appearance/look.css',
  '/assets/row.css': 'primitives/base-primitives/appearance/row.css',
  '/assets/table.css': 'components/table/appearance/look.css',
  '/assets/dialog.css': 'components/dialog/appearance/look.css',
  '/assets/toast.css': 'components/toast/appearance/look.css',
  '/assets/tabs.css': 'components/tabs/appearance/look.css',
  '/assets/cascade-dropdown.css': 'components/cascade-dropdown/appearance/look.css',
  '/assets/template-list.css': 'templates/list/appearance/look.css',
  '/assets/icon.css': 'icons/svg-icons/appearance/icon.css',
  '/assets/shell.css': 'layouts/console/appearance/shell.css',
  '/assets/topnav-shell.css': 'layouts/topnav/appearance/shell.css',
});