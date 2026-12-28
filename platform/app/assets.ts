/** 驾驶舱资产栈（加载顺序即依赖顺序）：统一应用与资产预览共用同一份路由映射，避免两处漂移。 */
export const ASSET_STYLESHEETS: readonly string[] = Object.freeze([
  '/assets/tokens.css',
  '/assets/base.css',
  '/assets/texture.css',
  '/assets/shell-geometry.css',
  '/assets/theme.css',
  '/assets/surface.css',
  '/assets/button.css',
  '/assets/row.css',
  '/assets/icon.css',
  '/assets/shell.css',
]);

export const ASSET_ROUTES: Readonly<Record<string, string>> = Object.freeze({
  '/assets/tokens.css': 'tokens/cockpit-tokens/appearance/tokens.css',
  '/assets/base.css': 'tokens/cockpit-tokens/appearance/base.css',
  '/assets/texture.css': 'tokens/cockpit-tokens/appearance/texture.css',
  '/assets/shell-geometry.css': 'tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
  '/assets/theme.css': 'themes/cockpit-theme/appearance/theme.css',
  '/assets/surface.css': 'primitives/base-primitives/appearance/surface.css',
  '/assets/button.css': 'primitives/base-primitives/appearance/button.css',
  '/assets/row.css': 'primitives/base-primitives/appearance/row.css',
  '/assets/icon.css': 'icons/svg-icons/appearance/icon.css',
  '/assets/shell.css': 'layouts/console/appearance/shell.css',
});