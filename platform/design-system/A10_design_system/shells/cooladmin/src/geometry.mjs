/** cool-admin 外观套壳体几何常量：唯一源＝壳自身 src/geometry.mjs（原语义层 ca 组几何项已归壳自持）。
 *  源 cool-admin-vue@a2d4ee9 main/index.vue＋slider.vue＋topbar.vue＋process.vue＋views.vue。
 *  颜色/圆角/排版不归本文件：侧栏色走 A10 语义角色 `color-shell-sidebar-*`，圆角走 `radius-control`。 */

/** 区域词表（cool-admin 四区：侧栏 slider/顶栏 topbar/标签页 process/内容 views）。 */
export const REGIONS = Object.freeze(['slider', 'topbar', 'process', 'views']);

/** 契约几何（px）：侧栏 255/折叠 67；顶栏 46；logo 66；搜索 36；菜单项 50；标签页 40/单项 26；内容外边距 10；断点 768。 */
export const GEOMETRY = Object.freeze({
  sliderWidth: 255,
  sliderFoldWidth: 67,
  topbarHeight: 46,
  logoHeight: 66,
  searchHeight: 36,
  menuHeight: 50,
  tabHeight: 40,
  tabItemHeight: 26,
  viewMargin: 10,
  breakpoint: 768,
});

/** 壳私有 CSS 变量名 → GEOMETRY 取值路径（段数组，首段为键）；look.css 镜像表据此对账。 */
export const GEOMETRY_VARS = Object.freeze({
  '--ca-slider-w': ['sliderWidth'],
  '--ca-slider-fold-w': ['sliderFoldWidth'],
  '--ca-topbar-h': ['topbarHeight'],
  '--ca-logo-h': ['logoHeight'],
  '--ca-search-h': ['searchHeight'],
  '--ca-menu-h': ['menuHeight'],
  '--ca-tab-h': ['tabHeight'],
  '--ca-tab-item-h': ['tabItemHeight'],
  '--ca-view-margin': ['viewMargin'],
  '--ca-breakpoint': ['breakpoint'],
});

/** 按 GEOMETRY_VARS 路径取几何值（路径段数组）。 */
export function geometryValue(path) {
  return path.reduce((acc, key) => (acc == null ? acc : acc[key]), GEOMETRY);
}
